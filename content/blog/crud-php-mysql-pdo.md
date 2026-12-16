---
title: "CRUD PHP dan MySQL dengan PDO dari Nol"
description: Tutorial langkah demi langkah membuat aplikasi CRUD buku dengan PHP, MySQL, dan PDO, lengkap dengan prepared statement, validasi, dan perlindungan CSRF
date: 2026-12-16
thumbnail: /blog/crud-php-mysql-pdo.webp
---

Hampir semua aplikasi web ujung-ujungnya melakukan empat hal terhadap data: menambah, menampilkan, mengubah, dan menghapus. Kalau kamu sudah paham CRUD dengan benar, kamu akan jauh lebih mudah mempelajari framework apa pun setelahnya, karena framework pada dasarnya hanya merapikan pekerjaan yang sama.

Di tutorial ini kita akan membuat aplikasi pencatatan buku dengan PHP polos, MySQL, dan PDO. Tanpa framework dan tanpa library tambahan, supaya kamu bisa melihat setiap bagiannya.

## Tujuan

Setelah selesai, kamu punya aplikasi yang bisa:

- menampilkan dan mencari daftar buku
- menambah dan mengubah buku dengan validasi di server
- menghapus buku dengan konfirmasi
- menahan serangan SQL injection, XSS, dan CSRF yang paling umum

## Persiapan

Yang kamu butuhkan:

- PHP 8.2 atau lebih baru, dengan ekstensi `pdo_mysql` dan `mbstring`
- MySQL 8 atau MariaDB yang masih didukung
- editor kode dan terminal
- secangkir kopi

Kalau kamu memakai Ubuntu atau Debian, pasang semuanya dengan perintah ini:

```bash
sudo apt update
sudo apt install php-cli php-mysql php-mbstring mysql-server
```

Pengguna Windows bisa memakai XAMPP atau Laragon, sedangkan pengguna macOS bisa memakai Homebrew (`brew install php mysql`). Setelah itu pastikan PHP dan ekstensinya terbaca:

```bash
php -v
php -m
```

Di daftar hasil `php -m` harus ada `pdo_mysql` dan `mbstring`.

## Step 1: Siapkan struktur folder

```bash
mkdir -p crud-buku/public crud-buku/src
cd crud-buku
```

Susunannya nanti seperti ini:

```text
crud-buku/
├── schema.sql
├── src/
│   └── bootstrap.php
└── public/
    ├── index.php
    ├── form.php
    └── hapus.php
```

Hanya folder `public` yang akan dibuka oleh web server. File konfigurasi di `src` tidak bisa diakses langsung lewat browser. Kebiasaan kecil ini menghindarkan kamu dari kebocoran kredensial ketika server salah konfigurasi.

## Step 2: Buat database dan user

Buat file `schema.sql` di folder utama:

```sql
CREATE DATABASE IF NOT EXISTS perpustakaan
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE perpustakaan;

CREATE TABLE IF NOT EXISTS buku (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  judul VARCHAR(150) NOT NULL,
  penulis VARCHAR(100) NOT NULL,
  tahun SMALLINT UNSIGNED NOT NULL,
  dibuat_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

Kita memakai `utf8mb4` supaya semua karakter, termasuk emoji, tersimpan dengan benar. Kolom `id` menjadi primary key yang nilainya naik otomatis, dan `dibuat_pada` terisi sendiri saat data dimasukkan.

Jalankan file tersebut:

```bash
sudo mysql < schema.sql
```

Jangan menghubungkan aplikasi memakai user `root`. Buka shell MySQL dengan `sudo mysql`, lalu buat user khusus:

```sql
CREATE USER 'app'@'localhost' IDENTIFIED BY 'ganti-dengan-password-kuat';
GRANT SELECT, INSERT, UPDATE, DELETE ON perpustakaan.* TO 'app'@'localhost';
```

User ini hanya boleh membaca dan memanipulasi data di satu database. Kalau suatu saat ada celah di aplikasi, dampaknya tidak merembet ke seluruh server.

## Step 3: Koneksi dan fungsi bantu

Buat `src/bootstrap.php`. File ini dipanggil oleh semua halaman.

```php
function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO($dsn, $user, $password, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    return $pdo;
}
```

Ada tiga opsi yang penting di sini:

- `ERRMODE_EXCEPTION` membuat kesalahan query langsung melempar exception, jadi tidak ada kegagalan yang lewat diam-diam. Sejak PHP 8 ini sudah default, tetapi menuliskannya membuat niat kita jelas.
- `FETCH_ASSOC` membuat hasil query berupa array dengan nama kolom sebagai key.
- `EMULATE_PREPARES => false` meminta MySQL yang menyiapkan statement, sehingga query dan data dikirim terpisah.

Variabel `static` membuat koneksi hanya dibuka sekali dalam satu request.

Di file yang sama ada tiga fungsi bantu. Fungsi `e()` mengubah karakter khusus HTML sebelum ditampilkan, inilah pertahanan kita terhadap XSS. Fungsi `csrf_token()` dan `cek_csrf()` memastikan form yang dikirim benar-benar berasal dari halaman kita, bukan dari situs lain yang menumpang session pengguna. Fungsi `input_teks()` mengambil input sebagai string, karena pengguna iseng bisa saja mengirim array lewat `judul[]=x`.

Versi lengkapnya ada di bagian kode akhir. Kredensial dibaca dari environment variable, jadi password tidak ikut masuk ke repository.

## Step 4: Tampilkan dan cari data (Read)

Buat `public/index.php`. Bagian atasnya mengambil data:

```php
$cari = input_teks($_GET, 'cari');

