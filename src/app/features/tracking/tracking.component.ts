import { Component, computed, effect, inject, signal } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { TrackingStatus } from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { TransactionService } from '../../core/services/transaction.service';
import {
  INDONESIAN_MONTHS,
  calculateAnnualRecap,
  calculateMonthlyTracking,
  getMonthName,
} from '../../core/utils/budget-calculator';

@Component({
  selector: 'app-tracking',
  standalone: false,
  templateUrl: './tracking.component.html',
  styleUrls: ['./tracking.component.scss'],
})
export class TrackingComponent {
  readonly budget = inject(BudgetService);
  readonly txService = inject(TransactionService);

  readonly statusFilter = signal<'all' | TrackingStatus>('all');
  readonly chartExpanded = signal<boolean>(false);

  readonly monthLabel = computed(
    () => `${getMonthName(this.budget.selectedMonth())} ${this.budget.selectedYear()}`
  );

  readonly monthUpper = computed(() =>
    getMonthName(this.budget.selectedMonth()).toUpperCase()
  );

  readonly rows = computed(() =>
    calculateMonthlyTracking(
      this.budget.activeBudgetOrTemplate(),
      this.txService.monthlyTransactions()
    )
  );

  readonly filteredRows = computed(() => {
    const filter = this.statusFilter();
    const list = this.rows();
    if (filter === 'all') return list;
    return list.filter((r) => r.status === filter);
  });

  readonly overbudgetCount = computed(
    () => this.rows().filter((r) => r.status === 'Overbudget').length
  );
  readonly amanCount = computed(
    () => this.rows().filter((r) => r.status === 'Aman').length
  );
  readonly belumCount = computed(
    () => this.rows().filter((r) => r.status === 'Belum Terpakai').length
  );

  readonly totalBudget = computed(() =>
    this.rows().reduce((sum, r) => sum + r.budgetAmount, 0)
  );

  readonly totalRealized = computed(() =>
    this.rows().reduce((sum, r) => sum + r.realizedAmount, 0)
  );

  readonly totalRemaining = computed(() => this.totalBudget() - this.totalRealized());

  readonly totalPercentUsed = computed(() =>
    this.totalBudget() > 0 ? (this.totalRealized() / this.totalBudget()) * 100 : 0
  );

  readonly overallStatus = computed(() =>
    this.totalRealized() <= this.totalBudget() ? 'SESUAI BUDGET' : 'OVERBUDGET'
  );

  // 12-Month Trend Bar Chart with Active Month highlighted in Amber Gold (Sikka Insights style)
  readonly trend12MonthsData = computed<ChartConfiguration['data']>(() => {
    const recap = calculateAnnualRecap(
      this.budget.activeBudgetOrTemplate(),
      this.txService.annualTransactions()
    );
    const activeIdx = this.budget.selectedMonth() - 1;
    const labels = INDONESIAN_MONTHS.map((m) => m.slice(0, 1));
    const colors = recap.monthlyTotals.map((_, idx) =>
      idx === activeIdx ? '#e0a12c' : '#d6d1c7'
    );
    return {
      labels,
      datasets: [
        {
          label: 'Pengeluaran Bulanan (Rp)',
          data: recap.monthlyTotals,
          backgroundColor: colors,
          borderRadius: 8,
          borderSkipped: false,
        },
      ],
    };
  });

  readonly trend12Options: ChartConfiguration['options'] = {
    plugins: { legend: { display: false } },
    scales: {
      x: { grid: { display: false }, border: { display: false } },
      y: { grid: { color: 'rgba(20,20,19,0.06)' }, border: { display: false } },
    },
  };

  readonly chartData = computed<ChartConfiguration['data']>(() => {
    const list = this.rows().filter((r) => r.budgetAmount > 0 || r.realizedAmount > 0);
    return {
      labels: list.map((r) => r.name),
      datasets: [
        {
          label: 'Budget Bulanan (Rp)',
          data: list.map((r) => r.budgetAmount),
          backgroundColor: '#d6d1c7',
          borderRadius: 6,
        },
        {
          label: 'Realisasi (Rp)',
          data: list.map((r) => r.realizedAmount),
          backgroundColor: '#e0a12c',
          borderRadius: 6,
        },
      ],
    };
  });

  readonly chartOptions: ChartConfiguration['options'] = {
    indexAxis: 'y',
    plugins: { legend: { position: 'top' } },
  };

  constructor() {
    effect(() => {
      this.txService.annualYear.set(this.budget.selectedYear());
    });
  }
}
