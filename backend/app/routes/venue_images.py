"""Secure venue image upload, management and moderation endpoints.

Cloud uploads use ImageKit's browser-upload flow:

1. ``POST /images/auth`` verifies ownership and returns a signed, short-lived
   upload token plus a server-chosen file name and folder.
2. The browser uploads directly to ImageKit (the private key never leaves Flask).
3. ``POST /images/finalize`` re-fetches provider metadata, downloads the actual
   bytes, re-validates them with Pillow, and only then writes MySQL metadata.

Client-supplied URLs and file IDs are never trusted. File IDs are verified
against the upload session folder/file name and the provider API before they
are stored.
"""

from __future__ import annotations

import datetime
import logging
import re
import secrets
import uuid
from urllib.parse import unquote

from flask import Blueprint, jsonify, request

from app.auth_utils import verify_request_token
from app.database import get_db_connection
from app.services.image_records import (
    delete_local_image,
    delete_remote_asset,
    enqueue_cleanup,
    serialize_image,
)
from app.services.image_storage import (
    ImageStorageConfigurationError,
    get_image_storage,
    load_imagekit_config,
)
from app.services.image_storage.image_storage_interface import ImageStorageError
from app.utils.image_validation import (
    ALLOWED_MIME_TYPES,
    DEFAULT_MAX_BYTES,
    ImageValidationError,
    build_safe_file_name,
    normalize_mime,
    validate_image_bytes,
    validate_upload_metadata,
)

logger = logging.getLogger(__name__)

venue_images_bp = Blueprint('venue_images', __name__)
admin_venue_images_bp = Blueprint('admin_venue_images', __name__)

MAX_IMAGES_PER_VENUE = 10
MAX_FILES_PER_AUTH_REQUEST = 10
UPLOAD_SESSION_LIFETIME_MINUTES = 30
IMAGEKIT_AUTH_EXPIRY_SECONDS = 1800
FILE_ID_PATTERN = re.compile(r'^[A-Za-z0-9_-]{6,255}$')
SESSION_ID_PATTERN = re.compile(r'^[0-9a-fA-F-]{36}$')
MODERATION_STATUSES = {'approved', 'rejected'}


def _error(message, status=400, code=None):
    body = {"status": "error", "message": message}
    if code:
        body['code'] = code
    return jsonify(body), status


def _authenticate():
    payload, auth_error = verify_request_token(request)
    if auth_error:
        error_body, status = auth_error
        return None, None, (jsonify(error_body), status)
    return payload.get('user_id'), payload.get('role'), None


def _authorize_venue(cursor, venue_id, user_id, user_role):
    cursor.execute("SELECT id, owner_id, name FROM venues WHERE id = %s", (venue_id,))
    venue = cursor.fetchone()
    if not venue:
        return None, _error("Venue not found", 404)
    if user_role != 'admin' and venue['owner_id'] != user_id:
        return None, _error(
            "Access denied. You do not own this venue.",
            403,
            'venue_forbidden',
        )
    return venue, None


def _storage_or_error():
    try:
        storage = get_image_storage()
    except ImageStorageConfigurationError:
        logger.error('Image storage configuration is invalid; cloud uploads are unavailable.')
        return None, _error(
            "Cloud image storage is not configured correctly. "
            "Contact the site administrator.",
            503,
            'image_storage_unavailable',
        )

    if storage is None:
        return None, _error(
            "Cloud image storage is not configured. Add ImageKit credentials "
            "to the backend environment to enable photo uploads.",
            503,
            'image_storage_unavailable',
        )
    return storage, None


def _max_upload_bytes():
    try:
        return load_imagekit_config().max_upload_bytes
    except ImageStorageConfigurationError:
        return DEFAULT_MAX_BYTES


def _clean_caption(value):
    if value is None:
        return None
    if not isinstance(value, str):
        raise ImageValidationError('Caption must be text.')
    caption = value.strip()
    if len(caption) > 100:
        raise ImageValidationError('Captions must be 100 characters or fewer.')
    return caption or None


def _session_is_expired(session):
    expires_at = session.get('expires_at')
    return not expires_at or expires_at <= datetime.datetime.now()


