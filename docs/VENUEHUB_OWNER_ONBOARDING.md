# VenueHub administrator-controlled owner onboarding

Venue-owner access is never self-assigned. Public registration creates **customers only**. A venue owner reaches the dashboard through one of two administrator-controlled paths:

1. Public application (`application_pending`) → administrator approval (`approved`) → owner activation (`active`).
2. Administrator invitation (`invitation_pending`) → owner activation (`active`).

The frontend pages and API guards mirror the workflow, but the backend is authoritative: `verify_request_token` re-reads the live `users` row on every protected request and rejects a previously issued JWT as soon as the account is pending, rejected, suspended, revoked, or no longer approved.

## Status model

`users.status` remains the account-level state (`active`, `inactive`, `suspended`, `revoked`). Owner lifecycle state is stored in `users.onboarding_status`:

| State | Meaning | Owner API access |
|---|---|---|
| `not_applicant` | Non-owner/customer or unapplied account | No |
| `application_pending` | Public application submitted, awaiting review | No |
| `approved` | Administrator approved; activation token issued | No |
| `rejected` | Administrator rejected the application | No |
| `invitation_pending` | Administrator invited the owner; activation outstanding | No |
| `active` | Approved and activated | **Yes** |
| `suspended` | Temporarily blocked by administrator | No |
| `access_revoked` | Permanently revoked by administrator | No |

`owner_applications.status` records the application lifecycle (`pending`, `approved`, `rejected`, `activated`, `revoked`). It is an application record only; there is no duplicate owner account table.

## API surface

### Public

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/owner-applications` | Submit application; creates/links one existing `users` row with `role='venue_owner'`, `status='inactive'`, `onboarding_status='application_pending'`. |
| `POST` | `/api/owner-applications/activate` | Exchange a 48-hour activation token plus a new password for an active owner account. |

### Administrator only

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/admin/owner-applications` | Search/filter/list applications with account status and venue count. |
| `GET` | `/api/admin/owner-applications/stats` | Application/account counts for the dashboard. |
| `GET` | `/api/admin/owner-applications/<id>` | Application detail plus transition history. |
| `POST` | `/api/admin/owner-applications/<id>/approve` | Approve a pending application and issue an activation token. |
| `POST` | `/api/admin/owner-applications/<id>/reject` | Reject with a mandatory reason. |
| `POST` | `/api/admin/owner-applications/<id>/resend` | Regenerate an activation token for an approved application. |
| `POST` | `/api/admin/owner-invitations` | Invite/activate an owner directly without public self-registration. |
| `POST` | `/api/admin/owners/<user_id>/suspend` | Suspend an active owner (reason required). |
| `POST` | `/api/admin/owners/<user_id>/reactivate` | Reactivate a suspended owner (reason required). |
| `POST` | `/api/admin/owners/<user_id>/revoke` | Revoke access (reason required). |
| `GET` | `/api/admin/owners/<user_id>/venues` | Venues owned by that account. |
| `GET` | `/api/admin/owners/<user_id>/history` | Onboarding/access transitions for that owner. |

`PUT /api/admin/users/<user_id>/status` deliberately rejects venue-owner accounts with HTTP 409 and directs administrators to the owner-access endpoints. This keeps `status`, `onboarding_status`, and the audit trail consistent.

## Transaction and audit guarantees

Approval, rejection, activation, invitation, suspension, reactivation, and revocation use database transactions with `SELECT ... FOR UPDATE` on the affected row. Every transition writes:

- `admin_audit_logs`: actor, target, action, previous/new status, reason, timestamp, metadata.
- `owner_application_history`: application/user/actor, previous/new status, reason, timestamp.

Activation token hashes are SHA-256 values; raw tokens are only returned once in the admin response. When SMTP is not configured, the response includes the activation link with an explicit `email_error`, so an administrator can share it securely instead of silently assuming delivery.

## Owner isolation

Existing owner endpoints continue to verify venue ownership against the authenticated `user_id`. Mandatory test G confirms that owner 2 cannot modify, quote, book, or delete owner 3's venue. Central onboarding checks are additive and do not replace those per-resource checks.

## Database rollout

- Fresh installs use `database/schema.sql`, which already includes the onboarding columns, indexes, foreign key, and tables.
- Existing deployments apply the additive, data-preserving `database/migrations/20261218_owner_onboarding.sql`.
- Only `venuehub_test` is used for automated/destructive rehearsal. Never apply a rehearsal to the production `venuehub` database.
- A repeatable rehearsal helper is available at `backend/scripts/rehearse_owner_onboarding_migration.py`.

## Frontend

- `/owner/apply` — public application form; customer registration and login CTAs point here.
- `/owner/activate?token=...` — password setup after approval/invitation.
- `/admin/owners` — counts, search/filter, application review, confirmation prompts, activation link display, suspension/reactivation/revocation, venue list, and history.
- `ProtectedRoute` shows a status-specific access screen for a non-active owner instead of rendering owner pages from a stale role claim.

## Mandatory verification A–H

Implemented in `backend/tests/test_owner_onboarding.py` and executed against `venuehub_test`:

- **A** — Public registration cannot self-assign owner/admin; customer cannot reach owner/admin pages.
- **B** — Pending application is inactive and denied login/API access.
- **C** — Admin approval, activation token, activation, and venue creation succeed with audit evidence.
- **D** — Rejection requires a reason and denies access with audit evidence.
- **E** — Suspension invalidates an already-issued JWT and records previous/new status/reason.
- **F** — Reactivation restores API access after a fresh login.
- **G** — Cross-owner venue, pricing, availability, quotation, booking, update, status, and delete operations are denied.
- **H** — Customer cannot gain admin privileges or approve applications.

Additional executed coverage verifies revocation, onboarding stats/history, and rejection of the legacy owner-status endpoint.

**Executed result:** `python -m pytest -q` → **77 passed, 0 failed**; `npm test -- --run` → **54 passed, 0 failed** (9 files); `npm run build` → PASS. See [`VENUEHUB_QA_TEST_REPORT.md`](../../VENUEHUB_QA_TEST_REPORT.md) for the consolidated evidence.
