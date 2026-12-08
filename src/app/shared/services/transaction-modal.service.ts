import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Transaction, TransactionType } from '../../core/models/moma.models';
import { AuthService } from '../../core/services/auth.service';
import { BudgetService } from '../../core/services/budget.service';
import { WalletService } from '../../core/services/wallet.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { TransactionDialogComponent } from '../components/transaction-dialog.component';
import { ToastService } from './toast.service';

@Injectable({ providedIn: 'root' })
export class TransactionModalService {
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly ws = inject(WorkspaceService);
  private readonly walletService = inject(WalletService);
  private readonly budget = inject(BudgetService);

  async openNew(
    defaultType: TransactionType = 'expense',
    preset?: { incomeSourceId?: string; amount?: number }
  ): Promise<void> {
    if (this.ws.activeWorkspace() && !this.ws.canEdit()) {
      this.toast.error('Role Viewer hanya dapat melihat data.');
      return;
    }

    let wallets = this.walletService.activeWallets();
    if (wallets.length === 0) {
      try {
        if (!this.ws.activeWorkspaceId()) {
          await this.auth.retryEnsureWorkspace();
        }
        wallets = await this.walletService.seedDefaultWalletsIfEmpty();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal menyiapkan dompet default.';
        this.toast.error(msg, 4500);
        return;
      }
    }

    if (wallets.length === 0) {
      const errMsg =
        this.auth.initError() ||
        this.walletService.walletError() ||
        'Tambahkan dompet terlebih dahulu di Pengaturan Workspace.';
      this.toast.error(errMsg);
      return;
    }

    const now = new Date();
    const selYear = this.budget.selectedYear();
    const selMonth = this.budget.selectedMonth();
    const isCurrentPeriod = now.getFullYear() === selYear && now.getMonth() + 1 === selMonth;
    const defaultDate = isCurrentPeriod
      ? now
      : new Date(selYear, selMonth - 1, Math.min(now.getDate(), 28));

    this.dialog.open(TransactionDialogComponent, {
      width: '460px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
      data: {
        defaultType,
        defaultIncomeSourceId: preset?.incomeSourceId,
        defaultAmount: preset?.amount,
        defaultDate,
        wallets,
        period: this.budget.activeBudgetOrTemplate(),
      },
    });
  }

  openEdit(tx: Transaction): void {
    this.dialog.open(TransactionDialogComponent, {
      width: '460px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
      data: {
        transaction: tx,
        wallets: this.walletService.wallets(),
        period: this.budget.activeBudgetOrTemplate(),
      },
    });
  }
}