def _expected_file_path(session):
    folder = (session.get('folder') or '').rstrip('/')
    file_name = session.get('file_name') or ''
    if not folder or not file_name:
        return None
    return f"{folder}/{file_name}"


def _path_matches_session(provider_path, session):
    expected = _expected_file_path(session)
    if not expected or not isinstance(provider_path, str):
        return False

    normalized = unquote(provider_path.strip())
    if '\\' in normalized or '..' in normalized:
        return False
    if any(ord(char) < 32 for char in normalized):
        return False
    return normalized == expected


def _load_session_for_update(cursor, session_id, venue_id):
    cursor.execute(
        """
        SELECT id, venue_id, user_id, provider, token, folder, file_name,
               original_filename, declared_mime, declared_size, status,
               created_at, expires_at, finalized_at
        FROM image_upload_sessions
        WHERE id = %s AND venue_id = %s
        FOR UPDATE
        """,
        (session_id, venue_id),
    )
    return cursor.fetchone()


def _load_session_for_read(cursor, session_id, venue_id):
    cursor.execute(
        """
        SELECT id, venue_id, user_id, provider, token, folder, file_name,
               original_filename, declared_mime, declared_size, status,
               created_at, expires_at, finalized_at
        FROM image_upload_sessions
        WHERE id = %s AND venue_id = %s
        """,
        (session_id, venue_id),
    )
    return cursor.fetchone()


def _image_capacity_state(cursor, venue_id):
    cursor.execute(
        "SELECT COUNT(*) AS total FROM venue_images WHERE venue_id = %s",
        (venue_id,),
    )
    existing = int(cursor.fetchone()['total'])

    cursor.execute(
        """
        SELECT COUNT(*) AS total FROM image_upload_sessions
        WHERE venue_id = %s AND status = 'pending' AND expires_at > NOW()
        """,
        (venue_id,),
    )
    pending_sessions = int(cursor.fetchone()['total'])
    return existing, pending_sessions


def _next_sort_order(cursor, venue_id):
    cursor.execute(
        "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM venue_images WHERE venue_id = %s",
        (venue_id,),
    )
    return int(cursor.fetchone()['max_order']) + 1


def _venue_primary_state(cursor, venue_id):
    cursor.execute(
        """
        SELECT COUNT(*) AS total,
               COALESCE(SUM(is_primary), 0) AS primaries
        FROM venue_images
        WHERE venue_id = %s
        """,
        (venue_id,),
    )
    row = cursor.fetchone()
    return int(row['total']), int(row['primaries'])


def _insert_image(cursor, **values):
    from app.database import insert_returning_id
    # insert_returning_id expects %s positional params; convert named dict to positional
    sql = """
        INSERT INTO venue_images (
            venue_id, provider, file_id, file_path, thumbnail_url,
            original_filename, size_bytes, image_format, width, height,
            image_url, is_primary, sort_order, caption, uploaded_by,
            moderation_status
        ) VALUES (
            %s, %s, %s, %s, %s,
            %s, %s, %s, %s, %s,
            %s, %s, %s, %s, %s,
            %s
        )
    """
    params = (
        values['venue_id'], values['provider'], values['file_id'], values['file_path'], values['thumbnail_url'],
        values['original_filename'], values['size_bytes'], values['image_format'], values['width'], values['height'],
        values['image_url'], values['is_primary'], values['sort_order'], values['caption'], values['uploaded_by'],
        values['moderation_status'],
    )
    return insert_returning_id(cursor, sql, params)


@venue_images_bp.route('/storage/config', methods=['GET'])
def image_storage_config():
    """Expose non-secret upload configuration to the frontend."""
    max_bytes = _max_upload_bytes()
    base = {
        'provider': 'imagekit',
        'max_upload_bytes': max_bytes,
        'max_images_per_venue': MAX_IMAGES_PER_VENUE,
        'accepted_types': sorted(ALLOWED_MIME_TYPES),
    }

    try:
        config = load_imagekit_config()
    except ImageStorageConfigurationError:
        config = None

    if config is None or not config.is_configured:
        return jsonify({
            "status": "success",
            "data": {
                **base,
                'enabled': False,
                'reason': 'not_configured',
            },
        }), 200

    return jsonify({
        "status": "success",
        "data": {
            **base,
            'enabled': True,
            'public_key': config.public_key,
            'url_endpoint': config.url_endpoint,
        },
    }), 200


