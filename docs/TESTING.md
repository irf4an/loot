# Pengujian dan rilis Loot

[Roadmap](../ROADMAP.md) · [Arsitektur](ARCHITECTURE.md) · [Riwayat](../CHANGELOG.md)

Jalankan `npm run qa:source` untuk menguji folder sumber langsung di profil Edge sementara. ID berasal dari lokasi folder. Uji ZIP tetap memeriksa ID rilis.

## Loot Self-hosted

Pastikan ZIP lokal tidak berisi login, konfigurasi server, modul cloud atau izin identity. Uji pembaruan dari 0.33.0, keberadaan kartu dan penghentian jadwal cloud. Pada versi mandiri, uji server milik sendiri dengan akun yang diizinkan, penolakan email lain, konflik dan logout. Uji otomatis memakai SQLite lokal dan akun sintetis.

Jalankan node scripts/project.cjs qa-self-hosted untuk versi mandiri dengan server contoh. Untuk mode lokal, jalankan npm run check, node scripts/project.cjs package --qa lalu node scripts/project.cjs qa-zip --quick. Pada profil baru periksa simpan lokal, aktifkan dan tolak izin tiap sumber, muat ulang situs, dan periksa pencabutan izin. Uji ekspor dan impor di profil uji terpisah.

## P9 · OFF-03 · Belum dijalankan

- Simpan kartu teks, album, video dan cuplikan tanpa permalink. Ulangi dengan pilihan campuran lebih dari 12 kartu. Pastikan artikel web, tangkapan layar dan arsip lama dilewati saat menyimpan postingan.
- Putuskan jaringan dan buka ulang Koleksi. Periksa `is:offline`, filter Salinan offline, Baca offline dan sumber yang sudah tidak tersedia. Pastikan pembaca tidak meminta media eksternal.
- Uji arsip foto aktif dan nonaktif dengan OCR aktif dan nonaktif, foto Threads yang terlambat, sinkronisasi Facebook dan album. Periksa bahwa pembaruan hanya mempertahankan foto tajam dengan pratinjau yang sama.
- Turunkan batas, coba simpan dan impor, periksa jumlah di Sampah, urutan ukuran, pemulihan, hapus salinan dan hapus permanen. Simulasikan kegagalan IndexedDB dan konflik dua tab. Kartu biasa harus tetap ada.
- Ekspor lalu pulihkan ke profil kosong. Tolak referensi internal, gambar eksternal dan struktur salinan rusak. Pastikan cadangan lama dan pembaca artikel tetap bekerja.

## P8

Skenario berikut menunggu QA. Gunakan data sintetis serta file media milik penguji.

- [ ] Cari kartu serupa, pastikan kartu acuan dan pasangan duplikat dilewati. Periksa urutan, kombinasi filter, hasil kosong, pembaruan data, Pilih, Keluar, Sampah dan Atur ulang.
- [ ] Bandingkan gambar contoh dengan album, poster video dan kartu lokal. Coba data rusak, batas file, pembatalan, hasil sementara, pemindaian ulang dan model gagal dimuat. Ukur CPU dan memori. Pastikan pengenalan objek otomatis tetap berfungsi.
- [ ] Buat kelompok dari topik berulang, uji kartu tanpa teks dan kartu tunggal. Simpan hasil ke koleksi manual. Periksa bahwa analisis tidak mengubah kartu.
- [ ] Bandingkan kueri bahasa Indonesia di popup dan Koleksi dengan operator eksplisit, zona waktu lokal, batas Senin dan akhir bulan, teks dalam petik, URL, OCR dan transkrip.
- [ ] Uji terjemahan dengan deteksi otomatis, sumber manual, pasangan bahasa tak tersedia, paket belum diunduh, pembatalan, salin dan teks lebih dari 12.000 karakter.
- [ ] Verifikasi jalur audio lokal, izin, bahasa Indonesia dan Inggris, file tanpa suara, akhir pemutaran, penghentian dini, waktu segmen, konflik dua tab, batas 2 MiB, ekspor, impor, pencarian dan tautan waktu. Ukur ukuran paket, durasi dan RAM. Pastikan tidak ada permintaan mikrofon atau pengiriman isi media ke layanan daring.

## P7

Skenario berikut masih menunggu QA. Gunakan data sintetis dan tujuan jaringan yang disiapkan untuk pengujian.

- [ ] Buat dua koleksi, tambahkan kartu dari Daftar dan Galeri, uji pilihan massal dan kartu dua sumber. Ganti nama dan hapus koleksi saat beberapa anggota ada di Sampah. Pulihkan dan pastikan kartu tetap utuh.
- [ ] Seret dari daftar umum dan antar koleksi. Coba Ctrl atau Command, menu keyboard, layar sempit, sidebar tertutup, koleksi panjang, tampilan gelap dan impor gambar lokal.
- [ ] Bandingkan hasil popup dan Koleksi untuk operator saja, gabungan teks, nama dalam petik, pengecualian, URL biasa, batas tanggal lokal, OCR dan transkrip. Periksa sorotan teks.
- [ ] Periksa satu kartu, pilihan dan seluruh hasil terfilter. Pastikan tidak ada permintaan sebelum konfirmasi. Periksa 2xx, 404, 410, pengalihan, pembatasan akses, timeout, pembatalan dan kartu berubah saat proses. Pastikan tidak ada cookie atau perujuk.
- [ ] Buka kartu lewat popup, Koleksi, pembaca offline dan penampil gambar. Periksa waktu, jumlah, urutan, penghapusan riwayat, kartu lama, hasil saat filter aktif dan Forgotten Gems.
- [ ] Ubah judul, simpan ulang dari platform, cari judul asli serta baru, lalu pulihkan. Periksa cadangan lama dan baru, koleksi kosong, keanggotaan, konflik antar tab dan pengecualian riwayat serta status tautan.

## P6

Daftar ini untuk tahap QA mendatang. Gunakan profil uji dan halaman sintetis. Ikuti [panduan P6](CAPTURE.md) lalu jalankan pemeriksaan berikut.

1. **CAP-02 dan CAP-08** · Mulai dengan manifest lama dan Alt + Shift + L untuk **Activate the extension**. Muat ulang dari menu Simpan dan pastikan perintah **Simpan halaman aktif ke Loot** muncul. Coba Alt + Shift + S, pintasan kosong, kombinasi pilihan sendiri, menu popup, simpan ulang, peralihan tab, perubahan URL tanpa muat ulang, Sampah dan pemulihan. Pastikan pintasan simpan tidak membuka popup dan tanda centang mengikuti halaman tanpa mengubah posisi video atau catatan lama.
2. **CAP-03** · Uji dua kutipan berbeda, duplikat dengan spasi berbeda, 16.000 dan 16.001 karakter, teks editor, formulir, Escape dan tautan fragmen teks. Pastikan seleksi saja tidak membuat kartu.
3. **CAP-04** · Uji gambar tertaut, gambar lambat, gambar kecil, overlay transparan, sumber berganti, CDN dengan pembatasan dan fallback klik kanan. Pastikan tidak ada tombol Loot di gambar tersimpan.
4. **CAP-05** · Pilih dari setiap sudut pada skala layar berbeda. Uji Escape, batas waktu, perpindahan tab, perubahan dokumen dan guliran. Periksa potongan di IndexedDB, pratinjau, OCR, deduplikasi dan pemulihan JSON.
5. **CAP-06** · Tandai YouTube dan satu video HTML5, perbarui waktunya, buka dari popup dan Koleksi, ekspor dan pulihkan. Uji iklan, video belum siap, URL lain, kunjungan langsung, beberapa pemutar dan iframe. Jangan memulai playback secara paksa.
6. **CAP-07** · Pilih sebagian, semua, tab ganda, tab ditutup atau berubah, tab dari jendela lain serta halaman internal. Periksa hasil, kegagalan parsial, dan tab tetap terbuka. Uji popup sempit, tema gelap dan navigasi papan ketik.
7. Pastikan mode privat dilewati, tidak ada simpanan dari hover saja, lalu ulangi menu klik kanan dan simpan bawaan platform.

## Sync HP dari tab terbuka

Untuk judul kartu, bandingkan hasil sync dengan kartu lama di popup, Daftar dan Galeri. Instagram menampilkan nama dari kredit media berbahasa Inggris atau Indonesia jika tidak ada nama pengguna yang lebih spesifik. Deskripsi gambar otomatis tidak menggantikan caption. YouTube hanya menampilkan judul video dan tetap bisa dicari lewat nama channel.

Tes Node dengan nama `Phone sync` memeriksa jadwal, pembacaan daftar, penanda awal, URL tidak valid, Sampah, catatan, thumbnail dan pengambilalihan tab. Smoke Edge memakai empat halaman sintetis. Pengujian akun nyata dilakukan terpisah.

1. Gunakan akun yang sama di HP dan browser. Tutup tab situs, buka **Loot → Sync** dan periksa enam tombol **Cek**. Coba setiap tombol. Instagram dapat mencari tautan profil lewat beranda. X dan YouTube langsung menuju Markah dan Tonton Nanti. Pastikan hanya ada satu tab sementara per pemeriksaan. Tanpa penanda atau simpanan desktop baru, cek pertama tidak mendatangkan riwayat. Simpan dari HP dan klik **Cek** lagi.
   Untuk TikTok, cek tanpa profil tersimpan dan tanpa tab situs. Popup tidak meminta nama pengguna. Dari halaman ekstensi, klik **Cek** satu kali. Tanpa mengklik tab TikTok, pastikan satu tab langsung aktif, menemukan Profil dari Jelajahi, memilih Favorit, lalu kembali ke tab asal dan menutup tab sementara setelah berhasil. Ulangi setelah menyimpan video di HP. Lalu buka profil sendiri di bagian Video dan klik **Cek** dari sana. Pastikan Favorit aktif di tab yang sama, unggahan tidak ikut tersimpan dan tab tidak ditutup. Biarkan Favorit terbuka, simpan lagi di HP dan cek ulang. Loot harus membaca simpanan baru yang sudah terlihat di tab itu. Kalau video teratas masih sama dengan penanda, Loot memakai tab sementara. Uji profil dan daftar yang baru dimuat ketika halaman terlihat. Pastikan profil yang sudah dikenali bisa dibuka langsung. Ulangi sambil berpindah tab sendiri dan pastikan Loot tidak merebut fokus. Ulangi saat tab belum siap, setelah berganti akun, serta saat Profil di bilah navigasi hanya berupa tombol.
   Coba gulir di tab sementara, sematkan tab, atau tutup tab asal saat Favorit dimuat. Pastikan Loot membiarkan tab TikTok terbuka. Uji juga daftar yang berpindah wadah, kartu thumbnail tanpa tautan di atas simpanan lama, dan pilihan Video di dalam Favorit. Periksa bahwa yang diimpor hanya video baru. Saat ID video terbaru belum terbaca, cek ulang setelah daftar dimuat dan pastikan penanda belum melewati video tersebut.
   Untuk jadwal, buka bagian atas daftar simpanan di browser dan pilih **Sync → Jadwal otomatis → Setiap 15 menit**. Tekan Escape dua kali untuk kembali ke daftar lalu menutup panel.
2. Simpan dua konten dari aplikasi HP. Saat perubahan terlihat di tab daftar, tunggu jadwal berikutnya. Cocokkan ID dan tautan kartu. Ulangi tanpa perubahan, lalu dengan satu kartu di Sampah. Periksa bahwa kartu hanya muncul sekali dan catatan tidak berubah.
3. Coba dua urutan Tonton Nanti dan playlist yang belum lengkap. Coba Markah dengan kutipan, profil TikTok orang lain dan tab unggahan di profil sendiri. Loot harus melewati konten yang tidak dapat dipastikan berasal dari daftar target.
4. Tutup tab daftar, uji startup dan jadwal. Tidak boleh ada tab baru, perubahan fokus, muat ulang, guliran atau perpindahan bagian profil. Ulangi dengan tab yang sedang dipulihkan. Pastikan jadwal nonaktif tidak menjalankan pemeriksaan.
5. Bila daftar belum diperbarui, klik **Cek**. Pastikan hanya tab sementara yang bisa ditutup otomatis. Ulangi sambil mengambil alih tab, mengubah tujuan atau keluar dari akun. Periksa bahwa penanda lama tetap ada jika pembacaan gagal.

