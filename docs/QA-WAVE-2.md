# QA lokal Loot · Gelombang 2

27 Desember 2026 · `integration/wave-2-remaining` · Commit integrasi `10915fa` · Manifes 0.31.0

**QA lokal lulus.** Seluruh 208 tes dan pemeriksaan paket di Edge berhasil. Validasi dengan akun nyata masih terbuka. Setelah pengujian, hasil QA di `91f4044` digabung ke `main` lokal. Belum ada rilis baru.

Pengujian ini menggunakan data sintetis. Edge dijalankan tanpa antarmuka dengan profil sementara, sinkronisasi browser dimatikan dan resolusi DNS eksternal diblokir. Koleksi pribadi serta sesi login pengguna tidak dipakai.

## QA-01 · Integrasi

Rincian langkah manual ada di [panduan pengujian](TESTING.md). [Laporan integrasi](INTEGRATION-WAVE-2.md) mencatat cabang dan konflik yang diselesaikan.

| Area | Cakupan pengujian lokal |
| --- | --- |
| Artikel offline dan tautan | Ekstraksi teks, daftar, kutipan dan kode. Pengabaian konten samping, formulir dan rekomendasi. Izin ditolak, navigasi saat membaca, ukuran berlebih dan hapus salinan tanpa kehilangan URL. |
| Sumber dan video | Variasi URL YouTube, Instagram, X dan TikTok. Deduplikasi tautan dari caption, kutipan dan OCR. Penggantian filter sumber, tanggal dan jenis saat memuat hasil transkrip. Waktu cuplikan dan posisi tonton terpisah. |
| Tempat | Kota dari teks dan OCR, koordinat valid, penolakan alamat tidak tepercaya, koreksi kedaluwarsa, simpan ulang dan pemulihan lintas profil simulasi. |
| Ringkas pilihan | Batas dua kartu, pembatalan, coba lagi, penyalinan dengan referensi sumber, perubahan kartu saat dialog terbuka dan akses ke Ringkas kartu. |
| Internet Wrapped | Pergantian bulan lokal, data di luar periode, pasangan lintas sumber, pengabaian kartu terhapus, pembatasan aksi dan waktu buka untuk Forgotten Gems. |
| Penyimpanan | Pemakaian bersama transkrip, penghapusan referensi terakhir, Sampah, simpan ulang Facebook dan Threads, perpindahan URL bookmark, cadangan lama dan pemulihan berulang. |

## QA-02 · Regresi

Skenario ada di [tests/sync.test.js](../tests/sync.test.js). Gunakan `node --test --test-name-pattern="^QA-0" tests/sync.test.js` untuk kasus baru dan `npm run check` untuk seluruh tes, pemeriksaan sintaks, aset dan dokumentasi.

Sebelum perubahan, 195 tes bawaan lulus. Setelah penambahan 13 tes, `npm run check` melalui perintah packaging meluluskan 208 tes tanpa kegagalan, pembatalan atau tes yang dilewati. Tes transkrip menunggu hasil asinkron muncul sebelum membaca elemen penanda. DOM, API browser, penyimpanan dan waktu disimulasikan pada skenario terkait.

## QA-03 · Performa dan ZIP

Lingkungan Windows, Intel Core i3-1215U, Node 25.8.1 dan Edge 159.0.4402.78. Ketiga benchmark dijalankan berurutan. Pencarian dan Koleksi diukur satu putaran. OCR diukur ulang setelah perbaikan. Beban mesin ikut memengaruhi hasil.

### Pencarian

`npm run benchmark` memakai 1.000 kartu. Pada 12 kueri pertama, pencarian literal menempatkan target di urutan pertama 3 kali dengan median 3,08 ms. Memory Search berhasil 12 kali dengan median 0,86 ms. Pada 12 parafrasa, Memory Search berhasil 2 kali dan pencarian gabungan 12 kali. Median gabungan 3,22 ms setelah pemuatan model 647 ms dan pengindeksan 50 ms.

### Koleksi

`npm run benchmark:collection` memeriksa pemuatan dan gulir di dua tampilan. Waktu pencarian di tabel mencakup frame tampilan. P95 menunjukkan jeda antar-frame yang mencakup 95% sampel saat menggulir.

| Kartu | Buka | Kueri umum | P95 Ringkas | P95 Galeri |
| ---: | ---: | ---: | ---: | ---: |
| 1.000 | 975 ms | 49 ms | 33,4 ms | 33,7 ms |
| 2.500 | 3.448 ms | 56 ms | 50,0 ms | 99,8 ms |
| 5.000 | 2.842 ms | 53 ms | 50,3 ms | 66,6 ms |
| 10.000 | 2.604 ms | 92 ms | 133,1 ms | 33,5 ms |

Pada 10.000 kartu, median antar-frame 16,7 ms di kedua tampilan. Ada empat jeda di atas 50 ms di Ringkas dan nol di Galeri. Pencarian semantik pertama memerlukan 1.611 ms dan berikutnya 651 ms. Ulangi pengukuran sebelum menarik kesimpulan tentang penyebab jeda atau perubahan performa antarversi.

### OCR dan klasifikasi objek

Pada pengukuran awal `npm run benchmark:ocr`, OCR tunggal dan pengenalan objek tunggal selesai. Pemindaian gabungan melaporkan satu kegagalan dari 12 thumbnail. Alat ukur menunggu hasil yang hilang hingga batas waktu. Status akhir pemindaian tidak menyertakan penyebab per gambar.

