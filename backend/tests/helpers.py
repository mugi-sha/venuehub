"""Small test helpers (not a test module)."""

import io

from PIL import Image


def make_image_bytes(fmt='JPEG', size=(800, 600), color=(90, 70, 160)):
    buffer = io.BytesIO()
    Image.new('RGB', size, color).save(buffer, format=fmt)
    return buffer.getvalue()
