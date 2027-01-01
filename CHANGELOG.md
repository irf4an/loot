# Loot

## 0.35.0 · Self-hosted beta

- One repository for local use and optional [self-hosting](docs/SELF-HOSTING.md). Local installs retain the previous release ZIP identity.
- Independent server builds require an explicit HTTPS origin, a dedicated D1 database and a verified owner email.
- The former hosted configuration is excluded from source and release packages.

## 0.34.0 · Beta publik

- ZIP publik dan folder sumber memakai penyimpanan lokal saja. Sync sumber sosial dan ekspor/impor tetap tersedia.
- Pembaruan dari 0.33.0 menghentikan jadwal dan membersihkan sesi cloud lama tanpa menghapus koleksi lokal atau salinan server.
- [Versi mandiri](docs/SELF-HOSTING.md) memakai server dan akun pengguna sendiri serta ID ekstensi terpisah.

## 0.33.0 · Beta publik

- Cloud Sync opsional di Pengaturan, sesi Google per perangkat, data per akun, jeda, logout, konflik dan pemindahan kartu ke Sampah. ZIP publik memakai ID tetap. Worker publik sudah terhubung ke konfigurasi OAuth khusus Loot Public.

## 0.32.0

- PUB-01 sampai PUB-08 memisahkan versi lokal tanpa akun, izin pilihan pengguna, panduan simpan pertama dan ZIP publik.

- **OFF-03** menambah **Simpan offline** untuk satu atau beberapa kartu sosial. Buka salinan lokal dari kartu, filter lewat `is:offline`, perbarui dari isi kartu, atau hapus salinan secara terpisah.
- Pengaturan menyediakan arsip foto lebih tajam untuk Facebook dan Threads secara opsional, batas 25/50/100 MiB dan daftar pemakaian. Salinan aktif ikut dalam cadangan JSON. Video hanya menggunakan pratinjau yang sudah tersedia.
- [Panduan OFF-03](docs/OFFLINE.md) · Implementasi lokal, QA ditunda.

### P8 · Intelligence

- Rekomendasi dan kelompok otomatis dari teks koleksi. Pencarian visual dari kartu atau gambar contoh memakai MobileNet lokal.
- Filter kalimat Indonesia di Koleksi dan popup. Perbaikan pembaruan hasil transkrip ketika kueri mengandung operator.
- Deteksi bahasa, terjemahan dan transkripsi lokal pada browser yang mendukung. Hasil transkripsi hanya dilampirkan setelah ditinjau dan disimpan pengguna.
- [Panduan P8](docs/INTELLIGENCE.md). QA dan pengukuran kinerja tertunda.

### P7 · Pengelolaan koleksi

- LIB-06 sampai LIB-08 menambahkan Koleksi saya, pemindahan dengan seret dan lepas, serta operator pencarian di popup dan Koleksi.
- LIB-09 menambahkan pemeriksaan tautan manual tanpa cookie dengan status mati, merespons atau belum pasti. Tidak ada penghapusan otomatis.
- LIB-10 sampai LIB-12 menambahkan riwayat buka per kartu, pengurutan pribadi dan judul yang bisa diubah. Judul dan koleksi manual ikut cadangan. Riwayat dan hasil cek tautan tetap lokal.
- [Panduan P7](docs/COLLECTIONS.md). QA ditunda.

- **CAP-02** · Usulan pintasan simpan menjadi **Alt + Shift + S**. Menu Simpan menampilkan kombinasi aktual, opsi muat ulang untuk manifest lama, atau akses ke pengaturan pintasan jika belum terpasang.

- **P6 · CAP-02 sampai CAP-08** · Menu **Simpan**, pintasan halaman aktif, tombol kutipan dan gambar di halaman, tangkapan area, penanda posisi video, pilihan beberapa tab dan tanda centang halaman tersimpan. [Panduan penggunaan](docs/CAPTURE.md). QA ditunda.

- **Cek TikTok** · Loot mengenali akun yang login di browser dan memilih Favorit tanpa meminta nama pengguna. Dari bagian Video di profil sendiri, Loot memilih Favorit di tab yang sama. Jika Favorit baru sudah terlihat, Loot langsung membacanya. Kalau perlu memuat ulang daftar, satu klik **Cek** langsung mengaktifkan tab sementara sejak pencarian profil. Setelah berhasil, Loot menutup tab sementara dan kembali ke tab asal kecuali kamu sudah berinteraksi atau berpindah tab. Jadwal tetap hanya membaca daftar yang sudah terbuka. Loot juga mengenali kartu video tanpa tautan dan menunggu pergantian daftar saat TikTok lambat.

- **Favorit TikTok** · Di Beranda dan Saran, Loot kini membaca notifikasi singkat “Ditambahkan ke Favorit” dengan tombol “Kelola” meski ikon hanya menampilkan angka. Loot mencocokkan ID video sebelum menyimpan. Tautan video lengkap tetap memakai alamat video yang dibuka.

- **Judul kartu** · Instagram menampilkan nama akun dari kredit foto atau video jika tersedia. Caption asli tetap tampil. Kartu YouTube menampilkan judul video tanpa nama channel. Perubahan berlaku untuk simpanan lama dan baru di popup, Daftar dan Galeri.

