"""Actual image-content validation shared by upload and tests."""

from __future__ import annotations

import io
import secrets
from dataclasses import dataclass
from typing import Optional

from PIL import Image, UnidentifiedImageError
from werkzeug.utils import secure_filename

ALLOWED_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}
ALLOWED_FORMATS = {'JPEG', 'PNG', 'WEBP'}
ALLOWED_MIME_TYPES = {'image/jpeg', 'image/jpg', 'image/png', 'image/webp'}
MAX_DIMENSION = 12000
MIN_WIDTH = 400
MIN_HEIGHT = 300
DEFAULT_MAX_BYTES = 8 * 1024 * 1024

Image.MAX_IMAGE_PIXELS = 40_000_000


class ImageValidationError(ValueError):
    """A safe, user-facing validation error."""


@dataclass(frozen=True)
class ValidatedImage:
    width: int
    height: int
    image_format: str
    mime_type: str
    size: int
    extension: str


def normalize_mime(mime: Optional[str]) -> str:
    return (mime or '').split(';', 1)[0].strip().lower()


def extension_for(filename: str) -> str:
    safe = secure_filename(filename or '')
    if '.' not in safe:
        raise ImageValidationError('Image filename must include a supported extension.')
    extension = safe.rsplit('.', 1)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise ImageValidationError('Only JPEG, PNG and WebP images are allowed.')
    return 'jpg' if extension == 'jpeg' else extension


def validate_upload_metadata(
    filename: str,
    content_type: Optional[str],
    size: int,
    *,
    max_bytes: int = DEFAULT_MAX_BYTES,
) -> str:
    """Validate client-declared metadata before issuing upload credentials."""
    safe_name = secure_filename(filename or '')
    if not safe_name:
        raise ImageValidationError('A valid image filename is required.')
    extension = extension_for(safe_name)

    mime = normalize_mime(content_type)
    if mime not in ALLOWED_MIME_TYPES:
        raise ImageValidationError('Only JPEG, PNG and WebP images are allowed.')
    if extension == 'jpg' and mime not in ('image/jpeg', 'image/jpg'):
        raise ImageValidationError('The filename extension does not match the image type.')
    if extension == 'png' and mime != 'image/png':
        raise ImageValidationError('The filename extension does not match the image type.')
    if extension == 'webp' and mime != 'image/webp':
        raise ImageValidationError('The filename extension does not match the image type.')

    try:
        numeric_size = int(size)
    except (TypeError, ValueError) as exc:
        raise ImageValidationError('A valid image size is required.') from exc
    if numeric_size <= 0:
        raise ImageValidationError('The image file is empty.')
    if numeric_size > max_bytes:
        raise ImageValidationError(
            f'Image files must be {max_bytes // (1024 * 1024)} MB or smaller.'
        )
    return extension


def validate_image_bytes(
    data: bytes,
    *,
    declared_mime: Optional[str] = None,
    filename: Optional[str] = None,
    max_bytes: int = DEFAULT_MAX_BYTES,
) -> ValidatedImage:
    """Validate actual bytes with Pillow; never trust the extension alone."""
    if not data:
        raise ImageValidationError('The uploaded file is empty.')
    if len(data) > max_bytes:
        raise ImageValidationError(
            f'Image files must be {max_bytes // (1024 * 1024)} MB or smaller.'
        )

    mime = normalize_mime(declared_mime)
    if mime and mime not in ALLOWED_MIME_TYPES:
        raise ImageValidationError('Only JPEG, PNG and WebP images are allowed.')

    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()

        with Image.open(io.BytesIO(data)) as image:
            image_format = (image.format or '').upper()
            width, height = image.size
            image.load()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ImageValidationError('The file is not a valid image.') from exc

    if image_format not in ALLOWED_FORMATS:
        raise ImageValidationError('Only JPEG, PNG and WebP images are allowed.')
    if width < MIN_WIDTH or height < MIN_HEIGHT:
        raise ImageValidationError(
            f'Images must be at least {MIN_WIDTH} × {MIN_HEIGHT} pixels.'
        )
    if width > MAX_DIMENSION or height > MAX_DIMENSION:
        raise ImageValidationError(f'Images must not exceed {MAX_DIMENSION} pixels per side.')

    expected_mime = 'image/jpeg' if image_format == 'JPEG' else f'image/{image_format.lower()}'
    if mime and mime not in (expected_mime, 'image/jpg'):
        raise ImageValidationError('The declared image type does not match its content.')

    if filename:
        declared_extension = extension_for(filename)
        allowed_for_format = {'jpeg': 'jpg', 'jpg': 'jpg', 'png': 'png', 'webp': 'webp'}
        if allowed_for_format.get(declared_extension) != allowed_for_format.get(
            image_format.lower(), image_format.lower()
        ):
            raise ImageValidationError('The filename extension does not match the image content.')

    extension = 'jpg' if image_format == 'JPEG' else image_format.lower()
    return ValidatedImage(
        width=width,
        height=height,
        image_format=image_format,
        mime_type=expected_mime,
        size=len(data),
        extension=extension,
    )


def build_safe_file_name(original_filename: str) -> tuple[str, str]:
    """Return (unique provider filename, sanitized original filename)."""
    safe_original = secure_filename(original_filename or 'venue-photo')
    if not safe_original:
        safe_original = 'venue-photo.jpg'
    extension = extension_for(safe_original)
    stem = safe_original.rsplit('.', 1)[0][:80] or 'venue-photo'
    return f'{stem}-{secrets.token_hex(12)}.{extension}', safe_original
