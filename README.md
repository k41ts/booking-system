# Booking Cuy: marketplace booking (demo)

Satu tempat buat booking apa pun yang disewa per jam atau per sesi: **futsal & mini soccer, padel, badminton, tenis, biliar, rental PS, karaoke, studio foto, barbershop, salon**. Pelanggan bisa cari, filter, dan booking di semua bisnis dari satu halaman. Setiap bisnis punya dashboard sendiri dengan cabang, staf, harga, member dan voucher.

**Bisnis tidak bisa daftar sendiri.** Calon mitra menghubungi tim platform lewat halaman `/mitra`. Tim platform (role `platform`) yang membuat bisnis, akun owner, cabang, unit dan layanan dari menu **Semua bisnis**. Setelah itu owner cukup mengubah harga, jam buka, blokir, member, voucher, staf dan profil bisnis. Owner tidak bisa menambah cabang, unit atau layanan sendiri.

> **Ini versi demo.** Pembayaran memakai **simulasi payment gateway** bawaan: tidak ada uang yang berpindah dan tidak ada provider pembayaran yang dipakai. Notifikasi WhatsApp juga simulasi (dicatat di dashboard, tidak dikirim).

## Fitur

**Pelanggan**
- Pilih cabang, layanan/paket (kalau ada), tanggal, lapangan/studio/kapster dan jam di grid yang update real-time.
- Harga dihitung server: harga per jam (jam sibuk, weekend, per lapangan) atau harga paket tetap, diskon member otomatis dari nomor HP, dan kode voucher.
- Bayar DP atau lunas lewat halaman pembayaran simulasi (QRIS, Virtual Account BCA/BNI/Mandiri, GoPay/OVO/ShopeePay).
- Halaman booking dengan kode + QR, riwayat pembayaran, **batal sendiri** (refund sesuai kebijakan cabang) dan **ganti jadwal sendiri**.
- Cek booking pakai kode + nomor HP.
- Daftar/masuk (opsional): data diri terisi otomatis dan semua booking ada di **Booking saya** (`/akun`). Tanpa akun tetap bisa booking.

**Tim platform**
- Daftar semua bisnis (sembunyikan/tayangkan), buat bisnis baru beserta akun owner-nya, pindah ke bisnis mana pun untuk mengatur cabang, unit, layanan dan harga. Atur nama, tagline, warna dan WhatsApp marketplace.

**Staf bisnis** (owner / admin cabang / kasir)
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
npm run seed                        # terminal 2: data demo marketplace (MENGHAPUS isi emulator)
npm run dev                         # http://localhost:3000
```

Data demo: 17 bisnis fiktif di 10 kategori, 25 cabang di Jabodetabek dan Bandung. Setiap lapangan, meja, room, kapster dan layanan punya foto. Isinya juga booking 2 minggu ke belakang sampai seminggu ke depan, member, voucher, dan pesan WA contoh. Total ±12 ribu dokumen, masih di bawah kuota tulis harian paket Spark (20 ribu). Foto diambil dari [Pexels](https://www.pexels.com/license/), gratis dipakai tanpa atribusi, dan di-load dari CDN Pexels.

| Akun (password `demo12345`) | Role |
| --- | --- |
| `platform@demo.test` | Tim platform: semua bisnis |
| `owner@demo.test` | Owner Arena Kita (futsal), semua cabangnya |
| `admin.kemang@demo.test` | Admin cabang Arena Kita Kemang |
| `kasir.bsd@demo.test` | Kasir Arena Kita BSD |
| `owner.<id-bisnis>@demo.test` (mis. `owner.rally-padel`, `owner.kapten-barber`, `owner.cue-lounge`) | Owner bisnis lain |
| `pelanggan@demo.test` | Pelanggan dengan riwayat booking di beberapa bisnis |

Buat dicoba saat demo:
- Nomor member: `081299990000` (Gold, diskon 20%).
- Voucher Arena Kita: `HEMAT20` (20% maks Rp50.000), `POTONG25K` (min. Rp100.000), `SEKALI` (kuota 1, buat nunjukin kuota habis). Bisnis lain: `HEMAT10`.
- Member dan voucher berlaku per bisnis; nomor yang sama bisa jadi member di beberapa bisnis.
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

Istilah di layar (Lapangan, Meja, Unit, Room, Studio, Kapster, Stylist) diambil dari `src/lib/vertical.ts` sesuai kategori bisnisnya.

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
- `bookings`, `payments`, `notifications`, `auditLogs` hanya untuk staf cabang terkait. `members` dan `vouchers` hanya untuk staf bisnis pemiliknya. Pelanggan yang login hanya bisa membaca booking dari akunnya sendiri. Role, bisnis dan cabang ada di custom claims Firebase Auth (`{role, businessId, branchIds}`) dan dicek di rules maupun API.
- Halaman booking `/booking/{id}` memakai ID acak 20 karakter dan menyamarkan nomor HP; batal/ganti jadwal wajib mengonfirmasi nomor HP pemesan.

### Role

| | Platform | Owner | Admin cabang | Kasir |
| --- | --- | --- | --- | --- |
| Booking, check-in, pelunasan, pindah jadwal, pengingat WA | semua bisnis | semua cabangnya | cabangnya | cabangnya |
| Batalkan booking, refund | ✓ | ✓ | ✓ | |
| Laporan, member, log aktivitas | ✓ | ✓ | cabangnya | |
| Harga, jam buka, kebijakan, blokir, edit unit & layanan | ✓ | ✓ | cabangnya | |
| Voucher, staf, profil bisnis | ✓ | ✓ | | |
| Tambah bisnis, cabang, unit, layanan; pengaturan marketplace | ✓ | | | |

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
src/app/admin/        dashboard staf + /admin/platform (tim platform)
src/app/akun/         Booking saya (pelanggan)
src/app/mitra/        halaman calon mitra
scripts/seed.ts       data demo marketplace (10 kategori, foto Pexels)
tests/                unit, integration (emulator), rules, e2e
```

## Deploy demo untuk klien

1. Buat project Firebase, aktifkan Authentication (email/password) dan Firestore (region `asia-southeast2` Jakarta).
2. `firebase deploy --only firestore:rules,firestore:indexes --project <id>`
3. Deploy ke Vercel dengan env dari `.env.example`: `NEXT_PUBLIC_FIREBASE_*` dari config web app, `FIREBASE_SERVICE_ACCOUNT` (JSON service account satu baris), `NEXT_PUBLIC_USE_EMULATORS=false`, hapus `*_EMULATOR_HOST`, isi `PAYMENT_SIMULATOR_SECRET` dengan string acak (wajib di production) dan `PUBLIC_BASE_URL` dengan URL Vercel-nya.
4. Buat akun tim platform pertama: buat user di Firebase Console, lalu set custom claim `{ "role": "platform", "businessId": "", "branchIds": [] }` (misalnya lewat skrip kecil dengan firebase-admin). Setelah itu bisnis, akun owner, cabang, unit dan layanan dibuat dari `/admin/platform`. Atau isi data demo dengan `npm run seed:production` (tambah `--reset` untuk menghapus data lama).