if ($cari === '') {
    $stmt = db()->query('SELECT * FROM buku ORDER BY id DESC');
} else {
    $stmt = db()->prepare(
        'SELECT * FROM buku WHERE judul LIKE :judul OR penulis LIKE :penulis ORDER BY id DESC'
    );
    $pola = '%' . addcslashes($cari, '%_\\') . '%';
    $stmt->execute(['judul' => $pola, 'penulis' => $pola]);
}
$daftar = $stmt->fetchAll();
```

`query()` hanya boleh dipakai untuk SQL yang seluruhnya kamu tulis sendiri. Begitu ada input pengguna, gunakan `prepare()` lalu `execute()`. Nilai `$pola` tidak pernah ditempel ke dalam string SQL, sehingga tanda kutip atau perintah SQL di dalamnya hanya diperlakukan sebagai teks biasa.

`addcslashes` membuat karakter `%` dan `_` yang diketik pengguna dicari apa adanya, bukan sebagai wildcard. Perhatikan juga kita memakai dua placeholder, `:judul` dan `:penulis`, karena saat emulasi dimatikan satu nama placeholder tidak bisa dipakai dua kali.

Di bagian HTML, setiap nilai dari database dibungkus `e()`:

```php
<td><?= e($buku['judul']) ?></td>
```

## Step 5: Tambah dan ubah data (Create dan Update)

Form tambah dan form ubah isinya sama, jadi cukup satu file: `public/form.php`. Kalau URL membawa `?id=3`, artinya mode ubah. Kalau tidak, mode tambah.

```php
$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT) ?: null;
```

Ketika form dikirim, urutannya selalu sama: cek CSRF, ambil input, validasi, baru simpan.

```php
if ($errors === []) {
    if ($id === null) {
        $sql = 'INSERT INTO buku (judul, penulis, tahun) VALUES (:judul, :penulis, :tahun)';
        $data = $buku;
    } else {
        $sql = 'UPDATE buku SET judul = :judul, penulis = :penulis, tahun = :tahun WHERE id = :id';
        $data = $buku + ['id' => $id];
    }
    db()->prepare($sql)->execute($data);
    header('Location: index.php', true, 303);
    exit;
}
```

Redirect dengan status 303 setelah menyimpan membuat tombol refresh tidak mengirim ulang form, sehingga data tidak tersimpan dua kali. Jangan lupa `exit` setelah `header()`, karena tanpa itu script tetap berjalan sampai selesai.

Atribut `required` dan `maxlength` di HTML hanya membantu pengguna. Validasi yang benar-benar menjaga data adalah yang ada di PHP, sebab request bisa dikirim tanpa melewati form.

## Step 6: Hapus data (Delete)

Penghapusan tidak boleh lewat link biasa. Link dikirim dengan method GET, dan GET bisa dipicu oleh crawler, prefetch browser, atau gambar di situs lain. Karena itu tombol hapus di daftar berupa form kecil bermethod POST, dan `public/hapus.php` menolak method lain:

```php
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit('Method tidak diizinkan.');
}
cek_csrf();
```

## Step 7: Jalankan aplikasinya

PHP sudah punya server bawaan untuk pengembangan:

```bash
DB_USER=app DB_PASS='ganti-dengan-password-kuat' php -S localhost:8000 -t public
```

Di PowerShell, set dulu dengan `$env:DB_PASS="..."` lalu jalankan `php -S`. Buka `http://localhost:8000`, tambahkan satu buku, ubah, cari, lalu hapus. Coba juga isi judul dengan `<script>alert(1)</script>`. Teksnya akan tampil apa adanya, tidak dieksekusi.