- **Cek manual** · Enam sumber tampil dalam satu daftar ringkas. Pengaturan lama tetap tersedia di **Sync → Jadwal otomatis**. **Cek** membuka daftar tujuan tanpa perlu menyiapkan tab sendiri. Jika alamat daftar Instagram belum diketahui, Loot mencari profil lewat navigasi situs di tab sementara yang sama.
- **Sync simpanan HP** · Panel **Sync** menyediakan tombol **Cek** dan jadwal terpisah untuk Tersimpan Instagram, Favorit TikTok, Tonton Nanti YouTube dan Markah X. Jadwal awalnya nonaktif. Saat diaktifkan, Loot membaca daftar yang sudah terbuka dan menandai posisi awal agar riwayat lama tidak ikut masuk. Hanya **Cek** yang bisa membuka tab sementara. Tab yang diambil alih tetap terbuka. Validasi akun nyata masih diperlukan.

- **Impor dari media sosial** · Pengaturan kini menampilkan satu tombol untuk simpanan lama dan dari HP. Pilih Instagram, TikTok, YouTube atau X untuk melihat tiga langkah dan tombol impornya. Markah X juga bisa ditempel langsung. Pengaturan API YouTube dan X ada di **Opsi lanjutan** masing-masing.
- **Gambar dan caption TikTok** · Setelah tautan tersimpan, Loot bisa melengkapi kartu dari tombol Favorit atau pemutar dengan ID video yang sama. Jika sampul pertama kedaluwarsa, Loot mencoba sampul lain yang tersedia. Untuk melengkapi kartu lama, buka popup Loot saat video itu aktif atau buka kartunya dari Loot.
- **Favorit di pemutar TikTok** · Saat tombol hanya menampilkan ikon dan angka, Loot bisa mengenali konfirmasi baru “Ditambahkan ke Favorit” meski teksnya menyatu dengan tombol “Kelola”. Tautan rekomendasi di samping pemutar diabaikan saat menentukan video utama.
- **Tautan langsung TikTok** · Membuka video dengan panel komentar di atas Saran tidak lagi membuat Loot menghitung semua postingan di belakangnya. ID video tetap menjadi acuan saat pemutar berubah. Jika gambar belum ada, Loot menyimpan kartu dahulu lalu memeriksa lagi di tab yang sama.
- **TikTok Saran** · Saat URL tetap di beranda dan postingan tidak memuat tautan, Loot juga mencari ID video di pemutar dan pada aksi Favorit yang baru dilakukan TikTok. Panel Sync membedakan konfirmasi yang belum muncul dari ID yang tidak terbaca.
- **Thumbnail TikTok** · Pratinjau memakai bingkai video atau sampul yang tersedia. Buka kartu TikTok lama dari Loot untuk mencoba melengkapi gambar tanpa menyimpan ulang.
- **Favorit TikTok** mengenali ikon yang berubah kuning sebelum klik selesai dan mencocokkan pemutar video dengan tombol di postingan yang sama. Panel **Sync** menampilkan hasil terakhir di tab TikTok. Filter TikTok, Instagram, YouTube dan X tersedia di popup dan Koleksi sejak sebelum simpanan pertama.
- **Deteksi klik YouTube dan X** membaca arah perubahan tombol sejak ditekan, lalu menunggu klik dan konfirmasi. Di tab aktif, buka **Loot → Sync** untuk melihat tahap terakhir tanpa membagikan tautan atau isi postingan.
- **Tonton Nanti dan Markah** kini menyimpan tautan sebelum menulis thumbnail. Loot mengenali menu yang terpisah dari judul video YouTube dan tombol Markah yang diganti oleh X pada postingan yang sama. Setelah pembaruan, Loot mencoba menyambungkan kembali tab YouTube dan X yang sudah terbuka.
- **Thumbnail YouTube dan X** disimpan sebagai gambar kecil lokal. Kartu YouTube lama mencoba memuat sampul saat terlihat di Koleksi atau popup. Untuk X, buka kartu yang belum punya gambar agar Loot dapat membaca foto atau poster video dari postingan asli.
- **Perbaikan tangkapan beranda** memisahkan akun kolaborator Instagram dari caption, membaca teks dan deskripsi gambar X, mengenali notifikasi “Telah Disimpan ke Tonton Nanti” YouTube dan memeriksa perubahan ikon Favorit TikTok menjadi kuning. Membuka kartu Instagram atau X yang belum lengkap dari Loot dapat melengkapi penulis dan teksnya.
- **IG-03, X-03, YT-03 dan TT-03** menyalin simpanan baru dari tombol bawaan Instagram, X, YouTube (Tonton nanti) dan TikTok di browser ini. Loot menunggu tanda berhasil di halaman dan melewati target yang meragukan.
- Kartu yang sama mempertahankan catatan, favorit dan waktu simpan. Membatalkan simpan di situs tidak menghapus salinan Loot. Impor tetap tersedia untuk riwayat dan simpanan dari HP.

## 0.32.0

