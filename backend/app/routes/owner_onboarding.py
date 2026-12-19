"""Administrator-controlled venue-owner onboarding and access management.

Public users can submit an application, but only an administrator can approve,
reject, invite, suspend, reactivate or revoke venue-owner access. All owner
requests are additionally gated by ``verify_request_token`` in auth_utils,
which re-checks the live approval/activation state on every request.
"""

import bcrypt
import datetime
import hashlib
import json
import re
import secrets

from flask import Blueprint, jsonify, request

from app.auth_utils import verify_request_token
from app.database import get_db_connection
from app.services.email_service import (
    build_owner_activation_link,
    send_owner_activation_email,
    smtp_configured,
)

owner_onboarding_bp = Blueprint('owner_onboarding', __name__)
admin_owner_bp = Blueprint('admin_owner_onboarding', __name__)

EMAIL_RE = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
PHONE_RE = re.compile(r'^(\+?[1-9]\d{7,14}|0\d{9})$')

OWNER_STATUSES = ('application_pending', 'approved', 'rejected',
                  'invitation_pending', 'active', 'suspended', 'access_revoked')
ACTIVE_OWNER_STATUSES = ('active',)


class WorkflowError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


def _normalize(value, max_length=None):
    text = str(value or '').strip()
    if max_length is not None and len(text) > max_length:
        raise WorkflowError(f'Field must be {max_length} characters or fewer.')
    return text


def _normalize_phone(value):
    phone = re.sub(r'[\s\-()]', '', str(value or '').strip())
    if not PHONE_RE.match(phone):
        raise WorkflowError('Please enter a valid phone number (for example 0788123456 or +250788123456).')
    return phone


def _utc_now():
    """Naive UTC datetime suitable for MySQL DATETIME columns."""
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


def _hash_password(password):
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')


def _hash_token(token):
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def _iso(value):
    return value.isoformat() if hasattr(value, 'isoformat') else value


