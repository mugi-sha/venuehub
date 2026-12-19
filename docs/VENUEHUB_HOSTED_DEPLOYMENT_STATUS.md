# VenueHub Hosted Deployment Status

## Source

- Private GitHub repository: `https://github.com/mugi-sha/venuehub`
- Branch: `main`
- Frontend root: `VenueHub/frontend`
- Backend root: `VenueHub/backend`
- Render blueprint: `render.yaml`

## Database

- Provider: Neon PostgreSQL
- Database: `neondb`
- Schema: 22 tables applied
- Seed data: event types and facilities loaded
- Credentials: kept outside the repository and supplied through hosting environment variables

## Verified locally against Neon

The Flask app was started with `DB_ENGINE=postgresql` against the Neon database:

- `GET /api/health` → `200`
- `GET /api/db-test` → `200`
- `GET /api/event-types` → `200`
- `GET /api/facilities` → `200`
- `GET /api/venues` → `200`
- registration → `201`
- login → `200`
- authenticated notification read → `200`

### Duplicate-booking end-to-end test

A full booking lifecycle was exercised against Neon through the Flask test client:

1. Create two quotation requests for the same venue and date.
2. Owner quotes both requests.
3. Customer accepts the first quotation → `200`, booking confirmed.
4. Customer accepts the second quotation → `409`, venue already booked.
5. Customer cancels the first booking → `200`, date released.
6. Customer accepts the second quotation → `200`, rebooking allowed.

Result: **passed**.

## Deployment credentials still required

Hosting deployment is performed with credentials supplied at deploy time, never committed:

- Vercel token
- Render API key
- ImageKit public key, private key, and URL endpoint
- Gmail SMTP app password for `mugishadavid910@gmail.com`
- Administrator password for `admin@venuehub.com`

## Target production configuration

### Render backend

- Service: `venuehub-api`
- Region: Singapore (closest to the Neon region)
- Build: `pip install -r requirements.txt`
- Start: `gunicorn run:app --bind 0.0.0.0:$PORT --workers 2 --timeout 120`
- Health check: `/api/health`
- Required environment variables:
  - `FLASK_ENV=production`
  - `DB_ENGINE=postgresql`
  - `DB_HOST`, `DB_PORT=5432`, `DB_USER`, `DB_PASSWORD`, `DB_NAME=neondb`, `DB_SSLMODE=require`
  - `JWT_SECRET_KEY`, `SECRET_KEY`
  - `CORS_ALLOWED_ORIGINS=https://webook.rw,https://www.webook.rw`
  - `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT`
  - `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=mugishadavid910@gmail.com`, `SMTP_PASS`, `SMTP_FROM=mugishadavid910@gmail.com`, `SMTP_USE_TLS=true`
  - `APP_BASE_URL=https://webook.rw`

### Vercel frontend

- Project: `venuehub`
- Framework: Vite
- Build: `npm run build`
- Output: `dist`
- Environment variables:
  - `VITE_API_URL=<Render service URL>`
  - `VITE_SUPPORT_EMAIL=mugishadavid910@gmail.com`
- Domain: `webook.rw` and `www.webook.rw`

## Remaining deployment steps

1. Set the administrator password on Neon.
2. Create or update the Render web service with the environment variables above.
3. Verify `/api/health` and `/api/db-test` on the public Render URL.
4. Set `VITE_API_URL` in Vercel and deploy the frontend.
5. Add `webook.rw` and `www.webook.rw` to the Vercel project and point DNS to Vercel.
6. Optionally add `api.webook.rw` to the Render service and update `VITE_API_URL` and CORS accordingly.
7. Re-run the smoke tests against the public URLs and record the results here.
