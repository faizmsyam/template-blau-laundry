# Blau

Contoh project untuk FMS Design System: landing responsif, halaman masuk, akun pelanggan, dan admin untuk sebuah laundry antar jemput. Murni HTML, CSS, dan JavaScript. Tidak ada framework, build, atau server yang harus dipasang.

![Landing](docs/landing.jpg)
![Admin](docs/admin.jpg)

## Menjalankan

Buka `index.html` di browser. Bisa juga lewat server lokal:

```bash
python3 -m http.server 8000
# atau
php -S localhost:8000
```

Kalau browser memisahkan penyimpanan tiap berkas `file://`, status masuk tidak terbawa antar halaman. Admin akan memberi tahu dan menampilkan perintah di atas.

| Akun contoh | Email | Kata sandi | Akses |
| --- | --- | --- | --- |
| Pemilik | `pemilik@blau.test` | `jemuran123` | Semua menu, masuk memakai kode OTP |
| Kasir | `kasir@blau.test` | `jemuran123` | Ringkasan, pesanan, pelanggan; layanan hanya baca |
| Pelanggan | `pelanggan@blau.test` | `jemuran123` | Pesanannya sendiri |

Kode OTP muncul sebagai simulasi email di halaman masuk. Kode lacak contoh: `BL-CUC1AN`.

## Halaman

| Berkas | Isi |
| --- | --- |
| `index.html` | Jemuran interaktif yang menghitung harga, daftar harga, lacak pesanan, form jemput dengan nota langsung |
| `masuk.html` | Masuk, daftar, verifikasi email, OTP, lupa sandi, jeda setelah 5 kali salah |
| `akun.html` | Pesanan berjalan, riwayat, pesan lagi, profil, ganti sandi, verifikasi dua langkah |
| `admin.html` | Ringkasan, papan dan tabel pesanan, timbang, pembayaran, nota, ekspor CSV, pelanggan, layanan, tim, tampilan |

Pesanan dari landing langsung muncul di admin, juga di tab lain. Harga, nama usaha, dan tema yang diubah di admin langsung berlaku di landing.

## Struktur

```
assets/
  fms/      FMS Design System 1.1 yang sudah dibangun dengan tema Blau, plus font
  css/      app.css untuk semua halaman, sisanya satu berkas per halaman
  js/
    boot.js       tema dan mode gelap, sebelum halaman digambar
    api.js        lapisan data dan autentikasi (pengganti server)
    seed.js       data dan akun contoh
    hash.js       PBKDF2-SHA-256
    ui.js         HTML aman, format, form, toast, penjaga halaman
    landing.js, auth.js, account.js, admin*.js    logika per halaman
    clothesline.js, drum.js, garments.js, letters.js    jemuran, mesin cuci, pakaian, pengatur tema
tests/      aturan lapisan data, jalankan: node --test
```

## Penting: autentikasi di sini adalah simulasi

Tanpa server, akun, sesi, dan pesanan tersimpan di `localStorage` browser masing-masing. Kata sandi memang di-hash dan hak akses diperiksa di setiap panggilan, tetapi siapa pun bisa mengubah isi browsernya sendiri. Jangan pakai versi ini untuk data pelanggan sungguhan.

## Menyambungkan ke server

Halaman hanya berbicara dengan `Blau.api`. Di `assets/js/api.js`, pertahankan nama, argumen, dan hasil setiap panggilan, lalu ganti isinya dengan `fetch()`:

```js
const call = async (path, body) => {
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const answer = response.status === 204 ? undefined : await response.json();
  if (!response.ok) throw new ApiError(answer.message, answer);
  if (body !== undefined) emit('change'); // halaman yang terbuka menggambar ulang datanya
  return answer;
};

const auth = {
  me: () => call('auth/me'),
  login: values => call('auth/login', values),
  // dan seterusnya, satu baris per panggilan
};
const orders = {
  list: query => call(`orders?${new URLSearchParams(query)}`), // membaca: tanpa body
  move: (id, status) => call('orders/move', { id, status }),
};
```

Setelah semua grup diganti, `store`, `write`, `ready`, `need`, dan `data.reset` tidak diperlukan lagi.

Jawaban galat dari server berbentuk:

```json
{ "message": "Periksa lagi isian yang ditandai.", "fields": { "email": "Email ini sudah terdaftar." }, "code": "invalid", "wait": 0 }
```

| `code` | Yang dilakukan halaman |
| --- | --- |
| `signed-out` | Pindah ke halaman masuk, lalu kembali ke tempat semula |
| `locked` | Menahan tombol Masuk selama `wait` milidetik |
| `wrong`, `expired`, `restart` | Menjelaskan kode atau sandi yang salah, atau mengulang dari awal |
| `weigh`, `pay` | Membuka timbangan, atau bagian pembayaran |
| lainnya | Menampilkan `fields` di isiannya, atau `message` |

`login`, `register`, `forgot`, dan `confirm` menjawab langkah berikutnya: `{ step: 'done', user }`, `{ step: 'code', purpose, challenge, email, resendAt }`, atau `{ step: 'password', challenge }`. Bentuk jawaban lain bisa dilihat di fungsi aslinya dan di `tests/api.test.mjs`.

Yang wajib ada di server:

- hash kata sandi, kode sekali pakai, dan pembatasan percobaan
- sesi lewat cookie `HttpOnly`, `Secure`, `SameSite`, bukan token di `localStorage`
- pemeriksaan peran dan kepemilikan di setiap endpoint
- harga dan total dihitung dari daftar harga di server
- validasi ulang semua isian

## Sebelum dipakai sungguhan

1. Hapus `.samples` dan `.sample-note` di `masuk.html`, `#kode-contoh` di `index.html`, dan `seed.js`.
2. Kirim kode lewat email atau WhatsApp dari server. Kartu `#surat` hanya muncul kalau ada peristiwa `mail`.
3. Ubah `api.latency` menjadi 0.
4. Ganti nama, alamat, dan nomor. Awalan 0840 sengaja nomor yang tidak dipakai operator.

## Mengubah tema

Dari admin, Pengaturan lalu Tampilan. Hasilnya tersimpan di browser.

Supaya permanen, isi `fms.config.json` di FMS Design System, jalankan `node tools/build.mjs`, lalu salin `dist/fms.css`, `dist/fms.js`, dan `assets/theme.js` ke `assets/fms/`. Tema Blau memakai:

```json
{ "palette": "nila", "brand": "#2340e0", "radius": 14, "bounce": 0.4, "duration": 450, "flutterImport": "material_ui" }
```

## Dukungan browser

Seluruh uji dijalankan di Chrome 159: semua alur, lebar layar 320 sampai 1920 px, mode terang dan gelap, keyboard, dan animasi dikurangi. Alur utama juga dicoba di Firefox 162 dan WebKitGTK 2.52, yang memakai mesin WebKit seperti Safari. Belum dicoba di iPhone atau ponsel Android fisik.

Tanpa WebGL, jemuran tetap tampil tetapi diam.

## Lisensi

MIT, hak cipta 2026 FMS Projects. Lihat `LICENSE`.

Font Plus Jakarta Sans memakai SIL Open Font License 1.1, lihat `assets/fms/OFL.txt`. Blau, alamat, nomor, dan nama pelanggannya fiktif.
