import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ChartConfiguration } from 'chart.js';
import { Transaction } from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import { InvestmentService } from '../../core/services/investment.service';
import { TransactionService } from '../../core/services/transaction.service';
import { WalletService } from '../../core/services/wallet.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { getMonthName } from '../../core/utils/budget-calculator';
import { TransactionModalService } from '../../shared/services/transaction-modal.service';

@Component({
  selector: 'app-dashboard',
  standalone: false,
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent {
  readonly ws = inject(WorkspaceService);
  readonly budget = inject(BudgetService);
  readonly walletService = inject(WalletService);
  readonly invService = inject(InvestmentService);
  readonly txService = inject(TransactionService);
  private readonly txModal = inject(TransactionModalService);
  private readonly router = inject(Router);

  readonly heroMode = signal<'cashflow' | 'wallets' | 'plan'>('cashflow');

  readonly monthLabel = computed(
    () => `${getMonthName(this.budget.selectedMonth())} ${this.budget.selectedYear()}`
  );

  readonly monthUpper = computed(() =>
    getMonthName(this.budget.selectedMonth()).toUpperCase()
  );

  readonly realizedIncome = computed(() =>
    this.txService
      .monthlyTransactions()
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0)
  );

  readonly incomeTxCount = computed(
    () => this.txService.monthlyTransactions().filter((t) => t.type === 'income').length
  );

  readonly salaryRecorded = computed(() =>
    this.txService.monthlyTransactions().some((t) => t.type === 'income' && t.isSalaryIncome)
  );

  readonly pendingPlannedIncomes = computed(() => {
    if (!this.budget.periodExistsInDb()) return [];
    const txs = this.txService.monthlyTransactions().filter((t) => t.type === 'income');
    const planned = this.budget.activeBudgetOrTemplate().incomes ?? [];

    return planned
      .filter((inc) => (Number(inc.plannedAmount) || 0) > 0)
      .map((inc) => {
        const received = txs
          .filter(
            (t) =>
              t.incomeSourceId === inc.id ||
              (inc.isMandatorySalary && Boolean(t.isSalaryIncome)) ||
              (t.incomeSourceName ?? '').trim().toLowerCase() === inc.name.trim().toLowerCase()
          )
          .reduce((sum, t) => sum + t.amount, 0);
        const remaining = (Number(inc.plannedAmount) || 0) - received;
        return { ...inc, received, remaining };
      })
      .filter((inc) => inc.remaining > 0);
  });

  readonly realizedExpense = computed(() =>
    this.txService
      .monthlyTransactions()
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0)
  );

  readonly netCashFlow = computed(() => this.realizedIncome() - this.realizedExpense());

  readonly heroPrimaryValue = computed(() => {
    switch (this.heroMode()) {
      case 'wallets':
        return this.walletService.totalBalance();
      case 'plan':
        return this.budget.summary().totalPlannedIncome;
      default:
        return this.netCashFlow();
    }
  });

  readonly heroCaption = computed(() => {
    const range = this.budget.selectedCycleInfo().rangeLabel;
    switch (this.heroMode()) {
      case 'wallets':
        return `TOTAL SALDO DOMPET · ${this.walletService.activeWallets().length} AKUN`;
      case 'plan':
        return `RENCANA · ${this.monthUpper()} (${range})`;
      default:
        return `NET CASH FLOW · ${this.monthUpper()} (${range})`;
    }
  });

  readonly recentTransactions = computed(() =>
    this.txService.monthlyTransactions().slice(0, 5)
  );

  readonly sparklineData = computed<ChartConfiguration['data']>(() => {
    const txs = [...this.txService.monthlyTransactions()].sort((a, b) => a.date - b.date);
    const dayMap = new Map<string, { label: string; value: number }>();
    let running = 0;

    if (txs.length === 0) {
      return {
        labels: ['1', '7', '14', '21', '28'],
        datasets: [
          {
            data: [0, 0, 0, 0, 0],
            borderColor: '#e0a12c',
            backgroundColor: 'rgba(224, 161, 44, 0.18)',
            fill: true,
            tension: 0.35,
            pointRadius: 0,
            borderWidth: 2.5,
          },
        ],
      };
    }

    for (const t of txs) {
      const dt = new Date(t.date);
      const key = `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`;
      const label = `${dt.getDate()} ${getMonthName(dt.getMonth() + 1).slice(0, 3)}`;
      const delta = t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0;
      running += delta;
      dayMap.set(key, { label, value: running });
    }

    const entries = Array.from(dayMap.values());
    return {
      labels: entries.map((e) => e.label),
      datasets: [
        {
          data: entries.map((e) => e.value),
          borderColor: '#d99b26',
          backgroundColor: 'rgba(224, 161, 44, 0.2)',
          fill: true,
          tension: 0.35,
          pointRadius: 3,
          pointBackgroundColor: '#d99b26',
          borderWidth: 2.5,
        },
      ],
    };
  });

  readonly sparklineOptions: ChartConfiguration['options'] = {
    plugins: { legend: { display: false } },
    scales: {
      x: { display: false },
      y: { display: false },
    },
  };

  readonly donutColors = ['#e0533c', '#e0a12c', '#2f9e8f', '#4e67eb'];

  readonly donutChartData = computed<ChartConfiguration['data']>(() => {
    const groups = this.budget.summary().groupSummaries;
    return {
      labels: groups.map((g) => g.label),
      datasets: [
        {
          data: groups.map((g) => g.amount),
          backgroundColor: this.donutColors,
          borderWidth: 2,
          borderColor: '#ffffff',
        },
      ],
    };
  });

  readonly donutOptions: ChartConfiguration['options'] = {
    plugins: { legend: { display: false } },
    ...({ cutout: '70%' } as Record<string, unknown>),
  };

  readonly healthScore = computed(() => {
    const summary = this.budget.summary();
    let score = 100;
    if (!summary.isBalanced) score -= 18;
    const planned = summary.totalPlannedIncome;
    if (planned > 0 && this.realizedExpense() > planned) {
      score -= 30;
    } else if (planned > 0) {
      const usageRatio = this.realizedExpense() / planned;
      if (usageRatio > 0.9) score -= 10;
    }
    const savingsGroup = summary.groupSummaries.find((g) => g.key === 'savings_investment');
    if (savingsGroup && savingsGroup.status === 'warning') score -= 6;
    if (savingsGroup && savingsGroup.status === 'danger') score -= 14;
    return Math.max(10, Math.min(100, Math.round(score)));
  });

  readonly healthLabel = computed(() => {
    const s = this.healthScore();
    if (s >= 80) return 'Kuat';
    if (s >= 60) return 'Cukup Baik';
    return 'Perlu Perhatian';
  });

  async recordPlannedIncome(incomeId: string, remainingAmount: number): Promise<void> {
    if (!this.ws.canEdit()) return;
    await this.txModal.openNew('income', {
      incomeSourceId: incomeId,
      amount: remainingAmount > 0 ? remainingAmount : undefined,
    });
  }

  openWalletTransactions(walletId: string): void {
    void this.router.navigate(['/transactions'], { queryParams: { wallet: walletId } });
  }

  openRecentTransaction(tx: Transaction): void {
    if (!this.ws.canEdit()) return;
    this.txModal.openEdit(tx);
  }
}