def _ensure_schema(cursor):
    from app.database import get_db_engine
    if get_db_engine() == 'postgresql':
        return  # Neon schema already applied via migrations

    """Create additive owner-onboarding structures if an old DB has none."""
    # Detect database engine for SQL dialect compatibility
    import os
    db_engine = os.getenv('DB_ENGINE', 'mysql').lower()
    
    if db_engine == 'postgresql':
        # PostgreSQL: use information_schema.columns to check column existence
        cursor.execute(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_name='users' AND column_name='status'"
        )
        status_row = cursor.fetchone()
        if status_row and 'revoked' in str(status_row[1]).lower():
            # Column exists with revoked-compatible type; ensure CHECK constraint
            cursor.execute(
                "ALTER TABLE users ALTER COLUMN status TYPE VARCHAR(20) "
                "CHECK (status IN ('active', 'inactive', 'suspended', 'revoked'))"
            )
    else:
        # MySQL: use SHOW COLUMNS
        from app.database import get_db_engine
        if get_db_engine() == 'postgresql':
            cursor.execute("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='status'")
        else:
            cursor.execute("SHOW COLUMNS FROM users LIKE 'status'")
        status_row = cursor.fetchone()
        if status_row and 'revoked' not in str(status_row.get('Type', '')):
            cursor.execute(
                "ALTER TABLE users MODIFY COLUMN status "
                "ENUM('active', 'inactive', 'suspended', 'revoked') NOT NULL DEFAULT 'active'"
            )

    # Additive column definitions (MySQL/PostgreSQL compatible where possible)
    # For PostgreSQL, ENUM-like behavior is emulated with VARCHAR + CHECK constraints
    # applied at the application level; the DDL below works for MySQL but may need
    # adaptation for fresh PostgreSQL installs (see schema.sql for the converted schema).
    definitions = {
        'onboarding_status': "ALTER TABLE users ADD COLUMN onboarding_status ENUM('not_applicant','application_pending','approved','rejected','invitation_pending','active','suspended','access_revoked') NOT NULL DEFAULT 'not_applicant' AFTER status",
        'approved_by': 'ALTER TABLE users ADD COLUMN approved_by INT NULL AFTER onboarding_status',
        'approved_at': 'ALTER TABLE users ADD COLUMN approved_at DATETIME NULL AFTER approved_by',
        'owner_rejection_reason': 'ALTER TABLE users ADD COLUMN owner_rejection_reason VARCHAR(500) NULL AFTER approved_at',
        'email_verified_at': 'ALTER TABLE users ADD COLUMN email_verified_at DATETIME NULL AFTER owner_rejection_reason',
    }
    for column, ddl in definitions.items():
        if db_engine == 'postgresql':
            # PostgreSQL: check if column exists via information_schema before adding
            cursor.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name=%s AND column_name=%s",
                ('users', column)
            )
            if not cursor.fetchone():
                # For PostgreSQL, use VARCHAR with application-level ENUM validation
                # The actual ENUM type creation is handled by the converted schema.sql
                if column == 'onboarding_status':
                    cursor.execute(
                        "ALTER TABLE users ADD COLUMN onboarding_status VARCHAR(50) "
                        "NOT NULL DEFAULT 'not_applicant' AFTER approved_by"
                    )
                elif column == 'approved_by':
                    cursor.execute(
                        "ALTER TABLE users ADD COLUMN approved_by INT NULL "
                        "AFTER onboarding_status"
                    )
                elif column == 'approved_at':
                    cursor.execute(
                        "ALTER TABLE users ADD COLUMN approved_at TIMESTAMP NULL "
                        "AFTER approved_by"
                    )
                elif column == 'owner_rejection_reason':
                    cursor.execute(
                        "ALTER TABLE users ADD COLUMN owner_rejection_reason VARCHAR(500) NULL "
                        "AFTER approved_at"
                    )
                elif column == 'email_verified_at':
                    cursor.execute(
                        "ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMP NULL "
                        "AFTER owner_rejection_reason"
                    )
        else:
            # MySQL: original DDL
            from app.database import get_db_engine
            if get_db_engine() == 'postgresql':
                cursor.execute("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name=%s", (column,))
            else:
                cursor.execute("SHOW COLUMNS FROM users LIKE %s", (column,))
            if not cursor.fetchone():
                cursor.execute(ddl)

    if db_engine == 'postgresql':
        # PostgreSQL: use CREATE INDEX syntax
        cursor.execute(
            "SELECT index_name FROM pg_indexes "
            "WHERE tablename='users' AND indexname='idx_users_onboarding'"
        )
        if not cursor.fetchone():
            cursor.execute(
                "CREATE INDEX idx_users_onboarding ON users (role, onboarding_status)"
            )
    else:
        # MySQL: original SHOW INDEX + ADD INDEX
        cursor.execute("SHOW INDEX FROM users WHERE Key_name = 'idx_users_onboarding'")
        if not cursor.fetchall():
            cursor.execute("ALTER TABLE users ADD INDEX idx_users_onboarding (role, onboarding_status)")

    if db_engine == 'postgresql':
        # PostgreSQL: create admin_audit_logs using the converted schema (see docs)
        # The MySQL-specific ENGINE=InnoDB and AUTO_INCREMENT are handled differently
        # in PostgreSQL; the table is created via schema.sql migration.
        # Here we only ensure it exists if missing (idempotent check).
        cursor.execute(
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_name='admin_audit_logs' AND table_schema=%s",
            (connection.dbname if hasattr(connection, 'dbname') else 'public',)
        )
        if not cursor.fetchone():
            # For PostgreSQL, we create a simplified version; full schema from
            # docs/VENUEHUB_MYSQL_TO_NEON_MIGRATION.md should be applied manually
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS admin_audit_logs (
                    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                    actor_user_id BIGINT NULL,
                    action VARCHAR(100) NOT NULL,
                    target_type VARCHAR(50) NULL,
                    target_id VARCHAR(100) NULL,
                    metadata_json JSONB NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_admin_audit_actor (actor_user_id, created_at),
                    CONSTRAINT fk_admin_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
                )
            """)
    else:
        # MySQL: original CREATE TABLE IF NOT EXISTS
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
                CONSTRAINT fk_admin_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS owner_applications (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NULL,
            full_name VARCHAR(100) NOT NULL,
            email VARCHAR(100) NOT NULL,
            phone VARCHAR(20) NOT NULL,
            business_name VARCHAR(150) NOT NULL,
            business_registration_number VARCHAR(100) NULL,
            business_address VARCHAR(255) NOT NULL,
            city VARCHAR(100) NOT NULL,
            state VARCHAR(100) NULL,
            identity_document_type VARCHAR(50) NULL,
            identity_reference VARCHAR(50) NULL,
            message TEXT NULL,
            status ENUM('pending', 'approved', 'rejected', 'activated', 'revoked') NOT NULL DEFAULT 'pending',
            rejection_reason VARCHAR(500) NULL,
            reviewed_by INT NULL,
            reviewed_at DATETIME NULL,
            activated_at DATETIME NULL,
            activation_token_hash CHAR(64) NULL,
            activation_expires_at DATETIME NULL,
            activation_attempts INT NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_owner_application_user (user_id),
            INDEX idx_owner_application_email (email),
            INDEX idx_owner_application_status (status, created_at),
            INDEX idx_owner_application_token (activation_token_hash),
            CONSTRAINT fk_owner_application_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
            CONSTRAINT fk_owner_application_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS owner_application_history (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            application_id INT NULL,
            user_id INT NULL,
            actor_user_id INT NULL,
            previous_status VARCHAR(40) NULL,
            new_status VARCHAR(40) NOT NULL,
            reason VARCHAR(500) NULL,
            metadata_json JSON NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_owner_app_history_application (application_id, created_at),
            INDEX idx_owner_app_history_user (user_id, created_at),
            CONSTRAINT fk_owner_app_history_application FOREIGN KEY (application_id) REFERENCES owner_applications(id) ON DELETE CASCADE,
            CONSTRAINT fk_owner_app_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
            CONSTRAINT fk_owner_app_history_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)


def _audit(cursor, actor_user_id, action, target_type, target_id, metadata=None):
    cursor.execute(
        """INSERT INTO admin_audit_logs
           (actor_user_id, action, target_type, target_id, metadata_json)
           VALUES (%s, %s, %s, %s, %s)""",
        (actor_user_id, action, target_type, str(target_id) if target_id is not None else None,
         json.dumps(metadata) if metadata is not None else None),
    )


def _history(cursor, application_id, user_id, actor_user_id, previous_status,
             new_status, reason=None, metadata=None):
    cursor.execute(
        """INSERT INTO owner_application_history
           (application_id, user_id, actor_user_id, previous_status, new_status, reason, metadata_json)
           VALUES (%s, %s, %s, %s, %s, %s, %s)""",
        (application_id, user_id, actor_user_id, previous_status, new_status, reason,
         json.dumps(metadata) if metadata is not None else None),
    )


def _verify_admin():
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return None, (jsonify(auth_error[0]), auth_error[1])
    if payload.get('role') != 'admin':
        return None, (jsonify({
            'status': 'error',
            'message': 'Access denied. Administrator privileges required.'
        }), 403)
    return payload, None


def _issue_activation_token():
    raw_token = secrets.token_urlsafe(32)
    expires_at = _utc_now() + datetime.timedelta(hours=48)
    return raw_token, _hash_token(raw_token), expires_at


def _send_or_link(full_name, email, raw_token, expires_at):
    link = build_owner_activation_link(raw_token)
    email_sent = False
    email_error = None
    if smtp_configured():
        try:
            email_sent, email_error = send_owner_activation_email(
                to_email=email,
                full_name=full_name,
                activation_link=link,
                expires_at=expires_at.strftime('%Y-%m-%d %H:%M:%S'),
            )
        except Exception:
            email_sent, email_error = False, 'Failed to send activation email.'
    else:
        email_error = 'SMTP is not configured. Share the activation link securely.'
    return link, email_sent, email_error


def _serialize_application(row):
    if not row:
        return row
    result = dict(row)
    # Token hashes are credentials: never expose them through the API.
    result.pop('activation_token_hash', None)
    for key in ('reviewed_at', 'activated_at', 'activation_expires_at', 'created_at', 'updated_at'):
        result[key] = _iso(result.get(key))
    return result


def _require_application_fields(data):
    full_name = _normalize(data.get('full_name'), 100)
    email = _normalize(data.get('email'), 100).lower()
    phone = _normalize_phone(data.get('phone'))
    business_name = _normalize(data.get('business_name'), 150)
    business_address = _normalize(data.get('business_address'), 255)
    city = _normalize(data.get('city'), 100)

    if len(full_name) < 2:
        raise WorkflowError('Full name must be at least 2 characters.')
    if not EMAIL_RE.match(email):
        raise WorkflowError('Please enter a valid email address.')
    if not business_name or not business_address or not city:
        raise WorkflowError('Business name, address and city are required.')

    return {
        'full_name': full_name,
        'email': email,
        'phone': phone,
        'business_name': business_name,
        'business_registration_number': _normalize(data.get('business_registration_number'), 100) or None,
        'business_address': business_address,
        'city': city,
        'state': _normalize(data.get('state'), 100) or None,
        'identity_document_type': _normalize(data.get('identity_document_type'), 50) or None,
        'identity_reference': _normalize(data.get('identity_reference'), 50) or None,
        'message': _normalize(data.get('message'), 2000) or None,
    }


# ---------------------------------------------------------------------------
# Public: application submission and activation
# ---------------------------------------------------------------------------

@owner_onboarding_bp.route('', methods=['POST'])
@owner_onboarding_bp.route('/', methods=['POST'])
def submit_owner_application():
    """POST /api/owner-applications — public venue-owner application."""
    data = request.get_json() or {}
    fields = _require_application_fields(data)
    password = data.get('password', '')
    if len(password) < 8 or len(password) > 128:
        return jsonify({
            'status': 'error',
            'message': 'Password must be between 8 and 128 characters.'
        }), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, role, status FROM users WHERE email = %s FOR UPDATE",
                (fields['email'],)
            )
            existing_user = cursor.fetchone()
            if existing_user and existing_user['role'] == 'admin':
                raise WorkflowError('This email belongs to an administrator account.', 409)

            cursor.execute(
                """SELECT id, user_id, status FROM owner_applications
                   WHERE email = %s OR user_id = %s ORDER BY id DESC LIMIT 1 FOR UPDATE""",
                (fields['email'], existing_user['id'] if existing_user else -1)
            )
            existing_application = cursor.fetchone()
            if existing_application and existing_application['status'] in ('pending', 'approved', 'activated'):
                raise WorkflowError(
                    'An owner application is already pending or approved for this email. Please contact support.',
                    409,
                )

            actor_user_id = existing_user['id'] if existing_user else None
            if not existing_user:
                from app.database import insert_returning_id
                actor_user_id = insert_returning_id(cursor,
                    """INSERT INTO users
                       (role, full_name, email, phone, password_hash, status,
                        onboarding_status, email_verified_at)
                       VALUES ('venue_owner', %s, %s, %s, %s, 'inactive', 'application_pending', NULL)""",
                    (fields['full_name'], fields['email'], fields['phone'], _hash_password(password))
                )
            elif existing_user['role'] == 'venue_owner' and existing_user['status'] == 'active':
                raise WorkflowError('This email already belongs to an active venue owner.', 409)

            previous_status = existing_application['status'] if existing_application else None
            values = (
                actor_user_id,
                fields['full_name'], fields['email'], fields['phone'], fields['business_name'],
                fields['business_registration_number'], fields['business_address'], fields['city'],
                fields['state'], fields['identity_document_type'], fields['identity_reference'],
                fields['message'],
            )
            if existing_application:
                cursor.execute(
                    """UPDATE owner_applications SET
                       user_id=%s, full_name=%s, email=%s, phone=%s, business_name=%s,
                       business_registration_number=%s, business_address=%s, city=%s, state=%s,
                       identity_document_type=%s, identity_reference=%s, message=%s,
                       status='pending', rejection_reason=NULL, reviewed_by=NULL, reviewed_at=NULL,
                       activated_at=NULL, activation_token_hash=NULL, activation_expires_at=NULL,
                       activation_attempts=0
                       WHERE id=%s""",
                    values + (existing_application['id'],)
                )
                application_id = existing_application['id']
            else:
                from app.database import insert_returning_id
                application_id = insert_returning_id(cursor,
                    """INSERT INTO owner_applications
                       (user_id, full_name, email, phone, business_name,
                        business_registration_number, business_address, city, state,
                        identity_document_type, identity_reference, message, status)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending')""",
                    values
                )

            _history(cursor, application_id, actor_user_id, actor_user_id,
                     previous_status, 'pending', 'Application submitted')
            _audit(cursor, actor_user_id, 'owner_application_submitted',
                   'owner_application', application_id,
                   {'email': fields['email'], 'business_name': fields['business_name']})
        connection.commit()
        return jsonify({
            'status': 'success',
            'message': 'Application submitted. An administrator will review it before access is granted.',
            'data': {'id': application_id, 'status': 'pending'}
        }), 201
    except WorkflowError as exc:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': exc.message}), exc.status
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': 'Unable to submit owner application.'}), 500
    finally:
        if connection:
            connection.close()


