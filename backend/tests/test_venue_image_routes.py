"""Venue image route tests with an isolated DB and a fake ImageKit provider."""

from __future__ import annotations

import time

import pytest

from app.services.image_storage.image_storage_interface import ImageStorageError
from helpers import make_image_bytes

import app.routes.venue_images as image_routes
import app.routes.venues as venue_routes
from conftest import auth_headers


class FakeStorage:
    provider_name = 'imagekit'
    max_upload_bytes = 8 * 1024 * 1024

    def __init__(self):
        self.records = {}
        self.deleted = []
        self.fail_get = False

    def generate_upload_auth(self, folder, file_name, *, token=None, expire_seconds=1800):
        return {
            'token': token,
            'expire': int(time.time()) + expire_seconds,
            'signature': 'fake-signature',
            'publicKey': 'test-public-key',
            'urlEndpoint': 'https://ik.example.test',
        }

    def add_upload(
        self,
        file_id,
        folder,
        file_name,
        data,
        *,
        mime='image/jpeg',
        size=None,
        width=800,
        height=600,
    ):
        self.records[file_id] = {
            'file_id': file_id,
            'file_path': f"{folder}/{file_name}",
            'file_name': file_name,
            'data': data,
            'mime': mime,
            'size': len(data) if size is None else size,
            'width': width,
            'height': height,
            'is_private_file': False,
        }

    def get_file(self, file_id):
        if self.fail_get:
            raise ImageStorageError('simulated provider failure')
        record = self.records.get(file_id)
        if not record:
            raise ImageStorageError('not found')
        return {
            'file_id': file_id,
            'file_path': record['file_path'],
            'url': f"https://ik.example.test{record['file_path']}",
            'thumbnail_url': None,
            'name': record['file_name'],
            'mime': record['mime'],
            'file_type': 'image',
            'size': record['size'],
            'width': record['width'],
            'height': record['height'],
            'is_private_file': record['is_private_file'],
        }

    def download(self, file_path, *, max_bytes):
        for record in self.records.values():
            if record['file_path'] == file_path:
                if len(record['data']) > max_bytes:
                    raise ImageStorageError('too large')
                return record['data']
        raise ImageStorageError('not found')

    def delete_file(self, file_id):
        self.deleted.append(file_id)

    def build_public_url(self, file_path):
        return f"https://ik.example.test{file_path}"


@pytest.fixture()
def fake_storage(monkeypatch):
    fake = FakeStorage()
    monkeypatch.setattr(image_routes, 'get_image_storage', lambda: fake)
    monkeypatch.setattr(venue_routes, 'get_image_storage', lambda: fake)
    return fake


def request_auth(client, tokens, venue_id=101, files=None, token='owner', replace_image_id=None):
    files = files or [{'filename': 'venue.jpg', 'content_type': 'image/jpeg', 'size': 1024}]
    payload = {'files': files}
    if replace_image_id is not None:
        payload['replace_image_id'] = replace_image_id
    return client.post(
        f'/api/venues/{venue_id}/images/auth',
        json=payload,
        headers=auth_headers(tokens[token]),
    )


def authorize_upload(client, tokens, fake, *, venue_id=101, data=None, filename='venue.jpg',
                     mime='image/jpeg', file_id='ik_file_001', token='owner',
                     replace_image_id=None):
    data = data if data is not None else make_image_bytes('JPEG', (900, 700))
    auth_response = request_auth(
        client,
        tokens,
        venue_id=venue_id,
        files=[{'filename': filename, 'content_type': mime, 'size': len(data)}],
        token=token,
        replace_image_id=replace_image_id,
    )
    assert auth_response.status_code == 201, auth_response.get_json()
    auth_data = auth_response.get_json()['data']
    file_info = auth_data['files'][0]
    fake.add_upload(
        file_id,
        auth_data['folder'],
        file_info['file_name'],
        data,
        mime=mime,
    )
    return file_info['session_id'], file_id


def finalize(client, tokens, session_id, file_id, token='owner', **extra):
    payload = {'upload_session_id': session_id, 'file_id': file_id, **extra}
    return client.post(
        '/api/venues/101/images/finalize',
        json=payload,
        headers=auth_headers(tokens[token]),
    )


def test_public_gallery_only_returns_approved_images(client, reset_images):
    response = client.get('/api/venues/101/images')
    assert response.status_code == 200
    images = response.get_json()['data']
    assert [image['id'] for image in images] == [201, 202]
    assert all(image['moderation_status'] == 'approved' for image in images)


