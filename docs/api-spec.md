# REST API Specification (VenueHub)

## Authentication Endpoints (JWT)
- `POST /api/auth/register` - User registration (Customer / Venue Owner)
- `POST /api/auth/login` - User login & token issuance

## Venue Endpoints
- `GET /api/venues` - Search & filter venues
- `GET /api/venues/:id` - Venue detail view
- `POST /api/venues` - Create venue (Venue Owner)

## Venue Image Endpoints
- `GET /api/venues/storage/config` - Upload configuration (public, non-secret)
- `GET /api/venues/:id/images` - Approved images publicly; all statuses for owner/admin
- `POST /api/venues/:id/images/auth` - Signed ImageKit upload authorization (owner/admin)
- `POST /api/venues/:id/images/finalize` - Verify uploaded asset and persist metadata
- `PATCH /api/venues/:id/images/:imageId/primary` - Set venue cover
- `PATCH /api/venues/:id/images/reorder` - Persist gallery order
- `DELETE /api/venues/:id/images/:imageId` - Delete image + storage asset
- `GET /api/admin/venues/:id/images` - Admin moderation list with counts
- `PATCH /api/admin/venues/:id/images/:imageId/moderation` - Approve/reject photo
- `POST /api/venues/:id/images` - Legacy local multipart upload fallback

See [`image-management.md`](./image-management.md) for request bodies, validation and operations.

## Quotation & Booking Endpoints
- `POST /api/quotations` - Request quotation (Customer)
- `GET /api/quotations` - Manage quotation requests
- `POST /api/bookings` - Create booking