## Simpan langsung dari browser

Untuk regresi TikTok, simpan video baru dari Saran saat alamat tetap `tiktok.com` dan tombol hanya menampilkan ikon serta angka. Begitu muncul “Ditambahkan ke Favorit” dan “Kelola”, periksa kartu di popup tanpa menekan **Cek**. Ulangi dari tautan lengkap video lain, lalu kembali ke Saran. Cocokkan setiap tautan, caption dan thumbnail dengan video yang dipilih. Pastikan klik Suka, notifikasi lama dan pembatalan langsung tidak menambah kartu.

Jalankan `npm run check` untuk simulasi DOM dan penyimpanan. Jalankan `node scripts/ocr-benchmark.cjs --smoke .` untuk menguji folder kerja pada profil Edge terisolasi. Delapan halaman HTTPS sintetis disajikan secara lokal, termasuk dua variasi beranda Saran tanpa permalink, feed For You dan dua halaman video TikTok. Pada variasi tanpa data komponen, uji menahan respons lokal aksi Favorit selama 650 milidetik. Kartu harus muncul tepat sekali setelah ID diterima, dengan URL video dan thumbnail lokal yang sesuai. Pengujian akun nyata dilakukan terpisah.

Dengan tab YouTube, TikTok dan X terbuka, muat ulang Loot. Coba simpan video dan postingan baru tanpa menyegarkan tab. Ulangi setelah menyegarkan tab situs. Coba bahasa Indonesia dan Inggris. Setiap simpanan baru harus muncul sekali di popup dan Koleksi serta membuka postingan yang tepat.

Di Edge terisolasi, skenario YouTube menaruh tombol menu di samping blok judul dan memakai notifikasi dengan tombol tambahan. Skenario X mengganti seluruh elemen postingan saat Markah diklik. Keduanya memeriksa respons skrip sebelum klik. Simulasi Node juga memeriksa tab tanpa respons, pergantian ID postingan, kegagalan membaca poster, dan kegagalan menulis gambar setelah tautan tersimpan.

Pada tab YouTube, TikTok atau X yang tetap aktif, buka **Loot → Sync** sebelum menyimpan dan sesudahnya. Periksa status terakhir beserta jamnya. Tanpa klik, tanpa tautan atau tanpa konfirmasi, kartu baru tidak boleh dibuat. Coba tombol yang berganti saat jari dilepas, tekan tanpa klik, lalu batalkan simpan. Status berhasil hanya boleh muncul setelah worker menyimpan kartu. Muat ulang tab dan periksa bahwa status sementara sudah hilang.

| Tiket | Skenario akun nyata | Periksa juga |
| --- | --- | --- |
| IG-03 | Simpan Reel kolaborasi dan slide kedua carousel. | Nama akun dan caption terpisah. Label verifikasi, jumlah kolaborator, komentar dan jumlah suka tidak masuk ke caption. |
| X-03 | Tandai postingan dengan kutipan, teks dalam beberapa elemen dan foto dengan teks alternatif. | Teks utama diprioritaskan. Kutipan dan balasan dilewati. Coba buka kartu lama yang hanya berisi URL dari Koleksi. |
| YT-03 | Pilih **⋮ → Simpan ke Tonton Nanti** di beranda. Tunggu “Telah Disimpan ke Tonton Nanti”. Ulangi dari rekomendasi ketika video lain diputar. | Pastikan hanya video yang dipilih masuk. Buka menu saja, pilih playlist lain, hapus centang atau batalkan dialog tanpa menambah kartu. |
| TT-03 | Pilih TikTok sebelum simpanan pertama. Klik Favorit di Saran saat URL tetap di beranda, lalu di halaman video lain. Buka juga kartu video lama tanpa gambar dari Loot. | Cocokkan tautan, kreator, caption dan gambar di popup, Daftar serta Galeri. Periksa bahwa gambar kartu lama bisa dilengkapi tanpa mengubah catatan. Coba Suka, Bagikan, ikon yang sudah kuning, batal dan pindah video sebelum konfirmasi. |
| TT-03 · Detail | Buka tautan video TikTok dengan panel komentar dan postingan lain di belakangnya. Klik Favorit. Simulasi Edge mengganti pemutar saat diklik dan menunda poster hingga 900 milidetik. | Kartu memakai ID dari permalink dan hanya muncul sekali. Gambar yang datang terlambat melengkapi kartu di tab asal. Pindah ke ID berbeda sebelum konfirmasi harus membatalkan simpan. |
| TT-03 · Ikon tanpa label | Buka video lain dengan rekomendasi di sampingnya. Klik ikon Favorit yang hanya memiliki angka. Periksa pesan “Ditambahkan ke Favorit” dengan aksi “Kelola” yang muncul saat tombol dilepas. | Satu kartu tersimpan untuk video utama. Periksa tautan dan thumbnail di popup, Daftar dan Galeri. Notifikasi lama, kutipan di komentar, klik Suka dan pembatalan tidak boleh menghasilkan kartu. |
| TT-03 · Sampul cadangan | Simulasi Edge memuat dua pemutar tanpa poster dan menyediakan caption serta dua sampul di komponen tombol. URL pertama mengembalikan HTTP 403. | Caption dan gambar kedua muncul pada kartu yang sama. Setelah akses ke CDN simulasi dimatikan, thumbnail tetap tampil di popup, Daftar dan Galeri. |
| TT-03 · Kartu lama | Buka popup di tab video TikTok yang kartunya masih menampilkan URL atau belum punya gambar. Ulangi dengan tab berbeda dan kartu di Sampah. | Hanya kartu aktif dengan ID yang cocok dapat dilengkapi. Jumlah kartu, waktu simpan, catatan dan waktu terakhir dibuka tetap sama. Tidak perlu menekan Favorit lagi. |

Untuk Instagram dan X, buka kartu lama yang tidak lengkap lewat klik biasa di popup dan Koleksi. Periksa lagi setelah sumber dimuat. Ulangi sambil memindahkan kartu ke Sampah atau berpindah postingan di tab sumber. Respons yang terlambat tidak boleh mengubah kartu lain atau memulihkan Sampah.

Uji thumbnail dengan video YouTube yang belum memuat gambar, video X yang belum diputar, foto X dan kutipan yang memiliki media sendiri. Periksa gambar yang benar di Daftar, Galeri dan popup. Kartu YouTube lama dicoba saat terlihat. Buka kartu X yang sudah punya teks untuk memulihkan poster. Setelah thumbnail muncul, buka kembali Koleksi saat offline dan periksa gambar lokal. Uji juga respons 404, gambar terlalu besar dan penghapusan saat mengunduh. Uji Edge terisolasi memakai respons CDN sintetis.

Impor ulang sumber yang sama. Pastikan catatan, waktu dan favorit bertahan. Pindahkan kartu ke Sampah dan pastikan hanya penyimpanan baru yang dapat memulihkannya lewat alur ini. Bila tombol tidak dikenali, tautan tidak tersedia atau situs tidak mengonfirmasi, gunakan klik kanan pada tautan postingan. Simpanan dari aplikasi HP tetap memerlukan impor atau cek manual yang tersedia.

## Rilis 0.32.0

Pada 28 Desember 2026, `npm run package` lulus 234 dari 234 tes. Salinan ZIP rilis diuji dengan `npm run qa:zip` di profil sementara Edge 159.0.4402.78. Seluruh 81 berkas cocok dengan sumber dan uji alur offline lulus. Validasi dengan ekspor asli dan OAuth YouTube atau X belum dilakukan.

## Gelombang 3 · Sumber data YouTube, Instagram, X dan TikTok

Jalankan `npm run check` untuk menguji parser, pemuatan status tab aktif, navigasi keyboard dan deduplikasi tautan X. Jalankan `node scripts/ocr-benchmark.cjs --smoke .` untuk memeriksa tema terang dan gelap, lebar 320 dan 390 px serta impor ulang lokal di profil Edge terisolasi.

Buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial**. Pastikan tiap tab menampilkan satu panduan dan kontrol platform yang sesuai. Uji panah kiri dan kanan, Home, End, Esc serta tombol kembali. Pastikan opsi API YouTube dan X tertutup saat masuk, dan membuka panduan tidak meminta izin atau memulai impor.

Di profil uji Chrome dengan berkas ekspor nyata, periksa hal berikut tanpa membagikan data pribadi.

1. **Instagram (`IG-02`)** · Impor `saved_posts.json` dari Pusat Akun dua kali dan tempel tautan pilihan desktop. Pastikan mojibake UTF-8 terbaca benar, entri kolaboratif dilewati, kartu lama mempertahankan catatan, dan kartu di Sampah tidak bangkit. Lihat [docs/ig-sync.md](ig-sync.md).
2. **TikTok (`TT-02`)** · Impor JSON `Favorite Videos` / `Favourite Videos` dan uji tombol **Tempel tautan** (termasuk URL `tiktokv.com/share/` dan penolakan tautan pendek `vm`/`vt`/`/t/`). Lihat [docs/tt-sync.md](tt-sync.md).
3. **YouTube (`YT-02`)** · Impor CSV playlist Takeout (termasuk Watch Later bila tersedia). Pastikan judul lengkap, posisi tonton, dan catatan pada kartu lama bertahan, serta Watch Later ditolak sebelum permintaan API. Lihat [docs/yt-sync.md](yt-sync.md).
4. **X (`X-02`)** · Impor JSON, JSONL, CSV, daftar URL TXT, atau `bookmarks.js` YTD (dengan ID 19 digit sebagai string). Pastikan akun privat, `like`, dan referensi bersarang dilewati. Jika kredensial API publik tersedia, uji persetujuan eksplisit, tinjauan kandidat, dan tombol **Putuskan X**. Lihat [docs/x-sync.md](x-sync.md).

## Tata letak Koleksi

1. Jalankan `node scripts/ocr-benchmark.cjs --smoke .` untuk memeriksa posisi sumber, Filter, Atur ulang dan kartu pertama pada lebar 320 sampai 1.285 px di profil Edge sementara.
2. Di Daftar dan Galeri, pilih satu sumber, satu Koleksi pintar dan tanggal khusus. Kecilkan jendela melewati 1.120 lalu 820 px. Filter dan hasil tetap sama. Buka Filter di layar sempit, tekan Escape dan pastikan fokus kembali ke tombolnya.
3. Gunakan panah atas dan bawah pada sumber dan Koleksi pintar di desktop. Cek tema terang dan gelap, rentang tidak valid, hasil kosong, mode Pilih, Sampah serta Atur ulang. Pastikan tidak ada gulir horizontal dan semua tindakan masih terjangkau.
4. Aktifkan satu sumber dan Koleksi pintar. Tutup panel kiri dari ikon di samping Sumber. Pastikan Daftar dan Galeri melebar ke kiri, tombol tetap di tempatnya, nama filter muncul di samping jumlah hasil dan kartu yang dipilih tetap tercentang. Di bawah 820 px sumber harus tetap terlihat. Kembali ke desktop lalu muat ulang Koleksi. Panel tetap tertutup sampai dibuka kembali. Ulangi dengan tombol Enter.
5. Di desktop, pilih tanggal lalu tutup panel Filter dengan ikon di kanan atas. Cek jumlah filter pada ikon, tanggal di samping jumlah hasil dan Atur ulang di bilah judul. Tutup kedua panel lalu muat ulang halaman. Hasil harus memenuhi lebar Koleksi. Buka hanya panel kanan dan tekan Escape dari dalam panel. Fokus kembali ke ikon kanan. Pastikan tombol Filter di layar kecil tidak mengubah preferensi desktop.

## BM-01 sampai BM-05 · Bookmark browser

Jalankan `node --test --test-name-pattern="BM-0|CAP-01" tests/sync.test.js` untuk menguji peristiwa, impor, duplikat, Sampah, izin, perubahan URL dan pratinjau yang datang terlambat. Jalankan `node scripts/ocr-benchmark.cjs --smoke .` untuk menguji API bookmark Edge di profil sementara. Uji memakai halaman HTTPS sintetis, gambar lokal dan jaringan eksternal yang diblokir.

Di profil uji Chrome, lakukan pemeriksaan berikut.

