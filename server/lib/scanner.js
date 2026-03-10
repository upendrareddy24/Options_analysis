/**
 * Core ticker analysis engine
 * Accepts prefilteredMetrics (from prefilter.js) to avoid re-fetching options
 */
const yf = require('yahoo-finance2').default;
yf.setGlobalConfig({ validation: { logErrors: false } });
const { analyzeTimeframe, scoreCharts } = require('./chartAnalysis');
const { scoreOptions }                  = require('./optionsAnalysis');
const { scoreCatalyst }                 = require('./catalyst');
const { sma }                           = require('./indicators');

// ── Market Regime ─────────────────────────────────────────────────────────────
async function getRegime() {
  try {
    const since = new Date(Date.now() - 300 * 24 * 3600 * 1000).toISOString().split('T')[0];
    const [spy, qqq, vixQ] = await Promise.allSettled([
      yf.historical('SPY', { period1: since, interval: '1d' }),
      yf.historical('QQQ', { period1: since, interval: '1d' }),
      yf.quote('^VIX')
    ]);
    const spyC  = spy.status  === 'fulfilled' ? spy.value.map(d => d.close)  : [];
    const qqqC  = qqq.status  === 'fulfilled' ? qqq.value.map(d => d.close)  : [];
    const vix   = vixQ.status === 'fulfilled' ? (vixQ.value.regularMarketPrice || 20) : 20;
    const sp50  = sma(spyC, 50);
    const qq50  = sma(qqqC, 50);
    const n     = spyC.length - 1;
    const spyOK = spyC[n] > (sp50[n] || 0);
    const qqqOK = qqqC[n] > (qq50[n] || 0);
    if (spyOK && qqqOK && vix < 20)  return { label: 'GOOD',    vix: vix.toFixed(1) };
    if (!spyOK && !qqqOK && vix > 25) return { label: 'BAD',    vix: vix.toFixed(1) };
    return                                   { label: 'NEUTRAL', vix: vix.toFixed(1) };
  } catch (e) {
    return { label: 'NEUTRAL', vix: 'N/A', error: e.message };
  }
}

// ── 4-Point Confidence Summary ────────────────────────────────────────────────
function build4PointSummary({ ticker, bias, optResult, chartResult, catResult, probability, pm }) {
  pm = pm || {};

  // ── Point 1: Why Selected ──────────────────────────────────────────────────
  let whySelected;
  const vol = pm.totalVol || 0;
  const pc  = pm.pcRatio  || 1;
  if (vol > 1000000)      whySelected = `Massive options volume: ${(vol / 1000).toFixed(0)}K contracts with ${pm.highOIStrikes || '?'} strikes >5K OI — institutional positioning`;
  else if (vol > 300000)  whySelected = `Elevated flow: ${(vol / 1000).toFixed(0)}K contracts — ${pm.unusualCount || 0} unusual contract(s) flagged`;
  else if (pc < 0.35)     whySelected = `Extreme call buying: P/C ${pc.toFixed(2)} — aggressive bullish positioning by smart money`;
  else if (pc > 2.5)      whySelected = `Heavy put accumulation: P/C ${pc.toFixed(2)} — institutional hedging or directional short bet`;
  else if (pm.unusualCount > 2) whySelected = `${pm.unusualCount} unusual contracts: volume > 2× open interest — likely informed buyer`;
  else                    whySelected = `Top-ranked unusual flow: ${(vol / 1000).toFixed(0)}K vol / ${((pm.totalOI || 0) / 1000).toFixed(0)}K OI — passes ${pm.rulesPass || '?'}/6 quality rules`;

  // ── Point 2: Confidence Drivers ────────────────────────────────────────────
  const drivers = [];
  const optLbl   = optResult.score >= 8 ? 'Strong' : optResult.score >= 6 ? 'Moderate' : 'Weak';
  const chartLbl = chartResult.score >= 8 ? 'Strong' : chartResult.score >= 6 ? 'Moderate' : 'Weak';
  const catLbl   = catResult.score >= 8 ? 'Strong' : catResult.score >= 6 ? 'Moderate' : 'Weak';

  drivers.push(`${optLbl} options signal (${optResult.score}/10): P/C ${optResult.pcRatio}, IVP ~${optResult.ivp}%, ${optResult.direction} flow`);
  drivers.push(`${chartLbl} chart setup (${chartResult.score}/10): ${chartResult.alignment || '?'} — ${chartResult.direction} trend`);
  drivers.push(`${catLbl} catalyst (${catResult.score}/10): ${catResult.sentiment}`);
  if (optResult.flags?.lowOI)  drivers.push('⚠️ Low open interest — entry/exit may be difficult');
  if (optResult.flags?.badSpread) drivers.push('⚠️ Wide bid-ask spreads detected — use limit orders');

  // ── Point 3: Catalyst ──────────────────────────────────────────────────────
  const catBullet = catResult.catalysts?.[0]
    ? `[${catResult.catalysts[0].type}] ${catResult.catalysts[0].detail}`
    : 'No specific catalyst — technical/flow driven setup';

  // ── Point 4: Risk / Invalidation ──────────────────────────────────────────
  const sr = chartResult.srLevels || [];
  let risk;
  if (bias === 'BULLISH') {
    const sup = sr.find(s => s.label === 'S') || sr.find(s => s.label === 'SMA50');
    risk = sup
      ? `Invalidated on close below $${sup.value.toFixed(2)} (${sup.label})`
      : `Invalidated on > 3% pullback from entry — tight stop recommended`;
  } else {
    const res = sr.find(s => s.label === 'R') || sr.find(s => s.label === 'SMA50');
    risk = res
      ? `Invalidated on close above $${res.value.toFixed(2)} (${res.label})`
      : `Invalidated on short squeeze above 3% from entry`;
  }
  if (probability < 72) risk += ` | Borderline confidence — reduce size`;

  return { whySelected, confidenceDrivers: drivers, catalyst: catBullet, risk };
}

