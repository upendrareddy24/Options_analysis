/**
 * Stage 1 Pre-filter — Expert options quality gate
 *
 * A ticker must pass ≥ 4 of 6 expert rules to proceed to deep analysis.
 * Runs in parallel batches for speed (~15-20 seconds for 50 tickers).
 *
 * Rules defined by a 50-year options trading veteran:
 *   R1. ≥ 3 strikes with Open Interest > 5,000 (institutional presence)
 *   R2. Total options volume > 50,000 contracts today (real activity)
 *   R3. Decisive P/C ratio (< 0.5 strongly bullish OR > 1.8 strongly bearish)
 *   R4. At least one unusual contract (vol > 2× OI, vol > 500) — smart money signal
 *   R5. Price > $5 (no micro-cap/penny behavior)
 *   R6. Total Open Interest > 100,000 (liquid enough to trade cleanly)
 */
const yf = require('yahoo-finance2').default;
yf.setGlobalConfig({ validation: { logErrors: false } });

async function quickOptionsCheck(ticker) {
  try {
    const [optsRes, quoteRes] = await Promise.allSettled([
      yf.options(ticker, { formatted: false }),
      yf.quote(ticker)
    ]);

    const q = quoteRes.status === 'fulfilled' ? quoteRes.value : null;
    const o = optsRes.status  === 'fulfilled' ? optsRes.value  : null;

    if (!q || !o?.options?.length) {
      return { ticker, passes: false, preScore: 0, reason: 'No data' };
    }

    const front  = o.options[0];
    const calls  = front?.calls || [];
    const puts   = front?.puts  || [];
    const all    = [...calls, ...puts];
    const price  = q.regularMarketPrice || 0;

    if (!all.length) return { ticker, passes: false, preScore: 0, reason: 'Empty chain' };

    // ── Metrics ──────────────────────────────────────────────────────────────
    const totalVol      = all.reduce((s, x) => s + (x.volume       || 0), 0);
    const totalOI       = all.reduce((s, x) => s + (x.openInterest || 0), 0);
    const callVol       = calls.reduce((s, x) => s + (x.volume     || 0), 0);
    const putVol        = puts.reduce( (s, x) => s + (x.volume     || 0), 0);
    const pcRatio       = callVol > 0 ? putVol / callVol : 99;
    const highOIStrikes = all.filter(x => (x.openInterest || 0) > 5000).length;
    const unusualContracts = all.filter(x =>
      (x.volume || 0) > 500 &&
      (x.openInterest || 0) > 0 &&
      (x.volume / x.openInterest) > 2
    );

    // ── Six Rules ─────────────────────────────────────────────────────────────
    const r1 = highOIStrikes >= 3;                        // institutional presence
    const r2 = totalVol > 50000;                          // real daily activity
    const r3 = pcRatio < 0.5 || pcRatio > 1.8;           // decisive directional flow
    const r4 = unusualContracts.length > 0;               // unusual/smart-money flow
    const r5 = price > 5;                                 // no penny behavior
    const r6 = totalOI > 100000;                          // tradeable liquidity

    const rulesPass = [r1, r2, r3, r4, r5, r6].filter(Boolean).length;
    const passes    = rulesPass >= 4;

    // Pre-score: volume weight + OI quality + rules count
    const volNorm  = Math.min(totalVol / 500000, 1);      // normalize at 500K
    const oiNorm   = Math.min(highOIStrikes / 10, 1);     // normalize at 10 strikes
    const ruleNorm = rulesPass / 6;
    const preScore = Math.round((volNorm * 40) + (oiNorm * 30) + (ruleNorm * 30));

    return {
      ticker,
      passes,
      preScore,
      rulesPass,
      metrics: {
        price:         Math.round(price * 100) / 100,
        totalVol,
        totalOI,
        callVol,
        putVol,
        pcRatio:       Math.round(pcRatio * 100) / 100,
        highOIStrikes,
        unusualCount:  unusualContracts.length
      },
      rules: { r1, r2, r3, r4, r5, r6 }
    };
  } catch (e) {
    return { ticker, passes: false, preScore: 0, reason: e.message };
  }
}

async function prefilterTickers(tickers, onProgress) {
  const BATCH_SIZE = 8;
  const results = [];

  for (let i = 0; i < tickers.length; i += BATCH_SIZE) {
    const batch = tickers.slice(i, i + BATCH_SIZE);
    onProgress?.(`Pre-filtering batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.join(', ')}`);
    const batchResults = await Promise.allSettled(batch.map(quickOptionsCheck));
    batchResults.forEach(r => {
      if (r.status === 'fulfilled') results.push(r.value);
    });
    // Small rate-limit buffer between batches
    if (i + BATCH_SIZE < tickers.length) {
      await new Promise(r => setTimeout(r, 300));
    }
  }

  const qualified = results
    .filter(r => r.passes)
    .sort((a, b) => b.preScore - a.preScore)
    .slice(0, 20);

  const stats = {
    total:     tickers.length,
    qualified: qualified.length,
    passRate:  `${Math.round((qualified.length / Math.max(tickers.length, 1)) * 100)}%`
  };

  return { qualified, stats };
}

module.exports = { prefilterTickers, quickOptionsCheck };
