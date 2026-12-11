import { Injectable, effect, inject, signal } from '@angular/core';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { Transaction, Wallet } from '../models/moma.models';
import {
  BudgetOverrunCheck,
  evaluateBudgetItemOverrun,
  formatYearMonth,
} from '../utils/budget-calculator';
import { formatAppError } from '../utils/error-formatter';
import { AuthService } from './auth.service';
import { BudgetService } from './budget.service';
import { FirebaseService } from './firebase.service';
import { WorkspaceService } from './workspace.service';

export type TransactionInput = Omit<
  Transaction,
  'id' | 'year' | 'month' | 'yearMonth' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt'
>;

@Injectable({ providedIn: 'root' })
export class TransactionService {
  private readonly fb = inject(FirebaseService);
  private readonly auth = inject(AuthService);
  private readonly ws = inject(WorkspaceService);
  private readonly budget = inject(BudgetService);

  readonly monthlyTransactions = signal<Transaction[]>([]);
  readonly annualTransactions = signal<Transaction[]>([]);
  readonly annualYear = signal<number>(new Date().getFullYear());
  readonly txError = signal<string | null>(null);

  private monthlyUnsub: (() => void) | null = null;
  private annualUnsub: (() => void) | null = null;

  constructor() {
    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      const ym = this.budget.selectedYearMonth();
      this.monthlyUnsub?.();
      this.monthlyUnsub = null;

      if (!wsId || !this.fb.isConfigured) {
        this.monthlyTransactions.set([]);
        return;
      }

      const q = query(
        collection(this.fb.db, `workspaces/${wsId}/transactions`),
        where('yearMonth', '==', ym),
        orderBy('date', 'desc')
      );
      this.monthlyUnsub = onSnapshot(
        q,
        (snap) => {
          this.txError.set(null);
          this.monthlyTransactions.set(
            snap.docs.map((d) => ({ ...(d.data() as Transaction), id: d.id }))
          );
        },
        (err) => {
          console.error('Monthly transactions snapshot error', err);
          this.txError.set(formatAppError(err, 'Gagal memuat transaksi bulanan.'));
        }
      );
    });

    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      const year = this.annualYear();
      this.annualUnsub?.();
      this.annualUnsub = null;

      if (!wsId || !this.fb.isConfigured) {
        this.annualTransactions.set([]);
        return;
      }

      const q = query(
        collection(this.fb.db, `workspaces/${wsId}/transactions`),
        where('year', '==', year),
        orderBy('date', 'desc')
      );
      this.annualUnsub = onSnapshot(q, (snap) => {
        this.annualTransactions.set(
          snap.docs.map((d) => ({ ...(d.data() as Transaction), id: d.id }))
        );
      });
    });
  }

  private computeWalletDeltas(tx: Pick<Transaction, 'type' | 'amount' | 'walletId' | 'toWalletId'>, sign: 1 | -1): Map<string, number> {
    const deltas = new Map<string, number>();
    const add = (walletId: string | undefined, val: number) => {
      if (!walletId) return;
      deltas.set(walletId, (deltas.get(walletId) ?? 0) + val * sign);
    };

    if (tx.type === 'expense') {
      add(tx.walletId, -tx.amount);
    } else if (tx.type === 'income' || tx.type === 'adjustment') {
      add(tx.walletId, tx.amount);
    } else if (tx.type === 'transfer') {
      add(tx.walletId, -tx.amount);
      add(tx.toWalletId, tx.amount);
    }
    return deltas;
  }

  private buildTransactionPayload(
    input: TransactionInput,
    id: string,
    createdBy: string,
    createdByName: string,
    createdAt: number,
    overrideCycle?: { year: number; month: number }
  ): Transaction {
    const resolved = overrideCycle
      ? {
          year: overrideCycle.year,
          month: overrideCycle.month,
          id: formatYearMonth(overrideCycle.year, overrideCycle.month),
        }
      : this.budget.resolveCycleForEpoch(input.date);

    const payload: Transaction = {
      ...input,
      id,
      year: resolved.year,
      month: resolved.month,
      yearMonth: resolved.id,
      createdBy,
      createdByName,
      createdAt,
      updatedAt: Date.now(),
    };

    // Strip undefined fields because Firestore rejects undefined values
    Object.keys(payload).forEach((k) => {
      if ((payload as unknown as Record<string, unknown>)[k] === undefined) {
        delete (payload as unknown as Record<string, unknown>)[k];
      }
    });

    return payload;
  }

  async createTransaction(
    input: TransactionInput,
    overrideCycle?: { year: number; month: number }
  ): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    const user = this.auth.firebaseUser();
    const profile = this.auth.userProfile();
    if (!wsId || !user) throw new Error('Workspace atau user belum siap.');

    const now = Date.now();
    const txRef = doc(collection(this.fb.db, `workspaces/${wsId}/transactions`));
    const payload = this.buildTransactionPayload(
      input,
      txRef.id,
      user.uid,
      profile?.displayName || user.displayName || user.email || 'Anggota',
      now,
      overrideCycle
    );

    const deltas = this.computeWalletDeltas(payload, 1);

    await runTransaction(this.fb.db, async (fsTx) => {
      const walletUpdates: Array<{ ref: ReturnType<typeof doc>; newBalance: number }> = [];
      for (const [walletId, delta] of deltas.entries()) {
        const wRef = doc(this.fb.db, `workspaces/${wsId}/wallets`, walletId);
        const wSnap = await fsTx.get(wRef);
        if (!wSnap.exists()) throw new Error('Dompet tidak ditemukan.');
        const current = Number((wSnap.data() as Wallet).currentBalance) || 0;
        walletUpdates.push({ ref: wRef, newBalance: current + delta });
      }

      fsTx.set(txRef, payload);
      for (const upd of walletUpdates) {
        fsTx.update(upd.ref, { currentBalance: upd.newBalance, updatedAt: now });
      }
    });
  }

  async updateTransaction(oldTx: Transaction, input: TransactionInput): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) throw new Error('Workspace belum aktif.');

    const now = Date.now();
    const txRef = doc(this.fb.db, `workspaces/${wsId}/transactions`, oldTx.id);
    const updated = this.buildTransactionPayload(
      input,
      oldTx.id,
      oldTx.createdBy,
      oldTx.createdByName,
      oldTx.createdAt
    );

    const netDeltas = this.computeWalletDeltas(oldTx, -1);
    for (const [wId, delta] of this.computeWalletDeltas(updated, 1).entries()) {
      netDeltas.set(wId, (netDeltas.get(wId) ?? 0) + delta);
    }

    await runTransaction(this.fb.db, async (fsTx) => {
      const walletUpdates: Array<{ ref: ReturnType<typeof doc>; newBalance: number }> = [];
      for (const [walletId, delta] of netDeltas.entries()) {
        if (delta === 0) continue;
        const wRef = doc(this.fb.db, `workspaces/${wsId}/wallets`, walletId);
        const wSnap = await fsTx.get(wRef);
        if (!wSnap.exists()) continue;
        const current = Number((wSnap.data() as Wallet).currentBalance) || 0;
        walletUpdates.push({ ref: wRef, newBalance: current + delta });
      }

      fsTx.set(txRef, updated);
      for (const upd of walletUpdates) {
        fsTx.update(upd.ref, { currentBalance: upd.newBalance, updatedAt: now });
      }
    });
  }

  async deleteTransaction(txItem: Transaction): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) throw new Error('Workspace belum aktif.');

    const now = Date.now();
    const txRef = doc(this.fb.db, `workspaces/${wsId}/transactions`, txItem.id);
    const deltas = this.computeWalletDeltas(txItem, -1);

    await runTransaction(this.fb.db, async (fsTx) => {
      const walletUpdates: Array<{ ref: ReturnType<typeof doc>; newBalance: number }> = [];
      for (const [walletId, delta] of deltas.entries()) {
        const wRef = doc(this.fb.db, `workspaces/${wsId}/wallets`, walletId);
        const wSnap = await fsTx.get(wRef);
        if (!wSnap.exists()) continue;
        const current = Number((wSnap.data() as Wallet).currentBalance) || 0;
        walletUpdates.push({ ref: wRef, newBalance: current + delta });
      }

      fsTx.delete(txRef);
      for (const upd of walletUpdates) {
        fsTx.update(upd.ref, { currentBalance: upd.newBalance, updatedAt: now });
      }
    });
  }

  watchDateRange(
    startMs: number,
    endMs: number,
    onData: (items: Transaction[]) => void,
    onError?: (msg: string) => void
  ): () => void {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId || !this.fb.isConfigured) {
      onData([]);
      return () => {};
    }

    const q = query(
      collection(this.fb.db, `workspaces/${wsId}/transactions`),
      where('date', '>=', startMs),
      where('date', '<=', endMs),
      orderBy('date', 'desc')
    );

    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => ({ ...(d.data() as Transaction), id: d.id })));
      },
      (err) => {
        console.error('Date range transactions snapshot error', err);
        onError?.(formatAppError(err, 'Gagal memuat transaksi.'));
      }
    );
  }

  previewBudgetOverrun(
    epochMs: number,
    budgetItemId: string | undefined,
    newAmount: number,
    excludeTransactionId?: string
  ): BudgetOverrunCheck | null {
    if (!budgetItemId || !(newAmount > 0)) return null;
    const cycle = this.budget.resolveCycleForEpoch(epochMs);
    if (cycle.id !== this.budget.selectedYearMonth()) return null;
    const period = this.budget.periodsById().get(cycle.id);
    return evaluateBudgetItemOverrun(
      period,
      this.monthlyTransactions(),
      budgetItemId,
      newAmount,
      excludeTransactionId
    );
  }

  async checkBudgetOverrun(
    epochMs: number,
    budgetItemId: string | undefined,
    newAmount: number,
    excludeTransactionId?: string
  ): Promise<BudgetOverrunCheck | null> {
    if (!budgetItemId || !(newAmount > 0)) return null;
    const wsId = this.ws.activeWorkspaceId();
    const cycle = this.budget.resolveCycleForEpoch(epochMs);
    const period = this.budget.periodsById().get(cycle.id);
    if (!period || !wsId || !this.fb.isConfigured) return null;

    let txs: Transaction[];
    if (cycle.id === this.budget.selectedYearMonth()) {
      txs = this.monthlyTransactions();
    } else {
      const snap = await getDocs(
        query(
          collection(this.fb.db, `workspaces/${wsId}/transactions`),
          where('yearMonth', '==', cycle.id)
        )
      );
      txs = snap.docs.map((d) => ({ ...(d.data() as Transaction), id: d.id }));
    }

    return evaluateBudgetItemOverrun(period, txs, budgetItemId, newAmount, excludeTransactionId);
  }
}
