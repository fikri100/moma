import { Component, computed, inject, signal } from '@angular/core';
import { Transaction, TransactionType } from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { TransactionService } from '../../core/services/transaction.service';
import { WalletService } from '../../core/services/wallet.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { getMonthName } from '../../core/utils/budget-calculator';
import { ToastService } from '../../shared/services/toast.service';
import { TransactionModalService } from '../../shared/services/transaction-modal.service';

export interface DateGroup {
  dateKey: string;
  label: string;
  dailyNet: number;
  items: Transaction[];
}

@Component({
  selector: 'app-transactions',
  standalone: false,
  templateUrl: './transactions.component.html',
  styleUrls: ['./transactions.component.scss'],
})
export class TransactionsComponent {
  readonly ws = inject(WorkspaceService);
  readonly budget = inject(BudgetService);
  readonly walletService = inject(WalletService);
  readonly txService = inject(TransactionService);
  private readonly txModal = inject(TransactionModalService);
  private readonly toast = inject(ToastService);

  readonly filterType = signal<'all' | TransactionType>('all');
  readonly filterWalletId = signal<string>('all');
  readonly searchText = signal<string>('');

  readonly monthLabel = computed(
    () => `${getMonthName(this.budget.selectedMonth())} ${this.budget.selectedYear()}`
  );

  readonly filteredTransactions = computed(() => {
    const type = this.filterType();
    const wId = this.filterWalletId();
    const q = this.searchText().trim().toLowerCase();

    return this.txService.monthlyTransactions().filter((tx) => {
      if (type !== 'all' && tx.type !== type) return false;
      if (wId !== 'all' && tx.walletId !== wId && tx.toWalletId !== wId) return false;
      if (q) {
        const hay = `${tx.description} ${tx.budgetItemName ?? ''} ${tx.incomeSourceName ?? ''} ${tx.walletName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  readonly groupedByDate = computed<DateGroup[]>(() => {
    const groups = new Map<string, DateGroup>();
    const today = new Date();
    const todayKey = this.toDateKey(today);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayKey = this.toDateKey(yesterday);

    for (const tx of this.filteredTransactions()) {
      const d = new Date(tx.date);
      const key = this.toDateKey(d);
      let grp = groups.get(key);
      if (!grp) {
        let label = d
          .toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })
          .toUpperCase();
        if (key === todayKey) label = 'HARI INI';
        else if (key === yesterdayKey) label = 'KEMARIN';

        grp = { dateKey: key, label, dailyNet: 0, items: [] };
        groups.set(key, grp);
      }
      grp.items.push(tx);
      if (tx.type === 'income') grp.dailyNet += tx.amount;
      else if (tx.type === 'expense') grp.dailyNet -= tx.amount;
    }

    return Array.from(groups.values());
  });

  readonly totalFilteredExpense = computed(() =>
    this.filteredTransactions()
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0)
  );

  readonly totalFilteredIncome = computed(() =>
    this.filteredTransactions()
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0)
  );

  private toDateKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }

  openEdit(tx: Transaction): void {
    this.txModal.openEdit(tx);
  }

  async deleteTx(tx: Transaction): Promise<void> {
    try {
      await this.txService.deleteTransaction(tx);
      this.toast.success('Transaksi dihapus dan saldo dompet dikembalikan');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus transaksi';
      this.toast.error(msg);
    }
  }

  typeLabel(type: TransactionType): string {
    switch (type) {
      case 'expense':
        return 'Pengeluaran';
      case 'income':
        return 'Pemasukan';
      case 'transfer':
        return 'Transfer';
      case 'adjustment':
        return 'Penyesuaian';
    }
  }
}