Server bawaan ini hanya untuk belajar dan pengembangan. Untuk produksi, gunakan Nginx atau Apache dengan document root diarahkan ke folder `public`.

## Kode Lengkap

`schema.sql` sudah ada di Step 2. Berikut file PHP-nya.

`src/bootstrap.php`

```php
<?php
declare(strict_types=1);

session_start();

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
            getenv('DB_HOST') ?: '127.0.0.1',
            getenv('DB_PORT') ?: '3306',
            getenv('DB_NAME') ?: 'perpustakaan'
        );
        $pdo = new PDO($dsn, getenv('DB_USER') ?: 'app', getenv('DB_PASS') ?: '', [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    return $pdo;
}

function e(string|int $nilai): string
{
    return htmlspecialchars((string) $nilai, ENT_QUOTES, 'UTF-8');
}

function csrf_token(): string
{
    return $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

function cek_csrf(): void
{
    $kiriman = $_POST['csrf'] ?? '';
    if (!is_string($kiriman) || !hash_equals(csrf_token(), $kiriman)) {
        http_response_code(403);
        exit('Token CSRF tidak valid.');
    }
}

function input_teks(array $sumber, string $kunci): string
{
    $nilai = $sumber[$kunci] ?? '';
    return is_string($nilai) ? trim($nilai) : '';
}
```

`public/index.php`

```php
<?php
require __DIR__ . '/../src/bootstrap.php';

$cari = input_teks($_GET, 'cari');

if ($cari === '') {
    $stmt = db()->query('SELECT * FROM buku ORDER BY id DESC');
} else {
    $stmt = db()->prepare(
        'SELECT * FROM buku WHERE judul LIKE :judul OR penulis LIKE :penulis ORDER BY id DESC'
    );
    $pola = '%' . addcslashes($cari, '%_\\') . '%';
    $stmt->execute(['judul' => $pola, 'penulis' => $pola]);
}
$daftar = $stmt->fetchAll();
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Daftar Buku</title>
</head>
<body>
  <h1>Daftar Buku</h1>
  <a href="form.php">Tambah buku</a>

  <form method="get">
    <input type="search" name="cari" value="<?= e($cari) ?>" aria-label="Cari buku">
    <button>Cari</button>
  </form>

  <table border="1" cellpadding="8">
    <tr><th>Judul</th><th>Penulis</th><th>Tahun</th><th>Aksi</th></tr>
    <?php foreach ($daftar as $buku): ?>
      <tr>
        <td><?= e($buku['judul']) ?></td>
        <td><?= e($buku['penulis']) ?></td>
        <td><?= e($buku['tahun']) ?></td>
        <td>
          <a href="form.php?id=<?= e($buku['id']) ?>">Ubah</a>
          <form method="post" action="hapus.php" style="display:inline"
                onsubmit="return confirm('Hapus buku ini?')">
            <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
            <input type="hidden" name="id" value="<?= e($buku['id']) ?>">
            <button>Hapus</button>
          </form>
        </td>
      </tr>
    <?php endforeach; ?>
  </table>

  <?php if ($daftar === []): ?>
    <p>Belum ada data.</p>
  <?php endif; ?>
</body>
</html>
```

`public/form.php`

