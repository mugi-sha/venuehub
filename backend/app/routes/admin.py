from flask import Blueprint, request, jsonify
from app.database import get_db_connection
from app.auth_utils import verify_request_token
import hashlib
import secrets
import datetime
import json

# Create admin Blueprint
admin_bp = Blueprint('admin', __name__)


def _hash_invite_token(token: str) -> str:
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def _ensure_admin_invite_tables(cursor):
    from app.database import get_db_engine
    if get_db_engine() == 'postgresql':
        return  # Neon schema already applied via migrations

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS admin_invitations (
            id INT AUTO_INCREMENT PRIMARY KEY,
            invited_email VARCHAR(100) NOT NULL,
            full_name VARCHAR(100) NOT NULL,
            token_hash CHAR(64) NOT NULL,
            invited_by INT NULL,
            status ENUM('pending', 'used', 'revoked', 'expired') NOT NULL DEFAULT 'pending',
            expires_at DATETIME NOT NULL,
            used_at DATETIME NULL,
            used_by_user_id INT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_admin_invitation_token_hash (token_hash),
            INDEX idx_admin_invitation_email_status (invited_email, status),
            INDEX idx_admin_invitation_status_expiry (status, expires_at),
            CONSTRAINT fk_admin_invitation_invited_by FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL,
            CONSTRAINT fk_admin_invitation_used_by FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS admin_audit_logs (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            actor_user_id INT NULL,
            action VARCHAR(100) NOT NULL,
            target_type VARCHAR(50) NULL,
            target_id VARCHAR(100) NULL,
            metadata_json JSON NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_admin_audit_actor (actor_user_id, created_at),
            INDEX idx_admin_audit_action (action, created_at),
            CONSTRAINT fk_admin_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)


def _audit(cursor, actor_user_id, action, target_type=None, target_id=None, metadata=None):
    cursor.execute(
        '''INSERT INTO admin_audit_logs (actor_user_id, action, target_type, target_id, metadata_json)
           VALUES (%s, %s, %s, %s, %s)''',
        (actor_user_id, action, target_type, str(target_id) if target_id is not None else None,
         json.dumps(metadata) if metadata is not None else None)
    )


def _expire_old_invitations(cursor):
    cursor.execute(
        "UPDATE admin_invitations SET status='expired' WHERE status='pending' AND expires_at < NOW()"
    )



def verify_admin_access():
    """
    Helper to verify JWT token and ensure the requesting user has the 'admin' role.
    Returns (payload, None, 200) on success or (None, response_json, status_code) on error.
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return None, jsonify(auth_error[0]), auth_error[1]
    
    if payload.get('role') != 'admin':
        return None, jsonify({
            "status": "error",
            "message": "Access denied. Administrator privileges required."
        }), 403

    return payload, None, 200


@admin_bp.route('/stats', methods=['GET'])
def get_dashboard_stats():
    """
    Get Overview Aggregate Dashboard Statistics Endpoint (Admin Only)
    GET /api/admin/stats
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 1. Total users
            cursor.execute("SELECT COUNT(*) AS total FROM users")
            total_users = cursor.fetchone()['total']

            # 2. Total venues
            cursor.execute("SELECT COUNT(*) AS total FROM venues")
            total_venues = cursor.fetchone()['total']

            # 3. Pending venue approvals
            cursor.execute("SELECT COUNT(*) AS total FROM venues WHERE status = 'pending'")
            pending_venues = cursor.fetchone()['total']

            # 4. Total bookings
            cursor.execute("SELECT COUNT(*) AS total FROM bookings")
            total_bookings = cursor.fetchone()['total']

            # 5. Total quotations
            cursor.execute("SELECT COUNT(*) AS total FROM quotations")
            total_quotations = cursor.fetchone()['total']

            # 6. Total reviews
            cursor.execute("SELECT COUNT(*) AS total FROM reviews")
            total_reviews = cursor.fetchone()['total']

        return jsonify({
            "status": "success",
            "data": {
                "total_users": total_users,
                "total_venues": total_venues,
                "pending_venues": pending_venues,
                "total_bookings": total_bookings,
                "total_quotations": total_quotations,
                "total_reviews": total_reviews
            }
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching admin stats",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/venues', methods=['GET'])
def get_all_venues_admin():
    """
    Get All Venues Endpoint Across All Owners & Statuses (Admin Only)
    GET /api/admin/venues
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            sql = """
                SELECT v.id, v.owner_id, u.full_name AS owner_name, u.email AS owner_email,
                       v.name, v.description, v.address, v.city, v.state, v.pincode,
                       v.capacity_min, v.capacity_max, v.base_price, v.status, v.is_active,
                       DATE_FORMAT(v.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
                FROM venues v
                LEFT JOIN users u ON v.owner_id = u.id
                ORDER BY v.created_at DESC, v.id DESC
            """
            cursor.execute(sql)
            venues = cursor.fetchall()

            for venue in venues:
                if venue.get('base_price') is not None:
                    venue['base_price'] = float(venue['base_price'])

        return jsonify({
            "status": "success",
            "data": venues
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching admin venues",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/venues/<int:venue_id>/status', methods=['PUT'])
def update_venue_approval_status(venue_id):
    """
    Approve/Reject/Pending Venue Status Endpoint (Admin Only)
    PUT /api/admin/venues/<venue_id>/status
    Payload: { "status": "approved" | "rejected" | "pending" }
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    data = request.get_json()
    if not data or 'status' not in data:
        return jsonify({
            "status": "error",
            "message": "status field is required"
        }), 400

    new_status = str(data.get('status')).strip().lower()
    allowed_statuses = ['approved', 'rejected', 'pending']
    if new_status not in allowed_statuses:
        return jsonify({
            "status": "error",
            "message": f"Invalid status. Allowed values are: {', '.join(allowed_statuses)}"
        }), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # Verify venue exists
            cursor.execute("SELECT id, name, status, is_active FROM venues WHERE id = %s", (venue_id,))
            venue = cursor.fetchone()
            if not venue:
                return jsonify({
                    "status": "error",
                    "message": "Venue not found"
                }), 404

            # Update status column only
            cursor.execute("UPDATE venues SET status = %s WHERE id = %s", (new_status, venue_id))

        return jsonify({
            "status": "success",
            "message": f"Venue #{venue_id} ('{venue['name']}') status updated to '{new_status}'",
            "data": {
                "id": venue_id,
                "status": new_status,
                "is_active": venue['is_active']
            }
        }), 200

    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while updating venue status",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/venues/<int:venue_id>/active', methods=['PUT'])
def update_venue_active_toggle(venue_id):
    """
    Activate/Deactivate Venue Active Flag Endpoint (Admin Only)
    PUT /api/admin/venues/<venue_id>/active
    Payload: { "is_active": boolean }
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    data = request.get_json()
    if not data or 'is_active' not in data:
        return jsonify({
            "status": "error",
            "message": "is_active boolean is required"
        }), 400

    is_active = bool(data.get('is_active'))

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, name, status FROM venues WHERE id = %s", (venue_id,))
            venue = cursor.fetchone()
            if not venue:
                return jsonify({
                    "status": "error",
                    "message": "Venue not found"
                }), 404

            cursor.execute("UPDATE venues SET is_active = %s WHERE id = %s", (is_active, venue_id))

        return jsonify({
            "status": "success",
            "message": f"Venue #{venue_id} ('{venue['name']}') marked as {'active' if is_active else 'inactive'}",
            "data": {
                "id": venue_id,
                "status": venue['status'],
                "is_active": is_active
            }
        }), 200

    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while updating venue active state",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/users', methods=['GET'])
def get_all_users_admin():
    """
    Get All Platform Users Endpoint (Admin Only)
    GET /api/admin/users
    Explicitly excludes password_hash and secrets.
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            from app.database import get_db_engine
            if get_db_engine() == 'postgresql':
                cursor.execute("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='onboarding_status'")
            else:
                cursor.execute("SHOW COLUMNS FROM users LIKE 'onboarding_status'")
            has_onboarding_status = cursor.fetchone() is not None
            columns = "id, full_name, email, phone, role, status"
            if has_onboarding_status:
                columns += ", onboarding_status"
            sql = f"""
                SELECT {columns},
                       DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
                FROM users
                ORDER BY created_at DESC, id DESC
            """
            cursor.execute(sql)
            users = cursor.fetchall()

        return jsonify({
            "status": "success",
            "data": users
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching users",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/users/<int:user_id>/status', methods=['PUT'])
def update_user_status(user_id):
    """
    Activate/Deactivate User Account Endpoint (Admin Only)
    PUT /api/admin/users/<user_id>/status
    Payload: { "status": "active" | "inactive" }
    Prevents admin from deactivating their own account. Venue-owner accounts
    must use /api/admin/owners/<user_id>/suspend|reactivate|revoke so that
    onboarding_status and the administrative audit trail stay consistent.
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    current_admin_id = payload.get('user_id')
    if current_admin_id == user_id:
        return jsonify({
            "status": "error",
            "message": "Security error: You cannot change the status of your own admin account."
        }), 400

    data = request.get_json()
    if not data or 'status' not in data:
        return jsonify({
            "status": "error",
            "message": "status field is required"
        }), 400

    new_status = str(data.get('status')).strip().lower()
    if new_status not in ('active', 'inactive'):
        return jsonify({
            "status": "error",
            "message": "Invalid status. Allowed values are 'active' or 'inactive'."
        }), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_admin_invite_tables(cursor)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, full_name, role, status FROM users WHERE id = %s FOR UPDATE",
                (user_id,)
            )
            target_user = cursor.fetchone()
            if not target_user:
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": "User not found"
                }), 404

            if target_user['role'] == 'venue_owner':
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": (
                        "Venue-owner access must be changed from Owner Access so suspension, "
                        "reactivation and revocation are recorded consistently."
                    )
                }), 409

            previous_status = target_user['status']
            if previous_status != new_status:
                cursor.execute("UPDATE users SET status = %s WHERE id = %s", (new_status, user_id))
                now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
                _audit(
                    cursor,
                    current_admin_id,
                    'user_status_changed',
                    'user',
                    user_id,
                    {
                        'previous_status': previous_status,
                        'new_status': new_status,
                        'timestamp': now.isoformat(),
                    },
                )
        connection.commit()

        return jsonify({
            "status": "success",
            "message": f"User #{user_id} ('{target_user['full_name']}') status updated to '{new_status}'",
            "data": {
                "id": user_id,
                "status": new_status
            }
        }), 200

    except Exception:
        if connection:
            connection.rollback()
        return jsonify({
            "status": "error",
            "message": "An error occurred while updating user status"
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/bookings', methods=['GET'])
def get_all_bookings_admin_endpoint():
    """
    Get All Platform Bookings Endpoint (Admin Only)
    GET /api/admin/bookings
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            sql = """
                SELECT b.id, b.customer_id, cu.full_name AS customer_name, cu.email AS customer_email,
                       b.venue_id, v.name AS venue_name, b.quotation_id,
                       DATE_FORMAT(b.event_date, '%Y-%m-%d') AS event_date,
                       b.guest_count, b.total_amount, b.status,
                       DATE_FORMAT(b.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
                FROM bookings b
                LEFT JOIN users cu ON b.customer_id = cu.id
                LEFT JOIN venues v ON b.venue_id = v.id
                ORDER BY b.created_at DESC, b.id DESC
            """
            cursor.execute(sql)
            bookings = cursor.fetchall()

            for b in bookings:
                if b.get('total_amount') is not None:
                    b['total_amount'] = float(b['total_amount'])

        return jsonify({
            "status": "success",
            "data": bookings
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching admin bookings",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/quotations', methods=['GET'])
def get_all_quotations_admin_endpoint():
    """
    Get All Platform Quotation Requests Endpoint (Admin Only)
    GET /api/admin/quotations
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            sql = """
                SELECT q.id, q.customer_id, cu.full_name AS customer_name, cu.email AS customer_email,
                       q.venue_id, v.name AS venue_name,
                       q.event_type_id, et.name AS event_type_name,
                       DATE_FORMAT(q.event_date, '%Y-%m-%d') AS event_date,
                       q.guest_count, q.total_amount, q.status,
                       DATE_FORMAT(q.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
                FROM quotations q
                LEFT JOIN users cu ON q.customer_id = cu.id
                LEFT JOIN venues v ON q.venue_id = v.id
                LEFT JOIN event_types et ON q.event_type_id = et.id
                ORDER BY q.created_at DESC, q.id DESC
            """
            cursor.execute(sql)
            quotations = cursor.fetchall()

            for q in quotations:
                if q.get('total_amount') is not None:
                    q['total_amount'] = float(q['total_amount'])

        return jsonify({
            "status": "success",
            "data": quotations
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching admin quotations",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/reviews', methods=['GET'])
def get_all_reviews_admin_endpoint():
    """
    Get All Platform Reviews Endpoint (Admin Only)
    GET /api/admin/reviews
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            sql = """
                SELECT r.id, r.booking_id, r.venue_id, v.name AS venue_name,
                       r.customer_id, cu.full_name AS customer_name,
                       r.rating, r.comment,
                       DATE_FORMAT(r.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
                FROM reviews r
                LEFT JOIN users cu ON r.customer_id = cu.id
                LEFT JOIN venues v ON r.venue_id = v.id
                ORDER BY r.created_at DESC, r.id DESC
            """
            cursor.execute(sql)
            reviews = cursor.fetchall()

        return jsonify({
            "status": "success",
            "data": reviews
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching admin reviews",
            "details": str(e)
        }), 500
    finally:
        if connection:
            connection.close()


@admin_bp.route('/audit-logs', methods=['GET'])
def get_admin_audit_logs():
    """
    Admin audit trail visibility endpoint.
    GET /api/admin/audit-logs?action=&actor_user_id=&limit=50&offset=0
    """
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code

    try:
        limit = min(max(int(request.args.get('limit', 50)), 1), 200)
        offset = max(int(request.args.get('offset', 0)), 0)
    except (TypeError, ValueError):
        return jsonify({
            "status": "error",
            "message": "limit and offset must be integers"
        }), 400

    action = (request.args.get('action') or '').strip()[:100]
    actor_raw = request.args.get('actor_user_id')
    where = ["1 = 1"]
    params = []
    if action:
        where.append("a.action = %s")
        params.append(action)
    if actor_raw:
        try:
            actor_user_id = int(actor_raw)
        except (TypeError, ValueError):
            return jsonify({
                "status": "error",
                "message": "actor_user_id must be an integer"
            }), 400
        where.append("a.actor_user_id = %s")
        params.append(actor_user_id)

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_admin_invite_tables(cursor)
            cursor.execute(
                f"""
                SELECT a.id, a.actor_user_id, u.full_name AS actor_name, a.action,
                       a.target_type, a.target_id, a.metadata_json,
                       DATE_FORMAT(a.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at
                FROM admin_audit_logs a
                LEFT JOIN users u ON a.actor_user_id = u.id
                WHERE {' AND '.join(where)}
                ORDER BY a.id DESC
                LIMIT %s OFFSET %s
                """,
                params + [limit, offset]
            )
            rows = cursor.fetchall()
            for row in rows:
                raw_metadata = row.pop('metadata_json', None)
                if isinstance(raw_metadata, str):
                    try:
                        row['metadata'] = json.loads(raw_metadata)
                    except (TypeError, ValueError):
                        row['metadata'] = None
                else:
                    row['metadata'] = raw_metadata

        return jsonify({"status": "success", "data": rows}), 200
    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching admin audit logs"
        }), 500
    finally:
        if connection:
            connection.close()
