import datetime

from conftest import auth_headers


def _seed_quoted_quotation(db_connection, *, quotation_id=9001, venue_id=101, customer_id=4, owner_id=2, event_date='2030-01-15'):
    with db_connection.cursor() as cursor:
        # ensure venue exists (conftest seeds 101 owned by 2)
        cursor.execute("DELETE FROM notifications")
        cursor.execute("DELETE FROM reviews")
        cursor.execute("DELETE FROM bookings")
        cursor.execute("DELETE FROM quotation_items")
        cursor.execute("DELETE FROM quotations")
        cursor.execute("DELETE FROM availability")
        cursor.execute(
            """
            INSERT INTO quotations (id, customer_id, venue_id, event_date, guest_count, message, total_amount, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'quoted')
            """,
            (quotation_id, customer_id, venue_id, event_date, 120, 'Need setup', 500000.00),
        )
        cursor.execute(
            """
            INSERT INTO quotation_items (quotation_id, item_name, unit_price, quantity, total_price)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (quotation_id, 'Venue Rental', 500000.00, 1, 500000.00),
        )
    return quotation_id


def test_accept_quotation_confirms_booking_and_locks_date(client, db_connection, tokens):
    qid = _seed_quoted_quotation(db_connection, quotation_id=9101, event_date='2030-02-01')

    res = client.post(f'/api/quotations/{qid}/accept', headers=auth_headers(tokens['customer']))
    assert res.status_code == 200
    body = res.get_json()
    assert body['status'] == 'success'
    assert body['data']['status'] == 'accepted'
    assert body['data']['booking_id'] > 0

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT status, venue_id, customer_id FROM quotations WHERE id=%s", (qid,))
        q = cursor.fetchone()
        assert q['status'] == 'accepted'
        cursor.execute("SELECT status, quotation_id, venue_id FROM bookings WHERE quotation_id=%s", (qid,))
        b = cursor.fetchone()
        assert b is not None
        assert b['status'] == 'confirmed'
        cursor.execute("SELECT status FROM availability WHERE venue_id=%s AND date=%s", (101, datetime.date(2030,2,1)))
        a = cursor.fetchone()
        assert a['status'] == 'booked'


def test_duplicate_booking_same_venue_date_is_rejected(client, db_connection, tokens):
    # First accepted quotation books 2030-03-10
    q1 = _seed_quoted_quotation(db_connection, quotation_id=9201, event_date='2030-03-10')
    r1 = client.post(f'/api/quotations/{q1}/accept', headers=auth_headers(tokens['customer']))
    assert r1.status_code == 200

    # Second quotation same venue/date (insert without wiping the first booking)
    q2 = 9202
    with db_connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO quotations (id, customer_id, venue_id, event_date, guest_count, message, total_amount, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'quoted')
            """,
            (q2, 4, 101, '2030-03-10', 80, 'Another request', 400000.00),
        )
    r2 = client.post(f'/api/quotations/{q2}/accept', headers=auth_headers(tokens['customer']))
    assert r2.status_code == 409
    body = r2.get_json()
    assert body['status'] == 'error'

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT COUNT(*) AS c FROM bookings WHERE venue_id=101 AND event_date=%s AND status='confirmed'", (datetime.date(2030,3,10),))
        assert cursor.fetchone()['c'] == 1
        cursor.execute("SELECT status FROM quotations WHERE id=%s", (q2,))
        assert cursor.fetchone()['status'] == 'quoted'  # should remain quoted after conflict


def test_manual_booking_endpoint_is_idempotent_for_same_quotation(client, db_connection, tokens):
    # Prepare an accepted quotation that already has a booking (simulating post-accept state)
    qid = _seed_quoted_quotation(db_connection, quotation_id=9301, event_date='2030-04-01')
    # mark accepted + create booking/availability directly
    with db_connection.cursor() as cursor:
        cursor.execute("UPDATE quotations SET status='accepted' WHERE id=%s", (qid,))
        cursor.execute(
            "INSERT INTO bookings (customer_id, venue_id, quotation_id, event_date, guest_count, total_amount, advance_paid, status) VALUES (%s,%s,%s,%s,%s,%s,0.00,'confirmed')",
            (4, 101, qid, datetime.date(2030,4,1), 120, 500000.00)
        )
        cursor.execute(
            "INSERT INTO availability (venue_id, date, status, notes) VALUES (101,%s,'booked','test') ON DUPLICATE KEY UPDATE status='booked'",
            (datetime.date(2030,4,1),)
        )

    res = client.post('/api/bookings', json={'quotation_id': qid}, headers=auth_headers(tokens['customer']))
    assert res.status_code == 200
    body = res.get_json()
    assert body['status'] == 'success'
    with db_connection.cursor() as cursor:
        cursor.execute("SELECT COUNT(*) AS c FROM bookings WHERE quotation_id=%s", (qid,))
        assert cursor.fetchone()['c'] == 1
