"""Tests for the database-backed login background selector."""


def test_login_background_uses_an_approved_primary_image(client, reset_images):
    response = client.get('/api/venues/login-background')

    assert response.status_code == 200
    body = response.get_json()
    assert body['status'] == 'success'
    assert body['data']['image_url'] == '/uploads/test/a.jpg'
    assert body['data']['venue_id'] == 101
    assert body['data']['venue_name'] == 'Test Garden'
    assert body['data']['width'] is None


def test_login_background_prefers_a_reception_photo(client, reset_images, db_connection):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO venue_images (
                id, venue_id, provider, image_url, is_primary, sort_order,
                moderation_status, caption
            ) VALUES (301, 102, 'local', '/uploads/test/reception.jpg',
                      FALSE, 1, 'approved', 'Wedding reception')
            """
        )

    response = client.get('/api/venues/login-background')

    assert response.status_code == 200
    assert response.get_json()['data']['image_url'] == '/uploads/test/reception.jpg'


def test_login_background_ignores_pending_images(client, reset_images, db_connection):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            UPDATE venue_images
            SET moderation_status = 'pending'
            WHERE id IN (201, 202)
            """
        )

    response = client.get('/api/venues/login-background')

    assert response.status_code == 200
    assert response.get_json()['data'] is None
