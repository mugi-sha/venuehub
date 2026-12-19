"""ImageKit adapter tests with the official SDK fully mocked."""

from types import SimpleNamespace

import pytest

import app.services.image_storage.imagekit_service as imagekit_module
from app.services.image_storage import ImageKitConfig
from app.services.image_storage.image_storage_interface import ImageStorageError
from app.services.image_storage.imagekit_service import ImageKitService


def make_config(max_bytes=8 * 1024 * 1024):
    return ImageKitConfig(
        public_key='public-test',
        private_key='private-test',
        url_endpoint='https://ik.example.test',
        max_upload_bytes=max_bytes,
    )


class FakeHelper:
    def get_authentication_parameters(self, token=None, expire=None):
        return {
            'token': token,
            'expire': 9999999999,
            'signature': 'signed-value',
        }


class FakeFiles:
    def __init__(self):
        self.deleted = []
        self.record = SimpleNamespace(
            file_id='file_123',
            file_path='/venuehub/venues/101/photo.jpg',
            url='https://attacker.example/photo.jpg',
            thumbnail=None,
            name='photo.jpg',
            mime='image/jpeg',
            file_type='image',
            size=2048,
            width=900,
            height=700,
            is_private_file=False,
        )
        self.fail_delete = False

    def get(self, file_id):
        return self.record

    def delete(self, file_id):
        if self.fail_delete:
            raise RuntimeError('provider unavailable')
        self.deleted.append(file_id)


class FakeImageKit:
    last_instance = None

    def __init__(self, private_key, **kwargs):
        self.private_key = private_key
        self.client_options = kwargs
        self.helper = FakeHelper()
        self.files = FakeFiles()
        FakeImageKit.last_instance = self


@pytest.fixture()
def service(monkeypatch):
    monkeypatch.setattr('imagekitio.ImageKit', FakeImageKit)
    return ImageKitService(make_config())


def test_upload_auth_parameters_are_generated(service):
    params = service.generate_upload_auth(
        '/venuehub/venues/101',
        'photo-abcdef.jpg',
        token='session-token',
        expire_seconds=1800,
    )
    assert params['token'] == 'session-token'
    assert params['signature'] == 'signed-value'
    assert params['publicKey'] == 'public-test'
    assert params['urlEndpoint'] == 'https://ik.example.test'
    assert params['folder'] == '/venuehub/venues/101'
    assert params['fileName'] == 'photo-abcdef.jpg'


def test_client_fails_fast_on_poor_networks(service):
    options = FakeImageKit.last_instance.client_options
    assert options['max_retries'] == 0
    assert options['timeout'].read == 8
    assert options['timeout'].connect == 3.0


def test_get_file_uses_trusted_endpoint_not_provider_url(service):
    record = service.get_file('file_123')
    assert record['file_id'] == 'file_123'
    assert record['url'] == 'https://ik.example.test/venuehub/venues/101/photo.jpg'
    assert record['mime'] == 'image/jpeg'
    assert record['width'] == 900


def test_download_rejects_path_traversal(service):
    with pytest.raises(ImageStorageError):
        service.download('/venuehub/../secret.jpg', max_bytes=1024)


def test_download_enforces_size_limit(service, monkeypatch):
    payload = b'x' * 5000

    class FakeResponse:
        status_code = 200
        headers = {'content-length': str(len(payload))}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def iter_bytes(self):
            yield payload

    monkeypatch.setattr(imagekit_module.httpx, 'stream', lambda *args, **kwargs: FakeResponse())

    with pytest.raises(ImageStorageError, match='exceeds'):
        service.download('/venuehub/venues/101/photo.jpg', max_bytes=1024)


def test_download_returns_verified_bytes(service, monkeypatch):
    payload = b'image-bytes'

    class FakeResponse:
        status_code = 200
        headers = {}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def iter_bytes(self):
            yield payload

    monkeypatch.setattr(imagekit_module.httpx, 'stream', lambda *args, **kwargs: FakeResponse())
    assert service.download('/venuehub/venues/101/photo.jpg', max_bytes=1024) == payload


def test_delete_failure_is_wrapped(service):
    FakeImageKit.last_instance.files.fail_delete = True
    with pytest.raises(ImageStorageError):
        service.delete_file('file_123')


def test_delete_success(service):
    service.delete_file('file_123')
    assert FakeImageKit.last_instance.files.deleted == ['file_123']
