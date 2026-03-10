const yf = require('yahoo-finance2').default;
const { analyzeTimeframe, scoreCharts } = require('./chartAnalysis');
const { scoreOptions } = require('./optionsAnalysis');
const { scoreCatalyst } = require('./catalyst');
const { sma } = require('./indicators');

// Suppress noisy Yahoo Finance validation warnings
yf.setGlobalConfig({ validation: { logErrors: false } });

// ── Universe ────────────────────────────────────────────────────────────────
const UNIVERSE = [
  'SPY','QQQ','AAPL','NVDA','TSLA','AMD','META','AMZN','MSFT','GOOGL',
  'NFLX','COIN','PLTR','RIVN','SOFI','GME','MARA','ARM','AVGO','IWM',
  'SMCI','MU','UBER','SNAP','DKNG'
];

// ── Quick flow scan ─────────────────────────────────────────────────────────
async function getFlowScore(ticker) {
  try {
    const opts = await yf.options(ticker, { formatted: false });
    const front = opts.options?.[0];
    if (!front) return { ticker, flowScore: 0, totalVol: 0, totalOI: 0 };
    const all    = [...(front.calls||[]), ...(front.puts||[])];
    const totalVol = all.reduce((s,o) => s+(o.volume||0), 0);
    const totalOI  = all.reduce((s,o) => s+(o.openInterest||0), 0);
    return { ticker, flowScore: totalOI ? totalVol/totalOI : 0, totalVol, totalOI };
  } catch {
    return { ticker, flowScore: 0, totalVol: 0, totalOI: 0 };
  }
}

// ── Market Regime ────────────────────────────────────────────────────────────
async function getRegime() {
  try {
    const since = new Date(Date.now() - 300*24*3600*1000).toISOString().split('T')[0];
    const [spy, qqq, vixQ] = await Promise.allSettled([
      yf.historical('SPY', { period1: since, interval: '1d' }),
      yf.historical('QQQ', { period1: since, interval: '1d' }),
      yf.quote('^VIX')
    ]);

    const spyC = spy.status==='fulfilled' ? spy.value.map(d=>d.close) : [];
    const qqqC = qqq.status==='fulfilled' ? qqq.value.map(d=>d.close) : [];
    const vix  = vixQ.status==='fulfilled' ? (vixQ.value.regularMarketPrice||20) : 20;

    const spySMA50 = sma(spyC, 50);
    const qqqSMA50 = sma(qqqC, 50);
    const n = spyC.length - 1;
    const spyAbove = spyC[n] > (spySMA50[n]||0);
    const qqqAbove = qqqC[n] > (qqqSMA50[n]||0);

    if (spyAbove && qqqAbove && vix < 20) return { label: 'GOOD',    vix: vix.toFixed(1) };
    if (!spyAbove && !qqqAbove && vix > 25) return { label: 'BAD',   vix: vix.toFixed(1) };
    return { label: 'NEUTRAL', vix: vix.toFixed(1) };
  } catch (e) {
    return { label: 'NEUTRAL', vix: 'N/A', error: e.message };
  }
}

