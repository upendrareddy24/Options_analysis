const express  = require('express');
const router   = express.Router();
const { getUniverse }       = require('../lib/universe');
const { prefilterTickers }  = require('../lib/prefilter');
const { getRegime, analyzeTicker } = require('../lib/scanner');

router.get('/health', (_, res) => res.json({ status: 'ok', time: new Date().toISOString(), version: '2.0' }));

/**
 * GET /api/scan/stream
 * Server-Sent Events — 4-phase pipeline:
 *   Phase 1: Universe discovery   (top 50 most active options tickers)
 *   Phase 2: Pre-filter           (parallel quality gate → top 20)
 *   Phase 3: Market regime check  (SPY / QQQ / VIX)
 *   Phase 4: Deep analysis        (full 3-part scoring → top 10 picks)
 */
router.get('/scan/stream', async (req, res) => {
  res.setHeader('Content-Type',  'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection',    'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = (type, payload) => {
    try { res.write(`data: ${JSON.stringify({ type, ...payload })}\n\n`); } catch {}
  };

  let closed = false;
  req.on('close', () => { closed = true; });

  try {
    // ── Phase 1: Universe Discovery ─────────────────────────────────────────
    send('status', { message: 'Discovering most active options tickers…', phase: 'universe', progress: 3 });
    const { tickers: universe, source } = await getUniverse(50);
    send('universe', { tickers: universe, count: universe.length, source });
    send('status', {
      message: `Found ${universe.length} tickers via ${source === 'unusual_whales' ? 'Unusual Whales 🦈' : source === 'yahoo_screener' ? 'Yahoo Finance screener' : 'static fallback'}`,
      phase: 'universe', progress: 8
    });

    if (closed) return res.end();

    // ── Phase 2: Pre-filter ─────────────────────────────────────────────────
    send('status', { message: `Pre-filtering ${universe.length} tickers (6-rule quality gate)…`, phase: 'prefilter', progress: 10 });

    const { qualified, stats } = await prefilterTickers(universe, msg => {
      if (!closed) send('status', { message: msg, phase: 'prefilter', progress: 15 });
    });

    send('prefilter', {
      tickers:  qualified.map(q => q.ticker),
      count:    qualified.length,
      stats,
      skipped:  universe.length - qualified.length
    });
    send('status', {
      message: `Pre-filter complete: ${qualified.length}/${universe.length} passed (${stats.passRate}) — proceeding to deep analysis`,
      phase: 'prefilter', progress: 25
    });

    if (closed) return res.end();
    if (qualified.length === 0) {
      send('error', { message: 'No tickers passed the quality gate — market may be unusually quiet or data is delayed' });
      return res.end();
    }

    // ── Phase 3: Market Regime ──────────────────────────────────────────────
    send('status', { message: 'Checking market regime (SPY / QQQ / VIX)…', phase: 'regime', progress: 27 });
    const regime = await getRegime();
    send('regime', { regime });

    // ── Phase 4: Deep Analysis ──────────────────────────────────────────────
    const results = [];
    const total   = qualified.length;

    for (let i = 0; i < total; i++) {
      if (closed) break;
      const { ticker, metrics, rulesPass } = qualified[i];
      const baseProgress = 28 + ((i / total) * 65);

      send('status', {
        message:  `Deep analysis: ${ticker} (${i + 1}/${total}) — ${rulesPass}/6 rules passed`,
        phase:    'analyze',
        progress: Math.round(baseProgress)
      });

      const result = await analyzeTicker(
        ticker,
        { ...metrics, rulesPass },
        msg => { if (!closed) send('progress', { ticker, message: msg }); }
      );

      result.regime = regime.label;

      // Regime override: BAD regime blocks new trade entries
      if (regime.label === 'BAD' && result.decision === 'TAKE TRADE') {
        result.decision = 'NO TRADE (BAD Regime)';
      }

      results.push(result);
      send('ticker', result);

      // Rate-limit buffer
      if (i < total - 1) await new Promise(r => setTimeout(r, 250));
    }

    // ── Top 10 Picks ─────────────────────────────────────────────────────────
    const top10 = results
      .filter(r => r.decision === 'TAKE TRADE' && r.probability != null)
      .sort((a, b) => {
        if (b.probability !== a.probability) return b.probability - a.probability;
        return (b.optScore + b.chartScore) - (a.optScore + a.chartScore);
      })
      .slice(0, 10);

    send('top10', { trades: top10, date: new Date().toLocaleDateString() });
    send('complete', {
      message:   `Analysis complete — ${results.length} tickers deep-analyzed, ${top10.length} high-confidence trade picks`,
      progress:  100,
      total:     results.length,
      qualified: top10.length
    });

  } catch (err) {
    console.error('[Scan] Fatal error:', err);
    send('error', { message: err.message });
  } finally {
    res.end();
  }
});

module.exports = router;
