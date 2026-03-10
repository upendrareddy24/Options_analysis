/**
 * Technical Indicators
 * Proxies: TTM Squeeze (RkSqueezePro), MFI (TMO), ATR-Rate (STD_HK)
 */

const sma = (data, p) =>
  data.map((_, i) =>
    i < p - 1 ? null : data.slice(i - p + 1, i + 1).reduce((a, b) => a + b, 0) / p
  );

const ema = (data, p) => {
  const k = 2 / (p + 1);
  const res = new Array(data.length).fill(null);
  const valid = data.findIndex(v => v !== null && !isNaN(v));
  if (valid < 0 || data.length < valid + p) return res;
  res[valid + p - 1] = data.slice(valid, valid + p).reduce((a, b) => a + b, 0) / p;
  for (let i = valid + p; i < data.length; i++) {
    if (data[i] !== null) res[i] = data[i] * k + res[i - 1] * (1 - k);
  }
  return res;
};

const macd = (c) => {
  const e12 = ema(c, 12), e26 = ema(c, 26);
  const line = c.map((_, i) => (e12[i] != null && e26[i] != null) ? e12[i] - e26[i] : null);
  const start = line.findIndex(v => v != null);
  const sig = new Array(c.length).fill(null);
  if (start >= 0) {
    const sigArr = ema(line.slice(start), 9);
    sigArr.forEach((v, i) => { sig[start + i] = v; });
  }
  return {
    line,
    sig,
    hist: line.map((v, i) => (v != null && sig[i] != null) ? v - sig[i] : null)
  };
};

const rsi = (c, p = 14) => {
  const res = new Array(c.length).fill(null);
  if (c.length <= p) return res;
  let ag = 0, al = 0;
  for (let i = 1; i <= p; i++) { const d = c[i] - c[i-1]; d > 0 ? ag += d : al -= d; }
  ag /= p; al /= p;
  res[p] = 100 - 100 / (1 + ag / (al || 1e-9));
  for (let i = p + 1; i < c.length; i++) {
    const d = c[i] - c[i-1];
    ag = (ag * (p - 1) + Math.max(d, 0)) / p;
    al = (al * (p - 1) + Math.max(-d, 0)) / p;
    res[i] = 100 - 100 / (1 + ag / (al || 1e-9));
  }
  return res;
};

const atr = (h, l, c, p = 14) => {
  const tr = h.map((hi, i) =>
    i === 0 ? hi - l[i] : Math.max(hi - l[i], Math.abs(hi - c[i-1]), Math.abs(l[i] - c[i-1]))
  );
  return sma(tr, p);
};

const mfi = (h, l, c, v, p = 14) => {
  const tp = c.map((ci, i) => (h[i] + l[i] + ci) / 3);
  const rmf = tp.map((t, i) => t * (v[i] || 0));
  return c.map((_, i) => {
    if (i < p) return null;
    let pos = 0, neg = 0;
    for (let j = i - p + 1; j <= i; j++) {
      if (j > 0) tp[j] >= tp[j-1] ? pos += rmf[j] : neg += rmf[j];
    }
    return 100 - 100 / (1 + pos / (neg || 1e-9));
  });
};

const ttmSqueeze = (h, l, c, p = 20) => {
  const bMid = sma(c, p);
  const std = c.map((_, i) => {
    if (i < p - 1 || !bMid[i]) return null;
    const sl = c.slice(i - p + 1, i + 1);
    return Math.sqrt(sl.reduce((s, v) => s + (v - bMid[i]) ** 2, 0) / p);
  });
  const bbU = bMid.map((m, i) => m && std[i] ? m + 2 * std[i] : null);
  const bbL = bMid.map((m, i) => m && std[i] ? m - 2 * std[i] : null);
  const kMid = ema(c, p);
  const atrV = atr(h, l, c, p);
  const kcU = kMid.map((m, i) => m && atrV[i] ? m + 1.5 * atrV[i] : null);
  const kcL = kMid.map((m, i) => m && atrV[i] ? m - 1.5 * atrV[i] : null);
  const squeeze = bbU.map((bu, i) =>
    bu && kcU[i] ? (bu < kcU[i] && bbL[i] > kcL[i]) : null
  );
  const mom = c.map((ci, i) => kMid[i] ? ci - kMid[i] : null);
  return { squeeze, mom };
};

module.exports = { sma, ema, macd, rsi, atr, mfi, ttmSqueeze };
