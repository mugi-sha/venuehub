# Venue Image Management (ImageKit)

VenueHub stores image **metadata** in MySQL and the actual files with a storage
provider. The current production provider is [ImageKit](https://imagekit.io/);
legacy `/uploads/...` images remain supported without rewriting existing rows.

The private ImageKit key never reaches the browser. Browsers receive a
short-lived signature, upload directly to ImageKit, and Flask verifies the
result before writing anything to the database.

---

## 1. Configuration

Add these variables to `backend/.env` (see `backend/.env.example`):

```env
IMAGEKIT_PUBLIC_KEY=public_xxxxxxxxxxxxxxxx
IMAGEKIT_PRIVATE_KEY=private_xxxxxxxxxxxxxxx
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_imagekit_id
MAX_IMAGE_UPLOAD_BYTES=8388608
IMAGEKIT_REQUEST_TIMEOUT_SECONDS=8
```

`IMAGEKIT_REQUEST_TIMEOUT_SECONDS` (default `8`) caps every provider call and
disables SDK retries, so a poor or absent connection cannot make Flask appear
hung. It is safe to leave unset.

| Behaviour | Result |
| --- | --- |
| All three ImageKit values blank | Cloud uploads disabled. Existing local images keep working. Upload APIs return a clear `503`; the UI shows a configuration notice (and a local fallback in development only). |
| All three present and valid | ImageKit provider initialised at startup. |
| Only one or two present | Startup fails with a message listing the missing variable names. Secret values are never logged. |
| `IMAGEKIT_URL_ENDPOINT` not `https://` | Startup fails with a validation error. |

Restart Flask after changing `.env`. Never commit `.env`; only update the
tracked `.env.example` placeholders.

ImageKit credentials live under **Developer Options → API Keys** and
**URL-endpoint** in the ImageKit dashboard.

---

## 2. Database Migration

Existing installations must apply:

```bash
mysql -u root -p venuehub < database/migrations/003_venue_images_imagekit.sql
```

The migration is idempotent and can be run more than once. It:

* adds provider/file metadata, uploader and moderation columns to
  `venue_images`;
* widens `image_url` to `VARCHAR(512)`;
* adds lookup/uniqueness indexes and `uploaded_by` / `moderated_by` foreign
  keys;
* enforces **at most one primary image per venue** with the generated
  `primary_venue_slot` unique key;
* marks existing local rows as `provider='local'`,
  `moderation_status='approved'`;
* creates `image_upload_sessions` and `image_cleanup_queue`.

Fresh installs already get the same tables from `database/schema.sql`.

No binary image data is stored in MySQL.

---

## 3. Upload Flow

```text
Browser                 Flask                        ImageKit
  |  POST /images/auth     |                            |
  |----------------------->| verify JWT + venue owner   |
  |                        | validate declared metadata |
  |                        | create upload session      |
  |<-----------------------| token/signature/folder     |
  |                                                     |
  |  direct multipart upload (signed)                   |
  |---------------------------------------------------->|
  |<----------------------------------------------------| fileId
  |  POST /images/finalize |                            |
  |----------------------->| fetch file metadata ------>|
  |                        | download bytes ----------->|
  |                        | Pillow validation          |
  |                        | path/name/session match    |
  |                        | INSERT venue_images        |
  |<-----------------------| serialized image record    |
```

Key properties:

* the browser cannot choose the storage folder or final file name — Flask
  generates a safe name and records it in the upload session;
* authorization expires after **30 minutes** (signature validity is 30
  minutes);
* finalization re-fetches provider metadata and validates the **actual
  bytes**, not just the client-declared MIME type;
* client-supplied URLs and file IDs are never trusted; file IDs must match the
  session folder/name and the provider response;
* a failed finalize attempts to delete the remote asset, and records it in
  `image_cleanup_queue` if that cleanup also fails;
* an optional `replace_image_id` lets a replacement proceed when the gallery is
  already at the 10-photo limit. The old row and remote asset are removed only
  after the new record is inserted successfully.

### Validation rules

| Rule | Value |
| --- | --- |
| Accepted formats | JPEG, PNG, WebP (extension + MIME + actual Pillow format) |
| Maximum size | `MAX_IMAGE_UPLOAD_BYTES` (default 8 MB) |
| Minimum dimensions | 400 × 300 |
| Maximum dimensions | 12,000 px per side |
| Pixel safety cap | 40 megapixels |
| Gallery size | 10 images per venue |
| Filenames | `secure_filename` + server-generated unique name |
| Ownership | Venue owner (or admin); sessions bound to the authenticated user |
| Replacement | Target must exist in the same venue; must be a different asset |

---

## 4. API Reference

Base URL: `http://127.0.0.1:5000/api`

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/venues/storage/config` | Public | Non-secret upload config (`enabled`, accepted types, limits). |
| `GET` | `/venues/:venue_id/images` | Public / owner / admin | Public call returns approved images only; owners/admins also see pending and rejected. |
| `POST` | `/venues/:venue_id/images/auth` | Owner / admin | Issue signed ImageKit upload credentials and create upload sessions. |
| `POST` | `/venues/:venue_id/images/finalize` | Owner / admin | Verify the uploaded asset and persist metadata. |
| `PATCH` | `/venues/:venue_id/images/:image_id/primary` | Owner / admin | Set the venue cover. |
| `PATCH` | `/venues/:venue_id/images/reorder` | Owner / admin | Persist gallery order; all venue image IDs must be supplied. |
| `DELETE` | `/venues/:venue_id/images/:image_id` | Owner / admin | Delete the row and the provider/local asset. |
| `GET` | `/admin/venues/:venue_id/images` | Admin | List every status with `counts`. |
| `PATCH` | `/admin/venues/:venue_id/images/:image_id/moderation` | Admin | Approve or reject a photo with an optional note. |
| `POST` | `/venues/:venue_id/images` | Owner / admin | Legacy multipart upload to local storage (development fallback). |
| `PUT` | `/venues/:venue_id/images/:image_id` | Owner / admin | Legacy caption / primary update. |

### Auth request

```json
{
  "files": [
    { "filename": "garden.jpg", "content_type": "image/jpeg", "size": 204800 }
  ],
  "replace_image_id": 42
}
```

`replace_image_id` is optional. Up to 10 files may be authorized at once.

### Finalize request

```json
{
  "upload_session_id": "4f7e...",
  "file_id": "ik_file_abc123",
  "make_primary": true,
  "replace_image_id": 42,
  "caption": "Garden at dusk"
}
```

### Moderation request

```json
{ "status": "rejected", "note": "Photo is too blurry" }
```

---

## 5. Moderation and Public Visibility

* New owner uploads start as `pending`; admin uploads are `approved`
  automatically.
* Public venue cards, galleries and detail pages query **approved images only**.
* Owners and admins can see every status in authenticated views.
* A pending image may be selected as primary, but public cover queries fall
  back to an approved image so unapproved content never appears publicly.
* Rejecting the current primary promotes the next approved image.
* Rejection notes are visible to the owner in the Photos tab.

---

## 6. Delivery and Frontend Components

Reusable components:

| Component | Responsibility |
| --- | --- |
| `VenueImageUploader` | Multi-file selection, drag/drop, client-side validation, progress, dev local fallback. |
| `VenueImageManager` | Owner Photos tab: list, upload, cover, reorder, replace, delete, status chips. |
| `VenueImageCard` | Per-image card, moderation status, admin/owner actions. |
| `VenuePrimaryImage` | Responsive image with `srcSet`, lazy loading and fallback. |
| `VenueImageGallery` | Venue detail gallery, side thumbnails, lightbox. |
| `ImagePreview` | Keyboard-accessible full-screen preview with thumbnails. |
| `ImageUploadProgress` | Accessible progress bar and per-file error state. |
| `ImageFallback` | Dark-theme placeholder when an image is missing or broken. |

ImageKit URLs receive edge transformations. Local `/uploads/...` URLs are
served unchanged (no transform query string is invented):

| Preset | Dimensions | Quality | Used by |
| --- | --- | --- | --- |
| `card` | 450 × 300 | 80 | Venue cards |
| `detail` | 1200 × 800 | 82 | Detail gallery / lightbox |
| `thumb` | 250 × 180 | 75 | Owner cards, thumbnails |

The frontend generates `1x / 1.5x / 2x` candidates and only applies them when
the host is `*.ik.imagekit.io`. Images default to `loading="lazy"` and
`decoding="async"` with explicit `sizes`; an eager/high-priority option is
available for future hero use. Every image has an `onError` fallback. Admin and
public cover images always fall back gracefully when the provider is
unavailable.

For offline testing, copies of the seed photos are bundled in
`frontend/public/offline/`. When a cloud URL (ImageKit **or** Cloudinary)
fails to load, `useOfflineImage` swaps in one of those local photos
deterministically before showing the generic `ImageFallback`. These files are
served by Vite (and copied into `dist/`), so galleries still show real imagery
with no internet and with Flask stopped. Local `/uploads/...` records are
served directly by Flask and also work without internet.

### Quick offline test

1. Start Flask and Vite once while online (dependencies must already be
   installed). After that, internet access is not required.
2. Open `http://127.0.0.1:5173/` — venue cards use local `/uploads/seed/...`
   records and load normally.
3. To simulate a cloud-only installation without needing the real CDN, point a
   gallery row at a deliberately unreachable Cloudinary URL:

   ```sql
   UPDATE venue_images
   SET image_url = 'https://res.cloudinary.com/demo/image/upload/v1/offline-test.jpg'
   WHERE id = 1;
   ```

   Reload the venue page. The photo area shows a bundled `/offline/*.jpg`
   instead of a broken image. Restore the row with your original URL afterwards.

### Login screen background

`GET /api/venues/login-background` is a public endpoint that selects an
approved venue photo from `venue_images` joined to `venues`. It ranks reception
and ballroom photos first, then garden/outdoor imagery, then halls; primary,
landscape and higher-resolution rows win ties. It returns only the image URL
and harmless venue metadata — no credentials.

The login page calls that endpoint and paints the result as a full-viewport
background. If Flask or the image is unavailable, it falls back to the bundled
`/offline/grand-ballroom.jpg`, which is a copy of the same seeded venue photo.
No image table or hardcoded cloud URL was added.

---

## 7. Testing

Backend tests use an isolated `venuehub_test` database and a fake ImageKit
provider — **no live network calls and no real credentials are needed**:

```bash
cd backend
python -m pytest -q
```

Frontend tests cover URL transforms, responsive attributes, fallback rendering,
gallery/preview behaviour, uploader validation, cloud upload orchestration and
the development local fallback:

```bash
cd frontend
npm test
npm run build
```

The repository has been verified with:

* `python -m pytest -q` → 51 passed;
* `npm test` → 33 passed;
* `npm run build` → production build succeeds.

> Real ImageKit upload/delete calls have **not** been exercised in this
> environment because no live credentials are configured. Provider behaviour
> is covered by mocked backend tests; live storage must be verified after
> credentials are added.

---

## 8. Monitoring and Maintenance

Application startup logs:

* `Image storage provider configured: imagekit` — healthy configuration;
* `ImageKit is not configured...` — intentional local/disabled mode;
* `Image storage configuration error: ...` — invalid or partial configuration.

Useful operational queries:

```sql
-- Photos awaiting moderation
SELECT venue_id, COUNT(*) AS pending
FROM venue_images
WHERE moderation_status = 'pending'
GROUP BY venue_id;

-- Expired upload sessions that were never finalized
SELECT COUNT(*) AS expired_pending
FROM image_upload_sessions
WHERE status = 'pending' AND expires_at < NOW();

-- Remote assets that could not be deleted (should normally be empty)
SELECT provider, file_id, reason, attempts, last_error, created_at
FROM image_cleanup_queue
ORDER BY created_at DESC;

-- Venues without an approved public cover
SELECT v.id, v.name
FROM venues v
WHERE v.is_active = TRUE
  AND NOT EXISTS (
    SELECT 1 FROM venue_images i
    WHERE i.venue_id = v.id AND i.moderation_status = 'approved'
  );
```

`image_cleanup_queue` has no background worker in this project. If it contains
rows, retry deletion with the provider dashboard or a small operations script,
then remove the resolved rows. Upload sessions expire automatically; old
pending rows are safe to mark `expired`.

Also monitor the ImageKit dashboard for bandwidth, storage and transformation
usage, and configure provider-side alerts where available.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `storage/config` shows `enabled:false, reason:not_configured` | ImageKit env values blank or Flask not restarted | Set all three values and restart. |
| Startup fails: "partially configured" | One or two env values missing | Fill all three; never mix environments. |
| Startup fails: URL endpoint error | Missing `https://` or invalid URL | Use the exact URL-endpoint from ImageKit. |
| Upload auth returns `503` | Provider disabled or configuration error | Check startup logs and storage config. |
| Upload auth returns `502` | ImageKit authentication/network failure | Check provider status and API keys. |
| `image_path_mismatch` on finalize | Asset is outside the session folder/name | Do not rename/move files between upload and finalize; retry the upload. |
| "already finalized or expired" | Session older than 30 minutes or reused | Start a new upload. |
| Photo uploaded but not public | Moderation is `pending` | Approve it in Admin → Venues → Photos. |
| Public cover looks wrong while a pending photo is primary | Public covers intentionally use only approved images | Approve the pending photo or choose an approved cover. |
| Gallery is full | 10-image cap | Delete a photo or use Replace. |
| Local dev uploads appear instead of ImageKit | Cloud storage is not configured and `import.meta.env.DEV` is true | Expected development fallback; configure ImageKit for production. |
| Broken image icon | Provider URL/asset missing | The UI shows a bundled `/offline/` photo, then `ImageFallback`; check ImageKit for the file. |
| Photos disappear with no internet | Image data contains `ik.imagekit.io` or `res.cloudinary.com` URLs; the browser cannot reach the CDN | Expected: local `/offline/` photos are shown automatically. Seed `/uploads/...` rows for fully local testing. |
| Flask looks hung on poor internet | SDK default is a 60s read timeout plus two retries | `IMAGEKIT_REQUEST_TIMEOUT_SECONDS=8` and `max_retries=0` are now used; cloud calls fail fast and the UI falls back. |

---

## 10. Migrating to Another Provider

The application depends on a provider-independent interface
(`app/services/image_storage/image_storage_interface.py`). To add a provider:

1. Implement an adapter with:
   `provider_name`, `generate_upload_auth(folder, file_name, ...)`,
   `get_file(file_id)`, `download(file_path, max_bytes)`,
   `delete_file(file_id)`, and `build_public_url(file_path)`.
2. Return normalized metadata (`file_id`, `file_path`, `url`, `name`, `mime`,
   `size`, `width`, `height`, `is_private_file`).
3. Register it in `get_image_storage()` behind new environment variables.
4. Keep `venue_images.provider` and `file_id` unique per provider; existing
   local and ImageKit rows can coexist.
5. Add mocked tests for auth parameters, metadata verification, downloads,
   deletion and failure paths.
6. Add a cleanup path for assets that fail remote deletion.
7. Update the frontend URL-transform helper only if the new provider supports
   on-the-fly transforms; otherwise return the resolved URL unchanged.

Do **not** delete legacy `/uploads/` assets during migration. The gallery
queries already support mixed providers.