- **Gelombang 3 (`IG-02`, `TT-02`, `YT-02`, `X-02`)** · Menambahkan impor ulang lokal satu arah untuk Instagram Saved (JSON Pusat Akun & tautan pilihan), TikTok Favorites (JSON & tautan pilihan, termasuk URL `tiktokv.com/share/` dan `/share/video/`), YouTube (CSV Google Takeout + cek manual API opsional untuk playlist biasa), dan X/Twitter (JSON/JSONL/CSV/TXT/`bookmarks.js` YTD + cek manual API v2 OAuth PKCE opsional).
- **Pengaturan → Sumber data** menyatukan keempat platform dalam akordeon ringkas yang tertutup secara bawaan (`#platformSources`), memuat status secara malas saat dialog dibuka, menambahkan guard untuk `<details>` non-menu di `src/ui/library/library.js`, dan mengganti `<details>` tautan TikTok menjadi tombol panel.
- Izin opsional `identity` mendukung otorisasi YouTube dan X. Memperbaiki konstanta waktu `Date.UTC` agar aman terhadap mock jam minimal serta menambahkan dukungan `tweetId` pada impor YTD X.

- **Koleksi** · Ikon di kiri dan kanan membuka atau menutup panel Sumber dan Filter secara terpisah. Tutup keduanya agar Daftar atau Galeri memenuhi lebar Koleksi. Loot mengingat posisi tiap panel. Saat panel kanan ditutup, filter aktif terlihat di samping jumlah hasil dan Atur ulang tetap tersedia. Di layar sempit, tombol Filter membuka pilihan tambahan.

- **BM-01–05** · Bookmark web baru masuk otomatis. Perubahan judul dan URL mengikuti bookmark terkait. Hapus di browser tetap menyisakan kartu di Loot, dan hapus di Loot tidak mengubah bookmark browser. Impor lama dan status pindah ke **Pengaturan → Sumber data**.
- Pratinjau bookmark memakai favicon browser, deskripsi dan sampul lokal dari tab aktif jika tersedia. Pencarian serta cadangan mendukung deskripsi dan sampul. Loot memerlukan izin `bookmarks`, `favicon`, `scripting` dan akses situs HTTP/HTTPS saat pemasangan atau pembaruan. Impor lama tidak membuka halaman.

- WEB-01 menambahkan **Simpan kutipan ke Loot** di menu klik kanan. Tiap kutipan punya kartu, sumber, pencarian dan aksi salin sendiri. Klik kartu untuk mencari teks di halaman asal.
- WEB-02 menambahkan **Simpan gambar ke Loot** di web. Kartu menampilkan pratinjau, menyimpan salinan terkompresi dan mengikuti pengaturan OCR. Jika gambar tidak dapat dibaca, ikon Loot menampilkan tanda seru. Buka popup untuk melihat alasannya.
- Fitur Tempat dihapus dari Kelola dan Pengaturan, termasuk deteksi lokasi, koreksi manual dan tautan peta. Cadangan lama masih bisa dipulihkan. Koreksi lokasi diabaikan saat impor dan tidak ikut dalam ekspor baru.

- UX-06 mengelompokkan poin bertopik sama beserta sumbernya dan menandai alat yang berulang di beberapa simpanan.
- UX-07 membaca transkrip terlampir dan artikel offline saat diminta. Artikel juga bisa diringkas dari pembaca. Lampiran yang terlalu panjang diwakili beberapa bagian.
- UX-08 membuka **Rekap** pada bulan simpanan terbaru. Perbandingan mengikuti bulan atau tahun kalender sebelumnya. Klik topik atau jumlah tautan yang belum dibuka untuk melihat sumber terkait.
- UX-09 menambahkan navigasi tombol panah dan pintasan **Ctrl+A** dan **Ctrl+Enter** dalam mode Pilih. Transisi menghormati preferensi gerakan perangkat.
- UX-10 menambahkan audit alur, pemeriksaan akses keyboard dan pengukuran berulang dengan `npm run benchmark:ux`.

- UX-01 dan UX-02 menempatkan **Rekap** di samping **Koleksi**. Lihat minat terkini lewat rentang 7 atau 30 hari di **Koleksi pintar**. Tampilan awal tetap mencakup semua tanggal.
- UX-03 mempertahankan pilihan saat berpindah sumber, mencari, atau memfilter. **Tampilkan semua** membuka kembali hasil di luar filter sebelum pengguna bisa menghapus atau memulihkan pilihan.
- UX-04 menyaring teks gambar yang tampak rusak tanpa mengubah OCR yang tersimpan. **Ringkas kartu** hanya memakai catatan pribadi jika diizinkan untuk sesi itu.
- UX-05 mengutamakan teks postingan di **Ambil poin**. Hasil dikelompokkan per sumber dan menyebutkan teks yang dilewati. Pengguna bisa mengubah pilihan dan menyalin poin bersama sumbernya. Catatan pribadi selalu dikecualikan.

