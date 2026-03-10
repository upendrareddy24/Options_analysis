require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');
const scanRouter = require('./routes/scan');

const app = express();
app.use(cors());
app.use(express.json());

// ── API routes first ─────────────────────────────────────────────────────────
app.use('/api', scanRouter);

// ── Serve React build (production / Heroku) ──────────────────────────────────
const publicDir = path.join(__dirname, 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n🚀 Options Flow Analyzer running on port ${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/api/health`);
  if (process.env.UNUSUAL_WHALES_KEY) console.log('   📡 Unusual Whales API: ACTIVE');
  else console.log('   📡 Data source: Yahoo Finance (set UNUSUAL_WHALES_KEY to upgrade)');
  if (process.env.NEWS_API_KEY) console.log('   📰 NewsAPI: ACTIVE');
  console.log('');
});
