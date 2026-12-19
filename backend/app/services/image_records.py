"""Shared helpers for venue image records, cleanup and serialization."""

from __future__ import annotations

import logging
import os
from typing import Any, Dict, Optional

from flask import current_app

from app.database import get_db_connection
from app.services.image_storage.image_storage_interface import ImageStorageError

logger = logging.getLogger(__name__)

IMAGE_SELECT_COLUMNS = """
    id, venue_id, provider, file_id, file_path, image_url, thumbnail_url,
    original_filename, size_bytes, image_format, width, height,
    is_primary, sort_order, caption, uploaded_by, moderation_status,
    moderation_note, moderated_by, moderated_at, created_at
"""


def serialize_image(row: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Serialize a ``venue_images`` row for API responses."""
    if not row:
        return None

    created_at = row.get('created_at')
    moderated_at = row.get('moderated_at')
    size_bytes = row.get('size_bytes')

    return {
        'id': row.get('id'),
        'venue_id': row.get('venue_id'),
        'provider': row.get('provider') or 'local',
        'file_id': row.get('file_id'),
        'file_path': row.get('file_path'),
        'image_url': row.get('image_url'),
        'thumbnail_url': row.get('thumbnail_url'),
        'original_filename': row.get('original_filename'),
        'size_bytes': int(size_bytes) if size_bytes is not None else None,
        'image_format': row.get('image_format'),
        'width': row.get('width'),
        'height': row.get('height'),
        'is_primary': bool(row.get('is_primary')),
        'sort_order': int(row.get('sort_order') or 0),
        'caption': row.get('caption'),
        'uploaded_by': row.get('uploaded_by'),
        'uploaded_by_name': row.get('uploaded_by_name'),
        'moderation_status': row.get('moderation_status') or 'approved',
        'moderation_note': row.get('moderation_note'),
        'moderated_at': moderated_at.strftime('%Y-%m-%d %H:%M:%S') if moderated_at else None,
        'created_at': created_at.strftime('%Y-%m-%d %H:%M:%S') if created_at else None,
    }


def enqueue_cleanup(
    provider: str,
    file_id: str,
    reason: str,
    error: Optional[str] = None,
) -> bool:
    """Record a remote asset that must be retried for deletion.

    Never raises: cleanup bookkeeping must not fail the user-facing operation.
    """
    if not provider or not file_id:
        return False

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            from app.database import get_db_engine
            if get_db_engine() == 'postgresql':
                cursor.execute(
                    """
                    INSERT INTO image_cleanup_queue (provider, file_id, reason, last_error)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (provider, file_id) DO UPDATE SET
                        reason = EXCLUDED.reason,
                        last_error = EXCLUDED.last_error,
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    (provider, file_id[:255], reason[:255], (error or '')[:500] or None),
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO image_cleanup_queue (provider, file_id, reason, last_error)
                    VALUES (%s, %s, %s, %s)
                    ON DUPLICATE KEY UPDATE
                        reason = VALUES(reason),
                        last_error = VALUES(last_error)
                    """,
                    (provider, file_id[:255], reason[:255], (error or '')[:500] or None),
                )
        return True
    except Exception:  # pragma: no cover - defensive logging path
        logger.exception('Could not enqueue image cleanup for provider=%s', provider)
        return False
    finally:
        if connection:
            connection.close()


def delete_local_image(image_url: Optional[str]) -> bool:
    """Delete a legacy local upload from the uploads directory, safely."""
    if not image_url or not image_url.startswith('/uploads/'):
        return True

    try:
        upload_root = os.path.abspath(current_app.config['UPLOAD_FOLDER'])
        relative_path = image_url.lstrip('/').replace('uploads/', '', 1)
        absolute_path = os.path.abspath(os.path.join(upload_root, relative_path))
        if absolute_path.startswith(upload_root + os.sep) and os.path.isfile(absolute_path):
            os.remove(absolute_path)
        return True
    except Exception:  # pragma: no cover - filesystem defensive path
        logger.exception('Could not delete legacy local venue image')
        return False


def delete_remote_asset(storage, provider: str, file_id: str, reason: str) -> bool:
    """Best-effort remote deletion; queues the asset when it cannot be removed."""
    if not file_id or provider == 'local':
        return True

    if storage is None:
        enqueue_cleanup(provider, file_id, reason, 'Image storage is not configured')
        return False

    try:
        storage.delete_file(file_id)
        return True
    except ImageStorageError as exc:
        enqueue_cleanup(provider, file_id, reason, str(exc))
        return False
    except Exception:  # pragma: no cover - unexpected provider failure
        logger.exception('Unexpected remote image deletion failure')
        enqueue_cleanup(provider, file_id, reason, 'Unexpected provider error')
        return False
