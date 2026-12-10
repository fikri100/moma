const FIREBASE_CODE_MESSAGES: Record<string, string> = {
  // Firebase Auth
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

  // Cloud Firestore / Firebase Services
  'permission-denied': 'Anda tidak memiliki izin untuk mengakses atau mengubah data ini.',
  unauthenticated: 'Sesi login telah berakhir. Silakan masuk kembali.',
  unavailable: 'Layanan sedang tidak dapat dijangkau. Periksa koneksi internet Anda.',
  'deadline-exceeded': 'Koneksi terlalu lama merespons. Silakan coba lagi.',
  'not-found': 'Data yang diminta tidak ditemukan.',
  'already-exists': 'Data tersebut sudah tersedia.',
  'resource-exhausted': 'Batas permintaan tercapai. Tunggu beberapa saat lalu coba lagi.',
  'failed-precondition': 'Terjadi kendala pada kondisi data. Silakan coba beberapa saat lagi.',
  aborted: 'Proses dibatalkan karena bentrok pembaruan. Silakan coba lagi.',
  cancelled: 'Proses dibatalkan.',
};

const RAW_SYSTEM_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /missing or insufficient permissions|permission-denied/i,
    message: 'Anda tidak memiliki izin untuk mengakses atau mengubah data ini.',
  },
  {
    pattern: /client is offline|network-request-failed|failed to fetch|networkerror/i,
    message: 'Koneksi internet bermasalah. Periksa jaringan lalu coba lagi.',
  },
  {
    pattern: /requires an index|failed-precondition/i,
    message: 'Terjadi kendala konfigurasi data. Silakan coba beberapa saat lagi.',
  },
  {
    pattern: /firebaseerror|firebase:\s*error|\(auth\/|firestore\//i,
    message: '',
  },
];

function extractFirebaseCode(err: unknown): string | null {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) {
      const normalized = code.trim().toLowerCase();
      if (normalized.startsWith('firestore/')) {
        return normalized.slice('firestore/'.length);
      }
      return normalized;
    }
  }
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const authMatch = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  if (authMatch) return authMatch[1].toLowerCase();
  const genericMatch = msg.match(/\b([a-z]+\/[a-z0-9-]+)\b/i);
  if (genericMatch && FIREBASE_CODE_MESSAGES[genericMatch[1].toLowerCase()]) {
    return genericMatch[1].toLowerCase();
  }
  return null;
}

/**
 * Converts Firebase/system exceptions into concise, user-friendly Indonesian messages
 * while preserving explicit domain validation errors thrown by application services.
 */
export function formatAppError(
  err: unknown,
  fallback = 'Terjadi kendala saat memproses permintaan. Silakan coba lagi.'
): string {
  const code = extractFirebaseCode(err);
  if (code && FIREBASE_CODE_MESSAGES[code]) {
    return FIREBASE_CODE_MESSAGES[code];
  }

  const rawMsg =
    err instanceof Error ? err.message.trim() : typeof err === 'string' ? err.trim() : '';
  if (!rawMsg) return fallback;

  for (const rule of RAW_SYSTEM_PATTERNS) {
    if (rule.pattern.test(rawMsg)) {
      return rule.message || fallback;
    }
  }

  return rawMsg;
}
