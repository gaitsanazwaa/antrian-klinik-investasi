# Sistem Antrian Internal Klinik Investasi

Versi simple real-time untuk kebutuhan internal Klinik Investasi DPMPTSP Kota Surabaya.

## Konsep
- Satu antrean umum: 001, 002, 003, dst.
- Tidak ada petugas/loket/seri 5A-5B.
- Tombol "Panggil Berikutnya" selalu mengambil nomor menunggu berikutnya.
- Nomor berikutnya tidak menunggu nomor sebelumnya selesai.
- Beberapa nomor dapat berstatus "Sedang Dilayani" secara bersamaan.
- Data otomatis dipisahkan berdasarkan tanggal, sehingga setiap hari mulai lagi dari 001 dan history hari sebelumnya tetap tersimpan.
- Firebase Realtime Database menjadi sumber data bersama antar perangkat.

## Firebase
Konfigurasi Firebase sudah diarahkan ke project `antrian-klinik-investasi`.
Database path harian berbentuk:
`klinik-investasi-antrian/days/YYYY-MM-DD`

## Deployment
Project ini adalah static HTML/CSS/JS dan siap dideploy ke Vercel. Jika repository GitHub sudah terhubung ke Vercel, cukup push file versi ini ke branch production; Vercel akan membuat deployment baru pada URL yang sama.


## Fitur terbaru
- Hapus antrean yang masih Menunggu.
- Antrean yang sudah dipanggil tetap dipertahankan agar riwayat tidak rusak.
- Penghapusan tersinkron real-time ke Firebase.


## Status antrean
Nomor yang dipanggil langsung berstatus **Selesai**. Sistem tidak menggunakan status Sedang Dilayani, sehingga tombol Panggil Berikutnya dapat terus digunakan tanpa menunggu nomor sebelumnya.