@venue_images_bp.route('/<int:venue_id>/images/auth', methods=['POST'])
def create_upload_authorization(venue_id):
    """Issue short-lived ImageKit upload credentials for one or more files."""
    user_id, user_role, auth_error = _authenticate()
    if auth_error:
        return auth_error

    data = request.get_json(silent=True) or {}
    requested_files = data.get('files')

    replace_image_id = data.get('replace_image_id')
    if replace_image_id not in (None, ''):
        try:
            replace_image_id = int(replace_image_id)
        except (TypeError, ValueError):
            return _error("replace_image_id must be an integer.", 400, 'invalid_replace_id')
        if replace_image_id <= 0:
            return _error("replace_image_id must be an integer.", 400, 'invalid_replace_id')
    else:
        replace_image_id = None

    if not isinstance(requested_files, list) or not requested_files:
        return _error("A list of files is required.", 400, 'files_required')
    if len(requested_files) > MAX_FILES_PER_AUTH_REQUEST:
        return _error(
            f"Upload at most {MAX_FILES_PER_AUTH_REQUEST} photos at a time.",
            400,
            'too_many_files',
        )

    max_bytes = _max_upload_bytes()
    prepared = []
    for item in requested_files:
        if not isinstance(item, dict):
            return _error("Each file entry must be an object.", 400, 'invalid_file_entry')

        filename = item.get('filename')
        content_type = item.get('content_type')
        size = item.get('size')

        if not isinstance(filename, str) or len(filename) > 255:
            return _error("A valid image filename is required.", 400, 'invalid_filename')

        try:
            validate_upload_metadata(filename, content_type, size, max_bytes=max_bytes)
            provider_file_name, original_name = build_safe_file_name(filename)
        except ImageValidationError as exc:
            return _error(str(exc), 400, 'invalid_image_metadata')

        prepared.append({
            'original_filename': original_name,
            'file_name': provider_file_name,
            'declared_mime': normalize_mime(content_type),
            'declared_size': int(size),
        })

    storage, storage_error = _storage_or_error()
    if storage_error:
        return storage_error

    folder = f"/venuehub/venues/{venue_id}"
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            venue, auth_failure = _authorize_venue(cursor, venue_id, user_id, user_role)
            if auth_failure:
                return auth_failure

            if replace_image_id:
                cursor.execute(
                    "SELECT id FROM venue_images WHERE id = %s AND venue_id = %s",
                    (replace_image_id, venue_id),
                )
                if not cursor.fetchone():
                    return _error(
                        "The image to replace was not found.",
                        404,
                        'replace_image_not_found',
                    )

            existing, pending_sessions = _image_capacity_state(cursor, venue_id)
            # A replacement frees the slot it will occupy once finalized.
            additional_slots = len(prepared) - (1 if replace_image_id else 0)
            if existing + pending_sessions + max(additional_slots, 0) > MAX_IMAGES_PER_VENUE:
                return _error(
                    f"A venue can have at most {MAX_IMAGES_PER_VENUE} gallery images. "
                    "Delete a photo before uploading more.",
                    400,
                    'image_limit_reached',
                )

        connection.begin()
        expires_at = datetime.datetime.now() + datetime.timedelta(
            minutes=UPLOAD_SESSION_LIFETIME_MINUTES
        )
        issued_files = []

        with connection.cursor() as cursor:
            for item in prepared:
                session_id = str(uuid.uuid4())
                token = secrets.token_hex(24)
                cursor.execute(
                    """
                    INSERT INTO image_upload_sessions (
                        id, venue_id, user_id, provider, token, folder, file_name,
                        original_filename, declared_mime, declared_size, status, expires_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending', %s)
                    """,
                    (
                        session_id,
                        venue_id,
                        user_id,
                        storage.provider_name,
                        token,
                        folder,
                        item['file_name'],
                        item['original_filename'],
                        item['declared_mime'],
                        item['declared_size'],
                        expires_at,
                    ),
                )

                params = storage.generate_upload_auth(
                    folder,
                    item['file_name'],
                    token=token,
                    expire_seconds=IMAGEKIT_AUTH_EXPIRY_SECONDS,
                )

                issued_files.append({
                    'session_id': session_id,
                    'file_name': item['file_name'],
                    'folder': folder,
                    'token': params['token'],
                    'expire': params['expire'],
                    'signature': params['signature'],
                    'public_key': params['publicKey'],
                    'url_endpoint': params['urlEndpoint'],
                    'use_unique_file_name': False,
                })

        connection.commit()
        return jsonify({
            "status": "success",
            "message": "Upload authorization issued.",
            "data": {
                'provider': storage.provider_name,
                'public_key': issued_files[0]['public_key'],
                'url_endpoint': issued_files[0]['url_endpoint'],
                'folder': folder,
                'expires_at': expires_at.strftime('%Y-%m-%d %H:%M:%S'),
                'max_upload_bytes': max_bytes,
                'files': issued_files,
            },
        }), 201

    except ImageStorageError:
        if connection:
            connection.rollback()
        return _error(
            "Image storage could not authorize the upload. Please try again.",
            502,
            'image_storage_error',
        )
    except Exception:
        if connection:
            connection.rollback()
        logger.exception('Could not create image upload authorization')
        return _error(
            "An error occurred while preparing the image upload.",
            500,
            'upload_auth_failed',
        )
    finally:
        if connection:
            connection.close()


