# TT-02 · TikTok Favorites di Loot

> Dokumen ini mencatat tahap impor TT-02 di versi 0.32.0. Lihat [TT-03](ARCHITECTURE.md#simpan-langsung-dari-browser) untuk Favorit di browser.

**Status** · Gelombang 3, branch `t3/tt-sync`. Tahap 1 (**impor ulang inkremental satu arah lokal** dari berkas JSON ekspor TikTok dan daftar tautan pilihan desktop) sudah diimplementasikan pada kode di branch ini. Penangkapan otomatis Favorite web dan sinkronisasi HP latar belakang **belum aktif**. Seluruh pengujian, verifikasi sintaks, dan integrasi gabungan ditunda sesuai instruksi pengguna. Semua sumber publik di bawah ditelusuri pada **28 Desember 2026**. Tidak ada akses akun nyata, kredensial, cookie, token, endpoint internal, atau panggilan API.

**Rekomendasi** · Gunakan **Pilih file JSON** untuk memindahkan daftar `Favorite Videos` / `Favourite Videos` dari **Unduh data Anda** secara lokal. Untuk beberapa tautan, gunakan **Tempel tautan**. Simpanan baru yang dikonfirmasi di browser ditangani terpisah.

## Implementasi tahap 1 (branch `t3/tt-sync`)

### Fitur aktual

- **Impor ulang inkremental JSON lokal (`ttSyncImport` mode `json`)** · Membaca berkas JSON pilihan pengguna secara lokal di memori (`library.html`), tanpa perlu mengunggah seluruh arsip ZIP dan tanpa mengirim data ke luar. Hanya mengekstrak satu bagian `Favorite Videos` / `Favourite Videos` (`FavoriteVideoList` / `FavouriteVideoList`) dengan allowlist jalur (kedalaman maksimal 2 melalui `All Data`, `Activity`, `Your Activity`, `Likes and Favorites` / `Likes and Favourites`) dan allowlist kolom ketat (`Link`/`Video landing page link`/`VideoLink`/`URL`/`PostLink`/`PhotoLink` dan `Date`/`DateFavorited`/`DateFavourited`/`SavedAt`).
- **Pemisahan ketat dari bagian lain** · Eksplisit mengabaikan `Like List`, `Liked Videos`, `ItemFavoriteList`, `Video Browsing History`, `Watch History`, `Share History`, `VideoList`, `Posts`, `Favorite Sounds/Effects/Hashtags`, `Shared Collection`, dan `Favorite Collection`. Berkas cadangan Loot ditolak dengan arahan memakai **Kelola → Impor**.
- **Pengenalan variasi tautan ber-ID terbukti di `src/platforms/tiktok/tiktok.js`** · Selain permalink `/@kreator/(video|photo)/<id>`, pembaca sekarang mengenali `tiktokv.com/share/(video|photo)/<id>/`, `tiktok.com/share/(video|photo)/<id>`, `tiktok.com/(?:@/)?(video|photo)/<id>`, dan `m.tiktok.com/v/<id>.html` (hanya HTTPS, tanpa kredensial/port, ID numerik 1–32 digit). Tautan pendek (`vm.tiktok.com`, `vt.tiktok.com`, `/t/…`), host tiruan, HTTP, profil, dan parameter query tidak diikuti otomatis dan tidak ditebak ID atau kreatornya.
- **Video, foto, waktu, dan deduplikasi** · URL `/video/` ditandai `video: {}` dan `/photo/` ditandai `hasImage: true`. Timestamp ketat `YYYY-MM-DD HH:MM:SS` / ISO (tanpa zona dianggap UTC) atau epoch Unix divalidasi kalender; format ambigu, sebelum `2016-01-01`, atau masa depan (`> now + 5 menit`) dianggap tanpa waktu tanpa membatalkan tautan yang sah. Duplikat dalam berkas dan antarkoleksi disatukan per `tt:<id>` (meningkatkan URL tanpa `@author` ke URL ber-`@author` bila jenis media sama dan tidak bertentangan). Kartu baru tanpa waktu diberi `sortAt` berurutan sesuai posisi dalam berkas/daftar.
- **Penulisan aman dan Sampah** · Berjalan di dalam antrean `serialize` milik `worker.js` melalui `parsePost(..., 'TikTok')`, `planLinkUpgrades(..., false)`, `previousWebRemoval`, `capturedItem`, dan `commitCaptures`. Kartu aktif mempertahankan `at`, `sortAt`, catatan, tag, topik, sematan, favorit lokal, `standalone`, `lastOpenedAt`, transkrip, dan media. Kartu `web:` lama tanpa `article` ditingkatkan ke `tt:<id>` dengan catatan utuh; kartu `web:` dengan `article` tetap utuh. Kartu di Sampah (30 hari) maupun penanda hapus permanen (`tt:` dan `removedWeb:`) **selalu dilewati**. Jika catatan gabungan melebihi 4.000 karakter atau penyimpanan gagal, seluruh impor dibatalkan tanpa mengubah koleksi. `bookmarkIds` dilepas saat ID sudah terkonfirmasi di impor Favorites.
- **Tindakan desktop eksplisit (`ttSyncImport` mode `links`)** · Bagian lipat **Impor tautan TikTok pilihan (desktop)** menerima satu tautan per baris (batas 256 KiB / 500 token tautan) untuk tautan yang disalin dari Favorites desktop atau dibagikan dari HP.
- **UI Indonesia dan status lokal** · Dipasang di **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → TikTok** dengan pratinjau sebelum impor JSON (jumlah video/foto unik, duplikat, tautan pendek, baris tak valid, tanpa waktu, serta tombol **Impor ke Koleksi** / **Batal**), dan pemisahan jelas antara yang bisa diimpor ulang dan yang belum disinkronkan otomatis. Status ringkas disimpan tanpa URL, ID, nama akun, atau nama berkas di `loot:ttSyncStatus`.
- **Izin minimal** · Tidak menambah izin atau `host_permissions` baru di `manifest.json`; hanya memakai `storage` yang sudah ada serta pembaca berkas lokal `<input type="file">`. Tidak ada alarm, auto-sync, tab otomatis, jaringan, scraping, atau pembacaan sesi.

### Cara memakai

1. **Dari berkas JSON TikTok (impor ulang inkremental):**
   - Minta ekspor dari aplikasi TikTok: **Profil → Menu → Pengaturan dan privasi → Akun → Unduh data Anda**, pilih format **JSON** dan kategori yang memuat Favorites.
   - Ekstrak berkas JSON yang memuat `Favorite Videos` / `Favourite Videos` (tidak perlu mengimpor seluruh ZIP).
   - Buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → TikTok**, klik **Pilih file JSON**, lalu pilih berkas JSON tersebut (maksimal 32 MiB, 10.000 baris, 5.000 ID unik per impor).
   - Periksa ringkasan pratinjau dan pastikan berkas berasal dari akun TikTok yang sama untuk profil ini, lalu klik **Impor ke Koleksi** (atau **Batal** untuk membatalkan tanpa perubahan).
   - Untuk pembaruan berikutnya, impor berkas JSON baru yang sama atau lebih baru; kartu lama dilewati tanpa duplikat dan catatan/tag/favorit tetap aman.
2. **Dari tautan pilihan desktop:**
   - Buka **Tempel tautan** di samping **Pilih file JSON**.
   - Tempel satu tautan lengkap TikTok per baris (maksimal 500 tautan per impor), lalu klik **Impor tautan**.
   - Untuk satu postingan saat menjelajah di desktop, klik kanan **Simpan halaman ke Loot** atau **Simpan tautan ke Loot**.

### Titik integrasi

| Berkas | Peran dan cakupan perubahan |
| --- | --- |
| `src/platforms/tiktok/tt-sync-parser.js` (baru) | Parser murni (`TT_SYNC_LIMITS`, `ttSyncParseExportJson`, `ttSyncParseLinkText`, `ttSyncParseDate`, `ttSyncIsShortLink`, `ttSyncTrimUrl`). Tidak ada efek samping atau akses jaringan. |
| `src/platforms/tiktok/tt-sync.js` (baru) | Handler worker (`handleTtSyncMessage`) untuk aksi `ttSyncImport` dan `ttSyncStatus`, validasi pengirim `library.html` frame utama, deduplikasi, perlindungan Sampah, penggabungan kartu aktif aman, serta penulisan `loot:ttSyncStatus`. |
| `src/platforms/tiktok/tt-sync-ui.js` (baru) | Modul UI IIFE tanpa polusi global yang menyisipkan `#ttSyncSection` tepat setelah `#bookmarkStatus` di `#settingsDialog` beserta gaya terisolasi `#ttSyncStyles`. Seluruh teks dirender lewat `textContent`. |
| `src/platforms/tiktok/tiktok.js` | Memperluas `tikTokPost` untuk variasi URL ber-ID terbukti (`tiktokv.com/share/`, `tiktok.com/share/`, `tiktok.com/(?:@/)?(video|photo)/`, `m.tiktok.com/v/<id>.html`). Guard DOM di `readTikTok` diperketat agar hanya berjalan bila `author` tersedia. |
| `worker.js` | Menambahkan hook `handleTtSyncMessage(message, sender)` di `handle()` tepat sebelum `throw Error('Aksi tidak dikenal.')`, serta `importScripts('src/platforms/tiktok/tt-sync-parser.js')` dan `importScripts('src/platforms/tiktok/tt-sync.js')`. |
| `library.html` | Memuat `src/platforms/tiktok/tt-sync-parser.js` dan `src/platforms/tiktok/tt-sync-ui.js` setelah `src/ui/library/image-import.js`. |

### Batasan tahap 1

- **Tidak ada sinkronisasi otomatis / penangkapan tombol Favorite** · Tombol Favorite bawaan di web TikTok, sinkronisasi HP latar belakang, alarm berkala, dan pembacaan daftar DOM web belum diimplementasikan karena batas akses dan sinyal konfirmasi resmi belum tervalidasi.
- **Nama folder koleksi tidak tersedia** · Ekspor JSON resmi TikTok yang terdokumentasi tidak menyertakan nama folder koleksi maupun keanggotaan per koleksi; semua entri masuk sebagai satu daftar datar `TikTok`.
- **Tautan pendek tidak diikuti** · `vm.tiktok.com`, `vt.tiktok.com`, dan `/t/…` dilewati dan dihitung pada status agar tidak melakukan permintaan jaringan atau menebak ID. Buka postingan di browser lalu salin permalink lengkapnya.
- **Metadata minimal pada URL ekspor** · URL seperti `tiktokv.com/share/video/<id>/` tidak membawa nama kreator, caption, durasi, atau thumbnail. Jika URL lengkap ber-`@kreator` diimpor kemudian, Loot melengkapi `author` dan URL kanonis tanpa menimpa caption/catatan.
- **Kartu terhapus tetap terkunci** · Impor berkas maupun daftar tautan selalu melewati kartu di Sampah dan penanda hapus permanen; gunakan **Pulihkan** di Sampah atau klik kanan **Simpan halaman ke Loot** bila memang ingin menyimpan ulang.
- **Tanpa verifikasi identitas akun otomatis** · Satu profil browser dianggap milik satu akun TikTok; berkas ekspor tidak membuktikan pemilik akun sehingga pengguna perlu memastikannya di langkah pratinjau.
- **Pengujian dan pemaketan ditunda** · Belum ada unit test, `node --check`, `npm run check`, smoke test browser, maupun pengujian akun nyata yang dijalankan pada branch ini.

### Skenario QA tambahan untuk tahap gabungan (belum dijalankan)

- Ekspor sintetis dengan struktur `Activity`, `Your Activity`, dan `All Data → Likes and Favourites → Favourite Videos` yang memuat `FavoriteVideoList` serta bagian pengecoh `Like List` (`ItemFavoriteList`) dan `Video Browsing History`.
- Impor berkas dengan variasi `tiktokv.com/share/video/<id>/`, `tiktokv.com/share/photo/<id>/`, `tiktok.com/share/video/<id>`, `m.tiktok.com/v/<id>.html`, dan `/@kreator/(video|photo)/<id>`, ditambah tautan pendek `vm/vt/t` dan URL palsu.
- Impor berkas cadangan Loot (harus ditolak), JSON rusak/terpotong, berkas 0 byte, batas 32 MiB / 10.000 baris / 5.000 ID unik, bagian kosong `{}`/`[]`/`null`, dan pembatalan di pratinjau (nol perubahan koleksi).
- Impor ulang berkas yang sama (0 baru, semua dilewati), peningkatan `web:` tanpa `article` ke `tt:<id>` sambil mempertahankan catatan/tag/favorit, perlindungan `web:` ber-`article`, penolakan bangkitkan kartu di Sampah dan `removedWeb:`, pelepasan `bookmarkIds`, dan batas catatan gabungan 4.000 karakter.
- Konflik jenis media (`video` vs `photo`) dan konflik `author` pada ID sama; peningkatan aman URL tanpa `@author` ke URL ber-`@author`.
- Impor tautan pilihan desktop (satu per baris, duplikat, batas 500 token, baris tanpa URL, tautan pendek saja), tampilan di popup & Koleksi (termasuk filter `TikTok`, `Video`, dan `Gambar`), serta isolasi `loot:ttSyncStatus` dari cadangan versi 1 dan kartu.
- Validasi pengirim pesan (`ttSyncImport` / `ttSyncStatus` dari halaman non-`library.html` atau subframe harus ditolak), kegagalan kuota penyimpanan saat commit, dan kompatibilitas skrip bersama dengan Facebook, Threads, serta platform Gelombang 2.

---

## Kajian akses awal (referensi rancangan)

## Apa yang dihitung sebagai simpanan

| Tindakan | Makna untuk Loot |
| --- | --- |
| Pengguna menambahkan satu postingan lewat Favorite bawaan di web | Kandidat alur A. Pastikan aksi pengguna mengubah status Favorite dari nonaktif ke aktif pada postingan yang sama. |
| Pengguna memfavoritkan di aplikasi HP | Kandidat alur B. Laptop memerlukan sumber terpisah yang memuat simpanan akun itu. Asal perangkat tiap entri belum diketahui. |
| Pengguna mengatur koleksi di HP atau web | Nama folder dan posisi di dalamnya tidak menentukan identitas atau waktu Favorite. Pindah, ganti nama, salin antarkoleksi, keluar dari koleksi, dan hapus folder menghasilkan nol kartu baru. |
| Like, menonton, membagikan, atau mengunduh media | Abaikan. TikTok membedakan [Favorite dan Like](https://newsroom.tiktok.com/discover?lang=en). [Simpan video atau foto ke perangkat](https://support.tiktok.com/id/using-tiktok/exploring-videos/video-downloads?lang=id) bergantung pada izin unduh kreator. |
| Bintang browser atau Ctrl+D | [Bookmark browser](../src/background/bookmarks.js) dapat menghasilkan kartu TikTok sendiri. Peristiwa ini tidak membuktikan Favorite dan tidak memajukan posisi daftar. |
| Favorit di Koleksi Loot | `favorite` adalah pilihan lokal pengguna. Jangan mengisinya dari TikTok atau mengubahnya saat Favorite dibatalkan. |

## Bukti publik dan batas akses

### Antarmuka dan privasi

TikTok [mengumumkan Collections untuk desktop](https://newsroom.tiktok.com/new-features-bring-tiktok-magic-to-desktop?lang=en) pada 27 Februari 2025 untuk mengelompokkan video favorit. [Shared Collection](https://newsroom.tiktok.com/new-ways-for-friends-and-families-to-discover-share-and-connect-on-tiktok?lang=en) memungkinkan dua pengguna yang saling mengikuti mengelola koleksi bersama setelah undangan diterima. Koleksi bisa dibagikan ke komunitas. Karena orang lain dapat menambah isinya, keluarkan koleksi bersama dan publik dari sumber impor. Postingan yang sama tetap layak bila ada bukti Favorite pribadi yang terpisah.

[Photo Mode](https://newsroom.tiktok.com/editing-tools?lang=en) mendukung beberapa foto dan deskripsi dalam satu postingan. Dokumentasi desktop di atas tidak menjamin tombol, pesan sukses, URL daftar, urutan, atau cakupan foto yang sama di setiap akun dan wilayah. Belum ada bukti bahwa semua Favorite dari HP muncul di web, termasuk yang belum dimasukkan ke folder.

[Privasi akun dan video](https://newsroom.tiktok.com/post-7-controlling-what-people-see-on-your-profile?lang=en) membatasi siapa yang bisa melihat konten. Akun privat mengendalikan penerimaan pengikut dan video khusus pemilik tetap terbatas pada pemiliknya. Menemukan tautan dalam daftar tidak membuktikan akses saat dibuka kembali.

**Batas untuk kedua alur web** · Izin ekstensi dan persetujuan pengguna saja belum membuktikan bahwa TikTok mengizinkan pembacaan otomatis. Sebagai contoh, [ketentuan AS bagian 3.4](https://t.tiktok.com/legal/page/us/terms-of-service/en) mensyaratkan persetujuan tertulis untuk ekstraksi otomatis. Periksa ketentuan yang berlaku di wilayah sasaran dan izin untuk masing-masing alur, termasuk saat pengguna memulai pembacaan. Cakupan izin di Indonesia belum dipastikan. Biarkan pembaca web nonaktif selama dasar akses belum jelas.

### API dan ekspor resmi

| Sumber | Cakupan terdokumentasi dan implikasinya |
| --- | --- |
| [Display API](https://developers.tiktok.com/docs/en/display-api-overview) | [List Videos](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-list) mengurutkan unggahan publik pengguna menurut waktu pembuatan. [Query Videos](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query) memeriksa kepemilikan video. Keduanya tidak menyediakan daftar Favorite pribadi. |
| [Research API](https://developers.tiktok.com/docs/en/research-api-codebook) dan [webhook](https://developers.tiktok.com/docs/en/webhooks-events) | Akses riset ditujukan bagi peneliti yang memenuhi syarat untuk data publik. `favorites_count` menghitung Favorite yang diterima video. Daftar Like berbeda. Tidak ditemukan peristiwa tambah atau batal Favorite di katalog webhook. `portability.download.ready` menandakan kesiapan ekspor. |
| [Data Portability API](https://developers.tiktok.com/products/data-portability-api) | Pengembang yang memenuhi syarat dapat mendaftar secara global. Data hanya tersedia untuk pengguna Kawasan Ekonomi Eropa (EEA) dan Britania Raya, sehingga akun di Indonesia tidak tercakup. Diperlukan aplikasi terdaftar, peninjauan privasi dan keamanan, [persetujuan terpisah untuk akses data dan Login Kit](https://developers.tiktok.com/docs/en/data-portability-api-application-guidelines), serta persetujuan pengguna. [Pedoman peninjauan aplikasi](https://developers.tiktok.com/docs/en/app-review-guidelines) mengecualikan penggunaan pribadi seperti [Loot saat ini](../PRODUCT.md). |
| [Skema Data Types, diperbarui 16 Desember 2026](https://developers.tiktok.com/docs/en/data-portability-data-types) | Di `All Data → Likes and Favourites → Favourite Videos` hanya tercantum `Date` dan `Video landing page link`. `Like List`, suara, efek dan tagar terpisah. Tabel `Activity` tidak mencantumkan `Favourite Videos`. Bagian dapat kosong atau hilang sesuai data dan ketersediaan fitur. |
| [Kategori permintaan](https://developers.tiktok.com/docs/en/data-portability-api-add-data-request) dan [siklus transfer](https://developers.tiktok.com/docs/en/data-portability-api-get-started) | Tidak ada izin khusus Favorites dalam [daftar izin](https://developers.tiktok.com/docs/en/tiktok-api-scopes). Kategori yang mendokumentasikannya, `all_data`, memerlukan `portability.all.single` atau `portability.all.ongoing` dan juga mencakup data sensitif seperti pesan. Permintaan berulang menghasilkan seluruh data sesuai izin. Jangan meminta akses seluas ini atau menganggap `portability.activity.single` cukup. |
| [Unduh data Anda](https://newsroom.tiktok.com/tiktoks-compliance-with-the-dma?lang=en-150) | TikTok menjelaskan unduhan mandiri untuk akun pribadi dan bisnis serta peluncuran pilihan kategori di EEA. [Panduan permintaan data](https://support.tiktok.com/de/account-and-privacy/personalized-ads-and-data/requesting-your-data?lang=fr) (teks terindeks berbahasa Jerman) menjelaskan pilihan informasi dan format, pembatalan, persiapan beberapa hari, serta masa unduh hingga empat hari. Sebagian kategori bisa tertinggal 24–48 jam. Data tertentu bisa dikecualikan demi privasi orang lain. |

**Yang belum diketahui** · Skema API tidak menjamin struktur unduhan mandiri. Belum ada jaminan format permalink, arti dan zona waktu `Date`, urutan, kelengkapan, riwayat pembatalan, nama atau anggota koleksi, maupun entri foto di `Favourite Videos`. Tidak ada kolom khusus kreator, caption, atau gambar pada baris itu. Tautan unduh MP4/JPG dan `Number of Collections` untuk foto di tabel `Posts` terkait unggahan pemilik akun. Jangan menggunakannya untuk merekonstruksi koleksi favorit. Periksa pilihan ekspor pada tiap wilayah dan jenis akun sebelum menawarkan impor.

## Rancangan untuk pengembang

**Titik awal di repositori** · [Manifest](../manifest.json) sudah memuat `storage`, `activeTab`, `scripting` dan izin host HTTP/HTTPS. Skrip konten permanen hanya berjalan di Facebook dan Threads. [Worker](../worker.js) membatasi `savePost` dan `syncNow` ke dua platform itu. Pertahankan batas tersebut. [Integrasi sumber](ARCHITECTURE.md#integrasi-gelombang-2--belum-dirilis) saat ini mengenali tautan TikTok lewat klik kanan dan bookmark serta menampilkannya di popup dan Koleksi.

**Usulan satu arah, TikTok ke Loot** · Gunakan satu akun TikTok per profil browser sesuai [roadmap](../ROADMAP.md). Koleksi lokal belum memisahkan akun. Batalkan proses bila akun berubah atau pemilik daftar web tidak dapat dipastikan. Tanpa identitas akun yang disimpan, Loot tidak dapat mendeteksi semua pergantian antarpengecekan. Arahkan penggunaan akun lain ke profil terpisah. Jangan menyimpan identitas pemilik daftar, nama folder, isi pesan, HTML, atau arsip mentah. Jangan mengirim perubahan ke TikTok, mengambil cookie, kredensial, token atau sesi, membaca endpoint internal, atau membuka, mengalihkan dan menutup tab secara otomatis.

### Alur A · Favorite bawaan di desktop

1. **Aktifkan sekali untuk dokumen saat ini** melalui popup Loot jika akses diizinkan. Gunakan [`activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) dan [`scripting`](https://developer.chrome.com/docs/extensions/reference/api/scripting) di lingkungan terisolasi, hanya bingkai utama tab biasa `https://www.tiktok.com/*`. Mulai dari halaman detail. Muat [src/platforms/tiktok/tiktok.js](../src/platforms/tiktok/tiktok.js) sebelum pengamat khusus. Klik di situs saja tidak memberikan `activeTab`. Pengamatan lintas dokumen memerlukan keputusan terpisah. Jangan minta izin baru atau perluas skrip permanen.
2. **Catat awal aksi** saat pengguna mengaktifkan kontrol Favorite yang belum aktif lewat klik atau papan ketik. Worker menerbitkan `requestId` sekali pakai yang terikat ke tab, dokumen, permalink, `tt:<id>` dan waktu mulai. Alamat detail dan target kontrol harus cocok. Abaikan label saja, ikon, warna, perubahan angka, keadaan aktif sejak halaman dimuat, klik buatan, rekomendasi dan komentar.
3. **Tunggu hasil TikTok** sampai status berubah ke aktif dan bertahan sesudah antarmuka selesai diperbarui, disertai konfirmasi sukses TikTok yang bisa dikaitkan ke aksi dan ID yang sama. Perubahan sementara sebelum respons, pesan umum dan pemilih koleksi belum cukup. Jika pemilih wajib, tunggu penyelesaian. Menutup pemilih opsional sesudah Favorite terkonfirmasi tidak membatalkan simpanan. Belum ada selektor atau sinyal yang tervalidasi.
4. **Batalkan** bila status kembali seperti semula sebelum konfirmasi, pengguna membatalkan langkah wajib, login diminta, jaringan gagal, tujuan berubah, izin dicabut, bukti bertentangan atau tenggat habis. Buang kandidat dan putuskan pengamat saat meninggalkan dokumen. Lepas Favorite setelah sukses tidak menghapus kartu.
5. **Tulis sekali** lewat pesan khusus usulan `ttFavoriteConfirmed`. Worker memeriksa [pengirim](https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender), `frameId === 0`, URL, tab, `documentId`, masa berlaku dan kecocokan permintaan aktif. Tolak pengulangan atau dokumen yang sudah berganti. Tampilkan keberhasilan Loot hanya setelah penulisan lokal selesai. Jangan meminta konfirmasi kedua atau mengubah penanda daftar HP.

### Alur B · Favorite dari aplikasi HP dibaca di laptop

**Pilihan utama, impor berkas lokal.** Pengguna memfavoritkan postingan di aplikasi. Dari [Profil → Menu → Pengaturan dan privasi → Akun → Unduh data Anda](https://support.tiktok.com/en/account-and-privacy/personalized-ads-and-data/requesting-your-data), pengguna memilih kategori terkecil yang memuat Favorites dan format JSON bila tersedia. Setelah TikTok menyiapkan unduhan, pengguna membawa berkas miliknya sendiri ke laptop. Untuk jalur ini cukup gunakan pemilih berkas lokal dan `storage`. Loot tidak memerlukan login TikTok di laptop, akses situs, atau izin `downloads`.

- Usulkan **Impor Favorit TikTok** di Koleksi, terpisah dari **Pulihkan cadangan**. Terima hanya berkas JSON dengan struktur Favorites pribadi yang sudah divalidasi. Utamakan bagian terpisah dengan penanda kategori yang jelas. Jika hanya tersedia arsip lengkap campuran dan bagian tersebut tidak bisa dipisahkan dengan aman, hentikan. Jangan minta unggahan arsip ke layanan lain.
- Batasi ukuran dan jumlah baris sebelum menulis. Cocokkan jalur kategori dan tipe kolom secara ketat. Jangan mencari semua URL secara rekursif atau mengenali kategori hanya dari pasangan tanggal dan tautan, karena Like juga memiliki kedua kolom itu. Baca di memori, kirim hanya kandidat minimal dari `library.html` ke worker, lalu buang data sementara.
- Pratinjau jumlah yang dikenali, baru, ganda, terhapus dan tidak terbaca. Pengguna memastikan berkas berasal dari akun yang benar karena Loot tidak dapat memverifikasinya dari tautan kreator. Impor hanya pilihan eksplisit, termasuk untuk riwayat lama. Pembatalan sebelum penulisan, format asing atau bagian yang hilang menghasilkan nol perubahan. Jika hari terakhir belum masuk, tawarkan unduhan baru nanti. Jangan jadwalkan permintaan ulang.

**Pilihan bersyarat, baca daftar yang terbuka.** Jika akses telah diizinkan dan urutannya tervalidasi, pengguna membuka sendiri Favorites pribadi akun yang sama di laptop lalu memilih **Cek Favorit TikTok** di popup. Gunakan izin sementara seperti alur A untuk satu pembacaan. Cocokkan lagi dokumen, akun, dan tampilan sebelum menulis. Baca hanya baris pada daftar utama yang terlihat dari awal. Keluarkan tab Like, riwayat tonton, folder, rekomendasi, dan hasil pencarian. Jangan menggulir otomatis, masuk ke akun, memanggil pembaca latar belakang Facebook/Threads atau membuka tab cadangan.

**Jika akses gagal** · Untuk daftar tidak tersedia, login kedaluwarsa, verifikasi manusia, pembatasan usia/wilayah atau izin ditolak, hentikan dan pertahankan posisi terakhir. Tampilkan “Daftar Favorit belum bisa dibaca. Buka postingan lalu pilih Simpan halaman ke Loot.” Alternatif dari HP adalah membagikan tautan sendiri ke laptop, lalu memakai **Simpan tautan ke Loot**. Keduanya tetap tersedia tanpa integrasi Favorites. Tidak ada janji pembaruan seketika atau pengiriman otomatis dari HP.

## Kontrak data bersama

### Dari tautan ke kartu

Gunakan `readTikTok(href, root)` dari [src/platforms/tiktok/tiktok.js](../src/platforms/tiktok/tiktok.js). Berikan elemen postingan sasaran atau dokumen detail yang cocok. Untuk berkas, panggil tanpa DOM. Teruskan hanya `{ href, title?, savedAt? }` per kandidat, beserta konteks permintaan terpisah. Worker menghitung ulang identitas dengan `parsePost(href, 'TikTok')` dari [src/core/scan.js](../src/core/scan.js). Jangan menerima kunci, sumber, status penghapusan, preferensi atau metadata pribadi dari halaman maupun berkas.

| Masukan | Hasil |
| --- | --- |
| `https://m.tiktok.com/@contoh/video/9007199254740993?lang=id` | `source: 'TikTok'`, `key: 'tt:9007199254740993'`, `author: '@contoh'`, URL di `www.tiktok.com` tanpa parameter atau fragmen. Pertahankan ID sebagai teks agar digit tidak berubah. |
| `https://www.tiktok.com/@contoh/photo/42?slide=2` | `tt:42` untuk semua slide. Jalur `/photo/` memberi jenis foto dan `/video/` memberi jenis video. Pembaca tidak menghasilkan berkas media, durasi atau gambar pratinjau. |
| `vm.tiktok.com`, `vt.tiktok.com`, `/t/…`, URL berbagi tanpa kreator, ID saja, profil, atau host tiruan | Tidak memenuhi kontrak permalink. Lewati dalam impor dan laporkan jumlahnya. Jalur eksplisit klik kanan tetap dapat menyimpan URL Web yang valid. Jangan mengikuti pengalihan otomatis, menebak kreator, mengambil ID dari parameter, atau menyatukan tautan pendek tanpa bukti. Pengguna bisa membuka sendiri halaman akhir lalu menyimpan permalink. |

Pembaca menerima HTTPS pada `tiktok.com`, `www.tiktok.com` atau `m.tiktok.com` dengan pola `/@kreator/(video|photo)/<id>`. Gunakan `capturedItem` dari [src/background/capture.js](../src/background/capture.js) untuk kartu baru. `title` boleh berasal dari satu caption terkait atau deskripsi detail yang cocok. Bila kosong gunakan URL kanonis sebagai teks pengganti. Jangan mengambil teks tetangga atau menyimpan URL CDN sementara. Tampilkan teks lewat `textContent`. Jika pratinjau lokal kelak ditambahkan, validasi dengan `isThumbnail`.

Jika sumber menandai postingan privat yang sudah tak dapat diakses, dihapus, diblokir atau tanpa tautan yang sah, lewati. Untuk tautan sah dari ekspor tanpa informasi ketersediaan, hanya impor referensi pilihan pengguna. Jangan menguji akses dengan membuka tautan. Pertahankan kartu lama meski konten menghilang. Jelaskan bahwa permalink dan teks tersimpan bisa tetap terlihat di profil lokal dan cadangan setelah akses situs berakhir.

### Posisi terakhir dan urutan

**Pisahkan tiga masukan.** Aksi desktop tidak menggeser posisi daftar. Berkas adalah impor pilihan pengguna yang bisa terlambat atau tidak lengkap. Baca ulang seluruh bagian yang dipilih dan deduplikasi pada setiap impor, tanpa batas berdasarkan tanggal unduhan, baris terakhir, atau `head` web. Pengecekan daftar web saja memakai penanda berikut, mengikuti [aturan sinkronisasi Loot](ARCHITECTURE.md#aturan-sinkronisasi) dan pola [src/background/startup.js](../src/background/startup.js).

1. Simpan `{ head, recent, checkedAt }` pada kunci usulan `loot:tiktokSync` di `chrome.storage.local`, terpisah dari preferensi aktivasi. `head` adalah kunci pertama dan `recent` maksimal lima kunci unik teratas dari pemeriksaan yang berhasil. Jangan simpan nama akun atau URL di sana. Simpan ID permintaan aktif dan tenggat hanya di `chrome.storage.session`. Tolak hasil usang dan batasi satu pemeriksaan sekaligus.
2. Pastikan daftar pribadi berurutan dari Favorite terbaru, mulai di atas tanpa celah sampai batas yang dicari. Ambil maksimal `savedLimit` (saat ini 50). Hilangkan duplikasi menurut `tt:<id>` dengan mempertahankan kemunculan pertama. Tentukan batas **sebelum** menulis atau membuang kartu yang sudah ada. Cari `head` lama dahulu, lalu kecocokan pertama di `recent` bila urutan patokan yang tersisa konsisten. Jangan berhenti di sembarang kartu PC atau bookmark.
3. Pada cek pertama tanpa patokan, tetapkan posisi awal dari bagian atas yang valid. Impor hanya item dengan waktu Favorite yang terbukti dalam 24 jam terakhir. Jelaskan bahwa item lama tanpa tanggal perlu dipilih lewat jalur manual. Pada cek berikutnya, ambil baris sebelum patokan. Baris tanpa waktu boleh masuk hanya di rentang ini. Untuk waktu yang diketahui, gunakan `now - 24 jam ≤ savedAt ≤ now`. Tolak waktu rusak atau masa depan. Waktu unggah, pemindahan folder dan pembuatan berkas tidak sah sebagai `savedAt`.
4. Bila patokan lama tak ditemukan, daftar terpotong sebelum batas, ada celah, atau urutannya berubah, jangan majukan penanda atau menebak usia dari posisi. Jika sumber dan akun tetap pasti, hanya waktu Favorite eksplisit yang memenuhi jendela tadi boleh dipakai. Laporkan hasil parsial. Bedakan daftar kosong terkonfirmasi dari halaman belum termuat. Keduanya mempertahankan penanda lama sampai pengguna memilih menetapkan posisi awal baru.
5. Untuk kartu baru gunakan `at` dari waktu Favorite yang tepercaya atau waktu masuk lokal. Jika sebagian waktu hilang pada daftar terurut, gunakan `sortAt = now - indeks` dalam milidetik untuk kelompok baru. Pada berkas, pakai tanggal hanya setelah makna dan zona waktunya terkonfirmasi. Bila tidak, pertahankan urutan berkas sebagai urutan impor dan sebutkan keterbatasannya. Jangan menaikkan kartu lama saat impor ulang.

**Contoh sintetis** · Penanda terakhir A. Pengguna menyimpan B di HP lalu C di desktop. Daftar menampilkan C, B, A, D. C sudah ada, B masuk sekali, A menjadi batas, D tetap di luar. Sesudah penulisan berhasil `head` menjadi C. Cek ulang menambah nol kartu.

### Penulisan, duplikasi dan Sampah

- Gunakan antrean `serialize` di [worker.js](../worker.js). Baca ulang kartu, alias, penanda dan status pembatalan tepat sebelum menulis. Kelompokkan berdasarkan `tt:<id>`, termasuk saat jalur masuk, parameter, slide atau nama kreator berubah. Jika jenis atau kreator bertentangan tanpa bukti pergantian, tahan pembaruan metadata. Jangan membuat kunci kedua atau menyatukan ID berbeda dari caption serupa.
- Untuk [alias Web](../src/background/capture.js), gunakan `planLinkUpgrades` pada salinan data dengan target terbatas dan `explicit = false` untuk impor. Gunakan `combineCaptures` dan `commitCaptures` agar salinan asli tetap aman saat penggabungan gagal. Pertahankan artikel offline yang terikat URL serta kutipan dan gambar mandiri. Batalkan sebelum menulis bila gabungan catatan melampaui 4.000 karakter.
- Pada kartu aktif, pertahankan `at` awal, `sortAt`, catatan, sematan, `favorite`, `standalone`, topik termasuk `[]`, waktu buka, transkrip dan media lama. Hanya isi metadata yang kosong atau masih berupa URL. Untuk Favorite pribadi yang benar-benar tersimpan, lepaskan `bookmarkIds` seperti simpan mandiri agar pemindahan bookmark tidak ikut memindahkan kartu. Jangan mengubah bookmark browser.
- Periksa [Sampah](../src/core/trash.js) di kunci TikTok dan aliasnya, termasuk `removedAt` dan `trash` selama 30 hari. Setelah kedaluwarsa atau hapus permanen, hormati `{ removed: true, removedAt }` dan `removedWeb:<hash>`. Gunakan `previousWebRemoval` untuk URL masukan dan kanonis sebelum membuang variasi URL. Hash URL lain yang tidak tersedia tidak dapat dicocokkan dari ID saja.
- Selalu lewati entri terhapus saat impor berkas. Pada alur A, syarat usulan untuk simpan ulang ialah aksi tambah terkonfirmasi yang **dimulai** sesudah `removedAt`. Konfirmasi yang terlambat dari aksi lama tidak cukup. Pada daftar web alur B, syaratnya `savedAt` terbukti lebih baru dari `removedAt` dan masih dalam 24 jam. Posisi, pemindahan folder dan waktu impor tidak cukup. Jika ragu, arahkan ke **Pulihkan** atau simpan eksplisit. Pertahankan data pribadi dari `trash` yang masih berlaku untuk ID yang sama. Jangan memulihkan isi dari penanda permanen.
- Majukan posisi hanya setelah seluruh penulisan berhasil. Jika kuota habis atau worker terhenti, pertahankan posisi lama dan deduplikasi saat pengguna mencoba lagi. Laporkan jumlah akhir, tanpa URL atau isi postingan di log. **Hapus semua** harus membatalkan pekerjaan TikTok dan menolak hasil terlambat sambil mempertahankan penanda dan preferensi. Status `loot:` tidak masuk kartu, Rekap atau [cadangan versi 1](../src/core/backup.js). Jangan mengubah pengaturan OCR, pengenalan objek, pencarian, tampilan atau jadwal platform lain.

## Keputusan sebelum implementasi

1. **Format impor.** Apakah unduhan mandiri menyediakan bagian pribadi yang dapat dikenali tanpa membuka data lain, termasuk di Indonesia? Tetapkan struktur yang diterima, batas ukuran dan jumlah entri berdasarkan contoh sintetis yang mewakili format terkonfirmasi. Bila tautannya selalu pendek atau tanpa kreator, pertahankan jalur manual.
2. **Akses web.** Tentukan wilayah dan bukti izin TikTok untuk pengamatan satu aksi serta pembacaan daftar secara terpisah. Tentukan apakah aktivasi per dokumen cukup. Jangan menyalakan akses tetap hanya demi kemudahan.
3. **Cakupan.** Putuskan per jenis konten apakah identitas, konfirmasi dan urutan cukup kuat. Mulai hanya dengan jenis yang lolos. Tunda pemetaan folder dan koleksi bersama. Bila daftar ternyata diurutkan berdasarkan perubahan folder, nonaktifkan impor berdasarkan posisi.
4. **Pemulihan.** Sepakati cara menetapkan ulang posisi saat semua patokan hilang, serta apakah simpan ulang yang terbukti boleh mengaktifkan kembali kartu di Sampah. Sampai diputuskan, lewati kasus meragukan dan pertahankan data lama.

## Skenario QA berikutnya · belum dijalankan

### Simulasi lokal dengan data sintetis

| Skenario | Hasil yang diharapkan |
| --- | --- |
| Video ber-ID panjang, foto tiga slide, kartu tetangga, rekomendasi dan dua ID bercaption sama | Satu kartu per ID, semua digit utuh, hanya caption sasaran. URL pendek, host palsu dan ID tanpa permalink menghasilkan nol kartu TikTok. |
| Klik dan papan ketik, konfirmasi ganda, keadaan aktif awal, Like, pemilih wajib dibatalkan, perubahan sementara lalu gagal, tab berpindah dokumen atau pesan dari iframe | Tepat satu kartu untuk tambah yang terkonfirmasi. Nol untuk aksi lain. Lepas Favorite sesudah sukses mempertahankan kartu. |
| Berkas berisi bagian Like dengan kolom serupa, struktur asing, tanggal ambigu, entri foto yang sah, duplikat, berkas terpotong, impor dibatalkan, ekspor terlambat | Hanya bagian dan baris pilihan yang sah masuk. Impor ulang dapat menemukan entri terlambat tanpa menggeser `head`. Berkas tak valid atau pembatalan tidak mengubah koleksi. |
| Cek pertama tanpa tanggal, lalu urutan C, B, A, D dengan patokan A. Ulangi, hilangkan patokan utama, uji batas 50, urutan berubah, daftar kosong dan tanggal di luar 24 jam | Awalnya hanya posisi tercatat. Saat C sudah ada, hanya B yang baru. Cek ulang nol tambahan. Gunakan patokan cadangan yang konsisten. Pembacaan parsial mempertahankan posisi. |
| Pindah dua koleksi, kontribusi teman, bookmark dan kartu Web lama, alias Sampah, hapus permanen, simpan ulang, ekspor/pulihkan | Perubahan folder tidak mengubah urutan atau favorit lokal. Penanda dihormati, catatan dan transkrip tetap utuh. Artikel offline tetap terikat URL. |
| Izin dicabut, kuota penuh, worker berhenti, **Hapus semua** saat pembacaan, dua profil, aksi Facebook dan Threads bersamaan | Hasil usang ditolak, posisi dan preferensi aman, profil terpisah, tidak ada tab otomatis atau perubahan pengenal aksi platform lain. |

### Perangkat dan akun uji berizin

Setelah izin yang relevan jelas, catat terpisah hasil untuk wilayah, bahasa, jenis akun dan jenis konten. Bandingkan Favorite di HP, daftar utama web, dan bagian unduhan setelah jeda pemrosesan. Periksa video, foto, item tanpa folder, pemindahan, pembatalan, penyimpanan ulang, akses privat yang dicabut dan akun berganti. Pastikan status akhir dapat dibedakan dari perubahan sementara serta urutan tetap mengikuti waktu Favorite. Catat hanya hasil dan jumlah agregat. Jangan masukkan arsip, tangkapan layar pribadi atau informasi akun ke repo.

Jika bukti izin, identitas item, pemilik daftar atau konfirmasi tidak memadai, pertahankan jalur manual untuk kasus itu.
