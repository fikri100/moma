import { describe, expect, it } from 'vitest';
import {
  createBudgetPeriodFromTemplate,
  createDefaultBudgetTemplate,
} from '../data/default-seed';
import { Transaction } from '../models/moma.models';
import {
  calculateAnnualRecap,
  calculateBudgetSummary,
  calculateMonthlyTracking,
  ensureMandatorySalary,
} from './budget-calculator';

describe('budget-calculator', () => {
  it('uses Rp 20.000.000 default salary and computes 2-tier allocations accurately', () => {
    const template = createDefaultBudgetTemplate();
    const period = createBudgetPeriodFromTemplate(2026, 12, template, 'uid-1');

    const summary = calculateBudgetSummary(period);

    expect(summary.salaryPlannedAmount).toBe(20000000);
    expect(summary.totalPlannedIncome).toBe(20000000);
    // Fixed: 1.500.000 + 1.200.000 + 275.000 = 2.975.000
    expect(summary.subtotalFixed).toBe(2975000);
    // Remaining: 20.000.000 - 2.975.000 = 17.025.000
    expect(summary.remainingForVariable).toBe(17025000);
    expect(summary.totalVariablePercent).toBe(100);
    expect(summary.isBalanced).toBe(true);
    expect(summary.grandTotalAllocated).toBe(20000000);
    expect(summary.unallocatedDiff).toBe(0);

    // 35% of 17.025.000 = 5.958.750
    const belanja = summary.computedVariables.find((v) => v.id === 'var-belanja-dapur');
    expect(belanja?.allocatedAmount).toBe(5958750);
  });

  it('supports multiple income sources while ensuring mandatory salary stays present', () => {
    const template = createDefaultBudgetTemplate();
    const period = createBudgetPeriodFromTemplate(2026, 12, template, 'uid-1');
    period.incomes.push({
      id: 'inc-bonus',
      name: 'Bonus Akhir Tahun',
      isMandatorySalary: false,
      plannedAmount: 5000000,
    });

    const summary = calculateBudgetSummary(period);
    expect(summary.salaryPlannedAmount).toBe(20000000);
    expect(summary.extraPlannedIncome).toBe(5000000);
    expect(summary.totalPlannedIncome).toBe(25000000);
    expect(summary.remainingForVariable).toBe(22025000);

    const stripped = ensureMandatorySalary({ ...period, incomes: [] });
    expect(stripped.incomes.some((i) => i.isMandatorySalary)).toBe(true);
  });

  it('flags allocation under or over 100%', () => {
    const template = createDefaultBudgetTemplate();
    const period = createBudgetPeriodFromTemplate(2026, 12, template, 'uid-1');
    period.variableItems[0].percentOfRemaining = 30; // total 95%

    const under = calculateBudgetSummary(period);
    expect(under.isBalanced).toBe(false);
    expect(under.allocationStatusText).toContain('5.0% Belum Dialokasikan');

    period.variableItems[0].percentOfRemaining = 40; // total 105%
    const over = calculateBudgetSummary(period);
    expect(over.isBalanced).toBe(false);
    expect(over.allocationStatusText).toContain('Melebihi 100%');
  });

  it('calculates monthly tracking status and annual active-month averages', () => {
    const template = createDefaultBudgetTemplate();
    const period = createBudgetPeriodFromTemplate(2026, 12, template, 'uid-1');

    const txs: Transaction[] = [
      {
        id: 't1',
        type: 'expense',
        date: new Date(2026, 11, 2).getTime(),
        year: 2026,
        month: 12,
        yearMonth: '2026-12',
        amount: 1200000,
        description: 'Kontrakan bulanan',
        budgetItemId: 'fix-kontrakan',
        budgetItemName: 'Kontrakan',
        budgetCategory: 'Wajib & Hunian',
        walletId: 'w1',
        walletName: 'Tunai',
        createdBy: 'uid-1',
        createdByName: 'User',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 't2',
        type: 'expense',
        date: new Date(2026, 10, 5).getTime(),
        year: 2026,
        month: 11,
        yearMonth: '2026-11',
        amount: 1500000,
        description: 'Kontrakan Nov',
        budgetItemId: 'fix-kontrakan',
        budgetItemName: 'Kontrakan',
        budgetCategory: 'Wajib & Hunian',
        walletId: 'w1',
        walletName: 'Tunai',
        createdBy: 'uid-1',
        createdByName: 'User',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const decTracking = calculateMonthlyTracking(
      period,
      txs.filter((t) => t.yearMonth === '2026-12')
    );
    const kontrakan = decTracking.find((r) => r.itemId === 'fix-kontrakan');
    expect(kontrakan?.realizedAmount).toBe(1200000);
    expect(kontrakan?.remainingAmount).toBe(300000);
    expect(kontrakan?.status).toBe('Aman');

    const annual = calculateAnnualRecap(period, txs);
    const annualKontrakan = annual.rows.find((r) => r.itemId === 'fix-kontrakan');
    expect(annualKontrakan?.annualTotal).toBe(2700000);
    expect(annualKontrakan?.activeMonthAverage).toBe(1350000); // average over 2 active months
  });
});
