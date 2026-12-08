import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WorkspaceInvite } from '../core/models/moma.models';
import { AuthService } from '../core/services/auth.service';
import { BudgetService } from '../core/services/budget.service';
import { WorkspaceService } from '../core/services/workspace.service';
import { INDONESIAN_MONTHS } from '../core/utils/budget-calculator';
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
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  readonly isMobile = signal<boolean>(false);

  readonly months = INDONESIAN_MONTHS;
  readonly years = this.buildYears();

  readonly leftBottomItems = [
    { path: '/dashboard', label: 'Home', icon: 'home' },
    { path: '/transactions', label: 'Transaksi', icon: 'receipt_long' },
  ];

  readonly rightBottomItems = [
    { path: '/tracking', label: 'Insight', icon: 'bar_chart' },
    { path: '/budget', label: 'Budget', icon: 'pie_chart' },
  ];

  constructor() {
    this.breakpointObserver
      .observe(['(max-width: 767px)'])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => {
        this.isMobile.set(res.matches);
      });
  }

  private buildYears(): number[] {
    const current = new Date().getFullYear();
    return [current - 1, current, current + 1, current + 2];
  }

  get userInitials(): string {
    const name = this.auth.userProfile()?.displayName || 'M';
    return name.trim().charAt(0).toUpperCase();
  }

  onMonthChange(monthIndexOneBased: number): void {
    this.budget.setPeriod(this.budget.selectedYear(), monthIndexOneBased);
  }

  onYearChange(year: number): void {
    this.budget.setPeriod(year, this.budget.selectedMonth());
  }

  async openQuickTransaction(): Promise<void> {
    await this.txModal.openNew('expense');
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
