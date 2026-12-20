# Warung UMKM

Aplikasi pengelolaan warung: **frontend HTML/CSS/jQuery** (root repo) yang terhubung lewat AJAX ke **backend NestJS + Prisma + PostgreSQL** (`backend/`), dengan fitur **AI draf pesanan**.

```
Tubes-pengweb/
├── LandingPage / LoginPage / RegisterPage / Dashboard (.html + .css)
├── js/        utils.js (fungsi murni), api.js (klien API), dashboard.js
├── tests/     Jest untuk frontend (npm test)
└── backend/   NestJS API (auth JWT, menu, pesanan, AI)
```

## Menjalankan

1. **Backend**
   ```bash
   cd backend
   cp .env.example .env     # isi DATABASE_URL, JWT_SECRET, LLM_API_KEY (Groq)
   npm ci
   npx prisma migrate deploy
   npx prisma db seed       # akun demo: owner@warung.id / Owner12345
   npm run start:dev        # http://localhost:3000  (Swagger: /docs)
   ```
2. **Frontend** (jangan buka dengan file://, CORS menolak origin null)
   ```bash
   npm run serve            # http://localhost:5500/LandingPage.html
   ```
   Alamat backend default `http://localhost:3000`. Untuk mengubah: `localStorage.setItem('warung_api_url', 'https://...')` di console browser.

`CORS_ORIGINS` di `backend/.env` harus memuat alamat frontend (default sudah memuat `http://localhost:5500`).

## Pengujian

```bash
npm test                    # frontend: utils + api client
cd backend && npm test      # backend, termasuk src/ai
```

## Alur aplikasi

| Halaman | Endpoint backend |
|---|---|
| Register | `POST /auth/register` |
| Login | `POST /auth/login` (token JWT disimpan di sessionStorage) |
| Dashboard: menu, stok | `GET/POST /menu`, `PATCH /menu/:id/stok` |
| Dashboard: pesanan, status, riwayat | `GET/POST /pesanan`, `PATCH /pesanan/:id/status`, `DELETE /pesanan/:id`, `GET /pesanan/statistik` |
| Buka/tutup warung | `PATCH /users/me` |
| **Buat pesanan dengan AI** | `POST /ai/draf-pesanan` (hasilnya hanya mengisi form; disimpan setelah kasir menekan Simpan) |
