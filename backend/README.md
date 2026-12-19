# VenueHub Backend (Flask REST API)

Flask + PyMySQL API for VenueHub. The application factory lives in
`app/__init__.py`; routes are registered under `/api`.

## Quick Start

```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate
source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env   # edit DB credentials and optional ImageKit keys
python run.py
```

The API starts at `http://127.0.0.1:5000`.

## Environment

See `.env.example` for every supported variable. ImageKit is optional:
leave all three `IMAGEKIT_*` values blank to disable cloud uploads while
keeping legacy `/uploads/...` images available. Partial configuration is a
startup error. `MAX_IMAGE_UPLOAD_BYTES` defaults to 8 MB.

Never commit `.env` or real provider keys.

## Database

Use `database/schema.sql` for a fresh install. Existing installations should
apply `database/migrations/003_venue_images_imagekit.sql` (idempotent).

## Tests

```bash
python -m pytest -q
```

Tests use an isolated `venuehub_test` database and a fake ImageKit provider;
they do not call the real provider. See [`../docs/image-management.md`](../docs/image-management.md)
for the full image-management design and operations guide.
