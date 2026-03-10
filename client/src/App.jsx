import { useState, useEffect, useRef, useCallback } from 'react';

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (v, d = 1) => (v == null ? '—' : Number(v).toFixed(d));

function decisionBadge(d) {
  if (!d) return <span className="badge badge-notrade">—</span>;
  if (d.includes('TAKE'))    return <span className="badge badge-take">{d}</span>;
  if (d.includes('WATCH'))   return <span className="badge badge-watch">{d}</span>;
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

// ── ExpandableRow ─────────────────────────────────────────────────────────────
function ExpandableRow({ r }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr className={`${rowClass(r.decision || '')} animate-in`}>
        <td className="ticker-cell">{r.ticker}</td>
        <td>
          <span className={r.bias === 'BULLISH' ? 'bull-text' : 'bear-text'}>
            {r.bias || '—'}
          </span>
        </td>
        <td style={{ color: scoreColor(r.optScore) }}>{fmt(r.optScore)}</td>
        <td style={{ color: scoreColor(r.chartScore) }}>{fmt(r.chartScore)}</td>
        <td style={{ color: scoreColor(r.catScore) }}>{fmt(r.catScore)}</td>
        <td className="prob-text">{r.probability != null ? `${fmt(r.probability)}%` : '—'}</td>
        <td>
          {r.regime ? (
            <span className={`badge regime-pill regime-${r.regime}`}>{r.regime}</span>
          ) : '—'}
        </td>
        <td>
          {r.tradeType && r.tradeType !== 'NO TRADE' ? (
            <span className={`badge ${tradeTypeClass(r.tradeType)}`}>{r.tradeType}</span>
          ) : <span className="muted-text">{r.tradeType || '—'}</span>}
        </td>
        <td className="muted-text">{r.duration || '—'}</td>
        <td style={{ color: 'var(--cyan)' }}>{r.strike || '—'}</td>
        <td className="muted-text">{r.expiry || '—'}</td>
        <td style={{ color: 'var(--bull)' }}>{r.entry || '—'}</td>
        <td className="muted-text" style={{ fontSize: 10 }}>{r.invalidation || '—'}</td>
        <td>{decisionBadge(r.decision)}</td>
        <td>
          <button className="expand-btn" onClick={() => setOpen(o => !o)}>
            {open ? '▲' : '▼'}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="detail-row">
          <td colSpan={15}>
            <div className="detail-grid">
              <div className="detail-section">
                <div className="detail-section-title">⚡ Options Analysis ({fmt(r.optScore)}/10)</div>
                {(r.optDetail?.bullets || ['No data']).map((b, i) => (
                  <div key={i} className="detail-bullet">• {b}</div>
                ))}
              </div>
              <div className="detail-section">
                <div className="detail-section-title">📊 Chart Analysis ({fmt(r.chartScore)}/10)</div>
                {(r.chartDetail?.bullets || ['No data']).map((b, i) => (
                  <div key={i} className="detail-bullet">• {b}</div>
                ))}
              </div>
              <div className="detail-section">
                <div className="detail-section-title">🎯 Catalyst Analysis ({fmt(r.catScore)}/10)</div>
                {(r.catDetail?.bullets || ['No data']).map((b, i) => (
                  <div key={i} className="detail-bullet">• {b}</div>
                ))}
                {r.reason && <div className="detail-bullet" style={{ color: 'var(--bear)' }}>⚠ {r.reason}</div>}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ── TradeCard ─────────────────────────────────────────────────────────────────
function TradeCard({ r, rank }) {
  return (
    <div className={`trade-card ${r.bias === 'BULLISH' ? 'bull-card' : 'bear-card'}`}
         style={{ animationDelay: `${rank * 0.1}s` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="card-rank">#{rank + 1} RANKED</div>
        <span className={`badge ${r.bias === 'BULLISH' ? 'badge-bull' : 'badge-bear'}`}>{r.bias}</span>
      </div>
      <div className="card-header">
        <span className={`card-ticker ${r.bias === 'BULLISH' ? 'bull-text' : 'bear-text'}`}>
          {r.ticker}
        </span>
        <div style={{ textAlign: 'right' }}>
          <div className="card-prob">{fmt(r.probability)}<span>%</span></div>
          <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>PROBABILITY</div>
        </div>
      </div>
      <div>
        <span className={`card-type ${tradeTypeClass(r.tradeType)}`}>{r.tradeType}</span>
        <span style={{ marginLeft: 8, fontSize: 10, color: 'var(--muted)' }}>{r.duration}</span>
      </div>
      <div className="card-scores">
        {[['OPT', r.optScore], ['CHART', r.chartScore], ['CAT', r.catScore]].map(([l, v]) => (
          <div className="score-box" key={l}>
            <div className="score-label">{l}</div>
            <div className="score-val" style={{ color: scoreColor(v) }}>{fmt(v)}</div>
          </div>
        ))}
      </div>
      <div className="card-details">
        {[
          ['Strike',  r.strike],
          ['Expiry',  r.expiry],
          ['Entry',   r.entry],
          ['Price',   `$${r.currentPrice}`],
          ['Regime',  r.regime],
        ].map(([k, v]) => (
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
    </div>
  );
}

// ── Google Sheets Row Generator ───────────────────────────────────────────────
function buildSheetRow(r) {
  const today = new Date().toLocaleDateString();
  return [
    today,
    r.ticker,
    r.bias || 'NEUTRAL',
    fmt(r.optScore),
    fmt(r.chartScore),
    fmt(r.catScore),
    r.probability != null ? fmt(r.probability) : '—',
    r.regime || '—',
    r.tradeType || '—',
    r.duration || '—',
    r.strike || '—',
    r.expiry || '—',
    r.entry || '—',
    r.invalidation || '—',
    r.decision || '—'
  ].join('\t');
}

const SHEET_HEADER =
  'Date\tTicker\tBias\tOPT Score\tChart Score\tCat Score\tProbability\tRegime\tTrade Type\tDuration\tStrike\tExpiry\tEntry Price\tInvalidation\tDecision';

// ── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [scanState,   setScanState]   = useState('idle');
  const [status,      setStatus]      = useState('Ready — click SCAN to start analysis');
  const [progress,    setProgress]    = useState(0);
  const [regime,      setRegime]      = useState(null);
  const [results,     setResults]     = useState([]);
  const [topFive,     setTopFive]     = useState([]);
  const [tickers,     setTickers]     = useState('');
  const [maxCount,    setMaxCount]    = useState(15);
  const [clock,       setClock]       = useState('');
  const [copied,      setCopied]      = useState(false);
  const [countdown,   setCountdown]   = useState('');
  const [autoFired,   setAutoFired]   = useState(false);
  const esRef = useRef(null);
  const startScanRef = useRef(null);

  // Auto-scan trigger (used by the clock effect)
  const triggerAutoScan = useCallback(() => {
    if (startScanRef.current) startScanRef.current();
  }, []);

  // Clock + countdown to 3:30 PM ET + auto-fire on weekdays
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(now.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' }));

      // ET offset (UTC-5 EST; close enough without DST library)
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const et = new Date(utc + (-300) * 60000);
      const h = et.getHours(), m = et.getMinutes(), s = et.getSeconds();
      const dow = et.getDay();
      const isWeekday = dow >= 1 && dow <= 5;

      const todayTarget = new Date(et);
      todayTarget.setHours(15, 30, 0, 0);

      // Auto-fire exactly at 3:30:00 – 3:30:09 ET on weekdays (once per day)
      if (isWeekday && h === 15 && m === 30 && s < 10 && !autoFired) {
        setAutoFired(true);
        setTimeout(() => setAutoFired(false), 8 * 3600 * 1000);
        triggerAutoScan();
      }

      // Countdown label
      if (isWeekday) {
        if (et < todayTarget) {
          const diff = Math.floor((todayTarget - et) / 1000);
          const ch = String(Math.floor(diff / 3600)).padStart(2,'0');
          const cm = String(Math.floor((diff % 3600) / 60)).padStart(2,'0');
          const cs = String(diff % 60).padStart(2,'0');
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
    setTopFive([]);
    setProgress(0);
    setRegime(null);
    setScanState('scanning');

    const params = new URLSearchParams({ max: maxCount });
    if (tickers.trim()) params.set('tickers', tickers.trim());
    const url = `/api/scan/stream?${params}`;

    const es = new EventSource(url);
    esRef.current = es;

    es.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      switch (msg.type) {
        case 'status':
          setStatus(msg.message);
          if (msg.progress != null) setProgress(msg.progress);
          break;
        case 'regime':
          setRegime(msg.regime);
          break;
        case 'ticker':
          setResults(prev => [...prev, msg]);
          break;
        case 'top5':
          setTopFive(msg.trades || []);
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
        default:
          break;
      }
    };
    es.onerror = () => {
      setScanState('error');
      setStatus('Connection error — check server is running on port 3001');
      es.close();
    };
  }, [tickers, maxCount]);

  // Keep ref in sync so the auto-scheduler can call it
  useEffect(() => { startScanRef.current = startScan; }, [startScan]);

  const stopScan = () => {
    esRef.current?.close();
    setScanState('idle');
    setStatus('Scan stopped by user');
  };

  const sheetContent = [SHEET_HEADER, ...results.map(buildSheetRow)].join('\n');

  const copySheet = () => {
    navigator.clipboard.writeText(sheetContent).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const isScanning = scanState === 'scanning';

  return (
    <div className="app-shell">
      {/* ── Header ── */}
      <header className="header">
        <div className="header-logo">OFA <span>▸</span> OPTIONS FLOW ANALYZER</div>
        <div className="header-meta">
          {regime && (
            <span className={`regime-pill regime-${regime.label} ${isScanning ? 'pulse' : ''}`}>
              REGIME: {regime.label}  |  VIX {regime.vix}
            </span>
          )}
          <span className={`countdown-pill ${countdown.includes('OPEN') ? 'countdown-open' : ''}`}>
            {countdown}
          </span>
          <span className="header-time">{clock}</span>
          <span className="muted-text">{results.length} analyzed</span>
        </div>
      </header>

      {/* ── Scan Panel ── */}
      <div className="scan-panel">
        <span className="scan-label">TICKERS</span>
        <input
          className="scan-input"
          placeholder="Leave blank for auto-scan  |  Or: AAPL, NVDA, TSLA"
          value={tickers}
          onChange={e => setTickers(e.target.value)}
          disabled={isScanning}
        />
        <span className="scan-label">MAX</span>
        <select className="max-select" value={maxCount} onChange={e => setMaxCount(Number(e.target.value))} disabled={isScanning}>
          {[5,8,10,12,15,20].map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        {isScanning
          ? <button className="btn-stop" onClick={stopScan}>■ STOP</button>
          : <button className="btn-scan" onClick={startScan}>▶ SCAN NOW</button>
        }
        <span className="muted-text" style={{ fontSize: 10 }}>
          {scanState === 'complete' ? `✓ Done — ${topFive.length} trades qualified` : ''}
        </span>
      </div>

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
        {/* ── Running Table ── */}
        <div>
          <div className="section-header">
            <span className="section-title">Live Analysis Feed</span>
            <div className="section-line" />
            <span className="section-count">{results.length} tickers</span>
          </div>

          {results.length === 0 ? (
            <div className="empty-state">
              <div className="icon">📡</div>
              <div>Hit SCAN NOW to begin — results stream in real-time as each ticker is analyzed</div>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="results-table">
                <thead>
                  <tr>
                    {['Ticker','Bias','OPT','Chart','Cat','Prob%','Regime','Type','Duration','Strike','Expiry','Entry','Invalidation','Decision',''].map(h => (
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

        {/* ── Top 5 ── */}
        {topFive.length > 0 && (
          <div className="animate-fade">
            <div className="section-header">
              <span className="section-title" style={{ color: 'var(--bull)' }}>
                🏆 Top {topFive.length} Confirmed Trades — {new Date().toLocaleDateString()}
              </span>
              <div className="section-line" />
              <span className="section-count">sorted by probability ↓</span>
            </div>
            <div className="top5-grid">
              {topFive.map((r, i) => <TradeCard key={r.ticker} r={r} rank={i} />)}
            </div>
          </div>
        )}

        {/* ── Google Sheets Export ── */}
        {results.length > 0 && (
          <div>
            <div className="section-header">
              <span className="section-title">Google Sheets Export</span>
              <div className="section-line" />
            </div>
            <div className="export-section">
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                Tab-separated, paste-ready. All analyzed tickers included. Updates live.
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