- [Integrasi gelombang 2](docs/INTEGRATION-WAVE-2.md) mencakup tiga cabang awal dan empat cabang tambahan. Seluruh perubahan hingga `91f4044` sudah masuk ke `main` lokal.
- [QA-01 sampai QA-03](docs/QA-WAVE-2.md) menambahkan tes regresi sintetis, pembuatan ZIP QA terpisah lewat `npm run package -- --qa` serta pemeriksaan hasil ekstrak di profil Edge sementara lewat `npm run qa:zip`.
- Saat pengenalan objek dan OCR aktif bersama, setiap tahap mendapat batas 20 detik. Label yang sudah diperoleh tetap tersedia jika tahap OCR kehabisan waktu.
- Pemilih file gambar di Kelola dihapus. Tempel gambar dengan Ctrl+V atau seret beberapa file sekaligus ke halaman Koleksi untuk menyimpan salinan lokal.
- WRAP-02 menampilkan rekap bulanan dan tahunan dari simpanan aktif. Membuka sumber dari Wrapped memperbarui waktu buka lokal untuk Forgotten Gems.
- SUM-03 menambahkan progres, pembatalan dan referensi sumber pada ringkasan pilihan.
- TXT-02 mendukung lampiran VTT dan SRT, pencarian cuplikan transkrip dan tautan waktu YouTube. Pengaturan menampilkan ukuran transkrip lokal.
- Cadangan versi 1 membawa transkrip. Perubahan alamat bookmark menjaga kartu asal yang punya salinan offline atau transkrip.
- SRC-01 mengenali URL YouTube, Instagram, X dan TikTok dari klik kanan dan bookmark, memigrasikan kartu Web lama serta mempertahankan catatan dan Sampah.
- SRC-02 menampilkan filter sumber di popup dan Koleksi. Kartu memakai penulis yang tersedia. Video YouTube dibuka dari posisi yang tersimpan, termasuk lewat Random Loot dan Forgotten Gems.
- LINK-01 dan LINK-02 menambahkan **Tautan di kartu** untuk menyalin atau menyimpan tautan dari teks, kutipan dan OCR. Pengecekan duplikat juga mencakup variasi URL platform.
- OFF-01 dan OFF-02 memungkinkan penyimpanan artikel dari tab aktif dengan izin `scripting` opsional. Salinan teks lokal hingga 1 MiB mendukung subjudul, daftar, kutipan dan kode. Salinan ikut dalam perhitungan ukuran, Sampah dan cadangan.
- Pembaca membedakan isi utama dari kartu rekomendasi yang disisipkan. Popup menampilkan ukuran salinan. Filter **Artikel offline** tersedia di Koleksi dan Sampah.

- PERF-15 memperluas benchmark Koleksi hingga 10.000 simpanan sintetis, termasuk jeda antar-frame, perubahan catatan dan pencarian semantik.

- PERF-11 menambahkan `npm run benchmark:collection` untuk mengukur Koleksi Ringkas di Edge terisolasi dengan 1.000, 2.500 dan 5.000 kartu sintetis.

- Hapus `agents.sh` dan `roadmap.sh`. Panduan kerja dan roadmap bisa dibaca langsung di [AGENTS.md](AGENTS.md) dan [ROADMAP.md](ROADMAP.md).

## 0.31.0

- SUM-01 menambahkan **Ringkas kartu** di menu tindakan Koleksi untuk postingan, teks OCR, album foto, kutipan, dan catatan panjang. Seluruh cakupan P3 — Intelligence kini tersedia.
- Ringkasan memakai Chrome Built-in `Summarizer` API hanya bila sudah tersedia di perangkat (tanpa mengunduh model secara diam-diam), lalu mundur ke ringkasan ekstraktif lokal berbasis `assets/potion.bin` (MMR) dan fallback leksikal.
- Dialog ringkasan menampilkan label mesin, sumber teks, perkiraan objek/domain disebut, tombol **Salin**, dan **Simpan ke catatan** sebagai draf tanpa menimpa catatan lama. Worker ringkasan langsung dilepas saat dialog ditutup.

## 0.30.0

- PERF-17 mempercepat pembukaan Koleksi besar dengan jalur cepat `parsePost`/`threadsAuthor`, deteksi topik berbasis bitmask, normalisasi ASCII cepat, indeks teks/kata kunci malas (`lazy`), jalur cepat `duplicateSignature`, dan pembagian teks ternormalisasi sementara untuk Koleksi pintar.
- PERF-18 mengurangi penggunaan memori dan waktu muat AI lokal dengan tabel hash kosakata biner tanpa 177 ribu string JavaScript, penyimpanan vektor dokumen Int8 terpadu, pemfilteran skor di bawah ambang 0,38, serta pelepasan worker otomatis saat tab tersembunyi atau menganggur 90 detik tanpa menghilangkan hasil aktif.

## 0.29.0

- PERF-16 memperbarui data kartu, indeks pencarian, pasangan duplikat, grup Facebook, hitungan topik dan Koleksi pintar secara inkremental saat satu atau beberapa simpanan berubah.
- Koleksi membaca ulang hanya kunci yang diubah oleh aksi antarmuka. Popup memproses pembaruan status sesi dan perubahan satu kartu tanpa membaca ulang seluruh koleksi.
- Pencarian AI lokal mengirim nomor slot untuk kartu yang tidak berubah agar worker mempertahankan vektornya dan hanya memproses ulang kartu yang berubah.

## 0.28.0

- PERF-14 menggabungkan ketikan cepat dengan jeda 90 ms untuk lebih dari 80 kartu. Mengosongkan pencarian, menempel teks, Enter dan Tab langsung memperbarui hasil.
- Popup memuat 30 hasil per tahap saat digulir atau dinavigasi dengan keyboard. Jumlah hasil dan Random Loot mencakup semua kecocokan.

## 0.27.0

- PERF-13 mempertahankan kartu, gambar dan fokus pada simpanan yang tidak berubah saat kartu lain diperbarui. Ringkas dan Galeri memperbarui posisi kartu saat urutan berubah.

