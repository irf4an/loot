# Audit Koleksi dan Rekap · UX-10

Pengujian lokal menggunakan profil Edge 159.0.4402.78 sementara di Windows. Seluruh simpanan dan lampiran dibuat untuk pengujian. Tidak ada akun media sosial yang dipakai. Audit ini memeriksa perilaku dan tampilan antarmuka. Kualitas rekomendasi dan kemudahan penggunaan oleh pemilik koleksi asli masih perlu dinilai.

## Tata letak Koleksi

| Before | After | Why |
| --- | --- | --- |
| Dalam mode Daftar, judul, tampilan, sumber dan filter berbagi batas lebar 920 px. | Mulai 1.120 px, sumber dan Koleksi pintar di kiri, hasil di tengah dan Filter di kanan. | Bidang baca tetap terbatas, sementara ruang di kedua sisi menampung kontrol. |
| Panel kiri tetap mengambil ruang setelah pengguna memilih sumber. | Mulai 820 px, ikon di kiri atas menutup dan membuka panel di posisi yang sama. Saat panel tertutup, pilihan aktif muncul di samping jumlah hasil. | Daftar dan Galeri melebar tanpa menambah baris di atas kartu pertama. |
| Panel kanan selalu terbuka di desktop. | Ikon di kanan atas menutup Filter tanpa mengubah panel kiri. Saat tertutup, ikon menunjukkan jumlah filter aktif dan Atur ulang berpindah ke bilah judul. | Pengguna bisa memanfaatkan seluruh lebar Koleksi sambil tetap melihat dan menghapus filter aktif. |
| Saat satu sumber dipilih, Atur ulang menambah satu baris di atas hasil. | Atur ulang sejajar dengan judul Filter di desktop, tombol Filter di layar sedang atau sumber di layar kecil. | Memilih sumber tidak menggeser kartu pertama. |
| Pemilih tanggal berpindah mengikuti ketersediaan Koleksi pintar. | Tanggal selalu berada di Filter, termasuk di Sampah. | Pengguna dapat mengatur rentang tanpa mencari ulang kontrolnya. |
| Di layar sempit, kelompok topik bisa membungkus ke beberapa baris sebelum kartu pertama. | Di bawah 820 px, sumber tetap langsung terlihat dan Koleksi pintar ikut terbuka di Filter. | Lebih banyak ruang untuk isi kartu. Jumlah filter dan teks pilihan tetap terlihat saat panel ditutup. |
| Tombol arah kiri dan kanan mengikuti susunan horizontal lama. | Panah atas dan bawah juga bisa menavigasi daftar vertikal. Escape menutup Filter dan mengembalikan fokus ke tombol pemicu. | Navigasi mengikuti arah susunan kontrol. |

Pengukuran menggunakan sembilan kartu Facebook dan satu kartu Web sintetis, dengan Facebook terpilih di Daftar. Koordinat atas kartu pertama diukur dari tepi atas viewport Edge setinggi 768 piksel CSS pada skala 1. Pada lebar 1.285 px, kartu pertama bergeser dari 316 ke 160 px. Pada lebar 390 px, posisinya bergeser dari 503 ke 234 px saat Filter tertutup. Angka ini berlaku untuk contoh tersebut. Hasil lain bisa berbeda jika ada saran harian, pesan status atau mode Pilih.

## Kelola dan simpan dari web

| Temuan | Keputusan |
| --- | --- |
| Kata umum seperti “batu” dan judul gim dapat terbaca sebagai nama lokasi. Pengguna jarang menyimpan tempat. | Hapus menu Tempat, sakelar, ekstraksi lokasi dan koreksi peta. Pertahankan pencarian teks biasa dan topik Koleksi pintar. |
| Tambah gambar mengharuskan pengguna mengunduh gambar, berpindah tab, lalu mencari file. | Pindahkan aksi ke menu klik kanan pada gambar. Tampilkan sumber dan salinan lokal bersama. Tempel dan seret tetap bisa digunakan untuk tangkapan layar. |
| Satu kolom kutipan di kartu halaman menyebabkan kutipan berikutnya menggantikan yang pertama. Teks bertautan bisa mengarah ke halaman lain. | Pisahkan kutipan berdasarkan isi dan sumber. Dahulukan isi kutipan di kartu, tampilkan judul artikel dan domain, sediakan filter, baca lengkap serta salin. |
| Gambar dan tautan bisa berada di bawah kursor yang sama. | Beri nama berbeda pada aksi gambar dan tautan. Jika akses piksel gagal, tampilkan kegagalan tanpa membuat kartu yang tampak berhasil. |

