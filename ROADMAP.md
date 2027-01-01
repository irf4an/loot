# Loot · Roadmap

## Langkah berikutnya

- [x] SH-01–07 · One codebase, local storage by default, optional [self-hosting](docs/SELF-HOSTING.md) with your own server and Google OAuth.
- [x] SH-08–09 · Review package contents and test local and self-hosted builds in isolated browser profiles.
- [x] SH-10 · Prepare a separate Git repository for distribution.
- [ ] Test Google sign-in and sync on two real devices using an independently configured server.
- [ ] Verify site permissions and capture on real accounts before leaving beta.

- [x] **OFF-03** · [Postingan offline](docs/OFFLINE.md), salinan massal, foto lebih tajam opsional untuk Facebook dan Threads, pengelolaan ruang dan pemulihan dari cadangan.
- [ ] Validasi OFF-03 saat jaringan putus, setelah restart, saat batas tercapai dan saat memulihkan cadangan.

### P8 · Intelligence · Implementasi lokal, belum diuji atau dirilis

- [x] **AI-01** · Rekomendasi simpanan serupa berdasarkan kata khas dan topik.
- [x] **AI-02** · Pencarian visual dengan contoh gambar atau pratinjau kartu melalui MobileNet lokal.
- [x] **AI-03** · Pembentukan kelompok sementara dari isi koleksi saat diminta.
- [x] **AI-04** · Filter kalimat Indonesia di Koleksi dan popup.
- [x] **AI-05** · Deteksi bahasa dan terjemahan lokal bila didukung browser.
- [x] **ASR-01** · Transkripsi lokal eksperimental dari file pengguna pada kartu video, bergantung pada dukungan bahasa dan peramban.
- [ ] [QA P8](docs/TESTING.md#p8) termasuk dukungan bahasa Indonesia dan kinerja pemindaian gambar. Lihat [panduan P8](docs/INTELLIGENCE.md).

### P7 · Pengelolaan koleksi · Implementasi lokal, belum diuji atau dirilis

- [x] **LIB-06** · Koleksi manual, banyak keanggotaan, pemilihan massal dan cadangan JSON.
- [x] **LIB-07** · Seret untuk menambah atau memindahkan kartu antar koleksi.
- [x] **LIB-08** · Operator pencarian di Koleksi dan popup.
- [x] **LIB-09** · Pemeriksaan tautan atas permintaan dan filter tautan mati.
- [x] **LIB-10** · Riwayat lokal per kartu dan hapus riwayat.
- [x] **LIB-11** · Urutan jumlah buka pribadi, terakhir dibuka dan tanggal simpan.
- [x] **LIB-12** · Judul kartu pribadi yang bisa dipulihkan.

[Panduan penggunaan](docs/COLLECTIONS.md) · [Skenario QA tertunda](docs/TESTING.md#p7)

### P6 · Simpan dari web · Implementasi lokal, belum diuji atau dirilis

- [x] **CAP-02** · Pintasan halaman aktif (usulan Alt + Shift + S), deteksi pintasan kosong atau manifest lama, dan aksi simpan di popup.
- [x] **CAP-03** · Tombol kutipan setelah memilih teks di halaman.
- [x] **CAP-04** · Tombol simpan saat mouse diarahkan ke gambar.
- [x] **CAP-05** · Pilihan area tampilan dengan tautan sumber dan OCR sesuai preferensi.
- [x] **CAP-06** · Satu posisi video per kartu YouTube atau halaman HTML5 yang didukung.
- [x] **CAP-07** · Pilih tab web baru dalam jendela aktif dan simpan sekaligus.
- [x] **CAP-08** · Tanda centang pada ikon ekstensi dan menu Simpan untuk halaman yang sudah ada.
- [ ] Jalankan [QA P6](docs/TESTING.md#p6) di Chrome dan Edge. Lihat [panduan penggunaan](docs/CAPTURE.md).

### Sync HP dari tab terbuka · Eksperimental, belum dirilis

- [x] Tampilkan nama akun Instagram dari kredit media dan hanya judul video untuk YouTube di popup, Daftar dan Galeri, termasuk pada kartu lama.
- [x] Utamakan **Cek** untuk enam sumber. Pindahkan jadwal ke tampilan kedua dan temukan profil Instagram atau TikTok dari navigasi situs bila belum ada tab.
- [x] **IG-04** · Tersimpan → Semua postingan Instagram.
- [x] **TT-04** · Kenali akun TikTok yang login dan pilih Favorit dengan satu klik **Cek**. Aktifkan tab sementara sejak pencarian profil jika perlu dan kembali otomatis setelah berhasil jika tab tidak diambil alih. Ikuti pergantian tampilan Favorit dan baca kartu dengan tautan atau ID video. Lewati unggahan dan profil orang lain.
- [x] **YT-04** · Tonton Nanti YouTube. Cek kedua ujung playlist bila semua baris sudah dimuat.
- [x] **X-04** · Markah X. Ambil postingan utama dan lewati isi kutipan.
- [x] Jadwal per sumber, penanda awal, deduplikasi, perlindungan Sampah dan tombol **Cek**. Hanya cek manual yang bisa membuka tab sementara.
- [ ] [Validasi simpanan HP](docs/TESTING.md#sync-hp-dari-tab-terbuka) dengan akun nyata, terutama perubahan daftar tanpa muat ulang, Favorit TikTok dan playlist panjang.

### Simpan langsung dari browser · Eksperimental, belum dirilis

- [x] Pisahkan penulisan thumbnail dari simpanan YouTube dan X. Kenali menu video bertingkat, notifikasi dengan tindakan tambahan, dan pergantian elemen postingan X. Sambungkan kembali tab yang kehilangan pendengar klik setelah pembaruan.
- [x] Tangani perubahan ikon sebelum klik dan tampilkan hasil deteksi terakhir untuk tab aktif YouTube, TikTok atau X di panel Sync.
- [ ] Validasi Tonton Nanti dan Markah pada tab akun nyata yang sudah terbuka saat ekstensi dimuat ulang.
- [x] Pulihkan thumbnail YouTube saat kartu terlihat, serta foto dan poster video X saat menyimpan atau membuka postingan asal.
- [ ] Validasi thumbnail dengan video YouTube dan X di akun nyata, termasuk sesudah ekstensi dimuat ulang dan saat offline.

- [x] **IG-03** · Simpan postingan, carousel atau Reel melalui ikon Simpan Instagram.
- [x] **X-03** · Simpan postingan melalui Markah di X atau Twitter.
- [x] **YT-03** · Simpan video dari tombol atau pilihan Tonton nanti di YouTube. Abaikan playlist lain.
- [x] **TT-03** · Simpan video dan foto melalui Favorit di TikTok.
- [x] Kenali tombol Favorit dan pemutar yang terpisah pada video For You. Tampilkan sumber TikTok, Instagram, YouTube dan X meski koleksi belum berisi simpanan dari sumber itu.
- [x] Simpan thumbnail TikTok lokal dan coba lengkapi pratinjau saat kartu lama dibuka.
- [x] Cocokkan Favorit di Saran dengan ID dari pemutar atau aksi TikTok saat tautan dan data tombol tidak tersedia. Uji respons terlambat, pembatalan dan klik beruntun pada halaman simulasi.
- [x] Tangkap konfirmasi “Ditambahkan ke Favorit” di Saran saat tombol hanya menampilkan ikon dan angka. Uji ID yang datang sebelum klik selesai atau setelah notifikasi menghilang.
- [ ] Validasi ulang Favorit beserta thumbnail di akun nyata dari Beranda dan tautan video lengkap setelah laporan regresi.
- [x] Pisahkan identitas video di halaman detail dari pemutar dan kartu di belakangnya. Uji pergantian pemutar, pembatalan, komentar terbuka dan poster terlambat.
- [x] Kenali konfirmasi “Ditambahkan ke Favorit” di halaman video dengan tombol tanpa label. Abaikan notifikasi lama dan tautan rekomendasi.
- [x] Pengguna mengonfirmasi Favorit dari tautan video langsung masuk ke Loot.
- [x] Lengkapi gambar dan caption video TikTok lewat komponen dengan ID yang cocok. Coba sampul alternatif dan perbaiki kartu lama saat popup dibuka di tab video.
- [x] Pengguna mengonfirmasi thumbnail dan caption pada tautan video TikTok baru.
- [ ] Validasi pemulihan kartu TikTok lama di akun nyata.
- [x] Perbaiki pembacaan caption Instagram dan X serta konfirmasi Tonton Nanti dan Favorit dari beranda. Coba lengkapi kartu Instagram atau X yang kurang lengkap saat dibuka dari Loot.
- [ ] Validasi variasi tampilan dan konfirmasi situs di akun nyata dengan [skenario desktop](docs/TESTING.md#simpan-langsung-dari-browser).

### Integrasi gelombang 3 · Impor platform baru · 0.32.0

- [x] Satukan impor riwayat dan simpanan dari HP di **Pengaturan → Sumber data → Impor dari media sosial**. Tampilkan panduan per platform, dukung tempel tautan X, dan pisahkan opsi API dari impor lokal. Simpan otomatis di browser tetap berjalan terpisah.

- [x] **IG-02** · Impor ulang lokal JSON Saved Meta & tautan pilihan desktop ([rancangan](docs/ig-sync.md)).
- [x] **TT-02** · Impor ulang lokal JSON `Favorite Videos` / `Favourite Videos` TikTok & tautan pilihan desktop, termasuk dukungan URL `tiktokv.com/share/` dan `/share/video/` ([rancangan](docs/tt-sync.md)).
- [x] **YT-02** · Impor CSV Google Takeout (Watch Later & playlist biasa) serta cek manual API resmi baca-saja opsional untuk playlist biasa bila `oauth2.client_id` tersedia ([rancangan](docs/yt-sync.md)).
- [x] **X-02** · Impor file bookmark lokal (`.json`, `.jsonl`, `.csv`, `.txt`, `bookmarks.js` YTD) serta cek manual API v2 OAuth PKCE opsional dengan tinjauan kandidat ([rancangan](docs/x-sync.md)).
- [ ] Validasi dengan berkas ekspor asli dan (bila dikonfigurasi) kredensial developer YouTube/X pada profil Chrome nyata. Ikuti [panduan uji](docs/TESTING.md#gelombang-3--sumber-data-youtube-instagram-x-dan-tiktok).

### Bookmark browser · 0.32.0

- [x] BM-01 · Bookmark HTTP/HTTPS baru otomatis tersimpan sejak pemasangan.
- [x] BM-02 · Perubahan judul dan URL diproses per bookmark. Penghapusan di browser dan Loot tetap terpisah.
- [x] BM-03 · Impor bookmark lama hanya atas permintaan, dengan pemeriksaan duplikat dan penanda penghapusan.
- [x] BM-04 · Favicon, judul, deskripsi yang dapat dicari dan sampul lokal dari halaman aktif bila tersedia.
- [x] BM-05 · Status **Aktif** dan **Impor bookmark lama** di **Pengaturan → Sumber data**. Tombol Bookmark di Kelola dan sakelar aktivasi dihapus.
- [ ] Validasi tombol bintang, Ctrl+D dan izin saat memperbarui ekstensi di profil uji Chrome. Ikuti [skenario bookmark](docs/TESTING.md).

### Simpan dari web · 0.32.0

- [x] WEB-01 · Kutipan mandiri dari seleksi teks, filter, salin dan tautan ke bagian artikel.
- [x] WEB-02 · Simpan gambar lewat klik kanan, pratinjau lokal, OCR dan sumber web.
- [ ] Validasi menu asli di Chrome dengan pin Pinterest, proyek Behance, Google Gambar dan artikel panjang. Periksa juga pembatasan akses situs dan gambar lintas domain.

### UX Koleksi · 0.32.0

Penyempurnaan [tata letak Koleksi](docs/UX-AUDIT.md) membagi sumber, hasil dan filter ke tiga kolom di layar lebar. Panel Sumber dan Filter bisa ditutup secara terpisah agar Daftar dan Galeri lebih lebar. Loot mengingat kedua pilihan per profil. Validasi pemakaian sehari-hari di profil Chrome masih terbuka.

| Tiket | Perubahan |
| --- | --- |
| ☑ UX-01 | Navigasi **Koleksi / Rekap**. Tampilan **Daftar / Galeri** serta aksi **Acak** dan **Lama tak dibuka**. |
| ☑ UX-02 | **Koleksi pintar** menunjukkan minat 7 atau 30 hari sesuai filter. Klik topik untuk melihat simpanannya. **Rekap** tetap untuk melihat satu bulan atau satu tahun. |
| ☑ UX-03 | Pilihan bertahan saat filter berubah. Jumlah di luar filter terlihat. Penghapusan dan pemulihan menunggu semua pilihan terlihat. |
| ☑ UX-04 | Saring teks gambar yang sulit dibaca hanya saat merangkum. Catatan pribadi perlu dipilih secara eksplisit pada ringkasan kartu. |
| ☑ UX-05 | **Pilih → Ambil poin** untuk satu simpanan atau lebih. Tinjau poin per sumber, ubah pilihan, atau salin poin beserta tautan. |
| ☑ UX-06 | Kelompokkan kutipan yang berbagi topik dan soroti alat yang disebut berulang. Sumber lain tetap terpisah. |
| ☑ UX-07 | Gunakan transkrip terlampir dan artikel offline saat meringkas. **Ringkas artikel** juga tersedia langsung di pembaca. |
| ☑ UX-08 | Rekap personal untuk minat teratas, perubahan dari periode sebelumnya dan tautan yang belum dibuka lewat Loot. |
| ☑ UX-09 | Pintasan pemilihan dan ringkasan, navigasi panah, pemulihan fokus dan dukungan pengurangan gerakan. |
| ☑ UX-10 | [Audit alur dan performa](docs/UX-AUDIT.md) memakai data sintetis dan profil Edge sementara. |

Validasi berikutnya mencakup relevansi topik pada koleksi pribadi, kualitas kutipan dari transkrip panjang, serta kemudahan menemukan simpanan dari Rekap. Frekuensi kunjungan tidak dihitung karena Loot hanya menyimpan waktu terakhir tautan dibuka.

### Integrasi gelombang 2 · Validasi perangkat dan akun

Integrasi gelombang 2 sudah masuk ke main lokal. Tiga fitur berikut masih perlu divalidasi dengan akun uji. [QA lokal](docs/QA-WAVE-2.md) mencakup filter bersama, konsistensi data saat simpan ulang dan pemulihan cadangan. Prioritas berikutnya adalah validasi di perangkat nyata, terutama izin browser dan sinkronisasi HP dengan akun uji.

| Tiket | Alur di Koleksi |
| --- | --- |
| WRAP-01 dan WRAP-02 | **Rekap** membuka Internet Wrapped untuk melihat rekap bulanan atau tahunan dan simpanan terkait. |
| SUM-02 dan SUM-03 | **Pilih → Ambil poin** untuk mengambil kutipan dari simpanan aktif dan menyalin hasil beserta sumbernya. |
| TXT-01 dan TXT-02 | **Lampirkan transkrip** pada video untuk mencari subtitle VTT atau SRT dan membuka waktu yang cocok di YouTube. |

Di `main` lokal, SRC-01 dan SRC-02 menghubungkan YouTube, Instagram, X dan TikTok ke klik kanan, bookmark, filter sumber dan tautan kartu. Tautan YouTube memakai posisi tonton yang tersimpan. LINK-01 dan LINK-02 menambahkan menu tautan dari teks dan OCR. OFF-01 dan OFF-02 menghubungkan pembaca artikel ke simpan dari tab aktif, baca offline, Sampah dan cadangan.

Tahap QA mencakup pemilihan isi utama saat ada rekomendasi, ukuran salinan di popup, filter **Artikel offline** di Koleksi dan Sampah, serta filter sumber. Lihat [skenario QA](docs/TESTING.md), [laporan integrasi](docs/INTEGRATION-WAVE-2.md) dan [dependensi tiket](docs/BACKLOG.md).

### SUM-01 · Validasi ringkasan kartu lokal

Uji ringkasan pada tangkapan layar OCR, album multi-foto, dan catatan panjang di Chrome (termasuk dengan dan tanpa API `Summarizer` bawaan perangkat). Lihat [panduan uji](docs/TESTING.md#sum-01--ringkasan-kartu-lokal).

### PERF-17 dan PERF-18 · Validasi waktu buka Koleksi dan memori AI lokal

Uji pembukaan koleksi besar, pencarian aksen/sinonim, serta pencarian AI lokal setelah berpindah tab atau diam 90 detik di Chrome. Lihat [hasil benchmark](docs/TESTING.md#perf-17-dan-perf-18--waktu-buka-dan-memori-ai-lokal).

### PERF-16 · Validasi pembaruan inkremental

Uji perubahan catatan, favorit, topik, pasangan lintas platform dan Sampah pada koleksi besar di Chrome, termasuk saat sync berjalan. Lihat [panduan uji](docs/TESTING.md#perf-16--pembaruan-inkremental).

### PERF-15 · Hasil benchmark hingga 10.000 simpanan

Pada 10.000 kartu, perubahan satu catatan terlihat setelah 1,40–1,46 detik. Prioritas yang disarankan adalah mengukur biaya membaca ulang data dan memperbarui indeks setelah satu kartu berubah. [Metode dan hasil](docs/TESTING.md#perf-15--koleksi-hingga-10000-simpanan).

### PERF-14 · Validasi pencarian saat mengetik

Uji kata pendek, komposisi teks dan navigasi keyboard di Koleksi serta popup. [Panduan uji](docs/TESTING.md#perf-14--pencarian-saat-mengetik).

### PERF-13 · Validasi pembaruan kartu

Periksa bahwa penambahan simpanan, perubahan catatan dan hasil OCR mempertahankan kartu lain yang masih terlihat. [Panduan uji](docs/TESTING.md#perf-13--pembaruan-kartu).

### PERF-12 · Validasi virtual scrolling

Uji navigasi keyboard, tinggi kartu beragam dan perubahan ukuran layar pada koleksi sehari-hari. [Metode dan hasil](docs/TESTING.md#perf-12--virtual-scrolling).

### PERF-10 · Validasi mode hemat baterai 0.25.0

Uji perubahan daya pada laptop dengan charger fisik. Ikuti [panduan uji](docs/TESTING.md).

### PERF-08 dan PERF-09 · Validasi pengaturan 0.24.0

Uji preferensi pencarian lintas tampilan dan pengaturan pemindaian manual di [panduan uji](docs/TESTING.md).

### PERF-07 · Validasi jeda otomatis 0.23.0

Uji izin opsional, perubahan aktivitas perangkat dan kelanjutan setelah worker tidur di Chrome. Ikuti [panduan uji](docs/TESTING.md).

### PERF-06 · Validasi penyimpanan 0.22.0

Uji koleksi besar di Chrome, termasuk Sampah, pemulihan cadangan dan sinkronisasi setelah upgrade. Ikuti [panduan uji](docs/TESTING.md).

### PERF-01 sampai PERF-05 · Validasi kinerja 0.21.0

Uji penggunaan Chrome sehari-hari dengan banyak tab dan gambar bertema gelap. Bandingkan latensi Simpan saat antrean pemindaian lama aktif. Lihat [benchmark lokal](docs/TESTING.md).

### OCR-06 sampai OCR-10 · Validasi album dan analisis gambar 0.20.0

Uji album dari Save bawaan dan sync HP di Facebook dan Threads. Pastikan gambar kedua dapat ditemukan lagi. Periksa ketepatan perkiraan objek, pemakaian ruang, dan keterbacaan foto lama dengan langkah di [panduan pengujian](docs/TESTING.md).

### Foto Threads · Validasi 0.19.1

Periksa postingan dengan foto vertikal di akun uji, lewat bookmark dan menu Simpan. Buka kartu lama dari Koleksi untuk menguji pemulihan di tab sumber. Pastikan thumbnail sesuai dengan foto, catatan tetap ada dan OCR berjalan jika aktif.

### OCR-01 sampai OCR-05 · Validasi teks gambar

Bandingkan hasil Save bawaan dan sync dari HP untuk kedua platform. Uji tangkapan layar berisi teks kecil, campuran bahasa dan gambar tanpa tulisan. Pastikan kata yang hanya ada di gambar bisa dicari dari popup dan Koleksi. Catat kualitas saat hanya thumbnail yang terbaca.

### MEM-02 · Validasi pencarian AI lokal

Bandingkan hasil dengan dan tanpa AI lokal pada kueri sehari-hari. Prioritaskan bahasa Indonesia informal, campuran Indonesia dan Inggris, serta kueri dengan tanggal. Ukur jumlah hasil tambahan yang relevan dan latensi awal pada koleksi besar. Pakai contoh sintetis saat mencatat regresi.

### ORG-05 · Validasi duplikat lintas platform

Periksa hasil pada simpanan sehari-hari dari Facebook dan Threads. Perhatikan kecocokan keliru untuk caption promosi yang dipakai ulang dan pasangan yang terlewat karena kompresi gambar atau teks terpotong. Gunakan contoh sintetis untuk regresi.

### SYNC-01 · Validasi Background Auto Sync

Uji jadwal 15 menit dengan akun yang sama di HP dan PC. Simpan dari HP lalu dari PC sebelum pengecekan berikutnya. Catat apakah kedua kartu masuk dan seberapa sering setiap platform meminta halaman lengkap.

### ORG-04 · Validasi Current Obsessions

Cek apakah topik teratas di koleksi sehari-hari sesuai dengan minat terbaru. Bandingkan angka pada kedua rentang dengan tanggal simpan kartu, terutama setelah impor dari HP. Catat kelompok yang masih terlalu mirip menggunakan contoh sintetis.

### LIB-05 · Validasi Forgotten Gems

Uji relevansi saran harian pada profil yang memiliki simpanan berumur minimal 30 hari. Periksa apakah saran terlalu sering berulang dan apakah batas 30 hari cocok untuk koleksi sehari-hari.

### ORG-03 · Validasi saran Koleksi pintar

Cek tiga saran teratas di koleksi sehari-hari. Perhatikan tag yang kurang relevan, kata ambigu dan lokasi yang keliru, lalu uji koreksi lewat Ubah topik. Gunakan contoh sintetis untuk memperbarui aturan.

### LIB-03 · Validasi pratinjau gambar dan video

Gambar Threads sudah dikonfirmasi tampil oleh pengguna. Uji 0.12.0 dengan foto dan video lama pada akun Facebook dan Threads. Periksa tampilan gambar bersama teks dan hasil sync dari HP. Catat jumlah pratinjau yang pulih dan apakah izin gambar diperlukan, tanpa mencatat URL atau data akun.

### TH-03 · Validasi simpanan Threads dari HP

Pada 0.9.1, pengguna melaporkan Cek Threads berhenti saat daftar belum terbaca di latar belakang. Uji versi saat ini dengan satu simpanan di PC lalu dua simpanan dari HP. Klik Cek Threads sekali, cek urutan, lalu ulangi untuk memastikan tidak ada duplikat. Simulasi Edge lulus. Verifikasi akun nyata masih diperlukan.

### CAP-01 · Validasi P1 di profil browser

Uji menu klik kanan dan bookmark otomatis pada profil uji Chrome. Periksa perubahan URL, impor ulang, pembatasan akses situs dan ketepatan pencarian. Ikuti [skenario P1](docs/TESTING.md) dan catat hasil tanpa menyertakan data pribadi. Android Share tetap masuk tahap evaluasi.

## Urutan pengembangan

Urutan ini merupakan usulan. Kolom terakhir menentukan kapan pekerjaan bisa ditutup. Kerjakan satu tiket utama pada satu waktu dan catat bukti pengujiannya.

| ID | Prioritas dan status | Hasil untuk pengguna | Kriteria selesai |
| --- | --- | --- | --- |
| FB-01 | P0 · Diterima | Save bawaan Facebook, sync HP, satu kartu per postingan | Alur di [skenario Facebook](docs/TESTING.md) menjadi syarat regresi |
| TH-01 | P0 · Simulasi selesai | Dasar untuk Save bawaan Threads | Verifikasi sinyal dan target di akun uji |
| TH-02 | P0 · Uji akun diperlukan | Save bawaan Threads langsung masuk Loot | Sukses menambah satu kartu, simpan ulang nol duplikat, batal atau gagal nol entri. Tombol manual tetap tersedia jika perlu |
| TH-03 | P0 · Perlu validasi | Simpan dari aplikasi Threads di HP, lihat di laptop | Uji akses daftar Saved lewat web dan urutan terbarunya. Bila layak, uji A di PC lalu B di HP, sync dua kali, login kedaluwarsa dan isolasi penanda dari Facebook |
| DATA-01 | P0 · Tersedia | Ekspor, pulihkan, dan hapus per item | Pulihkan salinan uji ke profil kosong. Jumlah, URL, tanggal, dan metadata cocok. Impor ulang tidak menggandakan entri. File rusak tidak menghapus koleksi |
| DATA-02 | Tersedia | Kelola simpanan massal dan Sampah | Pilihan mengikuti filter. Hapus semua hanya dari Pengaturan. Pulihkan sebelum 30 hari, cegah impor ulang setelah penghapusan permanen |
| LIB-01 | P0 · Tersedia | Buka koleksi visual di tab penuh dari popup | Gunakan data lokal yang sama. Kartu teks, gambar, dan video punya tampilan sesuai isi, filter platform, pencarian, navigasi keyboard dan tampilan saat kosong |
| LIB-02 | P1 · Tersedia | Random Loot dan konten lama yang terlupakan | Pilihan acak menghormati filter, menangani 0 atau 1 hasil, dan membuka sumber asli |
| ORG-01 | P1 · Tersedia | Koleksi otomatis tanpa input manual | Satu item bisa masuk beberapa topik. Uji contoh Indonesia dan Inggris, sediakan cara mengoreksi hasil tanpa mengubah sumber |
| MEM-01 | P1 · Tersedia | Cari dari ingatan samar | Bandingkan hasil teratas dengan pencarian teks pada kumpulan kueri tetap. Laporkan akurasi, waktu pencarian, dan ukuran indeks lokal |
| CAP-01 | P1 · Uji profil diperlukan | Bookmark browser dan Share ke Loot | BM-01 sampai BM-05 tersedia secara lokal. Uji impor ulang, perubahan URL dan akses situs di Chrome |
| LIB-03 | P2 · Tersedia | Kartu visual dan thumbnail | Klik kartu membuka tautan asli dalam satu langkah. Catatan punya tombol sendiri. Uji poster video di akun pengguna masih diperlukan |
| ORG-02 | P2 · Tersedia | Sematan, favorit dan catatan pribadi | Data bertahan setelah simpan ulang, pemulihan Sampah dan cadangan. Pencarian menemukan catatan |
| LIB-04 | P2 · Tersedia | Filter tanggal dan jenis | Tanggal lokal inklusif, hasil acak dan seleksi mengikuti seluruh filter |
| UI-03 | P2 · Tersedia | Popup ringkas | Pencarian dan daftar tampil langsung. Panel Sync mendahulukan sumber aktif dan dapat ditutup dengan Escape |
| UI-02 | P2 · Tersedia | Ringkas dan Galeri | Mode tersimpan per profil. Perpindahan mode mempertahankan filter, pencarian dan pilihan kartu |
| UI-01 | P2 · Tersedia | Tema dan penggunaan penyimpanan | Tema berlaku di popup dan Koleksi, ukuran terbaca dari API penyimpanan profil |
| ORG-04 | P3 · Tersedia | Current Obsessions | Terintegrasi di Koleksi pintar sejak UX-02. Pilih 7 atau 30 hari untuk melihat topik terbaru dan pembanding jika ada. |
| PERF-01 | P0 · Tersedia | Sakelar terpisah | OCR aktif secara bawaan, pengenalan objek opsional |
| PERF-02 | P0 · Tersedia | Jeda antrean | 750 ms antargambar saat ada pekerjaan menunggu |
| PERF-03 | P0 · Tersedia | Prioritas | Simpanan baru diproses sebelum sisa pemindaian manual |
| PERF-04 | P0 · Tersedia | Resolusi OCR | Skala adaptif hingga sisi 1.280 piksel dan sekitar 1,2 megapiksel |
| PERF-05 | P0 · Tersedia | Latar gelap | Inversi per baris dan peningkatan kontras |
| PERF-06 | P0 · Tersedia | IndexedDB untuk gambar | Migrasi otomatis, gambar bersama, pemuatan sesuai kebutuhan, Sampah dan cadangan portabel |
| PERF-07 | P0 · Tersedia | Jeda otomatis opsional | Pemindaian manual menunggu perangkat idle 60 detik dan layar tidak terkunci |
| PERF-08 | P0 · Tersedia | Preferensi pencarian semantik | Popup dan Koleksi berbagi pilihan per profil |
| PERF-09 | P0 · Tersedia | Pengaturan Koleksi | Sakelar pemrosesan lokal, pemindaian manual dan ukuran penyimpanan |
| PERF-10 | P1 · Tersedia | Mode hemat baterai | Tunda pemindaian manual saat memakai baterai dan lanjutkan saat daya tersambung |
| PERF-11 | P1 · Selesai | Benchmark Koleksi Ringkas | 1.000, 2.500 dan 5.000 kartu sintetis di profil Edge terpisah |
| PERF-12 | P0 · Tersedia | Virtual scrolling | Ringkas dan Galeri hanya memuat kartu di sekitar layar untuk lebih dari 80 hasil |
| PERF-13 | P0 · Tersedia | Pembaruan kartu | Pertahankan elemen kartu yang tidak berubah di area tampilan |
| PERF-14 | P1 · Tersedia | Pencarian saat mengetik | Gabungkan input cepat pada daftar besar dan muat hasil popup per 30 kartu |
| PERF-15 | P1 · Selesai | Benchmark 10.000 kartu | Waktu buka, pencarian, AI lokal, gulir, edit dan memori Edge |
| PERF-16 | P0 · Tersedia | Pembaruan inkremental | Hanya kartu, indeks, pasangan, topik, Koleksi pintar dan vektor AI yang berubah yang diperbarui |
| PERF-17 | P1 · Tersedia | Optimasi buka Koleksi | Jalur cepat URL, topik bitmask, indeks teks/kata kunci malas dan `smartHints` sementara |
| PERF-18 | P2 · Tersedia | Optimasi memori AI lokal | Tabel kosakata biner, vektor Int8 terpadu, filter skor `< 0,38` dan pelepasan worker idle/tersembunyi |
| OCR-01 | P3 · Tersedia | Mesin OCR lokal | Bahasa Indonesia dan Inggris, antrean satu gambar, sakelar di Pengaturan |
| OCR-02 | P3 · Tersedia | Save di browser | Lampiran gambar pada postingan Facebook dan Threads |
| OCR-03 | P3 · Tersedia | Sync dari HP | Foto yang berhasil masuk saat startup, pengecekan berkala, cek manual atau pemulihan pratinjau |
| OCR-04 | P3 · Tersedia | Pencarian teks gambar | Cuplikan dan sorotan di popup serta Koleksi |
| OCR-05 | P3 · Tersedia | Pencarian AI dari teks gambar | Model lokal mencocokkan cuplikan berdasarkan makna |
| OCR-06 | P3 · Tersedia | Pindai sekarang | Foto lokal yang belum selesai, progres, hentikan, dan lanjutkan |
| OCR-07 | P3 · Tersedia | Tambah tangkapan layar | Tempel gambar atau seret file ke Koleksi. Simpan lokal dan cegah duplikat |
| OCR-08 | P3 · Tersedia | Topik dari gambar | Teks OCR ikut menentukan topik dan Koleksi pintar |
| OCR-09 | P3 · Tersedia | Album foto | Hingga lima foto per postingan, pratinjau sesuai hasil pencarian |
| OCR-10 | P3 · Tersedia | Pengenalan visual lokal | Perkiraan objek utama dengan MobileNet, perlu validasi kualitas pada koleksi nyata |
| MEM-02 | P3 · Tersedia | AI Semantic Search lokal | Model bahasa bawaan, hasil tambahan di popup dan Koleksi, filter tetap berlaku. Relevansi perlu diuji pada koleksi sehari-hari |
| ORG-05 | P3 · Tersedia | Deteksi duplikat lintas platform | Satu kartu, dua tautan, pemisahan manual dan data asli per sumber. Perlu validasi pada koleksi nyata |
| SYNC-01 | Tersedia | Background Auto Sync | Pengecekan berkala per platform tanpa tab baru. Validasi sesi nyata masih berjalan |
| LIB-05 | P3 · Tersedia | Forgotten Gems | Satu saran harian dan filter untuk tautan lama. Waktu buka hanya berasal dari klik di Loot. Sampah, cuplikan tanpa tautan dan tautan yang baru dibuka dikecualikan |
| ORG-03 | P3 · Tersedia | Koleksi pintar | Minimal dua simpanan aktif, kelompok lintas platform, koreksi topik dan filter gabungan. Uji relevansi di profil sehari-hari masih diperlukan |
| SUM-01 | P3 · Tersedia | Ringkasan kartu lokal | Ringkasan per kartu on-demand memakai `Summarizer` jika tersedia, else ekstraktif `assets/potion.bin`/leksikal, salin dan draf catatan |

Simpan bawaan dan sync Threads tersedia. Pengujian akun nyata untuk variasi tampilan dan kasus pembatalan tetap tercatat di TH-01 hingga TH-03.

## Keputusan yang sudah dipakai

- Facebook memakai Save bawaan. **Simpan hanya ke Loot** muncul sebagai cadangan ketika menu tidak menyediakan Save atau Unsave.
- Sinkronisasi satu arah. Unsave di platform tidak menghapus salinan lokal. Postingan lengkap diutamakan ketika tautan media dan postingan terbukti terkait.
- Data tersimpan per profil browser. Pakai satu akun per platform dalam setiap profil. Sync HP Facebook dan Threads tetap berjalan sesuai pengaturan sebelumnya. Jadwal Instagram, TikTok, YouTube dan X hanya membaca daftar di tab yang sudah terbuka.
- Detail penanda, batas 24 jam, dan duplikat Reel ada di [arsitektur](docs/ARCHITECTURE.md).

## Ide untuk dievaluasi nanti

Android Share. Untuk setiap sumber baru, validasi akses dan privasi sebelum menjanjikan sinkronisasi. Tinjau enkripsi ujung ke ujung sebelum memperluas Cloud Sync di luar penggunaan pribadi.

## Cara memperbarui roadmap

Saat tiket selesai, ubah statusnya, catat hasil di [catatan perubahan](CHANGELOG.md), lalu ganti isi **Langkah berikutnya** dengan tiket yang siap dikerjakan. Jika tertahan, tulis kendala dan syarat untuk melanjutkan. Perintah `npm run next` membaca bagian tersebut langsung dari file ini.
