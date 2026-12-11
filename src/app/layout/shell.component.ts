import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { WorkspaceInvite } from '../core/models/moma.models';
import { AuthService } from '../core/services/auth.service';
import { BudgetService } from '../core/services/budget.service';
import { WorkspaceService } from '../core/services/workspace.service';
import {
  INDONESIAN_MONTHS,
  addMonthsToPeriod,
  formatYearMonth,
  getMonthName,
} from '../core/utils/budget-calculator';
import { ToastService } from '../shared/services/toast.service';
import { TransactionModalService } from '../shared/services/transaction-modal.service';

@Component({
  selector: 'app-shell',
  standalone: false,
  templateUrl: './shell.component.html',
  styleUrls: ['./shell.component.scss'],
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly ws = inject(WorkspaceService);
  readonly budget = inject(BudgetService);
  private readonly txModal = inject(TransactionModalService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  private static readonly PROFILE_MENU_ROUTES = [
    '/wallets',
    '/investments',
    '/payday',
    '/settings',
  ];

  readonly isMobile = signal<boolean>(false);
  readonly currentUrl = signal<string>(this.router.url);
  readonly showPeriodFilter = computed(() => {
    const path = this.currentUrl().split('?')[0];
    return !ShellComponent.PROFILE_MENU_ROUTES.some((prefix) => path.startsWith(prefix));
  });

  readonly months = INDONESIAN_MONTHS;
  readonly pickerYear = signal<number>(new Date().getFullYear());

  readonly selectedPeriodShortLabel = computed(() => {
    const shortM = getMonthName(this.budget.selectedMonth()).slice(0, 3);
    return `${shortM} ${this.budget.selectedYear()}`;
  });

  readonly isViewingCurrentCycle = computed(
    () => this.budget.selectedYearMonth() === this.budget.currentActiveCycle().id
  );

  readonly leftBottomItems = [
    { path: '/dashboard', label: 'Home', icon: 'home' },
    { path: '/transactions', label: 'Transaksi', icon: 'receipt_long' },
  ];

  readonly rightBottomItems = [
    { path: '/tracking', label: 'Insight', icon: 'bar_chart' },
    { path: '/budget', label: 'Budget', icon: 'pie_chart' },
  ];

  readonly activeCycleMonthLabel = computed(() => {
    const c = this.budget.currentActiveCycle();
    return `${getMonthName(c.month)} ${c.year}`;
  });

  readonly nextCycleMonthLabel = computed(() => {
    const c = this.budget.nextCycleInfo();
    return `${getMonthName(c.month)} ${c.year}`;
  });

  private readonly promptedCycles = new Set<string>();

  constructor() {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((e) => {
        this.currentUrl.set(e.urlAfterRedirects);
      });

    this.breakpointObserver
      .observe(['(max-width: 767px)'])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => {
        this.isMobile.set(res.matches);
      });

    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      const needs = this.budget.needsCurrentCycleSetup();
      const canEdit = this.ws.canEdit();
      const cycle = this.budget.currentActiveCycle();

      if (!wsId || !needs || !canEdit) return;
      const key = `${wsId}:${cycle.id}`;
      if (this.promptedCycles.has(key)) return;
      this.promptedCycles.add(key);

      setTimeout(() => {
        if (this.budget.needsCurrentCycleSetup()) {
          void this.txModal.openPaydaySetup({ year: cycle.year, month: cycle.month });
        }
      }, 150);
    });
  }

  get userInitials(): string {
    const name = this.auth.userProfile()?.displayName || 'M';
    return name.trim().charAt(0).toUpperCase();
  }

  stepPeriod(delta: number): void {
    const next = addMonthsToPeriod(
      this.budget.selectedYear(),
      this.budget.selectedMonth(),
      delta
    );
    this.budget.setPeriod(next.year, next.month);
  }

  syncPickerYear(): void {
    this.pickerYear.set(this.budget.selectedYear());
  }

  shiftPickerYear(delta: number): void {
    this.pickerYear.update((y) => y + delta);
  }

  selectCycleMonth(monthOneBased: number): void {
    this.budget.setPeriod(this.pickerYear(), monthOneBased);
  }

  jumpToCurrentCycle(): void {
    this.budget.goToCurrentCycle();
    this.pickerYear.set(this.budget.selectedYear());
  }

  isPeriodSaved(year: number, monthOneBased: number): boolean {
    return this.budget.periodsById().has(formatYearMonth(year, monthOneBased));
  }

  isCurrentCycleCell(year: number, monthOneBased: number): boolean {
    const active = this.budget.currentActiveCycle();
    return active.year === year && active.month === monthOneBased;
  }

  isSelectedCycleCell(year: number, monthOneBased: number): boolean {
    return this.budget.selectedYear() === year && this.budget.selectedMonth() === monthOneBased;
  }

  async openQuickTransaction(): Promise<void> {
    await this.txModal.openNew('expense');
  }

  async openCurrentCycleSetup(): Promise<void> {
    const c = this.budget.currentActiveCycle();
    await this.txModal.openPaydaySetup({ year: c.year, month: c.month });
  }

  async openEarlyPaydaySetup(): Promise<void> {
    const c = this.budget.nextCycleInfo();
    await this.txModal.openPaydaySetup({ year: c.year, month: c.month, isEarlyPayday: true });
  }

  async acceptInvite(invite: WorkspaceInvite): Promise<void> {
    try {
      await this.ws.acceptInvite(invite);
      this.toast.success(`Berhasil bergabung ke workspace "${invite.workspaceName}"`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menerima undangan';
      this.toast.error(msg);
    }
  }
}