## Hasil pemeriksaan

| Skenario | Temuan dan penanganan |
| --- | --- |
| Topik campuran | Dua sumber tentang Figma berada dalam bagian Desain UI/UX. Artikel bertema lain tetap terpisah. Salinan mempertahankan nomor referensi dan tautan, tanpa catatan pribadi. |
| Ringkasan artikel | **Ringkas artikel** dapat dijalankan dari pembaca. Di Edge, satu Escape sempat menutup kedua dialog. Penanganan Escape kini menutup lapisan teratas dan mengembalikan fokus ke pembaca. |
| Draf catatan | Menutup dan segera membuka konfirmasi lagi sempat membuat dua tindakan menerima satu jawaban. Dialog kini menunggu peristiwa penutupan selesai. Escape pada konfirmasi mempertahankan draf dan pembaca. |
| Ringkasan video | Video dengan VTT memunculkan isi transkrip. Video tanpa lampiran hanya menggunakan teks kartu. Kesalahan membaca berkas ditandai agar pengguna tahu batas hasil. |
| Rekap | Bulan awal mengikuti simpanan terbaru. Januari dibandingkan dengan Desember tahun sebelumnya. Pengujian juga mencakup tahun penuh, sumber berpasangan dan periode kosong. |
| Keyboard | Ctrl+A dalam mode Pilih hanya mengubah hasil filter saat ini. Ctrl+Enter menjalankan Ambil poin. Tombol panah memindahkan fokus di menu dan grafik. Escape kembali ke pemicu dialog. |
| Layar dan gerakan | Periksa lebar halaman pada 320, 390, 820 dan 1.366 piksel. Tinjau tema terang dan gelap. Dengan preferensi pengurangan gerakan, dialog poin tidak menjalankan animasi masuk. |

## Pengukuran

Jalankan `npm run benchmark:ux` dari root proyek, terpisah dari pengujian lain. [Skenario](../scripts/ux-benchmark.cjs) memuat 1.000 simpanan teks sintetis dari lima tema. Waktu aksi diukur dengan `performance.now()` hingga dua panggilan `requestAnimationFrame` setelah pembaruan. Setiap aksi diulang lima kali dalam profil yang sama. Tabel mencatat median per percobaan dalam milidetik.

| Aksi | Sebelum UX-06 | Setelah perubahan, percobaan 1 | Setelah perubahan, percobaan 2 |
| --- | ---: | ---: | ---: |
| Beralih antara 7 dan 30 hari | 40 | 31 | 33 |
| Ambil poin untuk 1.000 simpanan | 167 | 83 | 166 |
| Beralih antara rekap bulanan dan tahunan | 33 | 33 | 33 |

Pada percobaan terakhir, Koleksi siap dalam 471 ms dan Rekap dalam 332 ms. Masing-masing hanya diukur satu kali per profil. Waktu Ambil poin pada percobaan tersebut berkisar 67–211 ms. Variasi ini terlalu besar untuk menyimpulkan ada peningkatan kecepatan. Waktu ini mencakup pemrosesan seluruh pilihan dan tampilan batch pertama, hingga 20 baris. Angka tersebut tidak mengukur pemuatan 1.000 lampiran, transkripsi audio, atau pengunduhan model.

## Batas interpretasi

- **Poin per topik** merangkum melalui kutipan. Dua simpanan yang menyebut alat yang sama belum tentu merekomendasikannya. Pengenalan nama alat memakai daftar istilah lokal yang terbatas.
- Kutipan dari lampiran panjang memakai sampel. Pengguna dapat membuka sumber untuk membaca konteks utuh.
- **Baru** berlaku terhadap periode pembanding. Jumlah simpanan pada bulan berjalan dibandingkan dengan bulan kalender sebelumnya secara penuh.
- **Belum dibuka lewat Loot** berarti tidak ada waktu buka yang tercatat di profil ini. Loot tidak menyimpan frekuensi kunjungan atau mendeteksi pembukaan langsung lewat aplikasi lain.

[Skenario uji](TESTING.md) · [Roadmap](../ROADMAP.md) · [Arsitektur](ARCHITECTURE.md)
