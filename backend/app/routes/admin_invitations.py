import hashlib
import secrets
import datetime
import json
from flask import Blueprint, request, jsonify
from app.database import get_db_connection
from app.auth_utils import verify_request_token
from app.services.email_service import build_admin_invite_link, send_admin_invitation_email, smtp_configured

admin_invites_bp = Blueprint('admin_invites', __name__)


def verify_admin_access():
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return None, jsonify(auth_error[0]), auth_error[1]
    if payload.get('role') != 'admin':
        return None, jsonify({"status": "error", "message": "Access denied. Administrator privileges required."}), 403
    return payload, None, 200


def _hash_invite_token(token: str) -> str:
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def _ensure_tables(cursor):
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
        """INSERT INTO admin_audit_logs (actor_user_id, action, target_type, target_id, metadata_json)
           VALUES (%s, %s, %s, %s, %s)""",
        (actor_user_id, action, target_type, str(target_id) if target_id is not None else None,
         json.dumps(metadata) if metadata is not None else None),
    )


def _expire_old(cursor):
    cursor.execute("UPDATE admin_invitations SET status='expired' WHERE status='pending' AND expires_at < NOW()")


def _serialize(row):
    if not row:
        return row
    out = dict(row)
    for k in ('expires_at', 'used_at', 'created_at', 'updated_at'):
        if out.get(k) is not None:
            out[k] = str(out[k])
    return out


@admin_invites_bp.route('/invitations', methods=['GET'])
def list_invitations():
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code
    status_filter = (request.args.get('status') or '').strip().lower()
    params = []
    where = ''
    if status_filter in ('pending', 'used', 'revoked', 'expired'):
        where = 'WHERE i.status = %s'
        params.append(status_filter)
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_tables(cursor)
            _expire_old(cursor)
            sql = (
                "SELECT i.id, i.invited_email, i.full_name, i.status, i.expires_at, i.used_at, i.created_at, "
                "i.invited_by, u.full_name AS invited_by_name, i.used_by_user_id "
                "FROM admin_invitations i LEFT JOIN users u ON u.id = i.invited_by "
                + where + " ORDER BY i.created_at DESC, i.id DESC LIMIT 200"
            )
            cursor.execute(sql, tuple(params))
            rows = [_serialize(r) for r in cursor.fetchall()]
        return jsonify({"status": "success", "data": rows}), 200
    except Exception:
        return jsonify({"status": "error", "message": "Failed to load admin invitations."}), 500
    finally:
        if connection:
            connection.close()


def _issue_invite(cursor, *, invited_email, full_name, invited_by, invite_id=None):
    raw_token = secrets.token_urlsafe(32)
    token_hash = _hash_invite_token(raw_token)
    expires_at = datetime.datetime.utcnow() + datetime.timedelta(hours=48)
    if invite_id is None:
        from app.database import insert_returning_id
        invite_id = insert_returning_id(cursor,
            """INSERT INTO admin_invitations (invited_email, full_name, token_hash, invited_by, status, expires_at)
               VALUES (%s, %s, %s, %s, 'pending', %s)""",
            (invited_email, full_name, token_hash, invited_by, expires_at))
        action = 'admin_invitation_created'
    else:
        cursor.execute(
            "UPDATE admin_invitations SET token_hash=%s, expires_at=%s, invited_by=%s, status='pending', used_at=NULL, used_by_user_id=NULL WHERE id=%s",
            (token_hash, expires_at, invited_by, invite_id),
        )
        action = 'admin_invitation_resent'
    _audit(cursor, invited_by, action, 'admin_invitation', invite_id, {"invited_email": invited_email, "full_name": full_name})
    return invite_id, raw_token, expires_at


def _send_or_link(invited_email, full_name, raw_token, expires_at):
    invite_link = build_admin_invite_link(raw_token)
    email_sent = False
    email_error = None
    if smtp_configured():
        try:
            email_sent, email_error = send_admin_invitation_email(
                to_email=invited_email,
                full_name=full_name,
                invite_link=invite_link,
                expires_at=expires_at.strftime('%Y-%m-%d %H:%M:%S'),
            )
        except Exception:
            email_sent, email_error = False, 'Failed to send invitation email.'
    else:
        email_error = 'SMTP is not configured. Share the invitation link securely.'
    return invite_link, bool(email_sent), email_error


