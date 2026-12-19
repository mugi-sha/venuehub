import json

from conftest import auth_headers


def test_inactive_account_token_is_rejected_immediately(client, db_connection, tokens):
    """Suspension/deactivation must invalidate an already-issued JWT."""
    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE users SET status = 'inactive' WHERE id = 4")
    try:
        res = client.get('/api/bookings/my', headers=auth_headers(tokens['customer']))
        assert res.status_code == 403
        assert 'inactive' in res.get_json()['message']
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute("UPDATE users SET status = 'active' WHERE id = 4")


def test_role_change_in_token_is_rejected(client, db_connection, tokens):
    """A stale token must not grant a privilege the account no longer has."""
    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE users SET role = 'admin' WHERE id = 4")
    try:
        res = client.get('/api/admin/stats', headers=auth_headers(tokens['customer']))
        assert res.status_code == 403
        assert 'role has changed' in res.get_json()['message'].lower()
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute("UPDATE users SET role = 'customer' WHERE id = 4")


def test_admin_audit_logs_are_admin_only_and_expose_metadata(client, db_connection, tokens):
    from app.routes.admin import _ensure_admin_invite_tables

    with db_connection.cursor() as cursor:
        _ensure_admin_invite_tables(cursor)
        cursor.execute(
            """
            INSERT INTO admin_audit_logs
                (actor_user_id, action, target_type, target_id, metadata_json)
            VALUES (1, 'test_audit_action', 'test', '42', %s)
            """,
            (json.dumps({"note": "audit visibility check"}),)
        )

    unauth = client.get('/api/admin/audit-logs?action=test_audit_action')
    assert unauth.status_code == 401

    denied = client.get(
        '/api/admin/audit-logs?action=test_audit_action',
        headers=auth_headers(tokens['customer'])
    )
    assert denied.status_code == 403

    allowed = client.get(
        '/api/admin/audit-logs?action=test_audit_action&limit=10',
        headers=auth_headers(tokens['admin'])
    )
    assert allowed.status_code == 200
    rows = allowed.get_json()['data']
    assert any(
        row['action'] == 'test_audit_action' and row['metadata'] == {"note": "audit visibility check"}
        for row in rows
    )
