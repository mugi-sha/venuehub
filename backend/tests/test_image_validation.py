"""Image validation unit tests (real Pillow decoding, no cloud calls)."""

import io

import pytest
from PIL import Image

from app.utils.image_validation import (
    ImageValidationError,
    build_safe_file_name,
    validate_image_bytes,
    validate_upload_metadata,
)

from helpers import make_image_bytes


def test_valid_jpeg_passes_content_validation():
    data = make_image_bytes('JPEG', (640, 480))
    result = validate_image_bytes(data, declared_mime='image/jpeg', filename='venue.jpg')
    assert result.image_format == 'JPEG'
    assert (result.width, result.height) == (640, 480)
    assert result.mime_type == 'image/jpeg'
    assert result.size == len(data)


def test_valid_png_and_webp_pass():
    png = validate_image_bytes(make_image_bytes('PNG', (600, 400)), filename='venue.png')
    webp = validate_image_bytes(make_image_bytes('WEBP', (600, 400)), filename='venue.webp')
    assert png.image_format == 'PNG'
    assert webp.image_format == 'WEBP'


def test_extension_and_mime_mismatch_rejected():
    with pytest.raises(ImageValidationError):
        validate_upload_metadata('venue.png', 'image/jpeg', 1000)
    with pytest.raises(ImageValidationError):
        validate_upload_metadata('venue.exe', 'image/jpeg', 1000)
    with pytest.raises(ImageValidationError):
        validate_upload_metadata('venue.jpg', 'application/pdf', 1000)


def test_malformed_content_rejected_even_with_image_extension():
    with pytest.raises(ImageValidationError):
        validate_image_bytes(b'not really a jpeg', declared_mime='image/jpeg', filename='fake.jpg')


def test_oversized_file_rejected():
    with pytest.raises(ImageValidationError, match='8 MB'):
        validate_upload_metadata('venue.jpg', 'image/jpeg', 9 * 1024 * 1024)
    with pytest.raises(ImageValidationError):
        validate_image_bytes(
            b'x' * (9 * 1024 * 1024),
            declared_mime='image/jpeg',
            filename='venue.jpg',
        )


def test_dimensions_too_small_rejected():
    with pytest.raises(ImageValidationError, match='at least'):
        validate_image_bytes(make_image_bytes('JPEG', (200, 150)), filename='small.jpg')


def test_filename_extension_must_match_content():
    with pytest.raises(ImageValidationError, match='does not match'):
        validate_image_bytes(make_image_bytes('PNG', (640, 480)), filename='photo.jpg')


def test_safe_filename_blocks_traversal_and_generates_unique_name():
    provider_name, original = build_safe_file_name('../../etc/passwd.jpg')
    assert '..' not in provider_name
    assert '/' not in provider_name and '\\' not in provider_name
    assert original == 'etc_passwd.jpg'
    assert provider_name.endswith('.jpg')
    assert len(provider_name) > 30  # includes random suffix


def test_truncated_image_is_rejected():
    data = make_image_bytes('JPEG', (640, 480))[:40]
    with pytest.raises(ImageValidationError):
        validate_image_bytes(data, declared_mime='image/jpeg', filename='truncated.jpg')


def test_image_with_embedded_html_payload_is_still_an_image_but_not_executable():
    # The validator's contract is to accept real images only; an image that
    # carries trailing bytes is still a decodable image and is safe to serve.
    buffer = io.BytesIO()
    Image.new('RGB', (640, 480), (1, 2, 3)).save(buffer, format='JPEG')
    data = buffer.getvalue() + b'<script>alert(1)</script>'
    result = validate_image_bytes(data, declared_mime='image/jpeg', filename='trailing.jpg')
    assert result.image_format == 'JPEG'
