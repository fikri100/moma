import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../components/confirm-dialog.component';

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly dialog = inject(MatDialog);

  async ask(data: ConfirmDialogData): Promise<boolean> {
    const res = await firstValueFrom(
      this.dialog
        .open(ConfirmDialogComponent, {
          width: '380px',
          maxWidth: '92vw',
          panelClass: 'moma-rounded-dialog',
          data,
        })
        .afterClosed()
    );
    return Boolean(res);
  }
}
