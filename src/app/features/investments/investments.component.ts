import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ChartConfiguration } from 'chart.js';
import {
  ComputedInvestmentAsset,
  InvestmentCategory,
} from '../../core/models/moma.models';
import { InvestmentService } from '../../core/services/investment.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import {
  INVESTMENT_CATEGORY_META,
  buildProfitLossTrendPoints,
} from '../../core/utils/budget-calculator';
import {
  InvestmentDialogComponent,
  InvestmentDialogMode,
} from '../../shared/components/investment-dialog.component';
import { ConfirmService } from '../../shared/services/confirm.service';
import { ToastService } from '../../shared/services/toast.service';

@Component({
  selector: 'app-investments',
  standalone: false,
  templateUrl: './investments.component.html',
  styleUrls: ['./investments.component.scss'],
})
export class InvestmentsComponent {
  readonly ws = inject(WorkspaceService);
  readonly invService = inject(InvestmentService);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  readonly filterCategory = signal<'all' | InvestmentCategory>('all');
  readonly activeTab = signal<'list' | 'allocation'>('list');
  readonly trendExpanded = signal<boolean>(true);
  readonly allocationExpanded = signal<boolean>(true);

  readonly categoryFilters: Array<{ key: 'all' | InvestmentCategory; label: string }> = [
    { key: 'all', label: 'Semua' },
    { key: 'stock', label: 'Saham' },
    { key: 'gold', label: 'Emas' },
    { key: 'property', label: 'Tanah/Properti' },
    { key: 'mutual_fund', label: 'Reksadana' },
    { key: 'deposit', label: 'Deposito/SBN' },
    { key: 'crypto', label: 'Kripto' },
    { key: 'other', label: 'Lainnya' },
  ];

  readonly summary = this.invService.summary;

  readonly filteredAssets = computed(() => {
    const cat = this.filterCategory();
    const list = this.summary().assets;
    return cat === 'all' ? list : list.filter((a) => a.category === cat);
  });

  readonly hasSyncedFeed = computed(() => Boolean(this.invService.marketPrices()?.updatedAt));

  readonly syncStatusLabel = computed(() => {
    const feed = this.invService.marketPrices();
    if (!feed?.updatedAt) {
      return 'Harga pasar belum diperbarui (menggunakan nilai manual)';
    }
    const dt = new Date(feed.updatedAt);
    const datePart = dt.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const timePart = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    return `Pembaruan harga pasar: ${datePart}, ${timePart}`;
  });

  readonly trendPoints = computed(() =>
    buildProfitLossTrendPoints(
      this.invService.snapshots(),
      this.summary(),
      this.filterCategory()
    )
  );

  readonly hasMultiDayHistory = computed(() => this.invService.snapshots().length >= 2);

  readonly latestTrendPoint = computed(() => {
    const pts = this.trendPoints();
    return pts.length > 0 ? pts[pts.length - 1] : null;
  });

  readonly activeCategoryLabel = computed(() => {
    const cat = this.filterCategory();
    return cat === 'all' ? 'Semua Aset' : this.categoryLabel(cat);
  });

  readonly profitLossTrendData = computed<ChartConfiguration['data']>(() => {
    const pts = this.trendPoints();
    const latest = pts[pts.length - 1];
    const isPositive = (latest?.profitLoss ?? 0) >= 0;
    const lineColor = isPositive ? '#16a34a' : '#dc2626';
    const fillColor = isPositive ? 'rgba(22, 163, 74, 0.14)' : 'rgba(220, 38, 38, 0.14)';

    return {
      labels: pts.map((p) => p.label),
      datasets: [
        {
          data: pts.map((p) => p.profitLoss),
          borderColor: lineColor,
          backgroundColor: fillColor,
          fill: true,
          tension: 0.32,
          borderWidth: 2.5,
          pointRadius: pts.map((_, idx) => (idx === pts.length - 1 ? 5 : 3.5)),
          pointHoverRadius: 6,
          pointBackgroundColor: pts.map((p) => (p.profitLoss >= 0 ? '#16a34a' : '#dc2626')),
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
        },
      ],
    };
  });

  readonly profitLossTrendOptions: ChartConfiguration['options'] = {
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => {
            const val = Number(ctx.parsed.y ?? 0);
            const pt = this.trendPoints()[ctx.dataIndex];
            const abs = Math.abs(Math.round(val)).toLocaleString('id-ID');
            const prefix = val >= 0 ? '+Rp ' : '-Rp ';
            const pctStr = pt ? ` (${pt.pct >= 0 ? '+' : ''}${pt.pct.toFixed(1)}%)` : '';
            return ` ${prefix}${abs}${pctStr}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#78716c', font: { size: 10, weight: 600 }, maxRotation: 0 },
      },
      y: {
        grid: {
          color: (ctx) =>
            ctx.tick?.value === 0 ? 'rgba(20, 20, 19, 0.28)' : 'rgba(20, 20, 19, 0.06)',
        },
        ticks: {
          color: '#78716c',
          font: { size: 10 },
          callback: (value) => {
            const num = Number(value) || 0;
            const sign = num > 0 ? '+' : num < 0 ? '-' : '';
            const abs = Math.abs(num);
            if (abs >= 1_000_000) {
              return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.0', '')} jt`;
            }
            if (abs >= 1_000) {
              return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
            }
            return `${sign}Rp ${abs}`;
          },
        },
      },
    },
  };

  readonly allocationChartData = computed<ChartConfiguration['data']>(() => {
    const cats = this.summary().byCategory;
    return {
      labels: cats.map((c) => c.label),
      datasets: [
        {
          data: cats.map((c) => c.currentValue),
          backgroundColor: cats.map((c) => c.color),
          borderColor: '#ffffff',
          borderWidth: 2,
        },
      ],
    };
  });

  categoryLabel(cat: InvestmentCategory): string {
    return INVESTMENT_CATEGORY_META[cat]?.label ?? 'Lainnya';
  }

  openDialog(mode: InvestmentDialogMode, asset?: ComputedInvestmentAsset): void {
    this.dialog.open(InvestmentDialogComponent, {
      width: '440px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
      data: { mode, asset },
    });
  }

  async deleteAsset(asset: ComputedInvestmentAsset): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Hapus Aset Investasi?',
      message: `Aset "${asset.name}" akan dihapus dari portofolio. Saldo dompet tidak berubah.`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      warn: true,
    });
    if (!ok) return;

    try {
      await this.invService.deleteAsset(asset.id);
      this.toast.success(`Aset "${asset.name}" dihapus`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal menghapus aset');
    }
  }
}