@owner_onboarding_bp.route('/activate', methods=['POST'])
def activate_owner_account():
    """POST /api/owner-applications/activate — approve/invite activation token."""
    data = request.get_json() or {}
    raw_token = str(data.get('token') or '').strip()
    password = data.get('password', '')
    if not raw_token:
        return jsonify({'status': 'error', 'message': 'Activation token is required.'}), 400
    if len(password) < 8 or len(password) > 128:
        return jsonify({'status': 'error', 'message': 'Password must be between 8 and 128 characters.'}), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                """SELECT * FROM owner_applications
                   WHERE activation_token_hash = %s FOR UPDATE""",
                (_hash_token(raw_token),)
            )
            application = cursor.fetchone()
            if not application:
                raise WorkflowError('Invalid activation token.', 400)

            now = _utc_now()
            if application['status'] not in ('approved',):
                raise WorkflowError('This activation link is no longer valid.', 400)
            if application['activation_expires_at'] and application['activation_expires_at'] < now:
                raise WorkflowError('This activation link has expired. Ask an administrator to resend it.', 400)
            if application['activation_attempts'] >= 5:
                raise WorkflowError('Too many activation attempts. Ask an administrator to resend the link.', 400)
            if not application['user_id']:
                raise WorkflowError('Invalid activation record. Please contact support.', 400)

            password_hash = _hash_password(password)
            cursor.execute(
                """UPDATE users SET
                   role='venue_owner', status='active', onboarding_status='active',
                   password_hash=%s, email_verified_at=%s, owner_rejection_reason=NULL
                   WHERE id=%s""",
                (password_hash, now, application['user_id'])
            )
            cursor.execute(
                """UPDATE owner_applications SET
                   status='activated', activated_at=%s, activation_token_hash=NULL,
                   activation_expires_at=NULL
                   WHERE id=%s""",
                (now, application['id'])
            )
            _history(cursor, application['id'], application['user_id'], application['user_id'],
                     application['status'], 'activated', 'Owner completed account activation')
            _audit(cursor, application['user_id'], 'owner_activated',
                   'owner_application', application['id'],
                   {'user_id': application['user_id'], 'email': application['email']})
        connection.commit()
        return jsonify({
            'status': 'success',
            'message': 'Account activated. You can now sign in as a venue owner.'
        }), 200
    except WorkflowError as exc:
        if connection:
            connection.rollback()
        if exc.message == 'Invalid activation token.':
            return jsonify({'status': 'error', 'message': exc.message}), 400
        return jsonify({'status': 'error', 'message': exc.message}), exc.status
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': 'Unable to activate owner account.'}), 500
    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------------------------
