import { useState, useEffect, useRef, useCallback } from 'react';

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (v, d = 1) => (v == null ? '—' : Number(v).toFixed(d));

function decisionBadge(d) {
  if (!d) return <span className="badge badge-notrade">—</span>;
  if (d.includes('TAKE'))  return <span className="badge badge-take">{d}</span>;
  if (d.includes('WATCH')) return <span className="badge badge-watch">{d}</span>;
  return <span className="badge badge-notrade">{d}</span>;
}

function tradeTypeClass(t = '') {
  t = t.toUpperCase();
  if (t.includes('BUY CALL'))  return 'type-buy-call';
  if (t.includes('SELL PUT'))  return 'type-sell-put';
  if (t.includes('BUY PUT'))   return 'type-buy-put';
  if (t.includes('SELL CALL')) return 'type-sell-call';
  return '';
}

function rowClass(d = '') {
  if (d.includes('TAKE'))  return 'row-take';
  if (d.includes('WATCH')) return 'row-watch';
  if (d === 'ERROR')       return 'row-error';
  return 'row-notrade';
}

function scoreColor(s) {
  if (s == null) return 'var(--muted)';
  if (s >= 8) return 'var(--bull)';
  if (s >= 6) return 'var(--watch)';
  return 'var(--bear)';
}

// ── 4-Point Summary Card ─────────────────────────────────────────────────────
function FourPointCard({ s4 }) {
  if (!s4) return null;
  return (
    <div className="four-pt-card">
      <div className="four-pt-row">
        <div className="four-pt-num">①</div>
        <div>
          <div className="four-pt-label">WHY SELECTED</div>
          <div className="four-pt-text">{s4.whySelected}</div>
        </div>
      </div>
      <div className="four-pt-row">
        <div className="four-pt-num">②</div>
        <div>
          <div className="four-pt-label">CONFIDENCE DRIVERS</div>
          {(s4.confidenceDrivers || []).map((d, i) => (
            <div key={i} className="four-pt-text four-pt-bullet">• {d}</div>
          ))}
        </div>
      </div>
      <div className="four-pt-row">
        <div className="four-pt-num">③</div>
        <div>
          <div className="four-pt-label">CATALYST / NEWS</div>
          <div className="four-pt-text">{s4.catalyst}</div>
        </div>
      </div>
      <div className="four-pt-row">
        <div className="four-pt-num">④</div>
        <div>
          <div className="four-pt-label">RISK / INVALIDATION</div>
          <div className="four-pt-text four-pt-risk">{s4.risk}</div>
        </div>
      </div>
    </div>
  );
}

