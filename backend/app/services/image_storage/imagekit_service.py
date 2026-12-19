"""ImageKit implementation of the provider-independent storage contract."""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional
from urllib.parse import quote, urlparse

import httpx

logger = logging.getLogger(__name__)

from app.services.image_storage.image_storage_interface import (
    ImageStorageError,
    ImageStorageInterface,
)
from app.services.image_storage import ImageKitConfig


class ImageKitService(ImageStorageInterface):
    provider_name = 'imagekit'

    def __init__(self, config: ImageKitConfig):
        self.config = config
        try:
            from imagekitio import ImageKit
        except ImportError as exc:  # pragma: no cover - installation error path
            raise ImageStorageError(
                'The imagekitio package is not installed. Run: pip install -r requirements.txt'
            ) from exc

        # The SDK defaults to a 60s read timeout and two retries. On a poor or
        # missing connection that makes every image API call look like a hung
        # Flask server. Fail fast instead; callers return a clear 502/503 and
        # the frontend swaps in a bundled local image.
        self._client = ImageKit(
            private_key=config.private_key,
            timeout=httpx.Timeout(
                timeout=config.request_timeout_seconds,
                connect=min(3.0, float(config.request_timeout_seconds)),
            ),
            max_retries=0,
        )
        self.max_upload_bytes = config.max_upload_bytes

    def generate_upload_auth(
        self,
        folder: str,
        file_name: str,
        *,
        token: Optional[str] = None,
        expire_seconds: int = 1800,
    ) -> Dict[str, Any]:
        try:
            params = self._client.helper.get_authentication_parameters(
                token=token,
                expire=int(expire_seconds),
            )
        except Exception as exc:  # pragma: no cover - provider/network failure
            logger.warning('ImageKit upload authorization failed: %s', exc)
            raise ImageStorageError('ImageKit could not issue upload credentials.') from exc

        return {
            'token': params['token'],
            'expire': params['expire'],
            'signature': params['signature'],
            'publicKey': self.config.public_key,
            'urlEndpoint': self.config.url_endpoint,
            'folder': folder,
            'fileName': file_name,
        }

    def get_file(self, file_id: str) -> Dict[str, Any]:
        try:
            record = self._client.files.get(file_id)
        except Exception as exc:  # pragma: no cover - provider/network failure
            logger.warning('ImageKit file lookup failed: %s', exc)
            raise ImageStorageError('ImageKit could not verify the uploaded image.') from exc

        file_path = getattr(record, 'file_path', None)
        trusted_url = self.build_public_url(file_path) if self.is_owned_path(file_path) else None

        return {
            'file_id': getattr(record, 'file_id', None),
            'file_path': file_path,
            'url': trusted_url,
            'thumbnail_url': getattr(record, 'thumbnail', None),
            'name': getattr(record, 'name', None),
            'mime': getattr(record, 'mime', None),
            'file_type': getattr(record, 'file_type', None),
            'size': getattr(record, 'size', None),
            'width': getattr(record, 'width', None),
            'height': getattr(record, 'height', None),
            'is_private_file': getattr(record, 'is_private_file', False),
        }

    def download(self, file_path: str, *, max_bytes: int) -> bytes:
        if not self.is_owned_path(file_path):
            raise ImageStorageError('Refusing to download a path outside the configured endpoint.')

        url = self.build_public_url(file_path)
        try:
            with httpx.stream(
                'GET',
                url,
                timeout=self.config.request_timeout_seconds,
                follow_redirects=False,
            ) as response:
                if response.status_code != 200:
                    raise ImageStorageError('ImageKit image download failed.')
                declared = response.headers.get('content-length')
                if declared and int(declared) > max_bytes:
                    raise ImageStorageError('ImageKit image exceeds the allowed size.')
                chunks = []
                total = 0
                for chunk in response.iter_bytes():
                    total += len(chunk)
                    if total > max_bytes:
                        raise ImageStorageError('ImageKit image exceeds the allowed size.')
                    chunks.append(chunk)
                return b''.join(chunks)
        except ImageStorageError:
            raise
        except Exception as exc:  # pragma: no cover - provider/network failure
            logger.warning('ImageKit image download failed: %s', exc)
            raise ImageStorageError('ImageKit image download failed.') from exc

    def delete_file(self, file_id: str) -> None:
        if not file_id:
            return
        try:
            self._client.files.delete(file_id)
        except Exception as exc:  # pragma: no cover - provider/network failure
            logger.warning('ImageKit file deletion failed: %s', exc)
            raise ImageStorageError('ImageKit could not delete the image asset.') from exc

    def build_public_url(self, file_path: str) -> str:
        if not self.is_owned_path(file_path):
            raise ImageStorageError('Invalid provider file path.')
        return f"{self.config.url_endpoint}/{quote(file_path.lstrip('/'))}"

    def is_owned_path(self, file_path: str) -> bool:
        if not file_path or not isinstance(file_path, str):
            return False
        if '\\' in file_path or '..' in file_path or any(ord(char) < 32 for char in file_path):
            return False
        return file_path.startswith('/') or not urlparse(file_path).scheme