@venue_images_bp.route('/<int:venue_id>/images/finalize', methods=['POST'])
def finalize_upload(venue_id):
    """Verify an uploaded asset with ImageKit and persist its metadata."""
    user_id, user_role, auth_error = _authenticate()
    if auth_error:
        return auth_error

    data = request.get_json(silent=True) or {}
    session_id = data.get('upload_session_id')
    file_id = data.get('file_id')

    if not isinstance(session_id, str) or not SESSION_ID_PATTERN.match(session_id):
        return _error("A valid upload session is required.", 400, 'invalid_upload_session')
    if not isinstance(file_id, str) or not FILE_ID_PATTERN.match(file_id):
        return _error("A valid uploaded image reference is required.", 400, 'invalid_file_id')

    try:
        caption = _clean_caption(data.get('caption'))
    except ImageValidationError as exc:
        return _error(str(exc), 400, 'invalid_caption')

    make_primary = data.get('make_primary') is True
    replace_image_id = data.get('replace_image_id')
    if replace_image_id not in (None, ''):
        try:
            replace_image_id = int(replace_image_id)
        except (TypeError, ValueError):
            return _error("replace_image_id must be an integer.", 400, 'invalid_replace_id')
        if replace_image_id <= 0:
            return _error("replace_image_id must be an integer.", 400, 'invalid_replace_id')
    else:
        replace_image_id = None

    storage, storage_error = _storage_or_error()
    if storage_error:
        return storage_error

    max_bytes = int(getattr(storage, 'max_upload_bytes', DEFAULT_MAX_BYTES) or DEFAULT_MAX_BYTES)

    # First ownership/session check before making any provider request.
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _, auth_failure = _authorize_venue(cursor, venue_id, user_id, user_role)
            if auth_failure:
                return auth_failure

            session = _load_session_for_read(cursor, session_id, venue_id)
            if not session:
                return _error("Upload session not found.", 404, 'upload_session_not_found')
            if user_role != 'admin' and session['user_id'] != user_id:
                return _error("Access denied for this upload session.", 403, 'upload_session_forbidden')
            if session['status'] != 'pending':
                return _error("This upload session was already finalized or expired.", 409, 'upload_session_closed')
            if _session_is_expired(session):
                return _error("This upload session has expired. Please upload the photo again.", 409, 'upload_session_expired')
    finally:
        if connection:
            connection.close()

    # Provider is the source of truth for file metadata and bytes.
    try:
        provider_file = storage.get_file(file_id)
    except ImageStorageError:
        return _error(
            "The uploaded image could not be verified with cloud storage. Please try again.",
            502,
            'image_storage_error',
        )

    if str(provider_file.get('file_id') or '') != file_id:
        return _error("The uploaded image reference did not match.", 400, 'image_reference_mismatch')
    if not _path_matches_session(provider_file.get('file_path'), session):
        return _error("The uploaded image was not stored in the expected location.", 400, 'image_path_mismatch')
    if provider_file.get('is_private_file'):
        return _error("Uploaded images must be publicly deliverable.", 400, 'private_image_rejected')

    provider_mime = normalize_mime(provider_file.get('mime'))
    if provider_mime not in ALLOWED_MIME_TYPES:
        # Clean up unsupported remote assets immediately when possible.
        delete_remote_asset(storage, storage.provider_name, file_id, 'unsupported image type')
        return _error("Only JPEG, PNG and WebP images are allowed.", 400, 'unsupported_image_type')

    provider_size = provider_file.get('size')
    try:
        provider_size = int(provider_size) if provider_size is not None else None
    except (TypeError, ValueError):
        provider_size = None
    if provider_size is not None and provider_size > max_bytes:
        delete_remote_asset(storage, storage.provider_name, file_id, 'oversized image')
        return _error(
            f"Image files must be {max_bytes // (1024 * 1024)} MB or smaller.",
            400,
            'image_too_large',
        )

    try:
        remote_bytes = storage.download(
            provider_file['file_path'],
            max_bytes=max_bytes,
        )
        validated = validate_image_bytes(
            remote_bytes,
            declared_mime=provider_mime,
            filename=session['file_name'],
            max_bytes=max_bytes,
        )
    except ImageValidationError as exc:
        delete_remote_asset(storage, storage.provider_name, file_id, 'invalid image content')
        return _error(str(exc), 400, 'invalid_image_content')
    except ImageStorageError:
        return _error(
            "The uploaded image could not be downloaded for verification. Please try again.",
            502,
            'image_download_failed',
        )

    try:
        trusted_url = storage.build_public_url(provider_file['file_path'])
    except ImageStorageError:
        delete_remote_asset(storage, storage.provider_name, file_id, 'invalid provider path')
        return _error("The uploaded image reference was invalid.", 400, 'invalid_image_path')

    connection = None
    replaced_asset = None
    committed = False
    try:
        connection = get_db_connection()
        connection.begin()

        with connection.cursor() as cursor:
            _, auth_failure = _authorize_venue(cursor, venue_id, user_id, user_role)
            if auth_failure:
                connection.rollback()
                return auth_failure

            session = _load_session_for_update(cursor, session_id, venue_id)
            if not session:
                connection.rollback()
                return _error("Upload session not found.", 404, 'upload_session_not_found')
            if user_role != 'admin' and session['user_id'] != user_id:
                connection.rollback()
                return _error("Access denied for this upload session.", 403, 'upload_session_forbidden')
            if session['status'] != 'pending' or _session_is_expired(session):
                connection.rollback()
                return _error("This upload session was already finalized or expired.", 409, 'upload_session_closed')
            if not _path_matches_session(provider_file.get('file_path'), session):
                connection.rollback()
                return _error("The uploaded image was not stored in the expected location.", 400, 'image_path_mismatch')

            existing, _ = _venue_primary_state(cursor, venue_id)
            if existing >= MAX_IMAGES_PER_VENUE and not replace_image_id:
                connection.rollback()
                return _error(
                    f"A venue can have at most {MAX_IMAGES_PER_VENUE} gallery images. "
                    "Delete a photo before uploading more.",
                    400,
                    'image_limit_reached',
                )

            replaced_row = None
            if replace_image_id:
                cursor.execute(
                    """
                    SELECT id, provider, file_id, file_path, image_url, is_primary, sort_order
                    FROM venue_images
                    WHERE id = %s AND venue_id = %s
                    FOR UPDATE
                    """,
                    (replace_image_id, venue_id),
                )
                replaced_row = cursor.fetchone()
                if not replaced_row:
                    connection.rollback()
                    return _error("The image to replace was not found.", 404, 'replace_image_not_found')
                if replaced_row.get('provider') == storage.provider_name and replaced_row.get('file_id') == file_id:
                    connection.rollback()
                    return _error("The replacement must be a different image.", 400, 'duplicate_replacement')

            total_images, primaries = _venue_primary_state(cursor, venue_id)
            is_primary = bool(
                make_primary
                or (replaced_row and replaced_row['is_primary'])
                or (total_images == 0 and primaries == 0)
            )

            sort_order = (
                int(replaced_row['sort_order'])
                if replaced_row
                else _next_sort_order(cursor, venue_id)
            )

            if is_primary:
                cursor.execute(
                    "UPDATE venue_images SET is_primary = FALSE WHERE venue_id = %s AND is_primary = TRUE",
                    (venue_id,),
                )

            moderation_status = 'approved' if user_role == 'admin' else 'pending'

            image_id = _insert_image(
                cursor,
                venue_id=venue_id,
                provider=storage.provider_name,
                file_id=file_id,
                file_path=provider_file['file_path'],
                thumbnail_url=provider_file.get('thumbnail_url'),
                original_filename=session['original_filename'],
                size_bytes=validated.size,
                image_format=validated.image_format.lower(),
                width=validated.width,
                height=validated.height,
                image_url=trusted_url,
                is_primary=1 if is_primary else 0,
                sort_order=sort_order,
                caption=caption,
                uploaded_by=user_id,
                moderation_status=moderation_status,
            )

            if replaced_row:
                cursor.execute(
                    "DELETE FROM venue_images WHERE id = %s AND venue_id = %s",
                    (replaced_row['id'], venue_id),
                )
                replaced_asset = replaced_row

            cursor.execute(
                """
                UPDATE image_upload_sessions
                SET status = 'finalized', finalized_at = NOW()
                WHERE id = %s
                """,
                (session_id,),
            )

            cursor.execute(
                f"SELECT {_image_columns()} FROM venue_images WHERE id = %s AND venue_id = %s",
                (image_id, venue_id),
            )
            created = serialize_image(cursor.fetchone())

        connection.commit()
        committed = True

        if replaced_asset:
            if (replaced_asset.get('provider') or 'local') == 'local':
                delete_local_image(replaced_asset.get('image_url'))
            else:
                delete_remote_asset(
                    storage,
                    replaced_asset.get('provider') or 'local',
                    replaced_asset.get('file_id'),
                    'replaced venue image',
                )

        return jsonify({
            "status": "success",
            "message": "Venue photo uploaded and verified successfully.",
            "data": created,
        }), 201

    except Exception:
        if connection:
            connection.rollback()
        logger.exception('Could not finalize venue image upload')
        if not committed:
            delete_remote_asset(storage, storage.provider_name, file_id, 'database finalize failure')
        return _error(
            "The image was uploaded but could not be saved. Please try again.",
            500,
            'image_save_failed',
        )
    finally:
        if connection:
            connection.close()


