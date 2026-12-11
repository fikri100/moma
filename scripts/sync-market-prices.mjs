/**
 * Sync market prices (IDX stocks, Gold XAU-IDR / Antam, and watched tickers)
 * into Firestore `marketPrices/latest` 3x a day (Pagi, Siang, Malam).
 *
 * Usage:
 *   FIREBASE_SERVICE_ACCOUNT='<json-string>' node scripts/sync-market-prices.mjs
 */

import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const DEFAULT_STOCK_TICKERS = ['BBCA.JK', 'BBRI.JK', 'BMRI.JK', 'TLKM.JK'];
const DEFAULT_CRYPTO_TICKERS = ['BTC', 'ETH', 'SOL', 'USDT'];

function roundMarketPrice(val) {
  return val >= 100 ? Math.round(val) : Number(val.toFixed(4));
}

async function fetchYahooPrice(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&range=2d`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MomaWealthSync/1.0)' },
  });
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status} for ${symbol}`);
  const json = await res.json();
  const meta = json?.chart?.result?.[0]?.meta;
  const price = Number(meta?.regularMarketPrice ?? meta?.previousClose);
  const prevClose = Number(meta?.chartPreviousClose ?? meta?.previousClose);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`Invalid price for ${symbol}`);
  }
  const changePct =
    Number.isFinite(prevClose) && prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : undefined;
  return { price, changePct };
}

async function fetchSpotGoldUsdPerOz() {
  try {
    const q = await fetchYahooPrice('GC=F');
    return { price: q.price, changePct: q.changePct, source: 'Yahoo Finance (GC=F)' };
  } catch {
    const res = await fetch('https://api.gold-api.com/price/XAU');
    if (!res.ok) throw new Error(`gold-api HTTP ${res.status}`);
    const data = await res.json();
    const price = Number(data?.price);
    if (!Number.isFinite(price) || price <= 0) throw new Error('Invalid gold-api price');
    return { price, changePct: undefined, source: 'gold-api.com (XAU)' };
  }
}

async function fetchAntamGoldOptional() {
  const apiKey = process.env.EMAS_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch('https://emas.maulanar.my.id/api/prices/today/antam', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const row = Array.isArray(data?.data) ? data.data[0] : data?.data;
    const sellPrice = Number(row?.price ?? row?.sell ?? row?.buy_price);
    if (Number.isFinite(sellPrice) && sellPrice > 0) {
      return { price: Math.round(sellPrice), source: 'emas.maulanar.my.id' };
    }
  } catch {
    // fallback handled below
  }
  return null;
}

async function fetchIndodaxSummaries() {
  try {
    const res = await fetch('https://indodax.com/api/summaries', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MomaWealthSync/1.0)' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchReksadanaNav(fundId) {
  const res = await fetch(
    `https://reksadana.risanb.com/api/funds/${encodeURIComponent(fundId)}.json`
  );
  if (!res.ok) throw new Error(`Reksadana HTTP ${res.status} for ${fundId}`);
  const data = await res.json();
  const navHist = Array.isArray(data?.history?.nav) ? data.history.nav : [];
  const latest = navHist[navHist.length - 1];
  const prev = navHist.length > 1 ? navHist[navHist.length - 2] : null;
  const price = Number(latest?.value);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`Invalid Reksadana NAV for ${fundId}`);
  }
  const prevPrice = Number(prev?.value);
  const changePct =
    Number.isFinite(prevPrice) && prevPrice > 0 ? ((price - prevPrice) / prevPrice) * 100 : undefined;
  return {
    price: Number(price.toFixed(4)),
    changePct,
    label: data?.fund?.name,
  };
}

