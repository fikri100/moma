import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import {
  FixedBudgetItem,
  IdealTargets,
  IncomeSourcePlan,
  VariableBudgetItem,
  VariableGroupKey,
} from '../../core/models/moma.models';
import { formatThousandsId, parseThousandsId } from '../../core/utils/budget-calculator';

export type BudgetDialogKind = 'income' | 'fixed' | 'variable' | 'savings' | 'targets';

export type BudgetDialogData =
  | {
      kind: 'income';
      mode: 'add' | 'edit';
      item?: IncomeSourcePlan;
    }
  | {
      kind: 'fixed';
      mode: 'add' | 'edit';
      item?: FixedBudgetItem;
      nextSortOrder?: number;
    }
  | {
      kind: 'variable';
      mode: 'add' | 'edit';
      item?: VariableBudgetItem;
      nextSortOrder?: number;
    }
  | {
      kind: 'savings';
      mode: 'add' | 'edit';
      item?: VariableBudgetItem;
      nextSortOrder?: number;
    }
  | {
      kind: 'targets';
      targets: IdealTargets;
    };

const EXPENSE_GROUPS: Array<{ key: VariableGroupKey; label: string }> = [
  { key: 'household_transport', label: 'Rumah Tangga & Transport' },
  { key: 'lifestyle_social', label: 'Gaya Hidup & Sosial' },
];

