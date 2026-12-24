<div align="center">

# Lunasi

**Perencana pelunasan hutang pribadi yang tenang, realistis, dan dirancang khusus untuk ekosistem pinjaman Indonesia.**

Bantu kamu memetakan cicilan, melihat tanggal bebas hutang dengan jelas, mencatat bunga harian bank digital, dan merencanakan strategi pelunasan tanpa membuat cemas.

![React](https://img.shields.io/badge/React-19-0F5132?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=111C18)
![PWA](https://img.shields.io/badge/PWA-Offline_Ready-0F5132?style=flat-square)
![Tests](https://img.shields.io/badge/Unit_Tests-65_passed-2D6A4F?style=flat-square)
![Version](https://img.shields.io/badge/Release-v1.0.0-0F5132?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-0F5132?style=flat-square)

</div>

---

## Mengapa Lunasi?

Mengelola hutang sering terasa melelahkan karena angka yang tersebar di berbagai aplikasi pinjaman, bunga & biaya admin yang berbeda-beda, hingga rasa intimidatif dari tampilan pengingat yang serba merah.

**Lunasi** hadir dengan pendekatan berbeda:
- **Psikologis lebih tenang** — bahasa yang suportif, warna yang menenangkan, dan fokus pada progres satu cicilan demi satu cicilan.
- **Akurat untuk produk Indonesia** — kalkulator otomatis menyesuaikan skema **SPinjam**, **SeaBank Pinjam**, **GoPay Pinjam (+ PPN 11%)**, dan **Kredivo**.
- **Semua terlihat dalam satu linimasa** — tahu persis kapan setiap hutang lunas dan berapa arus kas bulanan yang langsung bebas.
- **Aman & siap berkembang** — sinkronisasi cloud per pengguna, kunci PIN lokal berbasis PBKDF2, serta migrasi skema otomatis agar data lama tetap aman saat aplikasi diperbarui.

---

## Tangkapan Layar

| Beranda | Ringkasan Hutang |
| :---: | :---: |
| ![Beranda Lunasi](docs/screenshots/landing.png) | ![Dashboard Ringkasan Hutang](docs/screenshots/overview.png) |

| Rincian Hutang Bulanan | Dompet & Bunga Harian (SeaBank) |
| :---: | :---: |
| ![Daftar Hutang Bulanan](docs/screenshots/hutang.png) | ![Dompet dan Pemasukan Bunga Harian](docs/screenshots/dompet-bunga-harian.png) |

### Chart & Timeline Milestone Pelunasan
![Chart dan Timeline Milestone Pelunasan](docs/screenshots/simulasi-timeline.png)

---

## Fitur Utama

### 1. Manajemen Hutang & Auto-Calculate Pinjaman
- Tambah & kelola hutang dengan **tanggal mulai dan selesai tenor** yang akurat.
- Tampilan **cicilan per bulan** di ringkasan maupun tabel hutang.
- Panel **Auto-Calculate** untuk menghitung `Total Awal Hutang` dan `Sisa Pokok Hutang` secara otomatis berdasarkan skema:
  - **SPinjam** (bunga flat + biaya admin di awal)
  - **SeaBank Pinjam** (tanpa biaya admin di awal, cicilan flat presisi)
  - **GoPay Pinjam** (provisi awal + biaya layanan bulanan dengan **PPN 11%**)
  - **Kredivo** (potongan admin di awal + bunga flat bulanan)
  - Skema **bunga efektif (anuitas)** & **perhitungan balik** dari nominal cicilan bulanan.

### 2. Pembayaran di Depan & Prioritas Hutang Ditunda
- **Bayar di Depan & Sisa Tenor**: kelola hutang yang sudah dibayar untuk bulan berjalan atau beberapa bulan ke depan dengan dua opsi:
  - *Tanpa Potong Sisa* (mencatat jadwal lunas bulan ini tanpa mengubah sisa pokok)
  - *Potong Sisa Hutang* (mengurangi sisa pokok sesuai jumlah cicilan yang dibayar)
- Filter khusus **Di Depan** dan status tenang **`dibayar_depan`** di halaman Pengingat (tidak memicu peringatan menunggak).
- Kategori **Hutang Ditunda** untuk pinjaman yang pembayarannya dijadwalkan belakangan hingga hutang utama selesai.

### 3. Chart & Timeline Milestone Pelunasan
- **Kurva penurunan saldo interaktif** (Perbandingan minimum vs dengan pembayaran ekstra) lengkap dengan titik penanda:
  - Hijau: **Lunas Pinjaman**
  - Abu-abu: **Target Progres 25% / 50% / 75%**
  - Amber: **Bebas Hutang 100%**
- **Linimasa Gantt horizontal** tiap hutang dari hari ini hingga lunas, menampilkan nominal cicilan yang bebas setiap bulannya (`+Rp X/bln`).
- **Rangkaian tonggak pencapaian** yang bisa di-hover/diklik untuk menyorot titiknya di grafik.

### 4. Dompet, Catat Cepat via Chat & Bunga Harian Bank Digital
- **Catat transaksi dengan bahasa sehari-hari**:
  ```text
  aku baru beli makanan seharga 50ribu pake gopay
  bunga harian seabank 921
  aku baru gajian senilai 12 juta masuk bca
  transfer 500rb dari bca ke gopay
  ```
- **Pemasukan Bunga Harian**:
  - Preset suku bunga untuk **SeaBank (3,5% p.a.)**, **Bank Jago (3,75% p.a.)**, **blu / Krom (4,0% p.a.)**, dan **Superbank (6,0% p.a.)** — semua bisa diubah manual sesuai promo/tier.
  - Perhitungan otomatis pajak bunga **20%** untuk saldo di atas **Rp 7.500.000** (bisa dinyalakan/dimatikan).
  - Deteksi otomatis selisih hari sejak pencatatan terakhir dan pencatatan **1 klik** yang langsung memperbarui saldo dompet serta riwayat pemasukan.

### 5. Simulasi Keuangan Sehat, Rotasi Selang-Seling & Laporan Kreditur
- Bandingkan strategi **Avalanche** (bunga tertinggi dulu) vs **Snowball** (saldo terkecil dulu).
- **Skenario Bayar Awal Selang-Seling** yang terkunci di bawah **gaji bersih + pendapatan tambahan**, dengan opsi penyesuaian **Pengeluaran Pokok** dan **Tabungan / Dana Darurat**.
- **Rekomendasi Rotasi Sehat & Tidak Menjepit** (**Paling Seimbang**, **Lega Maksimal**, **Hemat Bunga Optimal**) lengkap dengan **1-klik terapkan** dan penggulungan otomatis cicilan lunas.
- **Aturan Penyedia Nyata (SeaBank Pinjam & SPinjam)**:
  - **SeaBank Pinjam**: maks. `1× cicilan / bulan` tanpa bayar dobel; dana ekstra otomatis ditampung hingga cukup untuk **pelunasan total**.
  - **SPinjam**: bayar di depan dalam kelipatan cicilan bulanan (`2×`, `3×`, dst.).
- **Simulasi Bertahan Hidup, Limit Pinjaman & Peta Bebas Hutang 100%**: hitung berapa minimal dana bertahan hidup yang aman ditarik dari sisa limit penyedia termurah, batas maksimal tenor & bunga bulanan, 4 limit disiplin wajib, dan proyeksi tanggal lunas 100% (atau peringatan jujur bila defisit struktural).
- Simulasi **pembayaran ekstra bulanan** dan **bonus/THR satu kali** untuk melihat penghematan bunga & percepatan waktu lunas.
- Kalkulator **Budget Harian Sehat** (pembagian otomatis makan, transport, kebutuhan harian, dan ruang fleksibel) serta target **Dana Darurat** yang menyesuaikan status pengguna.
- **Export Laporan Rencana Pembayaran** (HTML siap cetak/PDF & CSV) yang aman untuk dilampirkan saat berdiskusi atau mengajukan restrukturisasi ke kreditur, lengkap dengan opsi menyembunyikan identitas pribadi.
- **Penghasilan tambahan fleksibel**: tanggal diterimanya penghasilan tambahan dapat diedit agar proyeksi arus kas lebih presisi.

### 6. Onboarding, Keamanan & PWA
- **Wizard Setup Awal** seperti menyiapkan ponsel baru: profil pengguna (usia, status, tujuan), input hutang pertama, dompet, dan rekomendasi strategi yang disesuaikan.
- **Kunci PIN Lokal** menggunakan **PBKDF2** dengan jeda pengamanan bertingkat setelah percobaan gagal berulang.
- **Keamanan Ekspor/Impor**: normalisasi & validasi penuh saat restore JSON, perlindungan terhadap *CSV formula injection*, serta *HTML escaping* pada laporan.
- **Kompatibilitas Migrasi Skema**: struktur data lama otomatis dimigrasi tanpa menghapus atau merusak data yang sudah ada.
- **Mode Pratinjau Tanpa Login**: langsung coba seluruh fitur dengan data contoh sebelum masuk dengan akun Google.
- **Progressive Web App (PWA)**: dapat diinstal ke layar utama HP/desktop dan tetap nyaman dibuka saat koneksi kurang stabil.

---

## Tech Stack

| Lapisan | Teknologi |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8 |
| **Styling & Ikon** | Tailwind CSS 4, Lucide React |
| **Visualisasi Data** | Recharts (AreaChart, BarChart, ReferenceLine/Dot) |
| **Backend & Database** | Firebase Authentication (Google Sign-In) & Cloud Firestore |
| **PWA** | `vite-plugin-pwa` |
| **Pengujian** | `node:test` + `tsx` (65 unit test lulus) |
| **Pendamping Opsional** | Rust (`rust-sync-core`) untuk parsing & sinkronisasi lintas platform |

---

## Struktur Proyek

```text
.
├── src/
│   ├── components/         # UI modular (Ringkasan, Hutang, Dompet, Simulasi, Timeline, Modal)
│   ├── data/               # Data contoh untuk mode pratinjau
│   ├── lib/                # Inisialisasi Firebase & transaksi atomik Firestore
│   ├── utils/              # Kalkulasi hutang, bunga harian, timeline, chat parser, migrasi, PIN, report
│   │   └── *.test.ts       # Unit tests logika inti (65 pengujian)
│   ├── types.ts            # Definisi tipe TypeScript terpusat
│   └── App.tsx             # Shell navigasi, state & ErrorBoundary
├── .github/                # Catatan rilis GitHub v1.0.0
├── rust-sync-core/         # Crate Rust opsional untuk sinkronisasi CLI/Desktop/Mobile
├── docs/screenshots/       # Tangkapan layar aplikasi untuk dokumentasi
├── CHANGELOG.md            # Riwayat perubahan versi (v1.0.0)
├── firebase-blueprint.json # Skema entitas Firestore
├── firestore.rules         # Aturan keamanan Firestore
├── LICENSE                 # Lisensi MIT
└── security_spec.md        # Spesifikasi & catatan audit keamanan
```

---

## Cara Menjalankan secara Lokal

### Prasyarat
- **Node.js** versi 20 atau lebih baru
- **npm** (bawaan Node.js)
- Proyek **Firebase** (opsional jika hanya ingin mencoba mode pratinjau)

### Langkah Instalasi

1. **Clone repositori**
   ```bash
   git clone https://github.com/Dartlair/Lunasi.git
   cd Lunasi
   ```

2. **Install dependensi**
   ```bash
   npm install
   ```

3. **Siapkan konfigurasi environment**
   Salin `.env.example` menjadi `.env.local` dan sesuaikan nilainya jika diperlukan (jangan pernah commit file rahasia/API key ke repositori):
   ```bash
   cp .env.example .env.local
   ```

4. **Jalankan server pengembangan**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000` di browser. Kamu bisa langsung menekan **"Lihat Pratinjau Aplikasi"** untuk menjelajahi semua fitur dengan data contoh.

### Perintah Penting

```bash
npm run dev       # Jalankan dev server di port 3000
npm run lint      # Pengecekan tipe TypeScript (tsc --noEmit)
npm run build     # Build produksi ke folder dist/
npm run preview   # Pratinjau hasil build produksi

# Jalankan seluruh unit test logika inti
npx tsx --test src/utils/*.test.ts
```

---

## Konfigurasi & Keamanan Firebase

Jika kamu ingin mengaktifkan login Google dan sinkronisasi cloud di proyek Firebase milikmu sendiri:
1. Buat proyek di [Firebase Console](https://console.firebase.google.com/).
2. Aktifkan **Authentication** dengan provider **Google**.
3. Aktifkan **Cloud Firestore** dan sesuaikan konfigurasi klien di `firebase-applet-config.json`.
4. Deploy dan **tinjau kembali** aturan keamanan di `firestore.rules` (termasuk mengaktifkan Firebase App Check jika aplikasi dipublikasikan secara luas) sebelum digunakan oleh banyak pengguna.

---

## Crate Pendamping Rust (Opsional)

Folder [`rust-sync-core/`](./rust-sync-core/README.md) menyediakan crate Rust pendamping yang selaras dengan skema ekspor JSON Lunasi untuk kebutuhan CLI, desktop, maupun mobile di masa depan:

```bash
cd rust-sync-core
cargo test
cargo run -- chat "aku baru beli makanan seharga 50ribu"
```

---

## Ide Pengembangan Selanjutnya

Kontribusi, saran fitur, dan laporan bug sangat terbuka! Beberapa area menarik untuk dikembangkan bersama:
- Import mutasi rekening otomatis (CSV/PDF e-statement bank)
- Notifikasi pengingat jatuh tempo berbasis Web Push
- Multi-profil keluarga / pasangan dengan pemisahan privasi
- Dukungan penuh sinkronisasi Tauri desktop menggunakan `rust-sync-core`

---

## Lisensi

Proyek ini dirilis di bawah lisensi [MIT](./LICENSE).

<div align="center">

Dibuat dengan harapan setiap cicilan terasa lebih ringan untuk direncanakan dan diselesaikan.

</div>
