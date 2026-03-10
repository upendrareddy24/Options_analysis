const express = require('express');
const router  = express.Router();
const { UNIVERSE, getFlowScore, getRegime, analyzeTicker } = require('../lib/scanner');

router.get('/health', (_, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

/**
 * GET /api/scan/stream
 * Server-Sent Events: streams analysis results as each ticker is processed
 * Query params:
 *   tickers  — comma-separated custom list (optional; omit for auto-scan)
 *   max      — max tickers to analyze (default 10)
 */
router.get('/scan/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = (type, payload) => {
    try { res.write(`data: ${JSON.stringify({ type, ...payload })}\n\n`); } catch {}
  };

  req.on('close', () => { /* client disconnected */ });

  try {
    const customRaw = req.query.tickers;
    const maxCount  = Math.min(parseInt(req.query.max) || 10, 20);
    const customList = customRaw
      ? customRaw.split(',').map(t=>t.trim().toUpperCase()).filter(Boolean)
      : null;

    send('status', { message: 'Initializing scan...', phase: 'init', progress: 0 });

    // ── Phase 1: Flow scan or custom list ─────────────────────────────────
    let tickersToAnalyze;
    if (customList) {
      tickersToAnalyze = customList;
      send('status', { message: `Using custom list: ${tickersToAnalyze.join(', ')}`, phase: 'scan', progress: 5 });
    } else {
      send('status', { message: `Scanning ${UNIVERSE.length} tickers for unusual flow...`, phase: 'scan', progress: 5 });
      const flowResults = [];
      for (const t of UNIVERSE) {
        const f = await getFlowScore(t);
        flowResults.push(f);
        send('flow', { ticker: t, flowScore: parseFloat(f.flowScore.toFixed(3)), vol: f.totalVol });
      }
      tickersToAnalyze = flowResults
        .sort((a,b) => b.flowScore - a.flowScore)
        .slice(0, maxCount)
        .map(f => f.ticker);
      send('status', {
        message: `Top unusual flow: ${tickersToAnalyze.join(', ')}`,
        phase: 'scan', progress: 20,
        tickers: tickersToAnalyze
      });
    }

    // ── Phase 2: Regime ───────────────────────────────────────────────────
    send('status', { message: 'Checking market regime (SPY/QQQ/VIX)...', phase: 'regime', progress: 25 });
    const regime = await getRegime();
    send('regime', { regime });

    // ── Phase 3: Full analysis per ticker ────────────────────────────────
    const results = [];
    const total   = tickersToAnalyze.length;

    for (let i = 0; i < total; i++) {
      const ticker  = tickersToAnalyze[i];
      const baseProgress = 25 + ((i / total) * 65);
      send('status', {
        message: `Analyzing ${ticker} (${i+1}/${total})...`,
        phase: 'analyze',
        progress: Math.round(baseProgress)
      });

      const result = await analyzeTicker(ticker, (msg) => send('progress', { ticker, message: msg }));
      result.regime = regime.label;

      // Regime override
      if (regime.label === 'BAD' && result.decision === 'TAKE TRADE') {
        result.decision = 'NO TRADE (BAD Regime)';
      }

      results.push(result);
      send('ticker', result);

      // Small delay to avoid rate limiting
      await new Promise(r => setTimeout(r, 300));
    }

    // ── Phase 4: Top 5 ────────────────────────────────────────────────────
    const top10 = results
      .filter(r => r.decision === 'TAKE TRADE' && r.probability != null)
      .sort((a,b) => {
        if (b.probability !== a.probability) return b.probability - a.probability;
        return (b.optScore + b.chartScore) - (a.optScore + a.chartScore);
      })
      .slice(0, 10);

    send('top5', { trades: top10, date: new Date().toLocaleDateString() });
    send('complete', {
      message: `Analysis complete — ${results.length} tickers processed`,
      progress: 100,
      total: results.length,
      qualified: top10.length
    });

  } catch (err) {
    send('error', { message: err.message });
  } finally {
    res.end();
  }
});

module.exports = router;
