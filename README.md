# Booking Online (white-label, demo)

Sistem booking untuk usaha berbasis jadwal: **lapangan futsal, studio foto, barbershop, salon**. Satu codebase, di-deploy per klien. Jenis usaha, nama, logo dan warna diatur dari dashboard, dan istilah di layar ikut menyesuaikan (Lapangan / Studio / Kapster / Stylist).

> **Ini versi demo.** Pembayaran memakai **simulasi payment gateway** bawaan: tidak ada uang yang berpindah dan tidak ada provider pembayaran yang dipakai. Notifikasi WhatsApp juga simulasi (dicatat di dashboard, tidak dikirim).

## Fitur

**Pelanggan**
- Pilih cabang, layanan/paket (kalau ada), tanggal, lapangan/studio/kapster dan jam di grid yang update real-time.
- Harga dihitung server: harga per jam (jam sibuk, weekend, per lapangan) atau harga paket tetap, diskon member otomatis dari nomor HP, dan kode voucher.
- Bayar DP atau lunas lewat halaman pembayaran simulasi (QRIS, Virtual Account BCA/BNI/Mandiri, GoPay/OVO/ShopeePay).
- Halaman booking dengan kode + QR, riwayat pembayaran, **batal sendiri** (refund sesuai kebijakan cabang) dan **ganti jadwal sendiri**.
- Cek booking pakai kode + nomor HP.

**Staf** (owner / admin cabang / kasir)
- Kalender per cabang, booking walk-in/telepon, **booking rutin mingguan** (2-12 minggu, minggu yang bentrok dilewati), check-in, pelunasan, pindah jadwal, batal, **refund**, kirim pengingat WA.
- Daftar booking + export CSV, **laporan** (pendapatan per hari, okupansi, jam ramai, sumber booking, diskon, pelanggan teratas, perbandingan cabang).
- **Member** (diskon %, tier, masa berlaku, per cabang), **voucher** (persen/nominal, maks potongan, min. transaksi, kuota, periode, per cabang).
- **Notifikasi WA** (kotak keluar simulasi): konfirmasi, menunggu bayar, batal, ganti jadwal, refund, pengingat.
- Master data: cabang (jam buka, DP, kebijakan batal/ganti jadwal), lapangan/studio/kapster, **layanan/paket** (durasi + harga tetap atau per jam), aturan harga, blokir jadwal. Staf + role, branding, log aktivitas.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind v4 · Firebase Auth + Firestore · firebase-admin di route handlers · Vitest · Playwright.

## Menjalankan di lokal

Butuh Node 20+, Java 21 (untuk emulator Firestore) dan Firebase CLI (`npm i -g firebase-tools`).

```bash
npm install
cp .env.example .env.local          # nilai default sudah cocok untuk emulator
npm run emulators                   # terminal 1: Firestore :8180, Auth :9199, UI :4010
npm run seed                        # terminal 2: demo futsal (MENGHAPUS isi emulator)
npm run dev                         # http://localhost:3000
```

Demo jenis usaha lain (pakai satu per satu, seed menghapus data sebelumnya):

```bash
npm run seed -- --vertical=studio       # Snapshot Studio: paket foto, studio, slot 30 menit
npm run seed -- --vertical=barbershop   # Kapten Barber: layanan per kapster, slot 30 menit
npm run seed -- --vertical=futsal       # Arena Kita: lapangan per jam, harga jam sibuk
```

Setiap demo berisi 2 cabang, booking yang akan datang, riwayat ±45 hari (buat laporan), member, voucher dan pesan WA contoh.

| Akun (password `demo12345`) | Role |
| --- | --- |
| `owner@demo.test` | Owner, semua cabang |
| `admin.<cabang-1>@demo.test` (mis. `admin.kemang`, `admin.senopati`, `admin.tebet`) | Admin cabang |
| `kasir.<cabang-2>@demo.test` (mis. `kasir.bsd`, `kasir.dago`, `kasir.depok`) | Kasir |

Buat dicoba saat demo:
- Nomor member: `081299990000` (Gold, diskon 20%).
- Voucher: `HEMAT20` (20% maks Rp50.000), `POTONG25K` (min. Rp100.000), `SEKALI` (kuota 1, buat nunjukin kuota habis).
- Di halaman bayar: **Bayar berhasil**, **Gagal**, atau **Biarkan expired**.

Port emulator sengaja bukan default (8080/9099) supaya tidak bentrok dengan project Firebase lain di mesin yang sama.

## Test

```bash
npm run test        # unit: harga, diskon member/voucher, ketersediaan slot, zona waktu WIB
npm run test:emu    # emulator: anti double booking, kuota voucher, pembayaran, refund,
                    #           booking rutin, layanan, batal/ganti jadwal pelanggan, security rules
npm run test:e2e    # Playwright: alur pelanggan + staf di browser (desktop + HP), termasuk demo barbershop
npm run test:all
```

`test:emu` dan `test:e2e` menyalakan emulator sendiri lewat `firebase emulators:exec`. Matikan `npm run emulators` dulu kalau sedang jalan, atau jalankan `npx vitest run tests/integration tests/rules` / `npx playwright test` langsung terhadap emulator yang sudah hidup.

## Cara kerjanya

### Satu mesin untuk semua jenis usaha

Yang dibooking selalu **resource** (lapangan, studio, kapster) dalam **slot** (durasi slot per cabang: 30/60/90/120 menit). Cabang bisa menjual:
- **per slot** (futsal): pelanggan pilih beberapa jam berurutan, harga dari aturan harga (prioritas tertinggi menang; seri dimenangkan aturan yang menyebut resource tertentu), atau
- **per layanan/paket** (studio, barbershop): pelanggan pilih layanan dulu; durasinya tetap, harganya tetap atau dihitung dari harga per jam, dan bisa dibatasi ke resource tertentu (misal "Coloring" hanya untuk senior barber).

