import { Component, computed, inject } from '@angular/core';
import { WalletCategory, WorkspaceInvite, WorkspaceRole } from '../../core/models/moma.models';
import { AuthService } from '../../core/services/auth.service';
import { WalletService } from '../../core/services/wallet.service';
import { WorkspaceService } from '../../core/services/workspace.service';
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
  readonly walletService = inject(WalletService);
  private readonly toast = inject(ToastService);

  newWorkspaceName = '';
  inviteEmail = '';
  inviteRole: 'editor' | 'viewer' = 'editor';

  newWalletName = '';
  newWalletCategory: WalletCategory = 'bank';
  newWalletBalance = 0;
  newWalletColor = '#2563eb';

  readonly memberEntries = computed(() => {
    const active = this.ws.activeWorkspace();
    if (!active) return [];
    return Object.entries(active.members).map(([uid, info]) => ({ uid, ...info }));
  });

  readonly walletCategories: Array<{ key: WalletCategory; label: string; icon: string }> = [
    { key: 'cash', label: 'Tunai', icon: 'payments' },
    { key: 'bank', label: 'Bank / Rekening', icon: 'account_balance' },
    { key: 'ewallet', label: 'QRIS / E-Wallet', icon: 'qr_code_2' },
    { key: 'card', label: 'Kartu Debit/Kredit', icon: 'credit_card' },
  ];

  async createSharedWorkspace(): Promise<void> {
    if (!this.newWorkspaceName.trim()) return;
    try {
      await this.ws.createSharedWorkspace(this.newWorkspaceName);
      this.newWorkspaceName = '';
      this.toast.success('Workspace bersama berhasil dibuat!');
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal membuat workspace');
    }
  }

  async sendInvite(): Promise<void> {
    if (!this.inviteEmail.trim()) return;
    try {
      await this.ws.inviteMember(this.inviteEmail, this.inviteRole);
      this.toast.success(`Undangan dikirim ke ${this.inviteEmail}`);
      this.inviteEmail = '';
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal mengirim undangan');
    }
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

  async addWallet(): Promise<void> {
    if (!this.newWalletName.trim()) return;
    const cat = this.walletCategories.find((c) => c.key === this.newWalletCategory);
    try {
      await this.walletService.createWallet({
        name: this.newWalletName,
        category: this.newWalletCategory,
        initialBalance: Number(this.newWalletBalance) || 0,
        icon: cat?.icon ?? 'account_balance_wallet',
        color: this.newWalletColor,
      });
      this.newWalletName = '';
      this.newWalletBalance = 0;
      this.toast.success('Dompet baru berhasil ditambahkan');
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal menambah dompet');
    }
  }
}
