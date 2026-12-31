"""Regression tests for exact guest-count venue search.

These tests exercise the real Flask route and SQL WHERE clauses against an
in-memory SQLite database so they do not depend on a running MySQL/Neon server.
"""

import sqlite3

import pytest

import app.routes.venues as venues_module
from app import create_app

SIMPLE_VENUE_SELECT = """
    SELECT v.id, v.owner_id, v.name, v.description, v.address, v.city, v.state, v.pincode,
           v.capacity_min, v.capacity_max, v.base_price, v.pricing_type, v.venue_type,
           v.status, v.is_active, v.created_at,
           0 AS average_rating, 0 AS review_count, 0 AS booking_count
    FROM venues v
"""

TEST_VENUES = [
    # id, name, city, capacity_min, capacity_max, base_price, pricing_type, venue_type
    (1, 'Venue A', 'Kigali', 50, 200, 1000000, 'fixed', 'both'),
    (2, 'Venue B', 'Kigali', 200, 500, 1500000, 'fixed', 'indoor'),
    (3, 'Venue C', 'Kigali', 100, 300, 1200000, 'semi_fixed', 'outdoor'),
    (4, 'Venue D', 'Kigali', 20, 100, 700000, 'negotiable', 'indoor'),
    (5, 'Venue E', 'Kigali', 150, 150, 900000, 'negotiable', 'both'),
    (6, 'Venue F', 'Rubavu', 100, 300, 950000, 'fixed', 'outdoor'),
]


class _DictCursor:
    def __init__(self, cursor):
        self._cursor = cursor
        self._rows = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self._cursor.close()
        return False

    def execute(self, sql, params=None):
        translated = sql.replace('%s', '?')
        self._cursor.execute(translated, tuple(params or ()))
        if self._cursor.description:
            columns = [column[0] for column in self._cursor.description]
            self._rows = [dict(zip(columns, row)) for row in self._cursor.fetchall()]
        else:
            self._rows = []

    def fetchall(self):
        return list(self._rows)

    def fetchone(self):
        return self._rows[0] if self._rows else None


class _SQLiteConnection:
    def __init__(self, connection):
        self._connection = connection

    def cursor(self):
        return _DictCursor(self._connection.cursor())

    def close(self):
        # The shared in-memory SQLite database stays open for the whole test.
        pass


@pytest.fixture()
def guest_count_client(monkeypatch):
    connection = sqlite3.connect(':memory:')
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            connection.execute(
                """
                CREATE TABLE venues (
                    id INTEGER PRIMARY KEY, owner_id INTEGER, name TEXT, description TEXT,
                    address TEXT, city TEXT, state TEXT, pincode TEXT,
                    capacity_min INTEGER, capacity_max INTEGER, base_price REAL,
                    pricing_type TEXT, venue_type TEXT, status TEXT, is_active INTEGER,
                    created_at TEXT
                )
                """
            )
            for row in TEST_VENUES:
                connection.execute(
                    """
                    INSERT INTO venues (
                        id, owner_id, name, description, address, city, state, pincode,
                        capacity_min, capacity_max, base_price, pricing_type, venue_type,
                        status, is_active, created_at
                    ) VALUES (?, 1, ?, '', '', ?, '', '', ?, ?, ?, ?, ?, 'approved', 1, '2026-01-01')
                    """,
                    (row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7]),
                )
            for table in ('availability', 'bookings', 'venue_event_types', 'reviews',
                          'venue_facilities', 'facilities'):
                connection.execute(f'CREATE TABLE {table} (venue_id INTEGER)')

        monkeypatch.setattr(venues_module, 'VENUE_SELECT', SIMPLE_VENUE_SELECT)
        monkeypatch.setattr(
            venues_module,
            'get_db_connection',
            lambda: _SQLiteConnection(connection),
        )

        application = create_app()
        application.config.update(TESTING=True)
        yield application.test_client()
    finally:
        connection.close()


def _names(response):
    return [venue['name'] for venue in response.get_json()['data']]


def test_exact_guest_count_matches_venue_capacity_range(guest_count_client):
    response = guest_count_client.get('/api/venues/search?guest_count=150')
    assert response.status_code == 200
    body = response.get_json()
    assert body['status'] == 'success'
    assert body['guest_count'] == 150
    assert body['filters_applied']['guest_count'] == 150
    # Venue A (50-200), Venue C (100-300), Venue E (150-150), Venue F (100-300).
    # Venue B (200-500) and Venue D (20-100) must not match.
    assert set(_names(response)) == {'Venue A', 'Venue C', 'Venue E', 'Venue F'}


def test_guest_count_query_on_venues_list_endpoint(guest_count_client):
    response = guest_count_client.get('/api/venues?guest_count=150')
    assert response.status_code == 200
    body = response.get_json()
    assert body['guest_count'] == 150
    assert set(_names(response)) == {'Venue A', 'Venue C', 'Venue E', 'Venue F'}


@pytest.mark.parametrize('raw', ['0', '-10', '10.5', 'abc', '10001', '999999999', '1e3'])
def test_invalid_guest_count_is_rejected(guest_count_client, raw):
    for path in ('/api/venues/search', '/api/venues'):
        response = guest_count_client.get(path, query_string={'guest_count': raw})
        assert response.status_code == 400
        assert response.get_json()['status'] == 'error'
        assert 'guest_count' in response.get_json()['message']


@pytest.mark.parametrize('raw', ['1', '50', '150', '250', '1000', '10000'])
def test_valid_guest_count_values_are_accepted_as_integers(guest_count_client, raw):
    response = guest_count_client.get('/api/venues/search', query_string={'guest_count': raw})
    assert response.status_code == 200
    assert response.get_json()['guest_count'] == int(raw)


def test_empty_guest_count_preserves_default_discovery(guest_count_client):
    response = guest_count_client.get('/api/venues/search')
    assert response.status_code == 200
    assert 'guest_count' not in response.get_json()['filters_applied']
    assert len(response.get_json()['data']) == len(TEST_VENUES)

    list_response = guest_count_client.get('/api/venues')
    assert list_response.status_code == 200
    assert 'guest_count' not in list_response.get_json()
    assert len(list_response.get_json()['data']) == len(TEST_VENUES)


def test_guest_count_combines_with_location_event_type_pricing_sort_and_pagination(guest_count_client):
    response = guest_count_client.get(
        '/api/venues/search',
        query_string={
            'city': 'Kigali',
            'guest_count': 150,
            'pricing_type': 'fixed',
            'sort': 'price_low',
            'limit': 1,
            'offset': 0,
        },
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body['guest_count'] == 150
    assert body['total'] == 1
    assert _names(response) == ['Venue A']
    assert body['filters_applied']['city'] == 'Kigali'
    assert body['filters_applied']['pricing_types'] == ['fixed']
    assert body['sort'] == 'price_low'

    paged = guest_count_client.get(
        '/api/venues/search',
        query_string={'city': 'Kigali', 'guest_count': 150, 'limit': 1, 'offset': 1},
    )
    assert paged.status_code == 200
    assert paged.get_json()['total'] == 3
    assert paged.get_json()['count'] == 1


def test_guest_count_matches_boundary_min_and_max(guest_count_client):
    response = guest_count_client.get('/api/venues/search?guest_count=200')
    assert response.status_code == 200
    assert set(_names(response)) == {'Venue A', 'Venue B', 'Venue C', 'Venue F'}

    response = guest_count_client.get('/api/venues/search?guest_count=500')
    assert response.status_code == 200
    assert _names(response) == ['Venue B']