Istilah di layar diambil dari `src/lib/vertical.ts` sesuai jenis usaha di pengaturan.

### Anti double booking

Setiap slot punya satu dokumen kunci dengan ID tetap: `slotLocks/{cabang}_{resource}_{yyyyMMdd}_{HHmm}`. Semua perubahan jadwal berjalan di Firestore transaction (`src/lib/booking/engine.ts`) yang membaca dokumen kunci itu dulu, jadi dua request untuk slot yang sama tidak mungkin dua-duanya berhasil. Test menembak 20 request bersamaan ke satu slot dan memastikan tepat satu yang berhasil. Kuota voucher dicek dan dihitung di transaction yang sama, sehingga voucher berkuota 1 yang dipakai 5 orang bersamaan hanya lolos sekali.

Booking online menahan slot 15 menit (`BOOKING_HOLD_SECONDS`). Kunci yang lewat batas dianggap kosong (*lazy expiry*), jadi tidak perlu cron atau Cloud Functions. Saat slotnya diambil orang lain, booking lama ditandai kedaluwarsa dan pemakaian vouchernya dikembalikan. Kalau pembayaran masuk setelah slotnya terisi, booking ditandai **Perlu refund** dan staf bisa memproses refund dari detail booking.

Harga, diskon dan DP selalu dihitung di server; client hanya mengirim slot, layanan dan kode voucher.

### Simulasi pembayaran

`src/lib/payments/simulator.ts`. Alurnya sama seperti payment gateway sungguhan, supaya demo terasa nyata:

1. Booking online membuat tagihan dan mengarahkan pelanggan ke halaman bayar `/bayar/{id}`.
2. Tombol simulasi meminta "server gateway" (`/api/simulator/{id}`) mengirim notifikasi bertanda tangan HMAC ke `/api/payments/webhook`.
3. Webhook memverifikasi tanda tangan, mengecek nominal, lalu mengonfirmasi (atau membatalkan) booking. Notifikasi yang dikirim ulang tidak mengubah apa pun.

Refund (pembatalan pelanggan, booking bermasalah) dicatat sebagai pembayaran bertipe `refund`, juga simulasi.

### Notifikasi WhatsApp (simulasi)

`src/lib/server/notify.ts` menyusun pesan dari template dan menyimpannya di koleksi `notifications`. Dashboard menampilkannya di menu **Notifikasi WA** seperti tampilan chat. Gagal mencatat notifikasi tidak pernah menggagalkan booking.

### Keamanan data

- Semua penulisan lewat API Next.js (firebase-admin). Client tidak pernah menulis ke Firestore; `firestore.rules` hanya memberi akses baca.
- Publik hanya bisa membaca katalog (cabang, resource, layanan, harga, blokir, branding) dan kunci slot, yang tidak berisi data pribadi.
- `bookings`, `payments`, `notifications`, `auditLogs` hanya untuk staf cabang terkait; `members` dan `vouchers` hanya untuk staf. Role dan cabang ada di custom claims Firebase Auth dan dicek di rules maupun API.
- Halaman booking `/booking/{id}` memakai ID acak 20 karakter dan menyamarkan nomor HP; batal/ganti jadwal wajib mengonfirmasi nomor HP pemesan.

### Role

| | Owner | Admin cabang | Kasir |
| --- | --- | --- | --- |
| Booking, check-in, pelunasan, pindah jadwal, pengingat WA | semua cabang | cabangnya | cabangnya |
| Batalkan booking, refund | ✓ | ✓ | |
| Laporan, member, log aktivitas | ✓ | cabangnya | |
| Resource, layanan, harga, jam buka, kebijakan, blokir | ✓ | cabangnya | |
| Tambah cabang, voucher, staf, branding & jenis usaha | ✓ | | |

## Struktur

```
src/lib/booking/      engine (transaction), availability, pricing + diskon (fungsi murni)
src/lib/payments/     simulator pembayaran
src/lib/server/       auth (ID token + claims), audit log, notifikasi WA simulasi
src/lib/vertical.ts   istilah per jenis usaha
src/app/api/          route publik (quote, booking, aksi pelanggan, simulator, webhook) + /api/admin/*
src/app/book/         alur booking pelanggan
src/app/bayar/        halaman pembayaran simulasi
src/app/booking/      status booking, batal / ganti jadwal
src/app/admin/        dashboard staf
scripts/seed.ts       data demo (futsal, studio, barbershop)
tests/                unit, integration (emulator), rules, e2e
```

## Deploy demo untuk klien

1. Buat project Firebase, aktifkan Authentication (email/password) dan Firestore (region `asia-southeast2` Jakarta).
2. `firebase deploy --only firestore:rules,firestore:indexes --project <id>`
3. Deploy ke Vercel dengan env dari `.env.example`: `NEXT_PUBLIC_FIREBASE_*` dari config web app, `FIREBASE_SERVICE_ACCOUNT` (JSON service account satu baris), `NEXT_PUBLIC_USE_EMULATORS=false`, hapus `*_EMULATOR_HOST`, isi `PAYMENT_SIMULATOR_SECRET` dengan string acak (wajib di production) dan `PUBLIC_BASE_URL` dengan URL Vercel-nya.
4. Buat akun owner pertama: buat user di Firebase Console, lalu set custom claim `{ "role": "owner", "branchIds": [] }` (misalnya lewat skrip kecil dengan firebase-admin). Sisanya (jenis usaha, cabang, resource, layanan, harga, staf, branding) diatur dari `/admin`.
