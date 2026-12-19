# Deployment Guide

## Frontend
- Build: `cd VenueHub/frontend && npm run build`.
- Serve `dist/` behind a static host (e.g., Vercel) with SPA rewrite to `index.html`.
- Set `VITE_API_URL` to the deployed Flask API base URL; default `/api` works with same-origin/proxy.
- Do not place ImageKit private keys or backend secrets in `VITE_*` variables.

## Backend
- Entry point: `backend/run.py` / Flask app factory `app.create_app()`.
- Use a production WSGI server (gunicorn/waitress) behind HTTPS reverse proxy.
- Required env: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET_KEY` (>=32 bytes), optional ImageKit and SMTP settings, `APP_BASE_URL`.
- `/api/health` is the health endpoint; `/api/db-test` checks DB connectivity.
- Configure CORS origins explicitly before production.
- Do not rely on local filesystem for production media; use ImageKit with controlled credentials.

## Database
- Current validated runtime: MySQL with `database/schema.sql` plus additive booking lifecycle migration.
- Neon PostgreSQL migration is **not** validated; do not switch connection strings without SQL/driver migration and full regression.
- Back up before migration; keep dev/test/production databases separated.

## Rollback
- Keep previous application artifact and database snapshot.
- Booking lifecycle migration is additive; rollback can drop `booking_history` and added columns after reverting application code, but review FK dependencies first.
- Validate `npm run build`, backend health, DB connectivity and smoke tests after deployment.
