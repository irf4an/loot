# Mengelola koleksi di Loot

P7 tersedia di kode lokal dan belum melalui QA. Setelah memperbarui ekstensi, muat ulang Loot di `chrome://extensions`, lalu buka ulang Koleksi. Data lama tetap dipakai.

## Contoh alur untuk riset desain

1. Cari `source:instagram tag:desain` atau ketik kata kunci biasa. Kalau hasilnya kosong, coba hilangkan filter topik.
2. Klik **Pilih**, centang kartu, lalu **Tambah ke koleksi**. Ketik **Ide desain** di kolom koleksi baru dan klik **Simpan**.
3. Akhiri mode pilih dan klik **Atur ulang** untuk membersihkan filter. Buka **Ide desain** dari **Koleksi saya**.
4. Pilih **⋯ → Ubah judul** pada salah satu kartu. Beri nama yang mudah diingat, misalnya **Referensi navigasi mobile**.
5. Nanti, cari `collection:"Ide desain" navigasi` dari popup atau Koleksi. Urutkan berdasarkan **Sering dibuka** di Koleksi untuk menemukan referensi yang paling sering dipakai.

## LIB-06 · Koleksi saya

Buat koleksi sesuai proyek, misalnya **Riset skripsi** atau **Resep akhir pekan**. Koleksi manual dapat berdampingan dengan Koleksi pintar yang dibentuk otomatis.

- Di panel kiri, klik **+** di samping **Koleksi saya**. Pada layar sempit, cari bagian ini di **Filter**. Nama dapat memuat 1–60 karakter tanpa tanda petik ganda. Satu profil dapat memiliki hingga 500 koleksi.
- Dari kartu, pilih **⋯ → Atur koleksi**. Centang satu atau beberapa koleksi dan klik **Simpan**. Hilangkan centang untuk mengeluarkan kartu dari satu koleksi.
- Dari **Pilih → Tambah ke koleksi**, pilihan massal hanya menambahkan keanggotaan. Tampilkan semua kartu terpilih jika sebagian tersembunyi oleh filter. Pada pasangan dua sumber, gunakan **Pilih** agar setiap sumber dapat diatur sendiri.
- Klik nama koleksi untuk memfilter, lalu klik lagi untuk keluar. Filter sumber, topik dan kata kunci yang sedang aktif tetap berlaku.
- Klik **⋯** di samping nama koleksi untuk mengganti nama atau menghapusnya. Kartu tetap di Loot. **Pindahkan ke Sampah** pada menu kartu berlaku untuk seluruh kartu, termasuk di semua koleksinya.

## LIB-07 · Seret dan lepas

Contohnya memindahkan resep dari **Mau dicoba** ke **Sudah dimasak**. Buka kedua panel yang diperlukan, keluar dari mode **Pilih**, lalu seret bagian teks atau gambar kartu ke nama koleksi tujuan.

- Dari daftar umum atau Koleksi pintar, kartu ditambahkan ke tujuan.
- Dari koleksi manual yang sedang aktif, kartu dipindahkan dari koleksi tersebut ke tujuan. Keanggotaan yang lain tetap ada.
- Tahan **Ctrl** atau **Command** saat melepas untuk tetap menyimpan di koleksi asal. Satu kartu bisa ada di beberapa koleksi tanpa membuat salinan.
- Dengan keyboard atau layar sentuh gunakan **⋯ → Atur koleksi**.

## LIB-08 · Pencarian lanjutan

Gunakan kotak pencarian di popup atau Koleksi. Buka **Filter → Panduan pencarian** untuk menyisipkan contoh. Operator digabungkan dengan logika DAN. Gunakan tanda petik ganda untuk nama yang memuat spasi dan tanda minus untuk mengecualikan filter.

| Kueri | Kegunaan |
| --- | --- |
| `source:youtube type:video animasi` | Cari video animasi dari YouTube. |
| `from:@nama -type:video` | Cari simpanan dari penulis tertentu kecuali video. Nama penulis harus cocok. |
| `tag:"Desain UI/UX"` | Cocokkan nama topik atau tag secara utuh. |
| `site:github.com is:favorite` | Temukan favorit dari domain itu dan subdomainnya. |
| `collection:"Ide desain" is:pinned` | Cari kartu yang disematkan dalam koleksi tertentu. |
| `after:2026-12-01 before:2027-01-01` | Tanggal masuk Loot selama Desember 2026, sesuai waktu lokal. Batas awal termasuk, batas akhir tidak. |
| `is:opened is:offline` | Temukan artikel dengan salinan offline yang kartunya pernah dibuka lewat Loot. |
| `is:dead`, `is:unknown`, `is:ok`, `is:unchecked` | Pilih satu untuk melihat status terakhir atau tautan yang belum dicek. |

