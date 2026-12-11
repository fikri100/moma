import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import {
  InvestmentAsset,
  InvestmentCategory,
  VariableBudgetItem,
  Wallet,
} from '../../core/models/moma.models';
import { BudgetService } from '../../core/services/budget.service';
import {
  InvestmentService,
  MutualFundCatalogItem,
} from '../../core/services/investment.service';
import { TransactionService } from '../../core/services/transaction.service';
import { WalletService } from '../../core/services/wallet.service';
import {
  BudgetOverrunCheck,
  INVESTMENT_CATEGORY_META,
  formatBudgetOverrunHint,
  formatThousandsId,
  parseThousandsId,
} from '../../core/utils/budget-calculator';
import { ConfirmService } from '../services/confirm.service';
import { ToastService } from '../services/toast.service';

export type InvestmentDialogMode = 'add' | 'edit' | 'topup' | 'liquidate';

export interface InvestmentDialogData {
  mode: InvestmentDialogMode;
  asset?: InvestmentAsset;
}

const TICKER_PRESETS: Partial<Record<InvestmentCategory, string[]>> = {
  gold: ['GOLD_ANTAM', 'XAU_IDR'],
  stock: ['BBCA.JK', 'BBRI.JK', 'BMRI.JK', 'TLKM.JK'],
  crypto: ['BTC', 'ETH', 'SOL', 'USDT', 'BNB', 'XRP'],
};

