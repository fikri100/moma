import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { collection, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  createBudgetPeriodFromTemplate,
  createDefaultBudgetTemplate,
} from '../data/default-seed';
import { BudgetPeriod, BudgetTemplate, IncomeSourcePlan } from '../models/moma.models';
import {
  PaydayCycleInfo,
  addMonthsToPeriod,
  calculateBudgetSummary,
  ensureMandatorySalary,
  formatYearMonth,
  getCycleRange,
  getEffectivePaydayDate,
  resolveCycleForDate,
  startOfDayEpoch,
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

  readonly periodsById = signal<Map<string, BudgetPeriod>>(new Map());
  readonly periodsLoaded = signal<boolean>(false);
  readonly defaultTemplate = signal<BudgetTemplate>(createDefaultBudgetTemplate());

  readonly currentPeriod = computed<BudgetPeriod | null>(
    () => this.periodsById().get(this.selectedYearMonth()) ?? null
  );
  readonly periodExistsInDb = computed<boolean>(() =>
    this.periodsById().has(this.selectedYearMonth())
  );
  readonly loadingPeriod = computed<boolean>(() => !this.periodsLoaded());

  readonly currentActiveCycle = computed<PaydayCycleInfo>(() =>
    resolveCycleForDate(
      Date.now(),
      this.ws.paydayTargetDay(),
      this.periodsById()
    )
  );

  readonly selectedCycleInfo = computed<PaydayCycleInfo>(() =>
    getCycleRange(
      this.selectedYear(),
      this.selectedMonth(),
      this.ws.paydayTargetDay(),
      this.periodsById()
    )
  );

  readonly nextCycleInfo = computed<PaydayCycleInfo>(() => {
    const cur = this.currentActiveCycle();
    const next = addMonthsToPeriod(cur.year, cur.month, 1);
    return getCycleRange(
      next.year,
      next.month,
      this.ws.paydayTargetDay(),
      this.periodsById()
    );
  });

  readonly needsCurrentCycleSetup = computed<boolean>(() => {
    if (!this.fb.isConfigured || !this.ws.activeWorkspaceId() || !this.periodsLoaded()) {
      return false;
    }
    return !this.periodsById().has(this.currentActiveCycle().id);
  });

  readonly isInEarlyPaydayWindow = computed<boolean>(() => {
    if (!this.fb.isConfigured || !this.ws.activeWorkspaceId() || !this.periodsLoaded()) {
      return false;
    }
    if (this.needsCurrentCycleSetup()) return false;
    const next = this.nextCycleInfo();
    if (this.periodsById().has(next.id)) return false;

    const todayDay = new Date().getDate();
    const daysUntil = Math.ceil(
      (startOfDayEpoch(next.start) - startOfDayEpoch(Date.now())) / 86400000
    );
    return (daysUntil >= 1 && daysUntil <= 4) || (todayDay >= 25 && daysUntil > 0 && daysUntil <= 6);
  });

  readonly pendingSetupDraft = signal<BudgetPeriod | null>(null);

  readonly activeBudgetOrTemplate = computed<BudgetPeriod>(() => {
    const existing = this.currentPeriod();
    if (existing) return ensureMandatorySalary(existing);

    const pending = this.pendingSetupDraft();
    const selYm = this.selectedYearMonth();
    if (pending && pending.id === selYm) {
      return ensureMandatorySalary(pending);
    }

    const startMs = this.selectedCycleInfo().start.getTime();
    if (this.periodsById().size > 0) {
      return this.buildSetupDraft(
        this.selectedYear(),
        this.selectedMonth(),
        false,
        startMs,
        false
      );
    }

    const fromTpl = createBudgetPeriodFromTemplate(
      this.selectedYear(),
      this.selectedMonth(),
      this.defaultTemplate(),
      this.auth.firebaseUser()?.uid ?? '',
      startMs
    );
    return {
      ...fromTpl,
      incomes: this.createFreshSetupIncomes(),
    };
  });

  readonly summary = computed(() => calculateBudgetSummary(this.activeBudgetOrTemplate()));

  private periodsUnsub: (() => void) | null = null;
  private templateUnsub: (() => void) | null = null;
  private lastSyncedCycleWsId: string | null = null;

  constructor() {
    effect(() => {
      const wsId = this.ws.activeWorkspaceId();
      this.templateUnsub?.();
      this.templateUnsub = null;
      this.periodsUnsub?.();
      this.periodsUnsub = null;

      if (!wsId || !this.fb.isConfigured) {
        this.defaultTemplate.set(createDefaultBudgetTemplate());
        this.periodsById.set(new Map());
        this.periodsLoaded.set(true);
        this.lastSyncedCycleWsId = null;
        return;
      }

      this.periodsLoaded.set(false);
      this.templateUnsub = onSnapshot(
        doc(this.fb.db, `workspaces/${wsId}/budgetTemplates`, 'default'),
        (snap) => {
          if (snap.exists()) {
            this.defaultTemplate.set(snap.data() as BudgetTemplate);
          }
        }
      );

      this.periodsUnsub = onSnapshot(
        collection(this.fb.db, `workspaces/${wsId}/budgetPeriods`),
        (snap) => {
          const map = new Map<string, BudgetPeriod>();
          for (const d of snap.docs) {
            const p = ensureMandatorySalary({ ...(d.data() as BudgetPeriod), id: d.id });
            map.set(d.id, p);
          }
          this.periodsById.set(map);
          this.periodsLoaded.set(true);

          if (this.lastSyncedCycleWsId !== wsId) {
            this.lastSyncedCycleWsId = wsId;
            const active = resolveCycleForDate(
              Date.now(),
              untracked(() => this.ws.paydayTargetDay()),
              map
            );
            this.selectedYear.set(active.year);
            this.selectedMonth.set(active.month);
          }
        }
      );
    });
  }

  setPeriod(year: number, month: number): void {
    this.selectedYear.set(year);
    this.selectedMonth.set(month);
  }

  goToCurrentCycle(): void {
    const active = this.currentActiveCycle();
    this.setPeriod(active.year, active.month);
  }

  resolveCycleForEpoch(epochMs: number): PaydayCycleInfo {
    return resolveCycleForDate(
      epochMs,
      this.ws.paydayTargetDay(),
      this.periodsById()
    );
  }

  private createFreshSetupIncomes(): IncomeSourcePlan[] {
    return [
      {
        id: 'inc-salary',
        name: 'Gaji',
        isMandatorySalary: true,
        plannedAmount: 0,
      },
    ];
  }

  buildSetupDraft(
    year: number,
    month: number,
    useTemplate = false,
    overrideStartMs?: number,
    preferExisting = true
  ): BudgetPeriod {
    const uid = this.auth.firebaseUser()?.uid ?? '';
    const defaultStart =
      overrideStartMs !== undefined
        ? startOfDayEpoch(overrideStartMs)
        : getEffectivePaydayDate(
            year,
            month,
            this.ws.paydayTargetDay()
          ).getTime();

    if (!useTemplate) {
      const targetId = formatYearMonth(year, month);
      const map = this.periodsById();
      const existingTarget = preferExisting ? map.get(targetId) : undefined;
      if (existingTarget) {
        return ensureMandatorySalary({
          ...structuredClone(existingTarget),
          ...(overrideStartMs !== undefined
            ? { cycleStartDate: startOfDayEpoch(overrideStartMs) }
            : {}),
        });
      }

      const prevMeta = addMonthsToPeriod(year, month, -1);
      const prevId = formatYearMonth(prevMeta.year, prevMeta.month);
      const prevExact = map.get(prevId);
      const latestSaved =
        prevExact ??
        Array.from(map.values())
          .filter((p) => p.id < targetId)
          .sort((a, b) => b.id.localeCompare(a.id))[0];

      if (latestSaved) {
        return ensureMandatorySalary({
          id: targetId,
          year,
          month,
          cycleStartDate: defaultStart,
          incomes: this.createFreshSetupIncomes(),
          fixedItems: latestSaved.fixedItems.map((f) => ({ ...f })),
          variableItems: latestSaved.variableItems.map((v) => ({ ...v })),
          idealTargets: { ...latestSaved.idealTargets },
          updatedAt: Date.now(),
          updatedBy: uid,
        });
      }
    }

    const fromTpl = createBudgetPeriodFromTemplate(
      year,
      month,
      this.defaultTemplate(),
      uid,
      defaultStart
    );
    return {
      ...fromTpl,
      incomes: this.createFreshSetupIncomes(),
    };
  }

  async savePeriod(period: BudgetPeriod): Promise<void> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    if (!wsId) throw new Error('Workspace belum aktif.');

    const defaultCycleStart = getEffectivePaydayDate(
      period.year,
      period.month,
      this.ws.paydayTargetDay()
    ).getTime();

    const normalized = ensureMandatorySalary({
      ...period,
      id: formatYearMonth(period.year, period.month),
      cycleStartDate: period.cycleStartDate
        ? startOfDayEpoch(period.cycleStartDate)
        : defaultCycleStart,
      updatedAt: Date.now(),
      updatedBy: uid,
    });
    await setDoc(doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, normalized.id), normalized);
    if (this.pendingSetupDraft()?.id === normalized.id) {
      this.pendingSetupDraft.set(null);
    }
  }

  async copyFromPreviousMonth(): Promise<boolean> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    if (!wsId) return false;

    const y = this.selectedYear();
    const m = this.selectedMonth();
    const prevMeta = addMonthsToPeriod(y, m, -1);
    const prevId = formatYearMonth(prevMeta.year, prevMeta.month);

    const prevSnap = await getDoc(doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, prevId));
    if (!prevSnap.exists()) return false;

    const prev = prevSnap.data() as BudgetPeriod;
    const copied: BudgetPeriod = {
      ...prev,
      id: formatYearMonth(y, m),
      year: y,
      month: m,
      incomes: this.createFreshSetupIncomes(),
      cycleStartDate: getEffectivePaydayDate(
        y,
        m,
        this.ws.paydayTargetDay()
      ).getTime(),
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

  async ensureIncomeSourceForDate(
    epochMs: number,
    rawName: string,
    overrideCycle?: { year: number; month: number }
  ): Promise<IncomeSourcePlan> {
    const wsId = this.ws.activeWorkspaceId();
    const uid = this.auth.firebaseUser()?.uid ?? '';
    const cleanName = rawName.trim();
    if (!wsId) throw new Error('Workspace belum aktif.');

    const resolved = overrideCycle
      ? {
          year: overrideCycle.year,
          month: overrideCycle.month,
          id: formatYearMonth(overrideCycle.year, overrideCycle.month),
          start: getEffectivePaydayDate(
            overrideCycle.year,
            overrideCycle.month,
            this.ws.paydayTargetDay()
          ),
        }
      : this.resolveCycleForEpoch(epochMs);

    const periodRef = doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, resolved.id);
    const snap = await getDoc(periodRef);
    const basePeriod = snap.exists()
      ? ensureMandatorySalary(snap.data() as BudgetPeriod)
      : createBudgetPeriodFromTemplate(
          resolved.year,
          resolved.month,
          this.defaultTemplate(),
          uid,
          resolved.start.getTime()
        );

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