1. Buat bookmark lama sebelum ekstensi dipasang. Perbarui atau muat Loot dan periksa izin. Buka kembali Chrome. Bookmark lama belum masuk dan Kelola sudah tidak memuat Bookmark.
2. Gunakan bintang dan Ctrl+D di dua halaman. Pastikan judul, favicon dan deskripsi tampil jika tersedia. Periksa sampul di popup dan Koleksi. Cari kata unik dari deskripsi. Batasi akses satu situs dan cek bahwa tautan tetap masuk tanpa pratinjau.
3. Ubah judul lalu URL bookmark, termasuk ketika worker baru bangun. Hapus bookmark di browser. Kartu di Loot tetap ada. Hapus kartu lain di Loot. Bookmark browser tetap ada.
4. Buka **Pengaturan → Sumber data** dan periksa status **Aktif**. Klik **Impor bookmark lama** dua kali. Bookmark lama masuk sekali tanpa membuka tab. Kartu yang dihapus tetap hilang sampai dibuat bookmark baru untuk URL tersebut.

## WEB-01 dan WEB-02 · Simpan dari web

1. Pastikan kontrol Tempat dan pemilih gambar tidak ada di Kelola maupun Pengaturan, termasuk pada profil dengan preferensi lama. Pulihkan cadangan lama berisi koreksi lokasi. Kartu, artikel dan catatan tetap ada. Ekspor baru tidak menyertakan koreksi lokasi.
2. Di artikel yang sama simpan halaman, dua kutipan berbeda dan satu kutipan berulang. Pilih juga teks di dalam tautan. Harapkan tiga kartu jika seleksi di tautan mengulang salah satu kutipan. Filter **Kutipan**, cari kata di paragraf terakhir, buka teks panjang, salin dan periksa tautan sumber. Coba juga teks formulir, halaman terbatas dan mode privat.
3. Klik kanan gambar di pin Pinterest, proyek Behance dan Google Gambar. Jika Chrome mengelompokkan aksi, pilih **Simpan gambar ke Loot** di submenu Loot. Uji akses situs terbatas dan penuh, gambar dalam tautan, URL data, gambar lintas domain, kartu di luar layar dan gambar tertutup. Pastikan tidak ada kartu tautan palsu saat gagal.
4. Coba dua gambar di satu halaman. Periksa filter Web dan Gambar, **Lihat gambar** tanpa jaringan, OCR sesuai pengaturan, halaman asal, popup, Sampah, simpan ulang dan putaran ekspor/impor.

Tes Node menyimulasikan peristiwa menu, perpindahan tab dan validasi cadangan. Uji Edge dengan profil sementara menjalankan enkode gambar sintetis, penyimpanan IndexedDB, Koleksi, popup dan ekspor. Menu klik kanan asli, pembatasan akses situs dan variasi situs memerlukan uji profil.

## UX-01 hingga UX-10 · Koleksi, ringkasan dan Rekap

Jalankan `npm run check` dan `node scripts/ocr-benchmark.cjs --smoke .` di Windows. Pengujian kedua memuat folder proyek di profil Edge sementara dengan data sintetis.

| Alur | Hasil yang diharapkan |
| --- | --- |
| UX-01 | Beralih dari **Daftar** ke **Galeri**, buka **Rekap** dari navigasi utama, lalu kembali ke **Koleksi**. Mode terakhir tetap aktif. |
| UX-02 | Periksa **Semua tanggal**, **7 hari terakhir**, **30 hari terakhir** dan tanggal khusus. Jumlah di tombol topik mengikuti sumber, pencarian dan rentang. Klik topik untuk membuka hasilnya. Tanpa data periode sebelumnya, hanya angka terkini yang muncul. Saat Koleksi pintar tersembunyi, tanggal tetap dapat dipilih di Filter. |
| UX-03 | Pilih dua sumber, sembunyikan satu lewat filter dan ubah pilihan pada hasil yang terlihat. Jumlah di luar filter tepat. **Ambil poin** menyertakan semua pilihan. Pemindahan ke Sampah dan pemulihan menunggu semua pilihan terlihat. **Tampilkan semua** mempertahankan centang. |
| UX-04 | Campur teks pendek, OCR acak dan tangkapan layar dengan harga yang jelas. Periksa bahwa harga terbaca dan teks rusak dilewati. Pastikan OCR asli masih dapat dicari. Aktifkan catatan di **Ringkas kartu**, tutup lalu buka lagi. Opsi kembali nonaktif. |
| UX-05 | Bandingkan satu kartu panjang, beberapa kartu dengan poin serupa, video dan kartu tanpa teks. Periksa pengelompokan sumber, **Ubah pilihan**, pembatalan dan salinan. Tanpa poin yang dapat dipakai, tombol salin dan coba lagi tersembunyi. Salinan selalu mengecualikan catatan pribadi. |
| UX-06 | Gabungkan dua simpanan Python, satu resep dan satu kartu bertopik yang sudah dihapus manual. Hanya dua kartu pertama berbagi bagian Pemrograman. Periksa judul, istilah bersama dan tautan pada hasil salinan. |
| UX-07 | Coba transkrip VTT, artikel dengan daftar, lampiran rusak dan dokumen panjang. Periksa pembatalan, pemberitahuan tentang sampel dan kembalinya fokus ke pembaca setelah menutup **Ringkas artikel**. |
| UX-08 | Pilih Januari dan bandingkan dengan Desember sebelumnya. Coba satu tahun, periode kosong dan kartu berpasangan lintas periode. Angka, topik dan tautan yang belum dibuka harus mengarah ke daftar yang tepat. |
| UX-09 | Uji panah pada menu, filter, tampilan dan grafik. Coba Ctrl+A dan Ctrl+Enter di dalam dan di luar input teks, Escape pada dialog bertumpuk, navigasi Tab dan pengurangan gerakan. |
| UX-10 | Jalankan `npm run benchmark:ux` terpisah dari tes lain. Catat hasil dan keterbatasan sesuai [audit](UX-AUDIT.md). |

## Pemeriksaan lokal

Buka terminal di folder yang memuat `manifest.json`. Lingkungan awal memakai Node.js 25 dan npm 11. Untuk instalasi dependensi baru, jalankan `npm ci`. Perintah tersebut mengganti isi `node_modules`. Tidak diperlukan untuk sekadar memuat ekstensi.

| Perintah | Cakupan |
| --- | --- |
| `npm run next` | Menampilkan tiket yang siap dikerjakan |
| `npm run verify` | Memeriksa berkas ekstensi, sintaks JavaScript dan tautan dokumentasi lokal |
| `npm test` | Menjalankan tes Node dan jsdom tanpa login |
| `npm run check` | Menjalankan verifikasi dan seluruh tes |
| `node --test --test-name-pattern="^QA-0" tests/sync.test.js` | Menjalankan skenario integrasi dan regresi gelombang 2 |
| `npm run package -- --qa` | Menjalankan `check` dan membuat ZIP lokal di `dist/qa/` tanpa menimpa paket rilis |
| `npm run qa:zip` | Mengekstrak ZIP QA, mencocokkan daftar dan isi berkas dengan sumber, lalu menjalankan alur ekstensi di profil Edge sementara pada Windows |
| `npm run benchmark:ocr -- --combined` | Mengukur OCR dan pengenalan objek secara berurutan pada 12 thumbnail dan 12 screenshot, dengan pengukuran idle sebelum dan sesudahnya |
| `node --test --test-name-pattern="Threads" tests/sync.test.js` | Menjalankan tes yang namanya cocok dengan Threads |

Tes otomatis memakai DOM dan API Chrome simulasi. Hasil hijau belum membuktikan bahwa tata letak Facebook atau Threads yang terbaru masih sama.

## Uji regresi di browser

Gunakan profil uji untuk skenario yang memengaruhi data. Buka `chrome://extensions`, pilih **Reload** pada Loot, dan refresh tab situs terkait. Untuk instalasi baru, pilih **Load unpacked** pada root proyek. Catat versi, platform, bahasa UI, langkah, hasil aktual, dan jenis bukti. Hindari menyertakan isi postingan pribadi.

| ID | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| SYNC-A | Mulai profil lalu cek Facebook dan Threads. Ulangi dengan respons yang membutuhkan JavaScript | Startup tidak membuka tab. Cek Threads manual boleh membuka satu tab sementara bila perlu. Facebook tetap memerlukan pilihan buka tab terpisah |
| SYNC-B | Pilih buka tab dari popup lalu aktifkan tab itu | Pemeriksaan memakai tab baru yang diminta dan membiarkannya terbuka setelah diambil alih |
| FB-A | Simpan postingan grup melalui Save bawaan. Buka pemilih koleksi kedua kali lalu batalkan | Satu kartu, penulis dan grup terpisah jika terbaca. Tidak ada tambahan saat batal |
| FB-B | Buka menu dengan Save, lalu menu dengan Unsave, lalu postingan tanpa keduanya | Tombol cadangan hanya muncul pada kasus terakhir. Salinannya hanya tersimpan di Loot |
| FB-C | Save A di PC, B dan C lewat aplikasi HP pada akun yang sama. Tekan Cek sekarang dua kali | Urutan C, B, A. Riwayat di bawah A tidak masuk. Pengecekan kedua menambah nol |
| FB-D | Coba data dengan waktu Save lebih dari sehari, tanpa tanggal dan tanpa penanda | Entri lama dilewati. Entri tanpa tanggal menunggu penanda. Uji batas tepat 24 jam di simulasi |
| FB-E | Simpan Reel yang juga memiliki tautan postingan grup. Ulangi sync | Satu kartu menuju postingan lengkap. Caption, identitas dan preview yang tersedia dipertahankan |
| FB-F | Uji tab Tersimpan yang diaktifkan pengguna, ditutup saat scan, atau meminta login | Tab yang diambil alih tetap terbuka. Kegagalan terlihat dan cek ulang tetap bisa dijalankan |
| FB-G | Mulai sesi profil baru dengan sync aktif. Ulangi dengan sync nonaktif | Hanya sesi aktif dengan sync menyala yang memulai pengecekan otomatis. Cek manual tetap tersedia |
| TH-A | Simpan dari menu Threads dan coba bookmark pada postingan lain yang bertopik | Satu kartu per ID dengan akun dan topik. Simpan ke Loot hanya muncul saat menu tidak menyediakan Simpan atau Batal simpan |
| TH-B | Cek Threads, simpan A di PC dan B di aplikasi HP. Klik Cek Threads dua kali | B di atas A, nama dan topik terbaca jika tersedia, riwayat lama dilewati, cek kedua nol baru |
| TH-C | Simpan di aplikasi HP lalu mulai sesi Chrome dengan kedua sync aktif. Ulangi saat Threads belum login, lalu saat sync Threads nonaktif | Status Threads dan Facebook terpisah. Tab aktif tetap terbuka. Cek manual tersedia walaupun startup dinonaktifkan |
| UI-A | Cari penulis, grup dan potongan caption. Coba teks berisi tag HTML | Hasil sesuai kueri, tampilan berupa teks, tidak mengeksekusi HTML |
| DATA-A | Di profil uji kosong, tambahkan data contoh lalu hapus saat scan berjalan | Tidak ada entri yang muncul dari respons terlambat. Preferensi dan penanda dipertahankan |
| DATA-B | Ekspor lalu pulihkan dua kali ke profil kosong. Coba file dengan entri terakhir rusak | URL, tanggal dan metadata cocok. Impor kedua dan file rusak tidak mengubah koleksi |
| DATA-C | Hapus satu kartu saat sync, cek kembali lalu simpan ulang dari browser | Kartu tetap hilang hingga simpan ulang. Kartu lain tetap tersedia |
| LIB-A | Buka koleksi, tekan /, cari tag, ubah filter sumber, gunakan Tab dan Enter | Kartu mengikuti filter, tautan membuka sumber yang tepat dan hasil kosong bisa direset |

## Integrasi lanjutan gelombang 2

Gunakan data sintetis di profil uji. Lihat [hasil QA lokal](QA-WAVE-2.md) untuk membedakan skenario otomatis dan validasi manual yang masih diperlukan.

