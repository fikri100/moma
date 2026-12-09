import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { BudgetPeriod } from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import {
  addMonthsToPeriod,
  calculateBudgetSummary,
  formatCycleRangeLabel,
  formatThousandsId,
  formatYearMonth,
  getEffectivePaydayDate,
  getMonthName,
  parseThousandsId,
  startOfDayEpoch,
} from '../../core/utils/budget-calculator';
import { ToastService } from '../services/toast.service';

export interface PaydaySetupDialogData {
  year: number;
  month: number;
  isEarlyPayday?: boolean;
}

@Component({
  selector: 'app-payday-setup-dialog',
  standalone: false,
  templateUrl: './payday-setup-dialog.component.html',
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
      .setup-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: 100%;
        padding-top: 2px;
      }
      .cycle-pill {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 12px;
        border-radius: 14px;
        background: #f8f6f2;
        border: 1px solid rgba(20, 20, 19, 0.08);
        color: #141413;
        font-size: 0.78rem;
        font-weight: 600;
      }
      .cycle-pill.early {
        background: rgba(224, 161, 44, 0.14);
        border-color: rgba(224, 161, 44, 0.42);
      }
      .cycle-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #e0a12c;
        flex-shrink: 0;
      }
      .cycle-pill-text {
        min-width: 0;
        flex: 1;
        line-height: 1.35;
      }
      .compact-field {
        width: 100%;
        min-width: 0;
      }
      .salary-box {
        background: #f8f6f2;
        border: 1px solid rgba(20, 20, 19, 0.08);
        border-radius: 16px;
        padding: 12px;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .box-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 6px;
      }
      .field-label {
        font-size: 0.72rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #78716c;
      }
      .total-pill {
        font-size: 0.76rem;
        font-weight: 700;
        color: #141413;
      }
      .salary-field {
        width: 100%;
      }
      .text-right {
        text-align: right;
      }
      .field-err {
        color: #dc2626;
        font-size: 0.72rem;
        font-weight: 600;
      }
      .acc-stack {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .sub-acc {
        border: 1px solid rgba(20, 20, 19, 0.08);
        border-radius: 14px;
        overflow: hidden;
        background: #f8f6f2;
      }
      .sub-acc-head {
        width: 100%;
        border: none;
        background: transparent;
        padding: 11px 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        text-align: left;
        font: inherit;
        font-size: 0.82rem;
        font-weight: 700;
        color: #141413;
        cursor: pointer;
      }
      .sub-acc-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
      }
      .acc-accent {
        width: 4px;
        height: 16px;
        border-radius: 999px;
        flex-shrink: 0;
        &.fixed {
          background: #e0533c;
        }
        &.variable {
          background: #4e67eb;
        }
        &.savings {
          background: #2f9e8f;
        }
      }
      .sub-acc-right {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 0.78rem;
        color: #141413;
        flex-shrink: 0;

        mat-icon {
          font-size: 20px;
          width: 20px;
          height: 20px;
          color: #78716c;
        }
      }
      .sub-acc-body {
        padding: 8px 12px 10px;
        border-top: 1px solid rgba(20, 20, 19, 0.06);
        background: #ffffff;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .mini-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-width: 0;
      }
      .item-stack {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .item-rp-hint {
        font-size: 0.72rem;
        color: #78716c;
        padding-left: 2px;
      }
      .mini-name {
        font-size: 0.82rem;
        color: #141413;
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .inline-text {
        flex: 1;
        min-width: 0;
        border: 1px solid rgba(20, 20, 19, 0.14);
        border-radius: 12px;
        padding: 8px 10px;
        font: inherit;
        font-size: 0.8rem;
        background: #ffffff;
        &:focus {
          outline: none;
          border-color: #141413;
        }
      }
      .inline-text.invalid-input {
        border-color: #dc2626;
        background: #fef2f2;
      }
      .inline-num {
        width: 104px;
        flex-shrink: 0;
        border: 1px solid rgba(20, 20, 19, 0.14);
        border-radius: 12px;
        padding: 8px 10px;
        font: inherit;
        font-size: 0.8rem;
        font-weight: 700;
        text-align: right;
        background: #ffffff;
        font-variant-numeric: tabular-nums;
        &:focus {
          outline: none;
          border-color: #141413;
        }
      }
      .pct-input-wrap {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 0.78rem;
        font-weight: 700;
        flex-shrink: 0;
      }
      .pct-num {
        width: 60px;
      }
      .warn-hint {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.78rem;
        font-weight: 600;
        color: #b45309;
        background: rgba(245, 158, 11, 0.12);
        padding: 9px 12px;
        border-radius: 12px;
        mat-icon {
          font-size: 18px;
          width: 18px;
          height: 18px;
          flex-shrink: 0;
        }
      }
      .dialog-actions-row {
        display: grid !important;
        grid-template-columns: auto 1fr;
        gap: 8px;
        padding: 8px 18px 18px !important;
        margin: 0 !important;
      }
      .edit-full-btn {
        height: 44px !important;
        border-radius: 999px !important;
        padding: 0 16px !important;
        font-weight: 700 !important;
      }
      .primary-setup-btn {
        height: 44px !important;
        border-radius: 999px !important;
        font-weight: 700 !important;
      }
    `,
  ],
})
export class PaydaySetupDialogComponent {
  readonly data = inject<PaydaySetupDialogData>(MAT_DIALOG_DATA);
  private readonly budgetService = inject(BudgetService);
  private readonly ws = inject(WorkspaceService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly dialogRef = inject(MatDialogRef<PaydaySetupDialogComponent>);

  readonly saving = signal(false);
  readonly validationTried = signal(false);
  readonly showFixed = signal(false);
  readonly showVariable = signal(false);
  readonly showSavings = signal(false);
  readonly alreadyConfigured = signal(false);

  readonly cycleStartDate = signal<Date>(new Date());
  readonly draft = signal<BudgetPeriod>(
    this.budgetService.buildSetupDraft(this.data.year, this.data.month, false)
  );

  readonly cycleMonthLabel = computed(
    () => `${getMonthName(this.data.month)} ${this.data.year}`
  );

  readonly liveSummary = computed(() => calculateBudgetSummary(this.draft()));

  readonly salaryAmount = computed(
    () => this.draft().incomes.find((i) => i.isMandatorySalary)?.plannedAmount ?? 0
  );

  readonly extraIncomes = computed(() =>
    this.draft().incomes.filter((i) => !i.isMandatorySalary)
  );

  readonly expenseVariableItems = computed(() =>
    this.draft().variableItems.filter((v) => v.group !== 'savings_investment')
  );

  readonly savingsItems = computed(() =>
    this.draft().variableItems.filter((v) => v.group === 'savings_investment')
  );

  readonly expenseVariablePercent = computed(() =>
    this.expenseVariableItems().reduce((s, v) => s + (Number(v.percentOfRemaining) || 0), 0)
  );

  readonly expenseVariableAmount = computed(() =>
    this.expenseVariableItems().reduce((s, v) => s + this.getAllocatedAmount(v.id), 0)
  );

  readonly savingsPercent = computed(() =>
    this.savingsItems().reduce((s, v) => s + (Number(v.percentOfRemaining) || 0), 0)
  );

  readonly savingsAmount = computed(() =>
    this.savingsItems().reduce((s, v) => s + this.getAllocatedAmount(v.id), 0)
  );

  getAllocatedAmount(itemId: string): number {
    return (
      this.liveSummary().computedVariables.find((v) => v.id === itemId)?.allocatedAmount ?? 0
    );
  }

  readonly cycleRangePreview = computed(() => {
    const start = new Date(startOfDayEpoch(this.cycleStartDate()));
    const next = addMonthsToPeriod(this.data.year, this.data.month, 1);
    const nextPayday = getEffectivePaydayDate(
      next.year,
      next.month,
      this.ws.paydayTargetDay()
    );
    const end = new Date(nextPayday.getTime() - 1);
    return formatCycleRangeLabel(start, end);
  });

  constructor() {
    const targetId = formatYearMonth(this.data.year, this.data.month);
    const existingPeriod = this.budgetService.periodsById().get(targetId);
    this.alreadyConfigured.set(Boolean(existingPeriod));

    const initialStart = existingPeriod?.cycleStartDate
      ? new Date(existingPeriod.cycleStartDate)
      : this.data.isEarlyPayday
        ? new Date()
        : getEffectivePaydayDate(
            this.data.year,
            this.data.month,
            this.ws.paydayTargetDay()
          );
    this.cycleStartDate.set(initialStart);
    this.draft.set(
      this.budgetService.buildSetupDraft(
        this.data.year,
        this.data.month,
        false,
        initialStart.getTime(),
        true
      )
    );
  }

  formatMoney(val: number | null | undefined): string {
    return formatThousandsId(val);
  }

  onCycleStartDateChange(val: Date | null): void {
    if (!val) return;
    this.cycleStartDate.set(val);
    this.draft.update((d) => ({ ...d, cycleStartDate: startOfDayEpoch(val) }));
  }

  updateSalaryAmount(val: number | string): void {
    const num = parseThousandsId(String(val ?? '')).value ?? 0;
    this.draft.update((d) => ({
      ...d,
      incomes: d.incomes.map((inc) =>
        inc.isMandatorySalary ? { ...inc, plannedAmount: num } : inc
      ),
    }));
  }

  updateIncomeAmount(id: string, val: number | string): void {
    const num = parseThousandsId(String(val ?? '')).value ?? 0;
    this.draft.update((d) => ({
      ...d,
      incomes: d.incomes.map((inc) => (inc.id === id ? { ...inc, plannedAmount: num } : inc)),
    }));
  }

  updateFixedName(id: string, name: string): void {
    this.draft.update((d) => ({
      ...d,
      fixedItems: d.fixedItems.map((f) => (f.id === id ? { ...f, name } : f)),
    }));
  }

  updateFixedAmount(id: string, val: number | string): void {
    const num = parseThousandsId(String(val ?? '')).value ?? 0;
    this.draft.update((d) => ({
      ...d,
      fixedItems: d.fixedItems.map((f) => (f.id === id ? { ...f, fixedAmount: num } : f)),
    }));
  }

  updateVariableName(id: string, name: string): void {
    this.draft.update((d) => ({
      ...d,
      variableItems: d.variableItems.map((v) => (v.id === id ? { ...v, name } : v)),
    }));
  }

  updateVariablePercent(id: string, val: number | string): void {
    const num = Math.max(0, Number(val) || 0);
    this.draft.update((d) => ({
      ...d,
      variableItems: d.variableItems.map((v) =>
        v.id === id ? { ...v, percentOfRemaining: num } : v
      ),
    }));
  }

  async openFullBudgetEditor(): Promise<void> {
    const current = this.draft();
    this.budgetService.pendingSetupDraft.set({
      ...structuredClone(current),
      cycleStartDate: startOfDayEpoch(this.cycleStartDate()),
    });
    this.budgetService.setPeriod(this.data.year, this.data.month);
    this.dialogRef.close(false);
    await this.router.navigate(['/budget']);
  }

  async confirmSetup(): Promise<void> {
    const current = this.draft();
    const salaryPlan = current.incomes.find((i) => i.isMandatorySalary);
    const missingSalaryAmount = !salaryPlan || (Number(salaryPlan.plannedAmount) || 0) <= 0;
    const missingIncome = current.incomes.some((i) => !i.name.trim());
    const missingFixed = current.fixedItems.some((f) => !f.name.trim());
    const missingExpenseVar = current.variableItems.some(
      (v) => v.group !== 'savings_investment' && !v.name.trim()
    );
    const missingSavings = current.variableItems.some(
      (v) => v.group === 'savings_investment' && !v.name.trim()
    );

    if (missingSalaryAmount || missingIncome || missingFixed || missingExpenseVar || missingSavings) {
      this.validationTried.set(true);
      if (missingFixed) this.showFixed.set(true);
      if (missingExpenseVar) this.showVariable.set(true);
      if (missingSavings) this.showSavings.set(true);
      this.toast.error(
        missingSalaryAmount
          ? 'Nominal Gaji wajib diisi (lebih dari Rp 0).'
          : 'Semua nama sumber penghasilan dan pos anggaran wajib diisi.'
      );
      return;
    }

    this.saving.set(true);
    try {
      const startEpoch = startOfDayEpoch(this.cycleStartDate());
      const periodToSave: BudgetPeriod = {
        ...current,
        cycleStartDate: startEpoch,
      };

      await this.budgetService.savePeriod(periodToSave);
      this.budgetService.setPeriod(periodToSave.year, periodToSave.month);

      this.toast.success(
        this.alreadyConfigured()
          ? `Budget siklus ${this.cycleMonthLabel()} berhasil diperbarui!`
          : `Budget siklus ${this.cycleMonthLabel()} berhasil dimulai!`
      );

      this.dialogRef.close(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan setup budget';
      this.toast.error(msg);
    } finally {
      this.saving.set(false);
    }
  }
}
