# P8 · Menemukan dan memahami simpanan

Fitur ini tersedia di kode lokal dan masih menunggu QA. Muat ulang Loot di `chrome://extensions`, kemudian buka kembali Koleksi. Gunakan menu **⋯** pada kartu atau buka panel **Filter** di kanan. Keluar dari mode **Pilih** untuk melihat semua aksi.

## AI-01 · Simpanan serupa

Saat membaca tutorial Figma, kamu bisa mencari referensi terkait yang sudah pernah disimpan.

1. Buka **⋯ → Simpanan serupa** pada kartu acuan.
2. Loot menampilkan hingga 30 kartu terkait, diurutkan dari yang paling mirip. Judul, kutipan, kata khas, topik, label visual dan teks hasil OCR yang sudah tersedia ikut dipertimbangkan.
3. Gunakan filter sumber atau pencarian untuk mempersempit hasil. Klik **Keluar** untuk melepaskan batas hasil serupa. **Atur ulang** juga menghapus filter dan kueri.

Pencarian mencakup seluruh koleksi aktif dan mengganti filter sebelumnya. Kartu acuan dan pasangan duplikatnya dikecualikan. Untuk kartu tanpa teks yang cukup, gunakan pencarian visual.

## AI-02 · Cari dengan gambar

Misalnya kamu ingat foto meja kerja dengan monitor lebar, tetapi lupa nama akun dan caption.

- Dari kartu bergambar, klik **⋯ → Gambar serupa → Cari**. Loot memakai pratinjau pertama sebagai acuan.
- Dari file, buka **Filter → Cari dengan gambar**, pilih PNG, JPEG atau WebP hingga 10 MiB, lalu klik **Cari**. File acuan tidak dibuat menjadi kartu.
- Tunggu hasil, pilih **Lihat hasil sementara** setelah ada kecocokan, atau **Batalkan**. Melihat hasil sementara menghentikan pemindaian saat itu.
- Hingga 30 hasil ditampilkan. Untuk album, Loot membandingkan setiap pratinjau yang tersimpan dan menampilkan foto dengan skor terbaik.

Model berjalan di perangkat dan hanya memeriksa pratinjau yang tersedia, termasuk poster video dan sampul web. Video tidak diputar. Pencarian manual ini terpisah dari pengenalan objek otomatis. Proses bisa membebani CPU pada koleksi besar. Untuk mencari tulisan persis pada screenshot, gunakan pencarian teks setelah OCR.

## AI-03 · Kelompok otomatis

Buka **Filter → Kelompok otomatis** untuk menemukan pola dari seluruh koleksi aktif. Misalnya beberapa tutorial membahas navigasi, Figma, dan prototipe. Loot memakai kata yang sering muncul bersama sebagai nama kelompok dan menampilkan jumlah kartu.

Klik kelompok untuk melihat isinya. Ingin menyimpannya sebagai koleksi? Klik **Pilih → Pilih semua hasil → Tambah ke koleksi**, lalu beri nama. Gunakan **Keluar** untuk kembali. Kelompok dihitung ulang saat diminta, bersifat sementara, dan tidak memindahkan kartu atau mengubah Koleksi pintar.

## AI-04 · Filter bahasa sehari-hari

Ketik di popup atau halaman Koleksi. Di Koleksi, baris **Filter terbaca** menunjukkan operator yang dikenali. Contoh yang bisa disisipkan juga ada di **Filter → Panduan pencarian**.

| Ketik | Tujuan |
| --- | --- |
| `video dari YouTube yang belum dibuka` | Cari video YouTube yang belum dibuka lewat Loot. |
| `gambar dari Threads minggu lalu` | Lihat gambar yang masuk minggu sebelumnya, Senin sampai Minggu. |
| `cari kutipan dari web tentang desain` | Cari kata desain dalam kutipan web. |
| `tampilkan favorit 7 hari terakhir` | Cari favorit yang disimpan sejak enam hari lalu hingga hari ini. |
| `di koleksi "Ide desain" yang disematkan` | Batasi hasil ke sematan dalam satu koleksi manual. |

Pengenalan memakai pola bahasa Indonesia. Filter tanggal mengacu pada waktu simpan lokal. Ubah kalimat atau pakai [operator eksplisit](COLLECTIONS.md) bila hasil terlalu luas. Status dibuka mencatat tindakan membuka kartu melalui Loot.

## AI-05 · Deteksi bahasa dan terjemahan

Untuk membaca caption asing atau teks screenshot, pilih **⋯ → Terjemahkan**. Biarkan **Dari** pada deteksi otomatis, pilih tujuan, lalu klik **Terjemahkan**. Periksa hasil deteksi dan pilih bahasa asal secara manual jika teks terlalu pendek atau bercampur beberapa bahasa. Klik **Salin** bila perlu.

Teks diambil dari judul sumber, caption, deskripsi, kutipan, dan OCR yang tersedia hingga 12.000 karakter. Hasil tidak mengganti teks asli. Browser dapat meminta unduhan model bahasa. Jika hanya deteksi yang tersedia, tombol berubah menjadi **Deteksi bahasa**. Loot tidak mengirim teks ke layanan terjemahan daring.

## ASR-01 · Transkripsi lokal

Untuk mencari bagian dalam rekaman kelas milikmu, buka kartu video lalu pilih **⋯ → Transkripsi lokal**. Pilih bahasa dan file terkait dari perangkat. Klik **Mulai**. Tunggu pemutaran selesai, periksa teks serta perkiraan waktu, lalu pilih **Simpan transkrip**. Cari potongan kalimat lewat kotak pencarian di **Koleksi**.

Lihat [panduan transkripsi](local-transcription.md) untuk syarat browser, penggunaan sumber daya, dan pilihan subtitle bila bahasa belum tersedia.