# Administrator: applications
# ---------------------------------------------------------------------------

@admin_owner_bp.route('/owner-applications', methods=['GET'])
def admin_list_owner_applications():
    payload, error = _verify_admin()
    if error:
        return error

    status_filter = (request.args.get('status') or '').strip().lower()
    search = (request.args.get('search') or '').strip().lower()
    try:
        limit = min(max(int(request.args.get('limit', 50)), 1), 200)
        offset = max(int(request.args.get('offset', 0)), 0)
    except (TypeError, ValueError):
        return jsonify({'status': 'error', 'message': 'limit and offset must be integers'}), 400

    where = ['1 = 1']
    params = []
    if status_filter in ('pending', 'approved', 'rejected', 'activated', 'revoked'):
        where.append('a.status = %s')
        params.append(status_filter)
    if search:
        where.append("(LOWER(a.full_name) LIKE %s OR LOWER(a.email) LIKE %s OR LOWER(a.business_name) LIKE %s OR LOWER(a.city) LIKE %s)")
        like = f'%{search}%'
        params.extend([like, like, like, like])

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
            cursor.execute(
                f"""SELECT a.*, u.status AS account_status,
                    u.onboarding_status, u.approved_at, u.email_verified_at,
                    (SELECT COUNT(*) FROM venues v WHERE v.owner_id = a.user_id) AS venue_count
                    FROM owner_applications a
                    LEFT JOIN users u ON u.id = a.user_id
                    WHERE {' AND '.join(where)}
                    ORDER BY a.id DESC LIMIT %s OFFSET %s""",
                tuple(params + [limit, offset])
            )
            rows = [_serialize_application(row) for row in cursor.fetchall()]
            cursor.execute("SELECT COUNT(*) AS total FROM owner_applications")
            total = cursor.fetchone()['total']
        return jsonify({'status': 'success', 'data': rows, 'total': total}), 200
    except Exception:
        return jsonify({'status': 'error', 'message': 'Unable to load owner applications.'}), 500
    finally:
        if connection:
            connection.close()


