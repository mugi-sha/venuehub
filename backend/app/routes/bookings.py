import datetime
from flask import Blueprint, request, jsonify
from app.database import get_db_connection
from app.auth_utils import verify_request_token

# Create bookings Blueprint
bookings_bp = Blueprint('bookings', __name__)


def _safe_actor_role(role):
    return role if role in ('customer', 'venue_owner', 'admin') else 'unknown'


def _insert_booking_history(cursor, booking_id, previous_status, new_status, actor_user_id=None, actor_role=None, reason=None):
    """Best-effort history insert; keeps core booking workflow working if migration not yet applied."""
    try:
        cursor.execute(
            """
            INSERT INTO booking_history (booking_id, previous_status, new_status, actor_user_id, actor_role, reason)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (booking_id, previous_status, new_status, actor_user_id, _safe_actor_role(actor_role), (reason or None))
        )
    except Exception:
        # History table may be missing on an unmigrated DB; do not block booking state transition.
        pass


def _release_booking_date(cursor, venue_id, event_date, booking_id):
    """Release venue calendar date if no other confirmed booking exists for that venue/date."""
    cursor.execute(
        """
        SELECT id FROM bookings
        WHERE venue_id = %s AND event_date = %s AND status = 'confirmed' AND id <> %s
        LIMIT 1
        """,
        (venue_id, event_date, booking_id)
    )
    still_confirmed = cursor.fetchone()
    if still_confirmed:
        return
    cursor.execute(
        """
        UPDATE availability
        SET status = 'available', notes = %s
        WHERE venue_id = %s AND date = %s AND status = 'booked'
        """,
        (f"Released after booking #{booking_id} cancellation", venue_id, event_date)
    )


@bookings_bp.route('/bookings', methods=['POST'])
def create_booking():
    """
    Create Booking from Accepted Quotation Endpoint (Customer Only)
    POST /api/bookings
    """
    # 1. Authenticate user via JWT token
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    customer_id = payload.get('user_id')
    user_role = payload.get('role')

    # 2. Authorize role: Only 'customer' can create bookings
    if user_role != 'customer':
        return jsonify({
            "status": "error",
            "message": "Access denied. Only customers can create bookings."
        }), 403

    # 3. Parse JSON request body
    data = request.get_json()
    if not data or 'quotation_id' not in data:
        return jsonify({
            "status": "error",
            "message": "quotation_id is required"
        }), 400

    quotation_id = data.get('quotation_id')
    try:
        quotation_id = int(quotation_id)
    except (ValueError, TypeError):
        return jsonify({
            "status": "error",
            "message": "quotation_id must be a valid integer"
        }), 400

    connection = None
    try:
        connection = get_db_connection()
        # Disable autocommit to manage explicit database transaction
        connection.autocommit(False)

        with connection.cursor() as cursor:
            # 4. Lock quotation row to make booking confirmation atomic.
            sql = """
                SELECT id, customer_id, venue_id,
                       DATE_FORMAT(event_date, '%%Y-%%m-%%d') AS event_date,
                       guest_count, total_amount, status
                FROM quotations
                WHERE id = %s
                FOR UPDATE
            """
            cursor.execute(sql, (quotation_id,))
            quotation = cursor.fetchone()

            if not quotation:
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": "Quotation request not found"
                }), 404

            if quotation['customer_id'] != customer_id:
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": "Access denied. You do not own this quotation request."
                }), 403

            if quotation['status'] != 'accepted':
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": f"Cannot create booking. Quotation status must be 'accepted', currently '{quotation['status']}'."
                }), 400

            # Idempotency: if this quotation is already booked, return existing booking.
            cursor.execute(
                "SELECT id, status FROM bookings WHERE quotation_id = %s ORDER BY id DESC LIMIT 1 FOR UPDATE",
                (quotation_id,)
            )
            existing_booking = cursor.fetchone()
            if existing_booking:
                connection.rollback()
                return jsonify({
                    "status": "success",
                    "message": "Booking already exists for this accepted quotation",
                    "data": {
                        "id": existing_booking['id'],
                        "quotation_id": quotation_id,
                        "customer_id": customer_id,
                        "venue_id": quotation['venue_id'],
                        "event_date": quotation['event_date'],
                        "guest_count": quotation['guest_count'],
                        "total_amount": float(quotation['total_amount']),
                        "advance_paid": 0.00,
                        "status": existing_booking['status']
                    }
                }), 200

            # 5. Lock venue row.
            venue_sql = "SELECT id, owner_id, name, status, is_active FROM venues WHERE id = %s FOR UPDATE"
            cursor.execute(venue_sql, (quotation['venue_id'],))
            venue = cursor.fetchone()

            if not venue or venue['status'] != 'approved' or not venue['is_active']:
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": "Venue is currently not available for booking"
                }), 400

            # 6. Ensure an availability row exists, then lock it for this venue/date.
            from app.database import get_db_engine
            if get_db_engine() == 'postgresql':
                cursor.execute(
                    """
                    INSERT INTO availability (venue_id, date, status, notes)
                    VALUES (%s, %s, 'available'::availability_status_enum, NULL)
                    ON CONFLICT (venue_id, date) DO NOTHING
                    """,
                    (quotation['venue_id'], quotation['event_date'])
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO availability (venue_id, date, status, notes)
                    VALUES (%s, %s, 'available', NULL)
                    ON DUPLICATE KEY UPDATE venue_id = venue_id
                    """,
                    (quotation['venue_id'], quotation['event_date'])
                )
            avail_sql = "SELECT id, status FROM availability WHERE venue_id = %s AND date = %s FOR UPDATE"
            cursor.execute(avail_sql, (quotation['venue_id'], quotation['event_date']))
            avail = cursor.fetchone()

            if avail and avail['status'] in ('booked', 'blocked'):
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": f"Venue is already {avail['status']} on the selected date"
                }), 409

            # 7. Prevent duplicate confirmed bookings for same venue/date (race-safe).
            cursor.execute(
                """
                SELECT id FROM bookings
                WHERE venue_id = %s AND event_date = %s AND status = 'confirmed'
                LIMIT 1
                """,
                (quotation['venue_id'], quotation['event_date'])
            )
            conflict = cursor.fetchone()
            if conflict:
                cursor.execute(
                    """
                    UPDATE availability SET status = 'booked', notes = %s
                    WHERE venue_id = %s AND date = %s
                    """,
                    (f"Booked (conflict detected for quotation #{quotation_id})", quotation['venue_id'], quotation['event_date'])
                )
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": "This venue is already booked on the selected date."
                }), 409

            # 8. Create booking record.
            insert_booking_sql = """
                INSERT INTO bookings (customer_id, venue_id, quotation_id, event_date, guest_count, total_amount, advance_paid, status)
                VALUES (%s, %s, %s, %s, %s, %s, 0.00, 'confirmed')
            """
            from app.database import insert_returning_id
            booking_id = insert_returning_id(cursor, insert_booking_sql, (
                customer_id,
                quotation['venue_id'],
                quotation_id,
                quotation['event_date'],
                quotation['guest_count'],
                quotation['total_amount']
            ))
            _insert_booking_history(cursor, booking_id, None, 'confirmed', customer_id, user_role, f"Confirmed from accepted quotation #{quotation_id}")

            # 9. Lock venue calendar date as booked.
            cursor.execute(
                """
                UPDATE availability SET status = 'booked', notes = %s
                WHERE venue_id = %s AND date = %s
                """,
                (f"Booked via Quotation #{quotation_id}", quotation['venue_id'], quotation['event_date'])
            )

            # 10. Notifications.
            cust_notif_sql = """
                INSERT INTO notifications (user_id, title, message, is_read)
                VALUES (%s, %s, %s, FALSE)
            """
            cust_title = "Booking Confirmed!"
            cust_msg = f"Your booking for {venue['name']} on {quotation['event_date']} is confirmed (Total: RWF {float(quotation['total_amount']):,.0f})."
            cursor.execute(cust_notif_sql, (customer_id, cust_title, cust_msg))

            owner_notif_sql = """
                INSERT INTO notifications (user_id, title, message, is_read)
                VALUES (%s, %s, %s, FALSE)
            """
            owner_title = "New Confirmed Booking"
            owner_msg = f"{venue['name']} has been booked for {quotation['event_date']} ({quotation['guest_count']} guests)."
            cursor.execute(owner_notif_sql, (venue['owner_id'], owner_title, owner_msg))

        # Commit transaction atomically
        connection.commit()

        return jsonify({
            "status": "success",
            "message": "Booking created successfully",
            "data": {
                "id": booking_id,
                "quotation_id": quotation_id,
                "customer_id": customer_id,
                "venue_id": quotation['venue_id'],
                "event_date": quotation['event_date'],
                "guest_count": quotation['guest_count'],
                "total_amount": float(quotation['total_amount']),
                "advance_paid": 0.00,
                "status": "confirmed"
            }
        }), 201

    except Exception as e:
        if connection:
            connection.rollback()
        return jsonify({
            "status": "error",
            "message": "An error occurred while creating the booking"
        }), 500
    finally:
        if connection:
            connection.close()