| Area | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| Filter dan transkrip | Lampirkan SRT dan VTT. Cari frasa yang hanya ada di subtitle, lalu ganti filter Video, Artikel offline, sumber dan tanggal saat hasil dimuat. | Hanya hasil filter aktif yang muncul. Waktu YouTube membuka segmen yang cocok. Klik kartu tetap memakai posisi tersimpan. |
| Ambil poin | Pilih dua kartu termasuk satu cuplikan tanpa URL. Batalkan, coba lagi, ubah kartu dari tab lain dan salin hasil. Buka Ringkas kartu setelahnya. | Sumber sesuai pilihan. Proses lama tidak mengisi dialog baru. Catatan tidak berubah. |
| Wrapped | Buat pasangan lintas sumber dengan tanggal di dua sisi pergantian bulan. Bandingkan periode bulanan, tahunan dan kosong. Pindahkan satu kartu ke Sampah. | Rekap memakai waktu lokal dan kartu aktif. Pasangan dalam periode yang sama dihitung sekali. Membuka tautan memperbarui Forgotten Gems. |
| Data bersama | Pasang subtitle identik pada dua video. Pindahkan ke Sampah, simpan ulang dari platform, ubah URL bookmark lalu ekspor dan pulihkan ke profil lain. | Referensi bersama dihitung sekali dan masih dapat dibaca sampai salinan terakhir dihapus. Cadangan aktif lama dan baru bisa dipulihkan. |
| Batas dan tampilan | Coba subtitle rusak, berkas di atas batas, layar sempit, mode gelap, keyboard dan perpindahan Daftar/Galeri. | Kesalahan tidak menimpa data sebelumnya. Dialog dapat ditutup dan fokus kembali ke kontrol yang sesuai. |

## OFF-01, OFF-02 dan SRC-02

Gunakan data sintetis di profil uji. Izin dari dialog browser dan perpindahan tab pengguna perlu diperiksa juga di perangkat nyata.

| Area | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| Artikel | Simpan halaman dengan satu artikel, judul, beberapa subjudul, daftar, kutipan dan kode. Sertakan navigasi, komentar, konten tersembunyi, formulir dan skrip. | Salinan menampilkan teks artikel sesuai urutan, judul sekali, daftar berurutan dan indentasi kode. Elemen yang dikecualikan tidak tampil. |
| Rekomendasi | Letakkan judul dan paragraf utama di `main`, lalu sisipkan kartu rekomendasi berisi `article` dengan subjudul dan cuplikan. Ulangi dengan satu artikel utama bertanda `itemprop="articleBody"` dan judul tersembunyi dalam rekomendasi. | Teks dan judul kartu rekomendasi tidak ikut tersimpan. |
| Filter offline | Simpan satu artikel dan satu tautan Web biasa. Cek popup, lalu pilih **Koleksi → Filter → Artikel offline**. Pindahkan kartu ke Sampah, pulihkan, lalu hapus hanya salinannya. | Ukuran salinan tampil di popup. Filter mengikuti salinan di Koleksi dan Sampah. Sesudah salinan dihapus, kartu tetap ada di **Halaman web**. |
| Akses | Tolak izin, coba lagi, lalu pindah tab atau navigasikan halaman saat pengambilan. Coba juga halaman tanpa isi dan artikel lebih dari 1 MiB. | Loot memberi umpan balik. Kegagalan tidak menimpa salinan yang sudah ada. Izin tidak diminta ketika hanya membuka popup. |
| Salinan | Buka artikel tanpa koneksi, perbarui, ekspor, pulihkan dan hapus salinannya. Coba juga Sampah dan pemulihan. | Salinan aktif dapat dibaca tanpa mengakses situs. Hapus salinan mempertahankan kartu, tautan dan catatan. Ukuran mengikuti perubahan. |
| Sumber | Simpan YouTube, Instagram, X dan TikTok lewat klik kanan serta bookmark. Filter di popup, Koleksi dan Sampah. Kombinasikan dengan pencarian dan Random Loot. | Sumber, jenis dan penulis sesuai informasi yang tersedia. Popup bisa menampilkan lebih dari 10 hasil jika difilter. Filter baru mengikuti penambahan dan penghapusan terakhir tiap sumber. |
| Posisi | Simpan tautan YouTube berisi `t=1m25s` lalu buka dari popup, Koleksi, dan Random Loot. Ulangi dengan URL lain untuk video yang sama, lalu gunakan kartu lama di Forgotten Gems. | Posisi mulai ditampilkan sebagai 1:25 dan tautan memuat `t=85s`. Tidak ada kartu ganda. Durasi video tetap terpisah dari posisi mulai. |

## SUM-01 · Ringkasan kartu lokal

Jalankan `node --test --test-name-pattern=SUM-01 tests/sync.test.js` untuk menguji ambang `canSummarize`, pemisahan kalimat yang menjaga singkatan/desimal (`Jl.`, `No.`, `08.30`, `Rp 25.000`), deduplikasi slide OCR, cabang `action: 'summarize'` di `semantic-worker.js` tanpa mengganggu indeks vektor pencarian, pemakaian `Summarizer` bawaan perangkat (serta pencegahan unduhan saat `downloadable`), fallback leksikal, sanitasi XSS, tombol **Salin**, draf **Simpan ke catatan**, dan pelepasan worker saat dialog ditutup.

Uji manual di Chrome dengan satu kartu pendek (menu **Ringkas kartu** tersembunyi) dan satu kartu berisi OCR panjang atau beberapa foto: buka menu `••• → Ringkas kartu`, periksa badge mesin dan poin ringkasan, uji **Salin** dan **Simpan ke catatan** (pastikan catatan lama tetap utuh sebagai draf sebelum disimpan). Validasi kualitas ringkasan dengan Chrome Built-in `Summarizer` nyata pada perangkat yang sudah memiliki Gemini Nano masih diperlukan.

## PERF-17 dan PERF-18 · Waktu buka dan memori AI lokal

Jalankan `node --test --test-name-pattern="PERF-1[78]" tests/sync.test.js` untuk menguji jalur cepat `parsePost`/`threadsAuthor` (termasuk segmen titik dan parameter kueri), urutan topik bitmask, kesetaraan indeks malas `prepareCard` + `searchCards` pada kata aksen/sinonim/ID/fallback semantik, `smartHints`, tabel hash kosakata biner, vektor `Int8Array` terpadu, pemfilteran skor `< 0,38`, serta pelepasan worker saat tab tersembunyi tanpa mengganggu pekerjaan aktif atau hasil di layar.

Hasil `npm run benchmark:collection` pada Loot 0.30.0, Edge 159.0.4402.78, metode yang sama dengan PERF-15/16 (waktu dalam ms, memori dalam MiB seluruh proses Edge uji):

| Kartu | Buka Ringkas | Spesifik | men | Kosongkan | Edit Ringkas | Edit Galeri | AI pertama | AI berikutnya | Tambahan AI MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | 225 | 32 | 32 | 27 | 10 | 12 | 390 | 258 | +32 |
| 2500 | 313 | 31 | 31 | 28 | 10 | 9 | 420 | 233 | +38 |
| 5000 | 294 | 30 | 32 | 29 | 12 | 8 | 518 | 233 | +31 |
| 10000 | 502 | 32 | 30 | 30 | 14 | 17 | 496 | 232 | +39 |

| Kartu | p95 Ringkas | p95 Galeri | Ketik Galeri | Ketik popup | Tab kosong MiB | Buka MiB | Setelah teks MiB | Sebelum AI MiB | Sesudah AI MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | 16.9 | 17.2 | 122 | 139 | 434 | 459 | 472 | 616 | 648 |
| 2500 | 16.8 | 16.9 | 114 | 132 | 464 | 490 | 501 | 531 | 569 |
| 5000 | 16.8 | 16.8 | 121 | 120 | 404 | 420 | 425 | 587 | 618 |
| 10000 | 16.8 | 16.9 | 135 | 137 | 388 | 435 | 452 | 561 | 600 |

Dibandingkan Loot 0.29.0 pada 10.000 kartu: waktu buka Ringkas turun dari 738 ms menjadi 502 ms (dan dari 2.078 ms di 0.28.0), pencarian AI pertama turun dari 788 ms menjadi 496 ms (dari 1.211 ms di 0.28.0), pencarian AI berikutnya turun dari 266 ms menjadi 232 ms, dan tambahan memori AI turun dari +85 MiB menjadi +39 MiB (0 frame >50 ms pada Ringkas dan Galeri di seluruh ukuran).

Pada `npm run benchmark`, `Memory` tetap `12/12` (0,32 ms) dan `Paraphrases hybrid` tetap `12/12` (`indexMs: 19`, `medianMs: 1,67`). `loadMs` tercatat 288 ms di dalam sandbox lintas-realm `vm.createContext`; pengukuran same-realm `createEncoder` di Node adalah 16,9 ms.

Uji paket `dist/Loot-0.30.0.zip` hasil ekstrak di Edge headless terisolasi lulus untuk pembaruan catatan dengan mempertahankan kartu lain, pencarian literal, sinonim (`kucing helm` → `helmet`), pencarian AI semantik lokal (`transportasi umum` → `railway tickets`), Koleksi pintar, pergantian Koleksi ↔ Sampah, serta pembaruan status sync sesi dan pencarian popup. Validasi pada Chrome sehari-hari (termasuk pelepasan worker saat pindah tab atau diam 90 detik) masih diperlukan.

## PERF-16 · Pembaruan inkremental

Jalankan `node --test --test-name-pattern=PERF-16 tests/sync.test.js` untuk menguji kesetaraan `createCollectionStore` dan `createSmartIndex` terhadap perhitungan ulang penuh (termasuk grup Facebook, pasangan lintas platform, pemisahan, tiga duplikat ambigu, Sampah, dan pemulihan), pencegahan `get(null)` pada `onChanged` dan `refresh(keys)` di Koleksi serta popup, perlindungan balapan respons `get(keys)`, dan penggunaan ulang slot vektor di `semantic-worker.js`.

Hasil `npm run benchmark:collection` pada Loot 0.29.0, Edge 159.0.4402.78, metode yang sama dengan PERF-15 (waktu dalam ms, memori dalam MiB seluruh proses Edge uji):

| Kartu | Buka Ringkas | Spesifik | men | Kosongkan | Edit Ringkas | Edit Galeri | AI pertama | AI berikutnya |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | 448 | 33 | 34 | 30 | 16 | 14 | 580 | 228 |
| 2500 | 502 | 32 | 34 | 29 | 49 | 21 | 717 | 247 |
| 5000 | 562 | 31 | 32 | 29 | 23 | 9 | 599 | 249 |
| 10000 | 738 | 32 | 31 | 28 | 14 | 10 | 788 | 266 |

| Kartu | p95 Ringkas | p95 Galeri | Ketik Galeri | Ketik popup | Tab kosong MiB | Buka MiB | Setelah teks MiB | Sebelum AI MiB | Sesudah AI MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | 18.1 | 91.9 | 137 | 299 | 436 | 462 | 476 | 536 | 596 |
| 2500 | 18.2 | 18.7 | 358 | 162 | 374 | 407 | 421 | 541 | 611 |
| 5000 | 17 | 17.1 | 127 | 119 | 418 | 450 | 451 | 586 | 663 |
| 10000 | 16.9 | 16.8 | 156 | 132 | 427 | 496 | 508 | 653 | 738 |

Dibandingkan PERF-15 (Loot 0.28.0) pada 10.000 kartu: edit satu catatan di Ringkas turun dari 1.396 ms menjadi 14 ms, edit di Galeri turun dari 1.460 ms menjadi 10 ms, waktu buka Ringkas turun dari 2.078 ms menjadi 738 ms, mengosongkan pencarian turun dari 92 ms menjadi 28 ms, dan pencarian AI pertama turun dari 1.211 ms menjadi 788 ms. Satu sampel p95 Galeri pada 1.000 kartu (91,9 ms, 10 frame >50 ms) dan satu sampel ketik pada 2.500/1.000 kartu menunjukkan lonjakan sesaat satu kali pengukuran. Pengujian menggunakan data sintetis di profil Edge terisolasi tanpa akun aktif.

Uji paket `dist/Loot-0.29.0.zip` yang diekstrak di profil Edge headless terisolasi berhasil memeriksa pengelompokan pasangan lintas platform, penyimpanan catatan dengan mempertahankan kartu yang tidak berubah, kemunculan Koleksi pintar saat simpanan baru masuk, pergantian Koleksi ↔ Sampah, pembaruan status sync sesi di popup, penambahan satu kartu, serta pencarian. Validasi di Chrome sehari-hari saat sync nyata masih diperlukan.