function getWibDateKey(now = new Date()) {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function collectWorkspacePortfolioData(db) {
  const stockTickers = new Set(DEFAULT_STOCK_TICKERS);
  const cryptoTickers = new Set(DEFAULT_CRYPTO_TICKERS);
  const fundTickers = new Set();
  const byWorkspace = new Map();
  const snap = await db.collectionGroup('investments').get();
  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const wsId = docSnap.ref.parent.parent?.id;
    if (wsId) {
      if (!byWorkspace.has(wsId)) byWorkspace.set(wsId, []);
      byWorkspace.get(wsId).push(data);
    }
    const code = String(data?.tickerCode || '')
      .trim()
      .toUpperCase();
    if (!data?.autoSyncPrice || !code || code === 'GOLD_ANTAM' || code === 'XAU_IDR') continue;

    if (data?.category === 'crypto') {
      cryptoTickers.add(code);
    } else if (data?.category === 'mutual_fund') {
      fundTickers.add(code);
    } else {
      stockTickers.add(code);
    }
  }
  return {
    stockTickers: Array.from(stockTickers),
    cryptoTickers: Array.from(cryptoTickers),
    fundTickers: Array.from(fundTickers),
    byWorkspace,
  };
}

async function saveWorkspaceSnapshots(db, byWorkspace, prices, now) {
  const dateKey = getWibDateKey(new Date(now));
  let savedCount = 0;

  for (const [wsId, assets] of byWorkspace.entries()) {
    if (!assets.length) continue;
    let totalInvested = 0;
    let totalCurrentValue = 0;
    const byCategory = {};

    for (const a of assets) {
      const invested = Math.max(0, Number(a?.investedAmount) || 0);
      let effectiveValue = Math.max(0, Number(a?.currentValue) || 0);
      const ticker = String(a?.tickerCode || '')
        .trim()
        .toUpperCase();
      const qty = Number(a?.quantity) || 0;
      if (a?.autoSyncPrice && ticker && qty > 0 && prices[ticker]?.price > 0) {
        const multiplier = String(a?.unitLabel || '').toLowerCase() === 'lot' ? 100 : 1;
        effectiveValue = Math.round(qty * multiplier * Number(prices[ticker].price));
      }

      totalInvested += invested;
      totalCurrentValue += effectiveValue;
      const cat = a?.category || 'other';
      if (!byCategory[cat]) {
        byCategory[cat] = { invested: 0, currentValue: 0, profitLoss: 0 };
      }
      byCategory[cat].invested += invested;
      byCategory[cat].currentValue += effectiveValue;
      byCategory[cat].profitLoss = byCategory[cat].currentValue - byCategory[cat].invested;
    }

    const profitLoss = totalCurrentValue - totalInvested;
    const profitLossPct = totalInvested > 0 ? Number(((profitLoss / totalInvested) * 100).toFixed(2)) : 0;

    await db.doc(`workspaces/${wsId}/investmentSnapshots/${dateKey}`).set(
      {
        dateKey,
        timestamp: now,
        totalInvested,
        totalCurrentValue,
        profitLoss,
        profitLossPct,
        byCategory,
      },
      { merge: true }
    );
    savedCount++;
  }

  return savedCount;
}

