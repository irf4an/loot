# Loot · Daftar tugas paralel

Dasar perencanaan v0.31.0. Pada tabel implementasi, **☑** berarti sudah di `main` lokal. **☐** berarti belum tergabung. Lihat [hasil QA lokal](QA-WAVE-2.md) dan [status rilis](../ROADMAP.md).

## Cara membagi pekerjaan

Satu tiket untuk satu agent. Pilih tiket dengan dependensi yang sudah terpenuhi. Untuk sesi ini, pengujian dan pembuatan ZIP dikumpulkan di tahap terakhir sesuai permintaan pengguna. Jangan tandai fitur siap rilis hanya karena modulnya sudah ditulis.

**Prompt siap salin** — ganti ID sesuai tugas.

> Kerjakan tiket YT-01 di docs/BACKLOG.md. Baca AGENTS.md dan docs/ARCHITECTURE.md. Implementasikan hanya lingkup tiket ini, pertahankan perubahan agent lain dan jangan ubah file bersama di luar jatah tiket. Pengujian serta packaging ditunda ke tahap QA. Laporkan file yang berubah, cara memanggil modul, batasan dan kasus yang perlu diuji nanti. Jangan commit atau push.

**Integrasi gelombang 2.** Gunakan `main` lokal untuk pengembangan dan QA gabungan. Hasil integrasi hingga `91f4044` mencakup penyempurnaan Artikel offline, Internet Wrapped, Ringkas pilihan dan pencarian transkrip. Lihat [laporan integrasi](INTEGRATION-WAVE-2.md) untuk urutan commit dan penyelesaian konflik.

## Gelombang 1 · Modul mandiri

Setiap baris hanya menulis file di kolom terakhir. File JS baru berada di root ekstensi. Ikuti pola skrip klasik Manifest V3 di repo. Hindari efek samping saat file dimuat. Penyambungan ke ekstensi dilakukan di gelombang 2.

### P4 · Platform baru

| Tiket | Hasil yang diserahkan | File baru dan fungsi |
| --- | --- | --- |
| ☑ YT-01 | Kenali video YouTube, Shorts dan youtu.be. Satukan variasi URL berdasarkan ID video. Pisahkan posisi tonton dari identitas video. Abaikan halaman kanal dan playlist tanpa video. | `src/platforms/youtube/youtube.js` · `readYouTube` |
| ☑ IG-01 | Kenali post, Reel dan carousel Instagram. Pertahankan satu identitas untuk satu post saat slide berubah. Abaikan profil dan Story. | `src/platforms/instagram/instagram.js` · `readInstagram` |
| ☑ X-01 | Kenali post X dan Twitter berdasarkan ID status. Satukan variasi URL foto/video. Ambil penulis dan isi post utama tanpa mencampur balasan atau kutipan. | `src/platforms/x/x-post.js` · `readXPost` |
| ☑ TT-01 | Kenali URL TikTok video dan foto. Ambil ID, kreator dan caption. Untuk tautan pendek yang belum terurai, pertahankan jalur simpan Web tanpa menebak ID. | `src/platforms/tiktok/tiktok.js` · `readTikTok` |

**Kontrak empat modul.** Fungsi menerima `(href, root)`. Parameter kedua opsional, berupa elemen post yang dipilih atau dokumen halaman detail. Tanpa DOM, identitas dan URL tetap bisa dibaca. Kembalikan `null` jika URL tidak dikenal. Jika cocok, kembalikan `{ source, key, url }` dengan tambahan opsional `author`, `title`, `positionSeconds` dan `previewUrl`. Gunakan pasangan `YouTube/yt:`, `Instagram/ig:`, `X/x:`, `TikTok/tt:` diikuti ID konten. Gunakan URL HTTPS dengan hostname yang divalidasi. Hilangkan pelacak. Isi hanya data yang tersedia dan terkait konten itu. Jangan simpan URL pratinjau sementara sebagai gambar permanen.

Modul ini menyiapkan pengenalan konten saat pengguna menyimpan lewat Loot. Dukungan tombol Simpan bawaan dan impor daftar dari HP punya tiket tersendiri. Tidak perlu membuka tab, mengirim permintaan jaringan, menambah izin atau menulis ke penyimpanan di empat modul ini.

### Fitur lintas platform dan P5

