# Options Flow Analyzer (OFA) v2.0

> Daily pre-close options scanner — auto-runs at **3:30 PM ET** on weekdays.
> Delivers **Top 10 high-confidence trade picks** with a 4-point confidence analysis per ticker.

---

## Architecture

```
Stage 1  →  Universe Discovery     (50 most active options tickers)
Stage 2  →  Quality Gate           (6 expert rules, need ≥4 to pass → top 20)
Stage 3  →  Market Regime Check    (SPY / QQQ / VIX)
Stage 4  →  Deep Analysis          (Options + Chart + Catalyst scoring)
Output   →  Top 10 ranked picks    (4-point confidence summary per trade)
```

## Quick Start (local)

```bash
# Install
npm install              # root (server) deps
npm install --prefix client  # frontend deps

# Run both servers
npm run dev:server       # Express on :3001
npm run dev:client       # Vite on :5173
```

Open http://localhost:5173

## Heroku Deployment

```bash
git push heroku main
```

Heroku auto-runs `heroku-postbuild` (builds React) then starts with `node server/index.js`.

Set env vars in Heroku dashboard:
| Key | Required | Description |
|-----|----------|-------------|
| `UNUSUAL_WHALES_KEY` | Optional | Enables UW API (priority over Yahoo) |
| `NEWS_API_KEY` | Optional | Enables NewsAPI.org web fallback |

## Scoring System

| Component | Weight | What It Measures |
|-----------|--------|-----------------|
| Options Chain | 40% | IV, P/C ratio, delta distribution, skew, unusual contracts |
| Chart Technical | 40% | 3-TF alignment (1H/1D/1W), MACD, RSI, MFI, TTM Squeeze |
| Catalyst | 20% | Earnings, analyst actions, news sentiment |

**Probability** = `(0.4×OPT + 0.4×Chart + 0.2×Cat) × 10`

## 4-Point Confidence Summary (per ticker)
1. **Why Selected** — what triggered this ticker (flow signal, unusual contracts, P/C extremes)
2. **Confidence Drivers** — top factors boosting or capping the score
3. **Catalyst / News** — key event or news headline driving the move
4. **Risk / Invalidation** — exact price level that kills the trade

## Data Sources
- **Options data**: Unusual Whales API (primary) → Yahoo Finance (fallback)
- **Price/Chart data**: Yahoo Finance
- **News**: Yahoo Finance news → DuckDuckGo → NewsAPI.org (optional)

## Trade Type Matrix
| Bias | IVP < 30% | IVP > 60% |
|------|-----------|-----------|
| BULLISH | BUY CALL | SELL PUT |
| BEARISH | BUY PUT | SELL CALL |
