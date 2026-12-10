/**
 * Sync market prices (IDX stocks, Gold XAU-IDR / Antam, and watched tickers)
 * into Firestore `marketPrices/latest` 3x a day (Pagi, Siang, Malam).
 *
 * Usage:
 *   FIREBASE_SERVICE_ACCOUNT='<json-string>' node scripts/sync-market-prices.mjs
 */

import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const DEFAULT_TICKERS = ['BBCA.JK', 'BBRI.JK', 'BMRI.JK', 'TLKM.JK'];

function getWibSessionLabel(now = new Date()) {
  const wibHour = (now.getUTCHours() + 7) % 24;
  if (wibHour < 11) return 'Pagi';
  if (wibHour < 16) return 'Siang';
  return 'Malam';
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

function getWibDateKey(now = new Date()) {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function collectWorkspacePortfolioData(db) {
  const tickers = new Set(DEFAULT_TICKERS);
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
    if (data?.autoSyncPrice && code && code !== 'GOLD_ANTAM' && code !== 'XAU_IDR') {
      tickers.add(code);
    }
  }
  return { tickers: Array.from(tickers), byWorkspace };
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

  // 1. Spot Gold in IDR per gram ((USD/oz * USD/IDR) / 31.1034768)
  try {
    const [goldOz, usdIdr] = await Promise.all([
      fetchSpotGoldUsdPerOz(),
      fetchYahooPrice('USDIDR=X'),
    ]);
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

  // 3. Stocks & watched Yahoo tickers (.JK)
  const { tickers, byWorkspace } = await collectWorkspacePortfolioData(db);
  for (const ticker of tickers) {
    try {
      const q = await fetchYahooPrice(ticker);
      prices[ticker] = {
        price: Math.round(q.price),
        currency: 'IDR',
        source: 'Yahoo Finance',
        ...(q.changePct !== undefined ? { changePct: Number(q.changePct.toFixed(2)) } : {}),
        updatedAt: now,
      };
    } catch (err) {
      console.warn(`Failed ticker ${ticker}:`, err.message);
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
