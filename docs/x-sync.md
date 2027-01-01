# X-02 · Bookmark X/Twitter di Loot

> Dokumen ini mencatat tahap impor X-02 di versi 0.32.0. Lihat [X-03](ARCHITECTURE.md#simpan-langsung-dari-browser) untuk Markah di browser.

**Status — implementasi awal pada branch `t3/x-sync` (belum diuji / QA ditunda; belum tergabung ke `main`).** Dasar kajian `7dbc03f` · [Backlog](BACKLOG.md#gelombang-3--pekerjaan-yang-perlu-keputusan-atau-validasi-akses) · [Roadmap](../ROADMAP.md) · [Arsitektur](ARCHITECTURE.md). Semua sumber publik di bawah diakses **28 Desember 2026**.

## Fitur aktual di branch `t3/x-sync`

Impor riwayat bersifat **manual, satu arah (X → profil Loot lokal)**. Modul [src/platforms/x/x-sync.js](../src/platforms/x/x-sync.js) memvalidasi data dari [src/platforms/x/x-sync-ui.js](../src/platforms/x/x-sync-ui.js). Penyimpanan Markah baru dari tombol di browser berjalan terpisah.

| Jalur | Yang berfungsi di kode saat ini | Yang belum tersedia / ditunda |
| --- | --- | --- |
| **Impor file lokal** | Tanpa kredensial developer dan tanpa unggah keluar. Mendukung JSON, JSONL, CSV, daftar URL status (`https://x.com/...` / `https://twitter.com/...`), serta format `window.YTD.bookmarks.part0` / `bookmark` **tanpa mengeksekusi JS**. Menolak ZIP/biner, JS/HTML arbitrer, file cadangan Loot, serta dataset selain Bookmark (mis. `like.js`). Maks. **10 MiB** dan **5.000 entri**. | Arsip ZIP utuh harus diekstrak sendiri oleh pengguna (catatan: arsip resmi X umumnya tidak menyertakan bookmark). Metadata media, folder, atau tanggal simpan jika file tidak menyediakan `bookmarked_at`/`saved_at`/`added_at`. |
| **Cek Bookmark X (API resmi)** | OAuth 2.0 Authorization Code + **PKCE (S256)** klien publik (tanpa Client Secret) dengan izin opsional `identity`. Scope baca-saja: `bookmark.read tweet.read users.read` (tanpa `bookmark.write` atau `offline.access`). Token hanya di memori worker selama pemeriksaan. Persetujuan eksplisit wajib sebelum permintaan awal dan sebelum memuat halaman berikutnya. Batas **1–3 halaman** (`10`, `20`, atau `50` post/halaman). Memeriksa `/2/users/me` dan mengikat pemeriksaan ke hash lokal akun. Menyimpan kartu minimal netral (`x:<id>`, `https://x.com/i/status/<id>`) lewat tinjauan manual **Impor pilihan**. | Tidak berjalan otomatis/berkala, tidak menangkap klik Bookmark bawaan di web X, tidak membaca folder privat, tidak menyimpan teks/handle/media/folder dari API pada tahap awal, serta belum diuji terhadap akun atau kredensial API nyata. |

### Titik integrasi, kunci, dan izin

- [manifest.json](../manifest.json): menambah `"identity"` pada `optional_permissions` saja (diminta saat pengguna menekan **Cek Bookmark X**). Izin `permissions`, `host_permissions`, `content_scripts`, dan nomor versi tidak diubah.
- [worker.js](../worker.js): memuat `importScripts('src/platforms/x/x-sync.js')` setelah `src/core/trash.js`, meneruskan aksi `xSync*` khusus dari `library.html`, dan memanggil `xSyncCancel` saat `clear` (**Hapus semua**).
- [library.html](../library.html): memuat `src/platforms/x/x-sync-ui.js` setelah `src/ui/library/image-import.js`. UI menyuntikkan `#xSyncSection` setelah `#bookmarkStatus` di `#settingsDialog` dengan gaya lokal berbasis variabel tema Loot dan seluruh teks melalui `textContent` (tanpa elemen `<details>`).
- Kunci penyimpanan: `loot:xSync` di `chrome.storage.local` (Client ID publik, ukuran/batas halaman, hash pengikat akun `x-acct:...`, waktu cooldown `retryAfterUntil`, dan ringkasan hasil terakhir) serta `loot:xSyncRun` di `chrome.storage.session` (status proses non-rahasia dan daftar kandidat sementara). Token OAuth dan `next_token` hanya hidup di memori worker.

### Cara memakai

1. **Jalur lokal (tanpa akun pengembang X)**
   - Buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → X**.
   - Buka Markah X, pilih **Bagikan → Salin tautan** dan tempel satu tautan per baris di Loot. Tekan **Impor tautan**. Jika sudah memiliki file, gunakan cara berikut.
   - Klik **Pilih file bookmark**, lalu pilih satu file data bookmark (`.json`, `.jsonl`, `.csv`, `.txt`, atau `bookmarks.js` format YTD; jangan pilih `.zip` utuh).
   - Loot memvalidasi batas ukuran/entri, menolak JS/HTML/Likes/cadangan Loot, menyaring akun privat yang ditandai `protected: true`, melakukan deduplikasi `x:<id>` melalui `readXPost` + `parsePost`, dan menulis lewat antrean `serialize` + `planLinkUpgrades` + `commitCaptures`.
   - Hasil ditampilkan sebagai ringkasan `baru · dilewati · gagal` (dengan rincian sudah ada, di Sampah/dihapus, duplikat file, akun privat, bukan bookmark, dan format tidak sah). Impor ulang mempertahankan catatan, topik, favorit, sematan, `at`, dan tidak membangkitkan kartu yang sudah dihapus.
2. **Jalur API resmi X (pengguna dengan Project/App OAuth 2.0 publik)**
   - Buka **Opsi lanjutan · API X** lalu klik **Konfigurasi API**, daftarkan **URL balik ekstensi** yang ditampilkan (`https://<id-ekstensi>.chromiumapp.org/x-sync`) persis sama di X Developer Console, masukkan **Client ID publik** (tanpa Client Secret), pilih ukuran (`10`/`20`/`50`) serta batas halaman (`1`/`2`/`3`), lalu klik **Simpan konfigurasi**.
   - Centang kotak persetujuan permintaan baca-saja dan tanggung jawab biaya, lalu klik **Cek Bookmark X**. Saat pertama kali, browser meminta izin opsional `identity`.
   - Setelah jendela otorisasi selesai dan `/2/users/me` cocok dengan akun profil ini, tinjau daftar kandidat (`Baru`, `Sudah ada`, `Di Sampah/dihapus`). Klik **Impor pilihan** untuk menyimpan kartu minimal netral, **Muat halaman berikutnya** (jika batas halaman dan token masih tersedia serta persetujuan dicentang), atau **Tutup**.
   - Gunakan **Batalkan** untuk menghentikan pemeriksaan yang berjalan. Gunakan **Putuskan X** untuk menghapus token sementara, pengikat akun lokal, serta cooldown laju (kartu Koleksi tetap aman) dan cabut akses aplikasi di X bila perlu.

### Batas implementasi saat ini

- Tidak ada sync otomatis, alarm, pembacaan DOM tab X, pembukaan tab otomatis, atau penggunaan cookie/sesi web.
- Tidak mencampur Likes, repost, balasan, atau post kutipan bersarang: kolom/field referensi (`referenced_tweets`, `referenced_posts`, `quoted_*`, `retweeted_*`, `includes.tweets`, `includes.posts`, `entities.urls`, `in_reply_to_*`) diabaikan. File `like.js` / daftar Likes / `type: like` ditolak atau disaring.
- Untuk jalur API, `created_at` tidak pernah dipakai sebagai waktu simpan bookmark; kartu baru dari API hanya menyimpan URL netral `https://x.com/i/status/<id>` tanpa teks, handle, media, atau folder.
- Penanganan galat API menghentikan proses tanpa pengulangan berbayar otomatis: `401` (otorisasi kedaluwarsa), `402` (kredit habis), `403` (scope/akses ditolak), `429` (menghormati `Retry-After` / `x-rate-limit-reset` dan mendeteksi `usage-capped`), `5xx`/putus jaringan/abort, serta `200` dengan `errors` atau pengulangan `next_token` (ditandai parsial).
- Bila kuota penyimpanan lokal penuh, kartu lama tetap dipertahankan dan pesan kegagalan ditampilkan.
- Belum diuji otomatis maupun secara nyata (seluruh pengujian, pemeriksaan sintaks, dan packaging ditunda sesuai instruksi tahap ini).

---

**Rekomendasi awal (kajian akses)** — Pertahankan klik kanan **Simpan ke Loot**. Jika akses, biaya dan kebijakan penyimpanan disetujui, prioritaskan **Cek Bookmark X** atas permintaan di laptop melalui API resmi, untuk satu akun per profil. Mulai dengan pilihan impor manual. Tunda impor otomatis berdasarkan posisi sampai urutan simpan terbukti. Tunda juga pembacaan aksi langsung di situs sampai ada izin yang sesuai dan bukti sukses yang bisa diandalkan.

| Tindakan pengguna | Yang bisa diketahui Loot |
| --- | --- |
| Menandai halaman dengan bintang browser atau Ctrl+D | [src/background/bookmarks.js](../src/background/bookmarks.js) menerima peristiwa browser. Ini tidak membuktikan pengguna menekan Bookmark di X. |
| Menekan Bookmark bawaan X di web | X menangani aksi. Loot saat ini tidak menerima konfirmasi. Pembacaan daftar kemudian bisa membuktikan keanggotaan, tanpa mengidentifikasi perangkat asal. |
| Menekan Bookmark di aplikasi HP | Ekstensi laptop tidak melihat ketukan. Laptop perlu izin membaca daftar privat **akun X yang sama**. HP tidak perlu mengirim koleksi Loot atau sesi ke laptop. |

Di kode saat ini, [src/platforms/x/x-post.js](../src/platforms/x/x-post.js) dimuat sebelum [src/core/scan.js](../src/core/scan.js) di worker, popup dan Koleksi. X-01 serta SRC-01/02 mengenali tautan dan sumber X. [Manifest](../manifest.json) membatasi skrip konten permanen ke Facebook dan Threads. [worker.js](../worker.js) membatasi `savePost` ke frame utama keduanya, dan `syncNow` belum menerima X. Izin host HTTP/HTTPS yang sudah luas tidak memberi otorisasi akun X.

## Fakta dari sumber resmi

### Aksi, privasi dan batas penggunaan

- [Bantuan Bookmark X](https://help.x.com/en/using-x/bookmarks) menjelaskan ikon Bookmark, pemberitahuan setelah menyimpan, opsi lewat Bagikan, daftar privat dan penghapusan. [Panduan X Premium](https://help.x.com/en/using-x/x-premium-how-to) menjelaskan bahwa pengguna menandai postingan sebelum memasukkannya ke folder. Semua bookmark juga masuk **All Bookmarks**. Mengeluarkan item dari folder tetap menyisakannya di daftar utama.
- Privasi daftar berlaku juga untuk pemilik akun publik. Secara terpisah, [postingan yang dilindungi](https://help.x.com/en/safety-and-security/public-and-protected-posts) hanya dapat dilihat oleh pihak yang berhak. Izin pemilik bookmark tidak membuka semua postingan penulis lain.
- [Aturan otomatisasi X](https://help.x.com/en/rules-and-policies/x-automation) melarang otomatisasi non-API seperti menjalankan skrip untuk mengotomatiskan situs. [Ketentuan X, bagian penggunaan layanan](https://legal.x.com/assets/tos/en/2026-10-09/x-terms-of-service-2026-10-09.pdf#page=8) mensyaratkan persetujuan tertulis sebelumnya untuk crawling atau scraping. Dokumentasi [X Activity API](https://docs.x.com/x-api/activity/introduction) yang ditinjau tidak mencantumkan peristiwa penambahan Bookmark. Belum ada dasar untuk menganggap pengamatan DOM oleh ekstensi diizinkan atau tersedia sebagai notifikasi resmi.
- [Perjanjian pengembang](https://docs.x.com/developer-terms/agreement) memasukkan ID postingan dalam definisi konten X. [Kebijakan pengembang](https://docs.x.com/developer-terms/policy) mengatur tujuan penggunaan yang disetujui, persetujuan sadar untuk menyimpan informasi privat, pembatasan akses dan distribusi serta pembaruan atau penghapusan salinan lokal mengikuti perubahan di X. Lakukan sesegera mungkin, termasuk batas 24 jam setelah permintaan X atau pemilik akun terkait sesuai ketentuan yang berlaku. Periksa juga [persyaratan tampilan](https://docs.x.com/developer-terms/display-requirements).

### Kontrak baca X API v2

[Pengantar Bookmarks](https://docs.x.com/x-api/posts/bookmarks/introduction) mensyaratkan akun pengembang yang disetujui, Project dan App. Pilih [OAuth 2.0 Authorization Code dengan PKCE](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code) dalam konteks pengguna sesuai [panduan baca](https://docs.x.com/x-api/posts/bookmarks/quickstart/bookmarks-lookup) dan referensi endpoint. Token aplikasi saja tidak mewakili pemilik daftar. Gunakan ID numerik dari akun yang memberi izin dalam bentuk string untuk `{id}`, jangan mengisi parameter itu dengan `me`, nama akun, atau ID pilihan pemanggil.

Semua jalur berikut memakai `GET` di `https://api.x.com`. Batas permintaan mengacu ke [tabel rate limit X](https://docs.x.com/x-api/fundamentals/rate-limits) per jendela 15 menit.

| Jalur dan referensi | Scope pengguna | Hasil dan batas permintaan |
| --- | --- | --- |
| [`/2/users/me`](https://docs.x.com/x-api/users/get-my-user) | `tweet.read users.read` | Identitas pemberi izin. 75 per pengguna. |
| [`/2/users/{id}/bookmarks`](https://docs.x.com/x-api/users/get-bookmarks) | `bookmark.read tweet.read users.read` | Postingan yang ditandai. `max_results` 1–100. 180 per pengguna. |
| [`/2/users/{id}/bookmarks/folders`](https://docs.x.com/x-api/users/get-bookmark-folders) | `bookmark.read users.read` | Daftar folder. 50 per aplikasi dan 50 per pengguna. |
| [`/2/users/{id}/bookmarks/folders/{folder_id}`](https://docs.x.com/x-api/users/get-bookmarks-by-folder-id) | `bookmark.read tweet.read users.read` | ID postingan di satu folder. 50 per aplikasi dan 50 per pengguna. |

Kedua endpoint folder menerima `max_results` 1–100 tetapi saat ini mengembalikan paling banyak 20 entri per halaman. Halaman terakhir isi folder bisa kosong. **Lewati kedua endpoint folder pada tahap awal** agar Loot tidak membaca nama folder privat, menambah biaya atau menghitung item yang sama beberapa kali. Validasi kelayakan akun dan cakupan daftar utama sebelum menjanjikan dukungan folder.

Menurut [panduan paginasi](https://docs.x.com/x-api/fundamentals/pagination), teruskan `meta.next_token` apa adanya sebagai `pagination_token` dengan parameter lain tetap. Halaman pendek bisa berlanjut. Ketiadaan token menandai akhir hasil yang tersedia. Token bisa kedaluwarsa. Panduan umum menyebut urutan terbaru dahulu, termasuk lintas halaman.

**Yang belum pasti** — [Get Bookmarks](https://docs.x.com/x-api/users/get-bookmarks) tidak merinci apakah urutan mengikuti waktu menandai, jaminan urutan saat daftar berubah, waktu propagasi HP, atau batas total riwayat yang dapat dijangkau. Referensi itu tidak mencantumkan `bookmarked_at`, filter `since_id` atau asal perangkat. Menurut [kamus data X](https://docs.x.com/x-api/fundamentals/data-dictionary), `created_at` adalah waktu terbit postingan. ID status, waktu terbit dan jumlah bookmark publik tidak membuktikan kapan akun ini menyimpan sesuatu.

### Biaya dan kelayakan

[Tarif X dan kredit](https://docs.x.com/x-api/getting-started/pricing) mencantumkan pembayaran sesuai pemakaian dengan kredit prabayar, batas belanja dan plafon **3 juta pembacaan Post per siklus bulanan** untuk skema ini. Periksa kembali harga, akses endpoint dan anggaran di Developer Console sebelum aktivasi.

- **Owned Reads** untuk daftar utama berharga USD 0,001 per sumber daya jika `{id}` sama dengan pengguna terautentikasi **dan pengguna tersebut pemilik aplikasi pengembang**. Masuk dengan akun yang sama di HP dan laptop saja belum memenuhi syarat kedua.
- Tarif baca umum per Post sebesar USD 0,005 dan per User USD 0,010. Sebagai ilustrasi, 20 Post yang seluruhnya ditagih berbiaya USD 0,02 pada tarif pemilik atau USD 0,10 pada tarif Post umum, sebelum data pengguna dan permintaan lain. Baris harga Bookmark per permintaan berada di bagian **tulis**. Pastikan tagihan aktual untuk aplikasi bersama, ekspansi penulis dan folder. Jangan mengasumsikan diskon pemilik berlaku untuk semuanya.
- X menjelaskan deduplikasi penagihan dalam hari UTC sebagai upaya terbaik. Batasi biaya sebelum membaca setiap halaman, termasuk percobaan ulang. Hindari polling, isi ulang otomatis dan ketergantungan pada diskon pengulangan.

## Rancangan dua alur

Semua kontrol dan nama pesan di bawah adalah usulan. Arah data hanya **X → profil Loot di laptop**. Jangan menambah, memindahkan atau menghapus bookmark di X. Jangan memakai endpoint internal, membaca cookie, menyalin sesi situs, menyadap lalu lintas halaman atau memakai pembaca HTML Facebook/Threads. Tidak ada tab otomatis, pengguliran terprogram atau penutupan tab pengguna.

### A · Bookmark bawaan di desktop

Pengguna menekan Bookmark seperti biasa. Jalur resmi yang direkomendasikan mengambil hasilnya saat pemeriksaan daftar berikutnya lewat alur B. Simpan lalu batalkan sebelum pemeriksaan bisa luput sepenuhnya. Jika pemeriksaan tidak tersedia, pengguna dapat membuka Bookmark sendiri dan memakai klik kanan **Simpan ke Loot** pada permalink.

**Untuk penangkapan langsung, hanya bila X mengizinkan cara ini**, gunakan pengenal aksi X terpisah yang dinonaktifkan secara bawaan. Minta persetujuan untuk membaca aksi pada tab X yang dipilih. [Izin skrip Chrome](https://developer.chrome.com/docs/extensions/reference/api/scripting) memungkinkan usulan terbatas pada `scripting` dan `activeTab` setelah tindakan pengguna. Akses sementara tidak mencakup seluruh tab mendatang. Pemantauan lintas tab perlu keputusan izin tersendiri. Batasi ke dokumen utama biasa di `https://x.com` dan hentikan saat dokumen, izin atau akun berganti. Dukungan tautan Twitter lama tidak memperluas cakupan pengamatan.

| Keadaan | Aturan calon pengenal aksi |
| --- | --- |
| Menunggu | Ikat aksi pengguna pada kontrol **tambah** yang sebelumnya belum aktif ke satu kartu, permalink, ID status, tab, dokumen dan ID aksi berumur pendek. Abaikan label tanpa aksi, Like, Bagikan saja, jumlah bookmark, pemilih folder dan kontrol hapus. |
| Berhasil | Wajib ada konfirmasi penambahan X yang dapat dikaitkan ke aksi itu dan perubahan stabil ke status tersimpan pada target yang sama. Kirim sekali setelah kesempatan batal langsung berlalu. Menutup pemilih folder sesudah simpan terbukti tidak membatalkan bookmark utama. |
| Batal atau meragukan | Batal, galat, status berbalik, dua target bersaing, kartu didaur ulang, navigasi atau waktu tunggu habis menghasilkan nol tulisan. Pesan sukses umum atau perubahan ikon sementara saja tidak cukup. Jika bukti tidak bisa dibedakan, matikan pengenal dan gunakan alur B. |
| Sudah tersimpan | Menghapus bookmark kemudian di X tidak menghapus kartu Loot. Aksi desktop juga tidak memajukan penanda pembacaan daftar. |

Validasi ulang pengirim, frame, asal, dokumen, izin, ID aksi dan URL di worker melalui pesan khusus, misalnya `xBookmarkConfirmed`. Jangan melonggarkan `savePost`. Tanpa kepastian akun dan visibilitas postingan, jangan menulis dari DOM. Selektor, redaksi notifikasi, lama tunggu dan kemampuan membedakan pembatalan belum tervalidasi.

### B · Bookmark dari aplikasi HP, dibaca lewat laptop

1. **Hubungkan X** hanya atas klik pengguna. Jelaskan bahwa X menerima permintaan daftar privat, pihak yang menanggung biaya, data yang disimpan, masa simpan dan cara memutus akses. Minta persetujuan terpisah dari login. Sakelar X awalnya mati. Membuka panel, memasang ekstensi atau memulai browser tidak memicu pembacaan.
2. Daftarkan klien publik PKCE tanpa rahasia di paket ekstensi. Usulkan izin baru `identity` untuk [`launchWebAuthFlow` dan `getRedirectURL`](https://developer.chrome.com/docs/extensions/reference/api/identity) agar browser menangani jendela otorisasi dan pengembalian ke ekstensi. Daftarkan URL balik yang sama persis untuk ID ekstensi yang stabil. Pastikan X menerimanya. Cocokkan `state` acak sekali pakai, gunakan S256 dan batasi scope ke tiga izin baca pada tabel. Hindari `bookmark.write` dan `offline.access`. [X menjelaskan](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code) masa berlaku bawaan dua jam tanpa akses luring. Usulkan otorisasi hanya di memori worker selama pemeriksaan, lalu lepaskan. Jangan masukkan data autentikasi ke kartu, pesan halaman, penyimpanan, cadangan atau log.
3. **Cek Bookmark X** dari popup atau Koleksi memulai satu pemeriksaan. Batasi permintaan data worker ke `https://api.x.com` tanpa cookie situs. Periksa `/2/users/me` sebelum membaca halaman pertama. Tunjukkan akun tujuan kepada pemilik saat menghubungkan. Ikat pemeriksaan dan penanda ke identitas stabil akun yang menyetujui. Jika berbeda, hentikan sebelum membaca daftar. Anjurkan profil browser lain karena Koleksi belum dipisahkan per akun. Jangan menyamakan akun tab X dengan pemberi izin API.
4. Pengguna menyimpan di aplikasi HP dengan akun itu. Saat cek berikutnya di laptop, baca halaman pertama daftar utama. Terima hanya postingan utama di `data[]`. Dalam tahap pilihan manual, tawarkan **Impor pilihan** dan **Muat lagi** dengan batas biaya yang jelas. Pembatalan membuang kandidat. Jangan menyebut hasil sebagai “baru dari HP”. Impor pilihan tidak menggeser penanda. Setelah urutan tervalidasi, gunakan aturan posisi di bawah untuk satu kali **Cek** tanpa konfirmasi per postingan.
5. **Putuskan X** membatalkan proses, melepas akses sementara, membuang pengikat akun serta penanda X dan menghentikan permintaan. Sediakan petunjuk [pencabutan akses aplikasi di X](https://help.x.com/en/managing-your-account/connect-or-revoke-access-to-third-party-apps). Tinjau retensi data hasil API saat akses berakhir. Pertahankan data pribadi pengguna dan pengaturan sumber lain.

### Penanda posisi bila urutan simpan sudah tervalidasi

Gunakan pola [src/background/startup.js](../src/background/startup.js) dengan status terpisah. Usulkan `loot:xSync` di `chrome.storage.local` untuk preferensi, pengikat akun lokal tersamar, `head`, `recent` (maksimal lima kunci berurutan), `empty`, waktu cek sukses dan ringkasan hasil. Batasi status proses di `chrome.storage.session` ke ID proses, generasi pembatalan dan progres. Jangan jadikan `next_token` penanda permanen. Hindari mencatat ID privat yang dikecualikan. Seluruh status berada di luar kartu, pencarian dan ekspor.

1. **Titik awal.** Ambil halaman pertama yang valid, misalnya 20 entri. Catat kunci pertama yang layak dan tetangganya, tanpa mengimpor riwayat. Hanya tandai `empty` jika respons awal memastikan nol hasil tanpa galat atau halaman lanjutan. Semua entri tersaring tidak berarti daftar kosong. Daftar tiba-tiba kosong sesudah berisi perlu pemeriksaan ulang sebelum mengganti penanda.
2. **Pemeriksaan berikutnya.** Mulai dari atas, gabungkan halaman sesuai urutan API dan pertahankan kemunculan pertama tiap kunci. Cari `head` dari cek sukses terakhir, termasuk bila kartu lokalnya kemudian dihapus. Jangan berhenti pada kartu desktop yang kebetulan sudah ada. Bila `head` hilang, gunakan kecocokan pertama dari dua kunci berurutan di `recent` yang masih berdampingan dalam urutan sama. Bila urutan bergeser, simpan ulang mengacaukan batas atau bukti kurang, tahan penanda dan tawarkan pilihan manual. Setelah titik awal kosong, baca sampai akhir daftar sebelum mengimpor.
3. **Batas pekerjaan.** Usulan awal maksimal tiga halaman berisi masing-masing 20 entri per cek, tunduk pada anggaran yang lebih kecil. Hentikan jika token berulang, halaman rusak, anggaran habis, atau batas lama belum ditemukan. Tampilkan **Daftar belum lengkap**. Pertahankan posisi lama. Tawarkan cek ulang, impor pilihan atau tindakan eksplisit untuk menetapkan titik awal baru yang melewati riwayat lama.
4. **Urutan.** Ambil hanya entri sebelum batas. Untuk kartu baru gunakan `at` waktu diterima Loot dan `sortAt = waktuCek - indeks` dalam milidetik untuk menjaga urutan relatif kumpulan baru. Pertahankan tanggal kartu lama. Waktu impor hanya perkiraan untuk filter dan Rekap. Terapkan [aturan 24 jam Loot](ARCHITECTURE.md#aturan-sinkronisasi) pada waktu simpan yang benar-benar tersedia. Tanpa waktu tersebut hanya posisi yang dapat dipakai, tanpa jaminan usia persis.
5. **Selesai.** Perbarui `head` dan `recent` dari awal daftar yang layak, termasuk bila semua kandidat duplikat atau bertanda hapus. Lakukan hanya sesudah seluruh kandidat diperiksa dan penulisan berhasil. Jika terputus setelah kartu tertulis, ulangi dari penanda lama dengan deduplikasi. Abaikan balasan proses yang sudah dibatalkan.

Contoh sintetis dengan batas lama A dan urutan X **C, B, A, D**. C sudah masuk dari desktop dan B disimpan di HP sebelum C. Tambahkan B saja, pertahankan A dan C, lewati D, lalu pindahkan batas ke C. Cek ulang memberi nol kartu baru. Tanpa batas awal yang sah, kehadiran C di Loot saja tidak cukup.

## Dari hasil baca ke satu kartu

### Identitas dan penyaringan

- Gunakan `readXPost(href, kartuAsal)` untuk calon aksi web. Ikat permalink ke postingan pemilik kontrol sebelum membaca teks. Untuk API, validasi `data[i].id` sebagai string desimal tanpa konversi ke `Number`. Bentuk `https://x.com/i/status/<id>` lalu panggil `readXPost(href)`. Di worker, wajibkan `parsePost(url, 'X')` menghasilkan kunci sama dengan `x:<id>`. Tolak masukan ambigu atau host tiruan.
- Contoh sintetis `https://twitter.com/contoh/status/9007199254740993/photo/1?s=20` dan `https://x.com/i/status/9007199254740993/video/2` menghasilkan **satu** `x:9007199254740993`. Perubahan handle, parameter pelacak dan nomor media tidak mengubah kunci. Jangan menggabungkan ID berbeda karena teks atau media serupa.
- **Repost** mengikuti ID utama yang benar-benar dikembalikan X atau permalink target terkonfirmasi. Jika X mengembalikan postingan asal, gunakan ID asal. Bila yang dikembalikan ID repost berbeda, jangan menggantinya diam-diam. **Quote** memakai ID pengutip dan **balasan** memakai ID balasan saat itulah targetnya. Jangan membuat kartu tambahan dari referensi, induk percakapan, tautan dalam teks atau `includes`. Validasi kasus repost lintas web/API sebelum menjanjikan penyatuan.
- Untuk memeriksa keterlihatan, usulkan `expansions=author_id` dan `user.fields=protected`. Cocokkan ID penulis dengan `includes.users`, bukan posisi array. Lewati postingan dilindungi, dibatasi, tidak tersedia atau yang aksesnya tidak dapat dipastikan. Jangan mencoba akun lain. [Referensi endpoint](https://docs.x.com/x-api/users/get-bookmarks) menampilkan `post.fields` dan `referenced_posts`, sedangkan [contoh baca](https://docs.x.com/x-api/posts/bookmarks/quickstart/bookmarks-lookup) dan [kamus data](https://docs.x.com/x-api/fundamentals/data-dictionary) memakai `tweet.fields` dan `referenced_tweets`. Pastikan bentuk respons dan parameter yang diterima sebelum menetapkan pemetaan.
- Usulkan kartu minimal melalui `capturedItem(target, '', waktuCek)` dengan URL netral sebagai judul pengganti. Buang isi respons setelah dipakai. Jangan menyimpan teks, handle, media atau nama folder dari API pada tahap awal. Jika kelak disetujui, ambil metadata hanya dari target utama, gunakan `textContent` dan validasi pratinjau lokal melalui `isThumbnail`.

### Antrean penulisan dan penghapusan

Ambil halaman di luar antrean tulis. Di dalam `serialize` pada worker, periksa lagi proses, akun dan persetujuan, lalu baca ulang kartu, alias dan penanda sebelum menulis. Gunakan [src/background/capture.js](../src/background/capture.js), [src/core/trash.js](../src/core/trash.js) dan [aturan cadangan](../src/core/backup.js) sebagai acuan.

| Kondisi saat menulis | Keputusan yang diusulkan |
| --- | --- |
| Kartu aktif atau alias Web lama | Rencanakan `planLinkUpgrades` untuk target terkait dan tulis dengan `commitCaptures`. Pertahankan waktu awal, catatan, favorit, sematan, topik termasuk pilihan kosong, transkrip dan waktu buka. Jangan timpa judul baik dengan URL. Setelah ada simpanan mandiri, lepaskan `bookmarkIds` seperti `shareToLoot` agar edit bookmark browser tidak memindahkan kartu. Pertahankan artikel offline pada URL Web persisnya dan pisahkan klip. |
| Sampah aktif | Impor daftar melewati `removed`, juga pada alias. Jangan memperpanjang 30 hari atau membongkar `trash`. **Pulihkan** tetap tersedia selama `inTrash` berlaku. |
| Dihapus permanen atau kedaluwarsa | Hormati `{removed:true, removedAt}` dan periksa `previousWebRemoval` untuk URL masukan serta kanonis dengan menyertakan kunci `removedWeb:` dalam pembacaan. Hash lama hanya bisa dicocokkan dengan URL persis yang diketahui. Alias historis berbeda yang tinggal berupa hash mungkin tidak terdeteksi. |
| Muncul lagi di daftar | Posisi baru dan waktu impor tidak membuktikan simpan ulang setelah `removedAt`. Jangan hidupkan otomatis. Gunakan **Simpan ke Loot** eksplisit. Jika kelak ada bukti aksi native baru sesudah penghapusan, ikuti pemulihan metadata yang masih berlaku. Jangan mengambil isi dari penanda permanen. |
| **Hapus semua** atau respons terlambat | Batalkan proses X dan naikkan generasi pembatalan sebelum mengubah kartu. Pertahankan preferensi, posisi cek dan penanda penghapusan. Jangan mengubah jadwal Facebook/Threads, preferensi bookmark browser, OCR, analisis lokal atau tampilan. |

**Syarat sebelum rilis** — Bedakan pembatalan Bookmark dari penghapusan postingan oleh penulis. Hilang dari daftar saja tidak membuktikan salah satunya. Putuskan cara memenuhi kewajiban X saat postingan dihapus, diedit atau menjadi privat, termasuk untuk ID, indeks, Sampah, penanda dan ekspor. Lacak asal data API secara terpisah dari catatan pengguna. Ekspor versi 1 saat ini menyertakan kartu aktif. Jangan mengaktifkan impor persisten sampai aturan retensi, pemutakhiran dan pemulihan disepakati, termasuk bila laptop lama luring.

## Bila pemeriksaan gagal

Ikuti [kode respons X](https://docs.x.com/x-api/fundamentals/response-codes-and-errors) dan [header pembatasan](https://docs.x.com/x-api/fundamentals/rate-limits). Laporkan hitungan dan sebab singkat tanpa isi respons, URL privat atau identitas akun. Jangan majukan penanda saat gagal.

| Gejala | Tindakan |
| --- | --- |
| Otorisasi dibatalkan, izin dicabut, akun berbeda, 401 atau 403 | Hentikan proses. Bedakan kebutuhan menghubungkan ulang dari scope, hak aplikasi atau konten yang ditolak. Jangan meminta izin lebih luas secara otomatis. |
| 402 kredit habis atau 429 `usage-capped` | Hentikan sampai anggaran atau siklus memungkinkan. Jangan melakukan pembelian. |
| 429 batas laju | Tampilkan waktu coba lagi dari `Retry-After` atau `x-rate-limit-reset`. Hindari pengulangan langsung. |
| 200 dengan `errors`, data tidak valid, 5xx, putus jaringan atau worker tertidur | Tandai hasil parsial atau terputus. Jangan simpulkan daftar kosong. Ulangi dari awal atas permintaan, dengan jeda bertambah untuk gangguan sementara. |
| Kuota penyimpanan habis atau penggabungan catatan melampaui 4.000 karakter | Pertahankan data asli. Laporkan kegagalan tulis tanpa menghapus koleksi. |

Jika akses daftar tidak layak, gunakan permalink lewat klik kanan atau bookmark browser di laptop. Pengguna bisa menemukan sendiri postingan HP melalui menu Bookmark X. Jangan menjanjikan impor HP, pemindaian tab sebagai cadangan, atau sinkronisasi cloud.

## Keputusan yang masih diperlukan

1. Apakah X menyetujui penggunaan ini dan cara Loot menangani penyimpanan, perubahan akses, ekspor serta penghapusan? Apakah penangkapan langsung di web diizinkan secara tertulis?
2. Siapa pemilik aplikasi dan penanggung biaya? Tetapkan batas belanja serta jumlah halaman per pemeriksaan setelah mengetahui tagihan termasuk data penulis.
3. Apakah otorisasi klien publik dan URL balik ekstensi diterima di Chrome dan Edge? Apakah pengguna menerima otorisasi tiap cek demi menghindari akses persisten?
4. Apakah bukti urutan cukup untuk mengaktifkan impor berdasarkan posisi? Jika tidak, pertahankan pilihan manual. Tunda folder dan pemeriksaan berkala sampai ada keputusan terpisah.

## QA nanti · belum dijalankan

| Tahap | Skenario dan hasil yang diharapkan |
| --- | --- |
| Simulasi sintetis | Ulangi URL X/Twitter, ID di atas batas aman bilangan, foto/video, repost, quote, balasan dan host palsu. Pastikan satu kartu per ID target sah, nol kartu dari referensi. |
| Simulasi impor lokal | Uji JSON, JSONL, CSV (koma/titik koma/tab), daftar URL TXT, dan `window.YTD.bookmarks.part0`. Pastikan penolakan ZIP/biner, `like.js`, JS/HTML arbitrer, file cadangan Loot, file kosong, file >10 MiB, >5.000 entri, JSON rusak, dan `id` numerik. Uji penyaringan `protected: true`, `type: like/retweet/reply/quote`, serta pengabaian field referensi (`referenced_tweets`, `quoted_*`, `includes.tweets`). Uji impor ulang tidak menduplikasi kartu, mempertahankan catatan/topik/favorit/sematan/`at`, dan melepas `bookmarkIds`. |
| Simulasi UI & OAuth | Buka **Koleksi → Pengaturan → Sumber data → Impor dari media sosial → X → Opsi lanjutan · API X**. Pastikan izin `identity` hanya diminta saat klik **Cek Bookmark X**, persetujuan awal selalu tidak tercentang, Client ID kosong menampilkan `Akses belum tersedia`, tombol **Putuskan X** menghapus pengikat akun tanpa menghapus kartu, dan semua teks memakai `textContent` pada tema terang/gelap serta layar sempit. Uji pesan `xSync*` ditolak dari halaman selain `library.html`. |
| Simulasi aksi | Sukses satu kali, klik ganda, batal, rollback, notifikasi milik kartu lain, pindah dokumen, folder saja dan hapus Bookmark. Hanya penambahan terkonfirmasi yang menulis. |
| Simulasi daftar | Titik awal kosong dan berisi, C/B/A/D, batas di halaman dua, halaman pendek bertoken, duplikat lintas halaman, token berulang, penanda hilang, simpan ulang dan perubahan urutan. Tidak ada impor massal tak diminta atau kemajuan pada hasil parsial. |
| Simulasi penyimpanan | Jalankan impor bersamaan dengan klik kanan, perubahan bookmark browser, penyuntingan catatan dan **Hapus semua**. Uji Sampah, kedaluwarsa, hapus permanen (`removedWeb:` termasuk bentuk netral `web:https://x.com/i/status/<id>`), pemulihan cadangan dan kuota penuh. Periksa preferensi, alias, penanda dan isolasi Facebook/Threads. |
| Simulasi akses | Batalkan otorisasi, tukar akun, cabut izin `identity`, hentikan worker di tengah tinjauan, berikan campuran `data` dan `errors`, 401/402/403/429 (`Retry-After`, `x-rate-limit-reset`, `usage-capped`)/5xx. Tidak ada kebocoran antarprofil, tab otomatis, pengulangan berbayar, token di storage atau data privat dalam log. |
| Akun dan perangkat uji dengan izin terpisah | Bandingkan postingan lama yang baru ditandai dengan postingan baru yang ditandai lebih dulu. Selang-seling desktop dan HP, ukur propagasi, ulangi lintas halaman, uji folder, repost, perubahan visibilitas dan pembatalan. Cocokkan scope, biaya dan batas nyata. Uji pengenal web hanya sesudah persetujuan terkait. |
