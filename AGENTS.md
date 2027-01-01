# Panduan agen Loot

Loot adalah ekstensi Manifest V3 untuk menyimpan dan menemukan lagi konten pribadi. Pertahankan alur satu aksi di platform asal. Nama, grup, judul, dan pratinjau berasal dari informasi yang benar-benar tersedia.

## Mulai dari sini

1. Baca permintaan pengguna terbaru. Untuk pekerjaan lanjutan tanpa tiket spesifik, jalankan `npm run next` dan buka [roadmap](ROADMAP.md). Prioritas pengguna bisa mengubah urutan.
2. Baca [peta kode](docs/ARCHITECTURE.md) dan [skenario uji](docs/TESTING.md) yang relevan. Cek file yang sudah diubah di ruang kerja. Jaga pekerjaan pengguna.
3. Kerjakan di folder yang memuat `manifest.json`. Chrome memuat folder ini langsung. Pertahankan titik masuk di root dan perbarui manifest jika urutan skrip berubah.
4. Gunakan Node.js 25 seperti pada lingkungan pengembangan saat ini. Jalankan `npm ci` jika dependensi belum tersedia. Untuk masalah perilaku, reproduksi dengan contoh kecil di `tests/sync.test.js` sebelum mengubah logika.

## Batas perubahan

- **Facebook** sudah diterima untuk pemakaian pribadi. Pertahankan Save bawaan, konfirmasi sukses, cadangan hanya jika Save dan Unsave tidak tersedia, serta satu kartu untuk Reel dan postingan asal yang terbukti terkait.
- **Threads** memakai Simpan bawaan secara eksperimental dan Simpan ke Loot sebagai cadangan. Pisahkan pengenal aksi tiap platform. Uji perubahan pada kode bersama terhadap kedua sumber. Jangan mengaktifkan sync otomatis baru hanya karena suatu label terlihat.
- **Data** tetap lokal per profil. Jangan menghapus koleksi untuk mengatasi bug, mengganti ID lama tanpa jalur migrasi, atau menutup tab yang diambil alih pengguna. Penanda dan preferensi tidak boleh menjadi kartu.
- **Privasi** gunakan contoh sintetis. Jangan menyalin cookie, token, data akun, atau isi grup pribadi ke fixture, log, dan arsip. Jelaskan kebutuhan izin baru sebelum memperluas cakupan situs.
- **Antarmuka** gunakan bahasa Indonesia. Tampilkan konten situs melalui `textContent`. Validasi tautan dengan `parsePost` dan pratinjau dengan `isThumbnail`. Hindari langkah konfirmasi tambahan saat menyimpan.

## Sebelum menyerahkan hasil

- Jalankan `npm run check` dari root. Uji browser sesuai perubahan. Laporkan simulasi dan pengujian akun nyata secara terpisah. Catat keterbatasan jika suatu skenario belum bisa diuji.
- Perbarui [catatan perubahan](CHANGELOG.md) dan [roadmap](ROADMAP.md) ketika status atau perilaku berubah. Jika kontrak data atau alur berubah, perbarui dokumen terkait.
- Untuk rilis ekstensi, gunakan versi di `manifest.json` dan ikuti [panduan rilis](docs/TESTING.md). Perubahan dokumentasi saja tidak memerlukan kenaikan versi ekstensi.
- Sampaikan hasil, perintah uji, dan langkah yang diperlukan pengguna. Jangan meminta pengguna menginstal ulang ekstensi atau menghapus data untuk pembaruan biasa.