## PERF-15 · Koleksi hingga 10.000 simpanan

Jalankan `npm run benchmark:collection` di Windows dengan Node 25 dan Edge, atau `node scripts/ocr-benchmark.cjs --collection 10000` untuk ukuran terbesar. Tiap ukuran memakai profil Edge headless baru seperti PERF-11. Data dibagi rata antara Facebook dan Threads. Separuh kartu berisi gambar WebP sintetis unik dengan hasil OCR siap pakai. Waktu persiapan data tidak dihitung. Uji ini tidak menjalankan sinkronisasi akun atau OCR massal.

Loot 0.28.0, Edge 159.0.4402.78, tampilan 1366 × 768. Waktu dalam ms. Pengukuran satu kali per ukuran kecuali tiga kolom pencarian Ringkas yang memakai median tiga siklus. Beban mesin dapat berubah antarprofil.

| Kartu | Buka Ringkas | Spesifik | men | Kosongkan | Ketik Galeri | Ketik popup | AI pertama | AI berikutnya |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | 453 | 29 | 32 | 29 | 117 | 132 | 742 | 299 |
| 2500 | 775 | 27 | 32 | 59 | 129 | 128 | 744 | 230 |
| 5000 | 2436 | 18 | 32 | 82 | 145 | 120 | 927 | 246 |
| 10000 | 2078 | 24 | 31 | 92 | 131 | 137 | 1211 | 265 |

Pencarian Ringkas mengirim kueri lengkap. Ketikan cepat mengikuti PERF-14. AI memakai kueri sarapan lalu kereta di Galeri, termasuk jeda penjadwalan 200 ms dan render. Kueri berbeda sehingga selisihnya tidak mengisolasi biaya inisialisasi model.

| Kartu | Edit Ringkas | Edit Galeri | p95 Ringkas | p95 Galeri | Tab kosong MiB | Buka MiB | Setelah pencarian teks MiB | Sebelum AI MiB | Sesudah AI MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | 178 | 217 | 17 | 20.3 | 445 | 470 | 483 | 539 | 588 |
| 2500 | 576 | 485 | 19.4 | 32.1 | 382 | 417 | 434 | 484 | 540 |
| 5000 | 916 | 1033 | 17.4 | 35.3 | 328 | 384 | 387 | 550 | 620 |
| 10000 | 1396 | 1460 | 17.2 | 17.6 | 445 | 477 | 482 | 595 | 665 |

Edit diukur dari penulisan satu catatan di penyimpanan hingga teks muncul di DOM. Uji juga memastikan hanya kartu tersebut yang diganti. p95 adalah persentil ke-95 dari 60 interval requestAnimationFrame saat bergulir 180 piksel per langkah. Memori menjumlahkan private bytes semua proses Edge uji pada saat sampel, bukan puncak atau konsumsi eksklusif ekstensi. Lihat PERF-11 untuk detail pengukuran.

## PERF-14 · Pencarian saat mengetik

Jalankan `node --test --test-name-pattern=PERF-14 tests/sync.test.js`. Uji mencakup komposisi, Enter, pembatalan input, hasil AI terlambat dan akses ke seluruh hasil popup.

Benchmark Koleksi tetap memakai kueri utuh untuk pengukuran PERF-11. Setelah uji gulir, skrip mengetik m, me, men dengan jeda 30 ms di Galeri dan popup. Pada 5.000 kartu sintetis di Edge, tiap tampilan memperbarui label hasil sekali untuk 1.000 kecocokan. Waktu dari huruf terakhir sampai frame setelah perubahan label adalah 130 ms di Galeri dan 144 ms di popup, satu sampel termasuk jeda 90 ms. Skrip memeriksa sorotan, 30 hasil awal popup dan pemuatan 30 berikutnya. Kueri singkat ini tidak memuat model semantik.

## PERF-13 · Pembaruan kartu

Jalankan `node --test --test-name-pattern="PERF-1[23]" tests/sync.test.js` untuk memeriksa perubahan kartu di dalam dan di luar layar, posisi aksesibilitas, fokus, gambar, sematan dan sorotan. Setelah pengukuran waktu dan pengguliran, `npm run benchmark:collection` mengubah satu catatan sintetis lewat penyimpanan lokal di tiap tampilan. Skrip memeriksa bahwa hanya kartu kedua yang diganti, gambar pertama tetap terpasang dan fokus keyboard tetap pada menu pertama.

## PERF-12 · Virtual scrolling

Jalankan `npm run benchmark:collection` dengan metode PERF-11. Versi ini memeriksa jumlah hasil logis dan menunggu kartu pertama. Setelah pengukuran, skrip menggulir Ringkas dan Galeri ke tengah, akhir dan awal serta memeriksa kartu terlihat dan jumlah elemen terbatas.

