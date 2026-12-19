# Testing Guide

## Commands (from `B:\webook`)
Backend (uses isolated `venuehub_test`):
```powershell
cd VenueHub\backend
python -m pytest -q
```

Frontend:
```powershell
cd VenueHub\frontend
npm test -- --run
npm run build
```

Compile check:
```powershell
cd VenueHub\backend
python -m py_compile app\auth_utils.py app\routes\auth.py app\routes\admin.py app\routes\owner_onboarding.py app\__init__.py app\services\email_service.py scripts\rehearse_owner_onboarding_migration.py
```

Additive owner-onboarding migration rehearsal (isolated `venuehub_test` only):
```powershell
cd VenueHub\backend
python scripts\rehearse_owner_onboarding_migration.py
```

## API smoke checks used
```powershell
Invoke-WebRequest http://127.0.0.1:5000/api/health
Invoke-WebRequest http://127.0.0.1:5000/api/venues/search?city=Kigali
```
Authenticated checks used JWTs from demo/test accounts via `/api/auth/login`.

## Test isolation
- Pytest fixture refuses non-`_test` DB names and resets `venuehub_test` from `database/schema.sql`.
- ImageKit credentials are blanked in tests; no live cloud calls.

## Latest executed results
- Backend: `77 passed, 96 warnings in 20.66s`.
- Frontend: `9 test files passed`, `54 tests passed`.
- Build: passed in 474 ms.
- Migration rehearsal: passed (upgrade applied, objects verified, idempotence verified) against isolated `venuehub_test` only.
