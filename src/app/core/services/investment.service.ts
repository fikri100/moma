import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  InvestmentAsset,
  InvestmentCategory,
  MarketPricesDoc,
  PortfolioHistorySnapshot,
  Transaction,
  Wallet,
} from '../models/moma.models';
import {
  INVESTMENT_CATEGORY_META,
  buildPortfolioSnapshotPayload,
  calculatePortfolioSummary,
  formatLocalDateKey,
  formatYearMonth,
} from '../utils/budget-calculator';
import { formatAppError } from '../utils/error-formatter';
import { AuthService } from './auth.service';
import { BudgetService } from './budget.service';
import { FirebaseService } from './firebase.service';
import { WalletService } from './wallet.service';
import { WorkspaceService } from './workspace.service';

export interface CreateInvestmentInput {
  name: string;
  category: InvestmentCategory;
  institution?: string;
  tickerCode?: string;
  autoSyncPrice?: boolean;
  quantity?: number;
  unitLabel?: string;
  investedAmount: number;
  currentValue: number;
  notes?: string;
}

export interface WalletFundingOption {
  walletId: string;
  walletName: string;
  budgetItemId?: string;
  budgetItemName?: string;
  budgetCategory?: string;
}

export interface MutualFundCatalogItem {
  id: string;
  name: string;
  manager: string;
  type: string;
  nav: number;
  navDate: string;
}

@Injectable({ providedIn: 'root' })
export class InvestmentService {
  private readonly fb = inject(FirebaseService);
  private readonly auth = inject(AuthService);
  private readonly ws = inject(WorkspaceService);
  private readonly walletService = inject(WalletService);
  private readonly budget = inject(BudgetService);

  readonly assets = signal<InvestmentAsset[]>([]);
  readonly marketPrices = signal<MarketPricesDoc | null>(null);
  readonly snapshots = signal<PortfolioHistorySnapshot[]>([]);
  readonly investmentError = signal<string | null>(null);

  readonly summary = computed(() =>
    calculatePortfolioSummary(
      this.assets(),
      this.walletService.totalBalance(),
      this.marketPrices()
    )
  );

  private assetsUnsub: (() => void) | null = null;
  private marketUnsub: (() => void) | null = null;
  private snapshotsUnsub: (() => void) | null = null;
  private snapshotsReadyWsId: string | null = null;
  private lastSavedSignatureByWs = new Map<string, string>();
  private mutualFundsPromise: Promise<MutualFundCatalogItem[]> | null = null;

