import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'rupiah',
  standalone: false,
})
export class RupiahPipe implements PipeTransform {
  transform(value: number | null | undefined, showZero = true): string {
    const num = Number(value ?? 0);
    if (!showZero && num === 0) return '-';
    const abs = Math.abs(Math.round(num));
    const formatted = abs.toLocaleString('id-ID');
    return num < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
  }
}
