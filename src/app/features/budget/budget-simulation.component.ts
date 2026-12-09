import { Component, computed, effect, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ChartConfiguration } from 'chart.js';
import { firstValueFrom } from 'rxjs';
import {
  BudgetPeriod,
  FixedBudgetItem,
  IdealTargets,
  IncomeSourcePlan,
  VariableBudgetItem,
} from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import {
  calculateBudgetSummary,
  ensureMandatorySalary,
  getMonthName,
} from '../../core/utils/budget-calculator';
import {
  BudgetDialogData,
  BudgetItemDialogComponent,
} from '../../shared/components/budget-item-dialog.component';
import { ConfirmService } from '../../shared/services/confirm.service';
import { ToastService } from '../../shared/services/toast.service';

export type BudgetSectionKey =
  | 'incomes'
  | 'fixed'
  | 'variable'
  | 'savings';

export type BudgetViewTab = 'items' | 'analysis';

@Component({
  selector: 'app-budget-simulation',
  standalone: false,
  templateUrl: './budget-simulation.component.html',
  styleUrls: ['./budget-simulation.component.scss'],
})
export class BudgetSimulationComponent {
  readonly budgetService = inject(BudgetService);
  readonly ws = inject(WorkspaceService);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  readonly draft = signal<BudgetPeriod>(
    structuredClone(this.budgetService.activeBudgetOrTemplate())
  );
  readonly saving = signal(false);
  readonly activeTab = signal<BudgetViewTab>('items');

  readonly sectionOpen = signal<Record<BudgetSectionKey, boolean>>({
    incomes: false,
    fixed: false,
    variable: false,
    savings: false,
  });

  readonly monthLabel = computed(
    () => `${getMonthName(this.budgetService.selectedMonth())} ${this.budgetService.selectedYear()}`
  );

  readonly liveSummary = computed(() => calculateBudgetSummary(this.draft()));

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

  readonly pieChartData = computed<ChartConfiguration['data']>(() => {
    const groups = this.liveSummary().groupSummaries;
    return {
      labels: groups.map((g) => g.label),
      datasets: [
        {
          data: groups.map((g) => g.amount),
          backgroundColor: ['#e0533c', '#e0a12c', '#2f9e8f', '#4e67eb'],
          borderColor: '#ffffff',
          borderWidth: 2,
        },
      ],
    };
  });

  readonly barChartData = computed<ChartConfiguration['data']>(() => {
    const vars = this.liveSummary().computedVariables;
    return {
      labels: vars.map((v) => v.name),
      datasets: [
        {
          label: 'Budget Otomatis (Rp)',
          data: vars.map((v) => v.allocatedAmount),
          backgroundColor: '#e0a12c',
          borderRadius: 6,
        },
      ],
    };
  });

  readonly barOptions: ChartConfiguration['options'] = {
    indexAxis: 'y',
    plugins: { legend: { display: false } },
  };

  constructor() {
    effect(() => {
      const source = this.budgetService.activeBudgetOrTemplate();
      this.draft.set(structuredClone(source));
    });
  }

  toggleSection(key: BudgetSectionKey): void {
    this.sectionOpen.update((state) => ({ ...state, [key]: !state[key] }));
  }

  private openSection(key: BudgetSectionKey): void {
    this.sectionOpen.update((state) => ({ ...state, [key]: true }));
  }

  getIncomeSharePercent(inc: IncomeSourcePlan): number {
    const total = this.liveSummary().totalPlannedIncome;
    if (total <= 0) return 0;
    return Math.min(100, Math.max(0, (inc.plannedAmount / total) * 100));
  }

  getFixedSharePercent(item: FixedBudgetItem): number {
    const total = this.liveSummary().totalPlannedIncome;
    if (total <= 0) return 0;
    return Math.min(100, Math.max(0, (item.fixedAmount / total) * 100));
  }

  getAllocatedAmount(itemId: string): number {
    return (
      this.liveSummary().computedVariables.find((v) => v.id === itemId)?.allocatedAmount ?? 0
    );
  }

  private async openBudgetDialog<T>(data: BudgetDialogData): Promise<T | undefined> {
    return firstValueFrom(
      this.dialog
        .open(BudgetItemDialogComponent, {
          width: '420px',
          maxWidth: '95vw',
          panelClass: 'moma-rounded-dialog',
          data,
        })
        .afterClosed()
    );
  }