| Tiket | Hasil yang diserahkan | File baru |
| --- | --- | --- |
| ☑ LINK-01 | Ekstrak tautan dari caption, kutipan dan OCR album. `extractCardLinks(item)` menghasilkan daftar URL HTTP(S) unik dengan sumber teksnya. Buang tanda baca penutup, abaikan URL kartu sendiri dan jangan buka tautan otomatis. | `src/core/card-links.js` |
| ☑ OFF-01 | Siapkan salinan artikel untuk dibaca offline. `extractArticle(document, url)` mengembalikan judul, URL asal dan blok teks berurutan termasuk subjudul, daftar serta potongan kode. Abaikan navigasi, formulir, komentar dan skrip. Kembalikan kosong jika isi tidak tersedia. | `src/content/article-reader.js` |
| ☑ WRAP-01 | Hitung rekap bulanan dan tahunan lewat `buildRecap(items, from, until)`. Hasil mencakup jumlah simpanan, tren per periode, sumber, topik dan kreator teratas. Gunakan waktu lokal, batas akhir eksklusif, kartu aktif dan pasangan yang sudah dikelompokkan. Jangan mengartikan waktu buka terakhir sebagai jumlah kunjungan. | `src/ui/recap/recap.js` |
| ☑ SUM-02 | Siapkan ringkasan beberapa kartu yang dipilih. `summarizeSelection(entries, signal)` memakai fungsi lokal di `src/intelligence/summary.js`, menggabungkan poin serupa dan menjaga referensi kunci kartu asal. Dukung pembatalan. Jangan menulis catatan otomatis. | `src/intelligence/selection-summary.js` |
| ☑ TXT-01 | Baca transkrip WebVTT dan SRT yang disediakan pengguna. `parseCaptions(text)` menghasilkan segmen teks dengan waktu mulai dan akhir. Rapikan pengulangan subtitle, pertahankan urutan dan abaikan markup aktif. | `src/core/captions.js` |

## Gelombang 2 · Integrasi ke produk

**Satu agent integrasi pada satu waktu** untuk baris yang menyentuh file yang sama. Agent modul lain tetap bisa bekerja paralel. Untuk setiap integrasi, hubungkan skrip di titik masuk yang sesuai. Jika ada aset atau CSS baru, periksa daftar berkas paket di `scripts/project.cjs`. Pertahankan klik kartu langsung ke sumber, ID lama, Sampah, preferensi dan cadangan lama.

| Tiket | Tunggu | Fitur yang bisa dipakai | Area utama |
| --- | --- | --- | --- |
| ☑ SRC-01 | Minimal satu modul platform | Daftarkan modul yang siap. Sambungkan klik kanan Simpan ke Loot ke sumber yang dikenali. URL lain tetap masuk Web. Tangani tautan lama yang sudah tersimpan sebagai Web tanpa membuat kartu ganda atau menghilangkan catatan. | `src/core/scan.js`, `src/background/capture.js`, `worker.js`, `src/core/backup.js`, titik masuk |
| ☑ SRC-02 | SRC-01 | Tampilkan sumber, penulis, filter dan tautan di popup serta Koleksi. Buka video pada posisi yang disimpan bila tersedia. Ulangi SRC-01 dan SRC-02 untuk modul yang menyusul. | `library.*`, `index.html`, `popup.*`, `src/intelligence/discovery.js` |
| ☑ LINK-02 | LINK-01 | Tampilkan tautan yang ditemukan di menu kartu. Pengguna bisa salin atau simpan satu tautan sebagai kartu Web tanpa duplikat. | `library.*`, `src/background/capture.js`, `worker.js` |
| ☑ OFF-02 | OFF-01 | Aksi simpan artikel offline dari tab aktif, baca dan hapus salinan lokal, tampilkan ukuran serta status. Terangkan izin yang dibutuhkan sebelum memperluas akses. Sertakan siklus Sampah dan ekspor/pemulihan. | `src/background/capture.js`, `worker.js`, penyimpanan, `src/core/backup.js`, `library.*` |
| ☑ WRAP-02 | WRAP-01 | Tambahkan halaman Internet Wrapped dengan pilihan bulan/tahun, rekap visual, kondisi data kosong dan pintasan ke simpanan terkait. | `wrapped.html`, `src/ui/recap/wrapped.js`, `src/ui/recap/wrapped.css`, tautan dari Koleksi dan paket |
| ☑ SUM-03 | SUM-02 | Tambahkan Ringkas pilihan di mode pilih massal. Tampilkan poin beserta tautan sumber, Salin dan Batalkan. Pertahankan Ringkas kartu yang sudah ada. | `library.*` |
| ☑ TXT-02 | TXT-01 | Lampirkan berkas subtitle ke video, cari isi transkrip dan buka posisi yang cocok bila platform mendukungnya. Sertakan penghapusan dan cadangan. | `library.*`, `src/intelligence/discovery.js`, `worker.js`, `src/core/backup.js` |

## Gelombang 3 · Pekerjaan yang perlu keputusan atau validasi akses

