# Panduan menyimpan dari web

Berlaku untuk perubahan P6 di folder pengembangan Loot. Pengujian browser untuk versi ini masih dijadwalkan.

## Mulai

1. Buka `chrome://extensions` atau `edge://extensions` dan klik **Muat ulang** pada Loot yang dimuat dari folder proyek.
2. Muat ulang tab web yang sudah terbuka supaya tombol kutipan dan gambar tersedia. Sematkan ikon Loot di toolbar jika ingin melihat tanda centang tanpa membuka popup.
3. Buka halaman HTTP atau HTTPS di jendela biasa. Menu **Simpan** ada di samping **Sync**. Simpanan masuk langsung ke Loot di profil browser itu. Daftar bookmark browser dan Favorit platform tidak berubah.

## CAP-02 · Menyimpan halaman aktif

**Contoh** · Kamu menemukan dokumentasi yang ingin dibaca setelah selesai bekerja.

Tekan **Alt + Shift + S** saat halaman aktif jika pintasan bawaan terpasang. Alternatifnya, buka **Loot → Simpan → Simpan halaman ini**. Loot menyimpan tautan dan judul halaman. Kalau halaman sudah ada, kartu lama tetap dipakai.

Lihat pintasan aktif di **Loot → Simpan**. Jika halaman pintasan Chrome hanya menampilkan **Activate the extension**, klik **Muat ulang Loot** di menu Simpan atau klik ikon panah melingkar pada kartu Loot di `chrome://extensions`. Buka kembali halaman pintasan setelah memuat ulang ekstensi.

Jika belum ada kombinasi tombol, klik **Atur pintasan** atau buka `chrome://extensions/shortcuts` atau `edge://extensions/shortcuts`. Pasang **Alt + Shift + S** pada **Simpan halaman aktif ke Loot**. **Activate the extension** membuka popup. Kamu bisa membiarkan **Alt + Shift + L** pada baris tersebut. Untuk memakai kombinasi itu sebagai pintasan simpan, kosongkan dulu baris pembuka popup, lalu pasang di baris simpan halaman.

Untuk menyimpan isi artikel agar bisa dibaca tanpa internet, gunakan **Simpan artikel offline** di popup.

## CAP-03 · Menyimpan kutipan

**Contoh** · Ada dua paragraf penting di bagian berbeda dari satu artikel.

Blok paragraf pertama, tunggu sebentar, lalu klik **Simpan ke Loot** di dekat teks. Ulangi untuk paragraf kedua. Kedua kutipan mendapat kartu terpisah dengan sumber yang sama. Saat dibuka, browser mencoba menuju kutipan jika situs dan panjang teks mendukungnya.

Pilih hingga 16.000 karakter per kutipan. Tombol diabaikan di kolom isian dan editor. **Esc** menutup tombol. Menu klik kanan **Simpan kutipan ke Loot** juga tetap tersedia.

## CAP-04 · Menyimpan gambar

**Contoh** · Kamu ingin mengumpulkan beberapa referensi desain tanpa mengunduhnya ke disk lebih dulu.

Arahkan mouse ke gambar sampai tombol **+ Loot** muncul di kanan atas, lalu klik. Buka **Koleksi → Web** untuk melihat kartu dan kembali ke sumber. Gambar yang sama dari sumber yang sama dikenali dari salinan piksel yang tersimpan.

Tombol ditujukan untuk elemen gambar yang sudah dimuat dan tampil minimal 120 × 90 piksel. Beberapa situs memakai latar CSS, kanvas, bingkai tertanam, atau membatasi pembacaan gambar. Coba klik kanan **Simpan gambar ke Loot** atau pilih area layar.

## CAP-05 · Mengambil bagian layar

**Contoh** · Kamu hanya butuh satu grafik dari dashboard atau potongan diagram panjang.

1. Pastikan bagian yang dibutuhkan terlihat di halaman. Buka **Loot → Simpan → Pilih area layar**.
2. Popup menutup. Tekan dan seret dari satu sudut ke sudut lain, lalu lepaskan untuk menyimpan. Pilih area minimal 8 × 8 piksel dalam 25 detik.
3. Cari hasilnya di **Koleksi → Web**. Kartu menyimpan gambar potongan dan tautan sumber. OCR lokal mengikuti pengaturan pemrosesan gambar.

Tekan **Esc** untuk batal. Menggulir, mengubah ukuran jendela atau berpindah tab dapat membatalkan pemilihan. Hindari memilih data sensitif. Bingkai tab lengkap dipakai sementara di memori untuk pemotongan.

## CAP-06 · Menandai posisi video

**Contoh** · Bagian penting tutorial dimulai pada 12:34.

Jeda videonya di posisi yang diinginkan. Buka **Loot → Simpan → Simpan posisi video**. Buka kembali kartu bertanda **Mulai 12:34** dengan klik biasa dari popup atau Koleksi. Menyimpan posisi lain pada video yang sama memperbarui satu penanda.

- YouTube memakai tautan dengan waktu mulai. Tunggu iklan selesai.
- Pada halaman web biasa, tampilkan satu video HTML5 yang sudah dimuat. Loot mencoba mengatur waktu saat pemutar siap di tab yang dibuka dari kartu. Tekan putar jika perlu. Membuka alamat langsung atau dengan Ctrl + klik melewati pemulihan ini.
- Pemutar di dalam iframe, siaran langsung, feed berisi beberapa video dan pemutar khusus situs bisa tidak didukung. Loot tidak mengunduh file video.

## CAP-07 · Menyimpan beberapa tab

**Contoh** · Kamu selesai riset dan ingin menyimpan lima sumber dari dua belas tab.

Buka **Loot → Simpan → Pilih beberapa tab**. Centang sumber yang diinginkan, atau gunakan kotak paling atas untuk memilih semua kandidat. Klik **Simpan 5 tab**. Loot menampilkan jumlah hasil dan membiarkan semua tab terbuka.

Daftar hanya memuat halaman web di jendela saat ini yang belum masuk koleksi. Tab aktif dan tab yang sudah dipilih di browser dicentang bila memenuhi syarat. Tautan yang sama hanya ditampilkan sekali. Tab yang sudah berganti alamat atau ditutup sebelum proses dimulai dilewati.

## CAP-08 · Mengecek apakah halaman sudah disimpan

**Contoh** · Kamu membuka kembali sebuah tutorial dari hasil pencarian.

Lihat tanda **✓** pada ikon Loot atau di tombol **Simpan**. Di menu, **Halaman sudah tersimpan** menandai kartu aktif untuk halaman tersebut. Tombol simpan halaman dinonaktifkan, tetapi kamu masih bisa menyimpan kutipan, gambar, atau posisi baru.

Tanda centang mengikuti kartu halaman atau postingan. Kutipan dan gambar yang berdiri sendiri tidak menandai seluruh halaman sebagai tersimpan. **OK** dan **!** adalah pemberitahuan sementara untuk keberhasilan atau kegagalan tindakan. Arahkan mouse ke ikon Loot untuk membaca keterangannya.
