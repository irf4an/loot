# YT-02 · Watch Later dan playlist YouTube

> Dokumen ini mencatat tahap impor YT-02 di versi 0.32.0. Lihat [YT-03](ARCHITECTURE.md#simpan-langsung-dari-browser) untuk Tonton nanti di browser.

**Status** — Implementasi YT-02 tersedia di branch tugas `t3/yt-sync` (lanjutan dari kajian akses `52fe784` di atas `7dbc03f`). **Belum diuji, belum digabung ke `main`, dan belum dirilis.** Seluruh pengujian, percobaan browser/API, akses akun nyata, dan pembuatan paket ditunda sesuai instruksi. Dokumentasi resmi yang dirujuk di bawah diakses **28 Desember 2026** (WIB).

**Ringkasan implementasi** — Ekstensi sekarang menyediakan dua jalur impor satu arah yang bisa dipakai langsung dari **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → YouTube**:

1. **Impor CSV Google Takeout (lokal, tanpa OAuth)** — Bekerja langsung pada instalasi yang belum mengonfigurasi OAuth. Mendukung file CSV daftar video **Watch Later** maupun playlist biasa hasil ekspor Google Takeout yang dipilih pengguna (maksimal 10 file sekaligus, 5 MiB per file, 10.000 baris per file). File diproses lokal di browser tanpa unggahan ke luar.
2. **Cek manual playlist biasa (YouTube Data API resmi baca-saja, opsional)** — Aktif hanya bila `oauth2` (`client_id` asli dan cakupan `https://www.googleapis.com/auth/youtube.readonly`) dikonfigurasi di [manifest.json](../manifest.json). Tanpa konfigurasi tersebut, ekstensi tetap memuat dan berjalan normal dengan jalur CSV lokal aktif. `WL`/Watch Later ditolak sebelum permintaan API dikirim. Tidak ada alarm, auto-sync, tab otomatis, scraping, atau penangkapan tombol Simpan bawaan.

Saat ini [YT-01, SRC-01 dan SRC-02](INTEGRATION-WAVE-2.md) sudah mengenali tautan dari klik kanan dan bookmark. [Manifest](../manifest.json) membatasi skrip konten tetap ke Facebook dan Threads. [Worker](../worker.js) membatasi jalur Simpan bawaan kedua sumber itu. Modul YouTube (`src/platforms/youtube/yt-sync.js`, `src/platforms/youtube/yt-sync-worker.js`, `src/platforms/youtube/yt-sync-ui.js`) terisolasi di prefiks `yt-sync`, nama global `YT_SYNC_`/`ytSync`, ID DOM `#ytSync*`, aksi `ytSync*`, dan kunci `loot:ytSync*`.

## Cara memakai

### 1. Impor CSV Google Takeout (Watch Later & playlist biasa, desktop dan HP)

Alur ini cocok untuk **Watch Later** maupun playlist biasa, termasuk video yang sebelumnya disimpan dari aplikasi YouTube di HP (Android/iOS) atau desktop.

1. Simpan video atau Short ke **Tonton Nanti (Watch Later)** atau playlist biasa di YouTube (HP maupun desktop).
2. Ekspor data YouTube dari [Google Takeout](https://takeout.google.com/) (pilih YouTube dan YouTube Music → playlist), lalu ekstrak arsipnya. **Tidak perlu memilih seluruh ZIP** di Loot.
3. Buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → YouTube**.
4. Klik **Impor file CSV** lalu pilih file `.csv` isi playlist (misalnya `Watch later-videos.csv` atau `<nama playlist>-videos.csv`, bukan `playlists.csv` yang hanya berisi metadata).
5. Loot memvalidasi encoding UTF-8, batas ukuran (5 MiB) dan batas baris (10.000), header (`Video ID` / alias URL video dan `Playlist Video Creation Timestamp` / alias tanggal), format ID video 11 karakter atau URL HTTPS YouTube melalui `readYouTube`/`parsePost`, tanggal kalender valid, serta duplikat di dalam file.
6. Hasil masuk ke Koleksi dan tampil di popup pada filter sumber **YouTube**. Impor ulang aman tanpa duplikat, mempertahankan catatan, topik, favorit, sematan, `lastOpenedAt`, `positionSeconds` (termasuk `0`), transkrip, serta judul yang lebih baik; dan tidak membangkitkan kartu yang berada di Sampah atau sudah dihapus permanen.
7. Catatan: **tidak semua ekspor Google Takeout menyertakan Watch Later** (ketersediaan bergantung pada hasil ekspor akun). CSV Takeout biasanya hanya memuat ID video dan waktu penambahan tanpa judul atau kanal, sehingga judul awal memakai tautan kanonis dan akan otomatis diperbarui bila di kemudian hari kamu mengimpor sumber lain yang memiliki judul lebih baik (atau menyimpan halaman video dari browser).

### 2. Cek manual playlist biasa lewat API resmi (opsional)

Alur ini hanya aktif pada build yang telah dikonfigurasi `oauth2` (lihat bagian konfigurasi OAuth di bawah) dan **hanya untuk playlist biasa milik kanal pengguna** (Watch Later tetap tidak bisa dibaca lewat API).

1. Di laptop, buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → YouTube → Opsi lanjutan · API YouTube**.
2. Klik **Hubungkan YouTube**. Browser meminta izin opsional `identity` lalu persetujuan OAuth baca-saja (`youtube.readonly`). Loot memverifikasi satu kanal aktif melalui `channels.list(mine=true)` dan memuat daftar playlist milik kanal tersebut (`playlists.list(mine=true)`), sambil menyaring keluar ID sistem seperti `WL`, `LL`, dan `HL`.
3. Pilih satu playlist biasa. Pada kali pertama, klik **Tetapkan awal** agar seluruh riwayat lama tidak otomatis masuk sebagai kartu baru. (Jika memang ingin memasukkan isi playlist yang sudah ada, klik **Impor isi playlist**.)
4. Simpan video seperti biasa di desktop atau di aplikasi HP ([Android](https://support.google.com/youtube/answer/57792?co=GENIE.Platform%3DAndroid&hl=id) / [iOS](https://support.google.com/youtube/answer/57792?co=GENIE.Platform%3DiOS&hl=id)) ke playlist biasa yang sama.
5. Di laptop, klik **Cek tambahan baru**. Loot membaca ulang playlist (termasuk verifikasi dua kali bila ada perubahan atau hasil kosong), membandingkan ID entri terhadap penanda sesi (`chrome.storage.session`), melewati video privat/dihapus/tidak tersedia serta tanggal yang meragukan (termasuk saat sama dengan waktu terbit video atau di luar jendela 24 jam), memverifikasi status publik dan metadata lewat `videos.list`, lalu menulis hanya kartu baru/pembaruan yang lolos ke Koleksi.
6. Klik **Putuskan YouTube** kapan saja untuk mencabut token di Google (bila panggilan pencabutan gagal, tautan manual ke [pengaturan akses Google](https://security.google.com/settings/security/permissions) ditampilkan), menghapus cache token browser, dan membersihkan sesi API lokal tanpa menghapus kartu Koleksi maupun Sampah.

## Perbandingan jalur yang didukung vs belum didukung

| Kebutuhan | Status saat ini di branch `t3/yt-sync` | Keterangan |
| --- | --- | --- |
| Watch Later lewat impor CSV Takeout | **Diimplementasikan** (belum diuji) | Bergantung pada apakah file Watch Later tersedia di ekspor Google Takeout pengguna. |
| Playlist biasa lewat impor CSV Takeout | **Diimplementasikan** (belum diuji) | Satu atau beberapa file CSV pilihan pengguna (maks 10 file/aksi). |
| Watch Later lewat YouTube Data API | **Tidak tersedia** | API resmi mengembalikan daftar kosong untuk `WL` termasuk dengan OAuth pemilik. Ditolak sebelum permintaan. |
| Playlist biasa milik kanal lewat YouTube Data API | **Diimplementasikan secara opsional** (belum diuji) | Aktif hanya bila `oauth2.client_id` + scope `youtube.readonly` dikonfigurasi di `manifest.json`. Mode baca-saja, manual per klik. |
| Penangkapan langsung tombol Simpan bawaan desktop | **Belum / tidak diimplementasikan** | Tidak ada pengamat DOM, penyadapan jaringan, atau modifikasi tombol YouTube. |
| Auto-sync / alarm berkala / tab otomatis | **Tidak diaktifkan** | Seluruh impor dan cek berjalan hanya saat pengguna menekan tombol. |
| Simpanan HP langsung tanpa ekspor/cek manual | **Tidak tersedia** | Di HP, simpan ke playlist biasa lalu jalankan **Cek tambahan baru** di laptop, atau ekspor lewat Takeout. |

## Panduan konfigurasi OAuth (opsional)

Repository ini **tidak** menyertakan `client_id`, `client_secret`, atau token OAuth. Pada build default tanpa blok `oauth2`, tombol **Hubungkan YouTube** dinonaktifkan dan UI menjelaskan statusnya sementara impor CSV Takeout tetap berfungsi penuh.

Untuk mengaktifkan jalur API resmi pada build pengembangan atau rilis pribadi:

1. Buat proyek di Google Cloud Console dan aktifkan **YouTube Data API v3** sesuai [panduan autentikasi](https://developers.google.com/youtube/data/guides/authentication?hl=en).
2. Siapkan layar persetujuan OAuth (tambahkan akun uji bila masih dalam mode pengujian) dan nilai kewajiban [verifikasi cakupan sensitif Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) sebelum distribusi luas.
3. Buat kredensial **OAuth 2.0 Client ID** bertipe **Chrome Extension** yang terikat ke ID ekstensi stabil (untuk pengembangan lokal, gunakan field `key` agar ID ekstensi tidak berubah). Lihat [panduan OAuth ekstensi Chrome](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth).
4. Tambahkan blok `oauth2` ke [manifest.json](../manifest.json) dengan `client_id` asli (jangan gunakan nilai placeholder atau `client_secret`):

```json
"oauth2": {
  "client_id": "<ID_KLIEN_ASLI>.apps.googleusercontent.com",
  "scopes": [
    "https://www.googleapis.com/auth/youtube.readonly"
  ]
}
```

5. **Catatan izin `identity`:** Saat ini `"identity"` ditempatkan di `optional_permissions` (`["idle", "identity"]`) agar tidak memperluas izin wajib saat instalasi untuk pengguna yang hanya memakai impor CSV. Pada sebagian versi Chrome/Chromium, penggunaan blok `oauth2` bersama `chrome.identity.getAuthToken` mungkin mengharuskan `"identity"` berada di `permissions` wajib — validasi perilaku pemuatan ekstensi tersebut saat konfigurasi OAuth mulai diuji.
6. Jangan pernah menanamkan `client_secret`, cookie, atau token akses di kode, `storage.local`, log, pesan, maupun cadangan JSON.

## Titik integrasi dan isolasi berkas

| Berkas | Peran / perubahan |
| --- | --- |
| [src/platforms/youtube/yt-sync.js](../src/platforms/youtube/yt-sync.js) | Baru · Konstanta `YT_SYNC_*`, validator ID playlist (`ytSyncIsBlockedPlaylistId`, `ytSyncIsValidPlaylistId`), parser CSV RFC 4180 & Takeout (`ytSyncParseTakeoutCsv`), validator tanggal & video (`ytSyncResolveVideoCell` via `parsePost`/`readYouTube`), serta helper delta API (`ytSyncNormalizeApiEntry`, `ytSyncEntryMapsEqual`, `ytSyncSelectIncrementalCandidates`). |
| [src/platforms/youtube/yt-sync-worker.js](../src/platforms/youtube/yt-sync-worker.js) | Baru · Handler pesan `ytSync*` di service worker (validasi pengirim `library.html`), penulis terpadu `ytSyncApplyImport` (`planLinkUpgrades`, `previousWebRemoval`, `commitCaptures`), klien baca-saja YouTube Data API, manajemen token `chrome.identity.getAuthToken` + pencabutan token, sesi `chrome.storage.session`, dan hook `ytSyncOnClear`. |
| [src/platforms/youtube/yt-sync-ui.js](../src/platforms/youtube/yt-sync-ui.js) | Baru · UI bahasa Indonesia terbungkus IIFE di **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → YouTube** di `#ytSyncSlot` (tanpa `innerHTML`, CSS terlingkup `#ytSyncSection` memakai variabel tema `src/ui/library/library.css`). |
| [worker.js](../worker.js) | Minimal · Memuat `src/platforms/youtube/yt-sync.js` dan `src/platforms/youtube/yt-sync-worker.js` setelah `src/core/trash.js`; mengarahkan pesan `action` berprefiks `ytSync` ke `ytSyncHandleMessage` di luar `serialize` (penulisan tetap lewat `serialize`); memanggil `ytSyncOnClear()` setelah `changeTrash('clear', ...)`. |
| [library.html](../library.html) | Minimal · Menambahkan `<script src="src/platforms/youtube/yt-sync.js"></script>` dan `<script src="src/platforms/youtube/yt-sync-ui.js"></script>` setelah `src/ui/library/image-import.js`. |
| [manifest.json](../manifest.json) | Minimal · Menambahkan `"identity"` ke `optional_permissions`. Tidak menambah `host_permissions`, tidak menambah `oauth2` palsu, tidak mengubah `version` atau `content_scripts`. |

**Kunci penyimpanan & aksi pesan**
- `chrome.storage.local`: `loot:ytSyncPrefs` (hanya ringkasan numerik nonpribadi `lastCsv` dan `lastApi`; diabaikan oleh `isLootItem` dan ekspor JSON versi 1).
- `chrome.storage.session`: `loot:ytSyncSession` (kanal aktif, daftar playlist biasa, `selectedPlaylistId`, `checkpoint`, `validatedAt`, `checking`; **tanpa token**; kedaluwarsa 24 jam atau saat sesi berakhir).
- Aksi pesan (hanya diterima dari `library.html`): `ytSyncStatus`, `ytSyncImportCsv`, `ytSyncConnect`, `ytSyncSelectPlaylist`, `ytSyncCheckPlaylist`, `ytSyncDisconnect`.
- ID DOM: `#ytSyncSection`, `#ytSyncHeading`, `#ytSyncCsvState`, `#ytSyncCsvFile`, `#ytSyncCsvButton`, `#ytSyncCsvStatus`, `#ytSyncApiState`, `#ytSyncOAuthNote`, `#ytSyncConnectWrap`, `#ytSyncScopeDisclosure`, `#ytSyncConnectBtn`, `#ytSyncConnectedWrap`, `#ytSyncChannelInfo`, `#ytSyncPlaylistSelect`, `#ytSyncPlaylistMeta`, `#ytSyncCheckBtn`, `#ytSyncImportAllBtn`, `#ytSyncDisconnectBtn`, `#ytSyncApiStatus`, `#ytSyncRevokeLink`, `#ytSyncStyles`.

**Catatan konflik saat penggabungan paralel**
- Jika ada agent lain menambahkan skrip ke akhir `worker.js` atau `library.html`, letakkan baris `yt-sync*` berurutan di akhir tanpa mengubah urutan skrip inti.
- Saat menjalankan `npm run check` nanti pada tahap integrasi gabungan, `scripts/project.cjs` otomatis mendeteksi `src/platforms/youtube/yt-sync.js`, `src/platforms/youtube/yt-sync-worker.js`, dan `src/platforms/youtube/yt-sync-ui.js` dari `worker.js` dan `library.html`.

## Fakta terdokumentasi (hasil kajian akses)

| Tujuan Simpan | Fakta terdokumentasi | Konsekuensi untuk Loot |
| --- | --- | --- |
| **Tonton Nanti** (Watch Later) | [YouTube menyediakan aksi ini](https://support.google.com/youtube/answer/56101?co=GENIE.Platform%3DDesktop&hl=id) untuk video dan Shorts. [`playlistItems.list`](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list?hl=en) mengembalikan daftar kosong untuk tipe ini, termasuk dengan OAuth pemilik. | Tolak `WL` sebelum permintaan API. Sediakan impor CSV Takeout bila file Watch Later tersedia di ekspor pengguna. |
| **Playlist buatan sendiri** | [`playlists.list(mine=true)`](https://developers.google.com/youtube/data/reference/rest/v3/playlists/list?hl=en) memerlukan OAuth dan hanya mencantumkan milik pengguna. [Privasi playlist](https://support.google.com/youtube/answer/3127309?hl=id) dapat berupa publik, tidak publik (`unlisted`) atau pribadi (`private`). [`playlistItems.list`](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list?hl=en) membaca isi playlist yang didukung. | Tampilkan hanya daftar milik kanal terverifikasi. Pilih berdasarkan ID. Tahap ini hanya mengimpor video berstatus publik yang terverifikasi lewat `videos.list`. |
| **Playlist orang lain, termasuk yang disimpan ke Koleksi YouTube** | [Menyimpan satu playlist](https://support.google.com/youtube/answer/4541577?hl=id) tidak mengalihkan kepemilikan. [Kolaborator](https://support.google.com/youtube/answer/6109639?hl=id) dapat menambahkan video. | Tidak dimasukkan ke `mine=true`. Gunakan impor CSV Takeout bila pengguna mengekspor atau memiliki daftar terpisah. |

**Catatan tentang Watch Later.** [Contoh permintaan Google](https://developers.google.com/youtube/data/sample_requests) masih menyarankan penggantian ID. Ikuti referensi metode dan [riwayat perubahan 15 September 2016 dan 28 Januari 2021](https://developers.google.com/youtube/data/revision_history?hl=en). Baik `playlists.list` maupun `playlistItems.list` mengembalikan daftar kosong untuk `WL` dan ID lama. Kode galat lama `watchLaterNotAccessible` tidak dikembalikan lagi.

**Batas akses tanpa OAuth.** Dengan [kunci API proyek](https://developers.google.com/youtube/data/guides/authentication?hl=en), [`playlists.list`](https://developers.google.com/youtube/data/reference/rest/v3/playlists/list?hl=en) dengan `channelId` mencantumkan playlist publik dan [`playlistItems.list(playlistId)`](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list?hl=en) membaca playlist publik atau `unlisted` yang dapat diakses. Loot tidak menggunakan kunci API proyek tertanam pada tahap ini.

**Kuota dan metode baca.** Menurut [kalkulator kuota](https://developers.google.com/youtube/data/determine_quota_cost?hl=en), `channels.list`, `playlists.list`, `playlistItems.list`, dan `videos.list` masing-masing berbiaya **1 unit per permintaan** (termasuk halaman lanjutan). Operasi tulis (`playlistItems.insert`, `update`, `delete`) berbiaya 50 unit dan **tidak dipakai** oleh Loot. Jatah bawaan proyek 10.000 unit per hari, dibagi seluruh pengguna proyek. Modul ini memakai `part` dan `fields` ([partial response](https://developers.google.com/youtube/data/guides/implementation/partial)) serta batas **20 halaman (1.000 entri)** per cek.

**Urutan playlist vs waktu simpan.** Menurut [kontrak `playlistItem`](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems?hl=en):
- `snippet.position` adalah indeks tampilan mulai dari nol (bisa berubah saat pengguna [mengurutkan ulang](https://support.google.com/youtube/answer/57792?co=GENIE.Platform%3DDesktop&hl=en)).
- `snippet.publishedAt` umumnya waktu penambahan entri, namun bila tidak tersedia YouTube bisa memakai waktu terbit atau pembuatan video tanpa penanda khusus.
- `contentDetails.videoPublishedAt` adalah waktu terbit video (bukan waktu Simpan).
Karena itu, mode delta memakai peta `playlistItem.id → videoId | 'skipped'` sebagai penanda, bukan ID teratas atau `position`, serta melewati entri dengan tanggal hilang, sama dengan `videoPublishedAt`, atau di luar jendela konservatif 24 jam.

**Alasan tidak ada penangkapan langsung Simpan bawaan.** [Notifikasi resmi](https://developers.google.com/youtube/data/guides/push_notifications) hanya mencakup unggahan dan perubahan judul/deskripsi. [Daftar aktivitas](https://developers.google.com/youtube/data/reference/rest/v3/activities/list?hl=en) tidak menjamin seluruh Simpan privat, pembatalan, atau asal perangkat. [Ketentuan YouTube](https://www.youtube.com/static?template=terms) dan [Kebijakan pengembang III.E.6 dan III.F](https://developers.google.com/youtube/terms/developer-policies) membatasi akses otomatis, scraping, dan modifikasi antarmuka.

**Kebijakan data API & pencabutan.** [Kebijakan pengembang III.A, III.D dan III.E](https://developers.google.com/youtube/terms/developer-policies) mengatur persetujuan, identitas kanal, penyegaran/penghapusan maksimal 30 hari, serta penghapusan saat pencabutan maksimal 7 hari (melalui aplikasi) atau 30 hari (melalui Google). Implementasi saat ini menyimpan metadata playlist/penanda API **hanya** di `chrome.storage.session` (TTL 24 jam / akhir sesi), tidak menyimpan token di penyimpanan Loot, dan tidak memasukkan metadata API mentah ke `loot:ytSyncPrefs` maupun cadangan. Video yang secara eksplisit diimpor menjadi kartu Koleksi pengguna mengikuti siklus data lokal Loot; catatan/transkrip/preferensi pribadi tidak dihapus saat memutuskan YouTube.

**Catatan identitas & konflik di Loot.**
- `yt:<videoId>` mengidentifikasi satu video untuk semua playlist, Shorts, `youtu.be`, `watch`, `live`, `embed`, bookmark, dan klik kanan (melalui [`readYouTube`](../src/platforms/youtube/youtube.js) dan [`parsePost`](../src/core/scan.js)).
- `positionSeconds` (termasuk `0`) dipertahankan dari simpanan yang sudah ada; tautan hasil API/CSV tanpa parameter waktu tidak menimpa posisi tonton lama. [`sourceHref`](../src/intelligence/discovery.js) menambahkan `t=<detik>s` saat dibuka.
- URL kanonis tidak memuat `list`, `index`, atau thumbnail API eksternal (sesuai validasi [`isThumbnail`](../src/core/scan.js) yang hanya menerima data gambar lokal).
- Video privat, `unlisted`, dihapus, atau berjudul placeholder (`Private video`, `Deleted video`, dll.) dilewati pada jalur API.
- `planLinkUpgrades(..., false)` memigrasikan alias `web:` aktif dengan aman (kecuali artikel offline yang terikat URL persis) tanpa memulihkan kartu di Sampah atau menghapus penanda `removed`/`removedWeb:`.

## Keterbatasan aktual

- **Belum ada eksekusi tes atau cek sintaks.** Seluruh berkas ditulis dan ditinjau secara statis saja sesuai instruksi tahap ini.
- **Impor CSV Takeout tidak memiliki judul/kanal pada skema bawaan Google.** Google Takeout biasanya mengekspor dua kolom (`Video ID` dan `Playlist Video Creation Timestamp`), sehingga kartu baru memakai URL kanonis sebagai judul awal sampai ada sumber lain yang memiliki judul lebih baik. Header CSV terlokalisasi selain varian bahasa Inggris/Indonesia yang sudah didaftarkan bisa ditolak.
- **Header multi-bahasa atau format ekspor baru Takeout** serta ketersediaan file Watch Later di berbagai akun belum divalidasi pada data nyata.
- **Jalur API belum aktif tanpa `oauth2.client_id`** dan belum teruji pada browser nyata maupun kuota proyek Google Cloud.
- **Penanda sesi API hilang saat browser ditutup atau melewati 24 jam.** Pengguna perlu menetapkan awal kembali pada sesi berikutnya.
- **Batas API 1.000 entri (20 halaman).** Playlist di atas 1.000 item diarahkan ke impor CSV Takeout.
- **Hash `removedWeb:` lama** dengan parameter URL yang tidak diketahui tidak bisa selalu dipetakan balik ke ID video secara pasti.
- **Video `unlisted`/privat** tidak diimpor pada jalur API tahap ini.

## Keputusan yang masih diperlukan

1. **Konfigurasi proyek OAuth & kepemilikan.** Tetapkan siapa yang membuat dan memelihara proyek Google Cloud, `client_id` Chrome Extension, layar persetujuan, verifikasi cakupan sensitif `youtube.readonly`, serta penempatan izin `identity` (`optional_permissions` vs `permissions` bila Chrome memintanya bersama `oauth2`).
2. **Pengambilan judul opsional untuk impor CSV.** Apakah perlu tombol terpisah (baca-saja) untuk melengkapi judul/kanal kartu hasil CSV lewat API resmi ketika OAuth aktif?
3. **Penanda lintas sesi.** Apakah penanda sesi 24 jam cukup, atau kelak diperlukan penyimpanan lintas sesi terpisah (dengan mekanisme pembersihan sesuai kebijakan Google 7/30 hari)?
4. **Cakupan video `unlisted`/privat.** Putuskan apakah video `unlisted` atau privat milik pengguna boleh didukung kelak dan bagaimana melindungi tautannya.

## QA yang ditunda · belum dijalankan

| Tahap | Skenario | Hasil yang diharapkan |
| --- | --- | --- |
| Statis / skrip | `npm run check` (setelah integrasi gabungan) | Memuat `src/platforms/youtube/yt-sync.js`, `src/platforms/youtube/yt-sync-worker.js`, `src/platforms/youtube/yt-sync-ui.js`, tidak ada error sintaks, JSON `manifest.json` valid, semua tautan dokumen valid. |
| Simulasi CSV | File Takeout 2 kolom (Watch Later & playlist biasa), dengan blok metadata 2 baris, BOM UTF-8, kutip RFC 4180, ID diawali `-`, URL `youtu.be`/`shorts` dengan `t=1m25s` | Semua video valid masuk dengan kunci `yt:<id>`, `positionSeconds: 85` terjaga, duplikat CSV terhitung tanpa membuat kartu ganda. |
| Simulasi CSV galat | File kosong, 0 baris data, `.zip`, non-UTF-8, `playlists.csv`, header hilang/ganda, ukuran > 5 MiB, > 10.000 baris, tanggal tidak valid (`2026-02-30`, masa depan, teks acak) | Pesan error bahasa Indonesia jelas; baris buruk dilewati atau file ditolak tanpa menulis kartu rusak. |
| Simulasi konflik Loot | Impor ulang CSV identik; kartu sudah ada dengan catatan/tag/favorit/topik `[]`/transkrip/`positionSeconds: 0`; kartu lama berjudul URL ditimpa CSV/API yang membawa judul nyata; alias `web:` aktif & artikel offline; kartu di Sampah & hapus permanen (`removed` / `removedWeb:`) | Nol duplikat, preferensi dan posisi tonton tetap terjaga, judul lebih baik diterapkan, artikel offline tidak dipindahkan, kartu yang dihapus tidak pernah bangkit lagi. |
| Simulasi API | Build tanpa `oauth2`; tolak `WL`/`LL`/`HL`; `channels.list` ambigu; double-read mendeteksi perubahan; baseline tidak memasukkan riwayat; delta menangkap B di halaman 3 dan C di awal; urut ulang tanpa kartu baru; tanggal sama dengan `videoPublishedAt` dilewati; video privat/placeholder dilewati; kuota habis/401/token berulang; `clear` saat cek berjalan; `ytSyncDisconnect` gagal revoke jarak jauh | Tidak ada permintaan ke `WL`; tidak ada token di storage/backup; penanda tidak maju saat gagal; tautan cabut manual muncul bila revoke gagal; kartu Koleksi aman saat putus koneksi. |
| Browser terisolasi | Buka Koleksi → Pengaturan → Sumber data → Impor dari media sosial → YouTube (terang & gelap); impor CSV; cek tampilan di Koleksi & popup dengan filter sumber YouTube; buka tautan dengan `t=85s`; ekspor & impor ulang cadangan JSON; uji regresi Facebook, Threads, dan bookmark | UI rapi dan kontras baik; `loot:ytSyncPrefs` tidak masuk Koleksi/popup/cadangan; alur platform lain tidak berubah. |
| Perangkat & akun uji berizin | Ekspor Takeout nyata (cek ada/tidaknya Watch Later), simpan dari Android/iOS ke playlist biasa, OAuth `chrome.identity.getAuthToken` dengan `optional_permissions: ["identity"]` vs `permissions`, kanal ganda, cabut akses dari Google | Hasil nyata dicatat terpisah dari simulasi tanpa menyalin data akun, ID privat, token, atau cookie. |

Tahap YT-02 ini **tidak** menjalankan pengujian apa pun (`npm run check`, `node --check`, `node --test`, smoke test, browser, API, maupun packaging).