@admin_invites_bp.route('/invitations', methods=['POST'])
def create_invitation():
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code
    data = request.get_json() or {}
    full_name = (data.get('full_name') or '').strip()
    invited_email = (data.get('email') or '').strip().lower()
    if not full_name or len(full_name) < 2 or len(full_name) > 100:
        return jsonify({"status": "error", "message": "A valid full name is required."}), 400
    if not invited_email or '@' not in invited_email or '.' not in invited_email.split('@')[-1] or len(invited_email) > 100:
        return jsonify({"status": "error", "message": "A valid email address is required."}), 400
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_tables(cursor)
            _expire_old(cursor)
            cursor.execute("SELECT id FROM users WHERE email = %s", (invited_email,))
            if cursor.fetchone():
                return jsonify({"status": "error", "message": "An account with this email already exists."}), 409
            cursor.execute("UPDATE admin_invitations SET status='revoked' WHERE invited_email=%s AND status='pending'", (invited_email,))
            invite_id, raw_token, expires_at = _issue_invite(cursor, invited_email=invited_email, full_name=full_name, invited_by=payload.get('user_id'))
        invite_link, email_sent, email_error = _send_or_link(invited_email, full_name, raw_token, expires_at)
        return jsonify({"status": "success", "message": "Administrator invitation created.", "data": {
            "id": invite_id, "invited_email": invited_email, "full_name": full_name,
            "expires_at": expires_at.strftime('%Y-%m-%d %H:%M:%S'), "invite_link": invite_link,
            "email_sent": email_sent, "email_notice": email_error,
        }}), 201
    except Exception:
        return jsonify({"status": "error", "message": "Failed to create administrator invitation."}), 500
    finally:
        if connection:
            connection.close()


@admin_invites_bp.route('/invitations/<int:invite_id>/revoke', methods=['POST'])
def revoke_invitation(invite_id):
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_tables(cursor)
            _expire_old(cursor)
            cursor.execute("SELECT id, status, invited_email FROM admin_invitations WHERE id=%s", (invite_id,))
            row = cursor.fetchone()
            if not row:
                return jsonify({"status": "error", "message": "Invitation not found."}), 404
            if row['status'] != 'pending':
                return jsonify({"status": "error", "message": "Only pending invitations can be revoked."}), 400
            cursor.execute("UPDATE admin_invitations SET status='revoked' WHERE id=%s AND status='pending'", (invite_id,))
            _audit(cursor, payload.get('user_id'), 'admin_invitation_revoked', 'admin_invitation', invite_id, {"invited_email": row['invited_email']})
        return jsonify({"status": "success", "message": "Invitation revoked."}), 200
    except Exception:
        return jsonify({"status": "error", "message": "Failed to revoke invitation."}), 500
    finally:
        if connection:
            connection.close()


@admin_invites_bp.route('/invitations/<int:invite_id>/resend', methods=['POST'])
def resend_invitation(invite_id):
    payload, err_resp, err_code = verify_admin_access()
    if err_resp:
        return err_resp, err_code
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_tables(cursor)
            _expire_old(cursor)
            cursor.execute("SELECT id, invited_email, full_name, status FROM admin_invitations WHERE id=%s", (invite_id,))
            row = cursor.fetchone()
            if not row:
                return jsonify({"status": "error", "message": "Invitation not found."}), 404
            if row['status'] != 'pending':
                return jsonify({"status": "error", "message": "Only pending invitations can be resent."}), 400
            cursor.execute("SELECT id FROM users WHERE email=%s", (row['invited_email'],))
            if cursor.fetchone():
                cursor.execute("UPDATE admin_invitations SET status='revoked' WHERE id=%s", (invite_id,))
                return jsonify({"status": "error", "message": "This email is already registered. Invitation revoked."}), 409
            invite_id, raw_token, expires_at = _issue_invite(cursor, invited_email=row['invited_email'], full_name=row['full_name'], invited_by=payload.get('user_id'), invite_id=invite_id)
        invite_link, email_sent, email_error = _send_or_link(row['invited_email'], row['full_name'], raw_token, expires_at)
        return jsonify({"status": "success", "message": "Invitation resent.", "data": {
            "id": invite_id, "invited_email": row['invited_email'], "full_name": row['full_name'],
            "expires_at": expires_at.strftime('%Y-%m-%d %H:%M:%S'), "invite_link": invite_link,
            "email_sent": email_sent, "email_notice": email_error,
        }}), 200
    except Exception:
        return jsonify({"status": "error", "message": "Failed to resend invitation."}), 500
    finally:
        if connection:
            connection.close()

def _normalize_phone(value):
    import re
    if value is None:
        return ''
    phone = str(value).strip()
    return re.sub(r'[\s\-()]', '', phone)


