# IG-02 · Save Instagram di desktop dan simpanan dari HP

> Dokumen ini mencatat tahap impor IG-02 di versi 0.32.0. Lihat [IG-03](ARCHITECTURE.md#simpan-langsung-dari-browser) untuk Simpan di browser.

**Status implementasi di branch `t3/ig-sync`, 28 Desember 2026.** Dasar kode `7dbc03f` dengan commit kajian awal `36baaf9` (IG-01, SRC-01, dan SRC-02). Jalur **impor ulang lokal satu arah** untuk berkas JSON Saved pribadi dari Pusat Akun dan tautan pilihan dari desktop sudah diimplementasikan pada branch ini. Penangkapan tombol Save bawaan dan sinkronisasi otomatis daftar Saved tetap ditunda sampai ada jalur akses resmi yang dapat diverifikasi. **Seluruh pengujian, pemeriksaan sintaks, dan pembuatan paket ditunda pada tahap ini.**

**Rekomendasi saat ini** — Gunakan **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → Instagram** untuk mengimpor ulang JSON Saved pribadi (mencakup hasil Save HP dan browser) atau menempel tautan pilihan dari halaman Saved desktop. Untuk satu tautan, tetap tersedia klik kanan **Simpan ke Loot** / **Simpan tautan ke Loot** dan bookmark browser. Jangan menawarkan tombol cek otomatis atau jadwal Instagram sebelum ada jalur baca yang diizinkan dan dapat diverifikasi.

| Kebutuhan | Status di branch `t3/ig-sync` |
| --- | --- |
| Impor ulang JSON Saved pribadi (HP & browser) | **Diimplementasikan** di `src/platforms/instagram/ig-sync.js` + `src/platforms/instagram/ig-sync-ui.js`. Memilih satu file JSON lokal (tanpa seluruh ZIP, tanpa unggah keluar). |
| Impor tautan Instagram pilihan dari desktop | **Diimplementasikan** di panel **Tempel tautan** (dukungan paste teks/URL atau tempelan HTML dari halaman Saved yang hanya mengekstrak permalink post/Reel/carousel sah). |
| Klik kanan satu tautan / bookmark browser | **Sudah tersedia** dari SRC-01/SRC-02 dan BM-01–04. |
| Aksi Save bawaan satu klik di web desktop | **Ditunda** (belum ada izin/sinyal resmi terverifikasi). |
| Cek otomatis / jadwal daftar Saved | **Ditunda** (tidak ada API resmi daftar Saved pribadi; tidak ada alarm, scraping, atau tab otomatis). |

## Fitur aktual yang diimplementasikan

1. **Impor ulang inkremental JSON Saved pribadi (`mode: 'export'`).**
   - Membaca hanya bagian `saved_saved_media` (format umum `saved_posts.json`) atau `saved_saved_collections` pada file JSON pilihan pengguna. Bagian pribadi lain di arsip tidak ditelusuri.
   - Mendukung variasi baris `string_map_data` (kunci `"Saved on"` atau padanan lokal seperti `"Disimpan pada"`, `"Time Saved"`, `"Waktu simpan"`), `string_list_data`, dan objek datar `{href/url, timestamp}`.
   - Memperbaiki teks Latin-1 UTF-8 khas ekspor Meta (`igSyncDecodeMetaText`) bila `TextDecoder` tersedia.
   - Memvalidasi setiap URL melalui `readInstagram(href)` dan menghitung ulang `parsePost(url, 'Instagram')` di worker sehingga hanya permalink post (`/p/...`), Reel (`/reel/...`, `/reels/...`), dan carousel (`?img_index=...` dirapikan) yang diterima. Profil, Story, token `/share/`, tautan audio, URL dengan kredensial/port, dan domain asing ditolak.
   - Melewati entri atau koleksi kolaboratif yang memiliki penanda seperti `Shared by` / `Dibagikan oleh` / `contributors` / `collaborative` / `kolaboratif`. Nama koleksi tidak disalin ke `author`, `title`, `group`, maupun `topics`.
   - Untuk `saved_saved_collections`, baris metadata koleksi tanpa tautan diabaikan dan waktu pembuatan/perubahan koleksi tidak dipakai sebagai waktu Save.
   - Deduplikasi satu batch dan lintas impor memakai kunci `ig:<shortcode>` persis (mempertahankan kapitalisasi), sehingga perubahan slide carousel, variasi `/p/`–`/reel/`–`/reels/`, atau parameter pelacak tetap menjadi satu kartu.
   - Hasil masuk ke Koleksi dan popup melalui penyimpanan lokal standar Loot (`capturedItem`, `planLinkUpgrades`, `commitCaptures`), serta otomatis mendukung ekspor/pemulihan [cadangan JSON](../src/core/backup.js).

2. **Impor tautan Instagram pilihan dari desktop (`mode: 'links'`).**
   - Menerima teks satu tautan per baris (atau banyak URL dalam teks) hingga 256 KiB dan 500 tautan per impor.
   - Saat pengguna menempel salinan HTML (misalnya hasil seleksi di halaman Saved desktop) ke kolom tautan dan teks polos tidak memuat permalink Instagram, `igSyncParseHtmlLinks` secara pasif memindai `<a href>` menggunakan `DOMParser` dan mengekstrak hanya permalink post/Reel/carousel yang sah.
   - Tidak ada pembacaan clipboard otomatis di luar gestur tempel pengguna, tanpa tab baru, tanpa injeksi skrip ke Instagram.

3. **Antarmuka di Koleksi → Pengaturan → Sumber data → Impor dari media sosial → Instagram.**
   - `src/platforms/instagram/ig-sync-ui.js` menambahkan kontrol di bawah panduan Instagram pada `#igSyncSlot`.
   - Simpanan baru yang dikonfirmasi Instagram di browser ditangani terpisah dari impor berkas.
   - Menampilkan ringkasan `baru · dilewati (rincian sudah ada, duplikat, pernah dihapus, kolaboratif) · gagal` serta catatan jika tanggal mengikuti waktu impor atau ada tautan Web lama yang digabung.
   - Menampilkan status impor terakhir anonim (`loot:igSync`: waktu, mode, jumlah baru/dilewati/gagal) dan memperbaruinya lewat `chrome.storage.onChanged`.

4. **Pelestarian data pribadi, Sampah, dan penggabungan tautan Web.**
   - Semua penulisan melewati antrean `serialize` di [worker.js](../worker.js).
   - Untuk kartu aktif yang sudah ada: mempertahankan `note`, `tags`, `topics`, `favorite`, `pinned`, `standalone`, `lastOpenedAt`, `transcript`, `image`, dan `sortAt`. Hanya mengisi `author`/`title` kosong, menambahkan penanda `video: {}` bila terdeteksi Reel, melepas `bookmarkIds` agar pemindahan bookmark tidak memindahkan kartu mandiri, atau memakai `savedAt` yang lebih awal.
   - Tautan Web lama (`web:...`) yang cocok digabung ke kunci `ig:...` lewat `planLinkUpgrades` (dengan `explicit = false`), mempertahankan catatan dan tidak mengganggu artikel offline (`item.article`).
   - Kartu di [Sampah](../src/core/trash.js), kartu yang dihapus permanen, atau URL yang memiliki penanda `removedWeb:` **tidak pernah dibangkitkan** oleh impor ulang JSON maupun tautan pilihan.
   - Urutan relatif antarkartu baru tanpa waktu Save dijaga dengan `sortAt = now - indeks`, dan waktu Save yang identik dibedakan dengan `sortAt = savedAt - tieCount`. Kartu lama tidak digeser.

## Cara memakai

### Jalur 1 · Impor ulang JSON Saved (HP & browser)

1. Buka [Pusat Akun](https://srt.facebook.com/help/instagram/181231772500920/) → **Informasi dan izin Anda** → **Ekspor informasi Anda**.
2. Pilih profil Instagram yang sama, tujuan **Ekspor ke perangkat**, kategori **Saved** (simpanan) saja, rentang tanggal yang diinginkan, dan format **JSON**.
3. Setelah berkas ZIP selesai diunduh, ekstrak berkas JSON Saved saja (umumnya `your_instagram_activity/saved/saved_posts.json` atau `saved_collections.json`). Jangan memilih berkas `.zip`.
4. Di Loot, buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → Instagram**.
5. Klik **Impor file JSON**, lalu pilih file `.json` tersebut.
6. Periksa ringkasan `baru · dilewati · gagal`. Untuk impor berkala berikutnya, ulangi dengan file JSON Saved terbaru — kartu lama tidak diduplikasi dan kartu yang dihapus tetap tersembunyi.

### Jalur 2 · Impor tautan pilihan dari desktop

1. Buka daftar Saved Instagram di browser desktop secara manual dan salin tautan (atau salin bagian halaman berisi tautan post/Reel yang ingin dimasukkan).
2. Di Loot, buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → Instagram → Tempel tautan**.
3. Tempel ke kolom teks, periksa tautan yang muncul, lalu klik **Impor tautan**.
4. Untuk satu tautan saja, Anda juga dapat memakai klik kanan **Simpan tautan ke Loot** langsung dari halaman tersebut.

## Batas teknis, privasi, dan izin

- **Ukuran & kapasitas.** Batas file JSON Saved adalah **16 MiB** dan **10.000 baris** per impor (termasuk isi `items` di `saved_saved_collections`). Batas impor tautan pilihan adalah **256 KiB** dan **500 tautan** per impor.
- **File ZIP & cadangan Loot ditolak.** Memilih `.zip` menampilkan pesan untuk mengekstrak file JSON terlebih dahulu. Memilih cadangan JSON Loot (`format: "loot"`) diarahkan ke **Kelola → Impor**.
- **Format ekspor tanpa pratinjau/media.** Ekspor JSON Instagram tidak memuat file foto/video atau URL media permanen. Kartu hasil impor hanya memuat permalink kanonis, penulis/judul bila tersedia di berkas, dan penanda `video: {}` untuk Reel.
- **Penanganan waktu.** Hanya timestamp Unix detik/milidetik yang valid atau string ISO-8601 bertanda zona waktu dalam rentang `2010-01-01` hingga `sekarang + 5 menit` yang diterima sebagai `savedAt`. Waktu terbit atau waktu pembuatan/perubahan koleksi tidak dipakai sebagai waktu Save. Tanpa waktu Save, `at` memakai waktu impor dan antarmuka menyebutkannya secara eksplisit.
- **Koleksi kolaboratif & akun privat.** Koleksi/entri dengan penanda kolaboratif dilewati karena bisa berisi pilihan anggota lain. Untuk konten privat atau yang sudah dihapus/diarsipkan penulis, hanya metadata yang memang ada di berkas yang disimpan; tidak ada pengunduhan media atau pengambilan konten dari luar.
- **Tanpa izin baru.** Tidak ada perubahan [manifest.json](../manifest.json), tidak ada `host_permissions` baru, tanpa `alarms`, tanpa `content_scripts` Instagram, tanpa pembukaan tab otomatis, tanpa unggah keluar, dan tanpa akses cookie, token, sesi, maupun endpoint internal.
- **Penyimpanan status anonim.** Kunci `loot:igSync` di `chrome.storage.local` hanya menyimpan waktu impor terakhir, mode (`export`/`links`), dan angka hitungan (`added`, `skipped`, `existing`, `duplicates`, `removed`, `skippedCollaborative`, `invalid`, `undated`, `upgraded`, `totalInput`). Tidak ada URL, nama pengguna, caption, nama file, atau nama koleksi yang disimpan di status tersebut. `isLootItem` mengecualikan prefiks `loot:` sehingga status tidak menjadi kartu, hasil pencarian, Sampah, maupun cadangan.
- **Pemisahan profil.** Koleksi tetap lokal per profil browser. Jika mengelola beberapa akun Instagram, gunakan profil browser terpisah agar hasil impor tidak tercampur.

## Titik integrasi

- **File baru:**
  - `src/platforms/instagram/ig-sync.js` — Parser ekspor JSON Saved, parser tautan & HTML pasif, validator timestamp, deduplikasi, dan `igSyncImport` / `igSyncReadStatus` / `igSyncHandleMessage`. Seluruh pengenal global berprefiks `IG_SYNC_` atau `igSync`, tanpa efek samping saat dimuat.
  - `src/platforms/instagram/ig-sync-ui.js` — UI pengaturan di dalam IIFE (nol global tambahan), seluruh elemen DOM berprefiks `igSync`, teks dirender via `textContent`, gaya scoped dengan variabel tema Loot.
- **Perubahan minimal pada file bersama:**
  - [library.html](../library.html) — menambahkan `<script src="src/platforms/instagram/ig-sync.js"></script>` dan `<script src="src/platforms/instagram/ig-sync-ui.js"></script>` setelah `src/ui/library/image-import.js`.
  - [worker.js](../worker.js) — menambahkan `importScripts('src/platforms/instagram/ig-sync.js')` setelah `src/core/trash.js` dan meneruskan aksi `igSyncImport` / `igSyncStatus` dari halaman tepercaya `library.html` ke `igSyncHandleMessage`.
- **Kontrak pesan & penyimpanan:**
  - Aksi pesan (khusus pengirim `chrome.runtime.getURL('library.html')`): `igSyncStatus` dan `igSyncImport` (`mode: 'export' | 'links'`).
  - Kunci penyimpanan lokal: `loot:igSync` (terpisah dari `loot:facebookSync` dan `loot:threadsSync`).
  - Tidak mengubah `manifest.json`, `src/ui/library/library.js`, `src/ui/library/library.css`, `src/ui/popup/popup.js`, `index.html`, `src/background/capture.js`, `src/background/bookmarks.js`, `src/core/backup.js`, `src/core/trash.js`, `src/core/scan.js`, `src/platforms/instagram/instagram.js`, maupun `scripts/project.cjs`.

## Bukti akses (kajian tahap 1)

Semua tautan eksternal di bagian ini merujuk dokumentasi resmi yang ditelusuri pada **28 Desember 2026** (UTC+7).

### Yang didokumentasikan Instagram dan Meta

- **Aplikasi HP.** [Panduan Save](https://srt.facebook.com/help/instagram/1744643532522513/?cms_platform=android-app) menjelaskan Save di bawah post, menu opsi lalu Save untuk Reel, serta **Profil → Menu → Saved** untuk melihat kembali simpanan dan koleksi. [Carousel](https://srt.facebook.com/help/instagram/269314186824048/) adalah satu post berisi beberapa media. Video di dalamnya tidak otomatis menjadi Reel tersendiri.
- **Komputer.** [Versi komputer panduan Save](https://srt.facebook.com/help/instagram/1744643532522513/) menyatakan fitur tidak tersedia di komputer. Panduan HP di atas juga mencantumkan Instagram.com di bagian melihat simpanan, tanpa rincian langkah komputer yang dapat dikonfirmasi dari halaman tersebut. [Panduan mengelola koleksi](https://srt.facebook.com/help/instagram/1524436600950937/) mengarahkan pembaca ke aplikasi.
- **Koleksi.** Pengguna dapat [menambahkan post yang sudah disimpan](https://srt.facebook.com/help/instagram/274531543007118/?cms_platform=android-app) dan [memindahkan atau mengeluarkannya dari koleksi](https://srt.facebook.com/help/instagram/1524436600950937/?cms_platform=iphone-app). Simpanan pribadi hanya terlihat oleh pemiliknya. [Koleksi kolaboratif](https://about.fb.com/ja/news/2023/03/collaborativecollection/) juga bisa berisi pilihan anggota lain dan terkait percakapan.
- **Visibilitas post.** Hanya pengikut yang disetujui dapat melihat [post akun privat](https://srt.facebook.com/help/instagram/183881842314338/). Memasukkan post ke [koleksi bersama](https://srt.facebook.com/help/instagram/3129045784070725/?cms_platform=android-app) tidak memperluas akses. Post yang dihapus kreator ikut hilang dari koleksi tersebut. Kreator juga bisa [mengarsipkan post](https://srt.facebook.com/help/instagram/289302621183285/) sehingga tidak terlihat oleh pengikut.
- **Izin platform.** [Ketentuan Penggunaan Instagram, bagian 4.2](https://srt.facebook.com/help/instagram/581066165581870) membatasi akses atau pengumpulan informasi secara otomatis tanpa izin tegas Instagram, termasuk saat pengguna sudah masuk.

### Apa yang bisa dibaca lewat jalur resmi

| Jalur | Cakupan terdokumentasi | Implikasi untuk Loot |
| --- | --- | --- |
| Akun pribadi | [Instagram Platform](https://developers.facebook.com/documentation/instagram-platform) menjelaskan integrasi akun profesional. [API dengan Facebook Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login) secara eksplisit mengecualikan akun konsumen. | Kemampuan menyimpan lewat aplikasi tidak menjamin akses API ke Saved. |
| Akun profesional (Business atau Creator) | [Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login) dan [Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login) mendukung integrasi tanpa Halaman Facebook. Jalur Facebook Login memerlukan Halaman tertaut. [IG User Media](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media#get-media) membaca media yang diterbitkan akun. | Media milik akun berbeda dari post orang lain yang disimpan. Jangan meminta pengguna beralih akun demi Saved. |
| Statistik dan notifikasi | Metrik [Media Insights `saved`](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights) menghitung berapa kali suatu media disimpan. [Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks) dan [daftar peristiwanya](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-instagram) membahas aktivitas seperti komentar dan penyebutan. | Hitungan tidak mengidentifikasi penyimpan, daftar pilihannya, atau koleksi. Tidak ada peristiwa Save pribadi untuk konfirmasi. |
| Ekspor pengguna | [Pusat Akun](https://srt.facebook.com/help/instagram/181231772500920/) menyediakan ekspor ke perangkat dengan pilihan profil, jenis informasi, rentang tanggal, dan format. Layanan tujuan transfer memerlukan [proses dan persetujuan Meta](https://developers.facebook.com/docs/data-portability). | Tinjau hanya berkas pilihan pengguna di laptop. [Pilihan informasi unduhan](https://srt.facebook.com/help/instagram/6947552812036899/) bervariasi menurut versi ekspor, sehingga parser memvalidasi ketat tiap entri. |

**Batas kesimpulan.** Dalam referensi resmi di atas, belum ditemukan izin baca, operasi API, atau webhook resmi untuk daftar Saved pribadi beserta koleksinya. Karena itu jalur otomatis tetap ditunda dan rancangan Alur A (Save bawaan desktop) serta cek daftar otomatis tetap bersyarat.

## Rancangan jalur otomatis yang masih ditunda

Untuk kelak bila Meta menyediakan izin atau akses resmi yang sah:

- **Save bawaan di desktop (Alur A):** memerlukan aktivasi tab eksplisit lewat [`activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) dan [`scripting`](https://developer.chrome.com/docs/extensions/reference/api/scripting) dalam [lingkungan terisolasi](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts#work_in_isolated_worlds), pesan terpisah `instagramSaveBegin`/`instagramSaveConfirmed` yang terikat pada tab, dokumen, dan kunci target, serta bukti perubahan stabil Save → Unsave ditambah konfirmasi sukses baru. Unsave setelah penulisan tidak menghapus kartu lokal.
- **Cek daftar Saved terbaru (Alur B bersyarat):** memerlukan kontrak `{requestId, rows, fromTop, newestFirst, complete, empty}` dengan batas 50 baris, `head` + lima kunci `recent`, aturan waktu 24 jam, dan validasi akun yang sama sebelum menulis kartu. Jangan aktifkan selama urutan Save dan izin akses belum terverifikasi.

## Skenario QA yang ditunda

**Penting:** sesuai instruksi tahap ini, **tidak ada pengujian yang dijalankan** — termasuk `npm run check`, `node --check`, uji unit, uji browser/API, benchmark, maupun packaging ZIP. Seluruh skenario di bawah menunggu tahap QA gabungan.

### Simulasi dan uji unit untuk implementasi saat ini (`src/platforms/instagram/ig-sync.js` & `src/platforms/instagram/ig-sync-ui.js`)

| Skenario | Hasil yang diharapkan |
| --- | --- |
| Impor `saved_posts.json` sintetis (`saved_saved_media`) berisi post, Reel, carousel (`?img_index=1` & `3`), dan variasi `/reel/`–`/reels/`–`/p/` dengan kode sama | Duplikat slide/rute digabung ke satu kunci `ig:<shortcode>`. Kode berbeda tetap terpisah. Muncul di Koleksi dan popup. |
| Impor `saved_saved_collections` dengan baris header koleksi, waktu `Creation Time`/`Update Time`, dan entri kolaboratif (`Shared by` / `collaborative`) | Nama koleksi tidak masuk ke `author`, `title`, `group`, atau `topics`. Waktu koleksi tidak dianggap waktu Save. Entri kolaboratif dilewati. |
| Impor ulang file JSON yang sama | `0 baru`, semua kartu lama dihitung sebagai `dilewati (sudah ada)`. Catatan, tag, favorit, sematan, topik, `standalone`, `lastOpenedAt`, `sortAt` tetap utuh. |
| Kartu ada di Sampah, dihapus permanen, atau memiliki penanda `removedWeb:` | Tidak pernah dibangkitkan oleh impor JSON maupun impor tautan. |
| Tautan Web lama (`web:...`) dengan catatan/favorit/topik yang sama dengan permalink Instagram impor | Digabung ke `ig:...` lewat `planLinkUpgrades`, catatan dan preferensi tetap utuh, `bookmarkIds` dilepas pada kartu mandiri. Artikel offline tidak disentuh. |
| File `.zip`, cadangan Loot (`format: "loot"`), JSON rusak, > 16 MiB, > 10.000 baris, file kosong, atau tanpa permalink Instagram valid | Ditolak/dilaporkan dengan pesan Indonesia yang jelas, tanpa menulis kartu maupun mengubah `loot:igSync`. |
| Impor tautan pilihan (teks > 256 KiB, > 500 tautan, tautan profil/Story/`/share/`/asing, serta tempelan HTML dari halaman Saved) | Tautan tidak sah dihitung gagal. Tempelan HTML mengekstrak hanya permalink post/Reel/carousel sah secara pasif. |
| Dekode teks mojibake Latin-1 UTF-8 Meta dan lingkungan worker VM minimal tanpa `TextDecoder`/`DOMParser` | Karakter UTF-8 pulih di browser, tanpa error di VM minimal. |
| Pesan `igSyncImport`/`igSyncStatus` dari halaman non-`library.html` | Ditolak oleh `worker.js` dan `igSyncHandleMessage`. |
| Ekspor dan pemulihan cadangan Loot versi 1 setelah impor Instagram | Kartu Instagram valid di `backupItem`; kunci `loot:igSync` tidak ikut diekspor dan tidak menjadi kartu. |
| Regresi Facebook, Threads, Bookmark, Sampah, dan pencarian | Seluruh alur yang ada tetap berjalan tanpa bentrok nama global atau perubahan perilaku. |
| UI di mode terang/gelap dan layar sempit | Panel `#igSyncSection` terbaca, fokus keyboard rapi, teks dirender lewat `textContent` (bebas XSS). |

### Validasi perangkat dan akun nyata (hanya bila diizinkan kelak)

- Uji struktur aktual `saved_posts.json` dan `saved_collections.json` dari ekspor Pusat Akun berbahasa Indonesia dan Inggris pada akun pribadi dan profesional.
- Pastikan apakah variasi terbaru ekspor Meta menambahkan kunci lain di `string_map_data` atau mengubah format timestamp, serta pastikan pemisahan koleksi kolaboratif.
- Verifikasi alur salin-tempel dari halaman Saved Instagram web desktop pada browser Chrome dan Edge tanpa mengakses kredensial atau endpoint internal.
- Jika suatu saat jalur otomatis dipertimbangkan kembali, validasi ulang izin resmi Meta serta ketentuan platform terlebih dahulu.
