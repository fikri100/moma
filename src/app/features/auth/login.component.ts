import { Component, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { FirebaseService } from '../../core/services/firebase.service';
import { formatAppError } from '../../core/utils/error-formatter';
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
    return formatAppError(err, 'Gagal memproses login. Silakan periksa kembali data atau koneksi Anda.');
  }
}
