"""Regression tests for the public homepage platform statistics endpoint.

Uses an in-memory SQLite database so tests do not depend on a running
MySQL/Neon server.
"""

import sqlite3

import pytest

import app.routes.venues as venues_module
from app import create_app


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
        translated = sql.replace('%s', '?').replace('TRUE', '1')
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
        pass


@pytest.fixture()
def home_stats_client(monkeypatch):
    connection = sqlite3.connect(':memory:')
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            connection.execute(
                """
                CREATE TABLE venues (
                    id INTEGER PRIMARY KEY, status TEXT, is_active INTEGER
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY, role TEXT, status TEXT
                )
                """
            )
            connection.execute("CREATE TABLE reviews (id INTEGER PRIMARY KEY, venue_id INTEGER)")
            connection.executemany(
                "INSERT INTO venues (id, status, is_active) VALUES (?, ?, ?)",
                [(1, 'approved', 1), (2, 'approved', 1), (3, 'approved', 0), (4, 'pending', 1)],
            )
            connection.executemany(
                "INSERT INTO users (id, role, status) VALUES (?, ?, ?)",
                [
                    (1, 'venue_owner', 'active'),
                    (2, 'venue_owner', 'active'),
                    (3, 'venue_owner', 'suspended'),
                    (4, 'customer', 'active'),
                ],
            )
            connection.executemany(
                "INSERT INTO reviews (id, venue_id) VALUES (?, ?)",
                [(1, 1), (2, 1), (3, 2)],
            )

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


def test_home_stats_returns_counts_from_existing_tables(home_stats_client):
    response = home_stats_client.get('/api/venues/home-stats')
    assert response.status_code == 200
    body = response.get_json()
    assert body['status'] == 'success'
    assert body['data'] == {
        'approved_venues': 2,
        'venue_owners': 2,
        'verified_reviews': 3,
    }


def test_home_stats_allows_zero_counts(home_stats_client):
    connection = venues_module.get_db_connection()._connection
    with connection:
        connection.execute('DELETE FROM venues')
        connection.execute('DELETE FROM users')
        connection.execute('DELETE FROM reviews')

    response = home_stats_client.get('/api/venues/home-stats')
    assert response.status_code == 200
    assert response.get_json()['data'] == {
        'approved_venues': 0,
        'venue_owners': 0,
        'verified_reviews': 0,
    }