Nilai `type:` yang didukung adalah `text`, `image`, `video`, `web`, `quote` dan `offline`. Nilai `source:` mengikuti label sumber di Loot. Gunakan **Atur ulang** untuk membersihkan filter sekaligus mengembalikan urutan bawaan.

## LIB-09 · Periksa tautan

Untuk merapikan daftar bacaan, persempit hasil dulu, misalnya dengan `type:web`. Pilih **Kelola → Periksa tautan → Mulai**. Gunakan **Pilih** untuk membatasi ke beberapa kartu atau **⋯ → Periksa tautan** untuk satu kartu. **Hentikan** membatalkan sisa pemeriksaan. Hasil yang sudah disimpan tetap ada.

Loot mengirim permintaan HEAD langsung ke alamat yang dipilih, tanpa cookie, perujuk atau mengikuti pengalihan. Situs bisa melihat alamat IP dan URL yang diminta, termasuk parameter pada tautan. Hindari mengecek tautan pribadi seperti tautan undangan sekali pakai. Alamat IP literal, nama host lokal umum dan port khusus dilewati.

- **Tautan mati** berarti situs menjawab 404 atau 410. Periksa manual sebelum menghapus, terutama untuk postingan privat yang memerlukan login.
- **Belum pasti** mencakup pengalihan, pembatasan akses, metode HEAD ditolak, masalah jaringan, atau waktu tunggu habis.
- **Merespons** berarti situs memberi respons 2xx. Halaman login atau pesan konten dihapus kadang tetap memberi respons ini.

Pilih filter **Tautan mati** untuk meninjau hasil. Loot tidak menghapus kartu secara otomatis. Jalankan lagi untuk memperbarui status.

## LIB-10 dan LIB-11 · Riwayat dan popularitas pribadi

- Buka **Filter → Riwayat buka** untuk mencari kartu yang sempat dibuka lewat Loot. Urutan bawaan di sini adalah waktu buka terakhir. Setiap kartu menampilkan waktu terakhir dan jumlah buka, tanpa daftar setiap kunjungan.
- Pilih **Sering dibuka** untuk menemukan referensi andalan. Jika jumlah sama, kartu yang baru dibuka lebih dulu. Pilih **Terakhir dibuka** untuk mempertahankan kartu yang belum pernah dibuka di bagian bawah. Tersedia juga **Terbaru** dan **Terlama** berdasarkan tanggal simpan.
- Penghitungan hanya dari tindakan membuka lewat Loot, termasuk pembaca offline dan penampil gambar. Angka lama yang tersedia hanya berupa waktu buka terakhir dihitung sebagai satu kali. Loot tidak membaca riwayat browser.
- Saat **Riwayat buka** aktif, pilih **Kelola → Hapus riwayat buka** lalu konfirmasi. Ini berlaku untuk seluruh koleksi dan Sampah, termasuk kartu di luar filter. Simpanan tetap ada. Fitur **Lama tak dibuka** akan kembali mengacu pada waktu simpan.

## LIB-12 · Judul pribadi

Klik **⋯ → Ubah judul**, isi hingga 200 karakter, lalu **Simpan**. Misalnya ubah judul yang terlalu umum menjadi **Tutorial CSS Grid untuk portfolio**. Judul baru ditampilkan di kartu dan popup. Judul asli tetap bisa dicari. Pilih **Pulihkan judul** atau kosongkan kolom dan simpan untuk mengembalikan tampilan asli.

## Cadangan

Ekspor JSON menyertakan nama koleksi, keanggotaan kartu aktif dan judul pribadi. Data riwayat buka serta status pemeriksaan tautan tetap di profil lokal. Impor menghormati kartu lokal yang sudah ada dan penanda penghapusan. Impor tidak menimpa perubahan pribadi pada kartu yang dilewati.
