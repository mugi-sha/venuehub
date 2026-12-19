# WeBook / VenueHub — Initial Technical Audit

Date: 2026-12-17 10:29 +02:00
Scope: existing `B:\webook\VenueHub` React/Vite + Flask + MySQL codebase. No payment functionality in scope.

## Baseline condition
- Existing 3-tier architecture verified: React 19 SPA, Flask 3 REST API, MySQL InnoDB schema (22 tables after lifecycle and owner-onboarding hardening; 19 originally).
- Existing automated tests ran before remediation: backend `56 passed`, frontend `42 passed`, production build passed. Regression after remediation: backend `66 passed`, frontend `45 passed`, production build passed. Phase 5.1 owner-onboarding regression: backend `77 passed`, frontend `54 passed`, production build passed.
- Core public/customer/owner/admin pages and API blueprints already existed and were preserved.
- Known pre-existing fixes from the earlier QA pass: BOM/schema bootstrap fix, race-safe quotation acceptance/booking confirmation, offline photo fallback, admin invitation hardening.

## Findings

### P0 — Critical
1. **Booking cancellation/completion were not implemented as backend workflows.**
   - Files: `backend/app/routes/bookings.py`, `database/schema.sql`, frontend booking pages.
   - Problem: booking status enum only allowed `confirmed/completed/cancelled`; no API to cancel/complete; no cancellation reason/time/actor; no history; no availability release on cancellation.
   - Impact: confirmed bookings could not be safely cancelled/completed through the application; date could remain locked; no audit trail.
   - Recommendation implemented: transactional cancel/complete endpoints, additive schema fields, booking history table, availability release, notifications, frontend actions, and automated tests.

2. **Booking confirmation race/incomplete workflow (fixed in earlier QA pass).**
   - Files: `backend/app/routes/quotations.py`, `backend/app/routes/bookings.py`.
   - Problem: accepting a quotation did not atomically create a confirmed booking/lock date; booking creation used check-then-insert without row locks.
   - Impact: possible double booking/conflicting calendar state.
   - Recommendation implemented: transactional accept/confirm with row locks, conflict checks, idempotency, 409 conflicts, availability lock and notifications. Regression tests added.

### P1 — High
3. **No booking lifecycle audit trail.**
   - Files: `database/schema.sql`; booking routes.
   - Problem: no history of status transitions/actor/reason/timestamp.
   - Impact: no reliable operational/audit evidence for cancellation/completion.
   - Recommendation implemented: `booking_history` table and transition inserts; best-effort insert for unmigrated DBs; history included in booking details.

4. **No safe cancellation frontend actions.**
   - Files: `frontend/src/pages/MyBookings.jsx`, `frontend/src/pages/OwnerBookings.jsx`.
   - Problem: customer/owner dashboards exposed view/review actions but no cancel/complete actions.
   - Impact: workflows existed only at API level and were not usable end to end.
   - Recommendation implemented: customer cancel modal/reason and owner complete/cancel actions with API calls and local state updates.

5. **Schema test reset FK failure (fixed in earlier QA pass).**
   - Files: `database/schema.sql`.
   - Problem: drop order omitted admin invitation/audit tables causing MySQL 1451 during `venuehub_test` reset.
   - Impact: backend test suite setup failed.
   - Recommendation implemented: added missing tables to reverse-dependency drop list.

### P2 — Medium
6. **Password reset is support-request only; no verified tokenized reset flow.**
   - Files: `frontend/src/pages/ForgotPassword.jsx`; `backend/app/routes/auth.py`; schema.
   - Problem: frontend composes a `mailto:` support request; backend has no password reset token endpoint.
   - Impact: no self-service secure reset; operational support dependency.
   - Recommendation: design tokenized reset with expiry/single-use, hashed token storage, rate limiting and email delivery; not implemented in this pass because it requires email delivery credentials and account-design decision.

7. **Email verification absent.**
   - Files: `backend/app/routes/auth.py`, `database/schema.sql`.
   - Problem: registration immediately creates active account; no verification token/state.
   - Impact: weaker identity assurance.
   - Recommendation: add optional verification workflow tied to SMTP/provider; not implemented in this pass to avoid changing account semantics without configured email provider.

8. **CORS globally permissive.**
   - Files: `backend/app/__init__.py`.
   - Problem: `CORS(app)` with defaults.
   - Impact: production cross-origin exposure risk.
   - Recommendation: configure explicit allowed origins via environment variable.

9. **No rate limiting on login/registration.**
   - Files: `backend/app/routes/auth.py`.
   - Problem: repeated authentication attempts are not throttled.
   - Impact: brute-force/credential-stuffing exposure.
   - Recommendation: add reverse-proxy/WAF or Flask-Limiter backed by Redis in production.

### P3 — Low
10. **JWT test secret length warning.**
   - Files: backend test token generation / PyJWT warning.
   - Problem: tests emit `InsecureKeyLengthWarning` for 29-byte test secret.
   - Impact: warning noise only; production secret is environment-provided.
   - Recommendation: use a >=32-byte test secret.

11. **Browser E2E, live ImageKit, live SMTP and PostgreSQL migration not verified.**
   - Problem: no Playwright config, no live credentials, MySQL-only SQL syntax in schema (`DATE_FORMAT`, `ON DUPLICATE KEY UPDATE`, ENUM, `JSON`, `AUTO_INCREMENT`).
   - Impact: production-readiness cannot be fully claimed.
   - Recommendation: controlled live verification and migration plan as documented in other reports.

## Preserved working functionality
- Public venue discovery/search/details, compare and wishlist.
- Customer quotation request/accept/reject and owner quotation response.
- Owner venue management, images, availability and dashboards.
- Admin user/venue/booking/quotation/review governance and secure invitation bootstrap.
- In-app notifications and offline image fallback.
