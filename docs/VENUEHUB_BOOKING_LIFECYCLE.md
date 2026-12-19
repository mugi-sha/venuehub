# WeBook Booking Lifecycle

## States
- `confirmed`: booking created atomically from an accepted quotation; venue date locked.
- `cancellation_requested`: reserved for future approval-based cancellation policy (schema-compatible but not emitted by current API).
- `cancelled`: booking retained in history, reason/time/actor recorded, availability released when no other confirmed booking exists on that venue/date.
- `completed`: event finalized by venue owner/admin; customer becomes review-eligible.

## Quotation → booking confirmation
`POST /api/quotations/<id>/accept` and `POST /api/bookings` both:
1. authenticate and enforce customer role/ownership;
2. lock quotation/venue/availability rows inside a transaction;
3. reject already booked/blocked dates with HTTP 409;
4. reject duplicate confirmed bookings for the same venue/date;
5. create one confirmed booking and set availability to `booked`;
6. insert booking history (`confirmed`) and notifications;
7. commit atomically or roll back on any failure.

## Cancellation
`POST /api/bookings/<id>/cancel` (JSON body `{ "reason": "..." }`):
- Allowed: owning customer, venue owner of the booking venue, admin.
- Rejects other users, completed bookings, and invalid states.
- Idempotent for already-cancelled bookings.
- Stores `status=cancelled`, `cancellation_reason`, `cancelled_at`, `cancelled_by`.
- Writes history with previous/new status, actor role, reason and timestamp.
- Releases availability only if no other confirmed booking remains for that venue/date.
- Notifies customer/owner (excluding duplicate notification to actor).

## Completion
`POST /api/bookings/<id>/complete`:
- Allowed: venue owner of the booking venue or admin only.
- Only `confirmed` bookings can be completed; cancelled bookings cannot be completed.
- Stores `completed_at`, writes history, notifies both parties.
- Enables eligible review submission for the customer.

## History
`GET /api/bookings/<id>` includes `history[]` with previous status, new status, actor, role, reason and timestamp. History is read-only through the API.

## Rescheduling
Rescheduling is **not implemented**. It is documented as an explicit limitation rather than implemented unsafely. Current safe path: cancel existing booking (which releases date) then create a new quotation/booking after availability checks.

## Tests
- `tests/test_booking_flow.py`: accept→confirm+date lock, duplicate same-day conflict (409), idempotent manual booking.
- `tests/test_booking_lifecycle.py`: cancel+date release+history, unauthorized customer rejection, owner completion/customer denial, idempotent cancel and cancelled→complete rejection.
