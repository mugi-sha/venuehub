# VENUEHUB Exact Guest Count & Input Visibility Implementation Report

## Scope
Implemented the exact guest-count feature and a follow-up input/dropdown visibility pass:
- Replaced guest-capacity range selection with one exact numeric `Number of Guests` input on the homepage search panel and venue sidebar filter.
- Wired the frontend to the real backend filter (`guest_count=<exact integer>`).
- Made typed input text, placeholders, labels, and dropdown options clearly visible across the site.
- Kept existing venue discovery filters/behaviors intact.
- Added frontend/backend regression tests and completed local + post-deployment verification.

No database schema changes or migrations were made. No secrets/credentials were added to code.

## Files Changed
### Exact guest count
- `frontend/src/utils/guestCount.js` (new): shared guest-count constants/validation/message helper.
- `frontend/src/components/GuestCountInput.jsx` (new): shared numeric input with HTML constraints and key/paste guards.
- `frontend/src/pages/Home.jsx`: replaced guest range select with exact numeric input; validates and sends `guest_count`.
- `frontend/src/pages/Home.css`: validation/error styling and readable input/select styles.
- `frontend/src/components/HeroSearch.jsx`: exact `Number of Guests` input, placeholder `150`, validation, `Search Venues` submit.
- `frontend/src/components/HeroSearch.css`: readable search fields and select options.
- `frontend/src/components/VenueFilters.jsx`: replaced capacity range slider with exact guest-count input sharing `guest_count` state; Clear All/Apply Filters preserved.
- `frontend/src/components/VenueFilters.css`: exact-input and readable filter option styles.
- `frontend/src/pages/Venues.jsx`: parses/validates URL `guest_count`, sends exact `guest_count` to API, removes legacy `capacity_min`/`capacity_max` UI params, adds guest-specific empty-state message.
- `frontend/src/pages/Venues.css`: guest-count error/empty-state support and readable sort dropdown.
- `frontend/src/data/offlineCatalog.js`: offline fallback matches exact count against both `capacity_min` and `capacity_max`.
- `backend/app/routes/venues.py`: added `_parse_guest_count()` validation (positive whole number, max 10000), applied `guest_count` to `/api/venues` and `/api/venues/search`, returns `guest_count` in response when provided.
- `frontend/src/pages/ExactGuestCount.test.jsx` (new): Vitest/RTL coverage for UI behavior.
- `backend/tests/test_exact_guest_count.py` (new): pytest route coverage for exact guest-count filtering/validation.

### Input/dropdown visibility pass
- `frontend/src/index.css`: larger, higher-contrast inputs/selects, visible placeholders/caret, readable select options, visible select caret.
- `frontend/src/components/HeroSearch.css`, `frontend/src/components/VenueFilters.css`, `frontend/src/pages/Home.css`, `frontend/src/pages/Venues.css`: readable labels, input text, checkbox labels, and dropdown option colors.
- `frontend/src/pages/Login.css`, `frontend/src/pages/Register.css`, `frontend/src/pages/AdminUsers.css`, `frontend/src/pages/AdminDashboard.css`, `frontend/src/pages/OwnerDashboard.css`: readable inputs and select options on other screens.

Unrelated pre-existing untracked file left untouched: `backend/.my.cnf` (do not commit).

## A. Homepage Search UI
- Replaced `Guest capacity` range `<select>` (`1–50`, `51–100`, etc.) with a single numeric input.
- Label: `Number of Guests`.
- Attributes: `type="number"`, `min="1"`, `max="10000"`, `step="1"`, `inputMode="numeric"`, placeholder `150`.
- Validation rejects non-numeric, decimals, `<= 0`, and values above 10000; empty means no guest filter (existing browse behavior).
- Search submits only when guest count is valid; valid search navigates to `/venues?...&guest_count=150`.

## B. Backend Guest Capacity Logic
- Backend uses exact integer `guest_count`.
- Validation: rejects `0`, negative, decimals/non-digits, excessively large values (`> 10000`), with clear 400 message: `guest_count must be a whole number between 1 and 10000`.
- Capacity rule: `venue.capacity_min <= guest_count AND venue.capacity_max >= guest_count` (`v.capacity_min <= %s AND v.capacity_max >= %s`).
- Applied to `GET /api/venues/search` and `GET /api/venues` for consistency.
- No new DB columns/tables/migrations. Existing `capacity_min`/`capacity_max` columns used.

## C. Search Results Behavior
- Exact count passed as `guest_count` query param.
- Example: `150` matches venues where `capacity_min <= 150 <= capacity_max`.
- Venues outside range are excluded by backend SQL and by offline fallback.
- Empty state when guest filter yields none: `No venues currently match your requirement of 150 guests. Try another guest count or adjust your other search filters.`
- Empty guest count keeps normal browse behavior (no guest filter applied).

