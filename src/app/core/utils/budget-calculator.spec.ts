import { describe, expect, it } from 'vitest';
import {
  createBudgetPeriodFromTemplate,
  createDefaultBudgetTemplate,
} from '../data/default-seed';
import {
  InvestmentAsset,
  MarketPricesDoc,
  PortfolioHistorySnapshot,
  Transaction,
} from '../models/moma.models';
import {
  buildPortfolioSnapshotPayload,
  buildProfitLossTrendPoints,
  calculateAnnualRecap,
  calculateBudgetSummary,
  calculateMonthlyTracking,
  calculatePortfolioSummary,
  ensureMandatorySalary,
  evaluateBudgetItemOverrun,
  formatThousandsId,
  getEffectivePaydayDate,
  parseThousandsId,
  resolveCycleForDate,
  summarizeInvestmentActivity,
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

  it('computes exact payday date without shifting weekend days', () => {
    // 2026-11-28 is Saturday -> stays 2026-11-28 for cycle 2026-12
    const decPayday = getEffectivePaydayDate(2026, 12, 28);
    expect(decPayday.getFullYear()).toBe(2026);
    expect(decPayday.getMonth()).toBe(10); // November (0-based)
    expect(decPayday.getDate()).toBe(28);

    // 2026-12-28 is Monday -> stays 2026-12-28 for cycle 2027-01
    const janPayday = getEffectivePaydayDate(2027, 1, 28);
    expect(janPayday.getFullYear()).toBe(2026);
    expect(janPayday.getMonth()).toBe(11); // December
    expect(janPayday.getDate()).toBe(28);
  });

  it('resolves dates into payday cycles and honors custom early cycleStartDate', () => {
    // Without early custom cycle: Nov 27 (before Nov 28 payday) belongs to 2026-11
    const beforePayday = resolveCycleForDate(new Date(2026, 10, 27, 14, 0), 28);
    expect(beforePayday.id).toBe('2026-11');

    // Nov 28 (payday) and Dec 9 both belong to 2026-12
    expect(resolveCycleForDate(new Date(2026, 10, 28, 9, 0), 28).id).toBe('2026-12');
    expect(resolveCycleForDate(new Date(2026, 11, 9, 9, 0), 28).id).toBe('2026-12');

    // With custom early cycleStartDate = Nov 26: Nov 26 resolves to 2026-12
    const template = createDefaultBudgetTemplate();
    const earlyDec = createBudgetPeriodFromTemplate(
      2026,
      12,
      template,
      'uid-1',
      new Date(2026, 10, 26).getTime()
    );
    const periodsMap = new Map([[earlyDec.id, earlyDec]]);
    const withEarly = resolveCycleForDate(new Date(2026, 10, 26, 14, 0), 28, periodsMap);
    expect(withEarly.id).toBe('2026-12');
  });

  it('counts savings-linked transfers in tracking and annual recap while ignoring regular top-ups', () => {
    const template = createDefaultBudgetTemplate();
    const period = createBudgetPeriodFromTemplate(2026, 12, template, 'uid-1');

    const txs: Transaction[] = [
      {
        id: 'trf-savings',
        type: 'transfer',
        date: new Date(2026, 11, 2).getTime(),
        year: 2026,
        month: 12,
        yearMonth: '2026-12',
        amount: 2000000,
        description: 'Dana Darurat Keluarga (BNI → BCA)',
        budgetItemId: 'var-dana-darurat',
        budgetItemName: 'Dana Darurat Keluarga',
        budgetCategory: 'Tabungan & Investasi',
        walletId: 'w-bni',
        walletName: 'BNI (Gaji)',
        toWalletId: 'w-bca',
        toWalletName: 'BCA (Tabungan)',
        createdBy: 'uid-1',
        createdByName: 'User',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'trf-topup',
        type: 'transfer',
        date: new Date(2026, 11, 3).getTime(),
        year: 2026,
        month: 12,
        yearMonth: '2026-12',
        amount: 500000,
        description: 'Transfer BNI → GoPay',
        walletId: 'w-bni',
        walletName: 'BNI (Gaji)',
        toWalletId: 'w-gopay',
        toWalletName: 'GoPay',
        createdBy: 'uid-1',
        createdByName: 'User',
        createdAt: 2,
        updatedAt: 2,
      },
    ];

    const tracking = calculateMonthlyTracking(period, txs);
    const danaDarurat = tracking.find((r) => r.itemId === 'var-dana-darurat');
    expect(danaDarurat?.realizedAmount).toBe(2000000);
    expect(danaDarurat?.status).toBe('Aman');

    const annual = calculateAnnualRecap(period, txs);
    const annualSavings = annual.groupRows.find((g) => g.key === 'savings_investment');
    expect(annualSavings?.annualTotal).toBe(2000000);
    expect(annual.annualGrandTotal).toBe(2000000);
  });

  it('computes portfolio valuation with live market prices, manual fallback, and net worth', () => {
    const assets: InvestmentAsset[] = [
      {
        id: 'inv-bbca',
        name: 'BBCA',
        category: 'stock',
        tickerCode: 'BBCA.JK',
        autoSyncPrice: true,
        quantity: 2,
        unitLabel: 'lot',
        investedAmount: 1800000,
        currentValue: 1800000,
        icon: 'candlestick_chart',
        color: '#2563eb',
        createdAt: 1,
        updatedAt: 1,
        updatedBy: 'uid-1',
      },
      {
        id: 'inv-emas',
        name: 'Emas Antam',
        category: 'gold',
        tickerCode: 'GOLD_ANTAM',
        autoSyncPrice: true,
        quantity: 5,
        unitLabel: 'gram',
        investedAmount: 7000000,
        currentValue: 7200000,
        icon: 'workspace_premium',
        color: '#d97706',
        createdAt: 2,
        updatedAt: 2,
        updatedBy: 'uid-1',
      },
      {
        id: 'inv-tanah',
        name: 'Tanah Kavling',
        category: 'property',
        investedAmount: 100000000,
        currentValue: 115000000,
        icon: 'landscape',
        color: '#16a34a',
        createdAt: 3,
        updatedAt: 3,
        updatedBy: 'uid-1',
      },
    ];

    const marketDoc: MarketPricesDoc = {
      updatedAt: 10,
      sessionLabel: 'Pagi',
      prices: {
        'BBCA.JK': { price: 10000, currency: 'IDR', source: 'Yahoo', updatedAt: 10 },
        GOLD_ANTAM: { price: 1500000, currency: 'IDR', source: 'Antam', updatedAt: 10 },
      },
    };

    const summary = calculatePortfolioSummary(assets, 5000000, marketDoc);
    const bbca = summary.assets.find((a) => a.id === 'inv-bbca');
    const emas = summary.assets.find((a) => a.id === 'inv-emas');
    const tanah = summary.assets.find((a) => a.id === 'inv-tanah');

    expect(bbca?.isLiveSynced).toBe(true);
    expect(bbca?.effectiveValue).toBe(2000000); // 2 lot * 100 * 10.000
    expect(emas?.effectiveValue).toBe(7500000); // 5 gram * 1.500.000
    expect(tanah?.isLiveSynced).toBe(false);
    expect(tanah?.effectiveValue).toBe(115000000);

    expect(summary.totalInvested).toBe(108800000);
    expect(summary.totalCurrentValue).toBe(124500000);
    expect(summary.totalProfitLoss).toBe(15700000);
    expect(summary.netWorth).toBe(129500000);
    expect(summary.byCategory.length).toBe(3);
  });

  it('formats and parses Indonesian thousands inputs cleanly', () => {
    expect(formatThousandsId(1500000)).toBe('1.500.000');
    expect(formatThousandsId(0)).toBe('');
    expect(parseThousandsId('2.750.000')).toEqual({ value: 2750000, text: '2.750.000' });
    expect(parseThousandsId('-50.000', true)).toEqual({ value: -50000, text: '-50.000' });
  });

  it('builds profit/loss trend points from snapshots, live summary, and category filter', () => {
    const assets: InvestmentAsset[] = [
      {
        id: 'inv-1',
        name: 'BBCA',
        category: 'stock',
        investedAmount: 5000000,
        currentValue: 5600000,
        icon: 'candlestick_chart',
        color: '#2563eb',
        createdAt: Date.UTC(2026, 11, 10),
        updatedAt: Date.UTC(2026, 11, 10),
        updatedBy: 'uid-1',
      },
      {
        id: 'inv-2',
        name: 'Antam',
        category: 'gold',
        investedAmount: 2000000,
        currentValue: 1850000,
        icon: 'workspace_premium',
        color: '#d97706',
        createdAt: Date.UTC(2026, 11, 10),
        updatedAt: Date.UTC(2026, 11, 10),
        updatedBy: 'uid-1',
      },
    ];
    const summary = calculatePortfolioSummary(assets, 0, null);
    const todaySnap = buildPortfolioSnapshotPayload(summary, '2026-12-10', Date.UTC(2026, 11, 10));
    expect(todaySnap.profitLoss).toBe(450000);
    expect(todaySnap.byCategory?.['gold']?.profitLoss).toBe(-150000);

    // Day-1 single snapshot prepends baseline point at Rp 0
    const day1 = buildProfitLossTrendPoints([], summary, 'all', '2026-12-10');
    expect(day1.length).toBe(2);
    expect(day1[0].profitLoss).toBe(0);
    expect(day1[1].profitLoss).toBe(450000);

    // Multi-day snapshots sort ascending and filter by category
    const history: PortfolioHistorySnapshot[] = [
      {
        dateKey: '2026-12-08',
        timestamp: Date.UTC(2026, 11, 8),
        totalInvested: 7000000,
        totalCurrentValue: 6900000,
        profitLoss: -100000,
        profitLossPct: -1.43,
        byCategory: {
          stock: { invested: 5000000, currentValue: 4950000, profitLoss: -50000 },
          gold: { invested: 2000000, currentValue: 1950000, profitLoss: -50000 },
        },
      },
      {
        dateKey: '2026-12-09',
        timestamp: Date.UTC(2026, 11, 9),
        totalInvested: 7000000,
        totalCurrentValue: 7200000,
        profitLoss: 200000,
        profitLossPct: 2.86,
        byCategory: {
          stock: { invested: 5000000, currentValue: 5300000, profitLoss: 300000 },
          gold: { invested: 2000000, currentValue: 1900000, profitLoss: -100000 },
        },
      },
    ];

    const multiAll = buildProfitLossTrendPoints(history, summary, 'all', '2026-12-10');
    expect(multiAll.map((p) => p.profitLoss)).toEqual([-100000, 200000, 450000]);

    const multiGold = buildProfitLossTrendPoints(history, summary, 'gold', '2026-12-10');
    expect(multiGold.map((p) => p.profitLoss)).toEqual([-50000, -100000, -150000]);

    const limited = buildProfitLossTrendPoints(history, summary, 'all', '2026-12-10', 2);
    expect(limited.map((p) => p.profitLoss)).toEqual([200000, 450000]);
  });

  it('summarizes monthly investment deposits and liquidations cleanly', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        type: 'transfer',
        date: 200,
        year: 2026,
        month: 12,
        yearMonth: '2026-12',
        amount: 2500000,
        description: 'Investasi Emas Antam',
        walletId: 'w1',
        walletName: 'BCA',
        toWalletName: 'Emas Antam',
        createdBy: 'u1',
        createdByName: 'Nabil',
        createdAt: 200,
        updatedAt: 200,
      },
      {
        id: 't2',
        type: 'transfer',
        date: 150,
        year: 2026,
        month: 12,
        yearMonth: '2026-12',
        amount: 500000,
        description: 'Top up Gopay',
        walletId: 'w1',
        walletName: 'BCA',
        toWalletId: 'w2',
        toWalletName: 'Gopay',
        createdBy: 'u1',
        createdByName: 'Nabil',
        createdAt: 150,
        updatedAt: 150,
      },
      {
        id: 't3',
        type: 'income',
        date: 300,
        year: 2026,
        month: 12,
        yearMonth: '2026-12',
        amount: 1000000,
        description: 'Cairkan BBCA',
        incomeSourceName: 'Pencairan Investasi',
        walletId: 'w1',
        walletName: 'BCA',
        createdBy: 'u1',
        createdByName: 'Nabil',
        createdAt: 300,
        updatedAt: 300,
      },
    ];

    const res = summarizeInvestmentActivity(txs);
    expect(res.items.length).toBe(2);
    expect(res.items.map((i) => i.id)).toEqual(['t3', 't1']);
    expect(res.totalDeposited).toBe(2500000);
    expect(res.totalLiquidated).toBe(1000000);
    expect(res.netCashflow).toBe(1500000);
  });

  it('detects budget overrun for new and edited transactions cleanly', () => {
    const template = createDefaultBudgetTemplate();
    const period = createBudgetPeriodFromTemplate(2026, 12, template, 'uid-1');
    const fixedItem = period.fixedItems[0]; // Contraction / Contrakan etc., has fixedAmount > 0
    const budgetAmt = fixedItem.fixedAmount;

    const existingTx: Transaction = {
      id: 'tx-prev',
      type: 'expense',
      date: 100,
      year: 2026,
      month: 12,
      yearMonth: '2026-12',
      amount: Math.round(budgetAmt * 0.6),
      description: fixedItem.name,
      budgetItemId: fixedItem.id,
      walletId: 'w1',
      walletName: 'Tunai',
      createdBy: 'u1',
      createdByName: 'Nabil',
      createdAt: 100,
      updatedAt: 100,
    };

    const within = evaluateBudgetItemOverrun(period, [existingTx], fixedItem.id, Math.round(budgetAmt * 0.3));
    expect(within?.isOverBudget).toBe(false);

    const over = evaluateBudgetItemOverrun(period, [existingTx], fixedItem.id, Math.round(budgetAmt * 0.5));
    expect(over?.isOverBudget).toBe(true);
    expect(over?.overrunAmount).toBe(Math.round(budgetAmt * 0.6) + Math.round(budgetAmt * 0.5) - budgetAmt);

    // Editing the existing tx should exclude its prior amount
    const editSafe = evaluateBudgetItemOverrun(period, [existingTx], fixedItem.id, budgetAmt, 'tx-prev');
    expect(editSafe?.isOverBudget).toBe(false);
    expect(editSafe?.realizedBefore).toBe(0);
  });
});