@admin_owner_bp.route('/owner-applications/stats', methods=['GET'])
def admin_owner_application_stats():
    payload, error = _verify_admin()
    if error:
        return error
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
            cursor.execute("SELECT status, COUNT(*) AS total FROM owner_applications GROUP BY status")
            application_counts = {row['status']: row['total'] for row in cursor.fetchall()}
            cursor.execute(
                "SELECT onboarding_status, COUNT(*) AS total FROM users WHERE role = 'venue_owner' GROUP BY onboarding_status"
            )
            owner_counts = {row['onboarding_status']: row['total'] for row in cursor.fetchall()}
        return jsonify({
            'status': 'success',
            'data': {
                'total_applications': sum(application_counts.values()),
                'pending_applications': application_counts.get('pending', 0),
                'approved_applications': application_counts.get('approved', 0),
                'approved_owners': owner_counts.get('approved', 0) + owner_counts.get('active', 0),
                'active_owners': owner_counts.get('active', 0),
                'suspended_owners': owner_counts.get('suspended', 0),
                'rejected_applications': application_counts.get('rejected', 0),
                'revoked_accounts': owner_counts.get('access_revoked', 0),
            }
        }), 200
    except Exception:
        return jsonify({'status': 'error', 'message': 'Unable to load owner onboarding statistics.'}), 500
    finally:
        if connection:
            connection.close()


@admin_owner_bp.route('/owner-applications/<int:application_id>', methods=['GET'])
def admin_get_owner_application(application_id):
    payload, error = _verify_admin()
    if error:
        return error
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
            cursor.execute(
                """SELECT a.*, u.status AS account_status, u.onboarding_status,
                   u.approved_at, u.email_verified_at,
                   (SELECT COUNT(*) FROM venues v WHERE v.owner_id = a.user_id) AS venue_count
                   FROM owner_applications a LEFT JOIN users u ON u.id = a.user_id
                   WHERE a.id = %s""",
                (application_id,)
            )
            application = cursor.fetchone()
            if not application:
                return jsonify({'status': 'error', 'message': 'Owner application not found.'}), 404
            cursor.execute(
                """SELECT h.previous_status, h.new_status, h.reason, h.created_at,
                   u.full_name AS actor_name
                   FROM owner_application_history h
                   LEFT JOIN users u ON u.id = h.actor_user_id
                   WHERE h.application_id = %s ORDER BY h.id DESC""",
                (application_id,)
            )
            history = [{
                'previous_status': row['previous_status'],
                'new_status': row['new_status'],
                'reason': row['reason'],
                'created_at': _iso(row['created_at']),
                'actor_name': row['actor_name'],
            } for row in cursor.fetchall()]
        result = _serialize_application(application)
        result['history'] = history
        return jsonify({'status': 'success', 'data': result}), 200
    except Exception:
        return jsonify({'status': 'error', 'message': 'Unable to load owner application.'}), 500
    finally:
        if connection:
            connection.close()


