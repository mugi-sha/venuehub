"""Set the VenueHub administrator password on Neon.

Credentials are read from environment variables only:

    ADMIN_PASSWORD=...
    NEON_HOST=...
    NEON_USER=...
    NEON_PASSWORD=...
    NEON_DB_NAME=neondb
    NEON_PORT=5432
    NEON_SSLMODE=require

Or provide NEON_DATABASE_URL instead of the individual values.
"""
import os
import sys

import bcrypt
import psycopg2

ADMIN_EMAIL = 'admin@venuehub.com'


def connection_string():
    explicit = os.getenv('NEON_DATABASE_URL', '').strip()
    if explicit:
        return explicit
    host = os.getenv('NEON_HOST', '').strip()
    user = os.getenv('NEON_USER', '').strip()
    password = os.getenv('NEON_PASSWORD', '').strip()
    database = os.getenv('NEON_DB_NAME', 'neondb').strip()
    if not host or not user or not password:
        raise RuntimeError('Set NEON_DATABASE_URL or NEON_HOST/NEON_USER/NEON_PASSWORD')
    sslmode = os.getenv('NEON_SSLMODE', 'require').strip()
    return (
        f'postgresql://{user}:{password}@{host}:{os.getenv("NEON_PORT", "5432")}/'
        f'{database}?sslmode={sslmode}'
    )


def main():
    password = os.getenv('ADMIN_PASSWORD', '')
    if len(password) < 8:
        print('ADMIN_PASSWORD must be at least 8 characters.')
        return 2

    hashed = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    conn = psycopg2.connect(connection_string())
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM users WHERE email = %s', (ADMIN_EMAIL,))
            row = cur.fetchone()
            if row:
                cur.execute(
                    "UPDATE users SET password_hash = %s, role = 'admin', status = 'active', "
                    'email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = %s',
                    (hashed, row[0]),
                )
                print(f'Updated admin user id={row[0]}')
            else:
                cur.execute(
                    'INSERT INTO users '
                    '(full_name, email, phone, password_hash, role, status, email_verified_at) '
                    "VALUES ('VenueHub Admin', %s, NULL, %s, 'admin', 'active', NOW()) RETURNING id",
                    (ADMIN_EMAIL, hashed),
                )
                print(f'Created admin user id={cur.fetchone()[0]}')
    finally:
        conn.close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
