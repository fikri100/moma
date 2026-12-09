import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Wallet, WalletCategory } from '../../core/models/moma.models';
import { WalletService } from '../../core/services/wallet.service';
import { formatThousandsId, parseThousandsId } from '../../core/utils/budget-calculator';
import { ToastService } from '../services/toast.service';

export interface WalletDialogData {
  wallet?: Wallet;
}

@Component({
  selector: 'app-wallet-dialog',
  standalone: false,
  templateUrl: './wallet-dialog.component.html',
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
      .wallet-dialog-form {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-top: 6px;
        width: 100%;
      }
      .wallet-color-trigger {
        width: 32px;
        height: 32px;
        border-radius: 30%;
        border: none;
        margin: 0 12px 0 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.14s ease;
        mat-icon {
          font-size: 18px;
          width: 18px;
          height: 18px;
        }
        &:active {
          transform: scale(0.92);
        }
      }
    `,
  ],
})
export class WalletDialogComponent {
  readonly data = inject<WalletDialogData | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly walletService = inject(WalletService);
  private readonly toast = inject(ToastService);
  private readonly dialogRef = inject(MatDialogRef<WalletDialogComponent>);

  readonly walletCategories: Array<{ key: WalletCategory; label: string; icon: string }> = [
    { key: 'cash', label: 'Tunai', icon: 'payments' },
    { key: 'bank', label: 'Bank / Rekening', icon: 'account_balance' },
    { key: 'ewallet', label: 'QRIS / E-Wallet', icon: 'qr_code_2' },
    { key: 'card', label: 'Kartu Debit/Kredit', icon: 'credit_card' },
  ];

  readonly walletColors = ['#ea580c', '#2563eb', '#0d9488', '#e0533c', '#9333ea', '#16a34a'];

  readonly isEdit: boolean;
  readonly saving = signal(false);

  name: string;
  category: WalletCategory;
  initialBalance: number;
  initialBalanceText = '';
  color: string;
  private manualColor: boolean;

  constructor() {
    const w = this.data?.wallet;
    this.isEdit = Boolean(w);
    this.name = w?.name ?? '';
    this.category = w?.category ?? 'bank';
    this.initialBalance = w?.initialBalance ?? 0;
    this.initialBalanceText = formatThousandsId(this.initialBalance);
    this.color = w?.color ?? '#2563eb';
    this.manualColor = Boolean(w);
  }

  onBalanceTextChange(raw: string): void {
    const parsed = parseThousandsId(raw);
    this.initialBalance = parsed.value ?? 0;
    this.initialBalanceText = parsed.text;
  }

  get currentIcon(): string {
    return this.walletCategories.find((c) => c.key === this.category)?.icon ?? 'account_balance_wallet';
  }

  private suggestColor(name: string, cat: WalletCategory): string {
    const n = name.toLowerCase();
    if (n.includes('bni')) return '#ea580c';
    if (n.includes('shopee')) return '#e0533c';
    if (n.includes('gopay') || n.includes('dana') || n.includes('jenius')) return '#0d9488';
    if (n.includes('ovo')) return '#9333ea';
    if (n.includes('bca') || n.includes('mandiri') || n.includes('bri')) return '#2563eb';
    if (n.includes('tunai') || n.includes('cash')) return '#16a34a';

    switch (cat) {
      case 'cash':
        return '#16a34a';
      case 'ewallet':
        return '#9333ea';
      case 'card':
        return '#ea580c';
      default:
        return '#2563eb';
    }
  }

  onMetaChange(): void {
    if (!this.manualColor) {
      this.color = this.suggestColor(this.name, this.category);
    }
  }

  pickColor(col: string): void {
    this.color = col;
    this.manualColor = true;
  }

  async save(): Promise<void> {
    if (!this.name.trim()) return;
    this.saving.set(true);
    try {
      if (this.isEdit && this.data?.wallet) {
        await this.walletService.updateWallet(this.data.wallet.id, {
          name: this.name.trim(),
          category: this.category,
          icon: this.currentIcon,
          color: this.color,
        });
        this.toast.success('Dompet berhasil diperbarui');
      } else {
        await this.walletService.createWallet({
          name: this.name.trim(),
          category: this.category,
          initialBalance: Number(this.initialBalance) || 0,
          icon: this.currentIcon,
          color: this.color,
        });
        this.toast.success('Dompet baru berhasil ditambahkan');
      }
      this.dialogRef.close(true);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Gagal menyimpan dompet');
    } finally {
      this.saving.set(false);
    }
  }
}
