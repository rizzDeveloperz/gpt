# FadhillahGPT

Chat AI untuk Vercel dengan login/daftar, Google Sheets sebagai database akun, dan kredensial AI yang hanya berada di konfigurasi server.

## 1. Siapkan Google Sheets

1. Buat atau buka spreadsheet yang akan menjadi database.
2. Pilih **Extensions → Apps Script**.
3. Ganti isi `Code.gs` dengan kode dari [code.gs](./code.gs), lalu simpan.
4. Di pengaturan project Apps Script, tambahkan Script Property:
   - **Property:** `GAS_SHARED_SECRET`
   - **Value:** secret acak minimal 32 karakter. Gunakan nilai yang sama nanti untuk environment variable Vercel.
5. Kembali ke editor Apps Script, pilih fungsi `setup`, lalu tekan **Run** dan setujui izin yang diminta. Fungsi ini membuat tab `Users`, header kolom, dan menyimpan ID spreadsheet.
6. Pilih **Deploy → New deployment → Web app**:
   - **Execute as:** akun Anda
   - **Who has access:** Anyone
7. Deploy, salin URL Web App yang berakhiran `/exec`, dan gunakan URL itu sebagai `GAS_WEB_APP_URL` di Vercel.

Web App perlu dapat dipanggil server Vercel tanpa login Google. Endpoint hanya menerima operasi database jika `GAS_SHARED_SECRET` cocok. Jangan bagikan secret tersebut.

Tab `Users` dikelola otomatis dengan kolom `email`, `password_hash`, dan `created_at`. Jangan menambahkan API key atau endpoint AI ke spreadsheet. Password di-hash dengan scrypt di fungsi server sebelum dikirim ke Apps Script.

## 2. Atur environment variables di Vercel

Tambahkan variabel berikut di **Vercel → Project → Settings → Environment Variables**:

| Nama | Isi |
| --- | --- |
| `AI_BASE_URL` | Base URL provider AI, tanpa garis miring di akhir |
| `AI_API_KEY` | Kunci API provider AI |
| `GAS_WEB_APP_URL` | URL `/exec` dari deployment Apps Script |
| `GAS_SHARED_SECRET` | Nilai yang sama dengan Script Property Apps Script |
| `SESSION_SECRET` | Secret acak terpisah minimal 32 karakter untuk cookie sesi |

Buat secret acak dengan Node.js:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Jalankan perintah itu dua kali untuk membuat `GAS_SHARED_SECRET` dan `SESSION_SECRET` yang berbeda. Simpan `AI_BASE_URL` dan `AI_API_KEY` hanya di environment Vercel. Jangan memasukkannya ke `index.html`, `app.js`, spreadsheet, atau repository.

## 3. Deploy website

1. Import repository/folder project ini ke Vercel.
2. Pastikan semua environment variables sudah terisi untuk environment deployment.
3. Deploy atau redeploy setelah mengubah environment variables.
4. Vercel menyajikan halaman chat dan fungsi backend di direktori `api/`.
5. Gunakan domain project Vercel yang tersedia, atau tambahkan domain milik Anda di pengaturan **Domains**.

Halaman akun: `/login` dan `/register`. Percakapan tetap disimpan di localStorage browser pengguna, bukan Google Sheets.

## Catatan operasional

- Fungsi chat memanggil `POST {AI_BASE_URL}/chat/completions` menggunakan format OpenAI Chat Completions dengan `stream: false`. Provider harus mendukung format tersebut dan nama model yang dipilih.
- Setelah mengubah `code.gs`, buat deployment Apps Script versi baru melalui **Deploy → Manage deployments → Edit → New version → Deploy**.
- Jika mengganti secret bersama, perbarui `GAS_SHARED_SECRET` di Apps Script Script Properties dan Vercel, lalu deploy ulang fungsi Vercel.
- Rotasi segera kunci AI yang pernah ditempel di chat, lalu masukkan kunci baru hanya ke `AI_API_KEY` di Vercel.
