---
title: "CRUD with PHP and MySQL Using PDO from Scratch"
description: A step-by-step tutorial on building a book CRUD app with PHP, MySQL, and PDO, complete with prepared statements, validation, and CSRF protection
date: 2026-12-16
thumbnail: /blog/crud-php-mysql-pdo.webp
---

Almost every web app ends up doing four things with data, which are create, read, update, and delete. If you understand CRUD properly, learning any framework afterwards gets much easier, because a framework mostly just tidies up the same work.

In this tutorial we will build a book tracking app with plain PHP, MySQL, and PDO. No framework and no extra libraries, so you can see every part.

## Goal

When you finish, you will have an app with these features.

- lists and searches books
- adds and edits books with server-side validation
- deletes books with a confirmation
- defends against the most common SQL injection, XSS, and CSRF attacks

## Prerequisites

What you need.

- PHP 8.2 or newer, with the `pdo_mysql` and `mbstring` extensions
- MySQL 8 or a MariaDB version that is still supported
- a code editor and a terminal
- a cup of coffee

If you use Ubuntu or Debian, install everything with this command.

```bash
sudo apt update
sudo apt install php-cli php-mysql php-mbstring mysql-server
```

Windows users can use XAMPP or Laragon, and macOS users can use Homebrew (`brew install php mysql`). After that, make sure PHP and its extensions are detected.

```bash
php -v
php -m
```

The output of `php -m` must list `pdo_mysql` and `mbstring`.

## 1. Set up the folder structure

```bash
mkdir -p crud-buku/public crud-buku/src
cd crud-buku
```

The layout will look like this.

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

Only the `public` folder will be opened by the web server. The config files in `src` cannot be reached directly from the browser. This small habit saves you from leaking credentials when the server is misconfigured.

## 2. Create the database and user

Create a `schema.sql` file in the main folder.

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

We use `utf8mb4` so every character, emoji included, is stored correctly. The `id` column is an auto-incrementing primary key, and `dibuat_pada` fills itself when a row is inserted.

Run the file.

```bash
sudo mysql < schema.sql
```

Do not connect the app with the `root` user. Open the MySQL shell with `sudo mysql`, then create a dedicated user.

```sql
CREATE USER 'app'@'localhost' IDENTIFIED BY 'ganti-dengan-password-kuat';
GRANT SELECT, INSERT, UPDATE, DELETE ON perpustakaan.* TO 'app'@'localhost';
```

This user can only read and manipulate data in a single database. If a hole ever shows up in the app, the damage does not spread to the whole server.

## 3. Connection and helper functions

Create `src/bootstrap.php`. Every page includes this file.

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

Three options matter here.

- `ERRMODE_EXCEPTION` makes query errors throw an exception right away, so no failure passes silently. This has been the default since PHP 8, but writing it out makes our intent clear.
- `FETCH_ASSOC` makes query results arrays with the column names as keys.
- `EMULATE_PREPARES => false` asks MySQL itself to prepare the statement, so the query and the data are sent separately.

The `static` variable makes the connection open only once per request.

The same file holds three helper functions. The `e()` function converts HTML special characters before output, and this is our defense against XSS. The `csrf_token()` and `cek_csrf()` functions make sure a submitted form really came from our page, not from another site riding on the user's session. The `input_teks()` function reads input as a string, because a prankster can send an array through `judul[]=x`.

The full version is in the final code section. Credentials are read from environment variables, so the password does not end up in the repository.

## 4. List and search data (Read)

Create `public/index.php`. The top part fetches the data.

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

`query()` should only be used for SQL that you wrote entirely yourself. As soon as user input is involved, use `prepare()` and then `execute()`. The value of `$pola` is never pasted into the SQL string, so quotes or SQL commands inside it are treated as plain text.

`addcslashes` makes the `%` and `_` characters typed by the user match literally, not as wildcards. Also notice that we use two placeholders, `:judul` and `:penulis`, because with emulation turned off a single placeholder name cannot be used twice.

In the HTML part, every value from the database is wrapped in `e()`.

```php
<td><?= e($buku['judul']) ?></td>
```

## 5. Add and edit data (Create and Update)

The add form and the edit form hold the same fields, so one file is enough. `public/form.php`. If the URL carries `?id=3`, it is in edit mode. If not, it is in add mode.

```php
$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT) ?: null;
```

When the form is submitted, the order is always the same, which is check CSRF, read the input, validate, and only then save.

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

Redirecting with status 303 after saving means the refresh button does not resubmit the form, so the data is not saved twice. Do not forget `exit` after `header()`, because without it the script keeps running to the end.

The `required` and `maxlength` attributes in HTML only help the user. The validation that really protects the data is the one in PHP, since a request can be sent without going through the form.

## 6. Delete data (Delete)

Deletion must not go through a normal link. A link is sent with the GET method, and GET can be triggered by crawlers, browser prefetch, or an image on another site. That is why the delete button in the list is a small form with the POST method, and `public/hapus.php` rejects any other method.

```php
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit('Method tidak diizinkan.');
}
cek_csrf();
```

## 7. Run the app

PHP has a built-in server for development.

```bash
DB_USER=app DB_PASS='ganti-dengan-password-kuat' php -S localhost:8000 -t public
```

In PowerShell, set the variables first with `$env:DB_PASS="..."` and then run `php -S`. Open `http://localhost:8000`, add a book, edit it, search, then delete it. Also try filling the title with `<script>alert(1)</script>`. The text shows up as is and is not executed.

This built-in server is only for learning and development. For production, use Nginx or Apache with the document root pointed at the `public` folder.

## Full Code

`schema.sql` is already in section 2. Here are the PHP files.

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

## Common Errors

**`could not find driver`**
The `pdo_mysql` extension is not installed or not enabled. Install `php-mysql`, or enable `extension=pdo_mysql` in `php.ini`, then restart the server.

**`SQLSTATE[HY000] [2002] Connection refused`**
The MySQL server is not running or uses a different port. Check with `sudo systemctl status mysql`, or adjust `DB_PORT`.

**`SQLSTATE[HY000] [1045] Access denied`**
The user or password is wrong. Make sure the environment variables are set in the same terminal where you run `php -S`.

**`SQLSTATE[HY093] Invalid parameter number`**
The number or names of the placeholders do not match the array in `execute()`. Check the spelling one by one.

**`Cannot modify header information`**
Some output was sent before `header()`, usually a space or blank line before `<?php`. Make sure the redirect logic is always above the HTML.

**`Token CSRF tidak valid`**
The session expired or the form was open for too long. Reload the page and submit again.

## Summary

You have built a complete CRUD with PHP and MySQL. Remember these four rules in any project. All input goes into queries through prepared statements, all output is escaped, all data changes use POST with a CSRF token, and validation is always done on the server.

For the next exercise, try adding pagination with `LIMIT` and `OFFSET`, or a login feature using `password_hash()` and `password_verify()`.

Good luck, and I hope this helps.

## References

- [PHP Data Objects (PDO)](https://www.php.net/manual/en/book.pdo.php)
- [Prepared statements in PDO](https://www.php.net/manual/en/pdo.prepared-statements.php)
- [PHP built-in web server](https://www.php.net/manual/en/features.commandline.webserver.php)
- [MySQL 8.4 Reference Manual](https://dev.mysql.com/doc/refman/8.4/en/)
- [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
