import { Component, Inject, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import {
  BudgetPeriod,
  Transaction,
  TransactionType,
  Wallet,
} from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { TransactionInput, TransactionService } from '../../core/services/transaction.service';
import {
  BudgetOverrunCheck,
  formatBudgetOverrunHint,
  formatThousandsId,
  getMonthName,
  parseThousandsId,
} from '../../core/utils/budget-calculator';
import { ConfirmService } from '../services/confirm.service';
import { ToastService } from '../services/toast.service';

export interface TransactionDialogData {
  transaction?: Transaction;
  defaultType?: TransactionType;
  defaultIncomeSourceId?: string;
  defaultAmount?: number;
  defaultDate?: Date;
  wallets: Wallet[];
  period: BudgetPeriod;
}

@Component({
  selector: 'app-transaction-dialog',
  standalone: false,
  templateUrl: './transaction-dialog.component.html',
  styles: [
    `
      .dialog-title-bar {
        display: flex !important;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .dialog-title-text {
        min-width: 0;
        flex: 1;
      }
      .dialog-close-btn {
        width: 34px !important;
        height: 34px !important;
        padding: 0 !important;
        border-radius: 30% !important;
        background: #f3efe7;
        color: #141413;
        flex-shrink: 0;
        display: inline-flex !important;
        align-items: center;
        justify-content: center;
        mat-icon {
          font-size: 19px;
          width: 19px;
          height: 19px;
        }
      }
      .dialog-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: 100%;
        padding-top: 2px;
      }
      .amount-hero {
        text-align: center;
        background: #f8f6f2;
        border-radius: 18px;
        padding: 12px 12px;
        border: 1px solid rgba(20, 20, 19, 0.06);
      }
      .amount-prefix {
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #78716c;
      }
      .amount-input-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        margin-top: 4px;
      }
      .rp-label {
        font-family: 'Plus Jakarta Sans', sans-serif;
        font-size: 1.4rem;
        font-weight: 800;
        color: #78716c;
      }
      .hero-num-input {
        width: min(220px, 62vw);
        border: none;
        outline: none;
        background: transparent;
        font-family: 'Plus Jakarta Sans', sans-serif;
        font-size: clamp(1.4rem, 6.4vw, 1.9rem);
        font-weight: 800;
        color: #141413;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }
      .quick-amounts {
        display: flex;
        justify-content: center;
        gap: 6px;
        margin-top: 8px;
        flex-wrap: wrap;
      }
      .field-label {
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: #78716c;
        margin-bottom: 6px;
      }
      .chip-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        max-height: 106px;
        overflow-y: auto;
      }
      .row-inputs {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }
      .tx-dialog-actions {
        display: grid !important;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        padding: 8px 18px 18px !important;
        margin: 0 !important;
      }
      .tx-action-btn {
        height: 44px !important;
        border-radius: 999px !important;
        font-weight: 700 !important;
      }
      .budget-hint {
        margin-top: 6px;
        font-size: 0.72rem;
        font-weight: 600;
        color: #78716c;

        &.over {
          color: #b45309;
        }
      }
      @media (max-width: 480px) {
        .row-inputs {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
})
export class TransactionDialogComponent {
  private readonly txService = inject(TransactionService);
  private readonly budgetService = inject(BudgetService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly dialogRef = inject(MatDialogRef<TransactionDialogComponent>);

  readonly isEdit: boolean;
  readonly saving = signal(false);

  type: TransactionType;
  dateValue: Date;
  amount: number | null;
  amountText = '';
  description: string;
  walletId: string;
  toWalletId: string;
  budgetItemId: string;
  transferBudgetItemId: string;
  incomeSourceId: string;
  customIncomeName = '';

  readonly budgetOptions: Array<{ id: string; name: string; category: string }>;
  readonly savingsOptions: Array<{ id: string; name: string; category: string }>;

  constructor(@Inject(MAT_DIALOG_DATA) public readonly data: TransactionDialogData) {
    const tx = data.transaction;
    this.isEdit = Boolean(tx);

    this.budgetOptions = [
      ...(data.period.fixedItems ?? []).map((f) => ({
        id: f.id,
        name: f.name,
        category: f.category,
      })),
      ...(data.period.variableItems ?? []).map((v) => ({
        id: v.id,
        name: v.name,
        category: v.categoryLabel,
      })),
    ];

    this.savingsOptions = (data.period.variableItems ?? [])
      .filter((v) => v.group === 'savings_investment')
      .map((v) => ({
        id: v.id,
        name: v.name,
        category: v.categoryLabel,
      }));

    this.type = tx?.type ?? data.defaultType ?? 'expense';
    this.dateValue = tx ? new Date(tx.date) : data.defaultDate ?? new Date();
    this.amount = tx ? tx.amount : data.defaultAmount ?? null;
    this.amountText = formatThousandsId(this.amount, this.type === 'adjustment');
    this.description = tx?.description ?? '';
    this.walletId = tx?.walletId ?? data.wallets[0]?.id ?? '';
    this.toWalletId =
      tx?.toWalletId ?? data.wallets.find((w) => w.id !== this.walletId)?.id ?? '';
    this.budgetItemId = tx?.budgetItemId ?? this.budgetOptions[0]?.id ?? '';
    this.transferBudgetItemId = tx?.type === 'transfer' ? (tx.budgetItemId ?? '') : '';
    this.incomeSourceId =
      tx?.incomeSourceId ??
      data.defaultIncomeSourceId ??
      data.period.incomes[0]?.id ??
      'inc-salary';
  }

  onAmountTextChange(raw: string): void {
    const parsed = parseThousandsId(raw, this.type === 'adjustment');
    this.amount = parsed.value;
    this.amountText = parsed.text;
  }

  addPresetAmount(delta: number): void {
    this.amount = (Number(this.amount) || 0) + delta;
    this.amountText = formatThousandsId(this.amount, this.type === 'adjustment');
  }

  get resolvedCycleLabel(): string {
    const ms = this.dateValue ? this.dateValue.getTime() : Date.now();
    const info = this.budgetService.resolveCycleForEpoch(ms);
    return `${getMonthName(info.month)} ${info.year} (${info.rangeLabel})`;
  }

  get activeBudgetItemId(): string | undefined {
    if (this.type === 'expense') return this.budgetItemId || undefined;
    if (this.type === 'transfer') return this.transferBudgetItemId || undefined;
    return undefined;
  }

  get liveBudgetCheck(): BudgetOverrunCheck | null {
    const itemId = this.activeBudgetItemId;
    if (!itemId) return null;
    const ms = this.dateValue ? this.dateValue.getTime() : Date.now();
    const amt = Number(this.amount) || 0;
    if (amt <= 0) {
      return this.txService.previewBudgetOverrun(ms, itemId, 1, this.data.transaction?.id);
    }
    return this.txService.previewBudgetOverrun(ms, itemId, amt, this.data.transaction?.id);
  }

  formatBudgetHint(check: BudgetOverrunCheck): string {
    return formatBudgetOverrunHint(check, Number(this.amount) || 0);
  }

  get canSubmit(): boolean {
    if (this.saving() || !this.walletId || this.amount === null || this.amount === 0) {
      return false;
    }
    if (this.type !== 'adjustment' && this.amount <= 0) return false;
    if (this.type === 'expense' && !this.budgetItemId) return false;
    if (this.type === 'transfer' && (!this.toWalletId || this.toWalletId === this.walletId)) {
      return false;
    }
    if (this.type === 'income' && this.incomeSourceId === 'custom' && !this.customIncomeName.trim()) {
      return false;
    }
    return true;
  }

  async submit(): Promise<void> {
    if (!this.canSubmit || this.amount === null) return;

    const targetCycle = this.budgetService.resolveCycleForEpoch(this.dateValue.getTime());
    if (!this.isEdit && !this.budgetService.periodsById().has(targetCycle.id)) {
      this.toast.error(
        `Siklus ${getMonthName(targetCycle.month)} ${targetCycle.year} belum di-setup. Setup budget siklus tersebut terlebih dahulu.`
      );
      return;
    }

    if (this.activeBudgetItemId && Number(this.amount) > 0) {
      const check = await this.txService.checkBudgetOverrun(
        this.dateValue.getTime(),
        this.activeBudgetItemId,
        Number(this.amount),
        this.data.transaction?.id
      );
      const ok = await this.confirm.askOverBudget(check);
      if (!ok) return;
    }

    this.saving.set(true);

    try {
      const wallet = this.data.wallets.find((w) => w.id === this.walletId);
      const toWallet = this.data.wallets.find((w) => w.id === this.toWalletId);
      const budgetOpt = this.budgetOptions.find((b) => b.id === this.budgetItemId);
      const incomePlan = this.data.period.incomes.find((i) => i.id === this.incomeSourceId);

      const input: TransactionInput = {
        type: this.type,
        date: this.dateValue.getTime(),
        amount: Number(this.amount),
        description: this.description.trim() || this.defaultDescription(),
        walletId: this.walletId,
        walletName: wallet?.name ?? 'Dompet',
      };

      if (this.type === 'expense' && budgetOpt) {
        input.budgetItemId = budgetOpt.id;
        input.budgetItemName = budgetOpt.name;
        input.budgetCategory = budgetOpt.category;
      }

      if (this.type === 'income') {
        if (this.incomeSourceId === 'custom') {
          const savedSource = await this.budgetService.ensureIncomeSourceForDate(
            this.dateValue.getTime(),
            this.customIncomeName
          );
          input.incomeSourceId = savedSource.id;
          input.incomeSourceName = savedSource.name;
          input.isSalaryIncome = savedSource.isMandatorySalary;
        } else if (incomePlan) {
          input.incomeSourceId = incomePlan.id;
          input.incomeSourceName = incomePlan.name;
          input.isSalaryIncome = incomePlan.isMandatorySalary;
        }
      }

      if (this.type === 'transfer' && toWallet) {
        input.toWalletId = toWallet.id;
        input.toWalletName = toWallet.name;
        const savOpt = this.savingsOptions.find((s) => s.id === this.transferBudgetItemId);
        if (savOpt) {
          input.budgetItemId = savOpt.id;
          input.budgetItemName = savOpt.name;
          input.budgetCategory = savOpt.category;
        }
      }

      if (this.isEdit && this.data.transaction) {
        await this.txService.updateTransaction(this.data.transaction, input);
        this.toast.success('Transaksi berhasil diperbarui');
      } else {
        await this.txService.createTransaction(input);
        this.toast.success('Transaksi berhasil disimpan');
      }
      this.dialogRef.close(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan transaksi';
      this.toast.error(msg);
    } finally {
      this.saving.set(false);
    }
  }

  private defaultDescription(): string {
    switch (this.type) {
      case 'income':
        return this.incomeSourceId === 'custom'
          ? this.customIncomeName.trim()
          : this.data.period.incomes.find((i) => i.id === this.incomeSourceId)?.name ?? 'Pemasukan';
      case 'transfer': {
        const fromName = this.data.wallets.find((w) => w.id === this.walletId)?.name ?? 'Dompet';
        const toName = this.data.wallets.find((w) => w.id === this.toWalletId)?.name ?? 'Dompet';
        const savOpt = this.savingsOptions.find((s) => s.id === this.transferBudgetItemId);
        return savOpt ? `${savOpt.name} (${fromName} → ${toName})` : `Transfer ${fromName} → ${toName}`;
      }
      case 'adjustment':
        return 'Penyesuaian saldo';
      default:
        return this.budgetOptions.find((b) => b.id === this.budgetItemId)?.name ?? 'Pengeluaran';
    }
  }
}
