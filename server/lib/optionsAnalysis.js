/**
 * Options Chain Analysis — Instruction 2
 * Scores: IV Environment, Directional Flow, Delta Distribution, IV Skew, Strike OI/Vol
 */
function scoreOptions(optionsData, currentPrice) {
  const EMPTY = {
    score: 5, direction: 'NEUTRAL', ivp: 50, avgIV: 50,
    tradeType: 'BUY', pcRatio: 1, maxPain: currentPrice,
    keyStrikes: [], skewDir: 'NEUTRAL',
    bullets: ['No options data available'],
    flags: { badSpread: false, lowOI: false }
  };

  if (!optionsData?.options?.length) return EMPTY;

  const front = optionsData.options[0];
  const calls = front?.calls || [];
  const puts  = front?.puts  || [];
  if (!calls.length && !puts.length) return EMPTY;

  // ── A. IV Environment (0–2 pts) ────────────────────────────────────────────
  const atmCalls = calls.filter(c => Math.abs(c.strike - currentPrice) / currentPrice < 0.05);
  const atmPuts  = puts.filter( p => Math.abs(p.strike - currentPrice) / currentPrice < 0.05);
  const allATM   = [...atmCalls, ...atmPuts].map(o => o.impliedVolatility).filter(iv => iv > 0 && iv < 20);
  const avgIV    = allATM.length ? (allATM.reduce((a,b) => a+b,0) / allATM.length) * 100 : 50;

  // IVP proxy: avgIV / 30% "normal" baseline, clamped 0–100
  const ivp    = Math.min(100, Math.max(0, (avgIV / 30) * 50));
  let tradeType = ivp < 30 ? 'BUY' : ivp > 60 ? 'SELL' : 'BUY';
  const scoreA  = (ivp < 30 || ivp > 60) ? 2 : 1;

  // ── B. Directional Flow (0–2 pts) ──────────────────────────────────────────
  const callVol = calls.reduce((s,c) => s + (c.volume||0), 0);
  const putVol  = puts.reduce( (s,p) => s + (p.volume||0), 0);
  const totalVol = callVol + putVol || 1;
  const pcRatio  = putVol / (callVol || 1);
  const callAskPct = callVol > 0
    ? calls.filter(c => (c.lastPrice || 0) >= (c.ask || 0) * 0.9).reduce((s,c)=>s+(c.volume||0),0) / callVol
    : 0;
  const flowDir = pcRatio < 0.7 ? 'BULLISH' : pcRatio > 1.3 ? 'BEARISH' : 'NEUTRAL';
  const scoreB  = pcRatio < 0.5 || pcRatio > 1.8 ? 2 : pcRatio < 0.7 || pcRatio > 1.3 ? 1.5 : 0.5;

  // ── C. Delta Distribution (0–2 pts) ────────────────────────────────────────
  const apxDelta = (o, type) => {
    const m = type === 'call' ? o.strike / currentPrice : currentPrice / o.strike;
    if (m > 1.08) return type === 'call' ? 0.15 : 0.85;
    if (m > 1.03) return type === 'call' ? 0.30 : 0.70;
    if (m > 0.97) return 0.50;
    if (m > 0.92) return type === 'call' ? 0.70 : 0.30;
    return type === 'call' ? 0.85 : 0.15;
  };
  const atm4060Vol = [
    ...calls.map(c => ({ d: apxDelta(c,'call'), v: c.volume||0 })),
    ...puts.map( p => ({ d: apxDelta(p,'put'),  v: p.volume||0 }))
  ].filter(x => x.d >= 0.4 && x.d <= 0.6).reduce((s,x) => s+x.v, 0);
  const atm4060Pct = atm4060Vol / totalVol;
  const scoreC = atm4060Pct > 0.30 ? 2 : atm4060Pct > 0.15 ? 1.5 : 1;

  // ── D. IV Skew (0–2 pts) ───────────────────────────────────────────────────
  const otmCalls = calls.filter(c => c.strike > currentPrice * 1.05);
  const otmPuts  = puts.filter( p => p.strike < currentPrice * 0.95);
  const avgOTMCallIV = otmCalls.length
    ? otmCalls.reduce((s,c) => s+(c.impliedVolatility||0),0) / otmCalls.length * 100
    : avgIV;
  const avgOTMPutIV = otmPuts.length
    ? otmPuts.reduce((s,p) => s+(p.impliedVolatility||0),0) / otmPuts.length * 100
    : avgIV;
  const skewRatio = avgOTMPutIV / (avgOTMCallIV || 1);
  const skewDir   = skewRatio > 1.2 ? 'PUT_SKEW' : skewRatio < 0.85 ? 'CALL_SKEW' : 'NEUTRAL';
  const scoreD    = skewRatio > 1.5 || skewRatio < 0.7 ? 2 : skewRatio > 1.2 || skewRatio < 0.85 ? 1.5 : 1;

  // ── E. Strike OI & Volume / Max Pain (0–2 pts) ────────────────────────────
  const strikes = [...new Set([...calls.map(c=>c.strike), ...puts.map(p=>p.strike)])].sort((a,b)=>a-b);
  let maxPain = currentPrice, minPain = Infinity;
  for (const s of strikes) {
    const pain = calls.filter(c=>c.strike<=s).reduce((t,c)=>t+(c.openInterest||0),0)
               + puts.filter( p=>p.strike>=s).reduce((t,p)=>t+(p.openInterest||0),0);
    if (pain < minPain) { minPain = pain; maxPain = s; }
  }
  const unusualContracts = [...calls,...puts].filter(o =>
    (o.openInterest||0) > 0 && (o.volume||0) > (o.openInterest||0)*0.5 && (o.volume||0) > 300
  );
  const scoreE = unusualContracts.length > 3 ? 2 : unusualContracts.length > 0 ? 1.5 : 1;

  // ── Flags ──────────────────────────────────────────────────────────────────
  const badSpread = [...calls,...puts].some(o => ((o.ask||0)-(o.bid||0)) > 0.20 && (o.volume||0) > 50);
  const lowOI     = [...calls,...puts].every(o => (o.openInterest||0) < 500);

  // ── Final score ────────────────────────────────────────────────────────────
  const rawScore = scoreA + scoreB + scoreC + scoreD + scoreE;
  const optScore = Math.min(10, rawScore);

  const direction = flowDir !== 'NEUTRAL' ? flowDir
    : (pcRatio < 1 ? 'BULLISH' : 'BEARISH');

  // Best ATM call/put strike
  const bestCall = calls.reduce((b,c) => !b || Math.abs(c.strike-currentPrice) < Math.abs(b.strike-currentPrice) ? c : b, null);
  const bestPut  = puts.reduce( (b,p) => !b || Math.abs(p.strike-currentPrice) < Math.abs(b.strike-currentPrice) ? p : b, null);

  const bullets = [
    `P/C Ratio: ${pcRatio.toFixed(2)} → ${flowDir} | Call Vol: ${callVol.toLocaleString()} / Put Vol: ${putVol.toLocaleString()} | Call ASK-side: ${(callAskPct*100).toFixed(0)}%`,
    `Avg ATM IV: ${avgIV.toFixed(1)}% | IVP est: ${ivp.toFixed(0)} | Trade type: ${tradeType} | OTM Skew: ${skewDir} (ratio ${skewRatio.toFixed(2)})`,
    `Max Pain: $${maxPain} | Unusual contracts: ${unusualContracts.length} | ATM 40-60Δ vol: ${(atm4060Pct*100).toFixed(0)}%${badSpread ? ' ⚠️ Wide bid-ask' : ''}${lowOI ? ' ⚠️ Low OI' : ''}`
  ];

  return {
    score: Math.round(optScore * 10) / 10,
    direction,
    ivp: Math.round(ivp),
    avgIV: Math.round(avgIV * 10) / 10,
    tradeType,
    pcRatio: Math.round(pcRatio * 100) / 100,
    maxPain,
    keyStrikes: [bestCall?.strike, bestPut?.strike].filter(Boolean),
    skewDir,
    bullets,
    flags: { badSpread, lowOI }
  };
}

module.exports = { scoreOptions };
