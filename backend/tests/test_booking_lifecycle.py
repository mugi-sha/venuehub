import datetime

from conftest import auth_headers


def _seed_confirmed_booking(db_connection, *, booking_id=9501, quotation_id=9501, venue_id=101, customer_id=4, event_date='2030-05-01'):
    with db_connection.cursor() as cursor:
        cursor.execute("DELETE FROM notifications")
        cursor.execute("DELETE FROM booking_history")
        cursor.execute("DELETE FROM reviews")
        cursor.execute("DELETE FROM bookings")
        cursor.execute("DELETE FROM quotation_items")
        cursor.execute("DELETE FROM quotations")
        cursor.execute("DELETE FROM availability")
        cursor.execute(
            """
            INSERT INTO quotations (id, customer_id, venue_id, event_date, guest_count, message, total_amount, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'accepted')
            """,
            (quotation_id, customer_id, venue_id, event_date, 100, 'Need setup', 300000.00),
        )
        cursor.execute(
            """
            INSERT INTO bookings (id, customer_id, venue_id, quotation_id, event_date, guest_count, total_amount, advance_paid, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 0.00, 'confirmed')
            """,
            (booking_id, customer_id, venue_id, quotation_id, event_date, 100, 300000.00),
        )
        cursor.execute(
            "INSERT INTO availability (venue_id, date, status, notes) VALUES (%s,%s,'booked','test')",
            (venue_id, event_date),
        )
        cursor.execute(
            "INSERT INTO booking_history (booking_id, previous_status, new_status, actor_user_id, actor_role, reason) VALUES (%s,NULL,'confirmed',%s,'customer','seed')",
            (booking_id, customer_id),
        )
    return booking_id


def test_customer_can_cancel_confirmed_booking_and_date_is_released(client, db_connection, tokens):
    bid = _seed_confirmed_booking(db_connection, booking_id=9601, quotation_id=9601, event_date='2030-06-01')
    res = client.post(f'/api/bookings/{bid}/cancel', json={'reason': 'Plans changed'}, headers=auth_headers(tokens['customer']))
    assert res.status_code == 200
    body = res.get_json()
    assert body['status'] == 'success'
    assert body['data']['status'] == 'cancelled'

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT status, cancellation_reason, cancelled_by FROM bookings WHERE id=%s", (bid,))
        b = cursor.fetchone()
        assert b['status'] == 'cancelled'
        assert b['cancellation_reason'] == 'Plans changed'
        assert b['cancelled_by'] == 4
        cursor.execute("SELECT status FROM availability WHERE venue_id=101 AND date=%s", (datetime.date(2030,6,1),))
        a = cursor.fetchone()
        assert a['status'] == 'available'
        cursor.execute("SELECT previous_status,new_status,actor_role FROM booking_history WHERE booking_id=%s ORDER BY id DESC LIMIT 1", (bid,))
        h = cursor.fetchone()
        assert (h['previous_status'], h['new_status'], h['actor_role']) == ('confirmed', 'cancelled', 'customer')


def test_other_customer_cannot_cancel_booking(client, db_connection, tokens):
    bid = _seed_confirmed_booking(db_connection, booking_id=9602, quotation_id=9602, event_date='2030-06-02')
    # Authentication now verifies the account in the database, so use a real
    # second customer to exercise the ownership check itself.
    from app.auth_utils import generate_jwt_token
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO users (id, role, full_name, email, phone, password_hash, status)
            VALUES (5, 'customer', 'Customer Two', 'customer2@test.venuehub', '+250700000005', 'x', 'active')
            """
        )
    other_customer = generate_jwt_token(5, 'customer2@test.venuehub', 'customer')
    try:
        res = client.post(f'/api/bookings/{bid}/cancel', json={'reason': 'nope'}, headers=auth_headers(other_customer))
        assert res.status_code == 403
        with db_connection.cursor() as cursor:
            cursor.execute("SELECT status FROM bookings WHERE id=%s", (bid,))
            assert cursor.fetchone()['status'] == 'confirmed'
    finally:
        with db_connection.cursor() as cursor:
            cursor.execute("DELETE FROM users WHERE id = 5")


def test_owner_can_complete_booking_and_customer_cannot(client, db_connection, tokens):
    bid = _seed_confirmed_booking(db_connection, booking_id=9603, quotation_id=9603, event_date='2030-06-03')
    # customer cannot complete
    res_customer = client.post(f'/api/bookings/{bid}/complete', headers=auth_headers(tokens['customer']))
    assert res_customer.status_code == 403
    # owner can
    res_owner = client.post(f'/api/bookings/{bid}/complete', headers=auth_headers(tokens['owner']))
    assert res_owner.status_code == 200
    assert res_owner.get_json()['data']['status'] == 'completed'
    with db_connection.cursor() as cursor:
        cursor.execute("SELECT status, completed_at IS NOT NULL AS done FROM bookings WHERE id=%s", (bid,))
        row = cursor.fetchone()
        assert row['status'] == 'completed'
        assert row['done'] == 1


def test_cancelled_booking_cannot_be_completed_and_cancel_is_idempotent(client, db_connection, tokens):
    bid = _seed_confirmed_booking(db_connection, booking_id=9604, quotation_id=9604, event_date='2030-06-04')
    r1 = client.post(f'/api/bookings/{bid}/cancel', json={'reason': 'x'}, headers=auth_headers(tokens['customer']))
    assert r1.status_code == 200
    r2 = client.post(f'/api/bookings/{bid}/cancel', json={'reason': 'x again'}, headers=auth_headers(tokens['customer']))
    assert r2.status_code == 200
    assert r2.get_json()['data']['status'] == 'cancelled'
    r3 = client.post(f'/api/bookings/{bid}/complete', headers=auth_headers(tokens['owner']))
    assert r3.status_code == 400