async function main() {
  const rawCreds = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawCreds) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT secret is missing.');
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawCreds);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
  }

  if (!getApps().length) {
    initializeApp({ credential: cert(serviceAccount) });
  }
  const db = getFirestore();
  const now = Date.now();
  const prices = {};

  let usdIdrRate = 0;

  // 1. Spot Gold in IDR per gram ((USD/oz * USD/IDR) / 31.1034768)
  try {
    const [goldOz, usdIdr] = await Promise.all([
      fetchSpotGoldUsdPerOz(),
      fetchYahooPrice('USDIDR=X'),
    ]);
    usdIdrRate = usdIdr.price;
    const idrPerGram = Math.round((goldOz.price * usdIdr.price) / 31.1034768);
    prices['XAU_IDR'] = {
      price: idrPerGram,
      currency: 'IDR',
      source: goldOz.source,
      label: 'Emas Spot / gram',
      ...(goldOz.changePct !== undefined ? { changePct: Number(goldOz.changePct.toFixed(2)) } : {}),
      updatedAt: now,
    };
  } catch (err) {
    console.warn('Failed XAU_IDR sync:', err.message);
  }

  // 2. Antam Gold per gram (with XAU_IDR spot fallback)
  const antam = await fetchAntamGoldOptional();
  if (antam) {
    prices['GOLD_ANTAM'] = {
      price: antam.price,
      currency: 'IDR',
      source: antam.source,
      label: 'Emas Antam / gram',
      updatedAt: now,
    };
  } else if (prices['XAU_IDR']) {
    prices['GOLD_ANTAM'] = {
      ...prices['XAU_IDR'],
      source: 'Estimasi Spot XAU/IDR',
      label: 'Emas Antam (Estimasi Spot)',
    };
  }

  const { stockTickers, cryptoTickers, fundTickers, byWorkspace } =
    await collectWorkspacePortfolioData(db);

  // 3. Stocks & watched Yahoo tickers (.JK)
  for (const ticker of stockTickers) {
    try {
      const q = await fetchYahooPrice(ticker);
      prices[ticker] = {
        price: roundMarketPrice(q.price),
        currency: 'IDR',
        source: 'Yahoo Finance',
        ...(q.changePct !== undefined ? { changePct: Number(q.changePct.toFixed(2)) } : {}),
        updatedAt: now,
      };
    } catch (err) {
      console.warn(`Failed stock ticker ${ticker}:`, err.message);
    }
  }

  // 4. Crypto tickers (Indodax IDR primary, Yahoo Finance USD*USDIDR fallback)
  const indodax = await fetchIndodaxSummaries();
  for (const ticker of cryptoTickers) {
    const baseCoin = ticker.replace(/-(IDR|USD)$/i, '').toLowerCase();
    const idxEntry = indodax?.tickers?.[`${baseCoin}_idr`];
    const idxPrice = Number(idxEntry?.last);
    if (Number.isFinite(idxPrice) && idxPrice > 0) {
      const prev24 = Number(indodax?.prices_24h?.[`${baseCoin}idr`]);
      const changePct =
        Number.isFinite(prev24) && prev24 > 0 ? ((idxPrice - prev24) / prev24) * 100 : undefined;
      prices[ticker] = {
        price: roundMarketPrice(idxPrice),
        currency: 'IDR',
        source: 'Indodax',
        ...(changePct !== undefined ? { changePct: Number(changePct.toFixed(2)) } : {}),
        updatedAt: now,
      };
      continue;
    }

    try {
      if (!usdIdrRate) {
        const fx = await fetchYahooPrice('USDIDR=X');
        usdIdrRate = fx.price;
      }
      const q = await fetchYahooPrice(`${baseCoin.toUpperCase()}-USD`);
      prices[ticker] = {
        price: roundMarketPrice(q.price * usdIdrRate),
        currency: 'IDR',
        source: 'Yahoo Finance',
        ...(q.changePct !== undefined ? { changePct: Number(q.changePct.toFixed(2)) } : {}),
        updatedAt: now,
      };
    } catch (err) {
      console.warn(`Failed crypto ticker ${ticker}:`, err.message);
    }
  }

  // 5. Indonesian Reksadana (reksadana.risanb.com primary, Yahoo Finance fallback)
  for (const fundId of fundTickers) {
    try {
      const f = await fetchReksadanaNav(fundId);
      prices[fundId] = {
        price: f.price,
        currency: 'IDR',
        source: 'Reksadana ID',
        ...(f.label ? { label: f.label } : {}),
        ...(f.changePct !== undefined ? { changePct: Number(f.changePct.toFixed(2)) } : {}),
        updatedAt: now,
      };
    } catch {
      try {
        const q = await fetchYahooPrice(fundId);
        prices[fundId] = {
          price: Number(q.price.toFixed(4)),
          currency: 'IDR',
          source: 'Yahoo Finance',
          ...(q.changePct !== undefined ? { changePct: Number(q.changePct.toFixed(2)) } : {}),
          updatedAt: now,
        };
      } catch (err) {
        console.warn(`Failed mutual fund ticker ${fundId}:`, err.message);
      }
    }
  }

  await db.doc('marketPrices/latest').set(
    {
      updatedAt: now,
      prices,
    },
    { merge: true }
  );

  const snapshotCount = await saveWorkspaceSnapshots(db, byWorkspace, prices, now);
  console.log(`Synced ${Object.keys(prices).length} market tickers and ${snapshotCount} workspace snapshots.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
