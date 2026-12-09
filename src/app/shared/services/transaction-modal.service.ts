import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Transaction, TransactionType, Wallet } from '../../core/models/moma.models';
import { AuthService } from '../../core/services/auth.service';
import { BudgetService } from '../../core/services/budget.service';
import { WalletService } from '../../core/services/wallet.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { getMonthName } from '../../core/utils/budget-calculator';
import { PaydaySetupDialogComponent } from '../components/payday-setup-dialog.component';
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

  private async ensureReadyWallets(): Promise<Wallet[] | null> {
    if (this.ws.activeWorkspace() && !this.ws.canEdit()) {
      this.toast.error('Role Viewer hanya dapat melihat data.');
      return null;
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
        return null;
      }
    }

    if (wallets.length === 0) {
      const errMsg =
        this.auth.initError() ||
        this.walletService.walletError() ||
        'Tambahkan dompet terlebih dahulu di menu Dompet & Rekening.';
      this.toast.error(errMsg);
      return null;
    }

    return wallets;
  }

  async openPaydaySetup(target?: {
    year: number;
    month: number;
    isEarlyPayday?: boolean;
  }): Promise<void> {
    const alreadyOpen = this.dialog.openDialogs.some(
      (d) => d.componentInstance instanceof PaydaySetupDialogComponent
    );
    if (alreadyOpen) return;

    if (this.ws.activeWorkspace() && !this.ws.canEdit()) {
      this.toast.error('Role Viewer hanya dapat melihat data.');
      return;
    }

    const cycle = target ?? this.budget.currentActiveCycle();

    this.dialog.open(PaydaySetupDialogComponent, {
      width: '480px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
      data: {
        year: cycle.year,
        month: cycle.month,
        isEarlyPayday: target?.isEarlyPayday ?? false,
      },
    });
  }

  async openNew(
    defaultType: TransactionType = 'expense',
    preset?: { incomeSourceId?: string; amount?: number }
  ): Promise<void> {
    if (!this.budget.periodsLoaded()) {
      this.toast.error('Sedang memuat data siklus budget, coba sesaat lagi.');
      return;
    }

    const wallets = await this.ensureReadyWallets();
    if (!wallets) return;

    // Hard Gate: wajib setup budget siklus gajian aktif dulu sebelum transaksi baru
    if (this.budget.needsCurrentCycleSetup()) {
      const active = this.budget.currentActiveCycle();
      this.toast.error(
        `Setup budget siklus ${getMonthName(active.month)} dulu sebelum mencatat transaksi.`
      );
      await this.openPaydaySetup({ year: active.year, month: active.month });
      return;
    }

    if (!this.budget.periodExistsInDb()) {
      const selY = this.budget.selectedYear();
      const selM = this.budget.selectedMonth();
      this.toast.error(
        `Setup budget ${getMonthName(selM)} ${selY} dulu sebelum mencatat transaksi.`
      );
      await this.openPaydaySetup({ year: selY, month: selM });
      return;
    }

    const now = new Date();
    const selYear = this.budget.selectedYear();
    const selMonth = this.budget.selectedMonth();
    const cycleRange = this.budget.selectedCycleInfo();
    const inSelectedCycle =
      now.getTime() >= cycleRange.start.getTime() && now.getTime() <= cycleRange.end.getTime();
    const defaultDate = inSelectedCycle ? now : new Date(cycleRange.start);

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
