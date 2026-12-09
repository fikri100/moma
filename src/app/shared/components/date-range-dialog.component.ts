import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { endOfDayEpoch, startOfDayEpoch } from '../../core/utils/budget-calculator';

export interface DateRangeDialogData {
  startDate: Date | null;
  endDate: Date | null;
}

export interface DateRangeDialogResult {
  startDate: Date | null;
  endDate: Date | null;
}

@Component({
  selector: 'app-date-range-dialog',
  standalone: false,
  template: `
    <div class="dialog-title-bar" mat-dialog-title>
      <span class="dialog-title-text">Filter Rentang Tanggal</span>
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
      <div class="dr-wrap">
        <div class="dr-presets">
          <button type="button" class="dr-preset-chip" (click)="applyPreset('today')">
            Hari Ini
          </button>
          <button type="button" class="dr-preset-chip" (click)="applyPreset('7d')">
            7 Hari Terakhir
          </button>
          <button type="button" class="dr-preset-chip" (click)="applyPreset('30d')">
            30 Hari Terakhir
          </button>
          <button type="button" class="dr-preset-chip" (click)="applyPreset('month')">
            Bulan Ini
          </button>
        </div>

        <div class="dr-fields">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Dari Tanggal</mat-label>
            <input
              matInput
              [matDatepicker]="startPicker"
              [ngModel]="startDate()"
              (ngModelChange)="startDate.set($event)"
            />
            <mat-datepicker-toggle matSuffix [for]="startPicker"></mat-datepicker-toggle>
            <mat-datepicker #startPicker></mat-datepicker>
          </mat-form-field>

          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Sampai Tanggal</mat-label>
            <input
              matInput
              [matDatepicker]="endPicker"
              [ngModel]="endDate()"
              (ngModelChange)="endDate.set($event)"
            />
            <mat-datepicker-toggle matSuffix [for]="endPicker"></mat-datepicker-toggle>
            <mat-datepicker #endPicker></mat-datepicker>
          </mat-form-field>
        </div>
      </div>
    </mat-dialog-content>

    <div class="dr-actions" mat-dialog-actions>
      <button mat-stroked-button class="dr-btn" (click)="reset()">Reset</button>
      <button
        mat-flat-button
        color="primary"
        class="dr-btn"
        [disabled]="!startDate() && !endDate()"
        (click)="apply()"
      >
        Terapkan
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
      .dr-wrap {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding-top: 4px;
      }
      .dr-presets {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .dr-preset-chip {
        border: 1px solid rgba(20, 20, 19, 0.12);
        background: #f8f6f2;
        color: #141413;
        border-radius: 999px;
        padding: 6px 12px;
        font: inherit;
        font-size: 0.76rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.14s ease;

        &:hover {
          background: #eae5dc;
        }
      }
      .dr-fields {
        display: flex;
        flex-direction: column;
        gap: 12px;

        mat-form-field {
          width: 100%;
        }
      }
      .dr-actions {
        display: grid !important;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        padding: 8px 18px 18px !important;
        margin: 0 !important;
      }
      .dr-btn {
        height: 42px !important;
        border-radius: 999px !important;
        font-weight: 700 !important;
      }
    `,
  ],
})
export class DateRangeDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<DateRangeDialogComponent>);
  readonly data = inject<DateRangeDialogData>(MAT_DIALOG_DATA);

  readonly startDate = signal<Date | null>(this.data.startDate);
  readonly endDate = signal<Date | null>(this.data.endDate);

  applyPreset(preset: 'today' | '7d' | '30d' | 'month'): void {
    const now = new Date();
    const end = new Date(endOfDayEpoch(now));
    const start = new Date(startOfDayEpoch(now));

    if (preset === '7d') {
      start.setDate(start.getDate() - 6);
    } else if (preset === '30d') {
      start.setDate(start.getDate() - 29);
    } else if (preset === 'month') {
      start.setDate(1);
    }

    this.dialogRef.close({ startDate: start, endDate: end } satisfies DateRangeDialogResult);
  }

  reset(): void {
    this.dialogRef.close({ startDate: null, endDate: null } satisfies DateRangeDialogResult);
  }

  apply(): void {
    let s = this.startDate() ? new Date(startOfDayEpoch(this.startDate()!)) : null;
    let e = this.endDate() ? new Date(endOfDayEpoch(this.endDate()!)) : null;

    if (s && !e) e = new Date(endOfDayEpoch(s));
    if (e && !s) s = new Date(startOfDayEpoch(e));

    if (s && e && s.getTime() > e.getTime()) {
      const tmpStart = new Date(startOfDayEpoch(e));
      const tmpEnd = new Date(endOfDayEpoch(s));
      s = tmpStart;
      e = tmpEnd;
    }

    this.dialogRef.close({ startDate: s, endDate: e } satisfies DateRangeDialogResult);
  }
}