@Component({
  selector: 'app-budget-item-dialog',
  standalone: false,
  template: `
    <div class="dialog-title-bar" mat-dialog-title>
      <span class="dialog-title-text">{{ title }}</span>
      <button
        type="button"
        mat-icon-button
        mat-dialog-close
        class="dialog-close-btn"
        aria-label="Tutup popup"
      >
        <mat-icon>close</mat-icon>
      </button>
    </div>

    <mat-dialog-content>
      <!-- Income -->
      <div class="b-dialog-form" *ngIf="data.kind === 'income'">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nama Sumber *</mat-label>
          <input
            matInput
            [(ngModel)]="incName"
            placeholder="Mis. Bonus / Freelance"
            [disabled]="isMandatorySalary"
            autofocus
          />
          <mat-hint *ngIf="tried() && !incName.trim()" class="field-err">
            Nama sumber penghasilan wajib diisi.
          </mat-hint>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ isMandatorySalary ? 'Nominal (Rp) *' : 'Nominal (Rp)' }}</mat-label>
          <input
            matInput
            type="text"
            inputmode="numeric"
            class="text-right mono-num"
            placeholder="0"
            [ngModel]="incAmountText"
            (ngModelChange)="onIncAmountChange($event)"
          />
          <mat-hint *ngIf="tried() && isMandatorySalary && (Number(incAmount) || 0) <= 0" class="field-err">
            Nominal Gaji wajib lebih dari Rp 0.
          </mat-hint>
        </mat-form-field>
      </div>

      <!-- Fixed -->
      <div class="b-dialog-form" *ngIf="data.kind === 'fixed'">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nama Pos Wajib *</mat-label>
          <input
            matInput
            [(ngModel)]="fixName"
            placeholder="Mis. Cicilan / Listrik / SPP"
            autofocus
          />
          <mat-hint *ngIf="tried() && !fixName.trim()" class="field-err">
            Nama pos wajib harus diisi.
          </mat-hint>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Kategori</mat-label>
          <input matInput [(ngModel)]="fixCategory" placeholder="Mis. Tagihan / Kewajiban" />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nominal Tetap (Rp)</mat-label>
          <input
            matInput
            type="text"
            inputmode="numeric"
            class="text-right mono-num"
            placeholder="0"
            [ngModel]="fixAmountText"
            (ngModelChange)="onFixAmountChange($event)"
          />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Keterangan (Opsional)</mat-label>
          <input matInput [(ngModel)]="fixDescription" placeholder="Catatan singkat" />
        </mat-form-field>
      </div>

      <!-- Variable Expense -->
      <div class="b-dialog-form" *ngIf="data.kind === 'variable'">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Kelompok Pos</mat-label>
          <mat-select [(ngModel)]="varGroup">
            <mat-option *ngFor="let g of expenseGroups" [value]="g.key">
              {{ g.label }}
            </mat-option>
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nama Pos Anggaran *</mat-label>
          <input
            matInput
            [(ngModel)]="varName"
            placeholder="Mis. Belanja / Transportasi / Hiburan"
            autofocus
          />
          <mat-hint *ngIf="tried() && !varName.trim()" class="field-err">
            Nama pos anggaran wajib diisi.
          </mat-hint>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Porsi (% dari sisa)</mat-label>
          <input
            matInput
            type="number"
            step="0.5"
            inputmode="decimal"
            class="text-right mono-num"
            [(ngModel)]="varPercent"
          />
        </mat-form-field>
      </div>

      <!-- Savings & Investment -->
      <div class="b-dialog-form" *ngIf="data.kind === 'savings'">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nama Pos Tabungan / Investasi *</mat-label>
          <input
            matInput
            [(ngModel)]="varName"
            placeholder="Mis. Dana Darurat / Reksadana"
            autofocus
          />
          <mat-hint *ngIf="tried() && !varName.trim()" class="field-err">
            Nama pos tabungan/investasi wajib diisi.
          </mat-hint>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Porsi (% dari sisa)</mat-label>
          <input
            matInput
            type="number"
            step="0.5"
            inputmode="decimal"
            class="text-right mono-num"
            [(ngModel)]="varPercent"
          />
        </mat-form-field>
      </div>

      <!-- Ideal Targets -->
      <div class="b-dialog-form" *ngIf="data.kind === 'targets'">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Pengeluaran Wajib (Maks %)</mat-label>
          <input
            matInput
            type="number"
            inputmode="decimal"
            class="text-right mono-num"
            [(ngModel)]="targets.fixedMaxPct"
          />
        </mat-form-field>

        <div class="target-pair-box">
          <span class="pair-title">Rumah Tangga &amp; Transport (%)</span>
          <div class="pair-grid">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Min %</mat-label>
              <input
                matInput
                type="number"
                inputmode="decimal"
                class="text-right mono-num"
                [(ngModel)]="targets.householdMinPct"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Maks %</mat-label>
              <input
                matInput
                type="number"
                inputmode="decimal"
                class="text-right mono-num"
                [(ngModel)]="targets.householdMaxPct"
              />
            </mat-form-field>
          </div>
        </div>

        <div class="target-pair-box">
          <span class="pair-title">Gaya Hidup &amp; Sosial (%)</span>
          <div class="pair-grid">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Min %</mat-label>
              <input
                matInput
                type="number"
                inputmode="decimal"
                class="text-right mono-num"
                [(ngModel)]="targets.lifestyleMinPct"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Maks %</mat-label>
              <input
                matInput
                type="number"
                inputmode="decimal"
                class="text-right mono-num"
                [(ngModel)]="targets.lifestyleMaxPct"
              />
            </mat-form-field>
          </div>
        </div>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Tabungan &amp; Investasi (Min %)</mat-label>
          <input
            matInput
            type="number"
            inputmode="decimal"
            class="text-right mono-num"
            [(ngModel)]="targets.savingsMinPct"
          />
        </mat-form-field>
      </div>
    </mat-dialog-content>

    <div class="moma-dialog-actions-pair" mat-dialog-actions>
      <button mat-stroked-button class="moma-dialog-pill-btn" mat-dialog-close>Batal</button>
      <button mat-flat-button color="primary" class="moma-dialog-pill-btn" (click)="submit()">
        Simpan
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
      .b-dialog-form {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-top: 4px;

        mat-form-field {
          width: 100%;
        }
      }
      .field-err {
        color: #dc2626;
        font-size: 0.72rem;
        font-weight: 600;
      }
      .text-right {
        text-align: right;
      }
      .target-pair-box {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .pair-title {
        font-size: 0.78rem;
        font-weight: 700;
        color: #44403c;
      }
      .pair-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }
    `,
  ],
})
export class BudgetItemDialogComponent {
  readonly data = inject<BudgetDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<BudgetItemDialogComponent>);
  protected readonly Number = Number;

  readonly expenseGroups = EXPENSE_GROUPS;
  readonly tried = signal(false);

  // Income
  isMandatorySalary = false;
  incName = '';
  incAmount = 0;
  incAmountText = '';

  // Fixed
  fixName = '';
  fixCategory = 'Wajib Lainnya';
  fixAmount = 0;
  fixAmountText = '';
  fixDescription = '';

  // Variable / Savings
  varGroup: VariableGroupKey = 'lifestyle_social';
  varName = '';
  varPercent = 0;

  // Targets
  targets: IdealTargets = {
    fixedMaxPct: 30,
    householdMinPct: 40,
    householdMaxPct: 45,
    lifestyleMinPct: 10,
    lifestyleMaxPct: 15,
    savingsMinPct: 15,
  };

  get title(): string {
    switch (this.data.kind) {
      case 'income':
        return this.data.mode === 'add' ? 'Tambah Sumber Penghasilan' : 'Edit Sumber Penghasilan';
      case 'fixed':
        return this.data.mode === 'add' ? 'Tambah Pengeluaran Wajib' : 'Edit Pengeluaran Wajib';
      case 'variable':
        return this.data.mode === 'add' ? 'Tambah Pos Alokasi Sisa' : 'Edit Pos Alokasi Sisa';
      case 'savings':
        return this.data.mode === 'add'
          ? 'Tambah Tabungan / Investasi'
          : 'Edit Tabungan / Investasi';
      case 'targets':
        return 'Atur Batas Target Ideal';
    }
  }

  constructor() {
    if (this.data.kind === 'income' && this.data.item) {
      this.isMandatorySalary = this.data.item.isMandatorySalary;
      this.incName = this.data.item.name;
      this.incAmount = this.data.item.plannedAmount;
      this.incAmountText = formatThousandsId(this.incAmount);
    } else if (this.data.kind === 'fixed' && this.data.item) {
      this.fixName = this.data.item.name;
      this.fixCategory = this.data.item.category;
      this.fixAmount = this.data.item.fixedAmount;
      this.fixAmountText = formatThousandsId(this.fixAmount);
      this.fixDescription = this.data.item.description ?? '';
    } else if (this.data.kind === 'variable' && this.data.item) {
      this.varGroup = this.data.item.group;
      this.varName = this.data.item.name;
      this.varPercent = this.data.item.percentOfRemaining;
    } else if (this.data.kind === 'savings') {
      this.varGroup = 'savings_investment';
      if (this.data.item) {
        this.varName = this.data.item.name;
        this.varPercent = this.data.item.percentOfRemaining;
      }
    } else if (this.data.kind === 'targets') {
      this.targets = { ...this.data.targets };
    }
  }

  onIncAmountChange(raw: string): void {
    const parsed = parseThousandsId(raw);
    this.incAmount = parsed.value ?? 0;
    this.incAmountText = parsed.text;
  }

  onFixAmountChange(raw: string): void {
    const parsed = parseThousandsId(raw);
    this.fixAmount = parsed.value ?? 0;
    this.fixAmountText = parsed.text;
  }

  submit(): void {
    this.tried.set(true);

    if (this.data.kind === 'income') {
      const name = this.incName.trim();
      const amount = Math.max(0, Number(this.incAmount) || 0);
      if (!name || (this.isMandatorySalary && amount <= 0)) return;
      const result: IncomeSourcePlan = {
        id: this.data.item?.id ?? `inc-${Date.now()}`,
        name,
        isMandatorySalary: this.isMandatorySalary,
        plannedAmount: amount,
      };
      this.dialogRef.close(result);
      return;
    }

    if (this.data.kind === 'fixed') {
      const name = this.fixName.trim();
      if (!name) return;
      const result: FixedBudgetItem = {
        id: this.data.item?.id ?? `fix-${Date.now()}`,
        category: this.fixCategory.trim() || 'Wajib Lainnya',
        name,
        description: this.fixDescription.trim(),
        fixedAmount: Math.max(0, Number(this.fixAmount) || 0),
        sortOrder: this.data.item?.sortOrder ?? this.data.nextSortOrder ?? 1,
      };
      this.dialogRef.close(result);
      return;
    }

    if (this.data.kind === 'variable' || this.data.kind === 'savings') {
      const name = this.varName.trim();
      if (!name) return;
      const group: VariableGroupKey =
        this.data.kind === 'savings' ? 'savings_investment' : this.varGroup;
      const categoryLabel =
        group === 'savings_investment'
          ? 'Tabungan & Investasi'
          : (EXPENSE_GROUPS.find((g) => g.key === group)?.label ?? 'Gaya Hidup & Sosial');

      const result: VariableBudgetItem = {
        id: this.data.item?.id ?? `${this.data.kind === 'savings' ? 'sav' : 'var'}-${Date.now()}`,
        group,
        categoryLabel,
        name,
        percentOfRemaining: Math.max(0, Number(this.varPercent) || 0),
        sortOrder: this.data.item?.sortOrder ?? this.data.nextSortOrder ?? 1,
      };
      this.dialogRef.close(result);
      return;
    }

    if (this.data.kind === 'targets') {
      this.dialogRef.close({
        fixedMaxPct: Math.max(0, Number(this.targets.fixedMaxPct) || 0),
        householdMinPct: Math.max(0, Number(this.targets.householdMinPct) || 0),
        householdMaxPct: Math.max(0, Number(this.targets.householdMaxPct) || 0),
        lifestyleMinPct: Math.max(0, Number(this.targets.lifestyleMinPct) || 0),
        lifestyleMaxPct: Math.max(0, Number(this.targets.lifestyleMaxPct) || 0),
        savingsMinPct: Math.max(0, Number(this.targets.savingsMinPct) || 0),
      } satisfies IdealTargets);
    }
  }
}
