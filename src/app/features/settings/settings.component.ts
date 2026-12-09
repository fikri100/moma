import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Workspace, WorkspaceInvite, WorkspaceRole } from '../../core/models/moma.models';
import { AuthService } from '../../core/services/auth.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { CreateWorkspaceDialogComponent } from '../../shared/components/create-workspace-dialog.component';
import { InviteMemberDialogComponent } from '../../shared/components/invite-member-dialog.component';
import { ConfirmService } from '../../shared/services/confirm.service';
import { ToastService } from '../../shared/services/toast.service';

@Component({
  selector: 'app-settings',
  standalone: false,
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
})
export class SettingsComponent {
  readonly auth = inject(AuthService);
  readonly ws = inject(WorkspaceService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);

  readonly invitesExpanded = signal<boolean>(false);
  readonly deletingWorkspaceId = signal<string | null>(null);

  toggleInvites(): void {
    this.invitesExpanded.update((v) => !v);
  }

  readonly memberEntries = computed(() => {
    const active = this.ws.activeWorkspace();
    if (!active) return [];
    return Object.entries(active.members).map(([uid, info]) => ({ uid, ...info }));
  });

  openCreateWorkspaceDialog(): void {
    this.dialog.open(CreateWorkspaceDialogComponent, {
      width: '420px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
    });
  }

  openInviteDialog(): void {
    this.dialog.open(InviteMemberDialogComponent, {
      width: '420px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
    });
  }

  async acceptInvite(invite: WorkspaceInvite): Promise<void> {
    try {
      await this.ws.acceptInvite(invite);
      this.toast.success(`Bergabung ke "${invite.workspaceName}"`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal bergabung');
    }
  }

  async changeRole(uid: string, role: WorkspaceRole): Promise<void> {
    await this.ws.updateMemberRole(uid, role);
    this.toast.success('Role anggota diperbarui');
  }

  async confirmDeleteWorkspace(workspace: Workspace): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Hapus Workspace?',
      message: `Workspace "${workspace.name}" beserta seluruh dompet, budget, dan transaksinya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      warn: true,
    });
    if (!confirmed) return;

    this.deletingWorkspaceId.set(workspace.id);
    try {
      await this.ws.deleteWorkspace(workspace.id);
      this.toast.success(`Workspace "${workspace.name}" berhasil dihapus`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal menghapus workspace');
    } finally {
      this.deletingWorkspaceId.set(null);
    }
  }

  async confirmRemoveMember(uid: string, name: string): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Keluarkan Anggota?',
      message: `Anggota "${name}" akan kehilangan akses ke workspace ini.`,
      confirmText: 'Keluarkan',
      cancelText: 'Batal',
      warn: true,
      icon: 'person_remove',
    });
    if (!confirmed) return;

    try {
      await this.ws.removeMember(uid);
      this.toast.success(`${name} dikeluarkan dari workspace`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal mengeluarkan anggota');
    }
  }

  async confirmRevokeInvite(invite: WorkspaceInvite): Promise<void> {
    const confirmed = await this.confirm.ask({
      title: 'Batalkan Undangan?',
      message: `Undangan untuk "${invite.inviteeEmail}" akan dibatalkan.`,
      confirmText: 'Batalkan',
      cancelText: 'Tutup',
      warn: true,
    });
    if (!confirmed) return;

    try {
      await this.ws.revokeInvite(invite.id);
      this.toast.success(`Undangan untuk ${invite.inviteeEmail} dibatalkan`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal membatalkan undangan');
    }
  }
}