def _admin_decision(application_id, decision, reason_required=False):
    payload, error = _verify_admin()
    if error:
        return error
    admin_id = payload.get('user_id')
    data = request.get_json() or {}
    reason = _normalize(data.get('reason'), 500)
    if reason_required and not reason:
        return jsonify({'status': 'error', 'message': 'A reason is required for this action.'}), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM owner_applications WHERE id = %s FOR UPDATE", (application_id,))
            application = cursor.fetchone()
            if not application:
                raise WorkflowError('Owner application not found.', 404)

            previous_status = application['status']
            now = _utc_now()
            if decision == 'approve':
                if previous_status != 'pending':
                    raise WorkflowError('Only pending applications can be approved.', 409)
                user_id = application['user_id']
                if not user_id:
                    raise WorkflowError('Application is not linked to an account.', 409)
                cursor.execute(
                    """UPDATE users SET role='venue_owner', status='inactive',
                       onboarding_status='approved', approved_by=%s, approved_at=%s,
                       owner_rejection_reason=NULL WHERE id=%s""",
                    (admin_id, now, user_id)
                )
                raw_token, token_hash, expires_at = _issue_activation_token()
                cursor.execute(
                    """UPDATE owner_applications SET status='approved', reviewed_by=%s,
                       reviewed_at=%s, rejection_reason=NULL, activation_token_hash=%s,
                       activation_expires_at=%s, activation_attempts=0 WHERE id=%s""",
                    (admin_id, now, token_hash, expires_at, application_id)
                )
                new_status = 'approved'
                cursor.execute(
                    "SELECT full_name, email FROM users WHERE id = %s", (user_id,)
                )
                owner = cursor.fetchone() or {'full_name': application['full_name'], 'email': application['email']}
                link, email_sent, email_error = _send_or_link(
                    owner['full_name'], owner['email'], raw_token, expires_at
                )
                response_data = {
                    'application_id': application_id,
                    'user_id': user_id,
                    'status': new_status,
                    'activation_token': raw_token,
                    'activation_link': link,
                    'email_sent': email_sent,
                    'email_error': email_error,
                }
            elif decision == 'reject':
                if previous_status not in ('pending', 'approved'):
                    raise WorkflowError('This application can no longer be rejected.', 409)
                cursor.execute(
                    """UPDATE owner_applications SET status='rejected', rejection_reason=%s,
                       reviewed_by=%s, reviewed_at=%s, activation_token_hash=NULL,
                       activation_expires_at=NULL WHERE id=%s""",
                    (reason, admin_id, now, application_id)
                )
                if application['user_id']:
                    cursor.execute(
                        """UPDATE users SET status='inactive', onboarding_status='rejected',
                           owner_rejection_reason=%s WHERE id=%s""",
                        (reason, application['user_id'])
                    )
                new_status = 'rejected'
                response_data = {
                    'application_id': application_id,
                    'user_id': application['user_id'],
                    'status': new_status,
                    'reason': reason,
                }
            else:
                raise WorkflowError('Unsupported decision.', 400)

            _history(cursor, application_id, application['user_id'], admin_id,
                     previous_status, new_status, reason,
                     {'decision': decision, 'actor_user_id': admin_id})
            _audit(cursor, admin_id, f'owner_application_{decision}',
                   'owner_application', application_id,
                   {
                       'owner_user_id': application['user_id'],
                       'email': application['email'],
                       'previous_status': previous_status,
                       'new_status': new_status,
                       'reason': reason or None,
                       'timestamp': now.isoformat(),
                   })
        connection.commit()
        return jsonify({
            'status': 'success',
            'message': f'Owner application {decision}d successfully.',
            'data': response_data
        }), 200
    except WorkflowError as exc:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': exc.message}), exc.status
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': 'Unable to process owner application.'}), 500
    finally:
        if connection:
            connection.close()


@admin_owner_bp.route('/owner-applications/<int:application_id>/approve', methods=['POST'])
def admin_approve_owner_application(application_id):
    return _admin_decision(application_id, 'approve')


@admin_owner_bp.route('/owner-applications/<int:application_id>/reject', methods=['POST'])
def admin_reject_owner_application(application_id):
    return _admin_decision(application_id, 'reject', reason_required=True)


@admin_owner_bp.route('/owner-applications/<int:application_id>/resend', methods=['POST'])
def admin_resend_owner_activation(application_id):
    payload, error = _verify_admin()
    if error:
        return error
    admin_id = payload.get('user_id')
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM owner_applications WHERE id = %s FOR UPDATE", (application_id,))
            application = cursor.fetchone()
            if not application:
                raise WorkflowError('Owner application not found.', 404)
            if application['status'] != 'approved':
                raise WorkflowError('Activation can only be resent for an approved application.', 409)
            raw_token, token_hash, expires_at = _issue_activation_token()
            cursor.execute(
                """UPDATE owner_applications SET activation_token_hash=%s,
                   activation_expires_at=%s, activation_attempts=0 WHERE id=%s""",
                (token_hash, expires_at, application_id)
            )
            link, email_sent, email_error = _send_or_link(
                application['full_name'], application['email'], raw_token, expires_at
            )
            _history(cursor, application_id, application['user_id'], admin_id,
                     application['status'], 'approved', 'Activation link resent')
            _audit(cursor, admin_id, 'owner_activation_resent',
                   'owner_application', application_id,
                   {'email': application['email'], 'timestamp': _utc_now().isoformat()})
        connection.commit()
        return jsonify({
            'status': 'success',
            'message': 'Activation link regenerated.',
            'data': {
                'activation_token': raw_token,
                'activation_link': link,
                'email_sent': email_sent,
                'email_error': email_error,
            }
        }), 200
    except WorkflowError as exc:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': exc.message}), exc.status
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': 'Unable to resend activation link.'}), 500
    finally:
        if connection:
            connection.close()


