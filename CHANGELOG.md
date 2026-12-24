# Changelog

Semua perubahan penting pada proyek **Lunasi** didokumentasikan di file ini.
Format mengikuti prinsip [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/) dan [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-23

Rilis perdana **Lunasi v1.0.0** — perencana pelunasan hutang pribadi dan arus kas yang tenang, realistis, dan dirancang untuk ekosistem pinjaman Indonesia.

### Ditambahkan
- **Manajemen Hutang & Auto-Calculate Pinjaman**
  - Perhitungan otomatis `Total Awal Hutang` dan `Sisa Pokok Hutang` (termasuk perhitungan balik dari nominal cicilan bulanan).
  - Preset skema **SPinjam**, **SeaBank Pinjam**, **GoPay Pinjam (+ PPN 11%)**, **Kredivo**, dan pinjaman bunga efektif/anuitas.
  - Tanggal mulai & selesai tenor, tampilan cicilan per bulan di ringkasan maupun tabel hutang.
- **Pembayaran di Depan & Prioritas Hutang Ditunda**
  - Dukungan pembayaran di depan dengan pilihan *Tanpa Potong Sisa* atau *Potong Sisa Hutang*.
  - Filter khusus **Di Depan** dan status tenang `dibayar_depan` di halaman Pengingat.
  - Prioritas **Hutang Ditunda** untuk menunda simulasi pembayaran hutang tertentu sampai hutang utama lunas.
- **Skenario Bayar Awal Selang-Seling & Rekomendasi Rotasi Sehat**
  - Simulasi pembayaran awal bergilir (`Selang-Seling 1 Hutang`, `2 Hutang Bergilir`, `Urutan Fokus`) dengan penguncian batas ketat `total keluar <= gaji bersih + pendapatan tambahan`.
  - Pengaturan opsional **Pengeluaran Pokok** dan **Tabungan / Dana Darurat** dengan grafik komposisi arus kas bulan ke-1.
  - Panel **Rekomendasi Rotasi Sehat & Tidak Menjepit** (**Paling Seimbang**, **Lega Maksimal**, **Hemat Bunga Optimal**) yang selalu menyisakan ruang napas bulanan dan otomatis menggulung cicilan yang sudah lunas.
  - **Aturan Penyedia Nyata (SeaBank Pinjam & SPinjam)**
  - Deteksi otomatis aturan pembayaran awal per penyedia (dapat diubah manual per hutang):
    - **SeaBank Pinjam**: maksimal `1× cicilan / bulan` tanpa bayar dobel; kelebihan dana otomatis ditabung ke *Dana Tampung Pelunasan Total* hingga cukup untuk lunas total sekaligus.
    - **SPinjam**: pembayaran di depan dalam kelipatan cicilan bulanan (`2×`, `3×`, dst.).
  - Panduan strategi **Aturan Strategi per Penyedia Pinjaman** di halaman **Strategi**.
- **Simulasi Bertahan Hidup, Limit Pinjaman & Peta Bebas Hutang 100%**
  - Rekomendasi jumlah pinjaman bertahan hidup paling hemat dari beberapa sumber limit aktif (SeaBank, SPinjam, Kredivo, GoPay Pinjam, atau sumber kustom).
  - Penentuan batas maksimal tenor & bunga bulanan aman, 4 limit disiplin wajib, serta simulasi end-to-end 3 fase hingga bebas hutang 100%.
- **Chart & Timeline Milestone Pelunasan**
  - Kurva perbandingan penurunan saldo interaktif (minimum vs ekstra), linimasa Gantt horizontal tiap hutang, serta tonggak pencapaian 25%/50%/75%, lunas per hutang, dan bebas hutang 100%.
- **Dompet Multi-Akun, Catat via Chat & Bunga Harian**
  - Catat pemasukan, pengeluaran, dan transfer dengan bahasa sehari-hari Indonesia.
  - Preset bunga harian **SeaBank (3,5% p.a.)**, **Bank Jago (3,75% p.a.)**, **blu / Krom (4,0% p.a.)**, dan **Superbank (6,0% p.a.)** dengan pajak bunga otomatis 20% di atas saldo Rp 7.500.000.
- **Tema Gelap (Dark Mode), Keamanan & PWA**
  - Antarmuka *calm fintech* dual-theme (terang & gelap) tanpa kilatan putih saat hover/fokus.
  - Firebase Authentication (Google Sign-In) & Cloud Firestore per pengguna, kunci PIN lokal PBKDF2, ekspor laporan kreditur (HTML/CSV) aman dari XSS & formula injection, serta dukungan PWA offline-ready.
  - Crate pendamping opsional `rust-sync-core` yang kompatibel dengan ekspor JSON Lunasi.

### Diperbaiki
- Memperbaiki crash `TypeError: Cannot assign to read only property '0'` saat mengurutkan titik milestone di `PayoffMilestoneTimeline`.
- Memastikan perhitungan simulasi bayar awal selang-seling menggulung cicilan yang sudah lunas sambil tetap menjaga ruang napas bulanan.
- Memperbaiki seluruh override warna hover/fokus dan garis milestone di mode gelap.
