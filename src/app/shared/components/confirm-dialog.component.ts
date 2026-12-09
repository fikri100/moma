import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

export interface ConfirmDialogData {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  warn?: boolean;
  icon?: string;
}

@Component({
  selector: 'app-confirm-dialog',
  standalone: false,
  template: `
    <div class="confirm-head" mat-dialog-title>
      <div class="confirm-lead">
        <span class="confirm-icon-squircle" [class.warn]="data.warn">
          <mat-icon>{{ data.icon || (data.warn ? 'delete_outline' : 'help_outline') }}</mat-icon>
        </span>
        <span class="confirm-title-text">{{ data.title }}</span>
      </div>
      <button
        type="button"
        mat-icon-button
        [mat-dialog-close]="false"
        class="dialog-close-btn"
        aria-label="Tutup popup"
      >
        <mat-icon>close</mat-icon>
      </button>
    </div>

    <mat-dialog-content>
      <p class="confirm-msg">{{ data.message }}</p>
    </mat-dialog-content>

    <div class="confirm-actions" mat-dialog-actions>
      <button mat-stroked-button class="confirm-cancel-btn" [mat-dialog-close]="false">
        {{ data.cancelText || 'Batal' }}
      </button>
      <button
        mat-flat-button
        [color]="data.warn ? undefined : 'primary'"
        class="confirm-submit-btn"
        [class.warn-btn]="data.warn"
        (click)="dialogRef.close(true)"
      >
        {{ data.confirmText || 'Ya, Lanjutkan' }}
      </button>
    </div>
  `,
  styles: [
    `
      .confirm-head {
        display: flex !important;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .confirm-lead {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        flex: 1;
      }
      .confirm-icon-squircle {
        width: 38px;
        height: 38px;
        border-radius: 30%;
        background: rgba(224, 161, 44, 0.16);
        color: #b47309;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;

        mat-icon {
          font-size: 20px;
          width: 20px;
          height: 20px;
        }

        &.warn {
          background: rgba(220, 38, 38, 0.11);
          color: #dc2626;
        }
      }
      .confirm-title-text {
        min-width: 0;
        flex: 1;
        font-size: 1rem;
        font-weight: 800;
        color: #141413;
        line-height: 1.25;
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
      .confirm-msg {
        margin: 2px 0 4px;
        font-size: 0.86rem;
        line-height: 1.55;
        color: #57534e;
      }
      .confirm-actions {
        display: grid !important;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
        padding: 8px 18px 18px !important;
        margin: 0 !important;
      }
      .confirm-cancel-btn {
        height: 42px !important;
        border-radius: 999px !important;
        font-weight: 700 !important;
        color: #141413 !important;
      }
      .confirm-submit-btn {
        height: 42px !important;
        border-radius: 999px !important;
        font-weight: 700 !important;

        &.warn-btn {
          --mdc-filled-button-container-color: #dc2626;
          --mdc-filled-button-label-text-color: #ffffff;
          background: #dc2626 !important;
          color: #ffffff !important;
        }
      }
    `,
  ],
})
export class ConfirmDialogComponent {
  readonly dialogRef = inject(MatDialogRef<ConfirmDialogComponent>);
  readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
}
