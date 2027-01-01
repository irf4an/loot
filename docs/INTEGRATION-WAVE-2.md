# Laporan integrasi Loot · Gelombang 2

27 Desember 2026 · Integrasi lokal di `integration/wave-2-remaining` · [Hasil QA lokal](QA-WAVE-2.md)

## Integrasi lanjutan

Keempat cabang fitur berangkat dari `main` lokal di `2d4c22d`. Commit `4c2cd4f` menyimpan sembilan berkas perubahan Artikel offline yang saat itu masih ada di folder utama. Keempat worktree fitur tetap tersedia. Setelah QA, `main` lokal maju dari `2d4c22d` ke `91f4044` melalui fast-forward tanpa konflik. Tidak ada push ke GitHub pada tahap ini.

| Urutan | Cabang | Prasyarat | Fitur | Merge lokal |
| --- | --- | --- | --- | --- |
| 1 | `t3/transcript-search` | TXT-01 · `3bf27cd` | TXT-02 · `42997e8` | `6368a29` |
| 2 | `t3/loot-map` | MAP-01 · `a7d220e` | MAP-02 · `061f1ff` | `ae279ba` |
| 3 | `t3/bulk-summary` | SUM-02 · `ee78457` | SUM-03 · `77f186d` | `733e511` |
| 4 | `t3/internet-wrapped` | WRAP-01 · `82628f5` | WRAP-02 · `6e510f5` | `f8ce496` |

Git menandai dua konflik. Di [src/ui/library/library.js](../src/ui/library/library.js), pencarian transkrip dan hasil biasa memakai filter yang sama melalui `inScope` dan `matchesKind`, termasuk **Artikel offline**. Di [library.html](../library.html), modul ringkasan pilihan dimuat setelah `src/intelligence/summary.js`. Kontrol ringkasan dan transkrip tersedia sebelum `src/ui/library/library.js`, lalu panel Tempat memakai fungsi Koleksi yang sudah dimuat.

Commit `33dc79a` menyatukan perilaku antarfitur.

- Simpan ulang dari Facebook atau Threads mempertahankan koreksi tempat dan transkrip untuk kunci yang sama selama isi Sampah masih tersedia. Saat URL bookmark berubah, kartu lama dengan koreksi, salinan artikel atau transkrip tetap tersimpan.
- Pengaturan menghitung satu salinan per referensi transkrip yang masih dipakai, termasuk di Sampah. Cadangan versi 1 menyertakan koreksi dan segmen transkrip pada kartu aktif.
- Wrapped membuka sumber lewat tautan langsung. Klik memperbarui waktu buka lokal untuk Forgotten Gems. Halaman ini tidak mendapat akses ke aksi edit atau sync.
- [Daftar aset](../scripts/project.cjs) mencakup halaman Wrapped, CSS dan skripnya. Versi manifest tetap 0.31.0 tanpa izin tambahan pada integrasi lanjutan.

Peninjauan saat integrasi terbatas pada kode dan riwayat Git. Tahap QA berikutnya mencakup [skenario pengujian](TESTING.md), benchmark dan pemeriksaan arsip di profil terisolasi. Validasi akun nyata tetap terpisah.

## Riwayat integrasi awal

**OFF-01 dan OFF-02 sudah terhubung di `main`.** Commit `8d2e6d7` melengkapi OFF-02 dengan [pembaca artikel](../src/content/article-reader.js). Tabel di bawah mencatat urutan merge awal hingga `7a81a69`. Status terkini seluruh tiket ada di [backlog](BACKLOG.md).

### Inventaris dan urutan merge

Saat inventarisasi, keempat worktree bersih. Worktree proyek beralih dari `main` lokal di `6f72cc0` ke cabang integrasi. Commit lokal itu sudah memuat pembaca URL gelombang 1. `origin/main` masih di `c36b8a7`. Tiga worktree fitur tetap pada cabang dan commit masing-masing.

| Urutan | Cabang dan ujungnya | Basis bersama dengan main | Merge lokal | Hasil |
| --- | --- | --- | --- | --- |
| 1 | `t3/implement-src-01` · `e2b7bc3` | `6f72cc0` | `c9742ac` | SRC-01 memakai YT-01, IG-01, X-01 dan TT-01 untuk klik kanan, bookmark, migrasi Web, Sampah dan cadangan. |
| 2 | `t3/link-02` · `483c280` | `c36b8a7` | `39120e3` | LINK-01 ikut dalam commit `b779bad`. LINK-02 menambahkan menu tautan dari teks, kutipan dan OCR. Pemeriksaan duplikat memakai identitas SRC-01. |
| 3 | `t3/implement-off-02` · `5a41cf8` | `c36b8a7` | `7a81a69` | OFF-02 menyambungkan popup, Koleksi, IndexedDB, Sampah dan cadangan. Dependensi OFF-01 terpenuhi di `8d2e6d7`. |

Dua cabang terakhir berasal dari commit sebelum gelombang 1. Merge dilakukan di atas SRC-01 agar pembaca URL dan perubahan titik masuk tetap terbawa. Tidak ada cabang fitur lain yang ditemukan. SRC-02, MAP-02, WRAP-02, SUM-03 dan TXT-02 belum memiliki cabang fitur dalam inventaris awal.

### Konflik dan keputusan

Git menggabungkan dua cabang pertama secara otomatis. Saat OFF-02 masuk, ada empat bagian yang bentrok di tiga berkas.