@admin_owner_bp.route('/owner-invitations', methods=['POST'])
def admin_invite_owner():
    """Administrator invites a pre-approved venue owner directly."""
    payload, error = _verify_admin()
    if error:
        return error
    admin_id = payload.get('user_id')
    data = request.get_json() or {}
    fields = _require_application_fields(data)

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, role FROM users WHERE email = %s FOR UPDATE", (fields['email'],))
            existing_user = cursor.fetchone()
            if existing_user and existing_user['role'] == 'admin':
                raise WorkflowError('This email belongs to an administrator account.', 409)

            cursor.execute("SELECT id, status FROM owner_applications WHERE email = %s FOR UPDATE", (fields['email'],))
            existing_application = cursor.fetchone()
            if existing_application and existing_application['status'] in ('pending', 'approved', 'activated'):
                raise WorkflowError('An active owner application already exists for this email.', 409)

            now = _utc_now()
            raw_token, token_hash, expires_at = _issue_activation_token()
            if existing_user:
                user_id = existing_user['id']
                cursor.execute(
                    """UPDATE users SET role='venue_owner', status='inactive',
                       onboarding_status='invitation_pending', approved_by=%s, approved_at=%s,
                       owner_rejection_reason=NULL WHERE id=%s""",
                    (admin_id, now, user_id)
                )
            else:
                from app.database import insert_returning_id
                user_id = insert_returning_id(cursor,
                    """INSERT INTO users
                       (role, full_name, email, phone, password_hash, status,
                        onboarding_status, approved_by, approved_at, email_verified_at)
                       VALUES ('venue_owner', %s, %s, %s, %s, 'inactive',
                               'invitation_pending', %s, %s, NULL)""",
                    (fields['full_name'], fields['email'], fields['phone'],
                     _hash_password(secrets.token_urlsafe(24)), admin_id, now)
                )

            values = (
                user_id, fields['full_name'], fields['email'], fields['phone'], fields['business_name'],
                fields['business_registration_number'], fields['business_address'], fields['city'],
                fields['state'], fields['identity_document_type'], fields['identity_reference'],
                fields['message'],
            )
            if existing_application:
                cursor.execute(
                    """UPDATE owner_applications SET user_id=%s, full_name=%s, email=%s,
                       phone=%s, business_name=%s, business_registration_number=%s,
                       business_address=%s, city=%s, state=%s, identity_document_type=%s,
                       identity_reference=%s, message=%s, status='approved',
                       rejection_reason=NULL, reviewed_by=%s, reviewed_at=%s,
                       activated_at=NULL, activation_token_hash=%s,
                       activation_expires_at=%s, activation_attempts=0 WHERE id=%s""",
                    values + (admin_id, now, token_hash, expires_at, existing_application['id'])
                )
                application_id = existing_application['id']
            else:
                from app.database import insert_returning_id
                application_id = insert_returning_id(cursor,
                    """INSERT INTO owner_applications
                       (user_id, full_name, email, phone, business_name,
                        business_registration_number, business_address, city, state,
                        identity_document_type, identity_reference, message, status,
                        reviewed_by, reviewed_at, activation_token_hash, activation_expires_at)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'approved',
                               %s, %s, %s, %s)""",
                    values + (admin_id, now, token_hash, expires_at)
                )

            _history(cursor, application_id, user_id, admin_id,
                     existing_application['status'] if existing_application else None,
                     'approved', 'Administrator-issued owner invitation')
            _audit(cursor, admin_id, 'owner_application_approved',
                   'owner_application', application_id,
                   {
                       'owner_user_id': user_id,
                       'email': fields['email'],
                       'previous_status': existing_application['status'] if existing_application else None,
                       'new_status': 'approved',
                       'reason': 'Administrator invitation',
                       'timestamp': now.isoformat(),
                   })
            link, email_sent, email_error = _send_or_link(
                fields['full_name'], fields['email'], raw_token, expires_at
            )
        connection.commit()
        return jsonify({
            'status': 'success',
            'message': 'Owner invitation created. The invitee must complete activation before managing venues.',
            'data': {
                'application_id': application_id,
                'user_id': user_id,
                'status': 'invitation_pending',
                'activation_token': raw_token,
                'activation_link': link,
                'email_sent': email_sent,
                'email_error': email_error,
            }
        }), 201
    except WorkflowError as exc:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': exc.message}), exc.status
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': 'Unable to create owner invitation.'}), 500
    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------------------------
# Administrator: live owner access management
# ---------------------------------------------------------------------------