// ── Full Ticker Analysis ─────────────────────────────────────────────────────
async function analyzeTicker(ticker, onProgress) {
  const base = { ticker, date: new Date().toISOString().split('T')[0] };
  const since1H  = new Date(Date.now() -  60*24*3600*1000).toISOString().split('T')[0];
  const since1Y  = new Date(Date.now() - 365*24*3600*1000).toISOString().split('T')[0];
  const since3Y  = new Date(Date.now() -1095*24*3600*1000).toISOString().split('T')[0];

  onProgress?.(`[${ticker}] Fetching market data...`);

  const [hrRes, dayRes, wkRes, optRes, sumRes] = await Promise.allSettled([
    yf.historical(ticker, { period1: since1H,  interval: '1h' }),
    yf.historical(ticker, { period1: since1Y,  interval: '1d' }),
    yf.historical(ticker, { period1: since3Y,  interval: '1wk' }),
    yf.options(ticker, { formatted: false }),
    yf.quoteSummary(ticker, { modules: ['calendarEvents','upgradeDowngradeHistory','recommendationTrend'] })
  ]);

  const hourly  = hrRes.status  === 'fulfilled' ? hrRes.value  : [];
  const daily   = dayRes.status === 'fulfilled' ? dayRes.value : [];
  const weekly  = wkRes.status  === 'fulfilled' ? wkRes.value  : [];
  const options = optRes.status === 'fulfilled' ? optRes.value : null;
  const summary = sumRes.status === 'fulfilled' ? sumRes.value : null;

  const currentPrice = daily[daily.length-1]?.close || 0;

  // ── Instruction 1: Directional Pre-filter ──────────────────────────────────
  onProgress?.(`[${ticker}] Running directional scan...`);
  const stTF = analyzeTimeframe(hourly, 'ST-1H');
  const mtTF = analyzeTimeframe(daily,  'MT-1D');
  const ltTF = analyzeTimeframe(weekly, 'LT-1W');

  const allTFs     = [stTF, mtTF, ltTF].filter(Boolean);
  const totalLong  = allTFs.reduce((s,t) => s+t.longC,  0);
  const totalShort = allTFs.reduce((s,t) => s+t.shortC, 0);
  const maxSignals = Math.max(totalLong, totalShort);

  if (maxSignals < 4) {
    return {
      ...base, status: 'no_trade', reason: `Pre-filter fail: ${maxSignals} signals (need ≥4)`,
      bias:'NEUTRAL', optScore:null, chartScore:null, catScore:null,
      probability:null, tradeType:'NO TRADE', duration:'-', strike:'-',
      expiry:'-', entry:'-', invalidation:'-',
      decision:'NO TRADE (Pre-filter)',
      optDetail:{bullets:['Pre-filter failed — no further analysis']},
      chartDetail:{bullets:[`Signals: ${totalLong}L / ${totalShort}S`]},
      catDetail:{bullets:[]}
    };
  }

  // ── Instruction 2: Options Chain Analysis ──────────────────────────────────
  onProgress?.(`[${ticker}] Analyzing options chain...`);
  const optResult = scoreOptions(options, currentPrice);

  // ── Instruction 3: Chart Technical Analysis ────────────────────────────────
  const chartResult = scoreCharts(stTF, mtTF, ltTF);

  // ── Instruction 4: Catalyst Analysis ──────────────────────────────────────
  onProgress?.(`[${ticker}] Checking catalysts...`);
  const catResult = await scoreCatalyst(ticker, summary);

  // ── Instruction 5: Probability & Decision ─────────────────────────────────
  const probability = (0.4*optResult.score + 0.4*chartResult.score + 0.2*catResult.score) * 10;
  const bias        = chartResult.direction === 'LONG' ? 'BULLISH' : 'BEARISH';
  const ivp         = optResult.ivp;

  let tradeType;
  if (bias === 'BULLISH') tradeType = ivp < 30 ? 'BUY CALL' : ivp > 60 ? 'SELL PUT'  : 'BUY CALL';
  else                    tradeType = ivp < 30 ? 'BUY PUT'  : ivp > 60 ? 'SELL CALL' : 'BUY PUT';

  // Duration: chart Accel takes priority, synthesize with catalyst timing
  const stLt = chartResult.stLt === 'ST' ? 'ST (0-7 DTE)' : 'LT (8-30 DTE)';

  // Best strike & expiry
  const frontChain = options?.options?.[0];
  let strike = currentPrice, entry = 'N/A', expiry = 'N/A';
  if (frontChain) {
    const chain = bias === 'BULLISH' ? frontChain.calls : frontChain.puts;
    if (chain?.length) {
      const atm = chain.reduce((b,o) => Math.abs(o.strike-currentPrice) < Math.abs(b.strike-currentPrice) ? o : b);
      strike = atm.strike;
      entry  = `$${(((atm.bid||0)+(atm.ask||atm.lastPrice||0))/2).toFixed(2)}`;
    }
    const expiries = options.expirationDates || [];
    const dteTarget = chartResult.stLt === 'ST' ? [1,7] : [8,30];
    const match = expiries.find(d => {
      const dte = Math.ceil((new Date(d)-Date.now())/86400000);
      return dte >= dteTarget[0] && dte <= dteTarget[1];
    });
    expiry = match ? new Date(match).toLocaleDateString('en-US',{month:'short',day:'numeric'}) : 'N/A';
  }

  // Invalidation
  const srLevels = chartResult.srLevels || [];
  let invalidation;
  if (bias === 'BULLISH') {
    const sup = srLevels.find(s=>s.label==='S') || srLevels.find(s=>s.label==='SMA50');
    invalidation = sup ? `Below $${sup.value.toFixed(2)}` : `Below $${(currentPrice*0.97).toFixed(2)}`;
  } else {
    const res = srLevels.find(s=>s.label==='R') || srLevels.find(s=>s.label==='SMA50');
    invalidation = res ? `Above $${res.value.toFixed(2)}` : `Above $${(currentPrice*1.03).toFixed(2)}`;
  }

  let decision = probability >= 80 ? 'TAKE TRADE' : probability >= 70 ? 'WATCHLIST' : 'NO TRADE';

  return {
    ...base,
    status: 'complete',
    bias,
    currentPrice: currentPrice.toFixed(2),
    optScore:   optResult.score,
    chartScore: chartResult.score,
    catScore:   catResult.score,
    probability: Math.round(probability*10)/10,
    tradeType,
    duration: stLt,
    strike:  `$${strike}`,
    expiry,
    entry,
    invalidation,
    decision,
    optDetail:   optResult,
    chartDetail: chartResult,
    catDetail:   catResult
  };
}

module.exports = { UNIVERSE, getFlowScore, getRegime, analyzeTicker };
