import os
import datetime
import jwt
from dotenv import load_dotenv

# Ensure environment variables are loaded from backend/.env
env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
load_dotenv(dotenv_path=env_path)


def get_jwt_secret():
    """
    Retrieves the JWT secret key from environment variables.
    Fails explicitly if the secret key is missing or empty.
    """
    secret = os.getenv('JWT_SECRET_KEY')
    if not secret or not secret.strip():
        raise RuntimeError("JWT_SECRET_KEY environment variable is missing or empty. Please set JWT_SECRET_KEY in backend/.env")
    return secret.strip()


def generate_jwt_token(user_id, email, role, expires_in_hours=24):
    """
    Generates a signed JWT token containing user details and expiration timestamp.
    """
    secret = get_jwt_secret()
    now = datetime.datetime.now(datetime.timezone.utc)
    payload = {
        'user_id': user_id,
        'email': email,
        'role': role,
        'iat': now,
        'exp': now + datetime.timedelta(hours=expires_in_hours)
    }
    # PyJWT 2.x returns string
    token = jwt.encode(payload, secret, algorithm='HS256')
    return token


def decode_jwt_token(token):
    """
    Decodes and validates a JWT token.
    Returns (payload, None) on success or (None, error_message) on failure.
    """
    try:
        secret = get_jwt_secret()
        payload = jwt.decode(token, secret, algorithms=['HS256'])
        return payload, None
    except jwt.ExpiredSignatureError:
        return None, "Token has expired"
    except jwt.InvalidTokenError:
        return None, "Invalid or corrupted token"
    except Exception as e:
        return None, str(e)


def verify_request_token(request):
    """
    Helper function to extract and verify the JWT token from the HTTP Authorization header.

    In addition to signature/expiry validation, the account is checked against the
    database so that suspension/deactivation (or a role change) takes effect
    immediately instead of waiting for the token to expire.

    Expects header format: Authorization: Bearer <token>
    Returns:
        (payload, None) on success
        (None, (error_json, status_code)) on failure
    """
    auth_header = request.headers.get('Authorization')
    if not auth_header:
        return None, ({
            "status": "error",
            "message": "Authorization header is missing"
        }, 401)

    parts = auth_header.split()
    if len(parts) != 2 or parts[0].lower() != 'bearer':
        return None, ({
            "status": "error",
            "message": "Invalid Authorization header format. Expected 'Bearer <token>'"
        }, 401)

    token = parts[1]
    payload, error = decode_jwt_token(token)
    if error:
        return None, ({
            "status": "error",
            "message": f"Authentication failed: {error}"
        }, 401)

    user_id = payload.get('user_id')
    token_role = payload.get('role')
    if not isinstance(user_id, int) or user_id <= 0 or not token_role:
        return None, ({
            "status": "error",
            "message": "Authentication failed: invalid token payload"
        }, 401)

    connection = None
    account_onboarding_supported = False
    try:
        # Imported lazily to keep auth_utils importable without an active DB.
        from app.database import get_db_connection
        connection = get_db_connection()
        db_engine = os.getenv('DB_ENGINE', 'mysql').lower()
        with connection.cursor() as cursor:
            # Keep unmigrated databases usable for ordinary customers. Once the
            # owner-onboarding migration is present, owner requests are checked
            # against the live approval/activation state on every request.
            if db_engine == 'postgresql':
                # PostgreSQL: use information_schema.columns
                cursor.execute(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_name=%s AND column_name=%s",
                    ('users', 'onboarding_status')
                )
                account_onboarding_supported = cursor.fetchone() is not None
            else:
                # MySQL: use SHOW COLUMNS
                cursor.execute("SHOW COLUMNS FROM users LIKE 'onboarding_status'")
                account_onboarding_supported = cursor.fetchone() is not None

            columns = "id, role, status"
            if account_onboarding_supported:
                if db_engine == 'postgresql':
                    columns += ", onboarding_status, approved_by, approved_at, email_verified_at"
                else:
                    columns += ", onboarding_status, approved_by, approved_at, email_verified_at"
            cursor.execute(f"SELECT {columns} FROM users WHERE id = %s", (user_id,))
            account = cursor.fetchone()
    except Exception:
        return None, ({
            "status": "error",
            "message": "Unable to verify account status. Please try again."
        }, 503)
    finally:
        if connection:
            connection.close()

    if not account:
        return None, ({
            "status": "error",
            "message": "Authentication failed: account no longer exists"
        }, 401)

    if account['status'] != 'active':
        return None, ({
            "status": "error",
            "message": f"Account is {account['status']}. Please contact support."
        }, 403)

    if account['role'] != token_role:
        return None, ({
            "status": "error",
            "message": "Account role has changed. Please sign in again."
        }, 403)

    if account['role'] == 'venue_owner' and account_onboarding_supported:
        onboarding_status = account.get('onboarding_status')
        is_activated = (
            onboarding_status == 'active'
            and account.get('approved_by') is not None
            and account.get('approved_at') is not None
        )
        if not is_activated:
            return None, ({
                "status": "error",
                "message": "Venue owner account is not approved and activated. Please contact support."
            }, 403)

    return payload, None
