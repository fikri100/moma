import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { formatAppError } from '../../core/utils/error-formatter';

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snack = inject(MatSnackBar);

  success(message: string, duration = 2800): void {
    this.snack.open(message, 'Tutup', {
      duration,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
      panelClass: ['moma-toast', 'toast-success'],
    });
  }

  error(
    errOrMessage: unknown,
    duration = 4000,
    fallback = 'Terjadi kendala saat memproses permintaan.'
  ): void {
    const safeMessage = formatAppError(errOrMessage, fallback);
    this.snack.open(safeMessage, 'Tutup', {
      duration,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
      panelClass: ['moma-toast', 'toast-error'],
    });
  }
}
