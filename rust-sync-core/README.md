# Lunasi Sync Core (Rust)

Crate pendamping berbasis **Rust** untuk sinkronisasi lintas platform (Desktop Windows/macOS/Linux via Tauri, CLI, atau mobile via UniFFI) dengan skema JSON (`schemaVersion: "1.1"`) dan Firebase Firestore yang selaras dengan aplikasi web Lunasi.

## Cara Menjalankan

```bash
cd rust-sync-core
cargo test
cargo build --release

# Uji parser chat Bahasa Indonesia
cargo run -- chat "aku baru beli makanan seharga 50ribu"

# Baca & hitung proyeksi dari file ekspor aplikasi web Lunasi
cargo run -- ../lunasi-sync-2026-12-22.json
```

## Sinkronisasi Cloud Lintas Platform
1. Di aplikasi web Lunasi, klik **Akun, Data & Keamanan** lalu gunakan **Ekspor JSON** (kompatibel mundur dengan field opsional `interestType`, `adminFeeMonthly`, `tenorMonths`, `walletId`, `linkedTxId`, `emergencyFundGoal`, dan `emergencyFundCurrent`).
2. Untuk sinkronisasi langsung, sambungkan crate ini ke **Firebase Firestore REST API** menggunakan `projectId` dan `firestoreDatabaseId` dari `firebase-applet-config.json` dengan Bearer token Google OAuth pengguna.
3. Aktifkan **Firebase App Check** di Firebase Console apabila aplikasi dipublikasikan luas untuk melindungi kuota Firestore dari akses non-resmi.