@Component({
  selector: 'app-investment-dialog',
  standalone: false,
  template: `
    <div class="dialog-title-bar" mat-dialog-title>
      <span class="dialog-title-text">{{ dialogTitle }}</span>
      <button
        type="button"
        mat-icon-button
        mat-dialog-close
        class="dialog-close-btn"
        [disabled]="saving()"
        aria-label="Tutup popup"
      >
        <mat-icon>close</mat-icon>
      </button>
    </div>

    <mat-dialog-content>
      <!-- ADD / EDIT -->
      <div class="inv-form" *ngIf="data.mode === 'add' || data.mode === 'edit'">
        <!-- Category Pill Chips -->
        <div class="pill-chip-row cat-chip-row">
          <button
            type="button"
            class="pill-chip"
            *ngFor="let c of categories"
            [class.active]="category === c.key"
            (click)="selectCategory(c.key)"
          >
            {{ c.label }}
          </button>
        </div>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nama Aset *</mat-label>
          <input
            matInput
            [(ngModel)]="name"
            placeholder="Mis. BBCA / Emas Antam / Tanah Bekasi"
            autofocus
          />
          <mat-hint *ngIf="tried() && !name.trim()" class="field-err">
            Nama aset wajib diisi.
          </mat-hint>
        </mat-form-field>

        <div [class.two-cols]="supportsUnits">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" *ngIf="supportsUnits">
            <mat-label>Jumlah</mat-label>
            <input
              matInput
              type="number"
              step="0.01"
              inputmode="decimal"
              class="text-right mono-num"
              [(ngModel)]="quantity"
            />
            <span matTextSuffix class="unit-suffix">{{ unitLabel || 'unit' }}</span>
          </mat-form-field>

          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Total Modal (Rp) *</mat-label>
            <input
              matInput
              type="text"
              inputmode="numeric"
              class="text-right mono-num"
              placeholder="0"
              [ngModel]="investedText"
              (ngModelChange)="onInvestedChange($event)"
            />
          </mat-form-field>
        </div>

        <!-- Wallet Deduction Card -->
        <div class="option-card" *ngIf="data.mode === 'add' && wallets().length > 0">
          <mat-checkbox [(ngModel)]="deductWallet">
            Potong saldo dompet &amp; catat ke transaksi
          </mat-checkbox>

          <div class="option-body" *ngIf="deductWallet">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Sumber Dana Dompet</mat-label>
              <mat-select [(ngModel)]="selectedWalletId">
                <mat-option *ngFor="let w of wallets()" [value]="w.id">
                  {{ w.name }} ({{ w.currentBalance | rupiah }})
                </mat-option>
              </mat-select>
              <mat-hint *ngIf="isWalletBalanceInsufficient(investedAmount)" class="field-warn">
                Saldo dompet terpilih kurang dari nominal modal (saldo akan minus).
              </mat-hint>
            </mat-form-field>

            <mat-form-field
              appearance="outline"
              subscriptSizing="dynamic"
              *ngIf="savingsOptions.length > 0"
            >
              <mat-label>Pos Tabungan / Investasi (Opsional)</mat-label>
              <mat-select [(ngModel)]="selectedBudgetItemId">
                <mat-option value="">Tanpa kaitkan pos budget</mat-option>
                <mat-option *ngFor="let s of savingsOptions" [value]="s.id">
                  {{ s.name }}
                </mat-option>
              </mat-select>
              <mat-hint
                *ngIf="liveBudgetCheck(investedAmount) as check"
                [class.field-warn]="(investedAmount > 0 && check.isOverBudget) || check.remainingBefore < 0"
              >
                {{ formatBudgetHint(check, investedAmount) }}
              </mat-hint>
            </mat-form-field>
          </div>
        </div>

        <!-- Collapsible Detail & Market Sync -->
        <div class="option-card">
          <button
            type="button"
            class="adv-toggle"
            (click)="showAdvanced.set(!showAdvanced())"
            [attr.aria-expanded]="showAdvanced()"
          >
            <div class="adv-left">
              <strong>Detail &amp; Pantau Harga Otomatis</strong>
              <span class="adv-sub">
                {{ autoSyncPrice && tickerCode ? 'Ticker: ' + tickerCode : 'Nilai saat ini, platform, & catatan' }}
              </span>
            </div>
            <mat-icon>{{ showAdvanced() ? 'expand_less' : 'expand_more' }}</mat-icon>
          </button>

          <div class="option-body" *ngIf="showAdvanced()">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Nilai Saat Ini (Rp)</mat-label>
              <input
                matInput
                type="text"
                inputmode="numeric"
                class="text-right mono-num"
                placeholder="0"
                [ngModel]="currentText"
                (ngModelChange)="onCurrentChange($event)"
              />
            </mat-form-field>

            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Platform / Lokasi (Opsional)</mat-label>
              <input matInput [(ngModel)]="institution" placeholder="Mis. Stockbit / Antam / SHM" />
            </mat-form-field>

            <ng-container *ngIf="supportsAutoPrice">
              <mat-checkbox [(ngModel)]="autoSyncPrice" (ngModelChange)="onAutoSyncToggle($event)">
                Pantau harga pasar otomatis
              </mat-checkbox>

              <ng-container *ngIf="autoSyncPrice">
                <ng-container *ngIf="category === 'mutual_fund'">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>Cari Produk Reksadana</mat-label>
                    <input
                      matInput
                      [ngModel]="fundSearchQuery()"
                      (ngModelChange)="onFundSearch($event)"
                      placeholder="Ketik nama produk, mis. Sucorinvest / Mandiri"
                    />
                  </mat-form-field>

                  <div class="fund-status-note" *ngIf="loadingFunds()">Memuat daftar reksadana...</div>
                  <div class="fund-status-note" *ngIf="fundLoadFailed()">
                    Pencarian reksadana sedang tidak tersedia; isi kode ticker manual.
                  </div>

                  <div class="fund-results" *ngIf="filteredFunds().length > 0">
                    <button
                      type="button"
                      class="fund-option"
                      *ngFor="let f of filteredFunds()"
                      (click)="selectMutualFund(f)"
                    >
                      <div class="fund-opt-main">
                        <strong>{{ f.name }}</strong>
                        <span>{{ f.type }} · {{ f.manager }}</span>
                      </div>
                      <span class="fund-opt-nav mono-num">Rp {{ f.nav | number: '1.0-2' }}</span>
                    </button>
                  </div>
                </ng-container>

                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>Kode Ticker / Simbol Pasar</mat-label>
                  <input matInput [(ngModel)]="tickerCode" [placeholder]="tickerPlaceholder" />
                </mat-form-field>

                <div class="preset-row" *ngIf="presetTickers.length > 0">
                  <button
                    type="button"
                    class="preset-chip"
                    *ngFor="let t of presetTickers"
                    [class.selected]="tickerCode.toUpperCase() === t"
                    (click)="applyTickerPreset(t)"
                  >
                    {{ t }}
                  </button>
                </div>
              </ng-container>
            </ng-container>

            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Catatan (Opsional)</mat-label>
              <input matInput [(ngModel)]="notes" placeholder="Catatan singkat aset" />
            </mat-form-field>
          </div>
        </div>
      </div>

      <!-- TOP UP -->
      <div class="inv-form" *ngIf="data.mode === 'topup'">
        <p class="mode-sub">
          Menambah modal ke aset <strong>{{ data.asset?.name }}</strong>.
        </p>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nominal Top-Up (Rp) *</mat-label>
          <input
            matInput
            type="text"
            inputmode="numeric"
            class="text-right mono-num"
            placeholder="0"
            [ngModel]="topUpAmountText"
            (ngModelChange)="onTopUpChange($event)"
            autofocus
          />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic" *ngIf="supportsUnits">
          <mat-label>Tambah Jumlah</mat-label>
          <input
            matInput
            type="number"
            step="0.01"
            inputmode="decimal"
            class="text-right mono-num"
            [(ngModel)]="topUpQty"
          />
          <span matTextSuffix class="unit-suffix">{{ data.asset?.unitLabel || 'unit' }}</span>
        </mat-form-field>

        <div class="option-card" *ngIf="wallets().length > 0">
          <mat-checkbox [(ngModel)]="deductWallet">
            Potong saldo dompet &amp; catat ke transaksi
          </mat-checkbox>

          <div class="option-body" *ngIf="deductWallet">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Sumber Dana Dompet</mat-label>
              <mat-select [(ngModel)]="selectedWalletId">
                <mat-option *ngFor="let w of wallets()" [value]="w.id">
                  {{ w.name }} ({{ w.currentBalance | rupiah }})
                </mat-option>
              </mat-select>
              <mat-hint *ngIf="isWalletBalanceInsufficient(topUpAmount)" class="field-warn">
                Saldo dompet terpilih kurang dari nominal top-up (saldo akan minus).
              </mat-hint>
            </mat-form-field>

            <mat-form-field
              appearance="outline"
              subscriptSizing="dynamic"
              *ngIf="savingsOptions.length > 0"
            >
              <mat-label>Pos Tabungan / Investasi (Opsional)</mat-label>
              <mat-select [(ngModel)]="selectedBudgetItemId">
                <mat-option value="">Tanpa kaitkan pos budget</mat-option>
                <mat-option *ngFor="let s of savingsOptions" [value]="s.id">
                  {{ s.name }}
                </mat-option>
              </mat-select>
              <mat-hint
                *ngIf="liveBudgetCheck(topUpAmount) as check"
                [class.field-warn]="(topUpAmount > 0 && check.isOverBudget) || check.remainingBefore < 0"
              >
                {{ formatBudgetHint(check, topUpAmount) }}
              </mat-hint>
            </mat-form-field>
          </div>
        </div>
      </div>

      <!-- LIQUIDATE / CAIRKAN -->
      <div class="inv-form" *ngIf="data.mode === 'liquidate'">
        <p class="mode-sub">
          Mencairkan <strong>{{ data.asset?.name }}</strong> menjadi saldo masuk ke dompet.
        </p>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nominal Cair Masuk Dompet (Rp) *</mat-label>
          <input
            matInput
            type="text"
            inputmode="numeric"
            class="text-right mono-num"
            placeholder="0"
            [ngModel]="liquidateAmountText"
            (ngModelChange)="onLiquidateChange($event)"
            autofocus
          />
        </mat-form-field>

        <mat-checkbox [(ngModel)]="sellAll">
          Cairkan seluruh aset (hapus dari portofolio)
        </mat-checkbox>

        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          *ngIf="!sellAll && supportsUnits"
        >
          <mat-label>Jumlah Dijual</mat-label>
          <input
            matInput
            type="number"
            step="0.01"
            inputmode="decimal"
            class="text-right mono-num"
            [(ngModel)]="soldQty"
          />
          <span matTextSuffix class="unit-suffix">{{ data.asset?.unitLabel || 'unit' }}</span>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Masuk ke Dompet *</mat-label>
          <mat-select [(ngModel)]="selectedWalletId">
            <mat-option *ngFor="let w of wallets()" [value]="w.id">
              {{ w.name }} ({{ w.currentBalance | rupiah }})
            </mat-option>
          </mat-select>
        </mat-form-field>
      </div>
    </mat-dialog-content>

    <div class="moma-dialog-actions-pair" mat-dialog-actions>
      <button
        mat-stroked-button
        class="moma-dialog-pill-btn"
        mat-dialog-close
        [disabled]="saving()"
      >
        Batal
      </button>
      <button
        mat-flat-button
        color="primary"
        class="moma-dialog-pill-btn"
        (click)="submit()"
        [disabled]="saving() || !canSubmit"
      >
        {{ saving() ? 'Menyimpan...' : submitLabel }}
      </button>
    </div>
  `,
  styles: [
    `
      .dialog-title-bar {
        display: flex !important;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .dialog-title-text {
        min-width: 0;
        flex: 1;
      }
      .dialog-close-btn {
        width: 34px !important;
        height: 34px !important;
        padding: 0 !important;
        border-radius: 30% !important;
        background: #f3efe7;
        color: #141413;
        flex-shrink: 0;
        display: inline-flex !important;
        align-items: center;
        justify-content: center;
        mat-icon {
          font-size: 19px;
          width: 19px;
          height: 19px;
        }
      }
      .inv-form {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-top: 2px;

        mat-form-field {
          width: 100%;
        }
      }
      .cat-chip-row {
        margin-bottom: 2px;
      }
      .two-cols {
        display: grid;
        grid-template-columns: 0.9fr 1.1fr;
        gap: 10px;
      }
      .unit-suffix {
        font-size: 0.78rem;
        font-weight: 700;
        color: #78716c;
        margin-left: 6px;
      }
      .option-card {
        padding: 10px 12px;
        border-radius: 16px;
        background: #f8f6f2;
        border: 1px solid rgba(20, 20, 19, 0.08);
        display: flex;
        flex-direction: column;
      }
      .option-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin-top: 10px;
      }
      .adv-toggle {
        width: 100%;
        border: none;
        background: transparent;
        padding: 2px 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        text-align: left;
        font: inherit;
        cursor: pointer;

        mat-icon {
          color: #78716c;
          flex-shrink: 0;
        }
      }
      .adv-left {
        display: flex;
        flex-direction: column;
        gap: 1px;
        min-width: 0;

        strong {
          font-size: 0.84rem;
          color: #141413;
        }

        .adv-sub {
          font-size: 0.72rem;
          color: #78716c;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
      .preset-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .preset-chip {
        border: 1px solid rgba(20, 20, 19, 0.14);
        background: #ffffff;
        color: #141413;
        border-radius: 999px;
        padding: 5px 11px;
        font: inherit;
        font-size: 0.72rem;
        font-weight: 700;
        cursor: pointer;

        &.selected {
          background: #141413;
          color: #ffffff;
          border-color: #141413;
        }
      }
      .fund-status-note {
        font-size: 0.72rem;
        color: #78716c;
      }
      .fund-results {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 190px;
        overflow-y: auto;
      }
      .fund-option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 12px;
        border: 1px solid rgba(20, 20, 19, 0.08);
        background: #ffffff;
        text-align: left;
        font: inherit;
        cursor: pointer;

        &:hover {
          background: #f3efe7;
        }
      }
      .fund-opt-main {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;

        strong {
          font-size: 0.76rem;
          color: #141413;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        span {
          font-size: 0.68rem;
          color: #78716c;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
      .fund-opt-nav {
        flex-shrink: 0;
        font-size: 0.72rem;
        font-weight: 700;
        color: #15803d;
      }
      .mode-sub {
        margin: 0;
        font-size: 0.84rem;
        color: #57534e;
      }
      .text-right {
        text-align: right;
      }
      .field-err {
        color: #dc2626;
        font-size: 0.72rem;
        font-weight: 600;
      }
      .field-warn {
        color: #b45309;
        font-size: 0.72rem;
        font-weight: 600;
      }
    `,
  ],
})
export class InvestmentDialogComponent {
  readonly data = inject<InvestmentDialogData>(MAT_DIALOG_DATA);
  private readonly invService = inject(InvestmentService);
  private readonly walletService = inject(WalletService);
  private readonly budgetService = inject(BudgetService);
  private readonly txService = inject(TransactionService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly dialogRef = inject(MatDialogRef<InvestmentDialogComponent>);

  readonly wallets = this.walletService.activeWallets;
  readonly saving = signal(false);
  readonly tried = signal(false);
  readonly showAdvanced = signal(this.data.mode === 'edit');
  readonly fundSearchQuery = signal('');
  readonly loadingFunds = signal(false);
  readonly fundLoadFailed = signal(false);
  readonly allFunds = signal<MutualFundCatalogItem[]>([]);
  readonly filteredFunds = signal<MutualFundCatalogItem[]>([]);

  readonly categories = (Object.keys(INVESTMENT_CATEGORY_META) as InvestmentCategory[]).map(
    (key) => ({ key, label: INVESTMENT_CATEGORY_META[key].label })
  );

  readonly savingsOptions: VariableBudgetItem[] = (
    this.budgetService.activeBudgetOrTemplate().variableItems ?? []
  ).filter((v) => v.group === 'savings_investment');

  // Add / Edit fields
  category: InvestmentCategory = 'stock';
  name = '';
  institution = '';
  quantity: number | null = null;
  unitLabel = 'lot';
  autoSyncPrice = false;
  tickerCode = '';
  investedAmount = 0;
  investedText = '';
  currentValue = 0;
  currentText = '';
  notes = '';
  private currentManuallyEdited = false;

  // Wallet funding / liquidation
  deductWallet = false;
  selectedWalletId = '';
  selectedBudgetItemId = '';

  // Top-up
  topUpAmount = 0;
  topUpAmountText = '';
  topUpQty: number | null = null;

  // Liquidate
  liquidateAmount = 0;
  liquidateAmountText = '';
  sellAll = false;
  soldQty: number | null = null;

  constructor() {
    const firstWallet: Wallet | undefined = this.wallets()[0];
    this.selectedWalletId = firstWallet?.id ?? '';

    const asset = this.data.asset;
    if (asset) {
      this.category = asset.category;
      this.name = asset.name;
      this.institution = asset.institution ?? '';
      this.quantity = asset.quantity ?? null;
      this.unitLabel = asset.unitLabel ?? INVESTMENT_CATEGORY_META[asset.category].defaultUnit ?? '';
      this.autoSyncPrice = Boolean(asset.autoSyncPrice);
      this.tickerCode = asset.tickerCode ?? '';
      this.investedAmount = asset.investedAmount;
      this.investedText = formatThousandsId(asset.investedAmount);
      this.currentValue = asset.currentValue;
      this.currentText = formatThousandsId(asset.currentValue);
      this.currentManuallyEdited = true;
      this.notes = asset.notes ?? '';

      if (this.autoSyncPrice && this.category === 'mutual_fund') {
        void this.ensureFundsLoaded();
      }
      if (this.data.mode === 'liquidate') {
        this.liquidateAmount = asset.currentValue;
        this.liquidateAmountText = formatThousandsId(asset.currentValue);
      }
    }
  }

  get dialogTitle(): string {
    switch (this.data.mode) {
      case 'add':
        return 'Tambah Aset Investasi';
      case 'edit':
        return 'Edit / Update Aset';
      case 'topup':
        return 'Top-Up Modal Aset';
      case 'liquidate':
        return 'Cairkan ke Dompet';
    }
  }

  get submitLabel(): string {
    switch (this.data.mode) {
      case 'add':
        return 'Simpan';
      case 'edit':
        return 'Simpan Perubahan';
      case 'topup':
        return 'Simpan Top-Up';
      case 'liquidate':
        return 'Cairkan';
    }
  }

  get supportsUnits(): boolean {
    const cat = this.data.asset?.category ?? this.category;
    return cat === 'stock' || cat === 'gold' || cat === 'mutual_fund' || cat === 'crypto';
  }

  get supportsAutoPrice(): boolean {
    return (
      this.category === 'stock' ||
      this.category === 'gold' ||
      this.category === 'mutual_fund' ||
      this.category === 'crypto'
    );
  }

  get tickerPlaceholder(): string {
    switch (this.category) {
      case 'crypto':
        return 'Mis. BTC / ETH / SOL';
      case 'mutual_fund':
        return 'Mis. BRK2890 (atau cari di atas)';
      case 'gold':
        return 'Mis. GOLD_ANTAM / XAU_IDR';
      default:
        return 'Mis. BBCA.JK / BBRI.JK';
    }
  }

  get presetTickers(): string[] {
    return TICKER_PRESETS[this.category] ?? [];
  }

  get canSubmit(): boolean {
    if (this.data.mode === 'topup') return this.topUpAmount > 0;
    if (this.data.mode === 'liquidate') {
      return this.liquidateAmount > 0 && Boolean(this.selectedWalletId);
    }
    return Boolean(this.name.trim());
  }

  selectCategory(cat: InvestmentCategory): void {
    this.category = cat;
    const meta = INVESTMENT_CATEGORY_META[cat];
    if (!this.data.asset) {
      this.unitLabel = meta.defaultUnit ?? '';
      if (!this.supportsAutoPrice) {
        this.autoSyncPrice = false;
        this.tickerCode = '';
      } else if (cat === 'mutual_fund' && this.autoSyncPrice) {
        void this.ensureFundsLoaded();
      }
    }
  }

  onAutoSyncToggle(checked: boolean): void {
    if (checked && this.category === 'mutual_fund') {
      void this.ensureFundsLoaded();
    }
  }

  async ensureFundsLoaded(): Promise<void> {
    if (this.allFunds().length > 0 || this.loadingFunds()) return;
    this.loadingFunds.set(true);
    this.fundLoadFailed.set(false);
    try {
      const list = await this.invService.loadMutualFunds();
      this.allFunds.set(list);
      this.onFundSearch(this.fundSearchQuery());
    } catch {
      this.fundLoadFailed.set(true);
    } finally {
      this.loadingFunds.set(false);
    }
  }

  onFundSearch(raw: string): void {
    this.fundSearchQuery.set(raw);
    const q = raw.trim().toLowerCase();
    if (q.length < 2) {
      this.filteredFunds.set([]);
      return;
    }
    const matches = this.allFunds()
      .filter((f) => f.name.toLowerCase().includes(q) || f.manager.toLowerCase().includes(q))
      .slice(0, 6);
    this.filteredFunds.set(matches);
  }

  selectMutualFund(fund: MutualFundCatalogItem): void {
    this.tickerCode = fund.id;
    if (!this.name.trim()) this.name = fund.name;
    if (!this.institution.trim() && fund.manager) this.institution = fund.manager;
    if (this.quantity && this.quantity > 0 && fund.nav > 0) {
      const val = Math.round(this.quantity * fund.nav);
      this.currentValue = val;
      this.currentText = formatThousandsId(val);
    }
    this.fundSearchQuery.set('');
    this.filteredFunds.set([]);
  }

  applyTickerPreset(ticker: string): void {
    this.tickerCode = ticker;
    if (!this.name.trim()) {
      this.name = ticker === 'GOLD_ANTAM' ? 'Emas Antam' : ticker.replace('.JK', '');
    }
  }

  onInvestedChange(raw: string): void {
    const parsed = parseThousandsId(raw);
    this.investedAmount = parsed.value ?? 0;
    this.investedText = parsed.text;
    if (!this.currentManuallyEdited && this.data.mode === 'add') {
      this.currentValue = this.investedAmount;
      this.currentText = parsed.text;
    }
  }

  onCurrentChange(raw: string): void {
    this.currentManuallyEdited = true;
    const parsed = parseThousandsId(raw);
    this.currentValue = parsed.value ?? 0;
    this.currentText = parsed.text;
  }

  onTopUpChange(raw: string): void {
    const parsed = parseThousandsId(raw);
    this.topUpAmount = parsed.value ?? 0;
    this.topUpAmountText = parsed.text;
  }

  onLiquidateChange(raw: string): void {
    const parsed = parseThousandsId(raw);
    this.liquidateAmount = parsed.value ?? 0;
    this.liquidateAmountText = parsed.text;
  }

  isWalletBalanceInsufficient(amount: number): boolean {
    if (!this.deductWallet || !this.selectedWalletId || amount <= 0) return false;
    const w = this.wallets().find((x) => x.id === this.selectedWalletId);
    return Boolean(w && amount > (Number(w.currentBalance) || 0));
  }

  liveBudgetCheck(amount: number): BudgetOverrunCheck | null {
    if (!this.deductWallet || !this.selectedBudgetItemId) return null;
    const amt = amount > 0 ? amount : 1;
    return this.txService.previewBudgetOverrun(Date.now(), this.selectedBudgetItemId, amt);
  }

  formatBudgetHint(check: BudgetOverrunCheck, inputAmount: number): string {
    return formatBudgetOverrunHint(check, inputAmount);
  }

  private buildFundingOption() {
    if (!this.deductWallet || !this.selectedWalletId) return undefined;
    const w = this.wallets().find((x) => x.id === this.selectedWalletId);
    if (!w) return undefined;
    const sav = this.savingsOptions.find((s) => s.id === this.selectedBudgetItemId);
    return {
      walletId: w.id,
      walletName: w.name,
      ...(sav
        ? {
            budgetItemId: sav.id,
            budgetItemName: sav.name,
            budgetCategory: sav.categoryLabel,
          }
        : {}),
    };
  }

  async submit(): Promise<void> {
    this.tried.set(true);
    if (!this.canSubmit || this.saving()) return;

    if ((this.data.mode === 'add' || this.data.mode === 'topup') && this.deductWallet && this.selectedBudgetItemId) {
      const amt = this.data.mode === 'add' ? this.investedAmount : this.topUpAmount;
      if (amt > 0) {
        const check = await this.txService.checkBudgetOverrun(Date.now(), this.selectedBudgetItemId, amt);
        const ok = await this.confirm.askOverBudget(check);
        if (!ok) return;
      }
    }

    this.saving.set(true);
    try {
      if (this.data.mode === 'add') {
        await this.invService.createAsset(
          {
            name: this.name,
            category: this.category,
            institution: this.institution,
            tickerCode: this.tickerCode,
            autoSyncPrice: this.autoSyncPrice,
            quantity: this.quantity ?? undefined,
            unitLabel: this.unitLabel,
            investedAmount: this.investedAmount,
            currentValue: this.currentValue,
            notes: this.notes,
          },
          this.buildFundingOption()
        );
        this.toast.success(`Aset "${this.name.trim()}" berhasil ditambahkan`);
      } else if (this.data.mode === 'edit' && this.data.asset) {
        await this.invService.updateAsset(this.data.asset.id, {
          name: this.name,
          category: this.category,
          institution: this.institution,
          tickerCode: this.tickerCode,
          autoSyncPrice: this.autoSyncPrice,
          quantity: this.quantity ?? 0,
          unitLabel: this.unitLabel,
          investedAmount: this.investedAmount,
          currentValue: this.currentValue,
          notes: this.notes,
        });
        this.toast.success(`Aset "${this.name.trim()}" diperbarui`);
      } else if (this.data.mode === 'topup' && this.data.asset) {
        await this.invService.topUpAsset(
          this.data.asset,
          this.topUpAmount,
          this.topUpQty ?? 0,
          this.buildFundingOption()
        );
        this.toast.success(`Top-up ke "${this.data.asset.name}" berhasil`);
      } else if (this.data.mode === 'liquidate' && this.data.asset) {
        const w = this.wallets().find((x) => x.id === this.selectedWalletId);
        await this.invService.liquidateAsset(
          this.data.asset,
          this.liquidateAmount,
          this.selectedWalletId,
          w?.name ?? 'Dompet',
          this.sellAll,
          this.soldQty ?? 0
        );
        this.toast.success(`Pencairan dari "${this.data.asset.name}" masuk ke ${w?.name ?? 'dompet'}`);
      }

      this.dialogRef.close(true);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal menyimpan aset investasi');
    } finally {
      this.saving.set(false);
    }
  }
}
