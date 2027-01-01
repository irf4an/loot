# ASR-01 · Transkripsi lokal untuk video dan audio milik pengguna

Implementasi eksperimental, belum divalidasi di perangkat nyata.

## Cara pakai

1. Pilih kartu video yang sesuai di Koleksi. Di menu **⋯**, pilih **Transkripsi lokal**.
2. Pilih bahasa yang diucapkan dan file video atau audio lokal milikmu yang memiliki garis waktu sama. Loot tidak mengambil video dari tautan platform atau memeriksa kecocokan isi file.
3. Klik **Mulai**. Bila paket bahasa perlu diunduh, ikuti petunjuk browser dan klik **Mulai** kembali setelah siap.
4. Biarkan tab terbuka. Pemutaran berjalan tanpa suara. Tombol **Batalkan** menghentikan sesi di Loot. Unduhan paket yang sudah dimulai browser mungkin tetap berlanjut.
5. Periksa kata-kata dan estimasi waktu. Klik **Simpan transkrip**. Bila sudah ada transkrip, konfirmasikan penggantian. Menutup dialog sebelum menyimpan tidak mengganti transkrip lama.
6. Cari kata yang diucapkan dari halaman Koleksi. Untuk YouTube, pilih penanda waktu pada cuplikan yang cocok untuk menuju bagian terkait. Gunakan **⋯ → Hapus transkrip** untuk menghapus teksnya.

## Persyaratan dan batas

- Memerlukan dukungan browser untuk [pengenalan lokal](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally), [paket bahasa](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/install_static) dan [pengenalan dari jalur audio](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/start). Daftar bahasa pada menu adalah pilihan untuk dicoba. Dukungan aktual ditentukan saat memeriksa paket di perangkat.
- Audio harus bisa diputar oleh browser. Jika browser, format atau bahasa tidak didukung, gunakan **⋯ → Lampirkan transkrip** dan pilih subtitle SRT atau VTT UTF-8 hingga 2 MiB.
- Pemrosesan berlangsung mengikuti pemutaran 1×. Perkiraan untuk video 10 menit adalah sekitar 10 menit ditambah penyiapan model dan penyelesaian teks. Ini estimasi desain, belum hasil benchmark.
- Tidak ada bobot model ASR yang dibundel Loot. Ukuran unduhan dan RAM mesin suara bergantung pada browser dan bahasa. Loot memproses satu file per dialog lewat URL objek dan jalur audio tanpa menyalin seluruh file ke penyimpanan. Batas data segmen 2 MiB atau 25.000 segmen. Batas ini tidak mencakup memori pemutar, model atau tampilan pratinjau. Pengukuran RAM dan ukuran unduhan aktual masih menunggu QA.
- Penanda waktu mengikuti peristiwa ucapan dan posisi pemutar sehingga dapat bergeser. Suara bertumpuk, musik dan jeda panjang bisa memengaruhi hasil. Jika pengenalan berhenti sebelum pemutaran selesai, hasil parsial tidak disimpan.
- Loot tidak meminta mikrofon dan tidak menyediakan jalur pengenalan cloud. File media tidak ikut cadangan. Teks dan waktu yang kamu simpan mengikuti format transkrip TXT-01 dan ikut ekspor JSON. Jaga kerahasiaan file cadangan.
