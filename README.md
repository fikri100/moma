# moma — Money Management (Angular + Firebase)

Aplikasi pencatatan dan simulasi keuangan multi-bulan & multi-dompet berbasis **Angular (NgModule)**, **Angular Material**, **Chart.js**, dan **Firebase (Spark Plan Gratis)**.

## Fitur Utama

1. **Multi-Sumber Penghasilan (`Gaji` Wajib Ada)**:
   - Setiap bulan selalu memiliki pos `Gaji` (default awal Rp 20.000.000) yang tidak dapat dihapus, ditambah sumber penghasilan tambahan opsional (Bonus, Freelance, dll.).
2. **Simulasi Budget Otomatis 2-Tahap**:
   - **Bagian A (Pengeluaran Wajib)**: nominal tetap.
   - **Bagian B (Alokasi Otomatis)**: persentase dari sisa penghasilan setelah pos wajib (`MAX(0, Sisa) * %`), validasi alokasi 100%, serta pembanding proporsi vs target ideal.
   - Setiap bulan memiliki snapshot budget sendiri (`YYYY-MM`), dengan fitur **Salin Bulan Lalu** dan **Jadikan Template**.
3. **Pelacakan Saldo Masing-Masing Dompet**:
   - Mendukung `Tunai`, `Transfer Bank`, `QRIS / E-Wallet`, `Kartu Debit/Kredit`, serta dompet tambahan.
   - Setiap transaksi (`Pengeluaran`, `Pemasukan`, `Transfer`, `Penyesuaian`) memperbarui saldo dompet secara atomik melalui Firestore `runTransaction`.
4. **Multi-User & Shared Workspace**:
   - Akun pribadi otomatis dibuat saat login pertama kali, dan pengguna dapat membuat workspace bersama (keluarga) serta mengundang anggota via email dengan peran `owner`, `editor`, atau `viewer`.
5. **Tracking Bulanan & Rekap Tahunan**:
   - Realisasi vs Budget per bulan beserta status (`Aman`, `Overbudget`, `Belum Terpakai`) dan Rekap 12 bulan dengan rata-rata bulan aktif serta ekspor CSV.

---

## Cara Setup Firebase (Gratis — Spark Plan)

1. Buka [Firebase Console](https://console.firebase.google.com/) dan buat project baru (tetap di **Spark Plan**).
2. Aktifkan **Authentication**:
   - Masuk ke menu **Build > Authentication > Sign-in method**.
   - Aktifkan provider **Google** dan **Email/Password**.
3. Aktifkan **Cloud Firestore**:
   - Masuk ke menu **Build > Firestore Database > Create database**.
   - Pilih lokasi terdekat (mis. `asia-southeast2` Jakarta / `asia-southeast1` Singapore).
4. Daftarkan **Web App** (`</>`), salin `firebaseConfig`, lalu tempelkan ke:
   - `src/environments/environment.development.ts`
   - `src/environments/environment.ts`
5. Deploy Security Rules & Indexes (setelah login `firebase login` dan pilih project `firebase use <PROJECT_ID>`):
   ```bash
   npx firebase-tools deploy --only firestore
   ```
6. Jalankan aplikasi secara lokal:
   ```bash
   npm start
   ```
7. Build & deploy ke Firebase Hosting:
   ```bash
   npm run build
   npx firebase-tools deploy --only hosting
   ```

## Menjalankan Unit Test

```bash
npx ng test --watch=false
```
