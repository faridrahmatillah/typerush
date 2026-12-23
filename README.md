# TypeRush

Tes kecepatan mengetik di browser: pilih **Kata Indonesia** atau **Kode**, pilih durasi **15 / 30 / 60 detik**, lalu lihat **WPM**, **akurasi**, dan **grafik konsistensi per detik**. Rekor tersimpan otomatis di browser kamu.

> Demo: **https://faridrahmatillah.github.io/typerush/**  
> (link aktif setelah repo di-push dan GitHub Pages diaktifkan)

![Pratinjau TypeRush](assets/preview.svg)

## Fitur

- **Dua mode teks**
  - *Kata Indonesia* — 130 kata yang diacak tanpa pengulangan berurutan.
  - *Kode* — potongan JavaScript/HTML/JSX yang disambung sampai ≥ 640 karakter.
- **Tiga durasi** — 15s, 30s, 60s. Timer mulai saat huruf pertama diketik (bukan saat klik).
- **Metrik yang jujur**
  - **WPM** standar: 1 kata = 5 karakter *benar*, dihitung terhadap waktu berjalan.
  - **Akurasi** dari semua tombol yang ditekan, termasuk yang salah lalu dihapus (backspace tidak mengurangi hitungan).
- **Layar ketik 3 baris** ala monkeytype — baris aktif otomatis menggulir, caret menyala saat mengetik dan berkedip saat jeda.
- **Grafik konsistensi** — bar WPM tiap detik (snapshot tiap 250 ms), bar terakhir berwarna cyan.
- **Rekor lokal per mode & durasi** di `localStorage` (`typerush:best:v1`), plus badge "Rekor baru!" saat memecahkan rekor.
- **Kontrol lengkap** — `Enter` di layar hasil untuk mengulang, `Esc` kapan pun untuk reset, klik di mana pun untuk fokus ke area ketik.
- **Anti curang sederhana** — paste, drag-drop, tombol panah/Home/End, dan shortcut Ctrl/Cmd+A/V/C/X/Z/Y diblokir.
- **Responsif & aksesibel** — input transparan menutupi area ketik (keyboard HP muncul normal), `aria-pressed` pada tab, `prefers-reduced-motion`, `noscript` notice, tanpa horizontal overflow di 390px.
- **Tanpa framework** — HTML + Tailwind CSS v4 (build lokal) + Vanilla JS (ES Modules), 0 dependency runtime.

## Cara menjalankan

Halaman memakai `<script type="module">`, jadi buka lewat server lokal (bukan `file://`):

```bash
# opsi 1 — tanpa install apa pun
npx serve .

# opsi 2 — Python
python -m http.server 8080

# opsi 3 — VS Code: ekstensi "Live Server" → Go Live
```

Lalu buka `http://localhost:8080` (atau port yang ditampilkan).

### Development CSS

CSS hasil build sudah ikut di-commit (`assets/style.css`), jadi halaman langsung jalan tanpa build. Kalau mengubah class Tailwind di `index.html` / `js/main.js` atau token di `src/input.css`:

```bash
npm install
npm run dev     # watch mode: src/input.css -> assets/style.css
npm run build   # build minified sekali jalan
```

### Test

Logika murni ada di `js/core.js` dan diuji dengan test runner bawaan Node (tanpa dependency test tambahan):

```bash
npm test
```

Mencakup: validasi daftar kata & snippet, PRNG deterministik, generator kata/kode (jumlah, tanpa duplikat berurutan, panjang minimum), pewarnaan karakter, hitung karakter benar, rumus WPM & akurasi, format timer, ringkasan run, deret WPM per detik, serta penyimpanan/penulisan rekor (termasuk input tidak valid).

## Struktur proyek

```text
typerush/
├── index.html            # markup halaman (Tailwind utility + panel hasil)
├── src/input.css         # sumber Tailwind v4 + tema gelap ungu/cyan + animasi caret/bar
├── assets/
│   ├── style.css         # hasil build Tailwind (di-commit)
│   ├── favicon.svg
│   └── preview.svg       # gambar pratinjau untuk README & og:image
├── js/
│   ├── core.js           # fungsi murni: generator teks, WPM, akurasi, grafik, rekor
│   └── main.js           # state tes, input, caret & scroll, timer, render grafik, localStorage
├── test/core.test.js     # unit test (node:test)
├── package.json
└── README.md
```

## Catatan teknis

- **Cara menghitung WPM:** `correctChars / 5 / (elapsedMs / 60000)`, dibulatkan. Hanya karakter yang sama persis dengan target yang dihitung.
- **Cara menghitung akurasi:** `(keystrokes - errors) / keystrokes × 100`. `errors` hanya bertambah saat karakter *baru* diketik salah; backspace lalu mengetik ulang yang benar tidak mengembalikan error yang sudah terjadi.
- **Grafik konsistensi:** snapshot `{ t, correct }` direkam tiap 250 ms; `buildWpmSeries` mengubahnya menjadi satu bar WPM per detik, dibatasi durasi tes.
- **Rekor:** disimpan per kunci `${mode}:${duration}` di `localStorage`; kalau storage diblokir (mode privat), tes tetap jalan tanpa rekor.
- **Privasi:** tidak ada server, tidak ada analytics, tidak ada data yang dikirim ke mana pun. Semua berjalan di browser.
- **Keamanan render:** teks target ditulis lewat `textContent`, bukan `innerHTML`.

## Lisensi

[MIT](LICENSE) © Farid Rahmatillah
