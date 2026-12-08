import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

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

  error(message: string, duration = 4000): void {
    this.snack.open(message, 'Tutup', {
      duration,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
      panelClass: ['moma-toast', 'toast-error'],
    });
  }
}