## 0.26.0

- PERF-12 membatasi jumlah kartu di halaman untuk lebih dari 80 hasil di Ringkas dan Galeri. Pencarian Loot dan Pilih semua tetap memakai seluruh hasil yang sesuai filter.

## 0.25.0

- PERF-10 menambahkan Mode hemat baterai di Koleksi → Pengaturan → Koleksi lama. Opsi ini nonaktif secara bawaan. Saat memakai baterai, Loot menyelesaikan gambar yang sedang diproses dan menunda sisa pemindaian manual sampai daya tersambung.
- Jika status daya tidak tersedia, matikan opsi untuk melanjutkan. Simpanan baru dan sync tetap diproses.

## 0.24.0

- PERF-08 menyimpan pilihan pencarian semantik per profil. Tombol AI lokal dan Pengaturan memakai pilihan yang sama. Menonaktifkan AI menghentikan pemrosesan semantik dan mempertahankan pencarian kata kunci.
- PERF-09 memisahkan Pemrosesan lokal, Koleksi lama dan Penyimpanan lokal. Tombol Pindai sekarang tetap memerlukan tindakan pengguna.

## 0.23.0

- PERF-07 menambahkan Jeda otomatis saat perangkat aktif di Pengaturan Koleksi. Izin opsional `idle` hanya diminta ketika fitur diaktifkan.
- Pemindaian koleksi lama menyelesaikan gambar yang sedang diproses lalu menunggu hingga perangkat tidak aktif selama 60 detik dan layar tidak terkunci. Simpanan baru dan sync tetap diproses.

## 0.22.0

- PERF-06 memindahkan foto, album, thumbnail video dan screenshot ke IndexedDB lokal. Migrasi otomatis menulis gambar sebelum mengganti isi kartu. Migrasi yang terputus dapat dilanjutkan saat worker dimulai lagi.
- Koleksi memuat gambar saat mendekati layar. Pengaturan memisahkan pemakaian data ekstensi dari ukuran gambar, termasuk gambar di Sampah.
- Cadangan JSON versi 1 tetap menyertakan gambar. Batas impor naik menjadi 128 MiB. Tidak ada tambahan izin browser.

## 0.21.0

- OCR tetap mengikuti pengaturan sebelumnya. Pengenalan objek menjadi pilihan terpisah dan perlu diaktifkan di Pengaturan. Label yang sudah ada tetap dapat dicari.
- Antrean memberi jeda 750 ms dan mengutamakan simpanan baru sebelum melanjutkan pemindaian manual. Pengguna tetap bisa mengedit kartu saat jeda.
- OCR menyesuaikan ukuran gambar, mengirim piksel abu-abu langsung ke mesin teks dan membalik baris berlatar gelap untuk membaca teks terang.
- Tambahkan mode pembanding pada `npm run benchmark:ocr` untuk mengukur OCR, pengenalan objek dan keduanya di profil Edge terisolasi.

## 0.20.0

- OCR-06 menambahkan **Pindai koleksi lama** di Pengaturan. Pemindaian bisa dihentikan dan dijalankan lagi. Foto yang sudah punya teks cukup diperiksa untuk label objek.
- OCR-07 menerima gambar dari Ctrl+V, seret file, atau **Kelola → Tambah gambar**. Gambar disimpan di profil browser, tersedia di filter **Lokal**, dan ikut cadangan JSON.
- OCR-08 memakai teks gambar untuk saran topik dan Koleksi pintar. Pilihan topik manual tetap diutamakan.
- OCR-09 membaca maksimal lima foto yang tersedia per postingan. Pencarian menampilkan foto yang cocok. Tombol jumlah foto membuka album di Koleksi.
- OCR-10 menambahkan perkiraan objek dengan MobileNet lokal. Hasil diberi label terpisah dari teks OCR. Keduanya mengikuti sakelar **Analisis gambar di perangkat**.

## 0.19.1

- Saat bookmark atau Simpan di Threads sudah dikonfirmasi, Loot memeriksa kembali foto yang terlambat dimuat. Penampil foto bernomor dan menu yang sementara menonaktifkan feed ikut ditangani.
- Klik biasa pada kartu Threads tanpa foto di Koleksi atau popup juga mencoba memulihkan lampiran dari tab yang dibuka. Kartu lama tetap memakai waktu simpan dan catatannya. Foto yang pulih masuk antrean OCR jika diaktifkan.
- Pencarian kandidat gambar dari data halaman mencocokkan ID postingan dan mencoba sumber lain jika gambar pertama gagal dimuat. Perbaikan tidak menambah izin situs.

## 0.19.0

- Loot membaca teks Indonesia dan Inggris dari satu foto atau tangkapan layar pada simpanan baru Facebook dan Threads. OCR berjalan lokal setelah kartu tersimpan, termasuk saat sinkronisasi dari HP.
- Popup dan Koleksi menampilkan cuplikan **Teks gambar** untuk hasil yang relevan. Kata yang cocok disorot. AI lokal juga bisa menemukan makna serupa dari teks itu.
- OCR aktif secara bawaan. Matikan lewat **Koleksi → Pengaturan → Baca teks dalam gambar** untuk menghentikan antrean. Teks yang sudah terbaca tetap bisa dicari dan ikut dalam cadangan JSON. Salinan beresolusi lebih tinggi hanya dipakai sementara.
- Gambar yang tidak bisa diakses, teks terlalu kecil dan video bisa tersimpan tanpa hasil OCR. Koleksi lama belum dipindai secara massal.

