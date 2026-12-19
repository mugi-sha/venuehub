"""Image storage configuration and provider factory.

The application can start without ImageKit configured: cloud uploads are then
reported as unavailable, while legacy local images keep working. A *partial*
configuration is treated as an error because silently degrading would hide a
deployment mistake.
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from typing import Optional
from urllib.parse import urlparse

from dotenv import load_dotenv

logger = logging.getLogger(__name__)

ENV_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), '.env')
load_dotenv(dotenv_path=ENV_PATH)


class ImageStorageConfigurationError(RuntimeError):
    """Raised when ImageKit is configured incorrectly (without leaking secrets)."""


@dataclass(frozen=True)
class ImageKitConfig:
    public_key: str
    private_key: str
    url_endpoint: str
    max_upload_bytes: int
    # Short timeouts keep the Flask API responsive on poor/no internet. The
    # SDK otherwise waits up to 60 seconds per call and retries twice.
    request_timeout_seconds: int = 8

    @property
    def is_configured(self) -> bool:
        return bool(self.public_key and self.private_key and self.url_endpoint)


def _env(name: str, default: str = '') -> str:
    return (os.getenv(name) or default).strip()


def _int_env(name: str, default: int) -> int:
    raw = _env(name)
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ImageStorageConfigurationError(f'{name} must be an integer.') from exc
    if value <= 0:
        raise ImageStorageConfigurationError(f'{name} must be greater than zero.')
    return value


def load_imagekit_config() -> ImageKitConfig:
    """Load and validate ImageKit environment configuration.

    All three credentials must be present together. When all are blank the
    provider is considered intentionally disabled.
    """
    public_key = _env('IMAGEKIT_PUBLIC_KEY')
    private_key = _env('IMAGEKIT_PRIVATE_KEY')
    url_endpoint = _env('IMAGEKIT_URL_ENDPOINT')
    max_upload_bytes = _int_env('MAX_IMAGE_UPLOAD_BYTES', 8 * 1024 * 1024)
    request_timeout_seconds = _int_env('IMAGEKIT_REQUEST_TIMEOUT_SECONDS', 8)

    values = [public_key, private_key, url_endpoint]
    configured_count = sum(1 for value in values if value)
    if configured_count not in (0, 3):
        missing = [
            name
            for name, value in (
                ('IMAGEKIT_PUBLIC_KEY', public_key),
                ('IMAGEKIT_PRIVATE_KEY', private_key),
                ('IMAGEKIT_URL_ENDPOINT', url_endpoint),
            )
            if not value
        ]
        raise ImageStorageConfigurationError(
            'ImageKit is partially configured. Set all of: ' + ', '.join(missing)
        )

    if url_endpoint:
        parsed = urlparse(url_endpoint)
        if parsed.scheme != 'https' or not parsed.netloc:
            raise ImageStorageConfigurationError(
                'IMAGEKIT_URL_ENDPOINT must be a valid https:// URL endpoint.'
            )
        url_endpoint = url_endpoint.rstrip('/')

    return ImageKitConfig(
        public_key=public_key,
        private_key=private_key,
        url_endpoint=url_endpoint,
        max_upload_bytes=max_upload_bytes,
        request_timeout_seconds=request_timeout_seconds,
    )


_service = None
_config_error: Optional[str] = None


def get_image_storage():
    """Return the configured provider singleton, or ``None`` when disabled.

    A provider failure is reported through :class:`ImageStorageConfigurationError`
    so routes can return a stable 503 response without exposing credentials.
    """
    global _service, _config_error

    if _service is not None:
        return _service
    if _config_error is not None:
        raise ImageStorageConfigurationError(_config_error)

    try:
        config = load_imagekit_config()
    except ImageStorageConfigurationError as exc:
        _config_error = str(exc)
        raise

    if not config.is_configured:
        return None

    from app.services.image_storage.imagekit_service import ImageKitService

    _service = ImageKitService(config)
    return _service


def validate_image_storage_at_startup() -> bool:
    """Validate configuration during app startup. Returns True when enabled."""
    try:
        storage = get_image_storage()
    except ImageStorageConfigurationError as exc:
        logger.error('Image storage configuration error: %s', exc)
        raise

    if storage is None:
        logger.warning(
            'ImageKit is not configured. Cloud image uploads are disabled; '
            'existing local images remain available.'
        )
        return False

    logger.info('Image storage provider configured: %s', storage.provider_name)
    return True