## D. Sidebar Filter Replacement
- Removed guest-capacity range slider (`capacity.min`/`capacity.max` UI).
- Added exact `Number of Guests` numeric input in sidebar.
- Sidebar input shares the same `guest_count` URL state as main search (changing one updates the other).
- Clear All clears `guest_count`; Apply Filters closes mobile drawer and does not apply invalid input.
- Legacy `capacity_min`/`capacity_max` URL params are removed by the venues page when updating filters.

## E. Validation & UX
- Frontend blocks/flags invalid values (disallowed keys/paste guarded; submit/change validation).
- Backend validates query param and returns 400 for invalid values.
- Max guest count is `10000` (business cap; existing data max capacity is 1500, allowing growth while rejecting absurd values).
- Responsive layout preserved; input/select text, placeholders, and dropdown option words are clearly visible with high contrast on both dark and light surfaces.

## F. Tests Added
- `frontend/src/pages/ExactGuestCount.test.jsx`: exact numeric input rendering/attributes, exact `guest_count` param, invalid input handling, empty browse behavior, API request params, combined filters/sort/pagination, sidebar shared state + clear/apply, no-results message, responsive/CSS checks.
- `backend/tests/test_exact_guest_count.py`: exact capacity range matching, invalid values rejected, valid values accepted, empty browse, combined filters/sort/pagination, boundary matching.

## G. Local Test & Build Results
- `cd frontend && npm test -- --run src/pages/ExactGuestCount.test.jsx --reporter=dot` → **PASS** (15/15).
- `cd frontend && npm test -- --run` → **76 passed, 3 failed** (14 files/79 tests). The 3 failures are pre-existing/unrelated in `src/pages/test_params.test.jsx` (route-param isolation test expecting `101`).
- `cd backend && python -m pytest tests/test_exact_guest_count.py -q` → **PASS** (18/18).
- Full backend suite: **blocked by local environment** (local MySQL `venuehub_test` root access unavailable on port 3306; temp MySQL 8.4 hit an environment-specific schema/FK setup issue). Production target is PostgreSQL/Neon; no schema was changed.
- `cd frontend && npm run build` → **PASS** (Vite production build).

## H. Deployment Status
Committed and pushed to `main` with user approval:
- `fd9f675` — `Use exact guest count for venue search`
- `67b284e` — `Improve visibility of form inputs and dropdowns`

Deployments occurred via the native Vercel and Render GitHub integrations:
- **Backend**: Render native GitHub deployment for `fd9f675` (`main - venuehub-api`, deployment `8984116587`) reached `state: success` at `https://venuehub-api.onrender.com`.
- **Frontend**: `https://webook.vercel.app` now serves the current build (CSS bundle `index-Xes2ZbpW.css` matches local `dist`; JS contains `Number of Guests`, `guest_count`, and the guest-specific no-match message).

### GitHub Actions workflow note
The existing workflow runs for these commits failed due to missing/insufficient repository secrets — deployments still succeeded through the native provider integrations:
- `.github/workflows/deploy-backend.yml`: `RENDER_API_KEY` lacks `services.read` scope (`HTTP 403 insufficient_token_scope` from `GET /services?limit=100`).
- `.github/workflows/deploy-frontend.yml`: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, and `VITE_API_URL` are not configured in GitHub secrets, so `vercel env add ... --token "$VERCEL_TOKEN"` failed with `missing-token-value`.

Workflows were not modified. To make Actions green, add the missing Vercel secrets and grant `services.read` to the Render API key.

## I. Post-Deployment Verification (live)

### I.1 Live API (`https://venuehub-api.onrender.com`)
| Request | Result |
| --- | --- |
| `GET /api/venues/search?guest_count=150` | 200, 6 venues; first capacity ranges `100–450`, `150–600`, `80–500`; `guest_count=150` |
| `GET /api/venues/search?guest_count=150&city=Kigali&pricing_type=fixed&sort=price_low&limit=2` | 200, 2 venues, combined filters applied |
| `GET /api/venues?guest_count=150` | 200, 6 venues; `guest_count=150` |
| `GET /api/venues/search?guest_count=1` | 200, 0 venues (valid cap, no matches) |
| `GET /api/venues/search?guest_count=10000` | 200, 0 venues (valid upper bound, no matches) |
| `GET /api/venues/search?guest_count=` | 200, 10 venues (empty = normal browse) |
| `GET /api/venues/search?guest_count=0` | 400 `guest_count must be a whole number between 1 and 10000` |
| `GET /api/venues/search?guest_count=-5` | 400 same message |
| `GET /api/venues/search?guest_count=12.5` | 400 same message |
| `GET /api/venues/search?guest_count=abc` | 400 same message |
| `GET /api/venues/search?guest_count=10001` | 400 same message |

