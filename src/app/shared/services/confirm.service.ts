import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { BudgetOverrunCheck } from '../../core/utils/budget-calculator';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../components/confirm-dialog.component';

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly dialog = inject(MatDialog);

  async ask(data: ConfirmDialogData): Promise<boolean> {
    const res = await firstValueFrom(
      this.dialog
        .open(ConfirmDialogComponent, {
          width: '380px',
          maxWidth: '92vw',
          panelClass: 'moma-rounded-dialog',
          data,
        })
        .afterClosed()
    );
    return Boolean(res);
  }

  async askOverBudget(check: BudgetOverrunCheck | null): Promise<boolean> {
    if (!check || !check.isOverBudget) return true;
    const fmt = (n: number) => `Rp ${Math.abs(Math.round(n)).toLocaleString('id-ID')}`;
    const remainingText =
      check.remainingBefore > 0
        ? `sisa ${fmt(check.remainingBefore)}`
        : `sudah melebihi ${fmt(Math.abs(check.remainingBefore))}`;
    return this.ask({
      title: 'Melebihi Budget',
      message:
        `Pos "${check.budgetItemName}" memiliki budget ${fmt(check.budgetAmount)} (${remainingText}). ` +
        `Nominal ${fmt(check.newAmount)} akan melebihi budget sebesar ${fmt(check.overrunAmount)}. ` +
        `Lanjutkan menyimpan transaksi ini?`,
      confirmText: 'Simpan',
      cancelText: 'Batal',
      warn: false,
      icon: 'warning_amber',
    });
  }
}