Tiket kajian boleh dimulai paralel sekarang di dokumen masing-masing. Hasilnya rancangan dan batas teknis, bukan janji fitur sudah berfungsi.

| Tiket | Cakupan | Hasil |
| --- | --- | --- |
| ☑ YT-02 | Watch Later dan playlist YouTube (impor CSV Takeout + cek manual API opsional untuk playlist biasa; tanpa auto-sync HP) | [docs/yt-sync.md](yt-sync.md) |
| ☑ IG-02 | Daftar Saved Instagram (impor ulang lokal JSON Saved Pusat Akun & tautan pilihan desktop) | [docs/ig-sync.md](ig-sync.md) |
| ☑ X-02 | Bookmark X (impor file lokal JSON/JSONL/CSV/TXT/YTD + cek manual API v2 opsional; tanpa auto-sync/folder privat) | [docs/x-sync.md](x-sync.md) |
| ☑ TT-02 | TikTok Favorites (impor ulang lokal JSON ekspor resmi & tautan pilihan desktop; tanpa auto-sync/tautan pendek) | [docs/tt-sync.md](tt-sync.md) |
| ☑ IG-03 | Simpan Instagram dari browser, termasuk carousel dan Reel. | [Konfirmasi desktop](ARCHITECTURE.md#simpan-langsung-dari-browser) |
| ☑ X-03 | Markah di X dan Twitter, pisahkan kutipan dari postingan asal. | [Konfirmasi desktop](ARCHITECTURE.md#simpan-langsung-dari-browser) |
| ☑ YT-03 | Tonton nanti dari kartu, menu dan pemilih playlist YouTube. | [Konfirmasi desktop](ARCHITECTURE.md#simpan-langsung-dari-browser) |
| ☑ TT-03 | Favorit video dan foto TikTok. | [Konfirmasi desktop](ARCHITECTURE.md#simpan-langsung-dari-browser) |
| ☑ IG-04 | Sync HP dari Semua postingan tersimpan Instagram. | [Tab terbuka](ARCHITECTURE.md#sync-hp-dari-tab-terbuka) |
| ☑ X-04 | Sync HP dari Markah X. | [Tab terbuka](ARCHITECTURE.md#sync-hp-dari-tab-terbuka) |
| ☑ YT-04 | Sync HP dari Tonton Nanti YouTube. | [Tab terbuka](ARCHITECTURE.md#sync-hp-dari-tab-terbuka) |
| ☑ TT-04 | Sync HP dari Favorit di profil sendiri. | [Tab terbuka](ARCHITECTURE.md#sync-hp-dari-tab-terbuka) |
| ☐ AND-01 | Android Share untuk URL, teks dan gambar dari aplikasi HP. Pisahkan penyimpanan di HP dari cara mengirimnya ke desktop. | `docs/android-share.md` |
| ☑ CLOUD-01 | Cloud Sync pribadi PC dan laptop lewat Login Google, Worker dan D1. Implementasi lokal. Pemasangan dan QA tertunda. | [Panduan dan batasan](cloud-sync.md) |
| ☑ ASR-01 | Transkripsi eksperimental dari file pengguna ke segmen TXT-01. Validasi perangkat dan pengukuran memori masih tertunda. | [Panduan](local-transcription.md) |

Untuk keempat kajian platform, dokumentasikan terpisah kemungkinan menangkap Save di desktop dan membaca simpanan HP. Cantumkan sumber resmi, izin, indikator sukses atau batal, urutan simpanan, batas akses, risiko akun privat dan alternatif jika sync tidak tersedia. Pertahankan akses lokal per profil dan jangan menyalin kredensial atau sesi.

## Tahap terakhir · Integrasi bersama dan pengujian

Checklist ini mencatat QA lokal dengan data sintetis. Pengujian perangkat serta akun nyata dan rilis tetap terpisah.

- [x] **QA-01** — Periksa [integrasi gabungan](INTEGRATION-WAVE-2.md) sesuai [skenario QA](TESTING.md), termasuk fitur yang berbagi filter, menu, penyimpanan dan cadangan.
- [x] **QA-02** — Tambahkan tes otomatis dengan data sintetis. Periksa regresi Facebook dan Threads, deduplikasi, preferensi, pencarian, Sampah dan pemulihan cadangan versi lama. Jalankan `npm run check`.
- [x] **QA-03** — Jalankan benchmark yang relevan dan `npm run package -- --qa`. Uji ZIP hasil ekstrak di profil terisolasi dengan `npm run qa:zip`. Pisahkan hasil simulasi dari validasi perangkat serta akun nyata yang diizinkan.