| Berkas | Penyelesaian |
| --- | --- |
| [library.html](../library.html) | Pisahkan penutup dialog tautan dan dialog artikel. Pertahankan kedua skrip setelah `src/core/scan.js` dan sebelum `src/core/media.js`. |
| [src/ui/library/library.css](../src/ui/library/library.css) | Pertahankan aturan kedua dialog beserta tampilan layar kecil. Satukan deklarasi yang tersebar untuk `#pick .meta`, `dialog .actions` dan `#confirm.danger`. |
| [worker.js](../worker.js) | Muat `src/core/card-links.js` dan `src/core/offline.js`. Pertahankan satu penerima pesan dan antrean tulis bersama untuk ketiga aksi baru. |

Dua risiko di [src/background/capture.js](../src/background/capture.js) tidak ditandai Git.

- **Duplikat tautan.** Menu kartu tetap membuat kartu Web. Sebelum menulis, worker juga mencari kartu platform dan alias Web untuk ID konten yang sama, termasuk Sampah. Contohnya, tautan pendek YouTube dan URL halaman tonton dapat menunjuk video yang sama. Migrasi kemudian dapat mengubah kartu Web menjadi kartu platform.
- **Salinan artikel.** Validasi artikel bergantung pada URL Web persis. Migrasi melewati kartu dengan salinan offline agar tautannya tetap valid saat dibaca atau diekspor. Simpan ulang halaman atau bookmark yang lebih baru menjaga salinan yang masih dapat dipulihkan dari Sampah.

### Peninjauan statis

| Area | Temuan |
| --- | --- |
| Fungsi dan DOM | Tidak ditemukan benturan nama deklarasi global pada skrip yang dimuat bersama, atau ID HTML berulang dalam satu dokumen. `articleStatus` berada di dua dokumen berbeda. |
| Event dan pesan | `saveCardLink` dan `removeArticle` berasal dari Koleksi, `saveArticle` dari popup. Listener instalasi, startup, tab, izin dan perubahan storage memiliki tugas terpisah. Migrasi Web didaftarkan sekali pada instalasi atau pembaruan. |
| Urutan skrip | Empat pembaca URL dimuat sebelum registri `src/core/scan.js` di popup, Koleksi dan worker. Helper tautan hanya di Koleksi dan worker. Helper offline mendahului media dan cadangan. Content script serta dokumen offscreen tetap pada cakupan sebelumnya. |
| Penyimpanan | Kunci `yt:`, `ig:`, `x:` dan `tt:` terpisah dari `web:`, `fb:` dan `th:`. Artikel memakai `loot-article:` di IndexedDB, terpisah dari `loot-img:` dan `import:`. Format cadangan tetap versi 1. |
| Manifest dan berkas | [Manifest](../manifest.json) tetap 0.31.0. Hanya izin opsional `scripting` yang ditambahkan. Tidak ada tambahan host atau content script. [Daftar berkas](../scripts/project.cjs) mengambil skrip dari HTML dan impor worker. Setelah OFF-01 masuk, pembaca artikel wajib ikut dalam paket. |

### Dependensi dan tindak lanjut QA

**Tindak lanjut OFF-01 dan SRC-02.** [Pembaca artikel](../src/content/article-reader.js) kini memenuhi kontrak `extractArticle(document, url)` untuk OFF-02. Kode popup meminta izin `scripting` hanya ketika pengguna memilih simpan atau perbarui artikel. Filter sumber, penulis yang tersedia dan tautan YouTube dengan posisi tonton sudah terhubung ke popup dan Koleksi. Save bawaan dan sinkronisasi HP tetap terbatas pada Facebook dan Threads.

Daftar berikut untuk pemeriksaan manual. Hasil simulasi dicatat terpisah di [laporan QA](QA-WAVE-2.md).

- [ ] Bandingkan klik kanan, impor bookmark dan simpan dari kartu untuk beberapa URL dari konten yang sama. Periksa catatan, topik, posisi YouTube, kartu di Sampah dan penanda hapus permanen.
- [ ] Periksa tautan di caption, kutipan, OCR album dan pasangan Facebook–Threads. Coba sumber yang berubah ketika dialog terbuka.
- [ ] Periksa Save bawaan dan sync Facebook serta Threads, termasuk batal, gagal dan penyimpanan ulang.
- [ ] Periksa pembaca artikel, penolakan izin, pergantian tab, batas 1 MiB, baca lokal, penghapusan salinan dan pemulihan Sampah.
- [ ] Periksa filter sumber baru dan pembukaan tautan YouTube mengikuti [skenario QA](TESTING.md).
- [ ] Periksa ekspor dan pemulihan cadangan lama serta baru, termasuk artikel dan gambar. Tinjau fixture yang memuat skrip secara manual dan kelengkapan ZIP pada tahap QA.

### Penyatuan tiga cabang awal ke main

Setelah OFF-01 dan SRC-02 disimpan dalam commit `8d2e6d7`, `main` lokal maju dari `6f72cc0` ke commit tersebut lewat fast-forward dari `integration/wave-2`. Ketiga worktree fitur yang sudah bersih dihapus setelah seluruh commit tergabung. Semua cabang tetap tersedia. Pengembangan berlanjut di folder utama Loot.

Pengujian, benchmark, pembuatan paket dan push ke GitHub belum dilakukan.
