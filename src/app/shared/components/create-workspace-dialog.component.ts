import { Component, inject, signal } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { WorkspaceService } from '../../core/services/workspace.service';
import { ToastService } from '../services/toast.service';

@Component({
  selector: 'app-create-workspace-dialog',
  standalone: false,
  template: `
    <div class="dialog-title-bar" mat-dialog-title>
      <span class="dialog-title-text">Buat Workspace Baru</span>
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
      <p class="ws-hint">
        Pisahkan keuangan pribadi dengan keuangan bersama pasangan atau keluarga.
      </p>

      <div class="ws-dialog-form">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Nama Workspace *</mat-label>
          <input
            matInput
            [(ngModel)]="name"
            placeholder="Mis. Keuangan Keluarga"
            autofocus
          />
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
        [disabled]="saving() || !name.trim()"
      >
        {{ saving() ? 'Membuat...' : 'Buat' }}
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
      .ws-hint {
        margin: 0 0 12px;
        font-size: 0.82rem;
        line-height: 1.45;
        color: #78716c;
      }
      .ws-dialog-form {
        padding-top: 2px;

        mat-form-field {
          width: 100%;
        }
      }
    `,
  ],
})
export class CreateWorkspaceDialogComponent {
  private readonly ws = inject(WorkspaceService);
  private readonly toast = inject(ToastService);
  private readonly dialogRef = inject(MatDialogRef<CreateWorkspaceDialogComponent>);

  name = '';
  readonly saving = signal<boolean>(false);

  async submit(): Promise<void> {
    const cleanName = this.name.trim();
    if (!cleanName || this.saving()) return;

    this.saving.set(true);
    try {
      await this.ws.createSharedWorkspace(cleanName);
      this.toast.success('Workspace bersama berhasil dibuat!');
      this.dialogRef.close(true);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal membuat workspace');
    } finally {
      this.saving.set(false);
    }
  }
}