def test_owner_gallery_includes_pending_images(client, reset_images, tokens):
    response = client.get('/api/venues/101/images', headers=auth_headers(tokens['owner']))
    assert response.status_code == 200
    images = response.get_json()['data']
    assert [image['id'] for image in images] == [201, 202, 203]
    assert images[2]['moderation_status'] == 'pending'


def test_upload_auth_requires_authentication(client, reset_images):
    response = client.post(
        '/api/venues/101/images/auth',
        json={'files': [{'filename': 'photo.jpg', 'content_type': 'image/jpeg', 'size': 1000}]},
    )
    assert response.status_code == 401


def test_non_owner_cannot_request_upload_auth(client, reset_images, tokens, fake_storage):
    response = request_auth(client, tokens, token='other_owner')
    assert response.status_code == 403
    assert response.get_json()['status'] == 'error'


def test_customer_cannot_request_upload_auth(client, reset_images, tokens, fake_storage):
    response = request_auth(client, tokens, token='customer')
    assert response.status_code == 403


def test_unsupported_format_rejected_before_provider_call(client, reset_images, tokens, fake_storage):
    response = request_auth(
        client,
        tokens,
        files=[{'filename': 'payload.exe', 'content_type': 'application/octet-stream', 'size': 1000}],
    )
    assert response.status_code == 400
    assert fake_storage.records == {}


def test_oversized_image_metadata_rejected(client, reset_images, tokens, fake_storage):
    response = request_auth(
        client,
        tokens,
        files=[{'filename': 'huge.jpg', 'content_type': 'image/jpeg', 'size': 9 * 1024 * 1024}],
    )
    assert response.status_code == 400
    assert '8 MB' in response.get_json()['message']


def test_auth_issues_multiple_short_lived_sessions(client, reset_images, tokens, fake_storage, db_connection):
    response = request_auth(
        client,
        tokens,
        files=[
            {'filename': 'one.jpg', 'content_type': 'image/jpeg', 'size': 1000},
            {'filename': 'two.png', 'content_type': 'image/png', 'size': 2000},
        ],
    )
    assert response.status_code == 201
    data = response.get_json()['data']
    assert len(data['files']) == 2
    assert data['provider'] == 'imagekit'
    assert data['files'][0]['signature'] == 'fake-signature'

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT COUNT(*) AS total FROM image_upload_sessions WHERE status = 'pending'")
        assert cursor.fetchone()['total'] == 2


def fill_gallery_to_capacity(db_connection, venue_id=101):
    """Seed venue 101 up to the 10-image cap and return the image ids."""
    with db_connection.cursor() as cursor:
        for index in range(4, 11):
            cursor.execute(
                """
                INSERT INTO venue_images (
                    id, venue_id, provider, image_url, is_primary, sort_order,
                    moderation_status, caption
                ) VALUES (%s, %s, 'local', %s, FALSE, %s, 'approved', %s)
                """,
                (
                    200 + index,
                    venue_id,
                    f'/uploads/test/cap-{index}.jpg',
                    index,
                    f'Cap photo {index}',
                ),
            )
    return list(range(201, 211))


def test_upload_auth_rejects_when_gallery_is_full(client, reset_images, tokens, fake_storage, db_connection):
    fill_gallery_to_capacity(db_connection)
    response = request_auth(client, tokens)
    assert response.status_code == 400
    assert response.get_json()['code'] == 'image_limit_reached'


def test_upload_auth_allows_one_replacement_when_gallery_is_full(
    client, reset_images, tokens, fake_storage, db_connection
):
    fill_gallery_to_capacity(db_connection)
    response = request_auth(client, tokens, replace_image_id=202)
    assert response.status_code == 201, response.get_json()
    assert len(response.get_json()['data']['files']) == 1


def test_upload_auth_rejects_unknown_replace_target(client, reset_images, tokens, fake_storage, db_connection):
    fill_gallery_to_capacity(db_connection)
    response = request_auth(client, tokens, replace_image_id=999)
    assert response.status_code == 404
    assert response.get_json()['code'] == 'replace_image_not_found'


def test_upload_auth_rejects_multiple_replacements_at_capacity(
    client, reset_images, tokens, fake_storage, db_connection
):
    fill_gallery_to_capacity(db_connection)
    response = request_auth(
        client,
        tokens,
        files=[
            {'filename': 'one.jpg', 'content_type': 'image/jpeg', 'size': 1000},
            {'filename': 'two.jpg', 'content_type': 'image/jpeg', 'size': 1000},
        ],
        replace_image_id=202,
    )
    assert response.status_code == 400
    assert response.get_json()['code'] == 'image_limit_reached'


