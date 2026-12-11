import {
  AnnualGroupRow,
  AnnualRecapRow,
  BudgetCalculationSummary,
  BudgetPeriod,
  ComputedInvestmentAsset,
  ComputedVariableItem,
  GroupProportionSummary,
  IdealHealthStatus,
  InvestmentAsset,
  InvestmentCategory,
  MarketPricesDoc,
  PortfolioCategoryBreakdown,
  PortfolioCategorySnapshot,
  PortfolioHistorySnapshot,
  PortfolioSummary,
  TrackingRow,
  TrackingStatus,
  Transaction,
  VariableGroupKey,
} from '../models/moma.models';

export const DEFAULT_PAYDAY_TARGET_DAY = 28;

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export interface PaydayCycleInfo {
  id: string;
  year: number;
  month: number;
  start: Date;
  end: Date;
  rangeLabel: string;
}

export function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getMonthName(month: number): string {
  return INDONESIAN_MONTHS[month - 1] ?? '';
}

export function startOfDayEpoch(epochOrDate: number | Date): number {
  const d = new Date(epochOrDate);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

export function endOfDayEpoch(epochOrDate: number | Date): number {
  const d = new Date(epochOrDate);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

export function formatThousandsId(
  val: number | null | undefined,
  allowNegative = false
): string {
  if (val === null || val === undefined || val === 0 || Number.isNaN(val)) return '';
  const abs = Math.round(Math.abs(val));
  const formatted = abs.toLocaleString('id-ID');
  return allowNegative && val < 0 ? `-${formatted}` : formatted;
}

export function parseThousandsId(
  raw: string,
  allowNegative = false
): { value: number | null; text: string } {
  const trimmed = String(raw || '').trim();
  const isNeg = allowNegative && trimmed.startsWith('-');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return { value: null, text: isNeg ? '-' : '' };
  }
  const num = Number(digits) * (isNeg ? -1 : 1);
  return { value: num, text: formatThousandsId(num, allowNegative) };
}

export function addMonthsToPeriod(
  year: number,
  month: number,
  delta: number
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function getEffectivePaydayDate(
  cycleYear: number,
  cycleMonth: number,
  targetDay: number = DEFAULT_PAYDAY_TARGET_DAY
): Date {
  const clampedTarget = Math.min(31, Math.max(1, Math.round(targetDay || DEFAULT_PAYDAY_TARGET_DAY)));
  // Jika gajian tgl 15..31, mayoritas hari siklus ada di bulan kalender berikutnya.
  const anchor =
    clampedTarget >= 15
      ? addMonthsToPeriod(cycleYear, cycleMonth, -1)
      : { year: cycleYear, month: cycleMonth };

  const daysInAnchorMonth = new Date(anchor.year, anchor.month, 0).getDate();
  const actualDay = Math.min(clampedTarget, daysInAnchorMonth);
  return new Date(anchor.year, anchor.month - 1, actualDay, 0, 0, 0, 0);
}

export function getCycleStartDate(
  cycleYear: number,
  cycleMonth: number,
  targetDay: number = DEFAULT_PAYDAY_TARGET_DAY,
  periodsById?: Map<string, BudgetPeriod>
): Date {
  const id = formatYearMonth(cycleYear, cycleMonth);
  const saved = periodsById?.get(id);
  if (saved?.cycleStartDate) {
    return new Date(startOfDayEpoch(saved.cycleStartDate));
  }
  return getEffectivePaydayDate(cycleYear, cycleMonth, targetDay);
}

export function formatCycleRangeLabel(start: Date, end: Date): string {
  const fmt = (d: Date, withYear = false) => {
    const shortMonth = getMonthName(d.getMonth() + 1).slice(0, 3);
    return withYear ? `${d.getDate()} ${shortMonth} ${d.getFullYear()}` : `${d.getDate()} ${shortMonth}`;
  };
  const crossYear = start.getFullYear() !== end.getFullYear();
  return `${fmt(start, crossYear)} – ${fmt(end, crossYear)}`;
}

export function getCycleRange(
  cycleYear: number,
  cycleMonth: number,
  targetDay: number = DEFAULT_PAYDAY_TARGET_DAY,
  periodsById?: Map<string, BudgetPeriod>
): PaydayCycleInfo {
  const start = getCycleStartDate(cycleYear, cycleMonth, targetDay, periodsById);
  const next = addMonthsToPeriod(cycleYear, cycleMonth, 1);
  let nextStart = getCycleStartDate(next.year, next.month, targetDay, periodsById);
  if (nextStart.getTime() <= start.getTime()) {
    nextStart = getEffectivePaydayDate(next.year, next.month, targetDay);
  }
  const end = new Date(nextStart.getTime() - 1);
  return {
    id: formatYearMonth(cycleYear, cycleMonth),
    year: cycleYear,
    month: cycleMonth,
    start,
    end,
    rangeLabel: formatCycleRangeLabel(start, end),
  };
}

export function resolveCycleForDate(
  epochOrDate: number | Date,
  targetDay: number = DEFAULT_PAYDAY_TARGET_DAY,
  periodsById?: Map<string, BudgetPeriod>
): PaydayCycleInfo {
  const dayStart = startOfDayEpoch(epochOrDate);
  const d = new Date(dayStart);
  const baseYear = d.getFullYear();
  const baseMonth = d.getMonth() + 1;

  for (const offset of [2, 1, 0, -1, -2]) {
    const candidate = addMonthsToPeriod(baseYear, baseMonth, offset);
    const start = getCycleStartDate(
      candidate.year,
      candidate.month,
      targetDay,
      periodsById
    );
    if (start.getTime() <= dayStart) {
      return getCycleRange(
        candidate.year,
        candidate.month,
        targetDay,
        periodsById
      );
    }
  }

  return getCycleRange(baseYear, baseMonth, targetDay, periodsById);
}

export function ensureMandatorySalary(period: BudgetPeriod): BudgetPeriod {
  const hasSalary = period.incomes.some((inc) => inc.isMandatorySalary);
  if (hasSalary) {
    return period;
  }
  return {
    ...period,
    incomes: [
      {
        id: 'inc-salary',
        name: 'Gaji',
        isMandatorySalary: true,
        plannedAmount: 20000000,
      },
      ...period.incomes,
    ],
  };
}

export function calculateBudgetSummary(period: BudgetPeriod): BudgetCalculationSummary {
  const safeIncomes = period.incomes ?? [];
  const salaryPlannedAmount = safeIncomes
    .filter((i) => i.isMandatorySalary)
    .reduce((sum, i) => sum + Math.max(0, Number(i.plannedAmount) || 0), 0);

  const extraPlannedIncome = safeIncomes
    .filter((i) => !i.isMandatorySalary)
    .reduce((sum, i) => sum + Math.max(0, Number(i.plannedAmount) || 0), 0);

  const totalPlannedIncome = salaryPlannedAmount + extraPlannedIncome;

  const subtotalFixed = (period.fixedItems ?? []).reduce(
    (sum, item) => sum + Math.max(0, Number(item.fixedAmount) || 0),
    0
  );

  const fixedPercentOfIncome =
    totalPlannedIncome > 0 ? (subtotalFixed / totalPlannedIncome) * 100 : 0;

  const remainingForVariable = Math.max(0, totalPlannedIncome - subtotalFixed);
  const remainingPercentOfIncome =
    totalPlannedIncome > 0 ? (remainingForVariable / totalPlannedIncome) * 100 : 0;

  const computedVariables: ComputedVariableItem[] = (period.variableItems ?? []).map((item) => {
    const pct = Math.max(0, Number(item.percentOfRemaining) || 0);
    const allocatedAmount = Math.round(remainingForVariable * (pct / 100));
    const percentOfTotalIncome =
      totalPlannedIncome > 0 ? (allocatedAmount / totalPlannedIncome) * 100 : 0;
    return {
      ...item,
      percentOfRemaining: pct,
      allocatedAmount,
      percentOfTotalIncome,
    };
  });

  const totalVariablePercent = Number(
    computedVariables.reduce((sum, v) => sum + v.percentOfRemaining, 0).toFixed(2)
  );
  const totalVariableAmount = computedVariables.reduce((sum, v) => sum + v.allocatedAmount, 0);
  const grandTotalAllocated = subtotalFixed + totalVariableAmount;
  const unallocatedDiff = totalPlannedIncome - grandTotalAllocated;

  const isBalanced = Math.abs(totalVariablePercent - 100) < 0.01;
  let allocationStatusText = 'OK — 100% Penghasilan Teralokasi Rapi';
  if (!isBalanced && totalVariablePercent < 100) {
    allocationStatusText = `Sisa ${(100 - totalVariablePercent).toFixed(1)}% Belum Dialokasikan`;
  } else if (!isBalanced && totalVariablePercent > 100) {
    allocationStatusText = `Peringatan: Alokasi Melebihi 100% (${totalVariablePercent.toFixed(1)}%)`;
  }

  const sumGroup = (groupKey: VariableGroupKey) =>
    computedVariables
      .filter((v) => v.group === groupKey)
      .reduce((sum, v) => sum + v.allocatedAmount, 0);

  const targets = period.idealTargets;
  const householdAmt = sumGroup('household_transport');
  const lifestyleAmt = sumGroup('lifestyle_social');
  const savingsAmt = sumGroup('savings_investment');

  const householdPct = totalPlannedIncome > 0 ? (householdAmt / totalPlannedIncome) * 100 : 0;
  const lifestylePct = totalPlannedIncome > 0 ? (lifestyleAmt / totalPlannedIncome) * 100 : 0;
  const savingsPct = totalPlannedIncome > 0 ? (savingsAmt / totalPlannedIncome) * 100 : 0;

  const evaluateMax = (val: number, max: number): IdealHealthStatus =>
    val <= max ? 'healthy' : val <= max + 5 ? 'warning' : 'danger';

  const evaluateRange = (val: number, min: number, max: number): IdealHealthStatus =>
    val >= min && val <= max ? 'healthy' : val <= max + 5 ? 'warning' : 'danger';

  const evaluateMin = (val: number, min: number): IdealHealthStatus =>
    val >= min ? 'healthy' : val >= min * 0.5 ? 'warning' : 'danger';

  const groupSummaries: GroupProportionSummary[] = [
    {
      key: 'fixed',
      label: 'Pengeluaran Wajib',
      amount: subtotalFixed,
      percentOfIncome: fixedPercentOfIncome,
      targetLabel: `<= ${targets.fixedMaxPct}%`,
      status: evaluateMax(fixedPercentOfIncome, targets.fixedMaxPct),
    },
    {
      key: 'household_transport',
      label: 'Rumah Tangga & Transport',
      amount: householdAmt,
      percentOfIncome: householdPct,
      targetLabel: `${targets.householdMinPct}% - ${targets.householdMaxPct}%`,
      status: evaluateRange(householdPct, targets.householdMinPct, targets.householdMaxPct),
    },
    {
      key: 'lifestyle_social',
      label: 'Gaya Hidup & Sosial',
      amount: lifestyleAmt,
      percentOfIncome: lifestylePct,
      targetLabel: `${targets.lifestyleMinPct}% - ${targets.lifestyleMaxPct}%`,
      status: evaluateRange(lifestylePct, targets.lifestyleMinPct, targets.lifestyleMaxPct),
    },
    {
      key: 'savings_investment',
      label: 'Tabungan & Investasi',
      amount: savingsAmt,
      percentOfIncome: savingsPct,
      targetLabel: `>= ${targets.savingsMinPct}%`,
      status: evaluateMin(savingsPct, targets.savingsMinPct),
    },
  ];

  return {
    totalPlannedIncome,
    salaryPlannedAmount,
    extraPlannedIncome,
    subtotalFixed,
    fixedPercentOfIncome,
    remainingForVariable,
    remainingPercentOfIncome,
    totalVariablePercent,
    totalVariableAmount,
    grandTotalAllocated,
    unallocatedDiff,
    isBalanced,
    allocationStatusText,
    computedVariables,
    groupSummaries,
  };
}

export function getTrackingStatus(budget: number, realized: number): TrackingStatus {
  if (budget <= 0) {
    return realized > 0 ? 'Overbudget' : '-';
  }
  if (realized === 0) {
    return 'Belum Terpakai';
  }
  return realized <= budget ? 'Aman' : 'Overbudget';
}

export function calculateMonthlyTracking(
  period: BudgetPeriod,
  transactions: Transaction[]
): TrackingRow[] {
  const summary = calculateBudgetSummary(period);
  const expenseMap = new Map<string, number>();

  for (const tx of transactions) {
    if ((tx.type !== 'expense' && tx.type !== 'transfer') || !tx.budgetItemId) continue;
    expenseMap.set(tx.budgetItemId, (expenseMap.get(tx.budgetItemId) ?? 0) + tx.amount);
  }

  const fixedRows: TrackingRow[] = (period.fixedItems ?? []).map((item) => {
    const budgetAmount = Math.max(0, Number(item.fixedAmount) || 0);
    const realizedAmount = expenseMap.get(item.id) ?? 0;
    return {
      itemId: item.id,
      category: item.category,
      name: item.name,
      groupKey: 'fixed',
      budgetAmount,
      realizedAmount,
      remainingAmount: budgetAmount - realizedAmount,
      percentUsed: budgetAmount > 0 ? (realizedAmount / budgetAmount) * 100 : 0,
      status: getTrackingStatus(budgetAmount, realizedAmount),
    };
  });

  const variableRows: TrackingRow[] = summary.computedVariables.map((item) => {
    const budgetAmount = item.allocatedAmount;
    const realizedAmount = expenseMap.get(item.id) ?? 0;
    return {
      itemId: item.id,
      category: item.categoryLabel,
      name: item.name,
      groupKey: item.group,
      budgetAmount,
      realizedAmount,
      remainingAmount: budgetAmount - realizedAmount,
      percentUsed: budgetAmount > 0 ? (realizedAmount / budgetAmount) * 100 : 0,
      status: getTrackingStatus(budgetAmount, realizedAmount),
    };
  });

  return [...fixedRows, ...variableRows];
}

export function calculateAnnualRecap(
  periodTemplate: BudgetPeriod,
  yearTransactions: Transaction[]
): { rows: AnnualRecapRow[]; groupRows: AnnualGroupRow[]; monthlyTotals: number[]; annualGrandTotal: number; activeAverage: number } {
  const catalog: Array<{
    itemId: string;
    category: string;
    name: string;
    groupKey: 'fixed' | VariableGroupKey;
  }> = [
    ...(periodTemplate.fixedItems ?? []).map((f) => ({
      itemId: f.id,
      category: f.category,
      name: f.name,
      groupKey: 'fixed' as const,
    })),
    ...(periodTemplate.variableItems ?? []).map((v) => ({
      itemId: v.id,
      category: v.categoryLabel,
      name: v.name,
      groupKey: v.group,
    })),
  ];

  const matrix = new Map<string, number[]>();
  for (const item of catalog) {
    matrix.set(item.itemId, new Array(12).fill(0));
  }

  for (const tx of yearTransactions) {
    if ((tx.type !== 'expense' && tx.type !== 'transfer') || !tx.budgetItemId) continue;
    const mIdx = tx.month - 1;
    if (mIdx < 0 || mIdx > 11) continue;
    let arr = matrix.get(tx.budgetItemId);
    if (!arr) {
      arr = new Array(12).fill(0);
      matrix.set(tx.budgetItemId, arr);
      catalog.push({
        itemId: tx.budgetItemId,
        category: tx.budgetCategory || 'Lainnya',
        name: tx.budgetItemName || tx.budgetItemId,
        groupKey: tx.type === 'transfer' ? 'savings_investment' : 'lifestyle_social',
      });
    }
    arr[mIdx] += tx.amount;
  }

  const activeAvg = (arr: number[]): number => {
    const nonZero = arr.filter((v) => v > 0);
    if (nonZero.length === 0) return 0;
    return nonZero.reduce((a, b) => a + b, 0) / nonZero.length;
  };

  const rows: AnnualRecapRow[] = catalog.map((item) => {
    const monthlyAmounts = matrix.get(item.itemId) ?? new Array(12).fill(0);
    const annualTotal = monthlyAmounts.reduce((a, b) => a + b, 0);
    return {
      ...item,
      monthlyAmounts,
      annualTotal,
      activeMonthAverage: activeAvg(monthlyAmounts),
    };
  });

  const monthlyTotals = new Array(12).fill(0);
  for (const row of rows) {
    for (let i = 0; i < 12; i++) {
      monthlyTotals[i] += row.monthlyAmounts[i];
    }
  }

  const groupMeta: Array<{ key: 'fixed' | VariableGroupKey; label: string }> = [
    { key: 'fixed', label: 'Pengeluaran Wajib' },
    { key: 'household_transport', label: 'Rumah Tangga & Transport' },
    { key: 'lifestyle_social', label: 'Gaya Hidup & Sosial' },
    { key: 'savings_investment', label: 'Tabungan & Investasi' },
  ];

  const groupRows: AnnualGroupRow[] = groupMeta.map((g) => {
    const monthlyAmounts = new Array(12).fill(0);
    for (const r of rows.filter((x) => x.groupKey === g.key)) {
      for (let i = 0; i < 12; i++) {
        monthlyAmounts[i] += r.monthlyAmounts[i];
      }
    }
    return {
      key: g.key,
      label: g.label,
      monthlyAmounts,
      annualTotal: monthlyAmounts.reduce((a, b) => a + b, 0),
      activeMonthAverage: activeAvg(monthlyAmounts),
    };
  });

  return {
    rows,
    groupRows,
    monthlyTotals,
    annualGrandTotal: monthlyTotals.reduce((a, b) => a + b, 0),
    activeAverage: activeAvg(monthlyTotals),
  };
}

export const INVESTMENT_CATEGORY_META: Record<
  InvestmentCategory,
  { label: string; icon: string; color: string; defaultUnit?: string }
> = {
  stock: { label: 'Saham', icon: 'candlestick_chart', color: '#2563eb', defaultUnit: 'lot' },
  gold: { label: 'Emas', icon: 'workspace_premium', color: '#d97706', defaultUnit: 'gram' },
  property: { label: 'Tanah & Properti', icon: 'landscape', color: '#16a34a' },
  mutual_fund: { label: 'Reksadana / Obligasi', icon: 'pie_chart', color: '#0d9488', defaultUnit: 'unit' },
  deposit: { label: 'Deposito / SBN', icon: 'savings', color: '#4e67eb' },
  crypto: { label: 'Kripto', icon: 'currency_bitcoin', color: '#9333ea', defaultUnit: 'unit' },
  other: { label: 'Lainnya', icon: 'account_balance', color: '#57534e' },
};

export function computeAssetValuation(
  asset: InvestmentAsset,
  marketDoc?: MarketPricesDoc | null
): Omit<ComputedInvestmentAsset, 'portfolioSharePct'> {
  const investedAmount = Math.max(0, Number(asset.investedAmount) || 0);
  let effectiveValue = Math.max(0, Number(asset.currentValue) || 0);
  let liveUnitPrice: number | undefined;
  let liveUpdatedAt: number | undefined;
  let liveSource: string | undefined;
  let isLiveSynced = false;

  const ticker = asset.tickerCode?.trim().toUpperCase();
  const qty = Number(asset.quantity) || 0;
  if (asset.autoSyncPrice && ticker && qty > 0 && marketDoc?.prices?.[ticker]) {
    const entry = marketDoc.prices[ticker];
    const unitPrice = Number(entry.price) || 0;
    if (unitPrice > 0) {
      const multiplier = (asset.unitLabel || '').toLowerCase() === 'lot' ? 100 : 1;
      effectiveValue = Math.round(qty * multiplier * unitPrice);
      liveUnitPrice = unitPrice;
      liveUpdatedAt = entry.updatedAt || marketDoc.updatedAt;
      liveSource = entry.source;
      isLiveSynced = true;
    }
  }

  const profitLoss = effectiveValue - investedAmount;
  const profitLossPct = investedAmount > 0 ? (profitLoss / investedAmount) * 100 : 0;

  return {
    ...asset,
    investedAmount,
    effectiveValue,
    profitLoss,
    profitLossPct,
    liveUnitPrice,
    liveUpdatedAt,
    liveSource,
    isLiveSynced,
  };
}

export function calculatePortfolioSummary(
  assets: InvestmentAsset[],
  cashBalance: number,
  marketDoc?: MarketPricesDoc | null
): PortfolioSummary {
  const valued = assets.map((a) => computeAssetValuation(a, marketDoc));
  const totalInvested = valued.reduce((s, a) => s + a.investedAmount, 0);
  const totalCurrentValue = valued.reduce((s, a) => s + a.effectiveValue, 0);
  const totalProfitLoss = totalCurrentValue - totalInvested;
  const totalProfitLossPct = totalInvested > 0 ? (totalProfitLoss / totalInvested) * 100 : 0;

  const computedAssets: ComputedInvestmentAsset[] = valued.map((a) => ({
    ...a,
    portfolioSharePct: totalCurrentValue > 0 ? (a.effectiveValue / totalCurrentValue) * 100 : 0,
  }));

  const categories = Object.keys(INVESTMENT_CATEGORY_META) as InvestmentCategory[];
  const byCategory: PortfolioCategoryBreakdown[] = categories
    .map((cat) => {
      const matching = computedAssets.filter((a) => a.category === cat);
      const invested = matching.reduce((s, a) => s + a.investedAmount, 0);
      const currentValue = matching.reduce((s, a) => s + a.effectiveValue, 0);
      return {
        category: cat,
        label: INVESTMENT_CATEGORY_META[cat].label,
        color: INVESTMENT_CATEGORY_META[cat].color,
        invested,
        currentValue,
        sharePct: totalCurrentValue > 0 ? (currentValue / totalCurrentValue) * 100 : 0,
      };
    })
    .filter((b) => b.currentValue > 0 || b.invested > 0);

  return {
    assets: computedAssets,
    totalInvested,
    totalCurrentValue,
    totalProfitLoss,
    totalProfitLossPct,
    cashBalance,
    netWorth: cashBalance + totalCurrentValue,
    byCategory,
  };
}

export interface ProfitLossTrendPoint {
  key: string;
  label: string;
  profitLoss: number;
  currentValue: number;
  invested: number;
  pct: number;
}

export function formatLocalDateKey(epochMs: number): string {
  const dt = new Date(epochMs);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateKeyShortLabel(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const [, month, day] = parts;
  return `${day} ${getMonthName(month).slice(0, 3)}`;
}

export function buildPortfolioSnapshotPayload(
  summary: PortfolioSummary,
  dateKey: string,
  timestamp: number
): PortfolioHistorySnapshot {
  const byCategory: Partial<Record<InvestmentCategory, PortfolioCategorySnapshot>> = {};
  for (const cat of summary.byCategory) {
    byCategory[cat.category] = {
      invested: cat.invested,
      currentValue: cat.currentValue,
      profitLoss: cat.currentValue - cat.invested,
    };
  }
  return {
    dateKey,
    timestamp,
    totalInvested: summary.totalInvested,
    totalCurrentValue: summary.totalCurrentValue,
    profitLoss: summary.totalProfitLoss,
    profitLossPct: Number(summary.totalProfitLossPct.toFixed(2)),
    byCategory,
  };
}

export function buildProfitLossTrendPoints(
  snapshots: PortfolioHistorySnapshot[],
  currentSummary: PortfolioSummary,
  filterCategory: 'all' | InvestmentCategory,
  todayKey: string = formatLocalDateKey(Date.now()),
  maxDays?: number
): ProfitLossTrendPoint[] {
  const byDate = new Map<string, ProfitLossTrendPoint>();

  const sorted = [...snapshots].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  for (const snap of sorted) {
    if (filterCategory === 'all') {
      byDate.set(snap.dateKey, {
        key: snap.dateKey,
        label: formatDateKeyShortLabel(snap.dateKey),
        profitLoss: snap.profitLoss,
        currentValue: snap.totalCurrentValue,
        invested: snap.totalInvested,
        pct: snap.profitLossPct,
      });
    } else {
      const catSnap = snap.byCategory?.[filterCategory];
      if (!catSnap) continue;
      const pct = catSnap.invested > 0 ? (catSnap.profitLoss / catSnap.invested) * 100 : 0;
      byDate.set(snap.dateKey, {
        key: snap.dateKey,
        label: formatDateKeyShortLabel(snap.dateKey),
        profitLoss: catSnap.profitLoss,
        currentValue: catSnap.currentValue,
        invested: catSnap.invested,
        pct,
      });
    }
  }

  const matchingAssets =
    filterCategory === 'all'
      ? currentSummary.assets
      : currentSummary.assets.filter((a) => a.category === filterCategory);

  if (matchingAssets.length > 0) {
    const liveInvested = matchingAssets.reduce((s, a) => s + a.investedAmount, 0);
    const liveCurrent = matchingAssets.reduce((s, a) => s + a.effectiveValue, 0);
    const livePl = liveCurrent - liveInvested;
    const livePct = liveInvested > 0 ? (livePl / liveInvested) * 100 : 0;

    byDate.set(todayKey, {
      key: todayKey,
      label: formatDateKeyShortLabel(todayKey),
      profitLoss: livePl,
      currentValue: liveCurrent,
      invested: liveInvested,
      pct: livePct,
    });
  }

  const points = Array.from(byDate.values()).sort((a, b) => a.key.localeCompare(b.key));
  const sliced =
    maxDays && maxDays > 0 && points.length > maxDays
      ? points.slice(points.length - maxDays)
      : points;

  if (sliced.length === 1 && matchingAssets.length > 0) {
    const earliestEpoch = Math.min(...matchingAssets.map((a) => a.createdAt || Date.now()));
    const earliestKey = formatLocalDateKey(earliestEpoch);
    const baseLabel = earliestKey < sliced[0].key ? formatDateKeyShortLabel(earliestKey) : 'Modal Awal';
    sliced.unshift({
      key: 'baseline',
      label: baseLabel,
      profitLoss: 0,
      currentValue: sliced[0].invested,
      invested: sliced[0].invested,
      pct: 0,
    });
  }

  return sliced;
}

export interface InvestmentActivitySummary {
  items: Array<Transaction & { direction: 'inflow' | 'outflow' }>;
  totalDeposited: number;
  totalLiquidated: number;
  netCashflow: number;
}

export function isInvestmentTransaction(tx: Transaction): boolean {
  if (tx.type === 'transfer' && !tx.toWalletId) {
    return Boolean(tx.description?.startsWith('Investasi ') || tx.toWalletName);
  }
  if (tx.type === 'income') {
    return tx.incomeSourceName === 'Pencairan Investasi' || Boolean(tx.description?.startsWith('Cairkan '));
  }
  return false;
}

export function summarizeInvestmentActivity(transactions: Transaction[]): InvestmentActivitySummary {
  let totalDeposited = 0;
  let totalLiquidated = 0;
  const items: Array<Transaction & { direction: 'inflow' | 'outflow' }> = [];

  const sorted = [...transactions].sort((a, b) => b.date - a.date);
  for (const tx of sorted) {
    if (!isInvestmentTransaction(tx)) continue;
    const amount = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === 'transfer') {
      totalDeposited += amount;
      items.push({ ...tx, direction: 'outflow' });
    } else {
      totalLiquidated += amount;
      items.push({ ...tx, direction: 'inflow' });
    }
  }

  return {
    items,
    totalDeposited,
    totalLiquidated,
    netCashflow: totalDeposited - totalLiquidated,
  };
}

export interface BudgetOverrunCheck {
  budgetItemId: string;
  budgetItemName: string;
  budgetAmount: number;
  realizedBefore: number;
  newAmount: number;
  projectedTotal: number;
  remainingBefore: number;
  overrunAmount: number;
  isOverBudget: boolean;
}

export function evaluateBudgetItemOverrun(
  period: BudgetPeriod | null | undefined,
  transactions: Transaction[],
  budgetItemId: string | undefined,
  newAmount: number,
  excludeTransactionId?: string
): BudgetOverrunCheck | null {
  if (!period || !budgetItemId || !(newAmount > 0)) return null;

  let budgetItemName = '';
  let budgetAmount = 0;
  let found = false;

  const fixedMatch = (period.fixedItems ?? []).find((f) => f.id === budgetItemId);
  if (fixedMatch) {
    found = true;
    budgetItemName = fixedMatch.name;
    budgetAmount = Math.max(0, Number(fixedMatch.fixedAmount) || 0);
  } else {
    const summary = calculateBudgetSummary(period);
    const varMatch = summary.computedVariables.find((v) => v.id === budgetItemId);
    if (varMatch) {
      found = true;
      budgetItemName = varMatch.name;
      budgetAmount = Math.max(0, Number(varMatch.allocatedAmount) || 0);
    }
  }

  if (!found) return null;

  let realizedBefore = 0;
  for (const tx of transactions) {
    if (excludeTransactionId && tx.id === excludeTransactionId) continue;
    if ((tx.type !== 'expense' && tx.type !== 'transfer') || tx.budgetItemId !== budgetItemId) {
      continue;
    }
    realizedBefore += Math.max(0, Number(tx.amount) || 0);
  }

  const remainingBefore = budgetAmount - realizedBefore;
  const projectedTotal = realizedBefore + newAmount;
  const overrunAmount = projectedTotal - budgetAmount;

  return {
    budgetItemId,
    budgetItemName,
    budgetAmount,
    realizedBefore,
    newAmount,
    projectedTotal,
    remainingBefore,
    overrunAmount,
    isOverBudget: overrunAmount > 0,
  };
}

export function formatBudgetOverrunHint(
  check: BudgetOverrunCheck,
  inputAmount: number
): string {
  const fmt = (n: number) => `Rp ${Math.abs(Math.round(n)).toLocaleString('id-ID')}`;
  if (inputAmount > 0 && check.isOverBudget) {
    return `Melebihi budget sebesar ${fmt(check.overrunAmount)} (budget ${fmt(check.budgetAmount)})`;
  }
  return check.remainingBefore >= 0
    ? `Sisa budget: ${fmt(check.remainingBefore)} dari ${fmt(check.budgetAmount)}`
    : `Sudah melebihi budget sebesar ${fmt(Math.abs(check.remainingBefore))}`;
}
