"""Provider-independent image storage contract."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, Optional


class ImageStorageError(RuntimeError):
    """Base error for provider failures."""


class ImageStorageUnavailableError(ImageStorageError):
    """Raised when no cloud provider is configured."""


class ImageStorageInterface(ABC):
    provider_name: str = 'unknown'
    max_upload_bytes: int = 8 * 1024 * 1024

    @abstractmethod
    def generate_upload_auth(
        self,
        folder: str,
        file_name: str,
        *,
        token: Optional[str] = None,
        expire_seconds: int = 1800,
    ) -> Dict[str, Any]:
        """Return short-lived, single-use client upload credentials."""

    @abstractmethod
    def get_file(self, file_id: str) -> Dict[str, Any]:
        """Return trusted metadata for an uploaded asset."""

    @abstractmethod
    def download(self, file_path: str, *, max_bytes: int) -> bytes:
        """Download an asset for server-side content verification."""

    @abstractmethod
    def delete_file(self, file_id: str) -> None:
        """Delete a remote asset. Raises ImageStorageError on failure."""

    @abstractmethod
    def build_public_url(self, file_path: str) -> str:
        """Build a trusted public delivery URL for a provider file path."""