def _image_columns(prefix=''):
    columns = [
        'id', 'venue_id', 'provider', 'file_id', 'file_path', 'image_url',
        'thumbnail_url', 'original_filename', 'size_bytes', 'image_format',
        'width', 'height', 'is_primary', 'sort_order', 'caption',
        'uploaded_by', 'moderation_status', 'moderation_note', 'moderated_by',
        'moderated_at', 'created_at',
    ]
    return ', '.join(f"{prefix}{column}" for column in columns)


@venue_images_bp.route('/<int:venue_id>/images/<int:image_id>/primary', methods=['PATCH'])
def set_primary_image(venue_id, image_id):
    """Set one gallery photo as the venue cover."""
    user_id, user_role, auth_error = _authenticate()
    if auth_error:
        return auth_error

    connection = None
    try:
        connection = get_db_connection()
        connection.begin()
        with connection.cursor() as cursor:
            _, auth_failure = _authorize_venue(cursor, venue_id, user_id, user_role)
            if auth_failure:
                connection.rollback()
                return auth_failure

            cursor.execute(
                "SELECT id FROM venue_images WHERE id = %s AND venue_id = %s FOR UPDATE",
                (image_id, venue_id),
            )
            if not cursor.fetchone():
                connection.rollback()
                return _error("Venue image not found.", 404, 'image_not_found')

            cursor.execute(
                "UPDATE venue_images SET is_primary = FALSE WHERE venue_id = %s AND is_primary = TRUE",
                (venue_id,),
            )
            cursor.execute(
                "UPDATE venue_images SET is_primary = TRUE WHERE id = %s AND venue_id = %s",
                (image_id, venue_id),
            )

        connection.commit()
        return jsonify({
            "status": "success",
            "message": "Cover photo updated.",
        }), 200
    except Exception:
        if connection:
            connection.rollback()
        logger.exception('Could not set primary venue image')
        return _error("An error occurred while updating the cover photo.", 500)
    finally:
        if connection:
            connection.close()


