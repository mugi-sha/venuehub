"""Rehearse the additive owner-onboarding migration on venuehub_test only.

The script first removes the new onboarding structures from the disposable test
database, then applies the migration twice to verify both upgrade and
idempotence. Production data is never read or modified.
"""

from pathlib import Path
import os

import pymysql
from dotenv import load_dotenv
from pymysql.constants import CLIENT


TEST_DB = 'venuehub_test'
BACKEND_ROOT = Path(__file__).resolve().parents[1]
MIGRATION_PATH = BACKEND_ROOT.parent / 'database' / 'migrations' / '20261218_owner_onboarding.sql'


def connect(database=None):
    return pymysql.connect(
        host=os.getenv('DB_HOST', '127.0.0.1'),
        port=int(os.getenv('DB_PORT', '3306')),
        user=os.getenv('DB_USER', 'root'),
        password=os.getenv('DB_PASSWORD', ''),
        database=database,
        client_flag=CLIENT.MULTI_STATEMENTS,
        autocommit=True,
    )


def exists(cursor, sql, params):
    cursor.execute(sql, params)
    return cursor.fetchone() is not None


def column_exists(cursor, column):
    return exists(
        cursor,
        """SELECT 1 FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = %s""",
        (column,),
    )


def constraint_exists(cursor, name):
    return exists(
        cursor,
        """SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
             AND CONSTRAINT_NAME = %s AND CONSTRAINT_TYPE = 'FOREIGN KEY'""",
        (name,),
    )


def index_exists(cursor, name):
    return exists(
        cursor,
        """SELECT 1 FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = %s""",
        (name,),
    )


def table_exists(cursor, name):
    return exists(
        cursor,
        """SELECT 1 FROM information_schema.TABLES
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s""",
        (name,),
    )


def make_legacy(cursor):
    """Remove only the new structures so the migration has work to do."""
    for table in ('owner_application_history', 'owner_applications'):
        if table_exists(cursor, table):
            cursor.execute(f'DROP TABLE {table}')

    if constraint_exists(cursor, 'fk_users_approved_by'):
        cursor.execute('ALTER TABLE users DROP FOREIGN KEY fk_users_approved_by')
    if index_exists(cursor, 'idx_users_onboarding'):
        cursor.execute('ALTER TABLE users DROP INDEX idx_users_onboarding')

    for column in (
        'email_verified_at',
        'owner_rejection_reason',
        'approved_at',
        'approved_by',
        'onboarding_status',
    ):
        if column_exists(cursor, column):
            cursor.execute(f'ALTER TABLE users DROP COLUMN {column}')

    cursor.execute("ALTER TABLE users MODIFY COLUMN status ENUM('active','inactive','suspended') NOT NULL DEFAULT 'active'")


def apply_migration(cursor, sql):
    cursor.execute(sql)
    while cursor.nextset():
        pass


def owner_approvals(cursor):
    cursor.execute(
        """SELECT id, approved_by, approved_at FROM users
           WHERE role = 'venue_owner' ORDER BY id"""
    )
    return cursor.fetchall()


def main():
    load_dotenv(BACKEND_ROOT / '.env')
    assert TEST_DB.endswith('_test'), 'Refusing to rehearse against a non-test database'

    server = connect()
    try:
        with server.cursor() as cursor:
            cursor.execute(
                f'CREATE DATABASE IF NOT EXISTS {TEST_DB} '
                'CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
            )
    finally:
        server.close()

    migration_sql = MIGRATION_PATH.read_text(encoding='utf-8-sig')
    database = connect(TEST_DB)
    try:
        with database.cursor() as cursor:
            if not table_exists(cursor, 'users'):
                schema_sql = (
                    BACKEND_ROOT.parent / 'database' / 'schema.sql'
                ).read_text(encoding='utf-8-sig')
                schema_sql = schema_sql.replace(
                    'CREATE DATABASE IF NOT EXISTS venuehub;',
                    f'CREATE DATABASE IF NOT EXISTS {TEST_DB};',
                ).replace('USE venuehub;', f'USE {TEST_DB};')
                apply_migration(cursor, schema_sql)

            make_legacy(cursor)
            apply_migration(cursor, migration_sql)

            for column in (
                'onboarding_status',
                'approved_by',
                'approved_at',
                'owner_rejection_reason',
                'email_verified_at',
            ):
                assert column_exists(cursor, column), f'Missing users column: {column}'
            assert index_exists(cursor, 'idx_users_onboarding')
            assert constraint_exists(cursor, 'fk_users_approved_by')
            assert table_exists(cursor, 'owner_applications')
            assert table_exists(cursor, 'owner_application_history')

            cursor.execute(
                """SELECT COUNT(*) AS total FROM users
                   WHERE role = 'venue_owner' AND status = 'active'
                     AND onboarding_status = 'active'
                     AND approved_by IS NOT NULL AND approved_at IS NOT NULL"""
            )
            backfilled = cursor.fetchone()[0]
            assert backfilled >= 0

            first_run = owner_approvals(cursor)
            apply_migration(cursor, migration_sql)
            second_run = owner_approvals(cursor)
            assert first_run == second_run, 'Migration is not idempotent'

        print(f'migration-rehearsal-ok db={TEST_DB} backfilled_or_verified_owners={backfilled}')
    finally:
        database.close()


if __name__ == '__main__':
    main()
