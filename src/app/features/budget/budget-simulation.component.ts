import { Component, computed, effect, inject, signal } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import {
  BudgetPeriod,
  FixedBudgetItem,
  IncomeSourcePlan,
  VariableBudgetItem,
  VariableGroupKey,
} from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import {
  calculateBudgetSummary,
  ensureMandatorySalary,
  getMonthName,
} from '../../core/utils/budget-calculator';
import { ToastService } from '../../shared/services/toast.service';

export type BudgetSectionKey =
  | 'incomes'
  | 'fixed'
  | 'variable'
  | 'savings'
  | 'proportion'
  | 'chart';

@Component({
  selector: 'app-budget-simulation',
  standalone: false,
  templateUrl: './budget-simulation.component.html',
  styleUrls: ['./budget-simulation.component.scss'],
})
export class BudgetSimulationComponent {
  readonly budgetService = inject(BudgetService);
  readonly ws = inject(WorkspaceService);
  private readonly toast = inject(ToastService);

  readonly draft = signal<BudgetPeriod>(
    structuredClone(this.budgetService.activeBudgetOrTemplate())
  );
  readonly saving = signal(false);
  readonly dirty = signal(false);

  readonly sectionOpen = signal<Record<BudgetSectionKey, boolean>>({
    incomes: false,
    fixed: false,
    variable: false,
    savings: false,
    proportion: false,
    chart: false,
  });

  readonly expandedItemIds = signal<Set<string>>(new Set());
  readonly editingTargets = signal<boolean>(false);
  readonly validationTried = signal<boolean>(false);

  readonly monthLabel = computed(
    () => `${getMonthName(this.budgetService.selectedMonth())} ${this.budgetService.selectedYear()}`
  );

  readonly liveSummary = computed(() => calculateBudgetSummary(this.draft()));

  readonly expenseGroupOptions: Array<{ key: VariableGroupKey; label: string }> = [
    { key: 'household_transport', label: 'Rumah Tangga & Transport' },
    { key: 'lifestyle_social', label: 'Gaya Hidup & Sosial' },
  ];

