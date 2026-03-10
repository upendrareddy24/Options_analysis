/**
 * Universe Discovery
 * Primary  : Unusual Whales API  (set UNUSUAL_WHALES_KEY env var)
 * Fallback : Yahoo Finance "Most Active" screener
 * Last resort: curated high-options-volume static list
 */
const yf = require('yahoo-finance2').default;
yf.setGlobalConfig({ validation: { logErrors: false } });
const https = require('https');
const { URL } = require('url');

// ── Static fallback (high-options-volume tickers) ─────────────────────────────
const STATIC_FALLBACK = [
  'SPY','QQQ','AAPL','NVDA','TSLA','AMD','META','AMZN','MSFT','GOOGL',
  'NFLX','COIN','PLTR','RIVN','SOFI','GME','MARA','ARM','AVGO','IWM',
  'SMCI','MU','UBER','SNAP','DKNG','XOM','JPM','BAC','GS','MS',
  'BABA','NIO','F','GM','AAL','DAL','INTC','PYPL','SQ','HOOD',
  'RBLX','ABNB','LYFT','ROKU','DOCU','ZM','PLUG','AMC','MSTR','ARKK'
];

// ── HTTPS helper ──────────────────────────────────────────────────────────────
function httpsGet(urlStr, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const options = {
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        ...extraHeaders
      },
      timeout: 8000
    };
    const req = https.get(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('JSON parse error: ' + data.slice(0, 200))); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
  });
}

// ── Primary: Unusual Whales ───────────────────────────────────────────────────
async function getFromUnusualWhales(limit) {
  const key = process.env.UNUSUAL_WHALES_KEY;
  // Try the most-active-tickers endpoint
  const data = await httpsGet(
    `https://api.unusualwhales.com/api/market/most-active-tickers?limit=${limit}`,
    { 'Authorization': `Bearer ${key}` }
  );
  const rows = data?.data || data?.tickers || data || [];
  const tickers = rows
    .map(t => (t.ticker || t.symbol || '').toUpperCase().replace(/[^A-Z]/g, ''))
    .filter(t => t.length >= 1 && t.length <= 5)
    .slice(0, limit);
  if (tickers.length < 10) throw new Error(`UW returned only ${tickers.length} tickers`);
  return { tickers, source: 'unusual_whales' };
}

// ── Fallback: Yahoo Finance screener ─────────────────────────────────────────
async function getFromYahoo(limit) {
  const url = 'https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved' +
    '?formatted=false&scrIds=most_actives&count=100&region=US&lang=en-US&corsDomain=finance.yahoo.com';
  const data = await httpsGet(url);
  const quotes = data?.finance?.result?.[0]?.quotes || [];
  const tickers = quotes
    .filter(q => q.symbol && !q.symbol.includes('.') && !q.symbol.includes('-'))
    .filter(q => (q.regularMarketPrice || 0) > 5)
    .map(q => q.symbol.toUpperCase())
    .slice(0, limit);
  if (tickers.length < 10) throw new Error(`Yahoo screener returned only ${tickers.length} tickers`);
  return { tickers, source: 'yahoo_screener' };
}

// ── Main export ───────────────────────────────────────────────────────────────
async function getUniverse(limit = 50) {
  // 1. Try Unusual Whales if key is set
  if (process.env.UNUSUAL_WHALES_KEY) {
    try {
      const result = await getFromUnusualWhales(limit);
      console.log(`[Universe] Unusual Whales: ${result.tickers.length} tickers`);
      return result;
    } catch (e) {
      console.warn('[Universe] Unusual Whales failed, falling back to Yahoo:', e.message);
    }
  }
  // 2. Yahoo Finance screener
  try {
    const result = await getFromYahoo(limit);
    console.log(`[Universe] Yahoo screener: ${result.tickers.length} tickers`);
    return result;
  } catch (e) {
    console.warn('[Universe] Yahoo screener failed, using static fallback:', e.message);
  }
  // 3. Static fallback
  return { tickers: STATIC_FALLBACK.slice(0, limit), source: 'static_fallback' };
}

module.exports = { getUniverse };
