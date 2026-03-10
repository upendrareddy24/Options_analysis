/**
 * News & Catalyst Intelligence
 * Layer 1: Yahoo Finance news (yf.search — no key needed)
 * Layer 2: DuckDuckGo Instant Answer API (free, no key)
 * Layer 3: NewsAPI.org (optional — set NEWS_API_KEY env var)
 */
const yf = require('yahoo-finance2').default;
yf.setGlobalConfig({ validation: { logErrors: false } });
const https = require('https');
const { URL } = require('url');

function httpsGet(urlStr, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const req = https.get({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json', ...headers },
      timeout: 6000
    }, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

// ── Layer 1: Yahoo Finance news ───────────────────────────────────────────────
async function getYahooNews(ticker) {
  try {
    const result = await yf.search(ticker, { newsCount: 6, quotesCount: 0 });
    return (result?.news || []).map(n => ({
      title:     n.title || '',
      publisher: n.publisher || 'Yahoo Finance',
      link:      n.link || '',
      time:      n.providerPublishTime
        ? new Date(n.providerPublishTime * 1000).toLocaleDateString()
        : 'recent',
      source:    'yahoo'
    }));
  } catch { return []; }
}

// ── Layer 2: DuckDuckGo Instant Answer (free, no key) ─────────────────────────
async function getDDGNews(ticker) {
  try {
    const q = encodeURIComponent(`${ticker} stock news today`);
    const data = await httpsGet(`https://api.duckduckgo.com/?q=${q}&format=json&no_html=1&skip_disambig=1`);
    const items = [];
    // RelatedTopics
    (data?.RelatedTopics || []).slice(0, 3).forEach(t => {
      if (t.Text && t.FirstURL) {
        items.push({ title: t.Text.slice(0, 120), publisher: 'DuckDuckGo', link: t.FirstURL, time: 'recent', source: 'ddg' });
      }
    });
    // Abstract
    if (data?.Abstract) {
      items.unshift({ title: data.Abstract.slice(0, 120), publisher: data.AbstractSource || 'DDG', link: data.AbstractURL || '', time: 'recent', source: 'ddg' });
    }
    return items.slice(0, 3);
  } catch { return []; }
}

// ── Layer 3: NewsAPI (if key provided) ────────────────────────────────────────
async function getNewsAPI(ticker) {
  const key = process.env.NEWS_API_KEY;
  if (!key) return [];
  try {
    const q = encodeURIComponent(ticker);
    const data = await httpsGet(
      `https://newsapi.org/v2/everything?q=${q}&sortBy=publishedAt&pageSize=3&language=en&apiKey=${key}`
    );
    return (data?.articles || []).map(a => ({
      title:     (a.title || '').slice(0, 120),
      publisher: a.source?.name || 'NewsAPI',
      link:      a.url || '',
      time:      a.publishedAt ? new Date(a.publishedAt).toLocaleDateString() : 'recent',
      source:    'newsapi'
    }));
  } catch { return []; }
}

// ── Sentiment scoring ─────────────────────────────────────────────────────────
const BULLISH_TERMS = /beat|upgrade|buy|surge|rally|record|strong|bullish|partnership|deal|launch|raised|outperform|beats|tops|exceeds|new high/i;
const BEARISH_TERMS = /miss|downgrade|sell|fell|warning|cut|weak|bearish|recall|lawsuit|probe|investigation|loss|below|downside|reduce|short|concern/i;

function scoreSentiment(headlines) {
  const text = headlines.join(' ');
  const bullCount = (text.match(BULLISH_TERMS) || []).length;
  const bearCount = (text.match(BEARISH_TERMS) || []).length;
  if (bullCount > bearCount + 1) return { label: '📈 BULLISH', delta: +1 };
  if (bearCount > bullCount + 1) return { label: '📉 BEARISH', delta: -1 };
  return { label: '⚪ MIXED/NEUTRAL', delta: 0 };
}

// ── Main export ───────────────────────────────────────────────────────────────
async function fetchNews(ticker) {
  const [yahoo, ddg, newsapi] = await Promise.allSettled([
    getYahooNews(ticker),
    getDDGNews(ticker),
    getNewsAPI(ticker)
  ]);

  const all = [
    ...(yahoo.status  === 'fulfilled' ? yahoo.value  : []),
    ...(newsapi.status === 'fulfilled' ? newsapi.value : []),
    ...(ddg.status    === 'fulfilled' ? ddg.value    : [])
  ];

  // Deduplicate by title similarity
  const seen = new Set();
  const deduped = all.filter(n => {
    const key = n.title.slice(0, 40).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const items = deduped.slice(0, 5);
  const headlines = items.map(n => n.title);
  const sentiment = scoreSentiment(headlines);

  return { items, sentiment };
}

module.exports = { fetchNews };
