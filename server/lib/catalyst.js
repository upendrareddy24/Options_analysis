/**
 * Catalyst Analysis — Instruction 4
 * Scores: Earnings proximity, analyst actions, consensus, news sentiment
 */
const { fetchNews } = require('./news');

async function scoreCatalyst(ticker, summary) {
  let score = 5;
  let stLt  = 'LT';
  const catalysts = [];
  let newsData = null;

  try {
    // ── Earnings ───────────────────────────────────────────────────────────
    const earningsDates = summary?.calendarEvents?.earnings?.earningsDate;
    if (earningsDates?.length) {
      const next = new Date((earningsDates[0].raw || earningsDates[0]) * 1000);
      const daysAway = Math.ceil((next - Date.now()) / 86400000);
      if (daysAway >= 0 && daysAway <= 3) {
        score = Math.min(score, 5);
        stLt  = 'ST';
        catalysts.push({ type: 'EARNINGS ⚠️', detail: `Earnings in ${daysAway}d — BINARY RISK, score capped`, date: next.toLocaleDateString(), impact: 'CRITICAL' });
      } else if (daysAway <= 7) {
        score = Math.min(score + 1, 8);
        stLt  = 'ST';
        catalysts.push({ type: 'EARNINGS', detail: `Earnings in ${daysAway} days`, date: next.toLocaleDateString(), impact: 'HIGH' });
      }
    }

    // ── Analyst upgrades/downgrades (last 48h) ─────────────────────────────
    const history = summary?.upgradeDowngradeHistory?.history || [];
    const cutoff  = Date.now() - 48 * 3600 * 1000;
    const recent  = history.filter(u => (u.epochGradeDate || 0) * 1000 >= cutoff);
    for (const action of recent.slice(0, 2)) {
      const grade = (action.toGrade || action.action || '').toLowerCase();
      const isUp  = /buy|upgrade|outperform|overweight|strong buy/.test(grade);
      const isDn  = /sell|downgrade|underperform|underweight|reduce/.test(grade);
      const date  = new Date(action.epochGradeDate * 1000).toLocaleDateString();
      if (isUp) {
        score = Math.min(10, score + 2); stLt = 'ST';
        catalysts.push({ type: 'UPGRADE 📈', detail: `${action.firm}: ${action.fromGrade || '?'} → ${action.toGrade}`, date, impact: 'HIGH' });
      } else if (isDn) {
        score = Math.max(1, score - 2); stLt = 'ST';
        catalysts.push({ type: 'DOWNGRADE 📉', detail: `${action.firm}: ${action.fromGrade || '?'} → ${action.toGrade}`, date, impact: 'HIGH' });
      }
    }

    // ── Analyst consensus ──────────────────────────────────────────────────
    const trend = summary?.recommendationTrend?.trend?.[0];
    if (trend) {
      const bull  = (trend.buy || 0) + (trend.strongBuy || 0);
      const bear  = (trend.sell || 0) + (trend.strongSell || 0);
      const total = bull + bear + (trend.hold || 0) || 1;
      const pct   = bull / total;
      if (pct > 0.7) score = Math.min(score + 1, 9);
      if (pct < 0.3) score = Math.max(score - 1, 1);
      catalysts.push({ type: 'CONSENSUS', detail: `${bull} Buy / ${trend.hold || 0} Hold / ${bear} Sell (${(pct * 100).toFixed(0)}% bullish)`, date: new Date().toLocaleDateString(), impact: 'MEDIUM' });
    }

    // ── News (Yahoo + DuckDuckGo + NewsAPI) ────────────────────────────────
    newsData = await fetchNews(ticker);
    if (newsData.items.length > 0) {
      const top = newsData.items[0];
      catalysts.push({
        type:     `NEWS ${newsData.sentiment.label}`,
        detail:   top.title.length > 90 ? top.title.slice(0, 90) + '…' : top.title,
        date:     top.time,
        impact:   'MEDIUM',
        headlines: newsData.items.slice(0, 3).map(n => n.title)
      });
      score = Math.max(1, Math.min(10, score + newsData.sentiment.delta));
    }

    // ── Cap score if no company-specific catalyst ──────────────────────────
    const hasSpecific = catalysts.some(c => c.impact === 'HIGH' || c.impact === 'CRITICAL');
    if (!hasSpecific) {
      score = Math.min(score, 6);
      if (catalysts.length === 0) {
        catalysts.push({ type: 'NEUTRAL', detail: 'No company catalyst — macro/sector driven only', date: new Date().toLocaleDateString(), impact: 'LOW' });
      }
    }

  } catch (err) {
    catalysts.push({ type: 'ERROR', detail: err.message, date: '-', impact: 'N/A' });
  }

  return {
    score:     Math.max(1, Math.min(10, Math.round(score))),
    stLt,
    catalysts,
    newsItems: newsData?.items || [],
    sentiment: newsData?.sentiment?.label || '⚪ NEUTRAL',
    bullets:   catalysts.slice(0, 3).map(c => `[${c.type}] ${c.detail} — ${c.date}`)
  };
}

module.exports = { scoreCatalyst };