@venue_images_bp.route('/<int:venue_id>/images/reorder', methods=['PATCH'])
def reorder_images(venue_id):
    """Persist the complete gallery order supplied by the owner."""
    user_id, user_role, auth_error = _authenticate()
    if auth_error:
        return auth_error

    data = request.get_json(silent=True) or {}
    raw_ids = data.get('image_ids')
    if not isinstance(raw_ids, list) or not raw_ids:
        return _error("image_ids must be a non-empty list.", 400, 'invalid_order')

    image_ids = []
    for raw_id in raw_ids:
        try:
            image_id = int(raw_id)
        except (TypeError, ValueError):
            return _error("image_ids must contain integers only.", 400, 'invalid_order')
        if image_id <= 0:
            return _error("image_ids must contain positive integers.", 400, 'invalid_order')
        image_ids.append(image_id)

    if len(image_ids) != len(set(image_ids)):
        return _error("image_ids must not contain duplicates.", 400, 'duplicate_image_ids')

    connection = None
    try:
        connection = get_db_connection()
        connection.begin()
        with connection.cursor() as cursor:
            _, auth_failure = _authorize_venue(cursor, venue_id, user_id, user_role)
            if auth_failure:
                connection.rollback()
                return auth_failure

            cursor.execute(
                "SELECT id FROM venue_images WHERE venue_id = %s FOR UPDATE",
                (venue_id,),
            )
            existing_ids = {int(row['id']) for row in cursor.fetchall()}
            if set(image_ids) != existing_ids:
                connection.rollback()
                return _error(
                    "image_ids must include every current venue image exactly once.",
                    400,
                    'order_mismatch',
                )

            for position, image_id in enumerate(image_ids, start=1):
                cursor.execute(
                    "UPDATE venue_images SET sort_order = %s WHERE id = %s AND venue_id = %s",
                    (position, image_id, venue_id),
                )

        connection.commit()
        return jsonify({
            "status": "success",
            "message": "Gallery order updated.",
        }), 200
    except Exception:
        if connection:
            connection.rollback()
        logger.exception('Could not reorder venue images')
        return _error("An error occurred while reordering venue images.", 500)
    finally:
        if connection:
            connection.close()