  constructor() {
    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      this.assetsUnsub?.();
      this.assetsUnsub = null;
      this.snapshotsUnsub?.();
      this.snapshotsUnsub = null;
      this.snapshotsReadyWsId = null;
      this.investmentError.set(null);

      if (!wsId || !this.fb.isConfigured) {
        this.assets.set([]);
        this.snapshots.set([]);
        return;
      }

      const q = query(
        collection(this.fb.db, `workspaces/${wsId}/investments`),
        orderBy('createdAt', 'desc')
      );
      this.assetsUnsub = onSnapshot(
        q,
        (snap) => {
          this.assets.set(snap.docs.map((d) => ({ ...(d.data() as InvestmentAsset), id: d.id })));
        },
        (err) => {
          console.error('Investment snapshot error', err);
          this.investmentError.set(formatAppError(err, 'Gagal memuat data investasi.'));
        }
      );

      const snapQ = query(
        collection(this.fb.db, `workspaces/${wsId}/investmentSnapshots`),
        orderBy('dateKey', 'asc'),
        limit(90)
      );
      this.snapshotsUnsub = onSnapshot(
        snapQ,
        (snap) => {
          this.snapshotsReadyWsId = wsId;
          this.snapshots.set(
            snap.docs.map((d) => ({ ...(d.data() as PortfolioHistorySnapshot), dateKey: d.id }))
          );
        },
        () => {
          this.snapshotsReadyWsId = wsId;
          this.snapshots.set([]);
        }
      );
    });

    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      const canEdit = this.ws.canEdit();
      const summary = this.summary();
      const existingSnaps = this.snapshots();
      if (
        !wsId ||
        !canEdit ||
        !this.fb.isConfigured ||
        this.snapshotsReadyWsId !== wsId ||
        summary.assets.length === 0
      ) {
        return;
      }

      const now = Date.now();
      const dateKey = formatLocalDateKey(now);
      const payload = buildPortfolioSnapshotPayload(summary, dateKey, now);
      const sig = `${dateKey}|${payload.totalInvested}|${payload.totalCurrentValue}|${Object.keys(
        payload.byCategory ?? {}
      ).length}`;
      const existingToday = existingSnaps.find((s) => s.dateKey === dateKey);
      const existingSig = existingToday
        ? `${existingToday.dateKey}|${existingToday.totalInvested}|${existingToday.totalCurrentValue}|${Object.keys(
            existingToday.byCategory ?? {}
          ).length}`
        : null;

      if (sig === existingSig || this.lastSavedSignatureByWs.get(wsId) === sig) {
        return;
      }

      this.lastSavedSignatureByWs.set(wsId, sig);
      void setDoc(
        doc(this.fb.db, `workspaces/${wsId}/investmentSnapshots`, dateKey),
        payload,
        { merge: true }
      ).catch(() => {
        // Ignore transient write errors when offline or rules are deploying
      });
    });

    effect(() => {
      const user = this.auth.firebaseUser();
      this.marketUnsub?.();
      this.marketUnsub = null;

      if (!user || !this.fb.isConfigured) {
        this.marketPrices.set(null);
        return;
      }

      this.marketUnsub = onSnapshot(
        doc(this.fb.db, 'marketPrices', 'latest'),
        (snap) => {
          this.marketPrices.set(snap.exists() ? (snap.data() as MarketPricesDoc) : null);
        },
        () => {
          // Safe fallback if marketPrices hasn't been seeded yet
          this.marketPrices.set(null);
        }
      );
    });
  }

  private buildAssetDoc(
    id: string,
    input: CreateInvestmentInput,
    uid: string,
    now: number
  ): InvestmentAsset {
    const meta = INVESTMENT_CATEGORY_META[input.category];
    return {
      id,
      name: input.name.trim(),
      category: input.category,
      ...(input.institution?.trim() ? { institution: input.institution.trim() } : {}),
      ...(input.tickerCode?.trim() ? { tickerCode: input.tickerCode.trim().toUpperCase() } : {}),
      autoSyncPrice: Boolean(input.autoSyncPrice && input.tickerCode?.trim()),
      ...(input.quantity !== undefined && input.quantity > 0 ? { quantity: input.quantity } : {}),
      ...(input.unitLabel?.trim() ? { unitLabel: input.unitLabel.trim() } : {}),
      investedAmount: Math.max(0, Number(input.investedAmount) || 0),
      currentValue: Math.max(0, Number(input.currentValue) || 0),
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      icon: meta.icon,
      color: meta.color,
      createdAt: now,
      updatedAt: now,
      updatedBy: uid,
    };
  }

  private buildFundingTx(
    txId: string,
    assetName: string,
    amount: number,
    funding: WalletFundingOption,
    now: number
  ): Transaction {
    const user = this.auth.firebaseUser();
    const profile = this.auth.userProfile();
    const cycle = this.budget.resolveCycleForEpoch(now);
    return {
      id: txId,
      type: 'transfer',
      date: now,
      year: cycle.year,
      month: cycle.month,
      yearMonth: formatYearMonth(cycle.year, cycle.month),
      amount,
      description: `Investasi ${assetName}`,
      walletId: funding.walletId,
      walletName: funding.walletName,
      toWalletName: assetName,
      ...(funding.budgetItemId ? { budgetItemId: funding.budgetItemId } : {}),
      ...(funding.budgetItemName ? { budgetItemName: funding.budgetItemName } : {}),
      ...(funding.budgetCategory ? { budgetCategory: funding.budgetCategory } : {}),
      createdBy: user?.uid ?? '',
      createdByName: profile?.displayName || user?.displayName || 'Anggota',
      createdAt: now,
      updatedAt: now,
    };
  }

  async createAsset(
    input: CreateInvestmentInput,
    funding?: WalletFundingOption
  ): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    if (!wsId) throw new Error('Workspace belum aktif.');

    const now = Date.now();
    const assetRef = doc(collection(this.fb.db, `workspaces/${wsId}/investments`));
    const payload = this.buildAssetDoc(assetRef.id, input, uid, now);

    if (!funding?.walletId || payload.investedAmount <= 0) {
      await runTransaction(this.fb.db, async (fsTx) => {
        fsTx.set(assetRef, payload);
      });
      return;
    }

    const walletRef = doc(this.fb.db, `workspaces/${wsId}/wallets`, funding.walletId);
    const txRef = doc(collection(this.fb.db, `workspaces/${wsId}/transactions`));
    const txPayload = this.buildFundingTx(
      txRef.id,
      payload.name,
      payload.investedAmount,
      funding,
      now
    );

    await runTransaction(this.fb.db, async (fsTx) => {
      const wSnap = await fsTx.get(walletRef);
      if (!wSnap.exists()) throw new Error('Dompet sumber tidak ditemukan.');
      const curBal = Number((wSnap.data() as Wallet).currentBalance) || 0;
      fsTx.update(walletRef, {
        currentBalance: curBal - payload.investedAmount,
        updatedAt: now,
      });
      fsTx.set(txRef, txPayload);
      fsTx.set(assetRef, payload);
    });
  }

  async updateAsset(
    assetId: string,
    input: Partial<CreateInvestmentInput>
  ): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    if (!wsId) throw new Error('Workspace belum aktif.');

    const meta = input.category ? INVESTMENT_CATEGORY_META[input.category] : undefined;
    const patch: Record<string, unknown> = {
      updatedAt: Date.now(),
      updatedBy: uid,
    };

    if (input.name !== undefined) patch['name'] = input.name.trim();
    if (input.category !== undefined) {
      patch['category'] = input.category;
      if (meta) {
        patch['icon'] = meta.icon;
        patch['color'] = meta.color;
      }
    }
    if (input.institution !== undefined) patch['institution'] = input.institution.trim();
    if (input.tickerCode !== undefined) {
      patch['tickerCode'] = input.tickerCode.trim().toUpperCase();
    }
    if (input.autoSyncPrice !== undefined) {
      patch['autoSyncPrice'] = Boolean(input.autoSyncPrice && (input.tickerCode ?? '').trim());
    }
    if (input.quantity !== undefined) patch['quantity'] = Math.max(0, Number(input.quantity) || 0);
    if (input.unitLabel !== undefined) patch['unitLabel'] = input.unitLabel.trim();
    if (input.investedAmount !== undefined) {
      patch['investedAmount'] = Math.max(0, Number(input.investedAmount) || 0);
    }
    if (input.currentValue !== undefined) {
      patch['currentValue'] = Math.max(0, Number(input.currentValue) || 0);
    }
    if (input.notes !== undefined) patch['notes'] = input.notes.trim();

    await updateDoc(doc(this.fb.db, `workspaces/${wsId}/investments`, assetId), patch);
  }

  async topUpAsset(
    asset: InvestmentAsset,
    addedAmount: number,
    addedQuantity = 0,
    funding?: WalletFundingOption
  ): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    if (!wsId) throw new Error('Workspace belum aktif.');
    if (addedAmount <= 0) throw new Error('Nominal top-up harus lebih dari Rp 0.');

    const now = Date.now();
    const assetRef = doc(this.fb.db, `workspaces/${wsId}/investments`, asset.id);
    const nextQty = (Number(asset.quantity) || 0) + Math.max(0, Number(addedQuantity) || 0);
    const nextInvested = (Number(asset.investedAmount) || 0) + addedAmount;
    const nextCurrent = (Number(asset.currentValue) || 0) + addedAmount;

    await runTransaction(this.fb.db, async (fsTx) => {
      if (funding?.walletId) {
        const walletRef = doc(this.fb.db, `workspaces/${wsId}/wallets`, funding.walletId);
        const wSnap = await fsTx.get(walletRef);
        if (!wSnap.exists()) throw new Error('Dompet sumber tidak ditemukan.');
        const curBal = Number((wSnap.data() as Wallet).currentBalance) || 0;
        const txRef = doc(collection(this.fb.db, `workspaces/${wsId}/transactions`));
        const txPayload = this.buildFundingTx(txRef.id, asset.name, addedAmount, funding, now);
        fsTx.update(walletRef, { currentBalance: curBal - addedAmount, updatedAt: now });
        fsTx.set(txRef, txPayload);
      }

      fsTx.update(assetRef, {
        investedAmount: nextInvested,
        currentValue: nextCurrent,
        ...(nextQty > 0 ? { quantity: nextQty } : {}),
        updatedAt: now,
        updatedBy: uid,
      });
    });
  }

  async liquidateAsset(
    asset: InvestmentAsset,
    proceedsAmount: number,
    walletId: string,
    walletName: string,
    sellAll: boolean,
    soldQuantity = 0
  ): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    const user = this.auth.firebaseUser();
    const profile = this.auth.userProfile();
    if (!wsId) throw new Error('Workspace belum aktif.');
    if (proceedsAmount <= 0) throw new Error('Nominal pencairan harus lebih dari Rp 0.');

    const now = Date.now();
    const cycle = this.budget.resolveCycleForEpoch(now);
    const assetRef = doc(this.fb.db, `workspaces/${wsId}/investments`, asset.id);
    const walletRef = doc(this.fb.db, `workspaces/${wsId}/wallets`, walletId);
    const txRef = doc(collection(this.fb.db, `workspaces/${wsId}/transactions`));

    const txPayload: Transaction = {
      id: txRef.id,
      type: 'income',
      date: now,
      year: cycle.year,
      month: cycle.month,
      yearMonth: formatYearMonth(cycle.year, cycle.month),
      amount: proceedsAmount,
      description: `Cairkan ${asset.name}`,
      incomeSourceName: 'Pencairan Investasi',
      isSalaryIncome: false,
      walletId,
      walletName,
      createdBy: user?.uid ?? '',
      createdByName: profile?.displayName || user?.displayName || 'Anggota',
      createdAt: now,
      updatedAt: now,
    };

    await runTransaction(this.fb.db, async (fsTx) => {
      const wSnap = await fsTx.get(walletRef);
      if (!wSnap.exists()) throw new Error('Dompet tujuan tidak ditemukan.');
      const curBal = Number((wSnap.data() as Wallet).currentBalance) || 0;

      fsTx.update(walletRef, { currentBalance: curBal + proceedsAmount, updatedAt: now });
      fsTx.set(txRef, txPayload);

      if (sellAll) {
        fsTx.delete(assetRef);
      } else {
        const curQty = Number(asset.quantity) || 0;
        const nextQty = Math.max(0, curQty - Math.max(0, Number(soldQuantity) || 0));
        const curVal = Number(asset.currentValue) || 0;
        const ratioRemaining = curVal > 0 ? Math.max(0, (curVal - proceedsAmount) / curVal) : 0;
        const nextInvested = Math.round((Number(asset.investedAmount) || 0) * ratioRemaining);
        const nextCurrent = Math.max(0, curVal - proceedsAmount);

        fsTx.update(assetRef, {
          investedAmount: nextInvested,
          currentValue: nextCurrent,
          ...(curQty > 0 ? { quantity: nextQty } : {}),
          updatedAt: now,
          updatedBy: uid,
        });
      }
    });
  }

  async deleteAsset(assetId: string): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) throw new Error('Workspace belum aktif.');
    await deleteDoc(doc(this.fb.db, `workspaces/${wsId}/investments`, assetId));
  }

  async loadMutualFunds(): Promise<MutualFundCatalogItem[]> {
    if (!this.mutualFundsPromise) {
      this.mutualFundsPromise = fetch('https://reksadana.risanb.com/api/funds.json')
        .then(async (res) => {
          if (!res.ok) throw new Error('Gagal memuat daftar reksadana.');
          const rows = (await res.json()) as Array<{
            id?: string;
            name?: string;
            manager?: string;
            type?: string;
            currency?: string;
            active?: boolean;
            nav?: number;
            nav_date?: string;
          }>;
          return rows
            .filter(
              (r) =>
                r.active &&
                r.currency === 'IDR' &&
                r.id &&
                r.name &&
                Number.isFinite(Number(r.nav)) &&
                Number(r.nav) > 0
            )
            .map((r) => ({
              id: String(r.id).toUpperCase(),
              name: String(r.name),
              manager: String(r.manager || ''),
              type: String(r.type || 'Reksadana'),
              nav: Number(r.nav),
              navDate: String(r.nav_date || ''),
            }));
        })
        .catch((err) => {
          this.mutualFundsPromise = null;
          throw err;
        });
    }
    return this.mutualFundsPromise;
  }
}
