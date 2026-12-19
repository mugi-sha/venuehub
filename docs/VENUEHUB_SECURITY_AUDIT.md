# Security Audit

Date: 2026-12-17. Scope: non-payment VenueHub application.

## Verified controls
- Public registration accepts only `customer`/`venue_owner`; `role=admin` returns HTTP 400.
- Passwords hashed with bcrypt; login uses `bcrypt.checkpw`; password hash excluded from admin user listing.
- JWT signed HS256 with environment secret; invalid/expired tokens rejected; protected endpoints enforce authentication and re-check live account status/role.
- Inactive/suspended user login rejected (HTTP 403); already-issued JWTs also rejected on protected requests (HTTP 403).
- Admin endpoints use `verify_admin_access`; unauthenticated admin stats returns HTTP 401.
- Owner/customer resource ownership checks present in quotations, bookings, venues, wishlist, notifications and reviews.
- Booking cancellation/completion endpoints enforce role and ownership, use row locks and transactional state changes.
- Admin onboarding uses hashed one-time invitations, expiry/revocation/status checks, transaction and audit logs; no hardcoded admin credentials. Audit entries are visible via admin-only `GET /api/admin/audit-logs`.
- SQL uses parameterized queries in inspected routes; no SQL string concatenation observed.
- Image upload content validation uses Pillow; mocked provider tests pass; ImageKit private keys are backend-only and startup validation fails safely on partial config.

## Findings / residual risk
- **Medium (fixed):** CORS origins are now configurable via `CORS_ALLOWED_ORIGINS`; production defaults to no cross-origin API access. Set the deployed frontend origin explicitly.
- **Medium:** No authentication rate limiting in application code. Use proxy/WAF/Redis limiter.
- **Fixed:** Stale JWTs after deactivation/role change are rejected on every protected request.
- **Fixed:** Quotation responses and booking transitions use row locks; cancellation/completion are transactional.
- **Medium:** No tokenized password reset/email verification (support-request flow only). Requires email provider configuration and account-design decision.
- **Low:** Test JWT secret triggers PyJWT short-key warning.
- **Unverified:** browser E2E authorization matrix, live ImageKit, live SMTP, production deployment/secret store, PostgreSQL migration.

## Data protection notes
- Admin responses exclude password hashes; no JWT/private key logging observed in inspected paths.
- Booking history stores actor/reason; no payment data.
- Rwanda data-protection/privacy policy, retention policy and account deletion workflow are not implemented in repo and should be addressed before controlled launch.