// ── ExpandableRow ─────────────────────────────────────────────────────────────
function ExpandableRow({ r }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr className={`${rowClass(r.decision || '')} animate-in`}>
        <td className="ticker-cell">{r.ticker}</td>
        <td><span className={r.bias === 'BULLISH' ? 'bull-text' : 'bear-text'}>{r.bias || '—'}</span></td>
        <td style={{ color: scoreColor(r.optScore) }}>{fmt(r.optScore)}</td>
        <td style={{ color: scoreColor(r.chartScore) }}>{fmt(r.chartScore)}</td>
        <td style={{ color: scoreColor(r.catScore) }}>{fmt(r.catScore)}</td>
        <td className="prob-text">{r.probability != null ? `${fmt(r.probability)}%` : '—'}</td>
        <td>{r.regime ? <span className={`badge regime-pill regime-${r.regime}`}>{r.regime}</span> : '—'}</td>
        <td>
          {r.tradeType && r.tradeType !== 'NO TRADE'
            ? <span className={`badge ${tradeTypeClass(r.tradeType)}`}>{r.tradeType}</span>
            : <span className="muted-text">{r.tradeType || '—'}</span>}
        </td>
        <td className="muted-text">{r.duration || '—'}</td>
        <td style={{ color: 'var(--cyan)' }}>{r.strike || '—'}</td>
        <td className="muted-text">{r.expiry || '—'}</td>
        <td style={{ color: 'var(--bull)' }}>{r.entry || '—'}</td>
        <td>{decisionBadge(r.decision)}</td>
        <td><button className="expand-btn" onClick={() => setOpen(o => !o)}>{open ? '▲' : '▼'}</button></td>
      </tr>
      {open && (
        <tr className="detail-row">
          <td colSpan={14}>
            <div className="detail-grid-2col">
              <div>
                <div className="detail-grid">
                  <div className="detail-section">
                    <div className="detail-section-title">⚡ Options ({fmt(r.optScore)}/10)</div>
                    {(r.optDetail?.bullets || ['No data']).map((b, i) => <div key={i} className="detail-bullet">• {b}</div>)}
                  </div>
                  <div className="detail-section">
                    <div className="detail-section-title">📊 Chart ({fmt(r.chartScore)}/10)</div>
                    {(r.chartDetail?.bullets || ['No data']).map((b, i) => <div key={i} className="detail-bullet">• {b}</div>)}
                  </div>
                  <div className="detail-section">
                    <div className="detail-section-title">🎯 Catalyst ({fmt(r.catScore)}/10)</div>
                    {(r.catDetail?.bullets || ['No data']).map((b, i) => <div key={i} className="detail-bullet">• {b}</div>)}
                    {r.reason && <div className="detail-bullet" style={{ color: 'var(--bear)' }}>⚠ {r.reason}</div>}
                  </div>
                </div>
              </div>
              {r.summary4pt && (
                <div>
                  <div className="detail-section-title" style={{ marginBottom: 8 }}>🧠 4-Point Confidence Summary</div>
                  <FourPointCard s4={r.summary4pt} />
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ── TradeCard (Top 10) ────────────────────────────────────────────────────────
function TradeCard({ r, rank }) {
  const [showFull, setShowFull] = useState(false);
  return (
    <div className={`trade-card ${r.bias === 'BULLISH' ? 'bull-card' : 'bear-card'}`}
         style={{ animationDelay: `${rank * 0.08}s` }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="card-rank">#{rank + 1} TOP PICK</div>
        <span className={`badge ${r.bias === 'BULLISH' ? 'badge-bull' : 'badge-bear'}`}>{r.bias}</span>
      </div>

      {/* Ticker + Probability */}
      <div className="card-header">
        <span className={`card-ticker ${r.bias === 'BULLISH' ? 'bull-text' : 'bear-text'}`}>{r.ticker}</span>
        <div style={{ textAlign: 'right' }}>
          <div className="card-prob">{fmt(r.probability)}<span>%</span></div>
          <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>CONFIDENCE</div>
        </div>
      </div>

      {/* Trade type */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className={`card-type ${tradeTypeClass(r.tradeType)}`}>{r.tradeType}</span>
        <span style={{ fontSize: 10, color: 'var(--muted)' }}>{r.duration}</span>
      </div>

      {/* Scores */}
      <div className="card-scores">
        {[['OPT', r.optScore], ['CHART', r.chartScore], ['CAT', r.catScore]].map(([l, v]) => (
          <div className="score-box" key={l}>
            <div className="score-label">{l}</div>
            <div className="score-val" style={{ color: scoreColor(v) }}>{fmt(v)}</div>
          </div>
        ))}
      </div>

      {/* Trade Details */}
      <div className="card-details">
        {[['Strike', r.strike], ['Expiry', r.expiry], ['Entry', r.entry], ['Price', `$${r.currentPrice}`], ['Regime', r.regime]].map(([k, v]) => (
          <div className="card-row" key={k}>
            <span className="card-key">{k}</span>
            <span className="card-val">{v || '—'}</span>
          </div>
        ))}
        <div className="card-row">
          <span className="card-key">Invalidation</span>
          <span className="card-invalidation">{r.invalidation || '—'}</span>
        </div>
      </div>

      {/* 4-Point Summary toggle */}
      {r.summary4pt && (
        <>
          <button className="toggle-4pt" onClick={() => setShowFull(s => !s)}>
            {showFull ? '▲ Hide Analysis' : '▼ Show 4-Point Analysis'}
          </button>
          {showFull && <FourPointCard s4={r.summary4pt} />}
        </>
      )}
    </div>
  );
}

// ── Google Sheets row builder ─────────────────────────────────────────────────
function buildSheetRow(r) {
  const today = new Date().toLocaleDateString();
  return [today, r.ticker, r.bias || 'NEUTRAL', fmt(r.optScore), fmt(r.chartScore), fmt(r.catScore),
    r.probability != null ? fmt(r.probability) : '—', r.regime || '—', r.tradeType || '—',
    r.duration || '—', r.strike || '—', r.expiry || '—', r.entry || '—', r.invalidation || '—', r.decision || '—'
  ].join('\t');
}

const SHEET_HEADER = 'Date\tTicker\tBias\tOPT Score\tChart Score\tCat Score\tProbability\tRegime\tTrade Type\tDuration\tStrike\tExpiry\tEntry Price\tInvalidation\tDecision';

// ── PreFilterPanel ────────────────────────────────────────────────────────────
function PreFilterPanel({ universeInfo, prefilterInfo }) {
  if (!universeInfo) return null;
  return (
    <div className="prefilter-panel">
      <div className="pf-block">
        <div className="pf-label">UNIVERSE</div>
        <div className="pf-val">{universeInfo.count}</div>
        <div className="pf-sub">{universeInfo.source === 'unusual_whales' ? '🦈 Unusual Whales' : universeInfo.source === 'yahoo_screener' ? '📊 Yahoo Screener' : '📋 Static List'}</div>
      </div>
      <div className="pf-arrow">→</div>
      <div className="pf-block">
        <div className="pf-label">QUALITY GATE</div>
        <div className="pf-val" style={{ color: 'var(--watch)' }}>6 Rules</div>
        <div className="pf-sub">≥4/6 to pass</div>
      </div>
      <div className="pf-arrow">→</div>
      <div className="pf-block">
        <div className="pf-label">QUALIFIED</div>
        <div className="pf-val" style={{ color: 'var(--bull)' }}>{prefilterInfo ? prefilterInfo.count : '…'}</div>
        <div className="pf-sub">{prefilterInfo ? `${prefilterInfo.stats?.passRate || '?'} pass rate` : 'pending'}</div>
      </div>
      <div className="pf-arrow">→</div>
      <div className="pf-block">
        <div className="pf-label">DEEP ANALYSIS</div>
        <div className="pf-val" style={{ color: 'var(--cyan)' }}>Top 20</div>
        <div className="pf-sub">Full 3-part score</div>
      </div>
      <div className="pf-arrow">→</div>
      <div className="pf-block">
        <div className="pf-label">OUTPUT</div>
        <div className="pf-val" style={{ color: 'var(--purple)' }}>Top 10</div>
        <div className="pf-sub">Ranked picks</div>
      </div>
    </div>
  );
}

// ── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [scanState,     setScanState]     = useState('idle');
  const [status,        setStatus]        = useState('Ready — click SCAN NOW or wait for auto-scan at 3:30 PM ET');
  const [progress,      setProgress]      = useState(0);
  const [regime,        setRegime]        = useState(null);
  const [results,       setResults]       = useState([]);
  const [topTrades,     setTopTrades]     = useState([]);
  const [clock,         setClock]         = useState('');
  const [countdown,     setCountdown]     = useState('');
  const [copied,        setCopied]        = useState(false);
  const [autoFired,     setAutoFired]     = useState(false);
  const [universeInfo,  setUniverseInfo]  = useState(null);
  const [prefilterInfo, setPrefilterInfo] = useState(null);
  const esRef       = useRef(null);
  const startScanRef = useRef(null);

  // Expose triggerAutoScan via ref so clock effect can call it
  const triggerAutoScan = useCallback(() => { startScanRef.current?.(); }, []);

  // Clock + countdown + 3:30 PM ET auto-trigger
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(now.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' }));

      // ET ≈ UTC-5 (does not adjust for DST — close enough for a 3:30 trigger)
      const et = new Date(now.getTime() + now.getTimezoneOffset() * 60000 + (-300) * 60000);
      const h = et.getHours(), m = et.getMinutes(), s = et.getSeconds();
      const dow = et.getDay();
      const isWeekday = dow >= 1 && dow <= 5;

      const target = new Date(et); target.setHours(15, 30, 0, 0);

      // Auto-fire at exactly 3:30:00–3:30:09 ET on weekdays
      if (isWeekday && h === 15 && m === 30 && s < 10 && !autoFired) {
        setAutoFired(true);
        setTimeout(() => setAutoFired(false), 8 * 3600 * 1000);
        triggerAutoScan();
      }

      // Countdown label
      if (isWeekday) {
        if (et < target) {
          const diff = Math.floor((target - et) / 1000);
          const ch = String(Math.floor(diff / 3600)).padStart(2, '0');
          const cm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
          const cs = String(diff % 60).padStart(2, '0');
          setCountdown(`Auto-scan in ${ch}:${cm}:${cs}`);
        } else if (h === 15 && m >= 30 && m < 60) {
          setCountdown('🟢 SCAN WINDOW OPEN');
        } else {
          setCountdown('Next scan: tomorrow 3:30 ET');
        }
      } else {
        setCountdown('Next scan: Mon 3:30 PM ET');
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [autoFired, triggerAutoScan]);

  const startScan = useCallback(() => {
    if (esRef.current) esRef.current.close();
    setResults([]);
    setTopTrades([]);
    setProgress(0);
    setRegime(null);
    setUniverseInfo(null);
    setPrefilterInfo(null);
    setScanState('scanning');
    setStatus('Initializing scan…');

    const es = new EventSource('/api/scan/stream');
    esRef.current = es;

    es.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      switch (msg.type) {
        case 'status':
          setStatus(msg.message);
          if (msg.progress != null) setProgress(msg.progress);
          break;
        case 'universe':
          setUniverseInfo({ count: msg.count, source: msg.source });
          break;
        case 'prefilter':
          setPrefilterInfo({ count: msg.count, stats: msg.stats });
          break;
        case 'regime':
          setRegime(msg.regime);
          break;
        case 'ticker':
          setResults(prev => [...prev, msg]);
          break;
        case 'top10':
          setTopTrades(msg.trades || []);
          break;
        case 'complete':
          setScanState('complete');
          setStatus(msg.message);
          setProgress(100);
          es.close();
          break;
        case 'error':
          setScanState('error');
          setStatus(`Error: ${msg.message}`);
          es.close();
          break;
        default: break;
      }
    };
    es.onerror = () => {
      setScanState('error');
      setStatus('Connection error — ensure server is running on port 3001');
      es.close();
    };
  }, []);

  // Keep ref in sync
  useEffect(() => { startScanRef.current = startScan; }, [startScan]);

  const stopScan = () => {
    esRef.current?.close();
    setScanState('idle');
    setStatus('Scan stopped by user');
  };

  const sheetContent = [SHEET_HEADER, ...results.map(buildSheetRow)].join('\n');
  const copySheet = () => {
    navigator.clipboard.writeText(sheetContent).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    });
  };

  const isScanning = scanState === 'scanning';
  const qualifiedResults = results.filter(r => r.decision === 'TAKE TRADE');

  return (
    <div className="app-shell">
      {/* ── Header ── */}
      <header className="header">
        <div className="header-left">
          <div className="header-logo">OFA <span>▸</span> OPTIONS FLOW ANALYZER</div>
          <div className="header-version">v2.0 — Dynamic Universe</div>
        </div>
        <div className="header-meta">
          {regime && (
            <span className={`regime-pill regime-${regime.label} ${isScanning ? 'pulse' : ''}`}>
              REGIME: {regime.label} | VIX {regime.vix}
            </span>
          )}
          <span className={`countdown-pill ${countdown.includes('OPEN') ? 'countdown-open' : ''}`}>
            {countdown || '—'}
          </span>
          <span className="header-time">{clock}</span>
          {results.length > 0 && (
            <span className="muted-text">{qualifiedResults.length} qualified / {results.length} analyzed</span>
          )}
        </div>
      </header>

      {/* ── Scan Controls ── */}
      <div className="scan-panel">
        <div className="scan-info">
          <span className="scan-info-icon">📡</span>
          <span>Dynamic scan: top 50 most active options tickers → quality gate → deep analysis → top 10 picks</span>
        </div>
        <div className="scan-btns">
          {isScanning
            ? <button className="btn-stop" onClick={stopScan}>■ STOP SCAN</button>
            : <button className="btn-scan" onClick={startScan}>▶ SCAN NOW</button>
          }
        </div>
        {scanState === 'complete' && (
          <div className="scan-done">✓ Complete — {topTrades.length} trade picks</div>
        )}
      </div>

      {/* ── Pipeline Visual ── */}
      <PreFilterPanel universeInfo={universeInfo} prefilterInfo={prefilterInfo} />

      {/* ── Progress bar ── */}
      <div className="progress-bar-track">
        <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
        {isScanning && <div className="progress-bar-scan" />}
      </div>

      {/* ── Status bar ── */}
      <div className="status-bar">
        <div className={`status-dot ${isScanning ? 'pulsing' : ''}`} />
        <span>{status}</span>
      </div>

      <div className="main-content">
        {/* ── Top 10 Picks ── */}
        {topTrades.length > 0 && (
          <div className="animate-fade">
            <div className="section-header">
              <span className="section-title" style={{ color: 'var(--bull)' }}>
                🏆 Top {topTrades.length} High-Confidence Trade Picks — {new Date().toLocaleDateString()}
              </span>
              <div className="section-line" />
              <span className="section-count">sorted by confidence ↓ • expand each card for 4-point analysis</span>
            </div>
            <div className="top10-grid">
              {topTrades.map((r, i) => <TradeCard key={r.ticker} r={r} rank={i} />)}
            </div>
          </div>
        )}

        {/* ── Live Analysis Feed ── */}
        <div>
          <div className="section-header">
            <span className="section-title">Live Analysis Feed</span>
            <div className="section-line" />
            <span className="section-count">{results.length} tickers analyzed</span>
          </div>

          {results.length === 0 ? (
            <div className="empty-state">
              <div className="icon">📡</div>
              <div>Hit SCAN NOW — results stream in real-time as each ticker completes deep analysis</div>
              <div style={{ marginTop: 8, fontSize: 11, color: 'var(--muted)' }}>
                Or wait for the 3:30 PM ET auto-scan (weekdays only)
              </div>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="results-table">
                <thead>
                  <tr>
                    {['Ticker','Bias','OPT','Chart','Cat','Prob%','Regime','Type','Duration','Strike','Expiry','Entry','Decision',''].map(h => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => <ExpandableRow key={r.ticker + i} r={r} />)}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Google Sheets Export ── */}
        {results.length > 0 && (
          <div>
            <div className="section-header">
              <span className="section-title">Google Sheets Export</span>
              <div className="section-line" />
            </div>
            <div className="export-section">
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                Tab-separated — copy and paste directly into Google Sheets. Updates live as tickers complete.
              </div>
              <textarea className="export-textarea" readOnly value={sheetContent} />
              <button className="btn-copy" onClick={copySheet}>
                {copied ? '✓ Copied!' : '⎘ Copy to Clipboard'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
