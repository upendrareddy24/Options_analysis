/**
 * Catalyst Analysis — Instruction 4
 * Uses Yahoo Finance: earnings dates, analyst upgrades, recommendations
 */
async function scoreCatalyst(ticker, summary) {
  let score = 5;
  let stLt  = 'LT';
  const catalysts = [];

  try {
    // ── Earnings Check ──────────────────────────────────────────────────────
    const earningsDates = summary?.calendarEvents?.earnings?.earningsDate;
    if (earningsDates?.length) {
      const next = new Date((earningsDates[0].raw || earningsDates[0]) * 1000);
      const daysAway = Math.ceil((next - Date.now()) / 86400000);

      if (daysAway >= 0 && daysAway <= 3) {
        score = Math.min(score, 5); // hard cap
        stLt = 'ST';
        catalysts.push({
          type: 'EARNINGS ⚠️',
          detail: `Earnings in ${daysAway}d — BINARY RISK, score capped at 5`,
          date: next.toLocaleDateString(), impact: 'CRITICAL'
        });
      } else if (daysAway <= 5) {
        score = Math.min(score + 1, 7);
        stLt = 'ST';
        catalysts.push({
          type: 'EARNINGS',
          detail: `Earnings in ${daysAway} days`,
          date: next.toLocaleDateString(), impact: 'HIGH'
        });
      }
    }

    // ── Analyst Actions last 48h ────────────────────────────────────────────
    const history = summary?.upgradeDowngradeHistory?.history || [];
    const cutoff  = Date.now() - 48 * 3600 * 1000;
    const recent  = history.filter(u => {
      const t = (u.epochGradeDate || 0) * 1000;
      return t >= cutoff;
    });

    for (const action of recent.slice(0, 3)) {
      const grade  = (action.toGrade || action.action || '').toLowerCase();
      const isUp   = /buy|upgrade|outperform|overweight|strong buy/.test(grade);
      const isDown = /sell|downgrade|underperform|underweight|reduce/.test(grade);

      if (isUp) {
        score = Math.min(10, score + 2);
        stLt  = 'ST';
        catalysts.push({
          type: 'UPGRADE 📈',
          detail: `${action.firm}: ${action.fromGrade || '?'} → ${action.toGrade}`,
          date: new Date(action.epochGradeDate * 1000).toLocaleDateString(),
          impact: 'HIGH'
        });
      } else if (isDown) {
        score = Math.max(1, score - 2);
        stLt  = 'ST';
        catalysts.push({
          type: 'DOWNGRADE 📉',
          detail: `${action.firm}: ${action.fromGrade || '?'} → ${action.toGrade}`,
          date: new Date(action.epochGradeDate * 1000).toLocaleDateString(),
          impact: 'HIGH'
        });
      }
    }

    // ── Analyst Consensus ───────────────────────────────────────────────────
    const trend = summary?.recommendationTrend?.trend?.[0];
    if (trend) {
      const bull  = (trend.buy || 0) + (trend.strongBuy || 0);
      const bear  = (trend.sell || 0) + (trend.strongSell || 0);
      const total = bull + bear + (trend.hold || 0) || 1;
      const pct   = bull / total;
      if (pct > 0.7) score = Math.min(score + 1, 9);
      if (pct < 0.3) score = Math.max(score - 1, 1);
      catalysts.push({
        type: 'CONSENSUS',
        detail: `${bull} Buy / ${trend.hold || 0} Hold / ${bear} Sell (${(pct*100).toFixed(0)}% bull)`,
        date: new Date().toLocaleDateString(), impact: 'MEDIUM'
      });
    }

    // ── No specific catalyst ─────────────────────────────────────────────────
    if (catalysts.every(c => c.type === 'CONSENSUS')) {
      catalysts.unshift({
        type: 'NEUTRAL',
        detail: 'No company-specific catalyst — sector/macro only (default 5)',
        date: new Date().toLocaleDateString(), impact: 'LOW'
      });
      score = Math.min(score, 6); // cap at 6 without company catalyst
    }

  } catch (err) {
    catalysts.push({ type: 'ERROR', detail: err.message, date: '-', impact: 'N/A' });
  }

  return {
    score: Math.max(1, Math.min(10, Math.round(score))),
    stLt,
    catalysts,
    bullets: catalysts.slice(0, 3).map(c => `[${c.type}] ${c.detail} — ${c.date}`)
  };
}

module.exports = { scoreCatalyst };
