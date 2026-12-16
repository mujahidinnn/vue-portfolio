---
title: "Git Workflow untuk Tim, dari Branch sampai Merge"
description: Panduan praktis alur kerja Git untuk tim kecil, mulai dari branch, commit yang rapi, pull request, sampai menyelesaikan konflik
date: 2026-12-16
thumbnail: /blog/git-workflow-untuk-tim.webp
---

Bekerja sendirian dengan Git itu mudah: `add`, `commit`, `push`, selesai. Masalah baru muncul ketika dua atau tiga orang mengubah proyek yang sama. Tiba-tiba ada kode yang hilang, branch `main` tidak bisa dijalankan, dan riwayat commit isinya "fix", "fix lagi", "beneran fix".

Di tutorial ini kita akan memakai alur yang sederhana dan banyak dipakai, yaitu GitHub Flow: `main` selalu siap dirilis, setiap pekerjaan dibuat di branch pendek, lalu digabungkan lewat pull request.

## Tujuan

Setelah mengikuti tutorial ini, kamu bisa:

- membuat branch dan commit yang mudah dibaca orang lain
- membuka, mereview, dan menggabungkan pull request
- menyinkronkan branch dan menyelesaikan konflik tanpa panik
- membatalkan kesalahan dengan aman

## Persiapan

- Git 2.28 atau lebih baru (`git --version`)
- akun GitHub
- terminal dan editor kode

Pasang Git di Ubuntu dengan `sudo apt install git`, di macOS dengan `brew install git`, dan di Windows lewat installer Git for Windows.

## Step 1: Konfigurasi awal

```bash
git config --global user.name "Nama Kamu"
git config --global user.email "kamu@example.com"
git config --global init.defaultBranch main
git config --global pull.rebase true
git config --global fetch.prune true
```

Nama dan email menempel di setiap commit, jadi isi dengan benar. `pull.rebase true` membuat `git pull` menaruh commit lokalmu di atas commit terbaru, tanpa membuat merge commit yang tidak perlu. `fetch.prune true` membersihkan referensi branch yang sudah dihapus di server.

Supaya bisa push tanpa mengetik password, buat SSH key:

```bash
ssh-keygen -t ed25519 -C "kamu@example.com"
cat ~/.ssh/id_ed25519.pub
```

Salin isinya ke GitHub di menu Settings, SSH and GPG keys, New SSH key. Lalu uji dengan `ssh -T git@github.com`.

## Step 2: Buat repository

Buat repository kosong di GitHub dengan nama `latihan-tim` (tanpa README). Lalu di komputer:

```bash
mkdir latihan-tim
cd latihan-tim
git init
printf 'node_modules/\ndist/\n.env\n' > .gitignore
echo "# Latihan Tim" > README.md
git add .gitignore README.md
git commit -m "chore: inisialisasi proyek"
git remote add origin git@github.com:USERNAME/latihan-tim.git
git push -u origin main
```

Ganti `USERNAME` dengan username GitHub kamu. File `.gitignore` harus ada sejak awal, terutama untuk `.env`. Rahasia yang sudah terlanjur ter-commit akan tetap tersimpan di riwayat walaupun filenya kamu hapus, jadi satu-satunya jalan aman adalah mengganti rahasia tersebut.

Anggota tim lain cukup diundang lewat Settings, Collaborators, lalu menjalankan `git clone`.

## Step 3: Buat branch untuk setiap pekerjaan

Selalu mulai dari `main` yang terbaru:

```bash
git switch main
git pull
git switch -c feat/halaman-kontak
```

Sepakati pola nama di tim, misalnya `feat/` untuk fitur, `fix/` untuk perbaikan bug, dan `chore/` untuk urusan perawatan. Jaga branch tetap kecil dan berumur pendek. Branch yang hidup berminggu-minggu hampir pasti berakhir dengan konflik besar.

`git switch -c` membuat branch baru sekaligus berpindah ke sana.

## Step 4: Commit kecil dengan pesan yang jelas

Buat file baru, lalu periksa dulu sebelum commit:

```bash
echo "Email: halo@example.com" > KONTAK.md
git status
git add KONTAK.md
git diff --staged
git commit -m "feat: tambah halaman kontak"
```

`git diff --staged` menampilkan persis apa yang akan masuk ke commit. Ini cara termurah untuk menangkap `console.log` atau password yang terbawa. Untuk file yang berisi beberapa perubahan berbeda, `git add -p` memungkinkan kamu memilih potongan per potongan.

Format pesan di atas mengikuti Conventional Commits, yaitu `tipe: ringkasan`. Beberapa tipe yang sering dipakai:

- `feat` untuk fitur baru
- `fix` untuk perbaikan bug
- `docs` untuk dokumentasi
- `refactor` untuk perapian tanpa mengubah perilaku
- `chore` untuk konfigurasi dan perawatan

Satu commit sebaiknya berisi satu perubahan logis. Kalau kamu butuh kata "dan" di ringkasannya, mungkin itu dua commit.

## Step 5: Push dan buka pull request

```bash
git push -u origin feat/halaman-kontak
```

Buka halaman repository di GitHub, klik **Compare & pull request**. Isi deskripsinya dengan tiga hal:

```markdown
## Apa yang berubah
Menambah halaman kontak.

## Kenapa
Pengunjung belum punya cara menghubungi kita.

## Cara mengetes
Buka KONTAK.md dan pastikan email tampil.
```

Supaya template ini muncul otomatis, simpan di `.github/pull_request_template.md`.