Tes dengan jam simulasi memperlihatkan masalah saat pengenalan objek membutuhkan 14 detik dan teks memerlukan 9 detik lagi. Sebelumnya kedua model berbagi batas 20 detik. Sekarang [worker](../ocr-worker.js) mengirim hasil objek sebelum OCR, lalu [pembaca](../src/intelligence/ocr-reader.js) memberi waktu 20 detik untuk tahap teks. Jika tahap teks macet, label objek tetap tersedia. Pengujian juga memeriksa bahwa operasi tunggal tetap dibatasi 20 detik. [Alat ukur](../scripts/ocr-benchmark.cjs) kini melaporkan kegagalan dari status pemindaian segera setelah terdeteksi.

Setelah perbaikan, `npm run benchmark:ocr -- --combined` menyelesaikan 12 thumbnail dalam 171,4 detik dan 12 screenshot dalam 96,4 detik. Pada pengukuran awal, OCR tunggal memerlukan 50,7 detik untuk 12 thumbnail dan 63,0 detik untuk 12 screenshot. Pengenalan objek tunggal memerlukan 89,2 detik untuk 12 thumbnail.

**Putaran penuh terakhir** dengan `npm run benchmark:ocr` berhasil menyelesaikan kelima mode secara berurutan. Dua kata acuan terdeteksi pada semua gambar dalam mode OCR tunggal dan gabungan. Keberhasilan klasifikasi dinilai dari tersedianya hasil model, tanpa mengukur ketepatan label.

| Mode · 12 gambar | Waktu total | Median jeda hasil berikutnya | CPU rata-rata | Puncak memori privat |
| --- | ---: | ---: | ---: | ---: |
| OCR thumbnail | 19,5 dtk | 1,55 dtk | 7,4% | 484,2 MiB |
| OCR screenshot | 39,3 dtk | 3,29 dtk | 10,4% | 507,7 MiB |
| Objek thumbnail | 33,1 dtk | 2,76 dtk | 10,0% | 459,1 MiB |
| Thumbnail gabungan | 31,4 dtk | 2,59 dtk | 9,4% | 474,8 MiB |
| Screenshot gabungan | 31,7 dtk | 2,63 dtk | 9,9% | 759,4 MiB |

CPU dan memori mencakup semua proses Edge dalam profil benchmark. CPU dinormalisasi terhadap keseluruhan kapasitas prosesor. Pada putaran penuh terakhir, memori privat sebelum memindai screenshot gabungan 427,2 MiB, puncaknya 759,4 MiB dan sesudah fase idle 296,8 MiB. CPU rata-rata saat idle terakhir 0,1%. Variasi antarputaran cukup besar. Durasi ini belum membuktikan dampak perbaikan terhadap kecepatan atau pengaruh resolusi gambar.

### Paket lokal

`npm run package -- --qa` menghasilkan `dist/qa/Loot-0.31.0.zip` berukuran 34.227.013 byte. SHA-256 paket QA adalah `8fbfe1fbcd9187b9221412f98ecf29f69176d517a8307df4345168a848be0d3a`. SHA-256 arsip rilis lama di `dist/` tetap sama.

`npm run qa:zip` mencocokkan daftar dan isi 72 berkas dengan sumber, lalu memuat hasil ekstrak di Edge. [Skenario browser](../scripts/extension-smoke.cjs) menggunakan tiga kartu sintetis dan memeriksa alur berikut.

- Pulihkan data versi 1, tampilkan gambar, baca artikel tanpa jaringan, filter kota, simpan koreksi tempat dan ringkas tiga kartu.
- Lampirkan VTT melalui menu kartu dengan file sintetis. Cari dua segmen di Galeri, buka tautan waktu 12 dan 32 detik, pertahankan posisi kartu 91 detik dan kembali ke Ringkas. Hanya alamat tujuan yang diperiksa.
- Ekspor gambar, koreksi dan transkrip, impor ulang tanpa duplikat, pindahkan ke Sampah dan pulihkan. Periksa laporan penyimpanan transkrip.
- Aktifkan pengenalan objek dalam profil uji, pindai gambar dengan model lokal dan periksa kata acuan OCR serta keberadaan hasil klasifikasi.
- Uji Wrapped pada lebar 390 piksel dengan tema gelap, filter bulan, periode kosong, Escape dan pengembalian fokus. Periksa gambar, informasi offline, filter sumber dan posisi YouTube di halaman popup.

## Validasi di perangkat nyata

- Periksa Save dan pembatalan dari akun Facebook serta Threads yang diizinkan, sinkronisasi HP, sesi kedaluwarsa dan pemulihan pratinjau.
- Periksa izin simpan artikel, perubahan tab dan menu klik kanan browser dengan interaksi pengguna. Uji juga clipboard sistem, navigasi keyboard lengkap dan tautan sumber eksternal.
- Cocokkan ukuran popup toolbar di Chrome dan uji pembaruan dua tab secara bersamaan. Perubahan bersamaan baru disimulasikan dari permintaan dengan revisi lama.
- Nilai ketepatan tempat, ringkasan, OCR dan klasifikasi objek pada materi uji yang diizinkan. Data sintetis hanya mengukur skenario yang disiapkan.