@bookings_bp.route('/bookings/my', methods=['GET'])
def get_my_bookings():
    """
    Get Logged-in Customer's Booking History Endpoint
    GET /api/bookings/my
    """
    # 1. Authenticate user via JWT token
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    customer_id = payload.get('user_id')
    user_role = payload.get('role')

    # 2. Authorize role: Only 'customer' can view their booking history
    if user_role != 'customer':
        return jsonify({
            "status": "error",
            "message": "Access denied. Only customers can view their booking history."
        }), 403

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 3. Fetch customer bookings with venue details
            sql = """
                SELECT b.id, b.quotation_id, b.venue_id, v.name AS venue_name, v.city AS venue_city,
                       (
                           SELECT vi.image_url FROM venue_images vi
                           WHERE vi.venue_id = v.id AND vi.moderation_status = 'approved'
                           ORDER BY vi.is_primary DESC, vi.sort_order ASC, vi.id ASC
                           LIMIT 1
                       ) AS primary_image_url,
                       DATE_FORMAT(b.event_date, '%%Y-%%m-%%d') AS event_date,
                       b.guest_count, b.total_amount, b.advance_paid, b.status,
                       DATE_FORMAT(b.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at,
                       DATE_FORMAT(b.updated_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS updated_at
                FROM bookings b
                JOIN venues v ON b.venue_id = v.id
                WHERE b.customer_id = %s
                ORDER BY b.event_date DESC, b.id DESC
            """
            cursor.execute(sql, (customer_id,))
            bookings = cursor.fetchall()

            # Ensure numeric Decimal fields are converted to float
            for booking in bookings:
                booking['total_amount'] = float(booking['total_amount'])
                booking['advance_paid'] = float(booking['advance_paid'])

        return jsonify({
            "status": "success",
            "data": bookings
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching your booking history"
        }), 500
    finally:
        if connection:
            connection.close()


