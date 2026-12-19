import bcrypt
import re
from flask import Blueprint, request, jsonify
from app.database import get_db_connection
from app.auth_utils import generate_jwt_token

# Create authentication Blueprint
auth_bp = Blueprint('auth', __name__)

EMAIL_RE = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
# Accept local 10-digit numbers and common Rwanda/international formats (+2507..., 07...).
PHONE_RE = re.compile(r'^(\+?[1-9]\d{7,14}|0\d{9})$')


def _normalize_phone(value):
    if value is None:
        return ''
    phone = str(value).strip()
    # allow spaces/dashes in input but normalize for storage/validation
    phone = re.sub(r'[\s\-()]', '', phone)
    return phone


def _iso(value):
    return value.isoformat() if hasattr(value, 'isoformat') else value


@auth_bp.route('/register', methods=['POST'])
def register():
    """
    User Registration Endpoint
    POST /api/auth/register
    """
    # 1. Parse JSON payload
    data = request.get_json()
    if not data:
        return jsonify({
            "status": "error",
            "message": "Request body must be valid JSON"
        }), 400

    full_name = data.get('full_name', '').strip() if data.get('full_name') else ''
    email = data.get('email', '').strip().lower() if data.get('email') else ''
    phone = _normalize_phone(data.get('phone'))
    password = data.get('password', '')
    role = data.get('role', 'customer').strip().lower() if data.get('role') else 'customer'

    # 2. Required fields validation
    if not full_name or not email or not phone or not password:
        return jsonify({
            "status": "error",
            "message": "Full name, email, phone number, and password are required."
        }), 400

    if len(full_name) < 2 or len(full_name) > 100:
        return jsonify({
            "status": "error",
            "message": "Full name must be between 2 and 100 characters."
        }), 400

    if not EMAIL_RE.match(email) or len(email) > 100:
        return jsonify({
            "status": "error",
            "message": "Please enter a valid email address."
        }), 400

    if not PHONE_RE.match(phone):
        return jsonify({
            "status": "error",
            "message": "Please enter a valid phone number (for example 0788123456 or +250788123456)."
        }), 400

    if len(password) < 8:
        return jsonify({
            "status": "error",
            "message": "Password must be at least 8 characters long."
        }), 400

    if len(password) > 128:
        return jsonify({
            "status": "error",
            "message": "Password is too long."
        }), 400

    # 3. Role validation. Venue-owner access is administrator-controlled:
    # public registration may only create customer accounts. Owners join via
    # an application reviewed by an administrator or an admin invitation.
    if role != 'customer':
        return jsonify({
            "status": "error",
            "message": "Public registration is only available to customers. Venue owners must submit an application for administrator approval or use an administrator invitation."
        }), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 4. Check if email already exists
            check_sql = "SELECT id FROM users WHERE email = %s"
            cursor.execute(check_sql, (email,))
            existing_user = cursor.fetchone()

            if existing_user:
                return jsonify({
                    "status": "error",
                    "message": "This email is already registered. Please log in or use a different email address."
                }), 409

            # 5. Hash the password using bcrypt
            salt = bcrypt.gensalt()
            password_hash = bcrypt.hashpw(password.encode('utf-8'), salt).decode('utf-8')

            # 6. Insert new user into database using parameterized query
            insert_sql = """
                INSERT INTO users (full_name, email, phone, password_hash, role, status)
                VALUES (%s, %s, %s, %s, %s, 'active')
            """
            from app.database import insert_returning_id
            new_user_id = insert_returning_id(cursor, insert_sql, (full_name, email, phone, password_hash, role))

        # 7. Return success response (without sensitive data)
        return jsonify({
            "status": "success",
            "message": "Account created successfully. You can now sign in.",
            "data": {
                "id": new_user_id,
                "full_name": full_name,
                "email": email,
                "phone": phone,
                "role": role
            }
        }), 201

    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred during registration. Please try again."
        }), 500
    finally:
        if connection:
            connection.close()


@auth_bp.route('/login', methods=['POST'])
def login():
    """
    User Login & JWT Generation Endpoint
    POST /api/auth/login
    """
    # 1. Parse JSON payload
    data = request.get_json()
    if not data:
        return jsonify({
            "status": "error",
            "message": "Request body must be valid JSON"
        }), 400

    email = data.get('email', '').strip().lower() if data.get('email') else ''
    password = data.get('password', '')

    # 2. Required input validation
    if not email or not password:
        return jsonify({
            "status": "error",
            "message": "Email and password are required"
        }), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 3. Find user by email. Onboarding columns are optional until the
            # additive migration has been applied to an existing database.
            from app.database import get_db_engine
            if get_db_engine() == 'postgresql':
                cursor.execute("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='onboarding_status'")
            else:
                cursor.execute("SHOW COLUMNS FROM users LIKE 'onboarding_status'")
            onboarding_supported = cursor.fetchone() is not None
            columns = "id, full_name, email, phone, password_hash, role, status"
            if onboarding_supported:
                columns += ", onboarding_status, approved_by, approved_at, email_verified_at"
            sql = f"SELECT {columns} FROM users WHERE email = %s"
            cursor.execute(sql, (email,))
            user = cursor.fetchone()

            # 4. Check if user exists
            if not user:
                return jsonify({
                    "status": "error",
                    "message": "Invalid email or password"
                }), 401

            # 5. Verify submitted password against stored bcrypt hash
            stored_hash = user['password_hash'].encode('utf-8')
            if not bcrypt.checkpw(password.encode('utf-8'), stored_hash):
                return jsonify({
                    "status": "error",
                    "message": "Invalid email or password"
                }), 401

            # 6. Check user status and (for owners) administrator approval state
            onboarding_status = user.get('onboarding_status') if onboarding_supported else None
            owner_status_messages = {
                'application_pending': 'Your venue-owner application is still pending administrator review.',
                'approved': 'Your venue-owner application is approved. Complete activation using the invitation link sent by the administrator.',
                'rejected': 'Your venue-owner application was not approved. Please contact support.',
                'invitation_pending': 'Your venue-owner invitation is pending activation.',
                'suspended': 'This venue-owner account has been suspended. Please contact support.',
                'access_revoked': 'Venue-owner access has been revoked. Please contact support.',
            }
            if user['status'] != 'active' or (
                user['role'] == 'venue_owner' and onboarding_supported and onboarding_status != 'active'
            ):
                message = owner_status_messages.get(
                    onboarding_status,
                    f"Account is {user['status']}. Please contact support."
                )
                return jsonify({
                    "status": "error",
                    "message": message
                }), 403

            # 7. Generate JWT Token (valid for 24 hours)
            token = generate_jwt_token(
                user_id=user['id'],
                email=user['email'],
                role=user['role']
            )

        # 8. Return success response with JWT token & user info (excluding password hash)
        return jsonify({
            "status": "success",
            "message": "Login successful",
            "token": token,
            "user": {
                "id": user['id'],
                "full_name": user['full_name'],
                "email": user['email'],
                "phone": user['phone'],
                "role": user['role'],
                "onboarding_status": onboarding_status,
                "approved_at": _iso(user.get('approved_at')) if onboarding_supported else None,
                "email_verified_at": _iso(user.get('email_verified_at')) if onboarding_supported else None
            }
        }), 200

    except RuntimeError as rerr:
        # Fails explicitly if JWT_SECRET_KEY is missing or empty
        return jsonify({
            "status": "error",
            "message": str(rerr)
        }), 500
    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred during login. Please try again."
        }), 500
    finally:
        if connection:
            connection.close()