@admin_venue_images_bp.route('/venues/<int:venue_id>/images', methods=['GET'])
def admin_list_venue_images(venue_id):
    """Admin moderation view: every image, regardless of status."""
    _user_id, user_role, auth_error = _authenticate()
    if auth_error:
        return auth_error
    if user_role != 'admin':
        return _error("Administrator access is required.", 403, 'admin_required')

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, name, owner_id FROM venues WHERE id = %s",
                (venue_id,),
            )
            venue = cursor.fetchone()
            if not venue:
                return _error("Venue not found", 404)

            cursor.execute(
                f"""
                SELECT {_image_columns('vi.')},
                       u.full_name AS uploaded_by_name
                FROM venue_images vi
                LEFT JOIN users u ON u.id = vi.uploaded_by
                WHERE vi.venue_id = %s
                ORDER BY vi.is_primary DESC, vi.sort_order ASC, vi.id ASC
                """,
                (venue_id,),
            )
            images = [serialize_image(row) for row in cursor.fetchall()]

        counts = {
            'total': len(images),
            'pending': sum(1 for image in images if image['moderation_status'] == 'pending'),
            'approved': sum(1 for image in images if image['moderation_status'] == 'approved'),
            'rejected': sum(1 for image in images if image['moderation_status'] == 'rejected'),
        }

        return jsonify({
            "status": "success",
            "data": {
                'venue': {
                    'id': venue['id'],
                    'name': venue['name'],
                    'owner_id': venue['owner_id'],
                },
                'images': images,
                'counts': counts,
            },
        }), 200
    except Exception:
        logger.exception('Could not load admin venue images')
        return _error("An error occurred while fetching venue images.", 500)
    finally:
        if connection:
            connection.close()