```php
<?php
require __DIR__ . '/../src/bootstrap.php';

$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT) ?: null;
$buku = ['judul' => '', 'penulis' => '', 'tahun' => (int) date('Y')];
$errors = [];

if ($id !== null) {
    $stmt = db()->prepare('SELECT judul, penulis, tahun FROM buku WHERE id = :id');
    $stmt->execute(['id' => $id]);
    $buku = $stmt->fetch();
    if ($buku === false) {
        http_response_code(404);
        exit('Buku tidak ditemukan.');
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    cek_csrf();

    $buku = [
        'judul' => input_teks($_POST, 'judul'),
        'penulis' => input_teks($_POST, 'penulis'),
        'tahun' => input_teks($_POST, 'tahun'),
    ];

    if ($buku['judul'] === '' || mb_strlen($buku['judul']) > 150) {
        $errors[] = 'Judul wajib diisi, maksimal 150 karakter.';
    }
    if ($buku['penulis'] === '' || mb_strlen($buku['penulis']) > 100) {
        $errors[] = 'Penulis wajib diisi, maksimal 100 karakter.';
    }
    $rentang = ['options' => ['min_range' => 1900, 'max_range' => (int) date('Y')]];
    if (filter_var($buku['tahun'], FILTER_VALIDATE_INT, $rentang) === false) {
        $errors[] = 'Tahun harus antara 1900 dan tahun ini.';
    }

    if ($errors === []) {
        if ($id === null) {
            $sql = 'INSERT INTO buku (judul, penulis, tahun) VALUES (:judul, :penulis, :tahun)';
            $data = $buku;
        } else {
            $sql = 'UPDATE buku SET judul = :judul, penulis = :penulis, tahun = :tahun WHERE id = :id';
            $data = $buku + ['id' => $id];
        }
        db()->prepare($sql)->execute($data);
        header('Location: index.php', true, 303);
        exit;
    }
}

$judulHalaman = $id === null ? 'Tambah Buku' : 'Ubah Buku';
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= e($judulHalaman) ?></title>
</head>
<body>
  <h1><?= e($judulHalaman) ?></h1>

  <?php foreach ($errors as $pesan): ?>
    <p style="color:#b91c1c"><?= e($pesan) ?></p>
  <?php endforeach; ?>

  <form method="post">
    <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
    <p><label>Judul <input name="judul" value="<?= e($buku['judul']) ?>" maxlength="150" required></label></p>
    <p><label>Penulis <input name="penulis" value="<?= e($buku['penulis']) ?>" maxlength="100" required></label></p>
    <p><label>Tahun <input type="number" name="tahun" value="<?= e($buku['tahun']) ?>" required></label></p>
    <button>Simpan</button>
    <a href="index.php">Batal</a>
  </form>
</body>
</html>
```

`public/hapus.php`

```php
<?php
require __DIR__ . '/../src/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit('Method tidak diizinkan.');
}
cek_csrf();

$id = filter_input(INPUT_POST, 'id', FILTER_VALIDATE_INT);
if ($id) {
    db()->prepare('DELETE FROM buku WHERE id = :id')->execute(['id' => $id]);
}
header('Location: index.php', true, 303);
exit;
```

## Error yang Sering Muncul

**`could not find driver`**
Ekstensi `pdo_mysql` belum terpasang atau belum aktif. Pasang `php-mysql`, atau aktifkan `extension=pdo_mysql` di `php.ini`, lalu jalankan ulang server.

**`SQLSTATE[HY000] [2002] Connection refused`**
Server MySQL belum berjalan atau port-nya berbeda. Cek dengan `sudo systemctl status mysql`, atau sesuaikan `DB_PORT`.

**`SQLSTATE[HY000] [1045] Access denied`**
User atau password salah. Pastikan environment variable diisi di terminal yang sama dengan tempat kamu menjalankan `php -S`.

**`SQLSTATE[HY093] Invalid parameter number`**
Jumlah atau nama placeholder tidak cocok dengan array di `execute()`. Periksa ejaannya satu per satu.

**`Cannot modify header information`**
Ada output yang terkirim sebelum `header()`, biasanya spasi atau baris kosong sebelum `<?php`. Pastikan logika redirect selalu berada di atas HTML.

**`Token CSRF tidak valid`**
Session habis atau form dibuka terlalu lama. Muat ulang halaman lalu kirim lagi.

## Rangkuman

Kamu sudah membuat CRUD lengkap dengan PHP dan MySQL. Ingat empat aturan ini di proyek apa pun: semua input masuk query lewat prepared statement, semua output di-escape, semua perubahan data memakai POST dengan token CSRF, dan validasi selalu dilakukan di server.

Sebagai latihan berikutnya, coba tambahkan pagination dengan `LIMIT` dan `OFFSET`, atau fitur login memakai `password_hash()` dan `password_verify()`.

Selamat mencoba, semoga bermanfaat.

## Referensi

- [PHP Data Objects (PDO)](https://www.php.net/manual/en/book.pdo.php)
- [Prepared statements di PDO](https://www.php.net/manual/en/pdo.prepared-statements.php)
- [Built-in web server PHP](https://www.php.net/manual/en/features.commandline.webserver.php)
- [MySQL 8.4 Reference Manual](https://dev.mysql.com/doc/refman/8.4/en/)
- [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
