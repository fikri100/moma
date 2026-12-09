import { Component, inject, signal } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { WorkspaceService } from '../../core/services/workspace.service';
import { ToastService } from '../services/toast.service';

@Component({
  selector: 'app-invite-member-dialog',
  standalone: false,
  template: `
    <div class="dialog-title-bar" mat-dialog-title>
      <span class="dialog-title-text">
        Undang ke "{{ ws.activeWorkspace()?.name }}"
      </span>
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
      <p class="invite-hint">
        Masukkan email akun Google/Firebase yang ingin diajak berkolaborasi.
      </p>

      <div class="invite-dialog-form">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Email Anggota *</mat-label>
          <input
            matInput
            type="email"
            [(ngModel)]="email"
            placeholder="pasangan@gmail.com"
            autofocus
          />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Role</mat-label>
          <mat-select [(ngModel)]="role">
            <mat-option value="editor">Editor</mat-option>
            <mat-option value="viewer">Viewer</mat-option>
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
        [disabled]="saving() || !email.trim()"
      >
        {{ saving() ? 'Mengirim...' : 'Undang' }}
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
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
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
      .invite-hint {
        margin: 0 0 12px;
        font-size: 0.82rem;
        line-height: 1.45;
        color: #78716c;
      }
      .invite-dialog-form {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-top: 2px;

        mat-form-field {
          width: 100%;
        }
      }
    `,
  ],
})
export class InviteMemberDialogComponent {
  readonly ws = inject(WorkspaceService);
  private readonly toast = inject(ToastService);
  private readonly dialogRef = inject(MatDialogRef<InviteMemberDialogComponent>);

  email = '';
  role: 'editor' | 'viewer' = 'editor';
  readonly saving = signal<boolean>(false);

  async submit(): Promise<void> {
    const cleanEmail = this.email.trim();
    if (!cleanEmail || this.saving()) return;

    this.saving.set(true);
    try {
      await this.ws.inviteMember(cleanEmail, this.role);
      this.toast.success(`Undangan dikirim ke ${cleanEmail}`);
      this.dialogRef.close(true);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal mengirim undangan');
    } finally {
      this.saving.set(false);
    }
  }
}