@admin_venue_images_bp.route('/venues/<int:venue_id>/images/<int:image_id>/moderation', methods=['PATCH'])
def moderate_venue_image(venue_id, image_id):
    """Approve or reject a venue image and repair the primary image state."""
    user_id, user_role, auth_error = _authenticate()
    if auth_error:
        return auth_error
    if user_role != 'admin':
        return _error("Administrator access is required.", 403, 'admin_required')

    data = request.get_json(silent=True) or {}
    status = (data.get('status') or '').strip().lower()
    if status not in MODERATION_STATUSES:
        return _error("status must be 'approved' or 'rejected'.", 400, 'invalid_moderation_status')

    note = data.get('note')
    if note is not None:
        if not isinstance(note, str):
            return _error("note must be text.", 400, 'invalid_moderation_note')
        note = note.strip()[:255] or None

    connection = None
    try:
        connection = get_db_connection()
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, venue_id, is_primary FROM venue_images WHERE id = %s AND venue_id = %s FOR UPDATE",
                (image_id, venue_id),
            )
            image = cursor.fetchone()
            if not image:
                connection.rollback()
                return _error("Venue image not found.", 404, 'image_not_found')

            cursor.execute(
                """
                UPDATE venue_images
                SET moderation_status = %s, moderation_note = %s,
                    moderated_by = %s, moderated_at = NOW()
                WHERE id = %s AND venue_id = %s
                """,
                (status, note, user_id, image_id, venue_id),
            )

            if status == 'rejected' and image['is_primary']:
                cursor.execute(
                    "UPDATE venue_images SET is_primary = FALSE WHERE id = %s",
                    (image_id,),
                )
                cursor.execute(
                    """
                    SELECT id FROM venue_images
                    WHERE venue_id = %s AND moderation_status = 'approved'
                    ORDER BY sort_order ASC, id ASC
                    LIMIT 1
                    """,
                    (venue_id,),
                )
                next_image = cursor.fetchone()
                if next_image:
                    cursor.execute(
                        "UPDATE venue_images SET is_primary = TRUE WHERE id = %s",
                        (next_image['id'],),
                    )

            if status == 'approved' and not image['is_primary']:
                cursor.execute(
                    """
                    SELECT COUNT(*) AS total FROM venue_images
                    WHERE venue_id = %s AND is_primary = TRUE AND moderation_status = 'approved'
                    """,
                    (venue_id,),
                )
                approved_primary = int(cursor.fetchone()['total'])
                if approved_primary == 0:
                    cursor.execute(
                        "UPDATE venue_images SET is_primary = FALSE WHERE venue_id = %s AND is_primary = TRUE",
                        (venue_id,),
                    )
                    cursor.execute(
                        "UPDATE venue_images SET is_primary = TRUE WHERE id = %s",
                        (image_id,),
                    )

            cursor.execute(
                f"""
                SELECT {_image_columns('vi.')}, u.full_name AS uploaded_by_name
                FROM venue_images vi
                LEFT JOIN users u ON u.id = vi.uploaded_by
                WHERE vi.id = %s AND vi.venue_id = %s
                """,
                (image_id, venue_id),
            )
            updated = serialize_image(cursor.fetchone())

        connection.commit()
        return jsonify({
            "status": "success",
            "message": f"Image {status}.",
            "data": updated,
        }), 200
    except Exception:
        if connection:
            connection.rollback()
        logger.exception('Could not moderate venue image')
        return _error("An error occurred while moderating the image.", 500)
    finally:
        if connection:
            connection.close()


# Re-exported for cleanup jobs and tests.
__all__ = [
    'venue_images_bp',
    'admin_venue_images_bp',
    'enqueue_cleanup',
]
