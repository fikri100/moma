import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createDefaultWallets } from '../data/default-seed';
import { Wallet, WalletCategory } from '../models/moma.models';
import { formatAppError } from '../utils/error-formatter';
import { FirebaseService } from './firebase.service';
import { WorkspaceService } from './workspace.service';

@Injectable({ providedIn: 'root' })
export class WalletService {
  private readonly fb = inject(FirebaseService);
  private readonly ws = inject(WorkspaceService);

  readonly wallets = signal<Wallet[]>([]);
  readonly walletError = signal<string | null>(null);
  readonly activeWallets = computed(() => this.wallets().filter((w) => w.isActive));
  readonly totalBalance = computed(() =>
    this.activeWallets().reduce((sum, w) => sum + (Number(w.currentBalance) || 0), 0)
  );

  private unsub: (() => void) | null = null;

  constructor() {
    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      this.unsub?.();
      this.unsub = null;
      this.walletError.set(null);

      if (!wsId || !this.fb.isConfigured) {
        this.wallets.set([]);
        return;
      }

      const q = query(
        collection(this.fb.db, `workspaces/${wsId}/wallets`),
        orderBy('sortOrder', 'asc')
      );
      this.unsub = onSnapshot(
        q,
        (snap) => {
          this.wallets.set(snap.docs.map((d) => ({ ...(d.data() as Wallet), id: d.id })));
        },
        (err) => {
          console.error('Wallet snapshot error', err);
          this.walletError.set(formatAppError(err, 'Gagal memuat daftar dompet.'));
        }
      );
    });
  }

  async seedDefaultWalletsIfEmpty(): Promise<Wallet[]> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) return [];

    const existing = await getDocs(
      query(collection(this.fb.db, `workspaces/${wsId}/wallets`), limit(1))
    );
    if (!existing.empty) {
      return this.activeWallets();
    }

    const batch = writeBatch(this.fb.db);
    const created: Wallet[] = [];
    for (const wallet of createDefaultWallets()) {
      const wRef = doc(collection(this.fb.db, `workspaces/${wsId}/wallets`));
      const full: Wallet = { ...wallet, id: wRef.id };
      batch.set(wRef, full);
      created.push(full);
    }
    await batch.commit();
    this.wallets.set(created);
    return created;
  }

  async createWallet(input: {
    name: string;
    category: WalletCategory;
    initialBalance: number;
    icon: string;
    color: string;
  }): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) throw new Error('Workspace belum aktif.');

    const now = Date.now();
    const ref = doc(collection(this.fb.db, `workspaces/${wsId}/wallets`));
    const wallet: Wallet = {
      id: ref.id,
      name: input.name.trim(),
      category: input.category,
      initialBalance: input.initialBalance,
      currentBalance: input.initialBalance,
      icon: input.icon,
      color: input.color,
      isActive: true,
      sortOrder: this.wallets().length + 1,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, wallet);
  }

  async updateWallet(
    walletId: string,
    patch: Partial<Pick<Wallet, 'name' | 'category' | 'icon' | 'color' | 'isActive'>>
  ): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) return;
    await updateDoc(doc(this.fb.db, `workspaces/${wsId}/wallets`, walletId), {
      ...patch,
      updatedAt: Date.now(),
    });
  }

  async hasTransactions(walletId: string): Promise<boolean> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) return false;
    const txCol = collection(this.fb.db, `workspaces/${wsId}/transactions`);
    const [asSource, asTarget] = await Promise.all([
      getDocs(query(txCol, where('walletId', '==', walletId), limit(1))),
      getDocs(query(txCol, where('toWalletId', '==', walletId), limit(1))),
    ]);
    return !asSource.empty || !asTarget.empty;
  }

  async deleteWallet(walletId: string): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) throw new Error('Workspace belum aktif.');
    if (this.wallets().length <= 1) {
      throw new Error('Minimal harus tersisa 1 dompet atau rekening.');
    }
    await deleteDoc(doc(this.fb.db, `workspaces/${wsId}/wallets`, walletId));
  }
}
