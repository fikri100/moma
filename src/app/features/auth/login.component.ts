import { Component, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { FirebaseService } from '../../core/services/firebase.service';
import { ToastService } from '../../shared/services/toast.service';

@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class LoginComponent {
  readonly fb = inject(FirebaseService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  email = '';
  password = '';
  displayName = '';
  readonly mode = signal<'login' | 'register'>('login');
  readonly hidePassword = signal(true);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  switchMode(next: 'login' | 'register'): void {
    this.mode.set(next);
    this.errorMessage.set('');
  }

  constructor() {
    effect(() => {
      if (this.auth.authReady() && this.auth.isAuthenticated()) {
        this.router.navigate(['/dashboard']);
      }
    });
  }

  async loginGoogle(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.auth.loginWithGoogle();
      await this.router.navigate(['/dashboard']);
    } catch (err: unknown) {
      this.errorMessage.set(this.formatError(err));
    } finally {
      this.loading.set(false);
    }
  }

  async loginEmail(): Promise<void> {
    if (!this.email || !this.password) return;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.auth.loginWithEmail(this.email, this.password);
      await this.router.navigate(['/dashboard']);
    } catch (err: unknown) {
      this.errorMessage.set(this.formatError(err));
    } finally {
      this.loading.set(false);
    }
  }

  async forgotPassword(): Promise<void> {
    const cleanEmail = this.email.trim();
    if (!cleanEmail) {
      this.errorMessage.set('Masukkan alamat email terlebih dahulu untuk reset password.');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.auth.sendPasswordReset(cleanEmail);
      this.toast.success(`Link reset password dikirim ke ${cleanEmail}. Cek inbox atau spam.`);
    } catch (err: unknown) {
      this.errorMessage.set(this.formatError(err));
    } finally {
      this.loading.set(false);
    }
  }

  async registerEmail(): Promise<void> {
    if (!this.email || !this.password || !this.displayName.trim()) return;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      await this.auth.registerWithEmail(this.email, this.password, this.displayName);
      this.toast.success('Akun berhasil dibuat! Workspace default telah disiapkan.');
      await this.router.navigate(['/dashboard']);
    } catch (err: unknown) {
      this.errorMessage.set(this.formatError(err));
    } finally {
      this.loading.set(false);
    }
  }

  private formatError(err: unknown): string {
    const code = this.extractAuthCode(err);
    const messages: Record<string, string> = {
      'auth/invalid-credential': 'Email atau password yang dimasukkan tidak sesuai.',
      'auth/wrong-password': 'Email atau password yang dimasukkan tidak sesuai.',
      'auth/user-not-found': 'Akun dengan email tersebut belum terdaftar.',
      'auth/invalid-email': 'Format alamat email tidak valid.',
      'auth/missing-email': 'Masukkan alamat email terlebih dahulu.',
      'auth/missing-password': 'Masukkan password terlebih dahulu.',
      'auth/email-already-in-use': 'Email ini sudah terdaftar. Silakan masuk dengan akun tersebut.',
      'auth/weak-password': 'Password terlalu lemah. Gunakan minimal 6 karakter.',
      'auth/too-many-requests': 'Terlalu banyak percobaan gagal. Tunggu beberapa saat lalu coba lagi.',
      'auth/network-request-failed': 'Koneksi internet bermasalah. Periksa jaringan lalu coba lagi.',
      'auth/user-disabled': 'Akun ini telah dinonaktifkan.',
      'auth/popup-closed-by-user': 'Proses masuk dengan Google dibatalkan.',
      'auth/cancelled-popup-request': 'Proses masuk dengan Google dibatalkan.',
      'auth/popup-blocked': 'Jendela login Google terblokir browser. Izinkan popup lalu coba lagi.',
      'auth/account-exists-with-different-credential':
        'Email ini sudah terdaftar dengan metode masuk lain. Coba masuk dengan email & password.',
      'auth/unauthorized-domain': 'Domain aplikasi belum diizinkan untuk login.',
      'auth/operation-not-allowed': 'Metode login ini belum diaktifkan.',
    };
    if (code && messages[code]) {
      return messages[code];
    }
    return 'Gagal memproses login. Silakan periksa kembali data atau koneksi Anda.';
  }

  private extractAuthCode(err: unknown): string | null {
    if (err && typeof err === 'object' && 'code' in err) {
      const code = (err as { code?: unknown }).code;
      if (typeof code === 'string' && code) return code;
    }
    if (err instanceof Error) {
      const match = err.message.match(/\((auth\/[a-z0-9-]+)\)/i);
      if (match) return match[1].toLowerCase();
    }
    return null;
  }
}
