"""Image storage configuration tests."""

import pytest

import app.services.image_storage as storage_module
from app.services.image_storage import (
    ImageStorageConfigurationError,
    load_imagekit_config,
    validate_image_storage_at_startup,
)


@pytest.fixture(autouse=True)
def reset_service(monkeypatch):
    monkeypatch.setattr(storage_module, '_service', None)
    monkeypatch.setattr(storage_module, '_config_error', None)


def test_blank_configuration_disables_cloud_uploads(monkeypatch):
    monkeypatch.setenv('IMAGEKIT_PUBLIC_KEY', '')
    monkeypatch.setenv('IMAGEKIT_PRIVATE_KEY', '')
    monkeypatch.setenv('IMAGEKIT_URL_ENDPOINT', '')

    config = load_imagekit_config()
    assert config.is_configured is False
    assert validate_image_storage_at_startup() is False


def test_partial_configuration_fails_without_leaking_values(monkeypatch):
    monkeypatch.setenv('IMAGEKIT_PUBLIC_KEY', 'public_test_key')
    monkeypatch.setenv('IMAGEKIT_PRIVATE_KEY', '')
    monkeypatch.setenv('IMAGEKIT_URL_ENDPOINT', '')

    with pytest.raises(ImageStorageConfigurationError) as error:
        load_imagekit_config()

    message = str(error.value)
    assert 'IMAGEKIT_PRIVATE_KEY' in message
    assert 'IMAGEKIT_URL_ENDPOINT' in message
    assert 'public_test_key' not in message


def test_complete_configuration_is_valid(monkeypatch):
    monkeypatch.setenv('IMAGEKIT_PUBLIC_KEY', 'public_test_key')
    monkeypatch.setenv('IMAGEKIT_PRIVATE_KEY', 'private_test_key')
    monkeypatch.setenv('IMAGEKIT_URL_ENDPOINT', 'https://ik.imagekit.io/venuehub-test')

    config = load_imagekit_config()
    assert config.is_configured is True
    assert config.url_endpoint == 'https://ik.imagekit.io/venuehub-test'


def test_request_timeout_is_configurable(monkeypatch):
    monkeypatch.setenv('IMAGEKIT_PUBLIC_KEY', 'public_test_key')
    monkeypatch.setenv('IMAGEKIT_PRIVATE_KEY', 'private_test_key')
    monkeypatch.setenv('IMAGEKIT_URL_ENDPOINT', 'https://ik.imagekit.io/venuehub-test')
    monkeypatch.setenv('IMAGEKIT_REQUEST_TIMEOUT_SECONDS', '3')

    config = load_imagekit_config()
    assert config.request_timeout_seconds == 3


def test_non_https_url_endpoint_rejected(monkeypatch):
    monkeypatch.setenv('IMAGEKIT_PUBLIC_KEY', 'public_test_key')
    monkeypatch.setenv('IMAGEKIT_PRIVATE_KEY', 'private_test_key')
    monkeypatch.setenv('IMAGEKIT_URL_ENDPOINT', 'http://ik.imagekit.io/venuehub-test')

    with pytest.raises(ImageStorageConfigurationError, match='https'):
        load_imagekit_config()


def test_invalid_max_upload_size_rejected(monkeypatch):
    monkeypatch.setenv('IMAGEKIT_PUBLIC_KEY', '')
    monkeypatch.setenv('IMAGEKIT_PRIVATE_KEY', '')
    monkeypatch.setenv('IMAGEKIT_URL_ENDPOINT', '')
    monkeypatch.setenv('MAX_IMAGE_UPLOAD_BYTES', 'not-a-number')

    with pytest.raises(ImageStorageConfigurationError, match='integer'):
        load_imagekit_config()