### I.2 Live Browser E2E (`https://webook.vercel.app`, headless Chrome/CDP)
- **A. Homepage input**: single `Number of Guests` input, `type=number`, `min=1`, `max=10000`, `step=1`, placeholder `150`; computed `15.68px` text, `52px` min-height, high-contrast text.
- **B/C. Validation**: entering `0` displays `Please enter a whole number of guests between 1 and 10,000.` and `aria-invalid=true`.
- **A/B/D. Submit**: entering `150` and submitting navigates to `/venues?guest_count=150`; hero and sidebar inputs both show `150`; 6 venue cards displayed, all capacity ranges containing `150` (`150–600`, `100–450`, `60–220`, `80–500`, ...).
- **C. No-match message**: `/venues?guest_count=150&city=Neverland` shows `No venues currently match your requirement of 150 guests. Try another guest count or adjust your other search filters.` `/venues?guest_count=10000` shows the equivalent 10,000-guest message.
- **D. Empty browse**: `/venues` shows empty guest inputs and normal venue browse.
- **E. Combined filters**: hero location/date/event type/price range and sort dropdown preserved; `/venues` sort dropdown `42px` min-height, `14.72px` text with readable option labels.
- **F. Sidebar**: changing sidebar guest count to `200` and clicking `Apply Filters` navigates to `guest_count=200` and syncs both inputs; entering `0` shows the friendly error without submitting; `Clear All` clears `guest_count` and both inputs.
- **G. Visibility/responsive**: homepage dropdown options have readable words with white background and `#102b55` text; mobile viewport (`390×844`) shows the guest input (302×52px) and both selects (52px height), no horizontal overflow.

### I.3 Not verified from this environment
- `https://webook.rw` / `https://www.webook.rw`: DNS does not resolve from this environment (custom domain DNS must be pointed at Vercel by the domain registrar). The live Vercel deployment at `https://webook.vercel.app` was used for all frontend checks.
- Full backend pytest suite: local MySQL test DB environment limitation (see G).

## J. Final Confirmation
- Exact numeric guest-count input and shared `guest_count` state: **implemented, deployed, verified live**.
- Backend exact capacity filtering + strict validation (no DB migration): **implemented, deployed, verified live**.
- Input/dropdown visibility improvements: **implemented, deployed, verified live**.
- Existing filters, sorting, pagination, comparison, favorites, and browse behavior: **preserved; targeted tests + live checks passed**.
- No secrets committed; `backend/.my.cnf` remains untracked.

## K. Full Deployed-App Audit & Fixes (`da1b57b`)
A full live audit of `https://webook.vercel.app` + `https://venuehub-api.onrender.com` was run across public/authenticated pages, forms, API endpoints, and desktop/mobile viewports.

### Errors found and fixed
1. **Homepage platform stats 404**: the frontend called `GET /api/venues/home-stats`, which did not exist in the backend. Every homepage load produced a console/network 404 and all three hero stats showed `—`.
   - Added `GET /api/venues/home-stats` in `backend/app/routes/venues.py`, returning `approved_venues`, `venue_owners`, and `verified_reviews` counted from existing `venues`, `users`, and `reviews` tables (no schema changes).
   - Updated `frontend/src/pages/Home.jsx` so a legitimate `0` renders as `0` (not `—`) and a stats-endpoint failure falls back to `0` instead of a permanent dash.
   - Added SQLite-backed regression tests in `backend/tests/test_home_stats.py` (non-zero and zero counts).
2. **Pre-existing frontend test failures**: `frontend/src/pages/test_params.test.jsx` rendered `useParams()` outside `<Routes>`, causing 3 failures in the full Vitest suite. Added the route definition; full suite now passes 79/79.

### Audit coverage and results after the fix
- **Routes (desktop + 390×844 mobile)**: `/`, `/venues` (including exact guest count, combined filters, no-match), `/venues/9`, `/venues/10`, `/venues/11`, `/compare`, `/login`, `/register`, `/forgot-password`, `/owner/apply`, `/owner/activate`, `/admin/invite`, 404 page — no JS exceptions, no console errors, no broken images, no horizontal overflow.
- **Authenticated customer flows**: UI login → `/dashboard`, `/dashboard/quotations`, `/dashboard/bookings`, `/dashboard/wishlist`, `/dashboard/notifications`, venue save/wishlist (`POST /api/wishlist`), quotation request modal (`POST /api/quotations`), availability check, comparison, newsletter subscribe — all succeeded with zero console/HTTP errors.
- **API**: all public GET endpoints used by the frontend returned 200; `/api/venues/home-stats` returns `{"approved_venues": 10, "venue_owners": 1, "verified_reviews": 6}`; exact guest-count filtering and validation remain intact.
- **Expected non-200 responses (not bugs)**: `GET /api/admin/invitations/validate?token=bad` returns 404 with `"This invitation link is invalid."`, displayed by the invitation page; role-restricted endpoints correctly return 403 for customer tokens.
- **Local checks**: backend `20 passed` (exact guest count + home stats), frontend `79 passed (14 files)`, `npm run build` PASS.
- **Post-deploy verification**: Render deployment `8989937253` succeeded; live homepage now displays `10 Approved venues`, `1 Registered venue owners`, `6 Verified reviews` with zero network/console errors; frontend bundle `index-ieTyT0v7.js` deployed on Vercel.
