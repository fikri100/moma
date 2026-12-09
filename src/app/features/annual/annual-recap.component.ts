import { Component, computed, effect, inject, signal } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { BudgetService } from '../../core/services/budget.service';
import { TransactionService } from '../../core/services/transaction.service';
import {
  INDONESIAN_MONTHS,
  calculateAnnualRecap,
} from '../../core/utils/budget-calculator';

@Component({
  selector: 'app-annual-recap',
  standalone: false,
  templateUrl: './annual-recap.component.html',
  styleUrls: ['./annual-recap.component.scss'],
})
export class AnnualRecapComponent {
  readonly budget = inject(BudgetService);
  readonly txService = inject(TransactionService);

  readonly viewMode = signal<'summary' | 'matrix'>('summary');
  readonly selectedYear = signal<number>(this.budget.selectedYear());
  readonly monthsShort = INDONESIAN_MONTHS.map((m) => m.slice(0, 3));

  readonly recap = computed(() =>
    calculateAnnualRecap(
      this.budget.activeBudgetOrTemplate(),
      this.txService.annualTransactions()
    )
  );

  readonly chartData = computed<ChartConfiguration['data']>(() => {
    const groups = this.recap().groupRows;
    const colors = ['#e0533c', '#e0a12c', '#2f9e8f', '#4e67eb'];
    return {
      labels: this.monthsShort,
      datasets: groups.map((g, i) => ({
        label: g.label,
        data: g.monthlyAmounts,
        backgroundColor: colors[i % colors.length],
        borderRadius: 4,
      })),
    };
  });

  readonly chartOptions: ChartConfiguration['options'] = {
    scales: {
      x: { stacked: true },
      y: { stacked: true },
    },
    plugins: { legend: { position: 'top' } },
  };

  constructor() {
    effect(() => {
      this.selectedYear.set(this.budget.selectedYear());
    });
    effect(() => {
      this.txService.annualYear.set(this.selectedYear());
    });
  }

  stepYear(delta: number): void {
    this.selectedYear.update((y) => y + delta);
  }

  exportCsv(): void {
    const data = this.recap();
    const header = [
      'Kategori',
      'Pos Anggaran',
      ...INDONESIAN_MONTHS,
      'Total Setahun',
      'Rata-rata (Bln Aktif)',
    ];
    const lines = [header.join(',')];
    for (const r of data.rows) {
      lines.push(
        [
          `"${r.category}"`,
          `"${r.name}"`,
          ...r.monthlyAmounts,
          r.annualTotal,
          Math.round(r.activeMonthAverage),
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-tahunan-moma-${this.txService.annualYear()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