| Kartu | Buka (ms) | arsip99x (ms) | men (ms) | Kosongkan (ms) | Elemen awal | Memori tab kosong / buka / akhir (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.000 | 473 | 30 | 31 | 26 | 573 | 443 / 465 / 476 |
| 2.500 | 738 | 23 | 30 | 36 | 573 | 376 / 407 / 424 |
| 5.000 | 524 | 17 | 32 | 36 | 573 | 381 / 414 / 420 |

Hasil Edge terisolasi di 0.26.0. Waktu buka sekali per ukuran dapat berfluktuasi. Memori mencakup semua proses browser uji. Uji Node PERF-12 memeriksa Pilih semua, pembatalan pilihan dan pencarian di luar layar. Untuk uji manual, gulir kartu dengan catatan panjang, ubah lebar layar, uji tombol Tab dan ubah favorit jauh dari awal daftar.

## PERF-11 · Benchmark Koleksi

Jalankan `npm run benchmark:collection` di Windows dengan Node 25 dan Edge. Setiap ukuran memakai profil sementara baru dengan DNS eksternal diblokir. Skrip memeriksa jumlah hasil serta keberhasilan pemuatan gambar pertama. Data sintetis terbagi rata antara Threads dan Facebook. Separuh kartu memiliki pratinjau WebP unik 320 × 180 di IndexedDB dan teks OCR siap pakai.

Hasil lokal Loot 0.25.0, Edge headless, Core i3-1215U, Ringkas 1366 × 768. Semua waktu dalam milidetik hingga dua callback animasi setelah perubahan DOM. Buka diukur satu kali sejak navigasi dengan browser sudah berjalan, tanpa menunggu seluruh foto. Interaksi memakai median tiga siklus. Kueri dikirim utuh tanpa simulasi pengetikan. Keduanya melewati AI karena mengandung angka atau terlalu pendek.

| Kartu | Buka | arsip99x (1 hasil) | men (20% kartu) | Kosongkan | Elemen di daftar |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1.000 | 664 | 26 | 96 | 420 | 38.000 |
| 2.500 | 1.227 | 90 | 223 | 1.097 | 95.000 |
| 5.000 | 2.274 | 140 | 339 | 1.937 | 190.000 |

| Kartu | Tab kosong (MiB) | Setelah buka (MiB) | Setelah 3 siklus (MiB) |
| ---: | ---: | ---: | ---: |
| 1.000 | 435 | 532 | 722 |
| 2.500 | 463 | 651 | 1.076 |
| 5.000 | 426 | 794 | 1.467 |

Angka memori menjumlahkan PrivateMemorySize64 seluruh proses Edge uji. Tab kosong diukur setelah menyiapkan data. Sampel tidak mengisolasi RAM ekstensi, tidak memaksa pengumpulan sampah dan tidak membuktikan kebocoran. Pada 5.000 kartu, handler input sinkron saat mengosongkan pencarian sendiri memakan 610 ms. Daftar dibangun ulang sepenuhnya oleh render di library.js. Bandingkan ulang dengan data dan perangkat yang sama setelah optimasi. Galeri, pencarian semantik, pemindaian OCR dan akun nyata tidak termasuk.

## PERF-10 · Mode hemat baterai 0.25.0

1. Jalankan `node --test --test-name-pattern=PERF-10 tests/sync.test.js`. Uji mencakup prioritas Save, interaksi dengan idle, charger, Hentikan dan status daya yang tidak tersedia.
2. Dengan beberapa gambar sintetis, aktifkan Mode hemat baterai dan nonaktifkan jeda idle. Cabut charger dan klik Pindai sekarang. Pastikan pemindaian menunggu, lalu sambungkan charger dan periksa kelanjutan otomatis.
3. Cabut charger saat pemindaian berjalan. Gambar berikutnya harus menunggu. Hentikan dan sambungkan charger lagi. Pastikan pemindaian tetap berhenti.

Uji Edge 159 terisolasi mengonfirmasi API daya tersedia. Simulasi perubahan status pengisian melanjutkan OCR dari nol hingga dua gambar selesai. Konsumsi daya fisik belum diukur.

## PERF-08 dan PERF-09 · Pengaturan 0.24.0

1. Buka Koleksi dan popup di profil uji. Matikan Pencarian semantik di Pengaturan. Cari kata yang cocok di popup, tutup lalu buka lagi. Hasil kata kunci harus tetap terlihat dan AI lokal tetap mati.
2. Aktifkan lewat tombol AI lokal pada pencarian yang memenuhi syarat. Pastikan sakelar Koleksi ikut aktif. Uji sebaliknya saat model sedang bekerja dan pastikan hasil lama tidak muncul.
3. Periksa tema gelap dan terang pada layar sempit. Coba navigasi Tab dan Spasi. Ganti pengaturan OCR serta objek dan pastikan antrean lama baru berjalan setelah klik Pindai sekarang.

## PERF-07 · Jeda otomatis 0.23.0

1. Jalankan `node --test --test-name-pattern=PERF-07 tests/sync.test.js`. Simulasi mencakup aktivitas, layar terkunci, worker yang dimulai ulang, Save saat jeda, penghentian dan pencabutan izin.
2. Di profil uji, buka Koleksi → Pengaturan. Pastikan opsi jeda nonaktif. Tolak izin dan cek bahwa scan biasa tetap berfungsi. Aktifkan opsi dan izinkan deteksi aktivitas.
3. Pindai beberapa gambar lama. Saat memakai perangkat, pastikan status Dijeda tampil. Tunggu 60 detik tanpa input dengan layar tidak terkunci. Gerakkan mouse saat scan berjalan. Gambar yang sedang diproses boleh selesai sebelum jeda berikutnya.
4. Hentikan saat jeda dan pastikan scan tidak dilanjutkan saat idle. Ulangi dengan menonaktifkan opsi saat jeda dan pastikan pemindaian langsung lanjut.

## PERF-06 · Migrasi gambar 0.22.0

1. Jalankan `node --test --test-name-pattern=PERF-06 tests/sync.test.js` untuk menguji migrasi ulang setelah kegagalan tulis, deduplikasi, Sampah, gambar pada sync berulang, OCR dan cadangan dengan IndexedDB simulasi.
2. Jalankan `npm run benchmark:ocr -- --storage` untuk membandingkan ruang data kartu sebelum dan sesudah migrasi. Skrip hanya memakai profil Edge baru berisi gambar sintetis. Ukuran IndexedDB menghitung byte gambar unik, tanpa metadata internal browser.
3. Uji dari ZIP yang diekstrak. Periksa thumbnail Koleksi dan popup, layar penuh screenshot, album, hasil pencarian OCR, serta kedua angka penyimpanan. Ekspor lalu pulihkan ke profil kosong. Pastikan data URL gambar tersimpan di cadangan dan referensi internal hanya ada di profil.
4. Simpan dua postingan dengan foto identik. Hapus salah satu permanen. Pastikan foto di kartu lain masih terbaca. Periksa bahwa foto hilang dari IndexedDB setelah kartu terakhir dihapus permanen.

Pada Edge 159 terisolasi, 100 kartu thumbnail sintetis menggunakan 1.196.787 byte sebelum migrasi, 25.763 byte metadata sesudahnya dan 882.738 byte gambar. Untuk 100 kartu screenshot nilainya 5.294.875, 42.791 dan 3.948.088 byte. Pengurangan pada kuota ekstensi berbeda dari pengurangan ruang disk. Uji terpisah berhasil memulihkan empat screenshot beserta empat pratinjau melalui JSON yang diberi spasi hingga 17 MiB setelah database uji dikosongkan.

## Benchmark gambar lokal

Di Windows dengan Node 25 dan Edge, jalankan `npm run benchmark:ocr` dari root proyek. Untuk kontrol singkat sebelum dan sesudah pemindaian, gunakan `npm run benchmark:ocr -- --quick`. [Skrip](../scripts/ocr-benchmark.cjs) membuat profil Edge headless terpisah dengan DNS eksternal diblokir dan halaman Koleksi terbuka. Setiap kartu sintetis memuat menu yang sama dengan nomor berbeda. Pengukuran dimulai setelah penyiapan gambar, memakai antrean Pindai sekarang dan berhenti saat hasil terakhir ditulis. Mode objek saja meniru kartu lama yang sudah memiliki teks OCR.

### PERF-01 sampai PERF-05 · 0.21.0

Pada 26 Desember 2026, pengujian ulang memakai Edge 159, Core i3-1215U, 8 prosesor logis, RAM 16 GB dan 12 gambar sintetis per mode. Pengukuran mencakup jeda 750 ms antargambar. Mode singkat menjalankan OCR saja. Mode lengkap juga memeriksa klasifikasi saja dan kedua fitur bersamaan.

| Masukan | Total | Median setelah gambar pertama | CPU rata-rata | CPU puncak sampel | Kenaikan working set ke puncak |
| --- | ---: | ---: | ---: | ---: | ---: |
| Thumbnail, OCR saja | 35,40 dtk | 2,97 dtk | 10,1% | 21,4% | 84 MiB |
| Screenshot, OCR saja | 38,86 dtk | 3,26 dtk | 10,3% | 21,7% | 154 MiB |
| Thumbnail, objek saja | 33,24 dtk | 2,75 dtk | 9,9% | 20,3% | 67 MiB |
| Thumbnail, teks dan objek | 61,07 dtk | 5,10 dtk | 11,2% | 23,2% | 215 MiB |
| Screenshot, teks dan objek | 62,35 dtk | 5,23 dtk | 11,1% | 21,4% | 189 MiB |

Pada keempat mode yang membaca teks, **JAKARTA** dan **ramen** terbaca di 12 dari 12 gambar per mode. Ini satu tata letak dengan nomor berbeda. Tambahan penyimpanan per kartu sekitar 168 byte untuk teks, 18 byte untuk label dan 186 byte untuk keduanya. CPU saat diam 0,4% sebelum dan 0,2% setelah pengujian.

Dibandingkan putaran pertama 0.20.0, konfigurasi awal baru lebih cepat karena klasifikasi opsional. Dengan kedua fitur aktif, pemrosesan 12 gambar lebih lama sekitar 4–6 detik dan CPU rata-rata lebih rendah. Jeda tidak menjamin batas CPU. Angka memori berfluktuasi, termasuk di dua pengukuran versi lama. Uji manual tambahan perlu mencakup perubahan sakelar saat memindai dan Save baru di tengah sync aktif. Pastikan kartu dari Save didahulukan setelah gambar yang sedang berjalan selesai.

### Pembanding 0.20.0

Hasil 26 Desember 2026 pada Loot 0.20.0, Edge 159, Core i3-1215U, 8 prosesor logis dan RAM 16 GB. Tiap baris uji penuh memuat 12 gambar.

| Masukan | Total | Median setelah gambar pertama | CPU rata-rata | Kenaikan working set ke puncak | Tambahan data per kartu |
| --- | ---: | ---: | ---: | ---: | ---: |
| Thumbnail, teks dan objek | 56,58 dtk | 4,60 dtk | 13,0% | 86 MiB | 172 B |
| Thumbnail, objek saja | 26,71 dtk | 2,19 dtk | 13,0% | 66 MiB | 18 B |
| Screenshot 1280 × 840, teks dan objek | 56,68 dtk | 4,71 dtk | 12,8% | 248 MiB | 172 B |
| Thumbnail, pengulangan | 54,66 dtk | 4,61 dtk | 13,1% | 240 MiB | 172 B |

CPU dihitung dari delta waktu proses Edge yang terlihat lewat CDP dibagi waktu nyata dan jumlah prosesor logis. Working set dijumlahkan untuk proses Edge uji sehingga halaman bersama bisa terhitung berulang. Metrik privateMiB mencatat memori privat yang dialokasikan. Urutan tiga nilai memori adalah awal, puncak tersampel dan tiga detik setelah pemindaian. Pengukuran tidak memisahkan beban antarmuka, model dan browser. Kartu awal berukuran sekitar 11,7 KiB untuk thumbnail dan 51,6 KiB untuk screenshot. Jumlah byte hasil bergantung pada panjang teks dan label.

Kontrol saat Edge baru dibuka mencapai 8,4% CPU. Untuk mengurangi efek startup, skrip kini menunggu enam detik sebelum kontrol awal. Uji singkat menunjukkan 0,4% CPU saat diam sebelum dan sesudah pemindaian. Kata **ramen** terbaca di 6 dari 6 gambar uji singkat. Kata **JAKARTA** berwarna putih pada latar gelap tidak terbaca, termasuk pada screenshot besar. Ini satu desain sintetis. Uji akun nyata dan kelancaran scrolling di Chrome perlu dilakukan terpisah.

## OCR-06 sampai OCR-10 · 0.20.0

1. Jalankan `node --test --test-name-pattern=OCR- tests/sync.test.js`. Muat ekstensi dari root dan ulangi pada ZIP yang diekstrak di profil terpisah.
2. Di profil uji, buka Koleksi. Ambil screenshot sintetis berisi **RAMEN JAKARTA** dan tekan Ctrl+V. Seret beberapa file gambar ke halaman sampai muncul **Lepas untuk menyimpan gambar**, termasuk salinan gambar pertama. Periksa hasil di **Lokal** dan pastikan tidak ada duplikat. Uji teks biasa di pencarian, file tidak valid dan gambar saat analisis dimatikan. Buka gambar, ekspor lalu pulihkan cadangan pada profil kosong.
3. Di Pengaturan, mulai **Pindai sekarang**. Hentikan saat antrean belum habis. Pastikan teks dan catatan tersimpan, kartu di Sampah dan video dilewati, dan pemindaian berikutnya hanya memproses yang tersisa. Uji tanpa jaringan.
4. Uji dua kartu dengan kata **ramen** dan **Jakarta** di foto. Periksa Koleksi pintar dan edit topik salah satu kartu secara manual. Cek hasil pencarian objek berlabel **Perkiraan objek** terpisah dari tulisan yang terbaca.
5. Gunakan dua foto berbeda pada satu kartu Facebook dan Threads, termasuk lewat Saved. Cari kata yang hanya ada di foto kedua. Periksa popup dan Koleksi, ganti foto dengan panah pada album, lalu klik kartu untuk membuka sumber asli. Ulangi sync dengan jumlah foto yang lebih sedikit.

**Uji sintetis** — Edge terisolasi dengan koneksi eksternal diblokir berhasil membaca tulisan pada gambar, mencegah impor ganda, mengenali jam analog, dan memilih foto kedua saat pencarian. Uji DOM dan respons Saved lokal meliputi kedua sumber. Akun nyata masih perlu divalidasi.

## Pemulihan foto Threads 0.19.1

1. Simpan postingan dengan foto vertikal lewat bookmark dan menu Simpan. Uji foto yang muncul setelah konfirmasi, termasuk di dalam penampil bernomor. Pastikan satu kartu menampilkan teks dan gambar yang sesuai.
2. Ganti ID kartu saat foto sedang dimuat, lalu ulangi dengan menghapus kartu. Pastikan gambar berikutnya tidak masuk ke kartu lama dan simpanan yang dihapus tetap di Sampah.
3. Klik kartu Threads lama tanpa gambar dari Koleksi. Pastikan hanya satu tab sumber terbuka. Cek waktu, catatan, thumbnail dan teks OCR di kartu yang sama. Ulangi untuk postingan teks dengan balasan bergambar. Gambar balasan tidak boleh ikut tersimpan.

**Bukti lokal** — Profil Edge terisolasi memakai respons halaman sintetis dengan jaringan eksternal diblokir. Klik bookmark menyimpan teks, lalu memulihkan foto yang muncul 450 milidetik setelah konfirmasi. OCR membaca teks gambar. Satu klik di Koleksi memulihkan foto kartu lama dan mempertahankan catatan. Node dan jsdom juga menguji alur menu, pergantian postingan, penolakan gambar dari sumber lain serta penghapusan. Halaman dan akses CDN akun nyata belum diuji.

## OCR lokal 0.19.0

1. Jalankan `node --test --test-name-pattern=OCR- tests/sync.test.js`. Mesin WebAssembly bawaan dengan kedua bahasa harus membaca kata **LOOT** dari gambar sintetis. Tes lain memeriksa antrean, foto yang sama, pemulihan pratinjau, pembatalan, video, cadangan, perubahan kartu, sorotan aman dan inferensi model pencarian.
2. Uji profil terisolasi dari root dan ZIP. Simpan postingan dengan caption singkat dan foto berisi tulisan yang unik, misalnya **Junior Software Engineer**. Ulangi lewat impor Saved dengan foto lain. Kartu harus langsung tersimpan. Setelah OCR selesai, cari kata **Engineer** di popup dan Koleksi. Pastikan sorotan berada pada **Teks gambar** dan cuplikan hilang ketika pencarian dikosongkan.
3. Cari **kereta api** untuk gambar bertuliskan **Train station and railway tickets** saat AI lokal aktif. Matikan AI dan periksa bahwa kata **railway** tetap dapat dicari. Coba thumbnail kecil, gambar tanpa tulisan, video dan gambar yang gagal dimuat.
4. Matikan **Baca teks dalam gambar** di Pengaturan. Teks lama tetap tersedia. Simpan foto baru dan pastikan tidak ada pemindaian. Pastikan cadangan JSON memuat hasil lama tanpa salinan besar atau URL CDN sementara.

**Bukti lokal** — Di Edge terisolasi dengan jaringan eksternal diblokir, uji memakai dua gambar sintetis melalui jalur simpan Facebook dan impor Threads. Tesseract membaca teks Indonesia dan Inggris. Pencarian kata, hasil berdasarkan makna dan sakelar OCR diuji dengan mesin lokal. Uji ini belum mencakup akun aktif, proses simpan di HP atau kualitas kompresi dari situs asli.

## Pencarian AI lokal 0.18.0

1. Muat ZIP pada profil uji dengan data sintetis. Putuskan koneksi jaringan sebelum mencari. Di popup dan Koleksi, cari `kereta api` di antara kartu “Jadwal kereta api ke Bandung” dan “Train station and railway tickets”. Pastikan hasil pertama disorot dan hasil tambahan berlabel Makna serupa.
2. Nonaktifkan AI lokal untuk menyisakan kecocokan kata kunci. Aktifkan kembali lalu uji filter platform, tanggal, Favorit, Galeri, Random Loot dan pemilihan massal. Pastikan pencarian pendek seperti `men` tetap menyorot teks.
3. Ganti kueri dengan cepat, hapus kartu saat menunggu hasil dan buka Sampah. Respons lama harus diabaikan. Simulasikan model gagal dimuat lalu periksa pencarian kata kunci dan tombol Coba AI.
4. Jalankan `node --test --test-name-pattern=MEM-02 tests/sync.test.js` untuk inferensi model, filter, kegagalan dan respons terlambat. Jalankan `npm run benchmark` untuk membandingkan hasil pertama dari 1.000 kartu sintetis.

**Hasil lokal** — Pada 12 kueri parafrasa sintetis, Memory Search menemukan 2 target di posisi pertama dan pencarian gabungan menemukan 12. Dalam satu pengukuran Node, memuat model memerlukan 227 ms, pembuatan indeks 27 ms dan median pencarian 4,19 ms tanpa jeda ketik maupun render. Contoh ini dipakai saat pengembangan dan belum mengukur akurasi koleksi pribadi. Di Edge dengan jaringan offline, uji ZIP meliputi popup, Koleksi, penonaktifan AI, filter sumber serta Galeri pada lebar 390 piksel.

## Duplikat lintas platform 0.17.0

1. Simpan caption panjang yang sama di Facebook dan Threads. Di popup dan Koleksi, periksa satu kartu dengan dua tujuan. Klik tautan kedua dan periksa sumber serta waktu buka yang tercatat.
2. Ulangi dengan dua tautan artikel yang hanya berbeda parameter kampanye. Coba pula caption pendek, teks terpotong dan ID artikel berbeda. Contoh yang ambigu harus tetap terpisah.
3. Cari catatan yang hanya ada di sumber kedua. Periksa filter platform, Favorit, Ringkas, Galeri, Random Loot dan hitungan Koleksi pintar. Buka salah satu sumber untuk memastikan pasangan ikut keluar dari Forgotten Gems.
4. Klik Pisahkan sumber. Pastikan sync ulang dan pemulihan cadangan mempertahankan pilihan. Klik Kelompokkan otomatis untuk menggabungkan tampilan lagi. Uji penghapusan dan pemulihan satu sumber, lalu periksa bahwa mode Pilih menampilkan keduanya.

**Bukti lokal** — Tes ORG-05 memakai data sintetis. ZIP 0.17.0 dimuat di profil Edge terisolasi dengan tiga simpanan yang menghasilkan dua kartu. Uji mencakup popup, target klik sumber kedua, Ringkas, Galeri, pemisahan dan pengelompokan ulang serta filter Facebook. Belum diuji pada simpanan akun nyata.

## Background Auto Sync 0.16.0

1. Buka Sync di popup. Pastikan sumber aktif tanpa jadwal lama memakai 15 menit dan sumber nonaktif tetap mati. Atur Facebook ke 30 menit dan Threads ke 60 menit. Tutup dan buka kembali popup.
2. Dengan akun yang sama di HP dan browser, pastikan pengecekan awal berhasil. Simpan satu postingan di HP, lalu satu di browser. Biarkan browser aktif tanpa membuka popup. Setelah jadwal berikutnya, cek kedua kartu masuk satu kali dan tidak ada tab baru.
3. Ulangi saat Threads hanya dapat dibaca melalui halaman lengkap. Pastikan tab sementara hanya dapat muncul setelah klik Cek Threads. Uji juga tanpa login dan saat perangkat bangun dari tidur.
4. Pilih Saat browser dibuka untuk satu platform dan Nonaktif untuk platform lain. Pastikan tidak ada alarm berkala, startup hanya mengecek platform pertama dan kedua tombol manual tetap bekerja.

**Bukti lokal** — ZIP 0.16.0 diuji di profil Edge terisolasi. Alarm browser dipercepat dengan respons Saved sintetis. Dua kartu masuk tanpa tab baru, perubahan jadwal tersimpan, dan kedua alarm berkala hilang saat memilih startup saja dan nonaktif. Uji dengan akun nyata dan interval penuh masih diperlukan.

## Riwayat pengujian Current Obsessions 0.15.0

Langkah berikut mendokumentasikan panel versi lama. Untuk alur yang sekarang, gunakan skenario UX-02 di atas.

1. Buka **Current Obsessions** di Koleksi kosong. Tambahkan contoh simpanan terpisah untuk 7 hari terakhir, 7 hari sebelumnya dan bulan lalu. Bandingkan angka di kedua periode dengan tanggal simpan. Cek bahwa satu kartu tidak cukup untuk memunculkan topik dan tanpa data pembanding kolom sebelumnya menampilkan tanda pisah.
2. Coba tiga kartu “Ramen di Jakarta” dan satu “Kopi”. Pastikan Kuliner dan Ramen di Jakarta berbagi satu tempat. Klik topik dan periksa jumlah kartu pada tampilan tanpa filter tambahan.
3. Uji perpindahan periode, fokus keyboard, Escape, filter sumber, pencarian, perubahan topik, Galeri, pemilihan massal dan Sampah. Ringkasan mencakup seluruh koleksi aktif. Kartu yang muncul setelah klik mengikuti filter yang tersisa.

**Bukti lokal** — ZIP 0.15.0 dimuat di profil Edge terisolasi. Dengan 16 kartu sintetis, periode 7 hari menghitung 9 kartu dan periode 30 hari menghitung 16. Memilih Ramen di Jakarta lewat keyboard pada periode 30 hari menampilkan 7 kartu. Pengujian mencakup keadaan kosong, perubahan data saat panel terbuka, Sampah, Escape, Ringkas, Galeri, popup, tema gelap dan lebar 320, 360 serta 1.110 piksel. Relevansi topik di profil asli belum diuji.

## Forgotten Gems 0.14.0

1. Buat tautan sintetis baru dan lama, satu cuplikan tanpa URL serta satu kartu di Sampah. Uji batas 30 hari untuk waktu simpan dan waktu buka terakhir. Filter hanya menerima tautan aktif yang memenuhi kedua batas.
2. Periksa bahwa saran pertama konsisten saat halaman dimuat ulang pada hari yang sama. Ganti saran dengan tombol panah. Pilih **Lihat semua**, ganti ke Galeri, uji sumber, pencarian, pemilihan massal dan Random Loot. Saat filter tidak menemukan hasil, periksa teks batas waktu dan **Atur ulang**.
3. Buka tautan lewat saran atau popup. Pastikan kartu tetap ada di Koleksi, sementara jumlah Forgotten Gems berkurang. Uji simpan ulang, pemulihan Sampah serta cadangan JSON. Simulasi permintaan dari situs, kartu yang sudah dihapus dan tab yang gagal dibuat tidak boleh memperbarui waktu buka.

**Bukti lokal** — Paket 0.14.0 diuji di Edge terisolasi dengan 12 simpanan sintetis. Saran stabil setelah muat ulang dan bisa diganti lewat keyboard. Enam tautan memenuhi syarat. Filter Threads menyisakan tiga, lalu pencarian mempersempit Random Loot menjadi satu hasil. Setelah klik saran, lima tautan masih memenuhi syarat. Pembukaan dari popup juga memperbarui waktu. Uji mencakup lebar 320, 360 dan 1.110 piksel serta tema gelap. Uji tidak memakai akun atau memverifikasi ketersediaan halaman asli.

## Koleksi pintar 0.13.0

1. Siapkan dua simpanan berbeda berisi “Ramen Jakarta” dan “Ramen JKT” di sumber berbeda, ditambah “Ramen Osaka”. Periksa kelompok Ramen di Jakarta (2) dan Ramen (3). Satu simpanan dengan tagar berulang tidak cukup.
2. Periksa tiga saran pertama di Ringkas. Buka daftar lainnya dengan keyboard, pilih kelompok, ringkas daftar lalu pindah ke Galeri. Pastikan kelompok terpilih tetap terlihat. Uji layar sempit dan tema gelap.
3. Gabungkan kelompok dengan pencarian dan filter sumber. Cek Random Loot dan Pilih semua hasil. Ubah topik atau pindahkan anggota ke Sampah sampai habis. Filter tetap aktif meski hasil kosong. Klik ulang kelompok atau Atur ulang untuk kembali.
4. Periksa bahwa Sampah tidak menampilkan saran. Pulihkan kartu dan kembalikan topik otomatis. Simpanan lama dan baru harus masuk tanpa perlu disimpan ulang.

**Bukti lokal** — Paket 0.13.0 diekstrak dan dimuat di Edge terisolasi dengan 12 simpanan sintetis. Tiga saran pertama mencakup Ramen di Jakarta, Kafe anime dan Desain UI/UX. Enter membuka daftar dan memindahkan fokus ke saran berikutnya. Kelompok Ramen tetap aktif saat daftar diringkas dan tampilan beralih ke Galeri. Uji pada lebar 320, 360 dan 1.110 piksel, termasuk tema gelap dan pembukaan popup, lulus. Tes Node dan jsdom mencakup perubahan data dan gabungan filter. Relevansi saran pada akun asli belum diuji.

## Popup ringkas 0.12.0

1. Siapkan 21 simpanan campuran dan pesan kesalahan di kedua platform. Saat popup dibuka, pastikan tanda seru terlihat di **Sync** dan hanya daftar simpanan yang bergulir. Gulir daftar, lalu ubah status sync dan cek posisi baca.
2. Buka **Sync**, cek status serta kontrol per platform. Tekan Escape untuk mengembalikan fokus ke tombol. Ulangi saat koleksi hanya berisi satu simpanan.
3. Tekan `/`, cari kata di tengah teks, pilih **Random Loot**, lalu kembali ke hasil. Periksa sorotan, tema gelap dan akses ke **Buka koleksi**.

**Bukti lokal** — Halaman popup dari ZIP diuji di Edge dengan profil terisolasi dan data sintetis. Pada 400 × 580 piksel CSS, empat dari sepuluh baris terbaru terlihat utuh. Uji juga mencakup tinggi 460 piksel, skala perangkat 125%, menu Sync, perubahan status saat daftar digulir dan pencarian dalam tema gelap. Tinggi konten dengan satu simpanan contoh adalah 310 piksel. Ukuran popup toolbar Chrome dan akun asli belum diuji.

## Pemulihan pratinjau dan simpanan HP 0.11.1

1. Siapkan dua kartu lama tanpa pratinjau per sumber, satu foto dan satu video. Tambahkan dua simpanan baru lewat aplikasi Threads. Klik **Cek Threads** dan **Cek Facebook**. Pastikan pemulihan hanya menghitung kartu lama, termasuk gambar yang baru terbaca di tab sementara. Cek ulang untuk memastikan tidak muncul duplikat.
2. Simulasikan ruang yang cukup untuk metadata tetapi tidak untuk thumbnail. Tautan, teks, durasi dan pratinjau lama harus bertahan. Setelah ruang tersedia, ulangi pengecekan dan periksa urutan serta jumlah kartu.
3. Siapkan lebih dari enam video lama tanpa pratinjau. Pastikan giliran cek manual berlanjut setelah browser dibuka ulang. Jika izin gambar diberikan lewat popup, cek ulang harus dimulai dari posisi kelompok yang terhambat tanpa membuka tab baru.

**Bukti lokal** — Paket 0.11.1 di Edge dengan profil terisolasi dan respons Tersimpan sintetis memulihkan 2/2 pratinjau Facebook dan 2/2 Threads. Dua simpanan Threads baru masuk sekali. Cek kedua menambah nol kartu. Keenam gambar tampil di Ringkas dan Galeri. Respons gambar simulasi tidak memerlukan izin tambahan. Skenario kuota, tab sementara, giliran dan izin diuji di Node dan jsdom. Akses gambar akun nyata masih perlu diuji.

## Ringkas dan Galeri 0.11.0

1. Buka Koleksi di profil kosong. Pastikan Ringkas aktif. Simpan teks, video dan foto vertikal. Bandingkan thumbnail di kanan dengan sampul Galeri dan periksa tampilan sempit serta tema gelap.
2. Gabungkan pencarian, Filter dan Pilih. Ganti mode dan pastikan hasil, sorotan dan centang tetap sama. Muat ulang dan periksa mode terakhir.
3. Buka menu kartu dengan keyboard, tekan Escape lalu periksa fokus. Uji favorit, sematan, catatan, topik dan pemindahan ke Sampah. Buka **Kelola → Sampah**, pulihkan lalu kembali ke Koleksi. Pastikan menu tidak membuka sumber.

## Gambar dan teks 0.10.4

1. Simpan foto dengan caption melalui tombol bookmark Threads dan Simpan Facebook. Uji gambar lebar dan tinggi, foto dalam tombol, avatar, kutipan dan postingan tanpa gambar.
2. Cek kembali simpanan dari HP. Bandingkan gambar dengan caption di Koleksi dan popup. Pastikan ID, catatan dan waktu kartu lama tetap sama. Klik gambar harus membuka sumber sekali.
3. Saat akses gambar gagal, periksa penanda Gambar, filter, pencarian dan cadangan. Ulangi sync saat gambar tersedia kembali.
4. Uji tangkapan layar vertikal dalam tautan media, pembungkus foto bertingkat, gambar responsif yang muncul saat konfirmasi dan foto latar. Pada dua kartu Threads terbaru tanpa penanda, uji **Cek Threads** dengan satu lampiran yang terlewat dan satu teks murni. Hanya lampiran dengan ID yang cocok yang boleh muncul.

**Bukti lokal** — Edge terisolasi mengolah contoh HTML Tersimpan dengan ilustrasi JPEG menjadi thumbnail WebP lokal. Koleksi dan popup diuji pada layar lebar dan sempit dengan gambar, penanda dan teks biasa. Node dan jsdom menguji kedua platform. Hasil pada akun asli belum diverifikasi.

## Kartu dan pemulihan video 0.10.2

1. Klik kartu bertautan atau tekan Enter. Sumber asli terbuka sekali tanpa panel perantara. Uji tombol pin, favorit, catatan, topik dan Sampah secara terpisah. Pastikan catatan lama tetap bisa diedit dan dicari.
2. Gunakan video lama yang tidak muncul di daftar Saved. Klik Cek di popup. Periksa laporan pemulihan, gambar di popup dan Koleksi, urutan, catatan dan kartu yang dihapus saat proses berjalan. Pastikan startup tidak meminta halaman postingan tambahan.
3. Uji server gambar yang menolak akses. Izin bersifat opsional. Penolakan tidak memblokir simpan. Pemberian izin hanya untuk domain terkait dan memicu cek ulang tanpa tab sementara. Uji juga tautan yang dialihkan ke ID lain.

**Bukti lokal** — Edge terisolasi dengan respons sintetis Facebook dan Threads menampilkan dua poster 512 piksel dari tautan yang tidak tercantum di Saved. Klik kartu membuka satu tab. Editor catatan dan tombol izin juga diuji. Tes Node dan jsdom mencakup penolakan serta pemberian izin simulasi. Hasil akun dan izin nyata belum diverifikasi.

## Pemulihan thumbnail 0.10.1 (riwayat)

1. Simpan video Facebook dan Threads sebelum video diputar. Periksa gambar di popup, Koleksi dan detail jika platform menyediakan poster yang terbaca.
2. Cek ulang Saved untuk kartu lama dengan video tanpa thumbnail. Bandingkan tanggal dan jumlah kartu. Pastikan kartu lama di luar batas impor tidak ikut ditambahkan.
3. Untuk kartu yang masih kosong, buka sumber asli dari detail. Biarkan pemutar dimuat, lalu kembali ke Loot. Ulangi dengan tab yang dialihkan ke postingan lain. Gambar dari postingan lain tidak boleh masuk.

**Bukti lokal** — Tes Node dan jsdom mencakup poster, pemulihan, kecocokan permalink dan batas impor. Edge dengan profil terisolasi memproses respons Saved dan poster JPEG simulasi kedua platform hingga thumbnail WebP muncul di Koleksi, detail dan popup. Akses poster dan variasi tampilan akun asli masih perlu diuji.

## Pemeriksaan P2 versi 0.10.0 (riwayat)

1. Siapkan kartu sintetis untuk teks, gambar, video dan web. Periksa susunan pada layar sempit dan lebar. Buka detail dengan Enter, tutup dengan Escape. Uji cuplikan tanpa URL, tautan asli dan gambar yang tidak terbaca.
2. Sematkan kartu lama. Periksa posisi teratas di Koleksi dan urutan waktu di popup. Gabungkan Favorit, jenis, topik dan rentang tanggal yang sama. Pastikan hasil acak serta pilihan massal mengikuti hasil. Balik urutan tanggal untuk menguji peringatan.
3. Tulis catatan, cari potongan katanya, lalu periksa simpan ulang, Sampah, pemulihan dan ekspor ke profil kosong. Pastikan draf yang tertinggal di tab lain tidak menimpa perubahan terbaru.
4. Cek kuota dan jumlah kartu di Pengaturan. Ganti tema, buka popup dan kembali ke pengaturan sistem.

**Bukti lokal** — Profil terisolasi Edge dengan data sintetis menguji Koleksi pada lebar 360 hingga 1.360 piksel, detail, catatan, sematan, favorit, kuota dan tema popup. Tes Node dan jsdom melengkapi pengujian tanggal, cadangan dan konflik catatan. Pengujian ini tidak menggunakan akun platform.

## Pemeriksaan TH-03 versi 0.9.2

- Di Edge dengan profil uji terpisah, simulasikan HTML awal tanpa kartu dan halaman yang merender kartu setelah JavaScript dijalankan. Cek Threads membuka satu tab latar belakang, menambah dua entri di atas simpanan PC, menutup tab tanpa mengalihkan fokus, dan menambah nol entri pada pengulangan.
- Uji juga kegagalan membuka tab, login, pembatalan, pengambilalihan tab, serta startup setelah klik manual. Pastikan tab pengguna tetap terbuka dan izin tab sementara tidak diteruskan ke startup atau Facebook.

- Uji halaman yang memerlukan JavaScript, daftar JSON dengan kartu HTML parsial, penanda pertama hilang dan penanda cadangan masih ada, serta waktu simpan eksplisit. Periksa bahwa penanda tidak bergeser saat batas belum ditemukan.
- Untuk respons Tersimpan yang bisa dibaca di dokumen offscreen, uji popup, Ambil 1 teratas, satu simpanan baru setelah penanda hilang dan cek ulang tanpa duplikat. Respons lengkap tidak memerlukan tab.
- Validasi akun nyata masih diperlukan. Pada akun yang sama, simpan di aplikasi HP dan cek dari laptop. Jika halaman harus dimuat lewat tab, pastikan tab baru hanya muncul setelah klik eksplisit. Jangan sertakan isi akun di fixture atau log.

## Akses cepat dan Sampah

1. Siapkan 13 kartu sintetis. Popup menampilkan 10 terbaru. Cari kartu tertua, acak hasil dan kembali ke daftar. Pastikan Sampah tidak ikut dan popup tidak bisa mengosongkan koleksi.
2. Pilih beberapa kartu, ubah filter platform, lalu periksa bahwa pilihan tersembunyi dilepas. Coba batal, lalu pindahkan seluruh hasil satu platform ke Sampah. Uji pemulihan dan penghapusan permanen per kartu dan massal.
3. Buka Pengaturan, unduh cadangan sebelum Hapus semua. Pastikan jumlah konfirmasi mencakup seluruh koleksi aktif. Pastikan tombol batal aman dan waktu kedaluwarsa isi Sampah sebelumnya tetap sama.
4. Tes dengan jam simulasi memeriksa batas 30 hari, penolakan pemulihan terlambat, penghapusan isi, ekspor, penanda Web dan simpan ulang. Uji Edge dengan profil terisolasi mencakup popup, seleksi, pemulihan, hapus permanen, dan pengosongan koleksi. Gunakan data sintetis.

## Skenario P1

Uji sorotan di Koleksi dan popup dengan tiga kartu berisi “Mentality”, “menarik” dan “requirements”. Ketik `men` lalu `MEN`. Pastikan bagian yang sama disorot di ketiga kartu, kapitalisasi asli tetap terlihat dan sorotan hilang saat pencarian dikosongkan. Uji juga tanda baca, kecocokan di URL saja serta padanan “kucing” dan “cat” di Koleksi.

1. Pada profil uji Chrome tanpa bookmark pribadi, buka Koleksi kosong. Acak harus nonaktif. Klik kanan sebuah halaman HTTPS, pilih Simpan halaman ke Loot, lalu simpan kutipan di halaman itu. Periksa kartu halaman dan kartu kutipan terpisah serta tautan sumbernya. Coba juga klik kanan tautan.
2. Tambah halaman lain dan batasi hasil dengan sumber, topik atau pencarian. Uji Random Loot saat hasilnya satu, lalu Acak lagi saat ada beberapa kartu. Pastikan sumbernya benar, kartu tidak langsung berulang dan penutupan dialog mempertahankan filter.
3. Uji judul “Anime cafe” dan “Belajar desain”. Periksa beberapa topik per kartu, ubah pilihan, muat ulang, lalu pilih Otomatis. Pastikan judul asli tetap sama. Uji ekspor dan pemulihan kutipan serta koreksi topik di profil kosong.
4. Uji bookmark otomatis dan impor manual sesuai skenario BM-01 sampai BM-05 di atas.

**Bukti lokal 0.8.0** — Edge dengan profil terisolasi dan data sintetis menguji Koleksi pada lebar 380 dan 1.230 piksel, filter, pencarian, dialog acak dan pembukaan dialog izin. Event klik kanan serta pemberian dan pencabutan izin bookmark diuji dengan simulasi API. Alur menu browser dan persetujuan izin di Chrome masih perlu diuji langsung.

`npm run benchmark` menjalankan 12 kueri tetap pada 1.000 kartu sintetis. Pada satu pengukuran, hasil pertama tepat untuk 3/12 kueri literal dan 12/12 kueri Memory Search. Median pencarian masing-masing 0,70 ms dan 0,53 ms tanpa render. Data indeks terserialisasi berukuran 93.895 byte. Hasil ini hanya mewakili contoh uji tersebut.

## Lembar kerja TH-01

Jalankan `node --test --test-name-pattern=TH-01 tests/sync.test.js`. [Prototipe](../src/platforms/threads/threads.js) dipakai di ekstensi sejak 0.5.0. Uji TH-02 memeriksa penyimpanan melalui menu dan bookmark.

Screenshot pengguna sebelum menyimpan menunjukkan menu **Simpan**, **Simpan ke Loot**, **Tidak tertarik**, serta ikon bookmark kosong di bawah postingan. Perubahan ikon, toast, label setelah klik dan atribut DOM belum terverifikasi. Simulasi menguji kemungkinan perubahan aria-pressed atau aria-label pada kartu yang sama, termasuk saat menu sudah tertutup.

| Kasus | Sinyal yang perlu dicatat | Bukti saat ini |
| --- | --- | --- |
| Feed dan detail | Menu di luar kartu, Save atau Simpan | Kedua simulasi menghasilkan `th:ABC`. Pada detail, penguji menunjuk kartu utama secara eksplisit |
| Kutipan atau balasan | ID dalam kutipan, balasan dan beberapa permalink | Kutipan dan balasan diabaikan. Dua target setara, kartu berubah atau dilepas menghasilkan nol kandidat |
| Unsave, batal, gagal | Unsave, Batal simpan, tombol Loot, pembatalan eksplisit dan pesan gagal | Nol kandidat, termasuk saat status lama masih ada |
| Konfirmasi terlambat | Menu hilang sebelum status baru | Post saved atau Postingan disimpan diterima jika target tetap sama |
| Dua Save aktif | Satu toast Saved tanpa ID | Kedua kandidat dibatalkan untuk menghindari salah atribusi |

**Bukti yang masih dibutuhkan** — Di akun uji, bandingkan feed dan detail postingan yang sama. Catat label menu sebelum dan sesudah Save, apakah status baru muncul atau teks lama berubah, serta cara mengenali kartu utama di antara balasan. Ulangi untuk Unsave dan tutup menu tanpa menyimpan. Gunakan ID pengganti yang konsisten. Jangan menyertakan cookie atau isi akun. Prototipe saat ini mengandalkan pemanggil untuk memilih menu dan membatalkan aksi. Satu toast global dari aksi lain masih dapat meniru sukses.

**Keputusan setelah pengujian** — Lanjut TH-02 jika sukses dapat dibedakan dari gagal dan targetnya unik. Jika belum, pertahankan Simpan ke Loot, catat contoh yang gagal, dan lanjutkan DATA-01.

## Rilis lokal di Windows

1. Untuk perubahan produk, perbarui versi ekstensi di `manifest.json`, judul README, posisi di roadmap, dan [changelog](../CHANGELOG.md). Versi npm di `package.json` terpisah dari versi ekstensi.
2. Jalankan `npm run package` dari PowerShell. Perintah menjalankan pemeriksaan dan tes, lalu memakai `tar.exe` bawaan Windows dengan dukungan ZIP. Hasilnya `dist/Loot-<versi>.zip`. Menjalankan ulang mengganti paket versi yang sama di dist.
3. Ekstrak ke folder uji dan muat folder yang langsung berisi manifest. Pastikan popup terbuka dan uji skenario yang terdampak. Paket tidak memuat dependensi pengembangan, tes, atau koleksi pengguna.
4. Catat bukti yang sudah diperoleh dan batas pengujian. Distribusi ke luar perangkat merupakan langkah terpisah.
