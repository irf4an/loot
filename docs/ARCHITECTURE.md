# Arsitektur Loot

Kartu Threads menyimpan `author` dari permalink dan `tags` dari topik serta tagar yang terbaca. Penyimpanan ulang untuk ID yang sama mempertahankan waktu awal dan menggabungkan tag. Popup membaca nama akun dari permalink kartu lama.

[Roadmap](../ROADMAP.md) · [Pengujian](TESTING.md) · [Panduan agen](../AGENTS.md)

Versi publik dapat dipasang dari folder sumber atau ZIP publik tanpa konfigurasi akun. Chrome dan Edge memuat skrip sesuai [manifest](../manifest.json). Node dan jsdom hanya dipakai untuk pengembangan.

## Loot Self-hosted

Penyimpanan terpisah mengikuti ID ekstensi. Paket bawaan hanya menyimpan koleksi lokal. Integrasi server hanya masuk [versi mandiri](SELF-HOSTING.md) melalui cloud/build.cjs. [Daftar sumber](../src/core/site-scripts.js) dipakai oleh paket dan [pengaturan izin](../src/ui/shared/source-settings.js). Skrip situs didaftarkan saat fitur diaktifkan.

## P8 · Intelligence

[src/ui/library/library-explore.js](../src/ui/library/library-explore.js) menjalankan [explore-worker.js](../explore-worker.js) saat pengguna meminta hasil. Analisis teks mengirim bidang teks terbatas dan memakai bobot TF-IDF serta kemiripan kosinus. Pengelompokan satu lintasan memakai indeks kandidat terbatas per kata. Setiap kelompok memiliki minimal dua anggota. Hasil membatasi tampilan berdasarkan kunci kartu dan mengikuti filter lanjutan. Urutan kemiripan berlaku hingga pengguna memilih pengurutan lain atau menambahkan kueri teks.

Pencarian visual mengambil fitur keluaran global pooling MobileNet dari [src/intelligence/vision.js](../src/intelligence/vision.js) dengan input 224 × 224 yang sama dengan pengenalan objek. Hanya satu pratinjau dikirim tiap giliran. Skor tertinggi per kartu menentukan foto album yang muncul. Gambar acuan dan vektor tidak ditulis ke penyimpanan. Sesi berakhir saat pengguna menutup dialog, mengambil hasil sementara atau proses selesai.

