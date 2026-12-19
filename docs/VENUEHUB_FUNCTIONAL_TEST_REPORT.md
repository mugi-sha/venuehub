# Functional Test Report

Date: 2026-12-17 10:29 +02:00; Phase 5.1 owner-onboarding regression: 2026-12-18.

| Scenario | Expected | Actual | Result |
|---|---|---|---|
| Backend automated suite | All tests pass against isolated DB | `77 passed, 96 warnings` (Phase 5.1; was `66 passed, 74 warnings`) | PASS |
| Frontend automated suite | All tests pass | `54 passed` (9 files; was `45 passed` in 8 files) | PASS |
| Production build | Vite build succeeds | Built successfully (~1s) | PASS |
| Admin registration attempt | Reject admin role | HTTP 400 | PASS |
| Invalid login | Reject wrong password | HTTP 401 | PASS |
| Unauthenticated admin stats | Require auth | HTTP 401 | PASS |
| Venue search smoke | Public search returns results | HTTP 200 | PASS |
| Accept quotation → booking + date lock | Atomic confirmation | Integration test passed | PASS |
| Duplicate same venue/date | Only one confirmed booking | HTTP 409; second quote stays `quoted` | PASS |
| Manual duplicate booking | Idempotent | HTTP 200; one booking row | PASS |
| Customer cancel | Cancel, release date, history, notify | Lifecycle test passed | PASS |
| Unauthorized customer cancel | Reject | HTTP 403 | PASS |
| Owner complete | Complete confirmed booking | Lifecycle test passed | PASS |
| Customer complete attempt | Reject | HTTP 403 | PASS |
| Cancelled → complete | Reject; cancel idempotent | HTTP 400 / 200 as expected | PASS |
| Inactive account with valid JWT | Protected request rejected | HTTP 403 from account-status check | PASS |
| Stale role in valid JWT | Privileged request rejected | HTTP 403 role-mismatch response | PASS |
| Admin audit logs | Admin-only visibility | HTTP 401/403 for non-admin/anonymous; 200 with metadata for admin | PASS |
| Customer cancel UI action | Sends reason to cancel endpoint | Vitest asserts `/bookings/7/cancel` payload and success notice | PASS |
| Owner complete/cancel UI actions | Use lifecycle endpoints | Vitest asserts `/bookings/8/complete` and `/bookings/8/cancel` payloads | PASS |
| Owner onboarding A — registration | No self-assigned owner/admin | HTTP 400 for both roles; customer cannot reach owner/admin pages | PASS |
| Owner onboarding B — pending | Pending application is inactive | Login 403; pending JWT denied on owner/admin endpoints | PASS |
| Owner onboarding C — approval/activation | Admin approval + activation grants access | Approved/inactive → activated/active; audited; venue creation succeeds | PASS |
| Owner onboarding D — rejection | Rejection requires reason and denies access | HTTP 403 login/API; rejection reason stored and audited | PASS |
| Owner onboarding E — suspension | Old JWT stops working immediately | HTTP 403 for owner routes; previous/new status + reason audited | PASS |
| Owner onboarding F — reactivation | Admin restores access | Fresh login succeeds; reactivation audited | PASS |
| Owner onboarding G — owner isolation | Cross-owner operations denied | Pricing/availability/quotations/bookings/update/status/delete all 403/404 | PASS |
| Owner onboarding H — privilege escalation | Customer cannot approve or become admin | Admin/approve endpoints 403 | PASS |
| Owner revocation | Access permanently removed | JWT and login denied; application marked `revoked`; audit recorded | PASS |
| Owner onboarding UI | Application, activation, status guard and admin actions | Vitest asserts submit/activate payloads, suspended-owner block, confirm and reason prompts | PASS |
| Live browser E2E scenarios A–H | Full UI flows pass | Not executed (no Playwright configured) | NOT RUN |
| Live ImageKit upload/finalize | Real cloud integration works | No credentials | NOT RUN |
| Live SMTP delivery | Real email delivered | No SMTP configured | NOT RUN |

Detailed evidence: `backend/tests/test_booking_flow.py`, `backend/tests/test_booking_lifecycle.py`, `backend/tests/test_auth_governance.py`, `backend/tests/test_owner_onboarding.py`, `frontend/src/pages/BookingLifecycle.test.jsx`, `frontend/src/pages/OwnerBookingActions.test.jsx`, `frontend/src/pages/OwnerOnboarding.test.jsx`. Workflow reference: `VENUEHUB_OWNER_ONBOARDING.md`.