Kalau kamu memakai GitHub CLI, semuanya bisa dari terminal dengan `gh pr create --fill`.

## Step 6: Review

Reviewer membuka tab **Files changed**, memberi komentar di baris tertentu, lalu memilih **Approve** atau **Request changes**. Saat mereview, fokuslah pada hal yang berdampak: apakah perubahannya benar, apakah ada kasus yang terlewat, apakah orang lain bisa memahaminya. Urusan spasi dan titik koma serahkan ke formatter.

Kalau ada revisi, cukup commit di branch yang sama lalu `git push`. Pull request akan ikut terbarui.

## Step 7: Sinkronkan branch dan selesaikan konflik

Mari kita buat konflik dengan sengaja. Anggap temanmu mengubah `main`:

```bash
git switch main
echo "# Latihan Tim Frontend" > README.md
git commit -am "docs: ubah judul"
git push
```

Lalu di branch kamu, baris yang sama juga diubah:

```bash
git switch feat/halaman-kontak
echo "# Latihan Tim Kontak" > README.md
git commit -am "docs: ubah judul untuk kontak"
git fetch origin
git rebase origin/main
```

Git akan berhenti dan menandai bagian yang bentrok di `README.md`:

```text
<<<<<<< HEAD
# Latihan Tim Frontend
=======
# Latihan Tim Kontak
>>>>>>> (commit kamu)
```

Perhatikan bahwa saat rebase, bagian `HEAD` adalah isi dari `main`, sedangkan bagian bawah adalah commit milikmu yang sedang dipasang ulang. Edit file sampai isinya sesuai keinginan, hapus semua penanda, lalu:

```bash
git add README.md
git rebase --continue
git push --force-with-lease
```

Kalau di tengah jalan kamu bingung, `git rebase --abort` mengembalikan keadaan seperti sebelum rebase.

Rebase menulis ulang commit, sehingga push biasa akan ditolak. `--force-with-lease` lebih aman daripada `--force` karena akan gagal kalau ada orang lain yang sudah mendorong commit baru ke branch itu. Aturan tim yang wajib: jangan rebase branch yang dikerjakan bersama, apalagi `main`.

## Step 8: Merge dan bereskan branch

Setelah disetujui, klik **Squash and merge**. Semua commit di pull request diringkas menjadi satu, sehingga riwayat `main` rapi: satu pull request, satu commit. Pastikan judulnya mengikuti format commit.

Kemudian bersihkan:

```bash
git switch main
git pull
git branch -D feat/halaman-kontak
```

Kita memakai `-D` karena setelah squash, Git tidak mengenali branch lama sebagai sudah tergabung. Pastikan pull request-nya memang sudah di-merge sebelum menghapus.

Branch di GitHub bisa dihapus lewat tombol **Delete branch**.

## Step 9: Lindungi branch main

Kesepakatan lisan mudah dilupakan. Di GitHub, buka Settings, Rules, Rulesets, buat branch ruleset untuk default branch, lalu aktifkan:

- Require a pull request before merging, dengan minimal satu approval
- Require status checks to pass, kalau kamu sudah punya CI
- Block force pushes

Dengan begitu tidak ada yang bisa push langsung ke `main`, termasuk karena salah ketik.

## Alur Lengkap untuk Sehari-hari

```bash
git switch main
git pull
git switch -c feat/nama-fitur

# kerjakan, lalu
git add -p
git commit -m "feat: ringkasan perubahan"

# sinkronkan sebelum push
git fetch origin
git rebase origin/main
git push -u origin feat/nama-fitur
gh pr create --fill

# setelah di-merge
git switch main
git pull
git branch -D feat/nama-fitur
```

Kalau branch sudah pernah di-push lalu di-rebase lagi, ganti perintah push dengan `git push --force-with-lease`.

## Error yang Sering Muncul

**`! [rejected] main -> main (non-fast-forward)`**
Ada commit baru di server. Jalankan `git pull` dulu, baru push.

**`Permission denied (publickey)`**
SSH key belum terdaftar di GitHub. Ulangi Step 1 dan uji dengan `ssh -T git@github.com`.

**Terlanjur commit di `main`**
Pindahkan commit ke branch baru:

```bash
git branch feat/penyelamatan
git reset --keep origin/main
git switch feat/penyelamatan
```

**Ingin membatalkan commit yang sudah di-push**
Gunakan `git revert <hash>`. Perintah ini membuat commit baru yang membalik perubahan, tanpa menghapus riwayat.

**Ada pekerjaan setengah jadi tetapi harus pindah branch**
Simpan sementara dengan `git stash -u`, lalu ambil lagi dengan `git stash pop`.

**Merasa commit kamu hilang**
Jalankan `git reflog`. Di sana tercatat ke mana saja `HEAD` pernah berada, dan kamu bisa memulihkannya dengan `git branch selamat <hash>`.

## Rangkuman

Alur kerja tim yang sehat tidak perlu rumit: `main` selalu bisa dijalankan, branch pendek, commit kecil dengan pesan jelas, review lewat pull request, dan branch protection sebagai pagar. Mulai dari aturan yang sedikit tetapi benar-benar dipatuhi, lalu tambahkan sesuai kebutuhan tim.

Selamat mencoba, semoga bermanfaat.

## Referensi

- [Dokumentasi Git](https://git-scm.com/doc)
- [Pro Git Book](https://git-scm.com/book/en/v2)
- [GitHub Flow](https://docs.github.com/en/get-started/using-github/github-flow)
- [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
- [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
