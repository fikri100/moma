import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  createBudgetPeriodFromTemplate,
  createDefaultBudgetTemplate,
} from '../data/default-seed';
import { BudgetPeriod, BudgetTemplate, IncomeSourcePlan } from '../models/moma.models';
import {
  calculateBudgetSummary,
  ensureMandatorySalary,
  formatYearMonth,
} from '../utils/budget-calculator';
import { AuthService } from './auth.service';
import { FirebaseService } from './firebase.service';
import { WorkspaceService } from './workspace.service';

@Injectable({ providedIn: 'root' })
export class BudgetService {
  private readonly fb = inject(FirebaseService);
  private readonly auth = inject(AuthService);
  private readonly ws = inject(WorkspaceService);

  private readonly now = new Date();
  readonly selectedYear = signal<number>(this.now.getFullYear());
  readonly selectedMonth = signal<number>(this.now.getMonth() + 1);
  readonly selectedYearMonth = computed(() =>
    formatYearMonth(this.selectedYear(), this.selectedMonth())
  );

  readonly currentPeriod = signal<BudgetPeriod | null>(null);
  readonly defaultTemplate = signal<BudgetTemplate>(createDefaultBudgetTemplate());
  readonly periodExistsInDb = signal<boolean>(false);
  readonly loadingPeriod = signal<boolean>(false);

  readonly activeBudgetOrTemplate = computed<BudgetPeriod>(() => {
    const existing = this.currentPeriod();
    if (existing) return ensureMandatorySalary(existing);
    return createBudgetPeriodFromTemplate(
      this.selectedYear(),
      this.selectedMonth(),
      this.defaultTemplate(),
      this.auth.firebaseUser()?.uid ?? ''
    );
  });

  readonly summary = computed(() => calculateBudgetSummary(this.activeBudgetOrTemplate()));

  private periodUnsub: (() => void) | null = null;
  private templateUnsub: (() => void) | null = null;

  constructor() {
    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      this.templateUnsub?.();
      this.templateUnsub = null;

      if (!wsId || !this.fb.isConfigured) {
        this.defaultTemplate.set(createDefaultBudgetTemplate());
        return;
      }

      this.templateUnsub = onSnapshot(
        doc(this.fb.db, `workspaces/${wsId}/budgetTemplates`, 'default'),
        (snap) => {
          if (snap.exists()) {
            this.defaultTemplate.set(snap.data() as BudgetTemplate);
          }
        }
      );
    });

    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      const ym = this.selectedYearMonth();
      this.periodUnsub?.();
      this.periodUnsub = null;

      if (!wsId || !this.fb.isConfigured) {
        this.currentPeriod.set(null);
        this.periodExistsInDb.set(false);
        return;
      }

      this.loadingPeriod.set(true);
      this.periodUnsub = onSnapshot(
        doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, ym),
        (snap) => {
          if (snap.exists()) {
            this.currentPeriod.set(ensureMandatorySalary(snap.data() as BudgetPeriod));
            this.periodExistsInDb.set(true);
          } else {
            this.currentPeriod.set(null);
            this.periodExistsInDb.set(false);
          }
          this.loadingPeriod.set(false);
        }
      );
    });
  }

  setPeriod(year: number, month: number): void {
    this.selectedYear.set(year);
    this.selectedMonth.set(month);
  }

  async savePeriod(period: BudgetPeriod): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    if (!wsId) throw new Error('Workspace belum aktif.');

    const normalized = ensureMandatorySalary({
      ...period,
      id: formatYearMonth(period.year, period.month),
      updatedAt: Date.now(),
      updatedBy: uid,
    });
    await setDoc(doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, normalized.id), normalized);
  }

  async copyFromPreviousMonth(): Promise<boolean> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    if (!wsId) return false;

    const y = this.selectedYear();
    const m = this.selectedMonth();
    const prevYear = m === 1 ? y - 1 : y;
    const prevMonth = m === 1 ? 12 : m - 1;
    const prevId = formatYearMonth(prevYear, prevMonth);

    const prevSnap = await getDoc(doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, prevId));
    if (!prevSnap.exists()) return false;

    const prev = prevSnap.data() as BudgetPeriod;
    const copied: BudgetPeriod = {
      ...prev,
      id: formatYearMonth(y, m),
      year: y,
      month: m,
      updatedAt: Date.now(),
      updatedBy: uid,
    };
    await this.savePeriod(copied);
    return true;
  }

  async saveAsDefaultTemplate(period: BudgetPeriod): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    if (!wsId) return;

    const template: BudgetTemplate = {
      id: 'default',
      incomes: period.incomes.map((i) => ({ ...i })),
      fixedItems: period.fixedItems.map((f) => ({ ...f })),
      variableItems: period.variableItems.map((v) => ({ ...v })),
      idealTargets: { ...period.idealTargets },
      updatedAt: Date.now(),
    };
    await setDoc(doc(this.fb.db, `workspaces/${wsId}/budgetTemplates`, 'default'), template);
  }

  async ensureIncomeSourceForDate(epochMs: number, rawName: string): Promise<IncomeSourcePlan> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    const cleanName = rawName.trim();
    if (!wsId) throw new Error('Workspace belum aktif.');

    const d = new Date(epochMs);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const ym = formatYearMonth(year, month);

    const periodRef = doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, ym);
    const snap = await getDoc(periodRef);
    const basePeriod = snap.exists()
      ? ensureMandatorySalary(snap.data() as BudgetPeriod)
      : createBudgetPeriodFromTemplate(year, month, this.defaultTemplate(), uid);

    const existing = basePeriod.incomes.find(
      (inc) => inc.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) {
      return existing;
    }

    const created: IncomeSourcePlan = {
      id: `inc-${Date.now()}`,
      name: cleanName,
      isMandatorySalary: false,
      plannedAmount: 0,
    };

    const updated: BudgetPeriod = {
      ...basePeriod,
      incomes: [...basePeriod.incomes, created],
      updatedAt: Date.now(),
      updatedBy: uid,
    };
    await setDoc(periodRef, updated);
    return created;
  }
}
