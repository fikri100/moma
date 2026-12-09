import {
  BudgetPeriod,
  BudgetTemplate,
  FixedBudgetItem,
  IdealTargets,
  IncomeSourcePlan,
  VariableBudgetItem,
  Wallet,
} from '../models/moma.models';
import { formatYearMonth } from '../utils/budget-calculator';

export const DEFAULT_IDEAL_TARGETS: IdealTargets = {
  fixedMaxPct: 30,
  householdMinPct: 35,
  householdMaxPct: 45,
  lifestyleMinPct: 10,
  lifestyleMaxPct: 15,
  savingsMinPct: 20,
};

export function createDefaultIncomes(): IncomeSourcePlan[] {
  return [
    {
      id: 'inc-salary',
      name: 'Gaji',
      isMandatorySalary: true,
      plannedAmount: 20000000,
    },
  ];
}

export function createDefaultFixedItems(): FixedBudgetItem[] {
  return [
    {
      id: 'fix-kontrakan',
      category: 'Wajib & Hunian',
      name: 'Kontrakan',
      description: 'Sewa rumah bulanan',
      fixedAmount: 1500000,
      sortOrder: 1,
    },
    {
      id: 'fix-terapi',
      category: 'Wajib & Anak',
      name: 'Terapi Anak',
      description: 'Biaya terapi rutin',
      fixedAmount: 1200000,
      sortOrder: 2,
    },
    {
      id: 'fix-bimba',
      category: 'Wajib & Anak',
      name: 'biMBA',
      description: 'SPP bulanan biMBA',
      fixedAmount: 275000,
      sortOrder: 3,
    },
    {
      id: 'fix-tambahan-1',
      category: 'Wajib Lainnya',
      name: 'Pos Wajib Tambahan 1',
      description: 'Opsional (mis. cicilan/ortu)',
      fixedAmount: 0,
      sortOrder: 4,
    },
    {
      id: 'fix-tambahan-2',
      category: 'Wajib Lainnya',
      name: 'Pos Wajib Tambahan 2',
      description: 'Opsional (mis. asuransi)',
      fixedAmount: 0,
      sortOrder: 5,
    },
  ];
}

export function createDefaultVariableItems(): VariableBudgetItem[] {
  return [
    {
      id: 'var-belanja-dapur',
      group: 'household_transport',
      categoryLabel: 'Rumah Tangga & Transport',
      name: 'Belanja Bulanan & Dapur',
      percentOfRemaining: 35,
      sortOrder: 1,
    },
    {
      id: 'var-listrik-internet',
      group: 'household_transport',
      categoryLabel: 'Rumah Tangga & Transport',
      name: 'Listrik, Air & Internet',
      percentOfRemaining: 9,
      sortOrder: 2,
    },
    {
      id: 'var-transport',
      group: 'household_transport',
      categoryLabel: 'Rumah Tangga & Transport',
      name: 'Transportasi / Service Kendaraan',
      percentOfRemaining: 9,
      sortOrder: 3,
    },
    {
      id: 'var-harian-anak',
      group: 'household_transport',
      categoryLabel: 'Rumah Tangga & Transport',
      name: 'Kebutuhan Harian Anak (Susu, dll.)',
      percentOfRemaining: 6,
      sortOrder: 4,
    },
    {
      id: 'var-hiburan',
      group: 'lifestyle_social',
      categoryLabel: 'Gaya Hidup & Sosial',
      name: 'Makan di Luar & Hiburan',
      percentOfRemaining: 6,
      sortOrder: 5,
    },
    {
      id: 'var-sosial',
      group: 'lifestyle_social',
      categoryLabel: 'Gaya Hidup & Sosial',
      name: 'Zakat, Sedekah & Sosial',
      percentOfRemaining: 4,
      sortOrder: 6,
    },
    {
      id: 'var-pribadi',
      group: 'lifestyle_social',
      categoryLabel: 'Gaya Hidup & Sosial',
      name: 'Belanja Pribadi & Lain-lain',
      percentOfRemaining: 4,
      sortOrder: 7,
    },
    {
      id: 'var-dana-darurat',
      group: 'savings_investment',
      categoryLabel: 'Tabungan & Investasi',
      name: 'Dana Darurat Keluarga',
      percentOfRemaining: 14,
      sortOrder: 8,
    },
    {
      id: 'var-sinking-fund',
      group: 'savings_investment',
      categoryLabel: 'Tabungan & Investasi',
      name: 'Sinking Fund (Pajak, Sekolah, dll.)',
      percentOfRemaining: 5,
      sortOrder: 9,
    },
    {
      id: 'var-investasi',
      group: 'savings_investment',
      categoryLabel: 'Tabungan & Investasi',
      name: 'Tabungan / Investasi Jangka Panjang',
      percentOfRemaining: 8,
      sortOrder: 10,
    },
  ];
}

export function createDefaultBudgetTemplate(): BudgetTemplate {
  return {
    id: 'default',
    incomes: createDefaultIncomes(),
    fixedItems: createDefaultFixedItems(),
    variableItems: createDefaultVariableItems(),
    idealTargets: { ...DEFAULT_IDEAL_TARGETS },
    updatedAt: Date.now(),
  };
}

export function createBudgetPeriodFromTemplate(
  year: number,
  month: number,
  template: BudgetTemplate,
  updatedBy: string,
  cycleStartDate?: number
): BudgetPeriod {
  return {
    id: formatYearMonth(year, month),
    year,
    month,
    ...(cycleStartDate ? { cycleStartDate } : {}),
    incomes: template.incomes.map((i) => ({ ...i })),
    fixedItems: template.fixedItems.map((f) => ({ ...f })),
    variableItems: template.variableItems.map((v) => ({ ...v })),
    idealTargets: { ...template.idealTargets },
    updatedAt: Date.now(),
    updatedBy,
  };
}

export function createDefaultWallets(): Omit<Wallet, 'id'>[] {
  const now = Date.now();
  return [
    {
      name: 'BNI (Gaji)',
      category: 'bank',
      initialBalance: 0,
      currentBalance: 0,
      icon: 'account_balance',
      color: '#ea580c',
      isActive: true,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      name: 'BCA (Tabungan)',
      category: 'bank',
      initialBalance: 0,
      currentBalance: 0,
      icon: 'account_balance',
      color: '#2563eb',
      isActive: true,
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      name: 'GoPay',
      category: 'ewallet',
      initialBalance: 0,
      currentBalance: 0,
      icon: 'qr_code_2',
      color: '#0d9488',
      isActive: true,
      sortOrder: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      name: 'ShopeePay',
      category: 'ewallet',
      initialBalance: 0,
      currentBalance: 0,
      icon: 'qr_code_2',
      color: '#e0533c',
      isActive: true,
      sortOrder: 4,
      createdAt: now,
      updatedAt: now,
    },
    {
      name: 'OVO',
      category: 'ewallet',
      initialBalance: 0,
      currentBalance: 0,
      icon: 'qr_code_2',
      color: '#9333ea',
      isActive: true,
      sortOrder: 5,
      createdAt: now,
      updatedAt: now,
    },
    {
      name: 'Tunai',
      category: 'cash',
      initialBalance: 0,
      currentBalance: 0,
      icon: 'payments',
      color: '#16a34a',
      isActive: true,
      sortOrder: 6,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
