"""Shared pytest fixtures.

Tests run against a dedicated ``venuehub_test`` database and a fake image
storage provider. The development ``venuehub`` database is never touched.
"""

from __future__ import annotations

import os

import pymysql
import pytest
from pymysql.constants import CLIENT

TEST_DB_NAME = 'venuehub_test'
BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEMA_PATH = os.path.join(os.path.dirname(BACKEND_ROOT), 'database', 'schema.sql')


@pytest.fixture(scope='session')
def test_database():
    """Create/reset the isolated test database from schema.sql."""
    host = os.getenv('DB_HOST', '127.0.0.1')
    port = int(os.getenv('DB_PORT', 3306))
    user = os.getenv('DB_USER', 'root')
    password = os.getenv('DB_PASSWORD', '')

    assert TEST_DB_NAME.endswith('_test'), 'Refusing to run against a non-test database'

    server = pymysql.connect(host=host, port=port, user=user, password=password)
    try:
        with server.cursor() as cursor:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS {TEST_DB_NAME} "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
    finally:
        server.close()

    with open(SCHEMA_PATH, 'r', encoding='utf-8-sig') as schema_file:
        schema = schema_file.read()
    schema = schema.replace(
        'CREATE DATABASE IF NOT EXISTS venuehub;',
        f'CREATE DATABASE IF NOT EXISTS {TEST_DB_NAME};',
    ).replace('USE venuehub;', f'USE {TEST_DB_NAME};')

    database = pymysql.connect(
        host=host,
        port=port,
        user=user,
        password=password,
        database=TEST_DB_NAME,
        client_flag=CLIENT.MULTI_STATEMENTS,
        autocommit=True,
    )
    try:
        with database.cursor() as cursor:
            cursor.execute(schema)
            while cursor.nextset():
                pass

        with database.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO users (
                    id, role, full_name, email, phone, password_hash,
                    onboarding_status, approved_by, approved_at, email_verified_at
                )
                VALUES
                    (1, 'admin', 'Test Admin', 'admin@test.venuehub', '+250700000001', 'x',
                     'not_applicant', NULL, NULL, NULL),
                    (2, 'venue_owner', 'Owner One', 'owner1@test.venuehub', '+250700000002', 'x',
                     'active', 1, '2026-01-01 00:00:00', '2026-01-01 00:00:00'),
                    (3, 'venue_owner', 'Owner Two', 'owner2@test.venuehub', '+250700000003', 'x',
                     'active', 1, '2026-01-01 00:00:00', '2026-01-01 00:00:00'),
                    (4, 'customer', 'Customer One', 'customer@test.venuehub', '+250700000004', 'x',
                     'not_applicant', NULL, NULL, NULL)
                """
            )
            cursor.execute(
                """
                INSERT INTO venues (
                    id, owner_id, name, description, address, city, state,
                    capacity_min, capacity_max, base_price, status, is_active
                ) VALUES
                    (101, 2, 'Test Garden', 'Test venue', 'KG 1 St', 'Kigali', 'Kigali',
                     50, 300, 500000, 'approved', TRUE),
                    (102, 3, 'Other Venue', 'Other venue', 'KG 2 St', 'Kigali', 'Kigali',
                     20, 100, 200000, 'approved', TRUE)
                """
            )
    finally:
        database.close()

    previous_db_name = os.environ.get('DB_NAME')
    os.environ['DB_NAME'] = TEST_DB_NAME
    # Make absolutely sure tests never call real ImageKit APIs.
    os.environ['IMAGEKIT_PUBLIC_KEY'] = ''
    os.environ['IMAGEKIT_PRIVATE_KEY'] = ''
    os.environ['IMAGEKIT_URL_ENDPOINT'] = ''

    yield TEST_DB_NAME

    if previous_db_name is None:
        os.environ.pop('DB_NAME', None)
    else:
        os.environ['DB_NAME'] = previous_db_name


@pytest.fixture(scope='session')
def app(test_database):
    from app import create_app

    application = create_app()
    application.config.update(TESTING=True)
    return application


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def db_connection(test_database):
    from app.database import get_db_connection

    connection = get_db_connection()
    try:
        yield connection
    finally:
        connection.close()


@pytest.fixture()
def reset_images(db_connection):
    """Reset image tables and seed three local gallery rows for venue 101."""
    with db_connection.cursor() as cursor:
        cursor.execute("DELETE FROM image_cleanup_queue")
        cursor.execute("DELETE FROM image_upload_sessions")
        cursor.execute("DELETE FROM venue_images")
        cursor.execute(
            """
            INSERT INTO venue_images (
                id, venue_id, provider, image_url, is_primary, sort_order,
                moderation_status, caption
            ) VALUES
                (201, 101, 'local', '/uploads/test/a.jpg', TRUE, 1, 'approved', 'Front view'),
                (202, 101, 'local', '/uploads/test/b.jpg', FALSE, 2, 'approved', 'Garden'),
                (203, 101, 'local', '/uploads/test/c.jpg', FALSE, 3, 'pending', 'New photo')
            """
        )
    return db_connection


@pytest.fixture()
def tokens():
    from app.auth_utils import generate_jwt_token

    return {
        'admin': generate_jwt_token(1, 'admin@test.venuehub', 'admin'),
        'owner': generate_jwt_token(2, 'owner1@test.venuehub', 'venue_owner'),
        'other_owner': generate_jwt_token(3, 'owner2@test.venuehub', 'venue_owner'),
        'customer': generate_jwt_token(4, 'customer@test.venuehub', 'customer'),
    }


def auth_headers(token):
    return {'Authorization': f'Bearer {token}'}
