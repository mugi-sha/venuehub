# WeBook offline login (local)

Use this when you want login to work without internet.

## What must be running

1. **Local MySQL** (WeBook uses the local `venuehub` database)
2. **Flask backend** (`127.0.0.1:5000`)
3. **Vite frontend** (`127.0.0.1:5173`)

The app UI can load offline, but **login cannot work unless the local backend and MySQL are running** because credentials are verified by the backend/database.

## Fastest way (Windows)

Double-click:

- `VenueHub/start-webook-offline.bat`

It starts backend + frontend and opens the login page.

## Manual start

```powershell
# Terminal 1
cd B:\webook\VenueHub\backend
python run.py

# Terminal 2
cd B:\webook\VenueHub\frontend
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

## Verify

- Backend: http://127.0.0.1:5000/api/health
- Login page: http://127.0.0.1:5173/login

## If you see "Unable to connect to the WeBook server"

- Confirm the backend terminal is still running (no crash).
- Confirm MySQL is running.
- Confirm `backend/.env` DB settings are correct (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_PORT`).
- Open http://127.0.0.1:5000/api/health in the browser:
  - if it does not load, backend is not running;
  - if `/api/db-test` fails, MySQL/config is the issue.

## Demo accounts

- Customer: `customer@venuehub.rw` / `Customer@123`
- Venue owner: `owner@venuehub.rw` / `Owner@123`
- Admin: `admin@venuehub.rw` / `Admin@123`
