"""Secure first-admin bootstrap command.

Usage (from VenueHub/backend):
  python scripts/bootstrap_admin.py --email admin@example.com --full-name "Admin Name"

The script prompts for a password (or reads ADMIN_BOOTSTRAP_PASSWORD from env if set).
It refuses to create a public endpoint and will not run if an admin account already exists.
"""
import argparse
import getpass
import os
import re
import sys

import bcrypt

# Ensure backend package imports resolve when run from backend/
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from dotenv import load_dotenv
load_dotenv(os.path.join(BASE_DIR, '.env'))

from app.database import get_db_connection  # noqa: E402

EMAIL_RE = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')


def main():
    parser = argparse.ArgumentParser(description='Bootstrap the first WeBook administrator account (secure, local CLI only).')
    parser.add_argument('--email', required=True, help='Administrator email address')
    parser.add_argument('--full-name', required=True, help='Administrator full name')
    parser.add_argument('--phone', default='', help='Optional phone number')
    args = parser.parse_args()

    email = (args.email or '').strip().lower()
    full_name = (args.full_name or '').strip()
    phone = (args.phone or '').strip()

    if not full_name or len(full_name) < 2:
        print('ERROR: --full-name is required.')
        return 2
    if not EMAIL_RE.match(email):
        print('ERROR: A valid --email is required.')
        return 2

    password = os.getenv('ADMIN_BOOTSTRAP_PASSWORD') or ''
    if not password:
        password = getpass.getpass('New admin password (min 8 chars): ')
        confirm = getpass.getpass('Confirm password: ')
        if password != confirm:
            print('ERROR: Passwords do not match.')
            return 2
    if len(password) < 8:
        print('ERROR: Password must be at least 8 characters long.')
        return 2

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, email FROM users WHERE role='admin' LIMIT 1")
            existing_admin = cursor.fetchone()
            if existing_admin:
                print('ERROR: An administrator account already exists. Use the admin invitation flow instead.')
                return 1

            cursor.execute("SELECT id, role FROM users WHERE email=%s LIMIT 1", (email,))
            existing = cursor.fetchone()
            if existing:
                print(f"ERROR: A user with this email already exists (role={existing.get('role')}).")
                return 1

            password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
            cursor.execute(
                """INSERT INTO users (full_name, email, phone, password_hash, role, status)
                   VALUES (%s, %s, %s, %s, 'admin', 'active')""",
                (full_name, email, phone or None, password_hash),
            )
            new_id = cursor.lastrowid

            # Audit table may not exist yet; create minimal record if present/possible.
            try:
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS admin_audit_logs (
                        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                        actor_user_id INT NULL,
                        action VARCHAR(100) NOT NULL,
                        target_type VARCHAR(50) NULL,
                        target_id VARCHAR(100) NULL,
                        metadata_json JSON NULL,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """)
                cursor.execute(
                    "INSERT INTO admin_audit_logs (actor_user_id, action, target_type, target_id, metadata_json) VALUES (%s,%s,%s,%s,%s)",
                    (new_id, 'admin_bootstrap_created', 'user', str(new_id), '{"method":"cli"}'),
                )
            except Exception:
                pass

        print(f'OK: Administrator account created (id={new_id}, email={email}).')
        print('You can now sign in from the WeBook login page as Administrator.')
        return 0
    finally:
        conn.close()


if __name__ == '__main__':
    raise SystemExit(main())