// ── Full Ticker Analysis ──────────────────────────────────────────────────────
async function analyzeTicker(ticker, prefilteredMetrics, onProgress) {
  const base  = { ticker, date: new Date().toISOString().split('T')[0] };
  const since1H = new Date(Date.now() -   60 * 24 * 3600 * 1000).toISOString().split('T')[0];
  const since1Y = new Date(Date.now() -  365 * 24 * 3600 * 1000).toISOString().split('T')[0];
  const since3Y = new Date(Date.now() - 1095 * 24 * 3600 * 1000).toISOString().split('T')[0];

  onProgress?.(`[${ticker}] Fetching market data...`);

  const [hrRes, dayRes, wkRes, optRes, sumRes] = await Promise.allSettled([
    yf.historical(ticker, { period1: since1H, interval: '1h' }),
    yf.historical(ticker, { period1: since1Y, interval: '1d' }),
    yf.historical(ticker, { period1: since3Y, interval: '1wk' }),
    yf.options(ticker, { formatted: false }),
    yf.quoteSummary(ticker, { modules: ['calendarEvents', 'upgradeDowngradeHistory', 'recommendationTrend'] })
  ]);

  const hourly  = hrRes.status  === 'fulfilled' ? hrRes.value  : [];
  const daily   = dayRes.status === 'fulfilled' ? dayRes.value : [];
  const weekly  = wkRes.status  === 'fulfilled' ? wkRes.value  : [];
  const options = optRes.status === 'fulfilled' ? optRes.value : null;
  const summary = sumRes.status === 'fulfilled' ? sumRes.value : null;

  const currentPrice = daily[daily.length - 1]?.close || prefilteredMetrics?.price || 0;

  // ── Directional pre-filter ──────────────────────────────────────────────────
  onProgress?.(`[${ticker}] Running directional scan...`);
  const stTF = analyzeTimeframe(hourly, 'ST-1H');
  const mtTF = analyzeTimeframe(daily,  'MT-1D');
  const ltTF = analyzeTimeframe(weekly, 'LT-1W');

  const allTFs      = [stTF, mtTF, ltTF].filter(Boolean);
  const totalLong   = allTFs.reduce((s, t) => s + t.longC,  0);
  const totalShort  = allTFs.reduce((s, t) => s + t.shortC, 0);
  const maxSignals  = Math.max(totalLong, totalShort);

  if (maxSignals < 4) {
    return {
      ...base, status: 'no_trade',
      reason: `Chart pre-filter: only ${maxSignals} aligned signals (need ≥4)`,
      bias: 'NEUTRAL', optScore: null, chartScore: null, catScore: null,
      probability: null, tradeType: 'NO TRADE', duration: '-',
      strike: '-', expiry: '-', entry: '-', invalidation: '-',
      decision: 'NO TRADE (Pre-filter)',
      optDetail:   { bullets: ['Pre-filter failed — insufficient chart alignment'] },
      chartDetail: { bullets: [`${totalLong}L / ${totalShort}S signals — need ≥4 aligned`] },
      catDetail:   { bullets: [] },
      summary4pt:  null
    };
  }

  // ── Options chain analysis ─────────────────────────────────────────────────
  onProgress?.(`[${ticker}] Analyzing options chain...`);
  const optResult   = scoreOptions(options, currentPrice);

  // ── Chart technical analysis ───────────────────────────────────────────────
  const chartResult = scoreCharts(stTF, mtTF, ltTF);

  // ── Catalyst + news ───────────────────────────────────────────────────────
  onProgress?.(`[${ticker}] Checking catalysts & news...`);
  const catResult   = await scoreCatalyst(ticker, summary);

  // ── Probability & decision ────────────────────────────────────────────────
  const probability = (0.4 * optResult.score + 0.4 * chartResult.score + 0.2 * catResult.score) * 10;
  const bias        = chartResult.direction === 'LONG' ? 'BULLISH' : 'BEARISH';
  const ivp         = optResult.ivp;

  let tradeType;
  if (bias === 'BULLISH') tradeType = ivp < 30 ? 'BUY CALL'  : ivp > 60 ? 'SELL PUT'  : 'BUY CALL';
  else                    tradeType = ivp < 30 ? 'BUY PUT'   : ivp > 60 ? 'SELL CALL' : 'BUY PUT';

  const stLt = chartResult.stLt === 'ST' ? 'ST (0-7 DTE)' : 'LT (8-30 DTE)';

  // Best strike & expiry from front chain
  const frontChain = options?.options?.[0];
  let strike = currentPrice, entry = 'N/A', expiry = 'N/A';
  if (frontChain) {
    const chain = bias === 'BULLISH' ? frontChain.calls : frontChain.puts;
    if (chain?.length) {
      const atm = chain.reduce((b, o) =>
        Math.abs(o.strike - currentPrice) < Math.abs(b.strike - currentPrice) ? o : b
      );
      strike = atm.strike;
      entry  = `$${(((atm.bid || 0) + (atm.ask || atm.lastPrice || 0)) / 2).toFixed(2)}`;
    }
    const expiries  = options.expirationDates || [];
    const dteTarget = chartResult.stLt === 'ST' ? [1, 7] : [8, 30];
    const match     = expiries.find(d => {
      const dte = Math.ceil((new Date(d) - Date.now()) / 86400000);
      return dte >= dteTarget[0] && dte <= dteTarget[1];
    });
    expiry = match ? new Date(match).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'N/A';
  }

  // Invalidation from S/R levels
  const srLevels = chartResult.srLevels || [];
  let invalidation;
  if (bias === 'BULLISH') {
    const sup = srLevels.find(s => s.label === 'S') || srLevels.find(s => s.label === 'SMA50');
    invalidation = sup ? `Below $${sup.value.toFixed(2)}` : `Below $${(currentPrice * 0.97).toFixed(2)}`;
  } else {
    const res = srLevels.find(s => s.label === 'R') || srLevels.find(s => s.label === 'SMA50');
    invalidation = res ? `Above $${res.value.toFixed(2)}` : `Above $${(currentPrice * 1.03).toFixed(2)}`;
  }

  const decision = probability >= 80 ? 'TAKE TRADE' : probability >= 70 ? 'WATCHLIST' : 'NO TRADE';

  // ── 4-Point Confidence Summary ─────────────────────────────────────────────
  const pm = prefilteredMetrics || {};
  const summary4pt = build4PointSummary({ ticker, bias, optResult, chartResult, catResult, probability, pm: { ...pm, rulesPass: pm.rulesPass } });

  return {
    ...base,
    status: 'complete',
    bias,
    currentPrice:  currentPrice.toFixed(2),
    optScore:      optResult.score,
    chartScore:    chartResult.score,
    catScore:      catResult.score,
    probability:   Math.round(probability * 10) / 10,
    tradeType,
    duration:      stLt,
    strike:        `$${strike}`,
    expiry,
    entry,
    invalidation,
    decision,
    optDetail:     optResult,
    chartDetail:   chartResult,
    catDetail:     catResult,
    summary4pt,
    newsItems:     catResult.newsItems || []
  };
}

module.exports = { getRegime, analyzeTicker };
