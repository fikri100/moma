import { Component, computed, effect, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Transaction, TransactionType } from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { TransactionService } from '../../core/services/transaction.service';
import { WalletService } from '../../core/services/wallet.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import {
  endOfDayEpoch,
  formatCycleRangeLabel,
  getMonthName,
  startOfDayEpoch,
} from '../../core/utils/budget-calculator';
import {
  DateRangeDialogComponent,
  DateRangeDialogResult,
} from '../../shared/components/date-range-dialog.component';
import { ConfirmService } from '../../shared/services/confirm.service';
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
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly txModal = inject(TransactionModalService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  readonly filterType = signal<'all' | TransactionType>('all');
  readonly filterWalletId = signal<string>('all');
  readonly searchText = signal<string>('');
  readonly filterStartDate = signal<Date | null>(null);
  readonly filterEndDate = signal<Date | null>(null);
  readonly rangeTransactions = signal<Transaction[]>([]);

  readonly hasDateFilter = computed(
    () => Boolean(this.filterStartDate() && this.filterEndDate())
  );

  readonly dateRangeLabel = computed(() => {
    const start = this.filterStartDate();
    const end = this.filterEndDate();
    if (!start || !end) return '';
    return formatCycleRangeLabel(start, end);
  });

  readonly monthLabel = computed(
    () => `${getMonthName(this.budget.selectedMonth())} ${this.budget.selectedYear()}`
  );

  private readonly sourceTransactions = computed(() =>
    this.hasDateFilter() ? this.rangeTransactions() : this.txService.monthlyTransactions()
  );

  readonly filteredTransactions = computed(() => {
    const type = this.filterType();
    const wId = this.filterWalletId();
    const q = this.searchText().trim().toLowerCase();

    return this.sourceTransactions().filter((tx) => {
      if (type !== 'all' && tx.type !== type) return false;
      if (wId !== 'all' && tx.walletId !== wId && tx.toWalletId !== wId) return false;
      if (q) {
        const hay = `${tx.description} ${tx.budgetItemName ?? ''} ${tx.incomeSourceName ?? ''} ${tx.walletName} ${tx.toWalletName ?? ''}`.toLowerCase();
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

  constructor() {
    const initialWallet = this.route.snapshot.queryParamMap.get('wallet');
    if (initialWallet) {
      this.filterWalletId.set(initialWallet);
    }

    effect((onCleanup) => {
      const wsId = this.ws.activeWorkspaceId();
      const start = this.filterStartDate();
      const end = this.filterEndDate();

      if (!wsId || !start || !end) {
        this.rangeTransactions.set([]);
        return;
      }

      const unsub = this.txService.watchDateRange(
        startOfDayEpoch(start),
        endOfDayEpoch(end),
        (items) => this.rangeTransactions.set(items),
        (msg) => this.toast.error(`Gagal memuat transaksi: ${msg}`)
      );
      onCleanup(() => unsub());
    });
  }

  private toDateKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }

  async openDateRangeFilter(): Promise<void> {
    const res = await firstValueFrom(
      this.dialog
        .open(DateRangeDialogComponent, {
          width: '380px',
          maxWidth: '94vw',
          panelClass: 'moma-rounded-dialog',
          data: {
            startDate: this.filterStartDate(),
            endDate: this.filterEndDate(),
          },
        })
        .afterClosed()
    );
    if (!res) return;
    const picked = res as DateRangeDialogResult;
    this.filterStartDate.set(picked.startDate);
    this.filterEndDate.set(picked.endDate);
  }

  clearDateRange(): void {
    this.filterStartDate.set(null);
    this.filterEndDate.set(null);
  }

  openEdit(tx: Transaction): void {
    this.txModal.openEdit(tx);
  }

  async deleteTx(tx: Transaction): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Hapus Transaksi?',
      message: `Transaksi "${tx.description || this.typeLabel(tx.type)}" akan dihapus dan saldo dompet akan dikembalikan.`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      warn: true,
    });
    if (!confirmed) return;
    try {
      await this.txService.deleteTransaction(tx);
      this.toast.success('Transaksi dihapus dan saldo dompet dikembalikan');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus transaksi';
      this.toast.error(msg);
    }
  }

  typeIcon(type: TransactionType): string {
    switch (type) {
      case 'income':
        return 'south_west';
      case 'transfer':
        return 'swap_horiz';
      case 'adjustment':
        return 'tune';
      default:
        return 'shopping_bag';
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

  exportCsv(): void {
    const items = this.filteredTransactions();
    if (items.length === 0) return;

    const esc = (val: string | number | undefined): string => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };

    const header = [
      'Tanggal',
      'Tipe',
      'Keterangan',
      'Pos / Sumber',
      'Dompet Asal',
      'Dompet Tujuan',
      'Nominal (Rp)',
      'Dicatat Oleh',
    ];
    const lines = [header.join(',')];

    for (const tx of items) {
      const dateStr = new Date(tx.date).toLocaleDateString('id-ID', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      const posOrSource =
        tx.type === 'income' ? tx.incomeSourceName : tx.budgetItemName;
      lines.push(
        [
          esc(dateStr),
          esc(this.typeLabel(tx.type)),
          esc(tx.description),
          esc(posOrSource),
          esc(tx.walletName),
          esc(tx.toWalletName),
          tx.amount,
          esc(tx.createdByName),
        ].join(',')
      );
    }

    const suffix = this.hasDateFilter() ? 'custom' : this.budget.selectedYearMonth();
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transaksi-moma-${suffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