  private async persistDraft(next: BudgetPeriod, successMsg: string): Promise<void> {
    const prev = this.draft();
    const normalized = ensureMandatorySalary(next);
    this.draft.set(normalized);
    this.saving.set(true);
    try {
      await this.budgetService.savePeriod(normalized);
      this.toast.success(successMsg);
    } catch (err: unknown) {
      this.draft.set(prev);
      this.toast.error(err instanceof Error ? err.message : 'Gagal menyimpan perubahan');
    } finally {
      this.saving.set(false);
    }
  }

  async openIncomeDialog(event: Event | null, item?: IncomeSourcePlan): Promise<void> {
    event?.stopPropagation();
    const res = await this.openBudgetDialog<IncomeSourcePlan>({
      kind: 'income',
      mode: item ? 'edit' : 'add',
      item,
    });
    if (!res) return;

    this.openSection('incomes');
    const current = this.draft();
    const nextIncomes = item
      ? current.incomes.map((inc) => (inc.id === item.id ? res : inc))
      : [...current.incomes, res];

    await this.persistDraft(
      { ...current, incomes: nextIncomes },
      item ? `"${res.name}" diperbarui` : `"${res.name}" ditambahkan`
    );
  }

  async removeIncome(inc: IncomeSourcePlan): Promise<void> {
    if (inc.isMandatorySalary) return;
    const confirmed = await this.confirm.ask({
      title: 'Hapus Sumber Penghasilan?',
      message: `Sumber "${inc.name}" akan dihapus dari budget ${this.monthLabel()}.`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      warn: true,
    });
    if (!confirmed) return;

    const current = this.draft();
    await this.persistDraft(
      { ...current, incomes: current.incomes.filter((i) => i.id !== inc.id) },
      `"${inc.name}" dihapus`
    );
  }

  async openFixedDialog(event: Event | null, item?: FixedBudgetItem): Promise<void> {
    event?.stopPropagation();
    const current = this.draft();
    const res = await this.openBudgetDialog<FixedBudgetItem>({
      kind: 'fixed',
      mode: item ? 'edit' : 'add',
      item,
      nextSortOrder: current.fixedItems.length + 1,
    });
    if (!res) return;

    this.openSection('fixed');
    const nextFixed = item
      ? current.fixedItems.map((f) => (f.id === item.id ? res : f))
      : [...current.fixedItems, res];

    await this.persistDraft(
      { ...current, fixedItems: nextFixed },
      item ? `"${res.name}" diperbarui` : `"${res.name}" ditambahkan`
    );
  }

  async removeFixedItem(item: FixedBudgetItem): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Hapus Pos Wajib?',
      message: `Pos "${item.name}" akan dihapus dari budget ${this.monthLabel()}.`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      warn: true,
    });
    if (!confirmed) return;

    const current = this.draft();
    await this.persistDraft(
      { ...current, fixedItems: current.fixedItems.filter((f) => f.id !== item.id) },
      `"${item.name}" dihapus`
    );
  }

  async openVariableDialog(
    event: Event | null,
    kind: 'variable' | 'savings',
    item?: VariableBudgetItem
  ): Promise<void> {
    event?.stopPropagation();
    const current = this.draft();
    const res = await this.openBudgetDialog<VariableBudgetItem>({
      kind,
      mode: item ? 'edit' : 'add',
      item,
      nextSortOrder: current.variableItems.length + 1,
    });
    if (!res) return;

    this.openSection(kind === 'savings' ? 'savings' : 'variable');
    const nextVars = item
      ? current.variableItems.map((v) => (v.id === item.id ? res : v))
      : [...current.variableItems, res];

    await this.persistDraft(
      { ...current, variableItems: nextVars },
      item ? `"${res.name}" diperbarui` : `"${res.name}" ditambahkan`
    );
  }

  async removeVariableItem(item: VariableBudgetItem): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Hapus Pos Anggaran?',
      message: `Pos "${item.name}" akan dihapus dari budget ${this.monthLabel()}.`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      warn: true,
    });
    if (!confirmed) return;

    const current = this.draft();
    await this.persistDraft(
      { ...current, variableItems: current.variableItems.filter((v) => v.id !== item.id) },
      `"${item.name}" dihapus`
    );
  }

  async openTargetsDialog(): Promise<void> {
    const current = this.draft();
    const res = await this.openBudgetDialog<IdealTargets>({
      kind: 'targets',
      targets: current.idealTargets,
    });
    if (!res) return;

    await this.persistDraft(
      { ...current, idealTargets: res },
      'Batas target ideal diperbarui'
    );
  }
}