@admin_invites_bp.route('/invitations/validate', methods=['GET'])
def validate_invitation():
    token = (request.args.get('token') or '').strip()
    if not token:
        return jsonify({"status": "error", "message": "Invitation token is required."}), 400
    token_hash = _hash_invite_token(token)
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            _ensure_tables(cursor)
            _expire_old(cursor)
            cursor.execute(
                "SELECT id, invited_email, full_name, status, expires_at FROM admin_invitations WHERE token_hash=%s LIMIT 1",
                (token_hash,),
            )
            row = cursor.fetchone()
            if not row:
                return jsonify({"status": "error", "message": "This invitation link is invalid."}), 404
            if row['status'] == 'used':
                return jsonify({"status": "error", "message": "This invitation has already been used."}), 410
            if row['status'] == 'revoked':
                return jsonify({"status": "error", "message": "This invitation has been revoked."}), 410
            if row['status'] == 'expired':
                return jsonify({"status": "error", "message": "This invitation has expired."}), 410
            if row['status'] != 'pending':
                return jsonify({"status": "error", "message": "This invitation is no longer valid."}), 410
            return jsonify({"status": "success", "data": {
                "invited_email": row['invited_email'],
                "full_name": row['full_name'],
                "expires_at": str(row['expires_at']),
            }}), 200
    except Exception:
        return jsonify({"status": "error", "message": "Failed to validate invitation."}), 500
    finally:
        if connection:
            connection.close()


@admin_invites_bp.route('/invitations/accept', methods=['POST'])
def accept_invitation():
    data = request.get_json() or {}
    token = (data.get('token') or '').strip()
    full_name = (data.get('full_name') or '').strip()
    phone = _normalize_phone(data.get('phone'))
    password = data.get('password') or ''

    if not token:
        return jsonify({"status": "error", "message": "Invitation token is required."}), 400
    if not full_name or len(full_name) < 2 or len(full_name) > 100:
        return jsonify({"status": "error", "message": "A valid full name is required."}), 400
    if not phone:
        return jsonify({"status": "error", "message": "Phone number is required."}), 400
    import re
    if not re.match(r'^(\+?[1-9]\d{7,14}|0\d{9})$', phone):
        return jsonify({"status": "error", "message": "Please enter a valid phone number."}), 400
    if len(password) < 8:
        return jsonify({"status": "error", "message": "Password must be at least 8 characters long."}), 400
    if len(password) > 128:
        return jsonify({"status": "error", "message": "Password is too long."}), 400

    token_hash = _hash_invite_token(token)
    connection = None
    try:
        connection = get_db_connection()
        connection.begin()  # explicit transaction for atomic single-use acceptance
        with connection.cursor() as cursor:
            _ensure_tables(cursor)
            _expire_old(cursor)
            cursor.execute(
                "SELECT id, invited_email, full_name, status, expires_at FROM admin_invitations WHERE token_hash=%s LIMIT 1 FOR UPDATE",
                (token_hash,),
            )
            row = cursor.fetchone()
            if not row:
                connection.rollback()
                return jsonify({"status": "error", "message": "This invitation link is invalid."}), 404
            if row['status'] != 'pending':
                connection.rollback()
                msg = {
                    'used': 'This invitation has already been used.',
                    'revoked': 'This invitation has been revoked.',
                    'expired': 'This invitation has expired.',
                }.get(row['status'], 'This invitation is no longer valid.')
                return jsonify({"status": "error", "message": msg}), 410

            cursor.execute("SELECT id FROM users WHERE email=%s LIMIT 1", (row['invited_email'],))
            if cursor.fetchone():
                cursor.execute("UPDATE admin_invitations SET status='revoked' WHERE id=%s AND status='pending'", (row['id'],))
                connection.commit()
                return jsonify({"status": "error", "message": "An account with this invited email already exists."}), 409

            import bcrypt
            password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
            from app.database import insert_returning_id
            new_user_id = insert_returning_id(cursor,
                """INSERT INTO users (full_name, email, phone, password_hash, role, status)
                   VALUES (%s, %s, %s, %s, 'admin', 'active')""",
                (full_name, row['invited_email'], phone, password_hash))
            cursor.execute(
                "UPDATE admin_invitations SET status='used', used_at=NOW(), used_by_user_id=%s WHERE id=%s AND status='pending'",
                (new_user_id, row['id']),
            )
            if cursor.rowcount != 1:
                connection.rollback()
                return jsonify({"status": "error", "message": "This invitation could not be used. It may have already been consumed."}), 409

            _audit(cursor, new_user_id, 'admin_invitation_accepted', 'admin_invitation', row['id'], {"email": row['invited_email']})
            _audit(cursor, new_user_id, 'admin_account_created_via_invite', 'user', new_user_id, {"email": row['invited_email']})
        connection.commit()
        return jsonify({"status": "success", "message": "Administrator account created. You can now sign in."}), 201
    except Exception:
        if connection:
            try:
                connection.rollback()
            except Exception:
                pass
        return jsonify({"status": "error", "message": "Failed to complete administrator registration."}), 500
    finally:
        if connection:
            try:
                connection.close()
            except Exception:
                pass