[src/intelligence/discovery.js](../src/intelligence/discovery.js) mengubah pola bahasa Indonesia menjadi operator sebelum pemrosesan teks, semantik dan transkrip. [src/ui/library/library-language.js](../src/ui/library/library-language.js) memakai [LanguageDetector](https://developer.chrome.com/docs/ai/language-detection) dan [Translator](https://developer.chrome.com/docs/ai/translator-api) untuk teks sumber serta OCR. Terjemahan bersifat sementara.

[src/ui/library/library-asr.js](../src/ui/library/library-asr.js) hanya memulai pengenalan dengan jalur audio file lokal dan mode lokal eksplisit. Worker hanya menerima `saveLocalTranscript` dari Koleksi. [src/core/transcripts.js](../src/core/transcripts.js) memeriksa kunci, tanggal, transkrip sebelumnya dan batas segmen sebelum penulisan ke penyimpanan media. Lihat [batas ASR](local-transcription.md).

## P7 · Pengelolaan koleksi

[src/ui/library/library-collections.js](../src/ui/library/library-collections.js) mengelola panel, dialog, pemindahan kartu, pengurutan dan pemeriksaan tautan di halaman Koleksi. [src/intelligence/discovery.js](../src/intelligence/discovery.js) memisahkan operator dari kueri bebas sebelum pencarian semantik dan transkrip. Operator memfilter setiap sumber sebelum pengelompokan duplikat di popup dan Koleksi.

- Worker membatasi `editLibrary` ke halaman Koleksi. [src/core/collection-edits.js](../src/core/collection-edits.js) menulis dalam antrean yang sama dengan simpan, pemulihan dan Sampah. `loot:manualCollections` menyimpan daftar nama termasuk yang kosong. `collections` di kartu menyimpan keanggotaan. Mengubah atau menghapus nama memperbarui kartu aktif dan isi Sampah yang masih bisa dipulihkan dalam satu penulisan.
- `customTitle` terpisah dari judul asli dan diterapkan saat merender. Cadangan versi 1 menerima ketiga bidang opsional ini. Tidak diperlukan migrasi untuk cadangan lama.
- `markOpened` memperbarui `lastOpenedAt` dan `openCount` lokal. Kartu lama dengan waktu buka tanpa penghitung diasumsikan pernah dibuka satu kali. Riwayat hanya menyimpan agregat per kartu. Menghapus riwayat juga mereset acuan buka untuk Forgotten Gems.
- Pemeriksaan HEAD hanya dijalankan setelah konfirmasi di Koleksi, maksimal tiga alamat bersamaan dengan batas delapan detik per permintaan. Tidak mengikuti redirect atau memakai kredensial. URL dikirim langsung ke tujuan. Respons 404 dan 410 diberi status `dead`, 2xx `ok`, sisanya `unknown`. Worker menyimpan `linkCheck` berisi status dan waktu jika kunci, tanggal simpan dan URL masih cocok. Pemeriksaan jaringan berjalan di luar antrean penulisan. Menutup halaman menghentikan pekerjaan. Hasil cek dan riwayat tidak diekspor.

## Sync HP dari tab terbuka

Saat sync, Loot memisahkan kredit media Instagram dari caption. Nama tampilan dari kredit hanya dipakai jika nama akun belum tersedia. Kartu lama mendapat perlakuan yang sama saat dibaca tanpa migrasi penyimpanan. Fungsi `cardHeading` menyajikan judul YouTube di Koleksi dan popup sambil mempertahankan nama channel untuk indeks pencarian.

[src/background/phone-sync.js](../src/background/phone-sync.js) menangani jadwal Instagram, TikTok, YouTube dan X. Setiap sumber punya kunci `loot:phone:<sumber>` di penyimpanan lokal untuk jadwal, alamat daftar, ID terakhir dan status. Kunci yang sama di penyimpanan sesi melacak satu pemeriksaan beserta tabnya. Tidak ada izin baru. Jalur impor file, API opsional dan simpan langsung tetap mandiri.

Setiap jadwal awalnya mati. Mengaktifkannya memicu pembacaan pertama. Startup dan alarm 15, 30 atau 60 menit hanya membaca tab biasa yang sudah membuka daftar. Jika Chrome masih memulihkan tab, Loot dapat mencoba lagi ketika halaman selesai dimuat. Jadwal tidak mengubah halaman. Daftar yang tidak diperbarui oleh situs dapat tetap menampilkan hasil lama.

Panel **Sync** menampilkan enam tombol **Cek**, hasil singkat dan tindakan pemulihan jika diperlukan. **Jadwal otomatis** membuka tampilan kedua dengan preferensi yang sama. Escape kembali ke daftar sebelum menutup panel. Ikon platform mengikuti Koleksi.

Hanya pesan **Cek** dari popup yang bisa membuat tab sementara. Instagram, YouTube dan X tetap di latar. YouTube dan X punya tujuan tetap. Instagram bisa membuka beranda untuk mencari tautan profil sebelum mengarahkan tab yang sama ke daftar. Aktivasi oleh pengguna, perpindahan jendela, sematan atau perubahan tujuan melindungi tab dari penutupan. Batas pemeriksaan 45 detik.

Untuk TikTok, **Cek** mengutamakan profil yang dikenali dari navigasi akun atau tombol Edit profil di tab terbuka. Jika popup dipanggil dari profil sendiri, pembaca boleh memilih Favorit di tab aktif itu. Tab tersebut tetap terbuka. Loot membaca Favorit baru yang sudah terlihat di profil aktif. Dari halaman lain atau jika video teratas masih sama dengan penanda, worker memakai satu tab sementara untuk memuat daftar terbaru. Jika perlu, Loot mencari Profil melalui navigasi Jelajahi dan mengikuti perpindahan halaman di tab yang sama. Alamat profil yang pernah berhasil dibaca dapat digunakan kembali setelah kepemilikan akun diperiksa.

Khusus cek manual TikTok, worker memverifikasi tab asal yang aktif dan menyimpan ID tab asal serta jendela di sesi. Worker membuat tab sementara dengan `active: true` sejak awal karena TikTok dapat menunda navigasi dan pemuatan Favorit selama halaman tersembunyi. Aktivasi awal ini memang diminta Loot. Perpindahan ke tab lain dalam jendela yang sama membatalkan pengembalian fokus, meski pengguna kembali. Setelah pembacaan berhasil, worker memeriksa kembali kepemilikan tab, URL profil dan keberadaan tab asal di jendela yang sama sebelum mengembalikan fokus dan menutup tab sementara. Jika gagal, tab aktif dibiarkan terbuka.

Pembaca mencoba memilih Favorit hingga tiga kali selama halaman sedang dimuat. Pembaca memeriksa panel Favorit, status tab dan pergantian daftar agar unggahan lama tidak ikut terbaca. Pembaca menunggu tautan profil hingga 9 detik dan Favorit hingga 20 detik. Klik, pengetikan atau guliran manual menghentikan percobaan klik berikutnya dan melindungi tab dari penutupan. Jadwal hanya membaca daftar yang sudah terbuka. Loot menyimpan alamat dan penanda setelah pembacaan berhasil.

Pembaca mengikuti urutan kartu di bawah tab profil dan mengecualikan rekomendasi. Jika Favorit menampilkan pilihan Video dan Koleksi, cek manual dapat memilih Video di dalam Favorit. Untuk kartu tanpa tautan, pembaca memakai ID video pada kartu. Cek manual juga bisa memakai pembaca komponen TikTok yang sudah digunakan tombol Favorit. Jika ID kartu baru belum bisa dipastikan, pemeriksaan mempertahankan penanda lama agar kartu tidak terlewat.

[src/background/phone-reader.js](../src/background/phone-reader.js) berjalan di bingkai utama dan menunggu dua pembacaan stabil. Worker memeriksa ulang URL tab, sumber dan permalink. Untuk Instagram, TikTok dan X, ambil paling banyak 50 entri dan ingat 10 ID teratas. Cek awal dapat memakai kartu desktop 24 jam terakhir sebagai batas. Tanpa batas yang cocok, jadikan daftar pertama sebagai penanda. Daftar kosong yang terkonfirmasi memungkinkan simpanan berikutnya langsung masuk. Untuk Tonton Nanti, bandingkan hingga 500 ID dan periksa kedua ujung hanya jika kedua daftar lengkap. Jika daftar terpotong, hanya entri baru di awal yang aman diambil.

Kartu baru dan penanda ditulis bersama di antrean yang sama dengan simpanan desktop. Kartu yang sudah ada, termasuk yang dihapus, dilewati. Kegagalan baca mempertahankan penanda sebelumnya. Thumbnail menyusul dari CDN platform yang divalidasi tanpa cookie atau referrer. Pembacaan daftar tidak membutuhkan token API.

## Impor dari media sosial

Di `#settingsDialog`, tombol `#socialImport` mengganti isi Pengaturan dengan `#platformSources`. Setiap tab berisi panduan statis di `library.html` dan kontrol dari modul `*-sync-ui.js` miliknya. Saat tab dipilih, `src/ui/library/library.js` mengirim `showimport` ke panel terkait untuk memuat status lokal. Membuka Pengaturan atau memilih tab tidak memulai impor, membuka situs, maupun meminta izin API. Tombol kembali dan Esc mengembalikan fokus serta posisi gulir Pengaturan.

Tautan X yang ditempel menggunakan `xSyncImportFile` dengan daftar URL dalam memori. Jalur ini memakai validasi dan deduplikasi yang sama dengan file TXT. Impor bookmark browser, pemulihan cadangan Loot dan penyimpanan otomatis di situs tetap terpisah.

## Simpan langsung dari browser

[Skrip penangkap](../src/content/native-capture.js) dimuat di bingkai utama HTTPS bersama satu pembaca tautan sesuai situs. Instagram memakai Simpan, X memakai Markah, YouTube memakai Tonton nanti dan TikTok memakai Favorit. Izin situs tetap sama. Alur Facebook dan Threads tetap memakai skrip sendiri.

- Saat instalasi atau pembaruan, worker memeriksa skrip di bingkai utama tab YouTube, TikTok dan X yang sudah dimuat. Jika tidak ada respons, worker mencoba memasang skrip sesuai urutan manifest. Tab privat, tab yang dibuang browser, dan tab yang masih memuat halaman dilewati. Pemeriksaan tidak membuka tab atau membaca daftar simpanan.
- YouTube, TikTok dan X mengingat arah tombol sejak ditekan selama maksimal 1,5 detik. Hanya klik tepercaya pada tombol yang sama yang dapat memakai informasi tersebut. Menekan tombol saja tidak membuat kartu. Pada halaman detail X, tautan statistik milik postingan bisa membantu mengenali ID jika cocok dengan URL aktif.
- Panel Sync meminta tahap terakhir lewat pesan 'nativeCaptureStatus' ke bingkai utama tab aktif. Jawaban hanya berisi platform, waktu dan tahap, tanpa ID atau isi postingan. Status disimpan sementara di memori tab. Hasil berhasil memerlukan balasan worker dengan kunci kartu yang sama.
- Klik tepercaya memulai pemeriksaan terbatas pada tindakan terkait. Loot mencari ID atau permalink pada kartu asal dan melewati identitas yang bertentangan. Menu YouTube dapat memakai konteks kartu pembukanya selama maksimal 20 detik pada URL yang sama. Jika X mengganti elemen kartu saat tombol Markah ditekan, Loot hanya membaca status pengganti di sel yang sama setelah mencocokkan ID postingan.
- Untuk YouTube, TikTok dan X, Loot menyimpan tautan dan teks sebelum menulis gambar. Bingkai video dan foto dari halaman ikut melalui antrean thumbnail dengan validasi ulang kartu. Kegagalan gambar atau IndexedDB tidak membatalkan simpanan awal.
- Selama maksimal 4,5 detik Loot memeriksa perubahan tombol atau notifikasi sukses baru. Ada jeda singkat untuk mendeteksi pembatalan. Dua aksi yang tumpang tindih perlu konfirmasi masing-masing dari tombol. Navigasi, pembatalan dan hasil yang meragukan dapat menghentikan penyimpanan. Konfirmasi antarmuka bersifat eksperimental dan tidak memeriksa status server.
- Pesan `nativePlatformSave` masuk antrean [worker](../worker.js). [Penulis kartu](../src/background/capture.js) memeriksa bingkai, tab, asal, kunci dan URL kanonis. Hanya cuplikan teks, penulis, posisi YouTube serta pratinjau lokal yang valid dapat melengkapi kartu. Kegagalan pratinjau tetap menghasilkan kartu tautan.
- Bila gambar halaman tidak bisa disalin, [pemuat thumbnail](../src/background/native-previews.js) mengambil sampul YouTube dengan ID video yang sama atau gambar X atau TikTok yang teramati di postingan itu. Permintaan HTTPS ke i.ytimg.com, img.youtube.com, pbs.twimg.com dan host gambar TikTok yang diverifikasi oleh `tikTokCover` tidak membawa cookie atau referrer dan tidak mengikuti pengalihan. Server gambar menerima ID video atau gambar. URL gambar tidak disimpan.
- Maksimal dua unduhan gambar berjalan sekaligus di luar antrean tulis. Batas per permintaan 3 MiB dan 4,5 detik. Sebelum menyimpan WebP di IndexedDB, worker membaca ulang kartu dan memeriksa ID, waktu simpan, status Sampah serta pratinjau yang sudah ada. Kartu YouTube lama diperiksa saat terlihat di popup atau Koleksi. Pemulihan X memakai tab yang dibuka pengguna dari kartu karena ID status tidak menunjukkan ID media.
- Simpan baru memakai identitas yang sama dengan impor dan bookmark. Catatan, favorit dan waktu lama dipertahankan. Aksi simpan eksplisit dapat memulihkan kartu di Sampah. Unsave pada situs tidak menghapus kartu. Jalur ini tidak memindai daftar simpanan, membuka tab atau menambahkan alarm.
- Pembaca Instagram mengutamakan caption dan memisahkan tautan akun dari baris kolaborasi. Pembaca X memeriksa teks utama, teks bertanda bahasa, lalu deskripsi gambar yang tersedia. Keduanya membaca ulang kartu saat konfirmasi untuk menangani konten yang baru muncul.
- Klik biasa pada kartu Instagram atau X yang belum lengkap di popup atau Koleksi membuka sumber aslinya. Worker meminta metadata dari bingkai utama tab tersebut setelah halaman dimuat. Pembaca menunggu paling lama empat detik untuk teks dan penulis. Antrean penyimpanan memeriksa kembali kunci, URL, waktu simpan dan status kartu sebelum melengkapi bidang kosong. Pemulihan ini tidak membuat kartu atau mengembalikan isi Sampah.
- YouTube dapat mengonfirmasi lewat notifikasi yang baru muncul setelah menu tertutup. TikTok juga menerima perubahan warna ikon Favorit ke kuning yang bertahan selama jeda konfirmasi. Status kuning yang sudah ada sebelum klik tidak memicu simpan.
- Di halaman detail video TikTok, Loot membandingkan permalink saat klik dan konfirmasi. Parameter pelacak, perubahan URL media dan pemuatan ulang pemutar tidak membatalkan simpan. Tombol utama bisa memakai alamat halaman meski panel komentar dan feed masih terbuka. Tombol yang berada di kartu rekomendasi tanpa permalink sendiri memerlukan ID aksi Favorit yang cocok. Jika belum ada bingkai atau poster saat simpan, worker meminta `readNativeDetails` sesudah menyimpan kartu. Pemeriksaan memakai tab asal dan berhenti jika identitas video berubah.
- Di Saran dan halaman video TikTok, ikon tanpa label yang dikenali memerlukan konfirmasi Favorit baru. Selama interaksi, `MutationObserver` memeriksa pesan pendek yang muncul atau berubah, termasuk notifikasi tanpa peran aksesibilitas yang menyatukan “Ditambahkan ke Favorit” dengan “Kelola”. Di Saran, Loot juga bisa menerima ID aksi saat tombol masih ditekan. Hanya klik tepercaya pada kontrol dan halaman yang sama yang boleh memakai sinyal awal tersebut. Pesan pembatalan saat menunggu ID membatalkan simpan. Pengamatan berhenti saat konfirmasi selesai, aksi dibatalkan, batas waktu tercapai atau tab meninggalkan halaman.
- Di Saran, Loot mencocokkan Favorit dengan permalink atau ID pemutar di postingan yang sama. Jika ID hilang, setelah konfirmasi Loot menandai sementara tombol dan bila perlu pemutar milik kartu itu. Worker menjalankan `renderedTikTokVideo` di konteks halaman utama dokumen asal. Fungsi ini menelusuri induk komponen yang ditandai untuk membaca ID teks, kreator, caption dan sampul. Nomor urut feed dan ID berformat angka JavaScript yang dapat kehilangan presisi diabaikan. Penanda dilepas setelah pembacaan.
- Jika ID belum ada saat klik Favorit, [PerformanceObserver](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/initiatorType) mengamati entri baru di tab asal selama maksimal 4,5 detik. Loot hanya mencocokkan ID teks `itemId` dari aksi tambah `action=1` pada jalur TikTok `/api/item/collect/`. Ini petunjuk eksperimental yang bergantung pada format aksi situs. Loot tidak mengirim ulang permintaan, membaca isi permintaan atau respons, maupun menyimpan URL aksi. Ikon atau notifikasi tetap harus mengonfirmasi simpan. Klik yang bertumpuk tidak memakai ID dari pengamatan ini. Pergantian video, pembatalan dan ID yang bertentangan menghentikan penyimpanan.
- Untuk video TikTok, Loot menyimpan tautan terlebih dahulu. Jika gambar atau caption belum lengkap, `readNativeDetails` memeriksa tab yang sama selama sekitar empat detik. Pembaca membedakan pemutar utama dari video yang dimuat lebih awal dan mengabaikan metadata halaman yang mengarah ke postingan lain. Referensi lemah ke tombol Favorit memungkinkan pembaca memeriksa komponen tombol serta pemutar. Hanya data komponen dengan ID teks yang cocok dapat melengkapi kartu.
- Bingkai lokal diutamakan. Jika perlu, satu pekerjaan unduh per kartu mencoba hingga tiga URL sampul berbeda yang lolos `tikTokCover`, termasuk poster, metadata halaman, `cover` dan `originCover`. Kandidat yang baru datang bisa bergabung dengan unduhan yang masih berjalan. URL ini hanya ada di memori selama pemrosesan.
- Membuka kartu lama atau membuka popup di tab video TikTok yang sudah tersimpan dapat melengkapi gambar dan caption. Pesan `refreshTikTokPreview` dari popup hanya berlaku pada tab aktif nonprivat dengan ID video yang sesuai. Worker memeriksa kembali ID, waktu simpan dan status Sampah sebelum menulis. Pemeriksaan dari popup tidak membuka tab atau mengubah waktu terakhir kartu dibuka.
- Popup dan Koleksi menampilkan filter dari registri sumber meski belum ada kartu. Jika sumber itu dipilih sebelum simpanan pertama, Loot menjelaskan tombol yang dapat dipakai. Filter Sampah tetap mengikuti isinya.

## Popup

[index.html](../index.html) memuat [src/ui/popup/popup.css](../src/ui/popup/popup.css) dan [src/ui/popup/popup.js](../src/ui/popup/popup.js). Daftar menampilkan sepuluh simpanan terbaru. Pencarian dan Random Loot memakai seluruh koleksi aktif. Hanya daftar yang bergulir di tampilan utama. Panel Sync tertutup saat popup dibuka. Membuka panel hanya memperlihatkan kontrol, tanpa memicu pengecekan. Tombol Sync menandai proses yang berjalan dan tindakan yang tersedia saat ada kendala.

## Ringkasan kartu lokal 0.31.0

Sejak UX-04, `collectSummaryInput` tidak menerima catatan pribadi sebagai sumber kecuali pengguna mengaktifkannya di dialog kartu. Pilihan mencakup catatan kedua sumber jika kartu berpasangan dan kembali nonaktif saat dialog ditutup. Kelayakan menu tetap memperhitungkan panjang catatan. Pemisahan kalimat dan penyaringan fragmen huruf, campuran digit dan karakter acak dilakukan pada salinan teks gambar. Label bawaan tangkapan layar tidak menjadi sumber isi. OCR asli serta indeks pencarian tetap utuh.

UX-07 menampilkan aksi ringkas untuk kartu dengan artikel atau transkrip meskipun caption pendek. [src/intelligence/summary.js](../src/intelligence/summary.js) baru memanggil `readArticle` dan `readTranscript` saat aksi dijalankan. Pembaca memakai validasi yang sama untuk salinan lokal maupun hasil pemulihan. Teks subtitle berdekatan digabung hingga jeda dua detik, akhir kalimat atau sekitar 200 karakter. Untuk lampiran di atas 10.000 karakter atau 50 baris, hingga 48 potongan dipilih merata dari awal hingga akhir dan dialog menjelaskan pembatasan tersebut. Saat pembacaan gagal, teks lain tetap dapat diproses. Tidak ada pengunduhan atau transkripsi audio.

[src/intelligence/summary.js](../src/intelligence/summary.js) menyediakan ringkasan per kartu di halaman Koleksi tanpa izin baru, penyimpanan tambahan, atau pengiriman data ke luar perangkat. `canSummarize` mengaktifkan menu **Ringkas kartu** saat panjang teks mencapai 140 karakter (atau 100 karakter dari dua blok sumber seperti teks postingan, kutipan, catatan, OCR multi-foto, dan pasangan lintas platform). Bila `Summarizer.availability()` di browser bernilai `'available'`, Loot memakai API `Summarizer` bawaan perangkat; status `'downloadable'`/`'downloading'` tidak memicu unduhan model. Jika belum tersedia atau gagal, [semantic-worker.js](../semantic-worker.js) menjalankan cabang `action: 'summarize'` (`summarizeSentences` dengan centroid + Maximal Marginal Relevance memakai `assets/potion.bin`) tanpa mengubah `store` pencarian, lalu mundur ke `lexicalSummarize` bila worker tidak tersedia. Dialog ringkasan di [src/ui/library/library.js](../src/ui/library/library.js) merender seluruh teks via `textContent`, melepas worker segera setelah dialog ditutup atau tab tersembunyi, dan mengarahkan **Simpan ke catatan** ke draf `#noteDialog` tanpa menimpa catatan lama.

## Optimasi buka Koleksi dan memori AI 0.30.0

- **Pembukaan Koleksi (PERF-17):** [src/core/scan.js](../src/core/scan.js) memakai jalur cepat regex untuk permalink kanonik Threads dan Facebook (menolak segmen titik `/./` dan `/../` serta tetap memakai `new URL` untuk variasi lain), mengekstrak `threadsAuthor` tanpa `URL` tambahan, menghoist regex pembersihan Facebook, dan menghindari alokasi array pada `imageText`/`imageLabels` tanpa `extraPhotos`. [src/intelligence/discovery.js](../src/intelligence/discovery.js) memakai jalur cepat ASCII di `normalizeText`, peta bitmask `wordTopicMask` 12-bit untuk `automaticTopics`, jalur cepat `duplicateSignature`, dan objek kartu malas melalui `prepareCard` sehingga `text` serta `terms` baru dibangun saat pencarian non-kosong berjalan (dengan pra-filter substring ASCII sebelum membangun `terms`). `createCollectionStore` memakai ulang hasil `parsePost` di antara normalisasi, indeks, dan deteksi duplikat serta meneruskan `smartHints` sementara hanya saat muat awal Koleksi agar [src/intelligence/smart.js](../src/intelligence/smart.js) tidak menormalisasi ulang teks kartu.
- **Memori AI lokal (PERF-18):** [semantic-worker.js](../semantic-worker.js) menyimpan kosakata `assets/potion.bin` dalam tabel hash open-addressing berbasis slice byte ASCII (tanpa mendekode 177.280 string JavaScript), memakai ulang buffer kerja berukuran tetap selama tokenisasi Unigram, dan mengemas vektor dokumen ke dalam array datar terkuantisasi `Int8Array` dengan skala per vektor (`packDocuments`/`scorePacked`). Antarmuka `createEncoder` dan `scoreDocuments` tetap tersedia untuk pengujian langsung. [src/intelligence/semantic.js](../src/intelligence/semantic.js) hanya menyimpan skor `>= 0,38` pada `scores` dan melepaskan worker (sambil mempertahankan hasil aktif di layar) saat tab tersembunyi (`visibilitychange`) atau setelah menganggur 90 detik; pekerjaan yang sedang berjalan ditunggu selesai terlebih dahulu sebelum worker dilepas.

## Pembaruan inkremental 0.29.0

[src/intelligence/discovery.js](../src/intelligence/discovery.js) menyediakan `createCollectionStore()` dan `createDuplicateIndex()` agar perubahan `chrome.storage.onChanged` serta `refresh(keys)` hanya menormalisasi, mengindeks ulang, dan memperbarui urutan untuk kartu yang benar-benar berubah (termasuk propagasi nama grup Facebook dan efek perubahan pasangan duplikat). `createSmartIndex()` di [src/intelligence/smart.js](../src/intelligence/smart.js) memperbarui keanggotaan dan prioritas label Koleksi pintar per kartu dan menggunakan perbandingan himpunan berbasis ukuran tanpa serialisasi JSON. [src/ui/library/library.js](../src/ui/library/library.js) memakai `keySeq` untuk mencegah respons `get(keys)` yang terlambat menimpa `onChanged` terbaru, menghitung jumlah topik dari himpunan keanggotaan per topik, dan memakai `hasLink`/`kind` hasil indeks pada filter serta Forgotten Gems. [src/ui/popup/popup.js](../src/ui/popup/popup.js) memperbarui panel Sync dari perubahan sesi dan memperbarui satu kartu tanpa membaca ulang seluruh `chrome.storage.local`. [src/intelligence/semantic.js](../src/intelligence/semantic.js) mengirim nomor slot vektor untuk kartu yang referensi objeknya tidak berubah agar [semantic-worker.js](../semantic-worker.js) mempertahankan vektor lama dan hanya menyusun ulang embedding untuk kartu baru atau yang berubah.

## Penjadwalan pencarian 0.28.0

[src/intelligence/semantic.js](../src/intelligence/semantic.js) mengikat input Koleksi dan popup. Input baru membatalkan timer dan menandai respons AI lama sebagai kedaluwarsa. Komposisi IME ditunggu hingga selesai. Di atas 80 kartu, ketikan dijeda 90 ms dan waktu tunggu itu diperhitungkan dalam jeda semantik 200 ms. Penghapusan seluruh kueri, tempel teks, Enter, Tab dan kehilangan fokus memproses kueri segera. [src/ui/popup/popup.js](../src/ui/popup/popup.js) menghitung semua hasil lalu menambah kelompok 30 saat mendekati akhir daftar atau fokus mencapai kartu terakhir.

## Pembaruan kartu 0.27.0

Saat daftar diperbarui, [src/ui/library/card-window.js](../src/ui/library/card-window.js) mencocokkan kartu yang terpasang dengan hasil baru berdasarkan kunci simpanan. [src/ui/library/library.js](../src/ui/library/library.js) membandingkan data kartu, topik, pasangan sumber dan hasil semantik. Waktu terakhir dibuka dan waktu pengurutan tidak mengubah isi kartu. Perubahan kueri, mode pilih atau Sampah membangun ulang kartu untuk memperbarui sorotan dan tindakan. Kartu yang keluar dari jangkauan tetap dilepas tanpa cache tambahan. Penghitungan hasil dan indeks pencarian masih berjalan seperti sebelumnya.

## Virtual scrolling 0.26.0

[src/ui/library/card-window.js](../src/ui/library/card-window.js) menerima semua hasil dari Koleksi. Untuk lebih dari 80 hasil, modul memasang baris utuh di sekitar layar dan mempertahankan kartu yang masih berada di jangkauan. Padding atas dan bawah mewakili baris di luar jangkauan. Tinggi awal diperkirakan lalu dikoreksi dari pengukuran DOM. ResizeObserver memicu pengukuran ulang. Kartu yang keluar dilepas dari pengamat gambar. Posisi menu dan pilihan mengacu pada indeks hasil atau kunci kartu. Pencarian bawaan browser hanya menjangkau teks yang ada di DOM.

## Mode hemat baterai 0.25.0

Hanya nilai boolean `loot:batterySaver` yang menjadi preferensi lokal. Antrean manual memeriksa izin idle terlebih dahulu, lalu status pengisian dari `navigator.getBattery()` di dokumen offscreen sebelum tiap gambar jika opsi aktif. Saat memakai baterai, dokumen melepas worker OCR dan menunggu `chargingchange` tanpa polling. Saat daya tersambung, antrean memeriksa kedua syarat lagi. Status daya tidak tersedia menjeda antrean sampai opsi dimatikan atau pemeriksaan ulang berhasil. Status jeda disimpan sementara di sesi untuk pemulihan worker. Tidak ada pencatatan persentase baterai.

## Penjadwalan pemindaian 0.23.0

Izin opsional `idle` sekaligus menjadi preferensi jeda otomatis. Worker memeriksa status perangkat sebelum setiap gambar prioritas manual. Perubahan status dari Chrome membangunkan antrean tanpa polling. Saat tertunda, pembaca offscreen ditutup jika tidak dipakai sync. Save dan sync tetap dapat membukanya. Loot tidak menyimpan riwayat aktivitas.

Progres tertunda tersimpan di `chrome.storage.session`. Jika worker dimulai lagi dalam sesi yang sama, antrean dibangun ulang dari gambar yang masih membutuhkan analisis. Gambar gagal bisa dicoba ulang. Hentikan membatalkan kelanjutan otomatis. Setelah browser ditutup, mulai pemindaian lagi secara manual.

## Penyimpanan gambar 0.22.0

[src/core/media.js](../src/core/media.js) membuka IndexedDB `loot-media` versi 1 di origin ekstensi. Store `images` berisi byte gambar dan header data URL. Referensi `loot-img:<panjang URL>:<jumlah byte>:<SHA-256>` menempati field `image`, `extraPhotos[].image`, `video.thumbnail` dan `snapshot` di `chrome.storage.local`. Hash dihitung dari data URL lengkap agar dua gambar identik dapat memakai satu entri. Pengenal, penanda sync, catatan, OCR dan label tetap di kartu. Pengaturan menjumlahkan ukuran payload unik dari kunci database, tanpa overhead indeks atau estimasi kuota disk.

[src/core/media-store.js](../src/core/media-store.js) menjalankan migrasi ketika worker mulai, melalui antrean tulis yang juga melayani Save, sync, Sampah dan pemulihan. Data lama diproses per 12 kartu, termasuk Sampah. Transaksi gambar harus selesai sebelum referensi ditulis. Kegagalan metadata mempertahankan kartu lama. Worker mengecek semua referensi aktif dan Sampah sebelum menghapus gambar yang terganti atau kedaluwarsa. Pembersihan saat worker berikutnya berjalan menangani sisa transaksi yang terputus. Pembaca mendukung data URL lama selama transisi.

[src/ui/shared/images.js](../src/ui/shared/images.js) mengamati pratinjau hingga 320 piksel dari layar. Klik screenshot membaca salinan besar. Worker OCR membaca gambar yang sedang diproses dan memeriksa kecocokan referensi sebelum memperbarui kartu. Pesan masuk dan file cadangan tetap harus membawa piksel valid, bukan kunci internal.

Ekspor JSON versi 1 mengembalikan data URL di halaman Koleksi. Berkas impor di atas 16 MiB dititipkan sementara di IndexedDB agar pesan ke worker tetap kecil. Worker membaca dan memvalidasi isi sebelum menyimpan. Halaman menghapus file sementara setelah operasi selesai. Jika halaman terputus, migrasi membersihkan titipan berumur lebih dari satu jam. Impor dibatasi 128 MiB dan memerlukan ruang disk serta RAM yang cukup.

## Analisis gambar lokal 0.21.0

Pengaturan teks dan objek terpisah. Hanya model yang diperlukan yang dimuat di worker. Jika pengguna mematikan salah satu fitur saat model tersebut sedang berjalan, hasil terlambat diabaikan dan antrean diperiksa kembali. Menyalakan fitur tidak otomatis memindai riwayat. Hasil sebelumnya tetap dapat dicari.

Jeda 750 ms antargambar tidak memblokir penulisan simpanan. Setelah jeda, worker mendahulukan Save langsung dan impor lokal, kemudian gambar hasil sync, lalu pemindaian koleksi lama. Setiap tingkat mengikuti urutan masuk. Simpanan baru menunggu gambar yang sedang diproses selesai.

OCR menargetkan sisi panjang 768–1.280 piksel dengan pembesaran maksimum 2× dan anggaran sekitar 1,2 megapiksel. Worker mengirim data abu-abu PGM langsung ke Tesseract. Baris dengan lebih dari 60% piksel berintensitas di bawah 120 dibalik sebelum penyesuaian kontras. Ini hanya memengaruhi input OCR. Gambar koleksi dan input MobileNet tetap berwarna.

1. [src/content/video.js](../src/content/video.js) menelusuri lampiran milik kartu yang disimpan. Gambar utama ada di `image`, hingga empat foto lain di `extraPhotos`. Setiap pratinjau WebP atau JPEG dibatasi 24.000 karakter data URL. Salinan lebih tajam `ocrInput` maksimal 320.000 karakter hanya ada di memori kecuali pengguna mengaktifkan arsip foto OFF-03. Saat sinkronisasi parsial mengirim lebih sedikit foto dengan sampul sama, album lama dipertahankan.
2. [src/ui/library/image-import.js](../src/ui/library/image-import.js) menerima gambar dari clipboard atau file yang diseret ke Koleksi aktif. Impor dinonaktifkan saat membuka Sampah, mode Pilih atau dialog. PNG, JPEG, WebP dan AVIF dibatasi 12 MiB dan 40 megapiksel. Hasil kompresi WebP maksimal 1.600 piksel di sisi terpanjang disimpan sebagai `snapshot` hingga 320.000 karakter bersama pratinjau. Kunci memakai SHA-256 atas data URL salinan tersebut. Nama file dan lokasi asal tidak disimpan.
3. [src/intelligence/ocr.js](../src/intelligence/ocr.js) menyatukan pekerjaan berdasarkan pratinjau dan membaca satu gambar pada satu waktu. **Pindai sekarang** hanya memproses gambar lokal aktif yang belum memiliki hasil lengkap. Kartu di Sampah dan video dilewati. Pekerjaan manual bisa dihentikan tanpa membatalkan Save baru. Antrean ada di memori. Setelah browser ditutup, pengguna dapat menjalankan pemindaian kembali.
4. [src/intelligence/ocr-reader.js](../src/intelligence/ocr-reader.js) menjalankan satu [worker](../ocr-worker.js) di dokumen offscreen yang juga dipakai sinkronisasi. Setiap tahap mendapat waktu maksimal 20 detik. Jika keduanya aktif, worker mengirim label objek sebelum memulai OCR sehingga label tetap tersedia jika tahap teks kehabisan waktu. Tesseract LSTM memakai bahasa Indonesia dan Inggris. Keyakinan rata-rata di bawah 35 menghasilkan teks kosong. [src/intelligence/vision.js](../src/intelligence/vision.js) menjalankan MobileNet V1 0.75 pada CPU dengan potongan tengah 224 × 224. Kelas teratas dengan skor minimal 0,35 menghasilkan satu nama Inggris dan padanan Indonesia bila tersedia. Hasil ini hanya perkiraan objek utama. Foto dengan teks lama melewati Tesseract.
5. Worker memeriksa kunci, waktu, status dan pratinjau sebelum menulis `ocrText` hingga 4.000 karakter per foto dan `visualLabels` hingga tiga istilah. Teks kosong atau daftar kosong menandai hasil yang sudah diperiksa. Field opsional ini ikut dalam cadangan versi 1. Mematikan analisis menghentikan antrean dan menjaga hasil sebelumnya.
6. Pencarian kata kunci, topik otomatis dan Koleksi pintar memakai teks dan label semua foto. Topik manual diprioritaskan. Pencarian semantik memisahkan foto dan membagi teks menjadi potongan 180 karakter dengan jarak 140. Posisi cuplikan menentukan pratinjau yang ditampilkan. [src/ui/shared/images.js](../src/ui/shared/images.js) membuka album lewat tombol jumlah foto dan salinan lokal lewat kartu. Kartu sosial tetap membuka sumber.

Ekstensi memakai izin offscreen yang sudah ada dengan alasan `WORKERS`. Kebijakan halaman mengizinkan `wasm-unsafe-eval` untuk WebAssembly lokal. Paket tidak membutuhkan izin host tambahan. Periksa [lisensi model](../MODEL-LICENSE.md). Skrip `npm run ocr:assets` dan `npm run vision:assets` menyiapkan aset saat pengembangan. Verifikasi memeriksa berkas npm serta hash model. Seluruh inferensi berjalan dari paket lokal.

## Pencarian AI lokal 0.18.0

[src/intelligence/discovery.js](../src/intelligence/discovery.js) memisahkan periode kalender dan kata pengisi dari kueri. Pencocokan teks dan sinonim langsung berjalan di popup serta Koleksi. [src/intelligence/semantic.js](../src/intelligence/semantic.js) menjadwalkan pekerjaan setelah jeda ketik 200 ms jika masih ada minimal empat huruf Latin. Kueri melebihi 256 karakter, berisi angka, @, #, garis miring atau titik dua serta pencarian di Sampah melewati model. AI aktif secara bawaan. Pengaturan dan tombol AI lokal berbagi preferensi per profil melalui `chrome.storage.local`. Nilai `loot:semanticEnabled` hanya disimpan saat nonaktif. Saat dimatikan, timer dan worker dihentikan. Kegagalan model tidak mengubah pilihan pengguna.

[semantic-worker.js](../semantic-worker.js) memuat `assets/potion.bin` dari paket ekstensi. Model berasal dari [Potion Multilingual](https://huggingface.co/minishlab/potion-multilingual-128M) dengan [lisensi MIT](../MODEL-LICENSE.md). [Skrip konversi](../scripts/build-embeddings.py) memeriksa SHA-256 kedua berkas sumber sebelum memilih 177.280 token Latin dan mengompresi setiap vektor 256 dimensi menjadi bobot 4 bit dengan skala per baris. Untuk membuat ulang, unduh `model.safetensors` dan `tokenizer.json` dari revisi di skrip ke folder terpisah lalu jalankan `python scripts/build-embeddings.py <folder>` dengan Python 3.11+ dan NumPy. Berkas hasil sudah disertakan, sehingga langkah ini hanya untuk pengembang model.

Worker menjumlahkan vektor subkata dan menormalisasi panjangnya. Setiap kartu memiliki hingga tiga vektor dari teks utama, metadata grup dan tag, serta catatan pribadi. Sejak 0.19.0, setiap potongan teks OCR mendapat vektor tersendiri. Kemiripan kosinus tertinggi menentukan skor. Hasil tambahan memerlukan skor minimal 0,43 untuk satu kata atau 0,38 untuk beberapa kata. Angka ini merupakan ambang uji awal. Hasil kata kunci dan sinonim muncul lebih dahulu. Filter dan pengelompokan dipakai bersama oleh kedua jalur. Sorotan hanya diterapkan ke teks yang benar-benar cocok.

Vektor hanya berada dalam memori worker selama sesi pencarian. Setiap revisi kueri dan perubahan indeks membatalkan respons lama. Menonaktifkan AI, mengosongkan kueri atau berpindah ke Sampah menghentikan worker. Pencarian tidak memakai layanan luar, izin host tambahan, indeks persisten atau salinan vektor di cadangan JSON. Jika pemuatan model gagal, pencarian kata kunci tetap tersedia. Model memproses teks hasil OCR dan belum mengenali objek atau suara.

## Duplikat lintas platform P3

[src/intelligence/discovery.js](../src/intelligence/discovery.js) membuat indeks pasangan di memori dari simpanan Facebook dan Threads yang aktif dengan kunci dan tautan valid. Indeks dibuat ulang saat data berubah, sebelum filter diterapkan. Hanya kelompok berisi tepat satu simpanan dari setiap platform yang lolos. Web, cuplikan tanpa tautan, Sampah, dan kartu yang dipisahkan dikecualikan. Tidak ada pengunduhan atau perubahan penanda sync.

- Caption harus sejenis medianya, sama setelah normalisasi Unicode, spasi dan kapitalisasi, setidaknya 65 karakter dan delapan kata berbeda di luar URL. Kapitalisasi URL dipertahankan. Akhiran elipsis dan perbedaan durasi video yang diketahui lebih dari dua detik membatalkan kecocokan.
- Untuk teks yang hanya memuat satu URL, Loot mengabaikan parameter kampanye umum seperti utm_source dan fbclid. Path, ID artikel dan fragmen tetap dibedakan. Beranda polos dikecualikan.
- Foto dengan caption pendek atau kosong perlu pratinjau lokal identik sepanjang minimal 512 karakter dan teks yang sama. Poster video saja tidak cukup. Gambar yang dipotong atau dikompresi ulang bisa terlewat.

Setelah pencarian, filter dan pengurutan, pasangan yang keduanya lolos tampil sekali. Kartu mengikuti hasil pertama. Tautan tambahan membuka sumber kedua melalui jalur pencatatan yang sama. Aksi kartu hanya mengubah sumber utama. Mode Pilih dan Sampah selalu menampilkan catatan satu per satu. Pilihan **Pisahkan sumber** menyimpan `standalone: true` pada sumber utama melalui `updatePersonal`. **Kelompokkan otomatis** melepas pilihan itu. Sinkronisasi, pemulihan dan cadangan JSON mempertahankan pilihan ini.

Koleksi pintar menyimpan ID kelompok untuk hitungan serta kunci asal untuk penyaringan. Current Obsessions menghitung isi unik per periode. Forgotten Gems memakai waktu simpan atau buka terbaru di antara kedua sumber. Ekspor dan ukuran penyimpanan tetap mencakup dua catatan asli.

## Background Auto Sync 0.16.0

Bagian ini menjelaskan Facebook dan Threads. Untuk empat platform tambahan, lihat [Sync HP dari tab terbuka](#sync-hp-dari-tab-terbuka).

Setiap platform menyimpan `enabled` dan `intervalMinutes` di preferensi lokalnya. Jika belum ada interval, Loot memakai 15 menit. Nilai 30 dan 60 memperpanjang jadwal, 0 hanya menjalankan startup, dan `enabled: false` mematikan keduanya. Cek manual tetap bisa dipakai.

[src/background/startup.js](../src/background/startup.js) memeriksa alarm `lootPeriodicFacebook` dan `lootPeriodicThreads` saat worker dimuat, instalasi, startup dan perubahan preferensi. Alarm yang sesuai dipertahankan. Saat alarm berbunyi, worker mengecek ulang jadwal, menghindari proses ganda dan menunggu jendela biasa bila perlu. Respons kedaluwarsa ditolak berdasarkan ID permintaan.

Jika penanda terakhir ditemukan, pemeriksaan berkala hanya mengunduh pratinjau untuk baris di atasnya. Daftar lengkap tetap dikirim ke worker. Penanda sync terakhir diprioritaskan agar kartu dari browser yang lebih baru tidak menutupi simpanan HP.

## Minat terkini di Koleksi pintar · UX-02

[src/intelligence/smart.js](../src/intelligence/smart.js) menghitung minat dari kelompok Koleksi pintar pada hasil pencarian dan filter aktif sebelum pengguna memilih kelompok. Waktu simpan `at` menentukan periode. Rentang mencakup hari ini dan enam atau 29 hari kalender sebelumnya, mulai tengah malam lokal. Pembandingnya adalah tujuh atau 30 hari tepat sebelum awal rentang. Perbandingan disembunyikan jika periode sebelumnya kosong atau pencarian aktif. Pasangan dihitung satu kali per periode, kecuali dalam mode Pilih yang menampilkan tiap sumber terpisah.

Topik perlu dua simpanan dalam periode aktif agar bisa menjadi sorotan. Urutan mengikuti jumlah terbaru, kenaikan jumlah jika seri, kekhususan label, lalu waktu simpan terbaru dan nama. Jika seluruh anggota terbaru suatu subkelompok mencakup setidaknya 75% kelompok teratas, keduanya berbagi satu tempat dengan mengutamakan label lebih spesifik. Hingga tiga sorotan mendapat urutan pertama. Topik lainnya tetap bisa dipilih, termasuk yang hanya memiliki satu hasil dalam periode tersebut.

Di [src/ui/library/library.js](../src/ui/library/library.js), satu pemilih tanggal di Filter mengontrol topik dan kartu, termasuk saat kelompok belum tersedia atau di Sampah. Rentang pendek dan **Lama tak dibuka** saling menonaktifkan. **Rekap** membuka halaman Wrapped dengan periode bulan atau tahun tersendiri.

[Koleksi](../library.html) memakai tiga kolom mulai 1.120 px. Di bawah batas itu, tombol Filter membuka atau menutup panel yang sama. Di bawah 820 px, sumber menjadi baris dan Koleksi pintar berpindah ke panel Filter. Perubahan lebar memakai kembali elemen yang sama dan mempertahankan filter, pilihan serta fokus. Daftar dan Galeri tetap memakai satu jendela kartu.

Loot membaca `loot:browseCollapsed` untuk panel Sumber mulai 820 px dan `loot:filtersCollapsed` untuk panel Filter mulai 1.120 px dari `chrome.storage.local`. Hanya nilai `true` yang menutup panel terkait. Bilah judul dan kartu mengisi ruang yang tersedia. Pilihan aktif pada panel tertutup muncul di sebelah jumlah hasil. Atur ulang berpindah ke bilah judul saat panel kanan ditutup. Di bawah 1.120 px, tombol `showFilters` mengatur panel di bawah judul tanpa mengubah preferensi desktop.

## Forgotten Gems P3

[src/intelligence/discovery.js](../src/intelligence/discovery.js) memeriksa tautan aktif yang lolos `parsePost`. Ambangnya 30 × 24 jam sejak waktu terbaru antara `at` dan `lastOpenedAt`. Jika waktu buka belum ada, cukup gunakan tanggal simpan. [src/ui/library/library.js](../src/ui/library/library.js) memilih satu saran dari urutan hasil berdasarkan tanggal kalender lokal. Selama daftar kandidat sama, tanggal yang sama menghasilkan pilihan awal yang sama. Tombol panah hanya mengganti saran di halaman. Pergantian tanggal diperiksa lagi saat kembali ke tab. Filter memakai kriteria yang sama di Ringkas dan Galeri.

Popup, Koleksi, dan Random Loot meneruskan klik biasa, klik dengan tombol pengubah untuk membuka tab, serta klik tengah ke worker. Tautan biasa tetap dibuka oleh browser. Untuk tab pemulihan metadata, pencatatan dilakukan setelah tab berhasil dibuat. Ini mencatat permintaan membuka sumber, tanpa memastikan halaman selesai dimuat. Aktivitas di luar Loot, menu konteks browser, dan membuka dialog Random Loot saja tidak dihitung.

Worker memeriksa halaman pengirim, waktu simpan dan identitas tautan untuk pesan `markOpened`. Perubahan masuk antrean tulis yang sama dengan sinkronisasi. Hanya waktu buka terakhir yang disimpan. Penggabungan memakai waktu paling baru dan pemulihan Sampah mempertahankannya. Data ini tidak diekspor atau diimpor dari JSON. Jika penyimpanan penuh, kegagalan mencatat waktu tidak menghalangi akses atau membuang pratinjau.

## Koleksi pintar P3

[src/intelligence/smart.js](../src/intelligence/smart.js) membaca indeks simpanan aktif saat Koleksi dibuka atau data berubah. Aturan lokal memakai judul, cuplikan, grup, tag, tagar dan topik. Beberapa pola menggabungkan subjek dan nama tempat yang tertulis. Tidak ada geolokasi, pemrosesan gambar, permintaan ke layanan AI atau pengelompokan berdasarkan catatan pribadi. Topik yang diedit membatasi kelompok ke topik yang dipilih dan turunannya. Pilihan kosong mengecualikan kartu. Mode otomatis mengaktifkan kembali tag dan aturan bawaan.

Setiap kelompok berisi himpunan kunci kartu. Dua kartu berbeda sudah cukup. Jika anggotanya sama persis, label yang lebih spesifik didahulukan. Tiga saran pertama mengutamakan minat berbeda. Angka pada tombol mengikuti filter lain. Jumlah hasil di judul juga memperhitungkan kelompok terpilih.

Filter terpilih tetap berlaku hingga dilepas, termasuk ketika anggotanya menyusut ke satu atau nol setelah perubahan data. Ini menjaga cakupan pemilihan massal. Pilihan ini hanya berlaku di tab itu. Sampah dan Atur ulang melepasnya. Kelompok dihitung ulang setelah pemulihan tanpa menyimpan indeks ke cadangan.

## Koleksi dan preferensi P2

Kartu bisa memiliki `favorite` dan `pinned` bernilai benar serta `note` maksimal 4.000 karakter. Hanya halaman Koleksi yang boleh mengirim `updatePersonal` melalui antrean worker. Saat menulis catatan, worker membandingkan isi sebelumnya untuk menolak draf yang sudah tertinggal. [src/core/backup.js](../src/core/backup.js) memvalidasi bidang opsional dalam JSON versi 1. Pemulihan Sampah memakai kartu yang sama. [worker.js](../worker.js) mempertahankan data pribadi saat simpan ulang dan pembaruan permalink.

[src/ui/library/library.js](../src/ui/library/library.js) memakai `at` dan batas tengah malam lokal untuk filter tanggal, lalu mengutamakan sematan di antara hasil yang cocok. Popup tetap mengikuti urutan terbaru. Catatan masuk indeks pencarian lokal dan tidak memengaruhi topik otomatis. Klik kartu bertautan membuka sumber asli. Tombol catatan membuka editor terpisah. [src/content/video.js](../src/content/video.js) mencoba sisi terpanjang 512, 352 lalu 256 piksel dengan batas 24.000 karakter per data URL.

[src/ui/shared/theme.js](../src/ui/shared/theme.js) membaca `loot:theme` di popup dan Koleksi. Nilai awal mengikuti sistem. Tema disimpan terpisah dari kartu dan tidak ikut ekspor. Pengaturan membaca total byte dan kuota dari `chrome.storage.local`.

### Gambar lampiran

[src/content/video.js](../src/content/video.js) memilih hingga lima gambar lampiran dari kartu asal, termasuk gambar di tombol pembuka foto. URL kandidat hanya ada sementara di memori. Pembaca Saved mencocokkan metadata gambar dengan permalink kartu dan mencoba menyimpan thumbnail lokal pada `image`. Kolom opsional `hasImage` menandai foto yang terdeteksi walaupun piksel tidak terbaca. [src/core/scan.js](../src/core/scan.js) juga mengenali rekaman lama yang hanya memiliki `image`. Penanda ini ikut dalam cadangan versi 1, filter dan pencarian. Koleksi dan popup menampilkan gambar dan teks kartu yang sama.

Sejak 0.19.1, [src/content/menu.js](../src/content/menu.js) memeriksa ulang foto yang belum tersedia setelah Simpan bawaan Threads. Pemeriksaan berjalan terpisah dari konfirmasi simpan, dengan empat jeda hingga sekitar empat detik di luar waktu pengambilan gambar. Setiap pemeriksaan memakai kembali pengenal kartu yang mengonfirmasi Simpan. Bila halaman, kartu atau ID berubah, pemeriksaan berhenti. Penampil bernomor harus memiliki tombol atau tautan media yang membungkus gambar. Tautan dari postingan lain dan penanda kutipan tetap dikecualikan.

Klik biasa dari Loot pada kartu Threads tanpa video atau gambar membuka tautan satu kali melalui worker. Loot mengingat ID tab dan waktu simpan hingga 30 detik. Pembaca memakai ID postingan di tab itu untuk memilih kartu atau data foto di halaman. Jika tautan waktu tidak ada, hanya satu kartu dengan profil dan caption yang sama persis bisa dipilih. Worker membaca ulang simpanan sebelum menambahkan foto dan menjalankan OCR. Foto yang terlambat tidak mengganti gambar yang sudah ada atau menghidupkan kartu yang dihapus. URL gambar sementara tetap di memori pembaca.

### Pratinjau video

[src/content/video.js](../src/content/video.js) memakai frame yang bisa dibaca, sampul di area pemutar atau poster. [src/content/saved.js](../src/content/saved.js) dan [src/background/offscreen.js](../src/background/offscreen.js) menggabungkan kandidat dari kartu dan metadata dengan ID yang sama. URL sementara hanya ada di memori pembaca. Setelah daftar stabil, maksimal empat pengambilan berjalan bersamaan dengan batas waktu bersama. Dokumen offscreen mengizinkan koneksi ke subdomain fbcdn.net dan cdninstagram.com untuk poster, memakai CORS, tanpa cookie, referrer atau pengalihan. Akses HTTP/HTTPS sudah mencakup dua domain CDN tersebut. Jika browser membatasi aksesnya, popup dapat menawarkan pemeriksaan ulang untuk domain yang gagal.

Saat pengguna memilih Cek di popup, [src/background/startup.js](../src/background/startup.js) mengirim paling banyak enam tautan dari platform tersebut ke dokumen offscreen. Foto dan video tanpa pratinjau diperiksa bergiliran. Untuk Threads, maksimal dua slot dipakai untuk kartu terbaru yang belum punya penanda media. Hanya lampiran dengan ID postingan yang sama yang dapat mengubah kartu teks menjadi kartu gambar. Metadata gambar profil dan poster video tidak digunakan untuk tujuan ini. Jika halaman Saved tidak memuat poster, pembaca memeriksa metadata permalink dan JSON yang cocok dengan ID. Maksimal dua pemeriksaan sumber berjalan bersamaan selama sekitar sembilan detik. Pembukaan Chrome sendiri tidak memicu pemeriksaan permalink tambahan. Sebelum menulis, worker mencocokkan ID proses, platform, URL dan waktu simpan kartu. Hasil ini tidak membuat kartu baru. Laporan di preferensi sync menyimpan jumlah, posisi giliran dan nama domain CDN yang gagal.

Untuk cek manual, worker menyimpan ID dan waktu simpan maksimal enam kandidat di sesi sampai proses selesai. Laporan akhir membaca ulang kandidat dari penyimpanan lokal setelah impor dari Tersimpan. Kandidat yang dihapus atau diganti tidak ikut dihitung. Preferensi per platform menyimpan posisi giliran di `previewOffset`, terpisah dari hasil cek terakhir. Setelah izin gambar diberikan, pengecekan kembali dimulai dari `previewReport.start`. Perubahan urutan atau isi koleksi dapat mengubah kandidat pada posisi tersebut.

Jika kuota terlampaui saat menulis satu kelompok postingan Threads, worker mengulang penulisan tanpa pratinjau baru. Gambar dan thumbnail video yang sudah ada tetap dipakai. Jika metadata saja masih melebihi kuota, proses melaporkan kegagalan dan tidak memajukan penanda.

Jika kartu video belum memiliki thumbnail, klik biasa dari popup atau Koleksi mencatat ID tab yang baru dibuka. Worker hanya menerima gambar lokal tervalidasi untuk tautan yang cocok selama permintaan masih aktif. Antrean tulis membaca ulang kartu agar perubahan metadata dan penghapusan tetap dihormati. Membuka Koleksi sendiri tidak memuat poster eksternal.

## Peta kode

| Perubahan yang dibutuhkan | Mulai dari | Perhatikan |
| --- | --- | --- |
| Identifikasi situs, permalink, ID dan teks | [src/core/scan.js](../src/core/scan.js) | Dipakai content script, service worker, dan popup |
| Menu titik tiga, kartu asal, penanganan klik | [src/content/menu.js](../src/content/menu.js) | Menu bisa berada di luar kartu. Jangan mengambil tautan komentar atau kutipan |
| Konfirmasi Save Facebook | [src/platforms/facebook/facebook.js](../src/platforms/facebook/facebook.js) | Tunggu bukti berhasil, tangani batal, gagal, Unsave dan pemilih koleksi |
| Penulis, grup dan video | [src/content/identity.js](../src/content/identity.js), [src/content/video.js](../src/content/video.js) | Baca nama terpisah dari caption. Thumbnail bisa tidak tersedia |
| Daftar Tersimpan Facebook dan Threads | [src/content/saved.js](../src/content/saved.js) | Kelompokkan link dalam satu item, baca waktu Save dan pertahankan urutan |
| Startup, alarm berkala dan cek manual | [src/background/startup.js](../src/background/startup.js) | Kelola jadwal, tab, penanda, batas impor, perbaikan dan pembatalan |
| Simpan dan gabungkan data | [worker.js](../worker.js) | Validasi pengirim dan serialisasi penulisan melalui `serialize` |
| Popup, pencarian dan tampilan kartu | [index.html](../index.html), [src/ui/popup/popup.js](../src/ui/popup/popup.js) | Tampilkan teks aman dan urutkan berdasarkan `sortAt` atau `at` |
| Tombol menu dan notifikasi dalam situs | [src/content/menu.css](../src/content/menu.css) | Batasi gaya ke elemen Loot |
| Simulasi browser dan penyimpanan | [tests/sync.test.js](../tests/sync.test.js) | Perbarui daftar skrip di fixture jika ada dependensi baru |

## Integrasi gelombang 2 · Belum dirilis

Di service worker, popup dan Koleksi, [YouTube](../src/platforms/youtube/youtube.js), [Instagram](../src/platforms/instagram/instagram.js), [X](../src/platforms/x/x-post.js) dan [TikTok](../src/platforms/tiktok/tiktok.js) dimuat sebelum [src/core/scan.js](../src/core/scan.js). Registri `linkPlatforms` dibentuk saat skrip dimuat. Pesan `save` tetap khusus untuk Facebook dan Threads. Empat platform lainnya memakai [jalur desktop terpisah](#simpan-langsung-dari-browser).

[src/background/capture.js](../src/background/capture.js) memetakan URL klik kanan dan bookmark ke identitas platform. Saat pemasangan atau pembaruan, `upgradeWebLinks` mencari kartu Web lama. Impor bookmark, klik kanan, pemulihan Sampah dan cadangan juga menangani alias. Kunci lama diberi penanda sementara `replaced` dalam penulisan yang sama dengan penggantinya, lalu dibersihkan. Catatan gabungan yang melebihi 4.000 karakter membatalkan migrasi sebelum penulisan. Artikel offline tetap berupa kartu Web karena salinannya bergantung pada URL persis.

[src/core/card-links.js](../src/core/card-links.js) dimuat setelah `src/core/scan.js` di Koleksi dan worker. Menu **Tautan di kartu** membaca teks, kutipan dan OCR hingga lima foto. Worker memvalidasi ulang kartu asal dan URL di antrean tulis. `saveCardLink` membuat kartu Web hanya jika tujuan tidak ditemukan di Koleksi maupun Sampah. Untuk empat sumber baru, pemeriksaan juga mencakup URL Web lain dengan ID platform yang sama. Migrasi berikutnya dapat mengubah kartu Web itu menjadi kartu platform.

[src/core/offline.js](../src/core/offline.js) dimuat sebelum [src/core/media.js](../src/core/media.js) di ketiga titik masuk. Worker menyimpan blok teks tervalidasi hingga 1 MiB per artikel. Payload masuk IndexedDB sebelum referensinya ditulis pada kartu. Penghapusan salinan memeriksa revisi dan mempertahankan kartu. Sampah menahan referensi sampai masa pemulihan berakhir. Ekspor JSON versi 1 menyertakan isi salinan aktif dan impor memeriksa URL serta blok teksnya.

Untuk OFF-03, [src/core/post-archive.js](../src/core/post-archive.js) memproses pilihan Koleksi dalam antrean tulis, maksimal 12 kartu per pesan. `offlinePost` berisi referensi `loot-post:<ukuran JSON UTF-8>:<SHA-256>`. IndexedDB menyimpan teks, penulis, grup, OCR dan data JPEG/WebP terpisah dari pratinjau kartu. [Pembaca](../src/ui/library/library-offline.js) memuat salinan saat dibuka dan memeriksa integritasnya. Penghapusan atau pembaruan memeriksa kunci, waktu simpan kartu dan referensi lama. Sampah, pembersihan dan cadangan mengikuti siklus media yang sama.

`loot:offlinePosts` menyimpan batas khusus postingan dan preferensi foto. Worker memeriksa batas termasuk Sampah sebelum menulis atau mengimpor. Saat opsi foto aktif, simpanan biasa diterbitkan lebih dahulu. Foto besar hanya dipakai jika pratinjaunya cocok dengan foto yang diterima. `loot:offlineSkipped` mencatat waktu kegagalan terakhir tanpa isi postingan. Pembaca dan pembuatan salinan manual bekerja dari data lokal tanpa membuka tab sumber.

[Pembaca artikel](../src/content/article-reader.js) merupakan berkas wajib dalam [daftar berkas ekstensi](../scripts/project.cjs). Klik **Simpan artikel offline** memakai `scripting` pada dokumen utama tab aktif. Worker memeriksa URL, identitas dokumen dan status tab. Pembaca memilih artikel utama dan hanya mengembalikan judul, URL, serta blok teks berurutan. Elemen tersembunyi, navigasi, formulir, komentar dan skrip disaring. Jika halaman berisi beberapa artikel tanpa satu kandidat utama atau hanya judul, penyimpanan dibatalkan dan salinan lama dipertahankan.

[Indeks Koleksi](../src/intelligence/discovery.js) menghitung jumlah kartu per sumber secara inkremental, terpisah untuk kartu aktif dan Sampah. Popup dan Koleksi memfilter sumber sebelum pengelompokan duplikat dan pengacakan. Penulis berasal dari data simpanan atau identitas yang dikonfirmasi pembaca URL. Tautan YouTube menggunakan `positionSeconds` yang valid saat dibuka, termasuk di Random Loot dan Forgotten Gems. URL kanonis dan ID simpanan tetap sama. Filter sumber baru tidak mengaktifkan akses DOM atau sinkronisasi platform.

## Tiga alur sinkronisasi Facebook dan Threads

1. **Save desktop.** `src/content/menu.js` mengambil konteks kartu ketika menu dibuka. Facebook menunggu konfirmasi, sedangkan aksi manual Loot mengirim langsung. Worker menerima `save` dari frame utama, memvalidasi URL, kemudian menulis rekaman. Popup membaca perubahan penyimpanan.
2. **Impor HP.** Startup, alarm berkala dan cek manual memakai satu dokumen [offscreen](../src/background/offscreen.js) untuk membaca respons HTML Tersimpan dengan sesi pengguna. Dokumen ini hanya memproses HTML dan daftar Saved yang dikenali dalam JSON. Worker mencocokkan ID permintaan sebelum mengimpor hasil. Jika daftar belum terbaca, sync otomatis dapat mencoba tab yang sudah terbuka dengan visibleOnly. Tab baru hanya diizinkan lewat aksi eksplisit di popup, termasuk tab sementara setelah klik Cek Threads. Alarm satu menit membatasi setiap proses. Dokumen ditutup setelah pembacaan terakhir selesai.
3. **Perbaikan data.** Jika permalink belum tersedia, Loot bisa menyimpan cuplikan. Pengecekan khusus dapat melengkapi tautan Save desktop yang terkonfirmasi. Saat kartu dibuka, `openMedia` atau `openPost` dapat memperbaiki permalink dan identitas dari tab terkait. Hindari mengimpor riwayat baru selama perbaikan.

## Penyimpanan dan identitas

| Lokasi | Isi |
| --- | --- |
| `chrome.storage.local` · `fb:<id>` dan `th:<id>` | Satu entri per ID platform. URL dinormalisasi sebelum disimpan |
| `chrome.storage.local` · `yt:<id>`, `ig:<id>`, `x:<id>`, `tt:<id>` | Identitas URL platform. Posisi tonton YouTube disimpan terpisah dalam `positionSeconds` |
| IndexedDB · `images` · `loot-article:<bytes>:<hash>` | Salinan teks yang dirujuk oleh `article` pada kartu Web. Terpisah dari `loot-img:` dan transfer `import:` |
| IndexedDB · `images` · `loot-transcript:<bytes>:<jumlah segmen>:<hash>` | Segmen subtitle yang dirujuk oleh `transcript`. Pengaturan menghitung satu salinan per referensi unik di Koleksi dan Sampah. |
| `chrome.storage.local` · `shot:<hash>` | Gambar impor dengan sumber `Lokal`, salinan terkompresi dan pratinjau tanpa URL. |
| `chrome.storage.local` · `loot:ocrEnabled` | OCR aktif secara bawaan. Pertahankan pilihan lama. |
| `chrome.storage.local` · `loot:visionEnabled` | Pengenalan objek hanya aktif jika nilainya benar. |
| `chrome.storage.session` · `loot:photoScan` | Progres pemindaian manual. Saat Pengaturan dibuka, status dibaca dari worker. |
| `chrome.storage.local` · `web:<URL>` | Halaman HTTP atau HTTPS tanpa kredensial. Gunakan ID platform untuk postingan yang dikenali |
| `chrome.storage.local` · `loot:bookmarks` | Hasil penyalinan atau impor bookmark terakhir. Nilai lama `enabled` tidak mengatur akses. Tidak masuk daftar kartu atau cadangan |
| `chrome.storage.local` · `excerpt:<hash>` | Cuplikan tanpa permalink. Dapat diganti setelah ditemukan kecocokan yang cukup kuat |
| `chrome.storage.local` · `loot:facebookSync` | Preferensi, penanda `head`, waktu, jumlah hasil dan kesalahan terakhir |
| `chrome.storage.session` · `loot:facebookSync` | Status sementara, termasuk tab milik Loot. Bertahan saat worker tidur dan hilang saat sesi berakhir |

`title` berisi teks pratinjau. `headline` adalah judul terpisah bila tersedia. `author`, `group`, dan `video` bersifat opsional. `at` menyimpan waktu pertama yang dipertahankan. `sortAt` menjaga urutan saat waktu asli sebagian item tidak tersedia. `mediaKeys` dan `parentKeys` mengaitkan media ke sumbernya. Worker menulis hasil gabungan sebelum menghapus kunci lama.

## Koleksi dan cadangan

### Fitur dalam integrasi lokal

- **Transkrip.** [Parser](../src/core/captions.js) berjalan di worker. [Validasi](../src/core/transcripts.js) membatasi berkas UTF-8 dan data segmen masing-masing hingga 2 MiB, dengan maksimal 25.000 segmen. [Pencarian Koleksi](../src/ui/library/library-transcripts.js) membaca transkrip sesuai filter untuk kueri hingga 256 karakter. Tautan hasil YouTube memakai posisi segmen tanpa mengubah `positionSeconds` kartu.
- **Ambil poin.** [Dialog](../src/ui/library/selection-summary-dialog.js) memanggil [summarizeSelection](../src/intelligence/selection-summary.js) untuk satu atau beberapa simpanan aktif. Pembacaan berjalan bergiliran. Urutan prioritasnya adalah isi lampiran, teks postingan dan kutipan, lalu OCR yang lolos penyaringan. Catatan pribadi tidak pernah masuk. Ekstraksi leksikal memilih satu atau dua poin dan menggabungkan kutipan serupa beserta semua kunci sumber. [Koleksi pintar](../src/intelligence/smart.js) menentukan kandidat topik dari kutipan, tag dan koreksi pengguna. Kelompok dengan setidaknya dua sumber diurutkan menurut kekhususan dan jumlah baris. Istilah dari daftar alat yang dikenali perlu muncul di dua sumber berbeda. Kutipan tanpa kelompok tetap terlihat sendiri. Kartu tanpa teks memiliki penjelasan di dialog dan tidak masuk salinan. Perubahan pilihan atau isi sumber membatalkan hasil lama.
- **Rekap.** [Halaman Wrapped](../wrapped.html) mulai pada bulan simpanan terbaru. [personalRecap](../src/ui/recap/recap.js) menyaring kartu aktif sejak awal bulan atau tahun kalender hingga awal periode berikutnya, lalu mengelompokkan pasangan dalam tiap periode. Periode sebelumnya memakai zona waktu lokal yang sama. Istilah **Baru** berarti suatu topik tidak ada pada periode pembanding yang memiliki data topik. Hanya topik yang masih memiliki simpanan pada periode pilihan yang menyediakan pintasan. Status belum dibuka memerlukan tautan yang bisa dibuka dan tidak ada `lastOpenedAt` pada kedua sumber. Klik mengirim `markOpened`. Loot tidak merekam jumlah kunjungan atau menyimpan rekap tambahan.
- **Keyboard dan gerakan.** Navigasi panah mengikuti kontrol yang memiliki fokus. Pintasan pemilihan diabaikan saat mengetik dan saat dialog aktif. Dialog mengembalikan fokus ke kontrol asal. Animasi masuk dialog dan transisi tombol hanya aktif jika sistem mengizinkan gerakan.

### Siklus data

Koleksi menampilkan satu daftar elemen yang sama untuk Daftar dan Galeri. CSS mengikuti atribut `data-view` pada daftar. Pilihan `compact` atau `gallery` tersimpan di `chrome.storage.local` sebagai `loot:collectionView`. Nilai yang hilang atau tidak dikenali memakai Daftar. Perubahan mode tidak membuat ulang kartu, mengubah indeks, atau menghapus pilihan massal.

Pilihan massal menggunakan himpunan kunci di memori tab. **Pilih semua hasil** hanya mengubah hasil yang lolos filter. **Ambil poin** membaca seluruh pilihan dari koleksi aktif. Saat sebagian pilihan tersembunyi, pemindahan, penghapusan dan pemulihan dinonaktifkan. **Tampilkan semua** melepas filter. Kunci yang keluar dari koleksi aktif atau Sampah dilepas dari pilihan. Membatalkan mode Pilih atau berpindah antara Koleksi dan Sampah mengosongkan pilihan.

[library.html](../library.html) memakai `collectionItems` yang sama dengan popup. [src/intelligence/discovery.js](../src/intelligence/discovery.js) menyiapkan indeks di memori halaman Koleksi berdasarkan teks dan metadata lokal. `topics` menyimpan koreksi pengguna. Jika tidak ada, gunakan aturan topik otomatis. Daftar kosong berarti pengguna menonaktifkan semua topik untuk kartu itu. Random Loot memilih dari hasil pencarian dan filter aktif.

[src/background/capture.js](../src/background/capture.js) memasang menu halaman, tautan, kutipan dan gambar. [src/background/web-clips.js](../src/background/web-clips.js) menyimpan kutipan dan gambar sebagai kartu Web terpisah. Kunci clip memuat jenis dan SHA-256 dari pasangan URL sumber dengan teks yang dinormalisasi atau salinan gambar. Dua kutipan dari artikel yang sama bisa berdampingan dengan bookmark dan pembaca offline. Kutipan lama pada kartu halaman tetap terbaca. Ekspor dan pemulihan memvalidasi struktur, lalu pemulihan menghitung ulang identitas sebelum menulis.

Kutipan memakai teks seleksi yang diberikan browser hingga 16.000 karakter. Loot mengabaikan kolom isian dan mode privat. Tautan baca menambahkan fragmen teks ketika panjangnya memungkinkan. URL tersimpan tetap URL halaman asal.

**P6** · [src/content/quick-clip.js](../src/content/quick-clip.js) berjalan di dokumen utama HTTP dan HTTPS setelah halaman dimuat. Kontrol kutipan dan gambar memakai Shadow DOM. Hanya klik pengguna yang mengirim isi pilihan ke worker. [src/background/quick-menu.js](../src/background/quick-menu.js) menangani pilihan di popup. [src/background/quick-capture.js](../src/background/quick-capture.js) memisahkan pesan popup dari klip di halaman, memeriksa tab aktif, URL dan jendela, lalu memasukkan penulisan ke antrean yang sama dengan klik kanan. Pintasan dan pemilih tab memakai identitas yang sama melalui `webTarget`. Indikator halaman membaca satu kunci lokal per tab tanpa menyimpan riwayat kunjungan.

Pemilihan area lewat popup memakai izin `activeTab` yang sudah ada. Skrip sementara hanya mengembalikan koordinat. Worker memeriksa ulang dokumen, ukuran tampilan dan guliran sebelum dan sesudah mengambil gambar. Potongan memakai jalur WebP, deduplikasi, OCR dan penyimpanan milik klip gambar. Untuk gambar yang dirender dari CDN publik Pinterest, Behance dan Google, worker dapat membaca ulang gambar HTTPS tanpa kredensial atau pengalihan, dengan batas ukuran dan pemeriksaan dimensi.

`positionSeconds` memakai bilangan bulat nonnegatif pada kartu YouTube atau kartu video Web biasa. YouTube memakai parameter waktu pada tautan keluar. Saat membuka kartu Web bertanda waktu, worker hanya mencoba mengatur pemutar pada tab baru yang dibuat oleh klik kartu dan URL yang sama. Permintaan ini bersifat sementara di memori. Kunjungan lain tidak memicu perubahan waktu.

Klik kanan gambar memakai izin `scripting` pada tab sumber. Skrip terisolasi mencari elemen gambar yang cocok dengan sumber klik. Jika kanvas dibatasi, Loot mencoba membaca ulang gambar HTTPS lintas domain secara anonim. Jalur terakhir untuk gambar utama yang terlihat utuh memeriksa posisi, tab dan dokumen sebelum dan setelah menangkap area tampilan. Bingkai penuh hanya berada di memori worker. Hanya potongan gambar yang boleh masuk IndexedDB dan antrean OCR. Pratinjau dan salinan WebP mengikuti batas ukuran gambar lokal. URL media sementara tidak menjadi identitas kartu.

Kartu dan pengaturan lama tidak dihapus saat pembaruan. Preferensi Tempat dan koreksi lokasi lama diabaikan. Cadangan versi 1 tetap diterima dan ekspor baru tidak memuat koreksi lokasi.

### BM-01–05 · Bookmark browser

[src/background/bookmarks.js](../src/background/bookmarks.js) mendaftarkan listener saat worker dimuat. Izin `bookmarks`, `favicon`, `scripting` dan akses halaman HTTP/HTTPS wajib. Skrip konten permanen tetap terbatas ke Facebook dan Threads. Pengaturan menampilkan status berdasarkan ketersediaan API dan izin browser.

- `onCreated` memproses node baru. `onChanged` membaca satu node dan hanya mengikuti ID yang sudah terkait. Untuk perubahan URL setelah worker tidur, indeks ID dapat dibangun sekali dari kartu lokal. `onRemoved` melepas ID tanpa menghapus salinan. `bookmarkIds` kosong memungkinkan penautan ulang, sedangkan salinan mandiri tidak memiliki kolom tersebut.
- Hanya **Impor bookmark lama** yang memanggil `getTree()`. Selama impor massal dari browser, penanda sesi `loot:browserImport` menahan peristiwa individual. Impor di Loot mengelompokkan URL, memilih judul terbaru dan menghormati penanda penghapusan. Tautan lama tidak dibuka.
- Untuk bookmark Web baru atau URL yang berubah, worker menyimpan tautan dahulu. Pratinjau hanya membaca dokumen utama di tab aktif biasa dengan URL persis sama. Judul bookmark didahulukan. Pembaca bisa memuat gambar Open Graph atau Twitter dengan mode CORS anonim tanpa referrer, lalu mencoba gambar yang sudah dimuat jika perlu. Tidak ada tangkapan layar untuk bookmark.
- Sebelum menulis, worker memeriksa ulang ID, URL dan waktu simpan. `description` dibatasi 280 karakter. `cover` berupa pratinjau tervalidasi maksimal 24.000 karakter yang masuk IndexedDB melalui [src/core/media.js](../src/core/media.js). Sampul tidak memicu OCR atau mengubah jenis kartu Web. Favicon dibaca dari `_favicon` browser saat kartu tampil.

### Cadangan dan Sampah

Perubahan data dikirim ke worker melalui antrean yang juga melayani sync. [src/core/backup.js](../src/core/backup.js) memeriksa format `loot` versi 1, identitas, URL, waktu, metadata dan pratinjau sebelum satu operasi tulis. Kunci yang sudah ada dilewati. Ekspor hanya memuat kartu aktif. Kolom opsional mencakup `quote`, `topics`, `description`, `cover` dan `transcript`. Cadangan membawa segmen teks dan waktu, tanpa nama berkas subtitle, referensi IndexedDB atau ID bookmark profil.

Saat alamat bookmark berubah, kartu dengan salinan artikel atau transkrip tetap berada pada URL asal. Simpan ulang dari platform pada kunci yang sama dapat mempertahankan transkrip selama isi Sampah belum kedaluwarsa.

[src/core/trash.js](../src/core/trash.js) menangani perubahan dari halaman Koleksi lewat antrean worker. Satu operasi memvalidasi seluruh pilihan dan menulis nilai `{removed:true, removedAt, trash:record}` di kunci asal. Hapus semua membatalkan scan aktif dan memeriksa daftar kunci yang dikonfirmasi. Popup hanya membaca kartu aktif. Ekspor melewati Sampah. Pemulihan dari Sampah mengembalikan nilai aslinya.

Alarm `lootTrashExpiry` mengikuti kedaluwarsa terdekat. Saat startup atau pembaruan, worker juga memeriksa masa simpan. Setelah 30 hari atau penghapusan permanen, hanya penanda dengan waktu hapus yang dipertahankan. Untuk Web, penanda permanen memakai hash SHA-256 kunci agar URL tidak tertinggal. Impor bookmark dan cadangan memeriksa penanda ini. Simpan eksplisit atau waktu simpan baru dari platform mengizinkan kartu masuk kembali. Penanda lama tanpa isi kartu tidak bisa dipulihkan.

## Aturan sinkronisasi

- Hitung batas dari daftar terbaru sebelum menulis hasil. Saat A tersimpan di PC dan halaman menampilkan C, B, A, D, impor C dan B. A tetap ada dan D tidak ikut masuk.
- Abaikan simpanan dengan waktu Save yang jelas lebih dari 24 jam. Jika waktu tidak diketahui, gunakan posisi di atas penanda. Tanpa kecocokan awal, simpan penanda pertama dan impor hanya entri yang waktunya memenuhi syarat.
- Gunakan identitas media dan bukti dari kartu yang sama untuk menggabungkan Reel dengan postingan. Dua postingan terpisah bisa memakai video yang sama. Jangan menggabungkannya hanya berdasarkan caption.
- Unsave tidak menghapus data lokal. **Hapus semua** mempertahankan preferensi dan posisi sync. Koleksi belum dipisah berdasarkan akun dalam satu profil.

## Sync Threads

Tombol Cek Threads di popup mengirim `syncNow` dengan `allowTemporaryTab`. Worker membatasi izin ke popup dan pemeriksaan Threads itu saja. Jika pembacaan latar belakang gagal atau penanda hilang dari hasil parsial, worker melanjutkan permintaan yang sama di satu tab baru yang tidak aktif. ID permintaan, batas waktu dan jumlah yang sudah masuk dipertahankan. Setelah beralih ke tab, worker melepas pembaca offscreen bila tidak lagi dipakai sumber lain. Tidak ada pembukaan berulang saat pembacaan tab gagal. Startup hanya boleh memakai respons latar belakang atau tab pengguna yang sudah terbuka.

[src/background/offscreen.js](../src/background/offscreen.js) memeriksa kartu HTML dan daftar JSON yang secara eksplisit milik Tersimpan. Daftar JSON menggantikan urutan HTML hanya jika semua kartu HTML tercakup. Jika penanda pertama hilang, [src/background/startup.js](../src/background/startup.js) memakai kecocokan lain dari lima ID terakhir, lalu kartu lokal. Respons parsial tanpa patokan tidak memajukan penanda. Waktu simpan eksplisit tetap bisa dipakai.

Saat postingan teratas tanpa tanggal dilewati, Loot bisa menawarkan satu kartu melalui `loot:threadsTop` di penyimpanan sesi. Aksi eksplisit memerlukan ID pemeriksaan yang sama dan berlaku 15 menit. Pemeriksaan baru atau Hapus semua membuang kandidat. Worker menolak kandidat yang sudah ada atau bertanda dihapus.

Setiap platform memiliki pengendali di src/background/startup.js dengan alarm dan status sesi sendiri. Pemindai Threads hanya menerima permintaan di /saved, membatasi pembacaan ke kolom Tersimpan dan mengecualikan kutipan. Gunakan waktu eksplisit penyimpanan saja. Bila tersedia, penanda dari cek terakhir mendahului kecocokan dengan kartu PC untuk menangkap simpanan HP di antara dua aksi PC. Kondisi daftar kosong harus terkonfirmasi sebelum penanda dihapus. Popup dan Hapus semua memakai isLootItem untuk memisahkan kartu dari status.
