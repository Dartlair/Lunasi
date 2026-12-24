# Lunasi v1.0.0 — Rilis Perdana

> Perencana pelunasan hutang pribadi yang tenang, realistis, dan dirancang khusus untuk ekosistem pinjaman Indonesia.

## Ringkasan Fitur Utama

- **Manajemen Hutang & Auto-Calculate**: Preset otomatis untuk **SPinjam**, **SeaBank Pinjam**, **GoPay Pinjam (+ PPN 11%)**, **Kredivo**, dan bunga efektif/anuitas — termasuk perhitungan balik dari nominal cicilan bulanan.
- **Pembayaran di Depan & Prioritas Hutang Ditunda**: Kelola hutang yang sudah dibayar di depan (*Tanpa Potong Sisa* atau *Potong Sisa Hutang*) dengan status pengingat tenang `dibayar_depan`.
- **Skenario Bayar Awal Selang-Seling & Rekomendasi Rotasi Sehat**:
  - Terkunci otomatis agar tidak melebihi **gaji bersih + pendapatan tambahan**.
  - Pengeluaran pokok dan tabungan/dana darurat opsional dan bisa disesuaikan.
  - 3 rekomendasi siap pakai (**Paling Seimbang**, **Lega Maksimal**, **Hemat Bunga Optimal**) yang selalu menyisakan ruang napas bulanan.
  - **Aturan Penyedia Nyata**: **SeaBank Pinjam** (maks. 1× cicilan/bulan atau ditabung di *Dana Tampung* sampai cukup pelunasan total) & **SPinjam** (kelipatan beberapa bulan sekaligus).
- **Simulasi Bertahan Hidup, Limit Pinjaman & Peta Bebas Hutang 100%**: Hitung rekomendasi tarik pinjaman paling ringan dari beberapa sisa limit aktif, batas maksimal tenor & bunga, limit disiplin wajib, dan peta jalan 3 fase menuju 100% lunas.
- **Chart & Timeline Milestone Pelunasan**: Visualisasi kurva penurunan saldo, linimasa Gantt tiap hutang, dan pencapaian 25%/50%/75%/100%.
- **Dompet Multi-Akun, Chat Parser & Bunga Harian**: Catat transaksi lewat bahasa sehari-hari dan hitung bunga harian SeaBank/Jago/blu/Superbank lengkap dengan pajak 20% otomatis.
- **Dual Theme (Terang & Gelap), Laporan Kreditur & PWA**: Tampilan nyaman di mode gelap, ekspor HTML/CSV aman, kunci PIN lokal PBKDF2, serta sinkronisasi cloud per akun Google via Firebase.

## Keamanan & Pengujian

- **Unit Tests**: 65/65 pengujian logika inti (`node:test` + `tsx`) lulus.
- **Type Check**: `npm run lint` (`tsc --noEmit`) lulus tanpa error.
- **Production Build**: `npm run build` lulus.
- **Keamanan Data**: Aturan keamanan Firestore per pemilik (`ownerId`), escaping HTML pada laporan kreditur, netralisasi formula CSV, validasi & normalisasi restore JSON, dan kunci PIN berbasis PBKDF2.

## Cara Membuat Tag & GitHub Release v1.0.0

Setelah menekan tombol **GitHub** untuk menghubungkan/push kode ke `https://github.com/Dartlair/Lunasi.git`, jalankan perintah berikut di terminal lokal untuk membuat tag dan release `v1.0.0`:

```bash
git pull origin main
git tag -a v1.0.0 -m "Lunasi v1.0.0 — Rilis Perdana"
git push origin v1.0.0

# Opsional: buat release langsung via GitHub CLI (gh)
gh release create v1.0.0 \
  --title "Lunasi v1.0.0 — Rilis Perdana" \
  --notes-file .github/RELEASE_NOTES_v1.0.0.md
```
