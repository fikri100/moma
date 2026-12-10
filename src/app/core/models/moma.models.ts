export type WorkspaceRole = 'owner' | 'editor' | 'viewer';
export type WalletCategory = 'cash' | 'bank' | 'ewallet' | 'card';
export type InvestmentCategory =
  | 'stock'
  | 'gold'
  | 'property'
  | 'mutual_fund'
  | 'deposit'
  | 'crypto'
  | 'other';
export type TransactionType = 'expense' | 'income' | 'transfer' | 'adjustment';
export type VariableGroupKey = 'household_transport' | 'lifestyle_social' | 'savings_investment';
export type TrackingStatus = 'Aman' | 'Overbudget' | 'Belum Terpakai' | '-';
export type IdealHealthStatus = 'healthy' | 'warning' | 'danger';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  activeWorkspaceId: string | null;
  workspaceIds: string[];
  createdAt: number;
}

export interface WorkspaceMember {
  displayName: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: number;
}

export interface Workspace {
  id: string;
  name: string;
  type: 'personal' | 'shared';
  ownerId: string;
  memberIds: string[];
  members: Record<string, WorkspaceMember>;
  currency: 'IDR';
  paydayTargetDay?: number; // default 28 (range 1..31)
  createdAt: number;
}

export interface Wallet {
  id: string;
  name: string;
  category: WalletCategory;
  initialBalance: number;
  currentBalance: number;
  icon: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface IncomeSourcePlan {
  id: string;
  name: string;
  isMandatorySalary: boolean;
  plannedAmount: number;
  targetWalletId?: string;
}

export interface FixedBudgetItem {
  id: string;
  category: string;
  name: string;
  description: string;
  fixedAmount: number;
  sortOrder: number;
}

export interface VariableBudgetItem {
  id: string;
  group: VariableGroupKey;
  categoryLabel: string;
  name: string;
  percentOfRemaining: number; // 0 - 100
  sortOrder: number;
}

export interface IdealTargets {
  fixedMaxPct: number;       // <= 30
  householdMinPct: number;   // 35
  householdMaxPct: number;   // 45
  lifestyleMinPct: number;   // 10
  lifestyleMaxPct: number;   // 15
  savingsMinPct: number;     // >= 20
}

export interface BudgetPeriod {
  id: string; // YYYY-MM
  year: number;
  month: number; // 1..12
  cycleStartDate?: number; // epoch ms (00:00:00) mulai siklus aktual
  incomes: IncomeSourcePlan[];
  fixedItems: FixedBudgetItem[];
  variableItems: VariableBudgetItem[];
  idealTargets: IdealTargets;
  updatedAt: number;
  updatedBy: string;
}

export interface BudgetTemplate {
  id: string;
  incomes: IncomeSourcePlan[];
  fixedItems: FixedBudgetItem[];
  variableItems: VariableBudgetItem[];
  idealTargets: IdealTargets;
  updatedAt: number;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  date: number; // epoch ms
  year: number;
  month: number; // 1..12
  yearMonth: string; // YYYY-MM
  amount: number;
  description: string;
  budgetItemId?: string;
  budgetItemName?: string;
  budgetCategory?: string;
  incomeSourceId?: string;
  incomeSourceName?: string;
  isSalaryIncome?: boolean;
  walletId: string;
  walletName: string;
  toWalletId?: string;
  toWalletName?: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceInvite {
  id: string;
  workspaceId: string;
  workspaceName: string;
  inviteeEmail: string;
  role: 'editor' | 'viewer';
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  invitedByName: string;
  createdAt: number;
}

export interface ComputedVariableItem extends VariableBudgetItem {
  allocatedAmount: number;
  percentOfTotalIncome: number;
}

export interface GroupProportionSummary {
  key: 'fixed' | VariableGroupKey;
  label: string;
  amount: number;
  percentOfIncome: number;
  targetLabel: string;
  status: IdealHealthStatus;
}

export interface BudgetCalculationSummary {
  totalPlannedIncome: number;
  salaryPlannedAmount: number;
  extraPlannedIncome: number;
  subtotalFixed: number;
  fixedPercentOfIncome: number;
  remainingForVariable: number;
  remainingPercentOfIncome: number;
  totalVariablePercent: number;
  totalVariableAmount: number;
  grandTotalAllocated: number;
  unallocatedDiff: number;
  isBalanced: boolean;
  allocationStatusText: string;
  computedVariables: ComputedVariableItem[];
  groupSummaries: GroupProportionSummary[];
}

export interface TrackingRow {
  itemId: string;
  category: string;
  name: string;
  groupKey: 'fixed' | VariableGroupKey;
  budgetAmount: number;
  realizedAmount: number;
  remainingAmount: number;
  percentUsed: number;
  status: TrackingStatus;
}

export interface AnnualRecapRow {
  itemId: string;
  category: string;
  name: string;
  groupKey: 'fixed' | VariableGroupKey;
  monthlyAmounts: number[]; // length 12 (index 0 = Jan)
  annualTotal: number;
  activeMonthAverage: number;
}

export interface AnnualGroupRow {
  key: 'fixed' | VariableGroupKey;
  label: string;
  monthlyAmounts: number[];
  annualTotal: number;
  activeMonthAverage: number;
}

export interface InvestmentAsset {
  id: string;
  name: string;
  category: InvestmentCategory;
  institution?: string;
  tickerCode?: string;
  autoSyncPrice?: boolean;
  quantity?: number;
  unitLabel?: string;
  investedAmount: number;
  currentValue: number;
  notes?: string;
  icon: string;
  color: string;
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
}

export interface MarketPriceEntry {
  price: number;
  currency: 'IDR';
  source: string;
  label?: string;
  changePct?: number;
  updatedAt: number;
}

export interface MarketPricesDoc {
  updatedAt: number;
  sessionLabel?: string;
  prices: Record<string, MarketPriceEntry>;
}

export interface ComputedInvestmentAsset extends InvestmentAsset {
  effectiveValue: number;
  profitLoss: number;
  profitLossPct: number;
  portfolioSharePct: number;
  liveUnitPrice?: number;
  liveUpdatedAt?: number;
  liveSource?: string;
  isLiveSynced: boolean;
}

export interface PortfolioCategoryBreakdown {
  category: InvestmentCategory;
  label: string;
  color: string;
  invested: number;
  currentValue: number;
  sharePct: number;
}

export interface PortfolioSummary {
  assets: ComputedInvestmentAsset[];
  totalInvested: number;
  totalCurrentValue: number;
  totalProfitLoss: number;
  totalProfitLossPct: number;
  cashBalance: number;
  netWorth: number;
  byCategory: PortfolioCategoryBreakdown[];
}

export interface PortfolioCategorySnapshot {
  invested: number;
  currentValue: number;
  profitLoss: number;
}

export interface PortfolioHistorySnapshot {
  dateKey: string;
  timestamp: number;
  totalInvested: number;
  totalCurrentValue: number;
  profitLoss: number;
  profitLossPct: number;
  byCategory?: Partial<Record<InvestmentCategory, PortfolioCategorySnapshot>>;
}