def test_finalize_replacement_removes_old_image_and_keeps_slot(
    client, reset_images, tokens, fake_storage, db_connection
):
    session_id, file_id = authorize_upload(
        client,
        tokens,
        fake_storage,
        replace_image_id=202,
    )
    response = finalize(client, tokens, session_id, file_id, replace_image_id=202)
    assert response.status_code == 201, response.get_json()
    replacement = response.get_json()['data']

    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT id, sort_order, is_primary FROM venue_images
            WHERE venue_id = 101 ORDER BY sort_order, id
            """
        )
        rows = cursor.fetchall()

    assert [row['id'] for row in rows] == [201, replacement['id'], 203]
    replaced = next(row for row in rows if row['id'] == replacement['id'])
    assert replaced['sort_order'] == 2
    assert replaced['is_primary'] == 0


def test_finalize_saves_verified_metadata(client, reset_images, tokens, fake_storage, db_connection):
    session_id, file_id = authorize_upload(client, tokens, fake_storage)
    response = finalize(client, tokens, session_id, file_id, caption='Garden at dusk')
    assert response.status_code == 201, response.get_json()
    image = response.get_json()['data']

    assert image['provider'] == 'imagekit'
    assert image['file_id'] == file_id
    assert image['image_format'] == 'jpeg'
    assert image['width'] == 900
    assert image['height'] == 700
    assert image['moderation_status'] == 'pending'
    assert image['caption'] == 'Garden at dusk'
    assert image['is_primary'] is False

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT provider, file_id, moderation_status, size_bytes FROM venue_images WHERE id = %s",
            (image['id'],),
        )
        row = cursor.fetchone()
        assert row['provider'] == 'imagekit'
        assert row['file_id'] == file_id
        assert row['moderation_status'] == 'pending'
        assert row['size_bytes'] > 0

        cursor.execute(
            "SELECT status FROM image_upload_sessions WHERE id = %s",
            (session_id,),
        )
        assert cursor.fetchone()['status'] == 'finalized'


def test_finalize_multiple_images(client, reset_images, tokens, fake_storage, db_connection):
    data = make_image_bytes('JPEG', (700, 500))
    auth_response = request_auth(
        client,
        tokens,
        files=[
            {'filename': 'one.jpg', 'content_type': 'image/jpeg', 'size': len(data)},
            {'filename': 'two.jpg', 'content_type': 'image/jpeg', 'size': len(data)},
        ],
    )
    auth_data = auth_response.get_json()['data']
    for index, file_info in enumerate(auth_data['files']):
        fake_storage.add_upload(
            f'ik_multi_{index}',
            auth_data['folder'],
            file_info['file_name'],
            data,
        )

    for index, file_info in enumerate(auth_data['files']):
        response = client.post(
            '/api/venues/101/images/finalize',
            json={'upload_session_id': file_info['session_id'], 'file_id': f'ik_multi_{index}'},
            headers=auth_headers(tokens['owner']),
        )
        assert response.status_code == 201, response.get_json()

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT COUNT(*) AS total FROM venue_images WHERE provider = 'imagekit'")
        assert cursor.fetchone()['total'] == 2


def test_finalize_rejects_invalid_image_bytes_and_deletes_remote(client, reset_images, tokens, fake_storage):
    session_id, file_id = authorize_upload(
        client,
        tokens,
        fake_storage,
        data=b'this is not an image at all',
    )
    response = finalize(client, tokens, session_id, file_id)
    assert response.status_code == 400
    assert 'valid image' in response.get_json()['message']
    assert file_id in fake_storage.deleted


def test_finalize_rejects_provider_oversized_asset(client, reset_images, tokens, fake_storage):
    session_id, file_id = authorize_upload(client, tokens, fake_storage)
    fake_storage.records[file_id]['size'] = 9 * 1024 * 1024
    response = finalize(client, tokens, session_id, file_id)
    assert response.status_code == 400
    assert '8 MB' in response.get_json()['message']
    assert file_id in fake_storage.deleted


def test_finalize_provider_failure_returns_502(client, reset_images, tokens, fake_storage):
    session_id, file_id = authorize_upload(client, tokens, fake_storage)
    fake_storage.fail_get = True
    response = finalize(client, tokens, session_id, file_id)
    assert response.status_code == 502
    assert response.get_json()['code'] == 'image_storage_error'


def test_finalize_database_failure_cleans_remote_asset(
    client, reset_images, tokens, fake_storage, monkeypatch
):
    session_id, file_id = authorize_upload(client, tokens, fake_storage)

    def failing_insert(*args, **kwargs):
        raise RuntimeError('simulated database failure')

    monkeypatch.setattr(image_routes, '_insert_image', failing_insert)
    response = finalize(client, tokens, session_id, file_id)

    assert response.status_code == 500
    assert file_id in fake_storage.deleted


def test_other_owner_cannot_finalize_session(client, reset_images, tokens, fake_storage):
    session_id, file_id = authorize_upload(client, tokens, fake_storage)
    response = finalize(client, tokens, session_id, file_id, token='other_owner')
    assert response.status_code == 403


def test_invalid_file_id_is_rejected(client, reset_images, tokens, fake_storage):
    session_id, _ = authorize_upload(client, tokens, fake_storage)
    response = finalize(client, tokens, session_id, '../../etc/passwd')
    assert response.status_code == 400


def test_primary_image_selection(client, reset_images, tokens):
    response = client.patch(
        '/api/venues/101/images/202/primary',
        headers=auth_headers(tokens['owner']),
    )
    assert response.status_code == 200

    public = client.get('/api/venues/101/images').get_json()['data']
    assert public[0]['id'] == 202
    assert public[0]['is_primary'] is True


def test_reorder_persists_order(client, reset_images, tokens):
    response = client.patch(
        '/api/venues/101/images/reorder',
        json={'image_ids': [203, 202, 201]},
        headers=auth_headers(tokens['owner']),
    )
    assert response.status_code == 200

    images = client.get(
        '/api/venues/101/images',
        headers=auth_headers(tokens['owner']),
    ).get_json()['data']
    # Primary image remains first; the rest follow sort_order.
    assert [image['id'] for image in images] == [201, 203, 202]


def test_reorder_requires_every_image(client, reset_images, tokens):
    response = client.patch(
        '/api/venues/101/images/reorder',
        json={'image_ids': [201, 202]},
        headers=auth_headers(tokens['owner']),
    )
    assert response.status_code == 400
    assert response.get_json()['code'] == 'order_mismatch'


def test_owner_deletes_imagekit_asset(client, reset_images, tokens, fake_storage, db_connection):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO venue_images (
                id, venue_id, provider, file_id, file_path, image_url,
                is_primary, sort_order, moderation_status
            ) VALUES (204, 101, 'imagekit', 'ik_delete_1', '/venuehub/venues/101/del.jpg',
                      'https://ik.example.test/venuehub/venues/101/del.jpg', FALSE, 4, 'approved')
            """
        )

    response = client.delete(
        '/api/venues/101/images/204',
        headers=auth_headers(tokens['owner']),
    )
    assert response.status_code == 200
    assert 'ik_delete_1' in fake_storage.deleted

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT COUNT(*) AS total FROM venue_images WHERE id = 204")
        assert cursor.fetchone()['total'] == 0


