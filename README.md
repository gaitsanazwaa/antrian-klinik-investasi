# Sistem Antrian Internal Klinik Investasi — Real-time

Versi deployable yang menggunakan Firebase Realtime Database sebagai satu-satunya sumber data. Tidak ada mode lokal/localStorage sebagai sumber data.

## Firebase
Project: antrian-klinik-investasi
Database: https://antrian-klinik-investasi-default-rtdb.firebaseio.com

## Struktur data
Data antrean dipisahkan otomatis berdasarkan tanggal WIB:

klinik-investasi-antrian/
  days/
    YYYY-MM-DD/
      counters/
        5A: number
        5B: number
      queue/
        <id>/...

Nomor 5A dan 5B otomatis kembali mulai dari 001 pada tanggal baru. Riwayat tanggal sebelumnya tetap tersimpan.

## Fitur real-time
- Tambah antrean
- Panggil berikutnya
- Panggil antrean tertentu
- Selesaikan / lewati antrean
- Monitoring nomor berjalan
- Sinkronisasi otomatis antar laptop/HP/TV
- History berdasarkan tanggal atau seluruh tanggal
- Laporan statistik harian

## Cara menjalankan
Buka `index.html` melalui web server/static hosting. Jangan mengandalkan file:// untuk deployment produksi.

## Deploy
Folder `klinik-source` dapat di-deploy ke Vercel/Netlify/Firebase Hosting sebagai static site. Untuk Vercel, `vercel.json` sudah disediakan.

## Penting — Security Rules
Versi ini tidak memakai login. Jika Realtime Database memakai rules terbuka agar aplikasi bisa langsung dipakai, siapa pun yang mengetahui endpoint database secara teknis dapat membaca/menulis data. Untuk pemakaian kantor, tahap berikutnya sebaiknya menambahkan Firebase Authentication dan rules berbasis pengguna sebelum sistem dianggap aman untuk produksi.