def _change_owner_access(user_id, action, expected, new_account_status,
                         new_onboarding_status, reason_required=False):
    payload, error = _verify_admin()
    if error:
        return error
    admin_id = payload.get('user_id')
    data = request.get_json() or {}
    reason = _normalize(data.get('reason'), 500)
    if reason_required and not reason:
        return jsonify({'status': 'error', 'message': 'A reason is required for this action.'}), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                """SELECT id, full_name, email, role, status, onboarding_status
                   FROM users WHERE id = %s FOR UPDATE""",
                (user_id,)
            )
            owner = cursor.fetchone()
            if not owner or owner['role'] != 'venue_owner':
                raise WorkflowError('Venue owner not found.', 404)
            if expected and owner['onboarding_status'] not in expected:
                raise WorkflowError(
                    f'Cannot {action} an owner in status {owner["onboarding_status"]}.',
                    409,
                )

            previous_status = owner['onboarding_status']
            now = _utc_now()
            cursor.execute(
                """UPDATE users SET status=%s, onboarding_status=%s WHERE id=%s""",
                (new_account_status, new_onboarding_status, user_id)
            )
            if action == 'revoke':
                cursor.execute(
                    """UPDATE owner_applications SET status='revoked',
                       activation_token_hash=NULL, activation_expires_at=NULL
                       WHERE user_id=%s AND status IN ('approved','activated')""",
                    (user_id,)
                )

            cursor.execute(
                "SELECT id FROM owner_applications WHERE user_id = %s ORDER BY id DESC LIMIT 1",
                (user_id,)
            )
            application = cursor.fetchone()
            application_id = application['id'] if application else None
            _history(cursor, application_id, user_id, admin_id,
                     previous_status, new_onboarding_status, reason,
                     {'action': action, 'actor_user_id': admin_id})
            _audit(cursor, admin_id, f'owner_access_{action}',
                   'user', user_id,
                   {
                       'owner_user_id': user_id,
                       'email': owner['email'],
                       'previous_status': previous_status,
                       'new_status': new_onboarding_status,
                       'reason': reason or None,
                       'timestamp': now.isoformat(),
                   })
        connection.commit()
        return jsonify({
            'status': 'success',
            'message': f'Venue owner access {action}d successfully.',
            'data': {
                'user_id': user_id,
                'previous_status': previous_status,
                'status': new_onboarding_status,
                'account_status': new_account_status,
            }
        }), 200
    except WorkflowError as exc:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': exc.message}), exc.status
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({'status': 'error', 'message': 'Unable to change owner access.'}), 500
    finally:
        if connection:
            connection.close()


@admin_owner_bp.route('/owners/<int:user_id>/suspend', methods=['POST'])
def admin_suspend_owner(user_id):
    return _change_owner_access(
        user_id, 'suspend', ACTIVE_OWNER_STATUSES, 'suspended', 'suspended', reason_required=True
    )


@admin_owner_bp.route('/owners/<int:user_id>/reactivate', methods=['POST'])
def admin_reactivate_owner(user_id):
    return _change_owner_access(
        user_id, 'reactivate', ('suspended',), 'active', 'active', reason_required=True
    )


@admin_owner_bp.route('/owners/<int:user_id>/revoke', methods=['POST'])
def admin_revoke_owner(user_id):
    return _change_owner_access(
        user_id, 'revoke', ('active', 'suspended', 'approved', 'invitation_pending'),
        'inactive', 'access_revoked', reason_required=True
    )


@admin_owner_bp.route('/owners/<int:user_id>/venues', methods=['GET'])
def admin_owner_venues(user_id):
    payload, error = _verify_admin()
    if error:
        return error
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
            cursor.execute("SELECT id, role FROM users WHERE id = %s", (user_id,))
            user = cursor.fetchone()
            if not user or user['role'] != 'venue_owner':
                return jsonify({'status': 'error', 'message': 'Venue owner not found.'}), 404
            cursor.execute(
                """SELECT id, name, city, state, status, is_active, created_at
                   FROM venues WHERE owner_id = %s ORDER BY id DESC""",
                (user_id,)
            )
            rows = [{**row, 'created_at': _iso(row['created_at'])} for row in cursor.fetchall()]
        return jsonify({'status': 'success', 'data': rows}), 200
    except Exception:
        return jsonify({'status': 'error', 'message': 'Unable to load owner venues.'}), 500
    finally:
        if connection:
            connection.close()


@admin_owner_bp.route('/owners/<int:user_id>/history', methods=['GET'])
def admin_owner_history(user_id):
    payload, error = _verify_admin()
    if error:
        return error
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_schema(cursor)
            cursor.execute("SELECT id, role FROM users WHERE id = %s", (user_id,))
            user = cursor.fetchone()
            if not user or user['role'] != 'venue_owner':
                return jsonify({'status': 'error', 'message': 'Venue owner not found.'}), 404
            cursor.execute(
                """SELECT h.id, h.application_id, h.previous_status, h.new_status,
                   h.reason, h.created_at, u.full_name AS actor_name
                   FROM owner_application_history h
                   LEFT JOIN users u ON u.id = h.actor_user_id
                   WHERE h.user_id = %s ORDER BY h.id DESC""",
                (user_id,)
            )
            rows = [{**row, 'created_at': _iso(row['created_at'])} for row in cursor.fetchall()]
        return jsonify({'status': 'success', 'data': rows}), 200
    except Exception:
        return jsonify({'status': 'error', 'message': 'Unable to load owner history.'}), 500
    finally:
        if connection:
            connection.close()