@bookings_bp.route('/bookings/<int:booking_id>', methods=['GET'])
def get_booking_details(booking_id):
    """
    Get Single Booking Details Endpoint
    GET /api/bookings/<booking_id>
    Accessible by customer who booked it, venue owner of the venue, or admin.
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            sql = """
                SELECT b.id, b.quotation_id, b.customer_id, b.venue_id,
                       v.name AS venue_name, v.city AS venue_city, v.owner_id AS venue_owner_id,
                       DATE_FORMAT(b.event_date, '%%Y-%%m-%%d') AS event_date,
                       b.guest_count, b.total_amount, b.advance_paid, b.status,
                       b.cancellation_reason,
                       DATE_FORMAT(b.cancelled_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS cancelled_at,
                       b.cancelled_by,
                       DATE_FORMAT(b.completed_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS completed_at,
                       DATE_FORMAT(b.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at,
                       DATE_FORMAT(b.updated_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS updated_at
                FROM bookings b
                JOIN venues v ON b.venue_id = v.id
                WHERE b.id = %s
            """
            cursor.execute(sql, (booking_id,))
            booking = cursor.fetchone()

            if not booking:
                return jsonify({"status": "error", "message": "Booking not found"}), 404

            if user_role != 'admin' and booking['customer_id'] != user_id and booking['venue_owner_id'] != user_id:
                return jsonify({"status": "error", "message": "Access denied. You do not have permission to view this booking."}), 403

            quotation_id = booking.get('quotation_id')
            booking.pop('venue_owner_id', None)
            booking['total_amount'] = float(booking['total_amount'])
            booking['advance_paid'] = float(booking['advance_paid'])

            items = []
            if quotation_id:
                items_sql = """
                    SELECT id, item_name, unit_price, quantity, total_price
                    FROM quotation_items
                    WHERE quotation_id = %s
                    ORDER BY id ASC
                """
                cursor.execute(items_sql, (quotation_id,))
                for item in cursor.fetchall():
                    item['unit_price'] = float(item['unit_price'])
                    item['total_price'] = float(item['total_price'])
                    items.append(item)
            booking['items'] = items

            cursor.execute(
                """
                SELECT h.id, h.previous_status, h.new_status, h.actor_user_id, h.actor_role, h.reason,
                       DATE_FORMAT(h.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at,
                       u.full_name AS actor_name
                FROM booking_history h
                LEFT JOIN users u ON h.actor_user_id = u.id
                WHERE h.booking_id = %s
                ORDER BY h.created_at ASC, h.id ASC
                """,
                (booking_id,)
            )
            booking['history'] = cursor.fetchall()

        return jsonify({"status": "success", "data": booking}), 200
    except Exception:
        return jsonify({"status": "error", "message": "An error occurred while fetching booking details"}), 500
    finally:
        if connection:
            connection.close()


@bookings_bp.route('/venues/<int:venue_id>/bookings', methods=['GET'])
def get_venue_bookings(venue_id):
    """
    Get Bookings for a Specific Venue Endpoint (Venue Owner of that venue or Admin)
    GET /api/venues/<venue_id>/bookings
    """
    # 1. Authenticate user via JWT token
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    # 2. Authorize role: Only 'venue_owner' or 'admin' can view venue bookings
    if user_role not in ('venue_owner', 'admin'):
        return jsonify({
            "status": "error",
            "message": "Access denied. Only venue owners and admins can view venue bookings."
        }), 403

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 3. Verify venue existence and ownership
            venue_sql = "SELECT id, owner_id FROM venues WHERE id = %s"
            cursor.execute(venue_sql, (venue_id,))
            venue = cursor.fetchone()

            if not venue:
                return jsonify({
                    "status": "error",
                    "message": "Venue not found"
                }), 404

            # Authorization check: Admin or Venue Owner who owns this venue
            if user_role != 'admin' and venue['owner_id'] != user_id:
                return jsonify({
                    "status": "error",
                    "message": "Access denied. You do not own this venue."
                }), 403

            # 4. Fetch venue bookings joined with customer details
            sql = """
                SELECT b.id, b.quotation_id, b.venue_id, b.customer_id,
                       u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                       DATE_FORMAT(b.event_date, '%%Y-%%m-%%d') AS event_date,
                       b.guest_count, b.total_amount, b.advance_paid, b.status,
                       DATE_FORMAT(b.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at,
                       DATE_FORMAT(b.updated_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS updated_at
                FROM bookings b
                JOIN users u ON b.customer_id = u.id
                WHERE b.venue_id = %s
                ORDER BY b.event_date ASC, b.id ASC
            """
            cursor.execute(sql, (venue_id,))
            bookings = cursor.fetchall()

            # Ensure numeric Decimal fields are converted to float
            for booking in bookings:
                booking['total_amount'] = float(booking['total_amount'])
                booking['advance_paid'] = float(booking['advance_paid'])

        return jsonify({
            "status": "success",
            "data": bookings
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching venue bookings"
        }), 500
    finally:
        if connection:
            connection.close()


@bookings_bp.route('/bookings/<int:booking_id>/cancel', methods=['POST'])
def cancel_booking(booking_id):
    """Cancel a booking (customer/owner/admin)."""
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')
    data = request.get_json(silent=True) or {}
    reason = (data.get('reason') or '').strip()
    if len(reason) > 500:
        return jsonify({"status": "error", "message": "Cancellation reason is too long (max 500 chars)."}), 400

    connection = None
    try:
        connection = get_db_connection()
        connection.autocommit(False)
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT b.id, b.customer_id, b.venue_id, b.quotation_id, b.status,
                       DATE_FORMAT(b.event_date, '%%Y-%%m-%%d') AS event_date,
                       v.owner_id AS venue_owner_id, v.name AS venue_name,
                       u.full_name AS customer_name
                FROM bookings b
                JOIN venues v ON b.venue_id = v.id
                JOIN users u ON b.customer_id = u.id
                WHERE b.id = %s
                FOR UPDATE
                """,
                (booking_id,)
            )
            booking = cursor.fetchone()
            if not booking:
                connection.rollback()
                return jsonify({"status": "error", "message": "Booking not found"}), 404

            is_customer = (user_role == 'customer' and booking['customer_id'] == user_id)
            is_owner = (user_role == 'venue_owner' and booking['venue_owner_id'] == user_id)
            is_admin = (user_role == 'admin')
            if not (is_customer or is_owner or is_admin):
                connection.rollback()
                return jsonify({"status": "error", "message": "Access denied. You do not have permission to cancel this booking."}), 403

            if booking['status'] == 'cancelled':
                connection.rollback()
                return jsonify({"status": "success", "message": "Booking is already cancelled.", "data": {"id": booking_id, "status": "cancelled"}}), 200
            if booking['status'] == 'completed':
                connection.rollback()
                return jsonify({"status": "error", "message": "Completed bookings cannot be cancelled."}), 400
            if booking['status'] != 'confirmed':
                connection.rollback()
                return jsonify({"status": "error", "message": f"Cannot cancel booking with status '{booking['status']}'."}), 400

            cursor.execute(
                """
                UPDATE bookings
                SET status = 'cancelled', cancellation_reason = %s, cancelled_at = NOW(), cancelled_by = %s
                WHERE id = %s AND status = 'confirmed'
                """,
                (reason or None, user_id, booking_id)
            )
            if cursor.rowcount != 1:
                connection.rollback()
                return jsonify({"status": "error", "message": "Booking state changed. Please refresh and try again."}), 409

            _insert_booking_history(cursor, booking_id, 'confirmed', 'cancelled', user_id, user_role, reason or 'Cancelled')
            _release_booking_date(cursor, booking['venue_id'], booking['event_date'], booking_id)

            actor_label = 'Customer' if is_customer else ('Venue owner' if is_owner else 'Administrator')
            msg = f"{actor_label} cancelled the booking for {booking['venue_name']} on {booking['event_date']}.{(' Reason: ' + reason) if reason else ''}"
            targets = {booking['customer_id'], booking['venue_owner_id']}
            targets.discard(user_id)
            for target_id in targets:
                cursor.execute(
                    "INSERT INTO notifications (user_id, title, message, is_read) VALUES (%s, %s, %s, FALSE)",
                    (target_id, "Booking Cancelled", msg)
                )
            cursor.execute(
                "INSERT INTO notifications (user_id, title, message, is_read) VALUES (%s, %s, %s, FALSE)",
                (user_id, "Booking Cancelled", f"Booking #{booking_id} for {booking['venue_name']} on {booking['event_date']} was cancelled.")
            )

        connection.commit()
        return jsonify({"status": "success", "message": "Booking cancelled successfully", "data": {"id": booking_id, "status": "cancelled"}}), 200
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({"status": "error", "message": "An error occurred while cancelling the booking"}), 500
    finally:
        if connection:
            connection.close()


@bookings_bp.route('/bookings/<int:booking_id>/complete', methods=['POST'])
def complete_booking(booking_id):
    """Mark booking as completed (venue owner/admin)."""
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')
    connection = None
    try:
        connection = get_db_connection()
        connection.autocommit(False)
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT b.id, b.customer_id, b.venue_id, b.status,
                       DATE_FORMAT(b.event_date, '%%Y-%%m-%%d') AS event_date,
                       v.owner_id AS venue_owner_id, v.name AS venue_name
                FROM bookings b
                JOIN venues v ON b.venue_id = v.id
                WHERE b.id = %s
                FOR UPDATE
                """,
                (booking_id,)
            )
            booking = cursor.fetchone()
            if not booking:
                connection.rollback()
                return jsonify({"status": "error", "message": "Booking not found"}), 404

            is_owner = (user_role == 'venue_owner' and booking['venue_owner_id'] == user_id)
            is_admin = (user_role == 'admin')
            if not (is_owner or is_admin):
                connection.rollback()
                return jsonify({"status": "error", "message": "Access denied. Only the venue owner or admin can complete this booking."}), 403

            if booking['status'] == 'completed':
                connection.rollback()
                return jsonify({"status": "success", "message": "Booking is already completed.", "data": {"id": booking_id, "status": "completed"}}), 200
            if booking['status'] == 'cancelled':
                connection.rollback()
                return jsonify({"status": "error", "message": "Cancelled bookings cannot be completed."}), 400
            if booking['status'] != 'confirmed':
                connection.rollback()
                return jsonify({"status": "error", "message": f"Cannot complete booking with status '{booking['status']}'."}), 400

            cursor.execute(
                "UPDATE bookings SET status='completed', completed_at=NOW() WHERE id=%s AND status='confirmed'",
                (booking_id,)
            )
            if cursor.rowcount != 1:
                connection.rollback()
                return jsonify({"status": "error", "message": "Booking state changed. Please refresh and try again."}), 409

            _insert_booking_history(cursor, booking_id, 'confirmed', 'completed', user_id, user_role, 'Marked as completed')
            cursor.execute(
                "INSERT INTO notifications (user_id, title, message, is_read) VALUES (%s,%s,%s,FALSE)",
                (booking['customer_id'], "Booking Completed", f"Your booking for {booking['venue_name']} on {booking['event_date']} was marked as completed. You can now leave a review.")
            )
            if booking['venue_owner_id'] != user_id:
                cursor.execute(
                    "INSERT INTO notifications (user_id, title, message, is_read) VALUES (%s,%s,%s,FALSE)",
                    (booking['venue_owner_id'], "Booking Completed", f"Booking #{booking_id} for {booking['venue_name']} on {booking['event_date']} was marked as completed.")
                )

        connection.commit()
        return jsonify({"status": "success", "message": "Booking marked as completed", "data": {"id": booking_id, "status": "completed"}}), 200
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({"status": "error", "message": "An error occurred while completing the booking"}), 500
    finally:
        if connection:
            connection.close()


@bookings_bp.route('/bookings', methods=['GET'])
def get_all_bookings_admin():
    """
    Get All Platform Bookings Endpoint (Admin Only)
    GET /api/bookings
    """
    # 1. Authenticate user via JWT token
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_role = payload.get('role')

    # 2. Authorize role: Only 'admin' can view all platform bookings
    if user_role != 'admin':
        return jsonify({
            "status": "error",
            "message": "Access denied. Only administrators can view all platform bookings."
        }), 403

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 3. Fetch all bookings joined with customer and venue details
            sql = """
                SELECT b.id, b.quotation_id, b.customer_id,
                       u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                       b.venue_id, v.name AS venue_name, v.city AS venue_city,
                       DATE_FORMAT(b.event_date, '%%Y-%%m-%%d') AS event_date,
                       b.guest_count, b.total_amount, b.advance_paid, b.status,
                       DATE_FORMAT(b.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
                       DATE_FORMAT(b.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
                FROM bookings b
                JOIN users u ON b.customer_id = u.id
                JOIN venues v ON b.venue_id = v.id
                ORDER BY b.created_at DESC, b.id DESC
            """
            cursor.execute(sql)
            bookings = cursor.fetchall()

            # Ensure numeric Decimal fields are converted to float
            for booking in bookings:
                booking['total_amount'] = float(booking['total_amount'])
                booking['advance_paid'] = float(booking['advance_paid'])

        return jsonify({
            "status": "success",
            "data": bookings
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching all platform bookings"
        }), 500
    finally:
        if connection:
            connection.close()


