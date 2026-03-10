const { sma, ema, macd, rsi, atr, mfi, ttmSqueeze } = require('./indicators');

/**
 * Analyze a single timeframe — returns direction, signal counts, indicator values
 */
function analyzeTimeframe(candles, label) {
  if (!candles || candles.length < 55) return null;

  const closes = candles.map(c => c.close).filter(Boolean);
  const highs  = candles.map(c => c.high).filter(Boolean);
  const lows   = candles.map(c => c.low).filter(Boolean);
  const vols   = candles.map(c => c.volume || 0);
  const n = closes.length - 1;

  const sma50  = sma(closes, 50);
  const sma200 = sma(closes, Math.min(200, closes.length - 1));
  const ema21  = ema(closes, 21);
  const { line: mLine, hist: mHist } = macd(closes);
  const rsiV   = rsi(closes, 14);
  const mfiV   = mfi(highs, lows, closes, vols, 14);
  const { squeeze: sqz, mom: sqzMom } = ttmSqueeze(highs, lows, closes);
  const atrV   = atr(highs, lows, closes, 14);
  const volSma = sma(vols, 20);

  const price = closes[n];
  const signals = [];

  const add = (name, dir) => signals.push({ name, dir });

  if (sma50[n])  price > sma50[n]  ? add('Price>SMA50', 'LONG')  : add('Price<SMA50', 'SHORT');
  if (sma200[n]) price > sma200[n] ? add('Price>SMA200', 'LONG') : add('Price<SMA200', 'SHORT');
  if (sma50[n] && sma200[n])
    sma50[n] > sma200[n] ? add('GoldenX', 'LONG') : add('DeathX', 'SHORT');
  if (ema21[n])  price > ema21[n]  ? add('Price>EMA21', 'LONG')  : add('Price<EMA21', 'SHORT');
  if (mLine[n] != null) mLine[n] > 0 ? add('MACD>0', 'LONG') : add('MACD<0', 'SHORT');
  if (mHist[n] != null && mHist[n-1] != null)
    mHist[n] > mHist[n-1] ? add('MACD↑', 'LONG') : add('MACD↓', 'SHORT');
  if (rsiV[n] != null) rsiV[n] > 50 ? add(`RSI ${rsiV[n].toFixed(0)}`, 'LONG') : add(`RSI ${rsiV[n].toFixed(0)}`, 'SHORT');
  if (mfiV[n] != null) mfiV[n] > 50 ? add(`MFI ${mfiV[n].toFixed(0)}+`, 'LONG') : add(`MFI ${mfiV[n].toFixed(0)}-`, 'SHORT');
  if (sqzMom[n] != null) sqzMom[n] > 0 ? add('SqzMom+', 'LONG') : add('SqzMom-', 'SHORT');
  if (volSma[n] && vols[n] > volSma[n]) add('Vol>Avg', 'LONG');

  const longC  = signals.filter(s => s.dir === 'LONG').length;
  const shortC = signals.filter(s => s.dir === 'SHORT').length;

  // ATR Rate% and Accel (proxy for STD_HK)
  let ratePercent = 0, accel = false;
  if (atrV[n] && atrV[n-5]) {
    ratePercent = ((atrV[n] - atrV[n-5]) / atrV[n-5]) * 100;
    if (atrV[n-1] && atrV[n-6]) {
      const prev = ((atrV[n-1] - atrV[n-6]) / atrV[n-6]) * 100;
      accel = ratePercent > prev;
    }
  }

  return {
    label,
    direction: longC >= shortC ? 'LONG' : 'SHORT',
    longC, shortC,
    signals,
    alignPct: Math.max(longC, shortC) / Math.max(signals.length, 1),
    rsi: rsiV[n], mfi: mfiV[n], macdLine: mLine[n], macdHist: mHist[n],
    squeezeOn: sqz[n], squeezeMom: sqzMom[n],
    ratePercent, accel, price,
    sma50: sma50[n], sma200: sma200[n], ema21: ema21[n],
    recentHigh: Math.max(...closes.slice(-20)),
    recentLow:  Math.min(...closes.slice(-20)),
    volume: vols[n], avgVolume: volSma[n]
  };
}

/**
 * Score chart analysis across 3 timeframes — Instruction 3
 * Returns score /10, direction, ST/LT signal, S/R levels, bullets
 */
function scoreCharts(stTF, mtTF, ltTF) {
  const tfs = [stTF, mtTF, ltTF].filter(Boolean);
  if (tfs.length === 0) return { score: 3, direction: 'LONG', stLt: 'LT', bullets: ['Insufficient data'], srLevels: [] };

  const dirs = tfs.map(t => t.direction);
  const longTFs  = dirs.filter(d => d === 'LONG').length;
  const shortTFs = dirs.filter(d => d === 'SHORT').length;
  const dominant = longTFs >= shortTFs ? 'LONG' : 'SHORT';
  const agreement = Math.max(longTFs, shortTFs);

  // Base score from alignment
  let score = agreement === 3 ? 9 : agreement === 2 ? 7 : 4;

  // Quality adjustment based on internal alignment per TF
  const avgAlign = tfs.reduce((s, t) => s + t.alignPct, 0) / tfs.length;
  score = Math.min(10, score * (0.6 + 0.4 * avgAlign));

  // ST vs LT — Chart Accel takes priority
  let stLt = 'LT';
  if (stTF?.accel && mtTF?.accel)  stLt = 'ST';
  else if (mtTF?.accel && ltTF?.accel) stLt = 'LT';

  // S/R levels from daily TF
  const srLevels = [];
  const ref = mtTF || stTF;
  if (ref) {
    srLevels.push({ label: 'R', value: ref.recentHigh });
    srLevels.push({ label: 'S', value: ref.recentLow });
    if (ref.sma50)  srLevels.push({ label: 'SMA50',  value: ref.sma50 });
    if (ref.sma200) srLevels.push({ label: 'SMA200', value: ref.sma200 });
  }

  const bullets = [];
  if (mtTF) bullets.push(
    `Daily: ${mtTF.direction} | RSI ${mtTF.rsi?.toFixed(0)} | MACD ${mtTF.macdLine > 0 ? '↑+' : '↓-'} | Accel: ${mtTF.accel ? 'YES ✅' : 'NO'} | SMA50: $${mtTF.sma50?.toFixed(2)}`
  );
  if (stTF) bullets.push(
    `Hourly: ${stTF.direction} | Squeeze ${stTF.squeezeOn ? '🔴ON' : '🟢OFF'} | MFI ${stTF.mfi?.toFixed(0)} | ${stTF.longC}L/${stTF.shortC}S signals`
  );
  if (ltTF) bullets.push(
    `Weekly: ${ltTF.direction} | SMA200 $${ltTF.sma200?.toFixed(2)} | RSI ${ltTF.rsi?.toFixed(0)} | Trend ${longTFs >= 2 ? 'BULLISH' : 'BEARISH'}`
  );

  return {
    score: Math.round(score * 10) / 10,
    direction: dominant,
    alignment: `${agreement}/3 TFs agree`,
    stLt,
    srLevels,
    bullets
  };
}

module.exports = { analyzeTimeframe, scoreCharts };
