# Options Flow Analyzer (OFA)

Daily pre-close options scanner. Auto-runs at **3:30 PM ET** on weekdays and delivers **Top 10 trade picks** ranked by probability.

---

## Quick Start

### 1. Install dependencies

```bash
# Server
cd server
npm install

# Client
cd ../client
npm install
```

### 2. Run the server

```bash
cd server
npm start
# → Running on http://localhost:3001
```

### 3. Run the client (separate terminal)

```bash
cd client
npm run dev
# → Open http://localhost:5173
```

---

## How It Works

| Step | What Happens |
|------|-------------|
| **3:30 PM ET** | App auto-triggers scan (weekdays only) |
| **Flow Scan** | Scans 25-ticker universe for unusual options volume/OI ratio |
| **Top 15 tickers** | Highest flow selected for full analysis |
| **3-Part Score** | Options Chain /10 + Chart Technical /10 + Catalyst /10 |
| **Probability** | `(0.4×OPT + 0.4×Chart + 0.2×Cat) × 10` |
| **Top 10 output** | Ranked by probability, filtered by TAKE TRADE decision |

### Scoring Criteria

**Options Analysis (40% weight)**
- IV environment & percentile
- Directional flow (P/C ratio, ask-side buying)
- Delta distribution (ATM 40–60Δ concentration)
- IV skew (put vs call OTM vol)
- Strike OI / unusual contracts

**Chart Analysis (40% weight)**
- 3-timeframe alignment (1H / 1D / 1W)
- Indicators: SMA50/200, EMA21, MACD, RSI, MFI, TTM Squeeze, ATR
- Replaces: RkSqueezePro → TTM Squeeze, TMO → MFI, STD_HK → ATR Rate%

**Catalyst Analysis (20% weight)**
- Earnings proximity (≤3 days = score capped + binary risk warning)
- Analyst upgrades/downgrades in last 48h
- Consensus buy/sell rating

### Trade Type Matrix

| Bias | IVP < 30% | IVP > 60% |
|------|-----------|-----------|
| BULLISH | BUY CALL | SELL PUT |
| BEARISH | BUY PUT | SELL CALL |

---

## Adding Unusual Whales API (when ready)

1. Create `/server/.env`:
   ```
   UNUSUAL_WHALES_KEY=your_key_here
   ```
2. Edit `server/lib/scanner.js` — replace `getFlowScore()` with the UW `/api/options/flow` endpoint
3. The rest of the pipeline stays identical

---

## Ticker Universe (editable)

Edit `UNIVERSE` array in `server/lib/scanner.js` to add/remove tickers:

```js
const UNIVERSE = [
  'SPY','QQQ','AAPL','NVDA','TSLA','AMD','META','AMZN','MSFT','GOOGL',
  'NFLX','COIN','PLTR','RIVN','SOFI','GME','MARA','ARM','AVGO','IWM',
  'SMCI','MU','UBER','SNAP','DKNG'
];
```

---

## Google Sheets Export

After scan completes → scroll to **Google Sheets Export** → click **Copy to Clipboard** → paste into Google Sheets.

Columns: `Date | Ticker | Bias | OPT | Chart | Cat | Prob% | Regime | Trade Type | Duration | Strike | Expiry | Entry | Invalidation | Decision`