def test_non_owner_cannot_delete(client, reset_images, tokens):
    response = client.delete(
        '/api/venues/101/images/202',
        headers=auth_headers(tokens['other_owner']),
    )
    assert response.status_code == 403


def test_admin_can_moderate_and_rejecting_primary_promotes_next(
    client, reset_images, tokens, db_connection
):
    approve = client.patch(
        '/api/admin/venues/101/images/203/moderation',
        json={'status': 'approved'},
        headers=auth_headers(tokens['admin']),
    )
    assert approve.status_code == 200
    assert approve.get_json()['data']['moderation_status'] == 'approved'

    reject = client.patch(
        '/api/admin/venues/101/images/201/moderation',
        json={'status': 'rejected', 'note': 'Misleading photo'},
        headers=auth_headers(tokens['admin']),
    )
    assert reject.status_code == 200

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT id, is_primary FROM venue_images WHERE venue_id = 101 ORDER BY id"
        )
        rows = cursor.fetchall()
    primary_ids = [row['id'] for row in rows if row['is_primary']]
    assert primary_ids == [202]


def test_admin_moderation_requires_admin_role(client, reset_images, tokens):
    response = client.patch(
        '/api/admin/venues/101/images/203/moderation',
        json={'status': 'approved'},
        headers=auth_headers(tokens['owner']),
    )
    assert response.status_code == 403


def test_admin_gallery_lists_all_statuses_and_counts(client, reset_images, tokens):
    response = client.get(
        '/api/admin/venues/101/images',
        headers=auth_headers(tokens['admin']),
    )
    assert response.status_code == 200
    data = response.get_json()['data']
    assert data['counts'] == {'total': 3, 'pending': 1, 'approved': 2, 'rejected': 0}
    assert [image['id'] for image in data['images']] == [201, 202, 203]
