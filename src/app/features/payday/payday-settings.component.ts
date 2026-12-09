import { Component, computed, effect, inject, signal } from '@angular/core';
import { BudgetService } from '../../core/services/budget.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import {
  DEFAULT_PAYDAY_TARGET_DAY,
  getMonthName,
  startOfDayEpoch,
} from '../../core/utils/budget-calculator';
import { ToastService } from '../../shared/services/toast.service';
import { TransactionModalService } from '../../shared/services/transaction-modal.service';

@Component({
  selector: 'app-payday-settings',
  standalone: false,
  templateUrl: './payday-settings.component.html',
  styleUrls: ['./payday-settings.component.scss'],
})
export class PaydaySettingsComponent {
  readonly ws = inject(WorkspaceService);
  readonly budget = inject(BudgetService);
  private readonly toast = inject(ToastService);
  private readonly txModal = inject(TransactionModalService);

  readonly paydayTargetDay = signal<number>(DEFAULT_PAYDAY_TARGET_DAY);
  readonly savingPayday = signal<boolean>(false);

  readonly activeCycleTitle = computed(() => {
    const c = this.budget.currentActiveCycle();
    return `${getMonthName(c.month)} ${c.year} (${c.rangeLabel})`;
  });

  readonly nextCycleTitle = computed(() => {
    const c = this.budget.nextCycleInfo();
    return `${getMonthName(c.month)} ${c.year} (${c.rangeLabel})`;
  });

  readonly nextCycleConfigured = computed(() =>
    this.budget.periodsById().has(this.budget.nextCycleInfo().id)
  );

  readonly nextPaydayCountdown = computed(() => {
    const nextStart = startOfDayEpoch(this.budget.nextCycleInfo().start);
    const today = startOfDayEpoch(new Date());
    const diffDays = Math.round((nextStart - today) / (1000 * 60 * 60 * 24));
    const dateText = new Date(nextStart).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    if (diffDays <= 0) return `Gajian hari ini · ${dateText}`;
    if (diffDays === 1) return `Besok gajian · ${dateText}`;
    return `Gajian berikutnya dalam ${diffDays} hari · ${dateText}`;
  });

  constructor() {
    effect(() => {
      this.paydayTargetDay.set(this.ws.paydayTargetDay());
    });
  }

  async savePaydaySettings(): Promise<void> {
    this.savingPayday.set(true);
    try {
      await this.ws.updatePaydaySettings(this.paydayTargetDay());
      this.budget.goToCurrentCycle();
      this.toast.success('Pengaturan tanggal gajian berhasil disimpan!');
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan gajian');
    } finally {
      this.savingPayday.set(false);
    }
  }

  async openNextCycleSetup(): Promise<void> {
    const next = this.budget.nextCycleInfo();
    await this.txModal.openPaydaySetup({
      year: next.year,
      month: next.month,
      isEarlyPayday: this.budget.isInEarlyPaydayWindow(),
    });
  }
}
