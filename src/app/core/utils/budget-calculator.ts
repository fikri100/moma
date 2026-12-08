import {
  AnnualGroupRow,
  AnnualRecapRow,
  BudgetCalculationSummary,
  BudgetPeriod,
  ComputedVariableItem,
  GroupProportionSummary,
  IdealHealthStatus,
  TrackingRow,
  TrackingStatus,
  Transaction,
  VariableGroupKey,
} from '../models/moma.models';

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

export function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getMonthName(month: number): string {
  return INDONESIAN_MONTHS[month - 1] ?? '';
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
    if (tx.type !== 'expense' || !tx.budgetItemId) continue;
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
    if (tx.type !== 'expense' || !tx.budgetItemId) continue;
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
        groupKey: 'lifestyle_social',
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