## 0.18.0

- **AI lokal** di kolom pencarian popup dan Koleksi menambahkan hasil berdasarkan makna. Pencarian kata kunci langsung muncul dengan sorotan biasa. Hasil tambahan ditandai **Makna serupa**.
- Model teks bawaan memproses kueri dan simpanan di perangkat. Tidak diperlukan akun AI, koneksi internet atau izin tambahan untuk pencarian. Model hanya dimuat saat diperlukan.
- Tanggal relatif, filter sumber, topik, jenis, favorit, dan pengelompokan duplikat berlaku untuk hasil AI. Angka dalam kueri diperiksa sebagai bagian dari kata kunci. Sampah tetap memakai pencarian biasa.
- Klik **AI lokal** untuk mematikan hasil tambahan di tampilan tersebut. Jika model tidak tersedia, pencarian biasa tetap berfungsi dan tombol **Coba AI** tersedia.

## 0.17.0

- **Deteksi duplikat lintas platform** menampilkan satu kartu untuk pasangan Facebook dan Threads yang cocok di Koleksi dan popup. Klik kartu untuk membuka sumber utama, atau klik nama sumber kedua untuk membuka versi lain.
- Pencocokan lokal menggunakan teks panjang, tautan tunggal atau pratinjau foto yang identik. Simpanan lama ikut diperiksa tanpa sync ulang. Menu kartu menyediakan **Pisahkan sumber** dan **Kelompokkan otomatis**.
- Catatan, favorit, sematan, topik, tanggal, serta tautan asli tetap terpisah. Pilih dan Sampah menampilkan masing-masing sumber. Cadangan JSON menyimpan keduanya dan pilihan pemisahan.
- Koleksi pintar, Current Obsessions, Forgotten Gems, dan Random Loot memperhitungkan pasangan yang terdeteksi.

## 0.16.0

- **Background Auto Sync** mengecek Tersimpan Facebook dan Threads saat browser dibuka dan setiap 15 menit selama browser aktif. Platform yang sebelumnya dinonaktifkan tetap nonaktif.
- Panel Sync menyediakan jadwal terpisah untuk setiap platform. Pilih 15, 30, atau 60 menit, hanya saat browser dibuka, atau nonaktif. Cek manual tetap tersedia.
- Pemeriksaan otomatis tidak membuka tab. Jika Threads membutuhkan halaman lengkap, klik Cek Threads untuk mengizinkan tab sementara.
- Pengecekan berkala melewati unduhan pratinjau lama jika penanda terakhir ditemukan. Facebook kini mencari penanda tersebut sebelum berhenti pada kartu dari PC agar simpanan HP di antaranya ikut terbaca.

## 0.15.0

- **Current Obsessions** di Koleksi menampilkan hingga tiga topik yang paling sering disimpan dalam 7 atau 30 hari terakhir. Bandingkan jumlahnya dengan periode sebelumnya yang sama panjang.
- Klik topik untuk menerapkan Koleksi pintar dan rentang tanggal. Pencarian, sumber, Favorit, jenis dan filter topik tetap berlaku. Forgotten Gems dilepas karena berfokus pada simpanan lama.
- Ringkasan dihitung dari simpanan aktif di profil lokal. Tidak ada izin atau data tersimpan baru.

## 0.14.0

- Forgotten Gems memilih satu tautan lama di Koleksi setiap hari. Buka sumbernya langsung, ganti saran dengan tombol panah, atau pilih **Lihat semua**. Saran tersembunyi saat mencari, memfilter, memilih kartu, atau membuka Sampah.
- **Filter → Forgotten Gems** menampilkan tautan yang sudah disimpan minimal 30 hari dan tidak dibuka dari Loot selama 30 hari terakhir. Filter bisa digabungkan dengan Koleksi pintar, Favorit dan Random Loot.
- Loot menyimpan waktu klik terakhir di kartu lokal, tanpa izin baru. Cadangan JSON tidak menyertakan waktu ini. Kartu tanpa riwayat menggunakan tanggal simpan.

## 0.13.0

- Koleksi pintar mengelompokkan simpanan aktif dari Facebook, Threads, dan web berdasarkan pola yang muncul setidaknya dua kali. Loot menampilkan hingga tiga saran di atas daftar. Buka **lainnya** untuk melihat sisanya.
- Pilih kelompok untuk mempersempit hasil di Ringkas atau Galeri. Pencarian, filter, Random Loot dan pemilihan massal tetap mengikuti kelompok aktif. Klik ulang untuk melepasnya.
- Perhitungan berjalan di browser dan mengikuti perubahan topik, sinkronisasi, Sampah serta pemulihan. Tidak ada izin baru, salinan postingan tambahan atau perubahan format cadangan.

## 0.12.0

- Pencarian dan simpanan terbaru kini langsung terlihat saat membuka popup. Thumbnail kecil di kanan dan cuplikan dua baris memberi ruang untuk lebih banyak tautan. Tekan `/` untuk mencari di seluruh koleksi.
- Buka **Sync** untuk mengecek Facebook atau Threads, mengubah sync otomatis dan menangani kendala. Platform dari tab aktif muncul lebih dulu. Tekan Escape untuk menutup panel.
- Posisi gulir dan fokus tautan dipertahankan saat status sync berubah. Pencarian tetap menampilkan teks yang cocok dan Random Loot menampilkan cuplikan lengkap.

