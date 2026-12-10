import { describe, expect, it } from 'vitest';
import { formatAppError } from './error-formatter';

describe('error-formatter', () => {
  it('maps Firebase Auth error codes and messages cleanly', () => {
    const withCode = Object.assign(new Error('Firebase: Error (auth/invalid-credential).'), {
      code: 'auth/invalid-credential',
    });
    expect(formatAppError(withCode)).toBe('Email atau password yang dimasukkan tidak sesuai.');
    expect(formatAppError(new Error('Firebase: Error (auth/popup-closed-by-user).'))).toBe(
      'Proses masuk dengan Google dibatalkan.'
    );
  });

  it('hides raw Firestore / system errors and keeps domain validation errors intact', () => {
    const perm = Object.assign(new Error('FirebaseError: Missing or insufficient permissions.'), {
      code: 'permission-denied',
    });
    expect(formatAppError(perm)).toBe(
      'Anda tidak memiliki izin untuk mengakses atau mengubah data ini.'
    );

    expect(formatAppError('Gagal memuat transaksi: Missing or insufficient permissions.')).toBe(
      'Anda tidak memiliki izin untuk mengakses atau mengubah data ini.'
    );

    expect(
      formatAppError(new Error('FirebaseError: Some internal system detail'), 'Gagal memproses.')
    ).toBe('Gagal memproses.');

    expect(formatAppError(new Error('Minimal harus tersisa 1 dompet atau rekening.'))).toBe(
      'Minimal harus tersisa 1 dompet atau rekening.'
    );
  });
});