  readonly allGroupOptions: Array<{ key: VariableGroupKey; label: string }> = [
    ...this.expenseGroupOptions,
    { key: 'savings_investment', label: 'Tabungan & Investasi' },
  ];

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
      this.dirty.set(false);
      this.validationTried.set(false);
    });
  }

  toggleSection(key: BudgetSectionKey): void {
    this.sectionOpen.update((state) => ({ ...state, [key]: !state[key] }));
  }

  isItemExpanded(id: string): boolean {
    return this.expandedItemIds().has(id);
  }

  toggleItem(id: string): void {
    this.expandedItemIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  private openSectionAndItem(section: BudgetSectionKey, itemId: string): void {
    this.sectionOpen.update((s) => ({ ...s, [section]: true }));
    this.expandedItemIds.update((set) => {
      const next = new Set(set);
      next.add(itemId);
      return next;
    });
  }

  markDirty(): void {
    this.draft.update((d) => ensureMandatorySalary({ ...d }));
    this.dirty.set(true);
  }

  addExtraIncome(event?: Event): void {
    event?.stopPropagation();
    const item: IncomeSourcePlan = {
      id: `inc-${Date.now()}`,
      name: '',
      isMandatorySalary: false,
      plannedAmount: 0,
    };
    this.draft.update((d) => ({ ...d, incomes: [...d.incomes, item] }));
    this.openSectionAndItem('incomes', item.id);
    this.dirty.set(true);
  }

  removeIncome(index: number): void {
    const target = this.draft().incomes[index];
    if (!target || target.isMandatorySalary) return;
    this.draft.update((d) => ({
      ...d,
      incomes: d.incomes.filter((_, i) => i !== index),
    }));
    this.dirty.set(true);
  }

  addFixedItem(event?: Event): void {
    event?.stopPropagation();
    const nextOrder = this.draft().fixedItems.length + 1;
    const item: FixedBudgetItem = {
      id: `fix-${Date.now()}`,
      category: 'Wajib Lainnya',
      name: '',
      description: '',
      fixedAmount: 0,
      sortOrder: nextOrder,
    };
    this.draft.update((d) => ({ ...d, fixedItems: [...d.fixedItems, item] }));
    this.openSectionAndItem('fixed', item.id);
    this.dirty.set(true);
  }

  removeFixedItem(index: number): void {
    this.draft.update((d) => ({
      ...d,
      fixedItems: d.fixedItems.filter((_, i) => i !== index),
    }));
    this.dirty.set(true);
  }

  getAllocatedAmount(itemId: string): number {
    return (
      this.liveSummary().computedVariables.find((v) => v.id === itemId)?.allocatedAmount ?? 0
    );
  }

  addVariableItem(event?: Event): void {
    event?.stopPropagation();
    const nextOrder = this.draft().variableItems.length + 1;
    const item: VariableBudgetItem = {
      id: `var-${Date.now()}`,
      group: 'lifestyle_social',
      categoryLabel: 'Gaya Hidup & Sosial',
      name: '',
      percentOfRemaining: 0,
      sortOrder: nextOrder,
    };
    this.draft.update((d) => ({ ...d, variableItems: [...d.variableItems, item] }));
    this.openSectionAndItem('variable', item.id);
    this.dirty.set(true);
  }

  addSavingsItem(event?: Event): void {
    event?.stopPropagation();
    const nextOrder = this.draft().variableItems.length + 1;
    const item: VariableBudgetItem = {
      id: `sav-${Date.now()}`,
      group: 'savings_investment',
      categoryLabel: 'Tabungan & Investasi',
      name: '',
      percentOfRemaining: 0,
      sortOrder: nextOrder,
    };
    this.draft.update((d) => ({ ...d, variableItems: [...d.variableItems, item] }));
    this.openSectionAndItem('savings', item.id);
    this.dirty.set(true);
  }

  onVariableGroupChangeById(itemId: string, groupKey: VariableGroupKey): void {
    const label = this.allGroupOptions.find((g) => g.key === groupKey)?.label ?? groupKey;
    this.draft.update((d) => ({
      ...d,
      variableItems: d.variableItems.map((item) =>
        item.id === itemId ? { ...item, group: groupKey, categoryLabel: label } : item
      ),
    }));
    this.dirty.set(true);
  }

  removeVariableById(itemId: string): void {
    this.draft.update((d) => ({
      ...d,
      variableItems: d.variableItems.filter((item) => item.id !== itemId),
    }));
    this.dirty.set(true);
  }

  private validateNamesBeforeSave(): boolean {
    const current = this.draft();
    const missingIncomes = current.incomes.filter((i) => !i.name.trim());
    const missingFixed = current.fixedItems.filter((f) => !f.name.trim());
    const missingVar = current.variableItems.filter((v) => !v.name.trim());

    if (missingIncomes.length === 0 && missingFixed.length === 0 && missingVar.length === 0) {
      this.validationTried.set(false);
      return true;
    }

    this.validationTried.set(true);
    for (const item of missingIncomes) this.openSectionAndItem('incomes', item.id);
    for (const item of missingFixed) this.openSectionAndItem('fixed', item.id);
    for (const item of missingVar) {
      this.openSectionAndItem(
        item.group === 'savings_investment' ? 'savings' : 'variable',
        item.id
      );
    }

    this.toast.error('Nama sumber penghasilan dan semua pos anggaran wajib diisi sebelum menyimpan.');
    return false;
  }

  async savePeriod(): Promise<void> {
    if (!this.validateNamesBeforeSave()) return;
    this.saving.set(true);
    try {
      await this.budgetService.savePeriod(this.draft());
      this.dirty.set(false);
      this.toast.success(`Budget ${this.monthLabel()} berhasil disimpan`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan budget';
      this.toast.error(msg);
    } finally {
      this.saving.set(false);
    }
  }

  async copyPrevMonth(): Promise<void> {
    const copied = await this.budgetService.copyFromPreviousMonth();
    if (copied) {
      this.toast.success('Berhasil menyalin konfigurasi budget dari bulan sebelumnya');
    } else {
      this.toast.error('Konfigurasi bulan sebelumnya belum tersedia');
    }
  }

  async saveAsDefault(): Promise<void> {
    if (!this.validateNamesBeforeSave()) return;
    await this.budgetService.saveAsDefaultTemplate(this.draft());
    this.toast.success('Disimpan sebagai template default untuk bulan-bulan berikutnya');
  }
}