## 0.11.1

- Jika pratinjau baru membuat simpanan Threads melebihi kuota, Loot mencoba menyimpan ulang tautan dan teks tanpa gambar baru. Durasi video, catatan dan pratinjau lama tetap dipertahankan selama data tersebut masih muat.
- Popup menghitung pratinjau yang berhasil tersimpan setelah pengecekan selesai, termasuk hasil dari tab Tersimpan sementara. Kartu baru tidak dihitung sebagai pemulihan.
- Cek manual melanjutkan giliran pratinjau setelah browser dimulai ulang. Saat izin gambar diberikan, Loot mencoba lagi dari posisi pengecekan yang terhambat tanpa membuka tab sementara.

## 0.11.0

- Koleksi dibuka dalam mode Ringkas dengan thumbnail di kanan. Galeri memberi ruang lebih untuk gambar, video dan kutipan teks. Loot mengingat mode terakhir per profil browser.
- Gabungkan aksi kartu di menu **•••**, filter tambahan di **Filter**, serta Bookmark, Impor, Ekspor dan Sampah di **Kelola**. Filter, sorotan pencarian dan pilihan massal tetap aktif saat berganti mode.

## 0.10.4

- Kenali lampiran Threads di dalam pembuka foto bertingkat, tautan media, gambar responsif dan latar gambar. Periksa lagi saat Threads mengonfirmasi Simpan.
- Saat pengguna memilih **Cek Threads**, periksa juga maksimal dua kartu Threads terbaru yang masih dianggap teks. Gunakan gambar dari postingan dengan ID yang sama dan pertahankan isi serta waktu simpan kartu.

## 0.10.3

- Tampilkan gambar lampiran bersama cuplikan teks Facebook dan Threads di Koleksi dan popup. Klik kartu tetap langsung membuka sumber.
- Kenali foto yang dibungkus tombol, dimuat belakangan atau tersedia di metadata Tersimpan. Sync bisa memperkaya kartu lama dengan ID yang sama.
- Tampilkan penanda Gambar jika pratinjau belum tersedia. Filter, pencarian dan cadangan JSON mempertahankan informasi ini.

## 0.10.2

- Hapus panel Detail simpanan. Klik kartu bertautan langsung membuka sumber asli. Catatan pribadi punya tombol terpisah pada kartu.
- Cek manual mencoba memulihkan hingga enam thumbnail video lama melalui permalink, termasuk saat daftar Tersimpan tidak menyertakan videonya. Popup menampilkan hasil pemulihan.
- Izin server gambar Meta bersifat opsional dan ditawarkan setelah pengambilan gambar gagal. Kartu tanpa gambar memakai penanda video ringkas.

## 0.10.1

- Simpan dan sync Facebook serta Threads mencoba poster video ketika pemutar belum siap. Pembacaan Saved juga memakai metadata video yang tersedia di halaman.
- Sync bisa melengkapi pratinjau kartu lama tanpa mengubah batas impor riwayat. Jika gambar belum ada, membuka sumber dari Loot memberi kesempatan untuk membaca frame dari postingan yang cocok. Panel detail ikut diperbarui tanpa menghapus draf catatan.

## 0.10.0

- Koleksi menampilkan kartu bertingkat dengan panel detail lokal. Foto dan video memakai pratinjau lokal jika tersedia. Thumbnail baru mencoba resolusi hingga 512 piksel dengan batas ukuran yang sama.
- Sematkan kartu, tandai favorit dan tulis catatan pribadi yang bisa dicari. Cadangan JSON dan Sampah mempertahankan data ini.
- Filter jenis konten dan tanggal bisa digabung dengan favorit, sumber, topik, pencarian, Random Loot dan pemilihan massal.
- Pengaturan menampilkan pemakaian ruang lokal dan pilihan tema sistem, terang atau gelap untuk Koleksi dan popup. Izin dan perilaku sync tetap sama.

## 0.9.2

- Satu klik **Cek Threads** kini melanjutkan pemeriksaan lewat tab sementara jika daftar belum terbaca di latar belakang. Popup menampilkan prosesnya. Tab tetap terbuka bila diambil alih pengguna.
- Startup Chrome tetap tanpa tab baru. Perilaku Facebook dan izin ekstensi tidak berubah.

## 0.9.1

- Perbaiki sync Threads dari HP saat postingan penanda hilang, daftar belum lengkap, atau halaman baru menampilkan sebagian isi Tersimpan.
- Gunakan waktu simpan yang tersedia dan penanda cadangan sebelum meminta pemeriksaan lewat tab. Tambah opsi **Ambil 1 teratas** untuk satu postingan tanpa tanggal yang dilewati saat membuat patokan awal.

## 0.9.0

- Popup menampilkan 10 simpanan terbaru. Pencarian dan Random Loot menjangkau seluruh koleksi aktif. Tombol Hapus semua dipindahkan ke Pengaturan di Koleksi.
- Tambah pemilihan kartu, pilih semua hasil berdasarkan filter, Sampah 30 hari, pemulihan dan penghapusan permanen. Tombol **Impor** di kepala halaman memulihkan file cadangan.
- Pengaturan menawarkan ekspor sebelum mengosongkan koleksi. Hapus semua memindahkan kartu aktif ke Sampah setelah konfirmasi. Pengaturan bookmark, penanda penghapusan serta posisi sync tetap tersimpan.

