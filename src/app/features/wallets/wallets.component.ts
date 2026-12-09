import { Component, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Wallet, WalletCategory } from '../../core/models/moma.models';
import { WalletService } from '../../core/services/wallet.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { WalletDialogComponent } from '../../shared/components/wallet-dialog.component';
import { ConfirmService } from '../../shared/services/confirm.service';
import { ToastService } from '../../shared/services/toast.service';

const CATEGORY_LABELS: Record<WalletCategory, string> = {
  cash: 'Tunai',
  bank: 'Rekening Bank',
  ewallet: 'E-Money / QRIS',
  card: 'Kartu',
};

@Component({
  selector: 'app-wallets',
  standalone: false,
  templateUrl: './wallets.component.html',
  styleUrls: ['./wallets.component.scss'],
})
export class WalletsComponent {
  readonly ws = inject(WorkspaceService);
  readonly walletService = inject(WalletService);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  readonly deletingId = signal<string | null>(null);

  categoryLabel(category: WalletCategory): string {
    return CATEGORY_LABELS[category] ?? 'Lainnya';
  }

  openAddWallet(): void {
    this.dialog.open(WalletDialogComponent, {
      width: '440px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
      data: {},
    });
  }

  openEditWallet(wallet: Wallet): void {
    this.dialog.open(WalletDialogComponent, {
      width: '440px',
      maxWidth: '95vw',
      panelClass: 'moma-rounded-dialog',
      data: { wallet },
    });
  }

  async toggleWalletActive(w: Wallet): Promise<void> {
    try {
      await this.walletService.updateWallet(w.id, { isActive: !w.isActive });
      this.toast.success(w.isActive ? `${w.name} dinonaktifkan` : `${w.name} diaktifkan`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal mengubah status dompet');
    }
  }

  async confirmDeleteWallet(w: Wallet): Promise<void> {
    if (this.walletService.wallets().length <= 1) {
      this.toast.error('Minimal harus tersisa 1 dompet atau rekening.');
      return;
    }

    let usedInTx = false;
    try {
      usedInTx = await this.walletService.hasTransactions(w.id);
    } catch {
      usedInTx = false;
    }

    const message = usedInTx
      ? `Dompet "${w.name}" sudah pernah dipakai di riwayat transaksi. Riwayat transaksi tetap aman, namun dompet dan saldonya akan dihapus permanen. (Pilih Nonaktifkan jika hanya ingin menyembunyikannya.)`
      : `Dompet "${w.name}" akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.`;

    const confirmed = await this.confirm.ask({
      title: 'Hapus Dompet / Rekening?',
      message,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      warn: true,
    });
    if (!confirmed) return;

    this.deletingId.set(w.id);
    try {
      await this.walletService.deleteWallet(w.id);
      this.toast.success(`${w.name} berhasil dihapus`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal menghapus dompet');
    } finally {
      this.deletingId.set(null);
    }
  }
}