## 0.8.1

- Sorot bagian kata yang cocok saat mengetik di Koleksi dan popup, termasuk kecocokan di tengah kata. Memory Search juga menandai padanan kata jika tidak ada kecocokan harfiah pada teks kartu.
- Tampilkan bagian yang cocok saat hasil hanya berasal dari tautan. Popup memperlihatkan cuplikan yang disorot sampai akhir.
- Cegah kartu bertumpuk saat tinggi teks berubah di tampilan satu kolom.

## 0.8.0

- **Random Loot** mengikuti filter dan pencarian aktif. Acak lagi memilih kartu lain jika tersedia.
- Tambah 12 topik otomatis yang bisa dikoreksi dan Memory Search dengan sinonim Indonesia dan Inggris serta filter waktu simpan di Koleksi.
- Tambah **Simpan ke Loot** lewat klik kanan halaman, tautan atau teks. Kutipan dan koreksi topik ikut dicadangkan.
- Tambah impor dan pembaruan bookmark browser setelah pengguna mengaktifkan izin. Izin bisa dicabut tanpa menghapus salinan lokal.

## 0.7.0

- Tambah **Buka koleksi** dengan kartu bertingkat, pencarian, filter Facebook dan Threads, serta navigasi keyboard.
- Tambah ekspor dan pemulihan JSON dengan pemeriksaan isi serta pencegahan duplikat.
- Hapus per kartu menyimpan penanda lokal agar sync rutin melewati kartu yang sudah dihapus.
- Simpan pratinjau gambar yang bisa dibaca browser dan dukung pratinjau video Threads.

## 0.6.2

- Sync Facebook dan Threads berjalan tanpa membuka tab baru saat startup, cek manual dan pencarian tautan otomatis. Loot memakai izin `offscreen` untuk membaca respons halaman secara lokal.
- Bila daftar perlu dimuat oleh situs, Loot mencoba tab Tersimpan yang sudah terbuka atau menawarkan tombol untuk membuka tab baru.

## 0.6.1

- Tampilkan tombol Cek Threads dan Cek Facebook dengan nama platform. Popup mendahulukan platform di tab aktif.
- Wajibkan tujuan eksplisit untuk cek manual dan pengaturan startup agar permintaan yang tidak lengkap tidak memicu sync Facebook.

## 0.6.0

- Tambah pemeriksaan Tersimpan Threads saat startup dan melalui tombol di popup. Simpanan aplikasi HP di akun yang sama dapat masuk ke koleksi lokal.
- Pisahkan penanda, status, alarm, tab, dan pilihan startup Threads dari Facebook. Hapus semua membersihkan kedua penanda tanpa mengubah pilihan startup.
- Tambah izin host untuk domain Threads yang sudah digunakan oleh ekstensi agar worker bisa memvalidasi tab Tersimpan.

## 0.5.2

- Kartu Threads menampilkan nama akun dan tag yang terdeteksi. Pencarian mencakup keduanya.
- Menu Threads hanya menampilkan Simpan ke Loot jika opsi simpan atau batal simpan bawaan tidak terdeteksi.

## 0.5.1

- Threads mengenali bookmark SVG dan perubahan ikon setelah Simpan lewat menu atau bookmark. Kartu asal tetap diperiksa saat ikon diganti.

## 0.5.0

- TH-02 menghubungkan menu Simpan dan bookmark Threads web ke penyimpanan lokal setelah sinyal sukses. Simpan ke Loot tetap tersedia.

- TH-01 menambahkan prototipe pengenal Save Threads dan tujuh pengujian sintetis, termasuk menu Simpan dan ikon bookmark. Verifikasi akun nyata masih diperlukan.

- Tambah [roadmap](ROADMAP.md), [panduan agen](AGENTS.md), [arsitektur](docs/ARCHITECTURE.md), dan [panduan uji](docs/TESTING.md).
- Tambah perintah untuk membaca tiket berikutnya, memeriksa proyek, dan membuat ZIP lokal. Perilaku ekstensi tetap seperti 0.4.6.

## 0.4.6

- Satukan Reel dan tautan sumber dalam satu kartu ketika Facebook mengaitkan keduanya. Perbaiki duplikat lama melalui sync ulang.

## 0.4.5

- Pisahkan penulis, grup, dan caption. Tambahkan pencarian grup dan pelengkapan identitas kartu lama.

## 0.4.4

- Gunakan penanda simpanan untuk membaca item baru dari HP ketika waktu Save tidak tersedia. Pertahankan tab yang diaktifkan pengguna.

## 0.4.3

- Saring waktu Save yang terbaca berdasarkan batas 24 jam.

## 0.4.2

- Perbaiki deteksi permalink profil dan pencocokan cuplikan dengan daftar Tersimpan.

## 0.4.1

- Tambahkan Simpan hanya ke Loot saat Facebook tidak menyediakan Save atau Unsave.

## 0.4.0

- Tambahkan sync Facebook saat startup, tombol Cek sekarang, dan status pemeriksaan di popup.
