import os
import re
import pymysql
import psycopg2
from psycopg2 import extras as psycopg2_extras
import pymysql.cursors
from dotenv import load_dotenv

# Load environment variables from the backend/.env file
env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
load_dotenv(dotenv_path=env_path)


def get_db_engine():
    return os.getenv('DB_ENGINE', 'mysql').lower()


class _PostgresCursorProxy:
    """Adapt a psycopg2 cursor so existing MySQL-flavoured SQL keeps working.

    The application was written for MySQL (DATE_FORMAT, GROUP_CONCAT, ...).
    Rather than rewriting every query, translate the common MySQL constructs
    to their PostgreSQL equivalents right before execution:

      * DATE_FORMAT(x, fmt) -> date_format(x, fmt)
        (a compatibility function is installed in the Neon database that
         understands the MySQL %Y/%m/%d/%H/%i/%s tokens)
      * GROUP_CONCAT(expr ORDER BY col SEPARATOR ',') ->
        STRING_AGG(expr, ',' ORDER BY col)
      * REGEXP 'pattern' -> ~ 'pattern'
      * INSERT IGNORE INTO -> INSERT INTO ... ON CONFLICT DO NOTHING

    RealDictCursor already returns dict-like rows, matching PyMySQL's behaviour.
    """

    _RE_DATE_FORMAT = re.compile(r'\bDATE_FORMAT\s*\(', re.IGNORECASE)
    _RE_GROUP_CONCAT = re.compile(
        r"GROUP_CONCAT\s*\(\s*(.*?)\s+ORDER\s+BY\s+(.*?)\s+SEPARATOR\s+','\s*\)",
        re.IGNORECASE | re.DOTALL,
    )
    _RE_REGEXP = re.compile(r"\bREGEXP\s+('(?:[^']|'')*')", re.IGNORECASE)
    _RE_INSERT_IGNORE = re.compile(r'\bINSERT\s+IGNORE\s+INTO\b', re.IGNORECASE)
    _RE_INSERT = re.compile(r'^\s*INSERT\s+INTO\b', re.IGNORECASE)

    def __init__(self, cursor):
        self._cursor = cursor
        self._lastrowid = None

    def _translate(self, query):
        query = self._RE_DATE_FORMAT.sub('date_format(', query)
        # STRING_AGG requires text inputs; cast the expression for numeric ids.
        query = self._RE_GROUP_CONCAT.sub(r"STRING_AGG((\1)::text, ',' ORDER BY \2)", query)
        query = self._RE_REGEXP.sub(r'~ \1', query)
        if self._RE_INSERT_IGNORE.search(query):
            query = self._RE_INSERT_IGNORE.sub('INSERT INTO', query)
            if 'ON CONFLICT' not in query.upper():
                query = query.rstrip().rstrip(';') + ' ON CONFLICT DO NOTHING'
        return query

    def execute(self, query, params=None):
        translated = self._translate(query)
        # Emulate PyMySQL's cursor.lastrowid for simple INSERT ... VALUES
        # statements that do not already request a RETURNING clause.
        wants_id = (
            self._RE_INSERT.match(query)
            and 'RETURNING' not in translated.upper()
            and 'VALUES' in translated.upper()
        )
        if wants_id:
            translated = translated.rstrip().rstrip(';') + ' RETURNING id'
        result = self._cursor.execute(translated, params)
        if wants_id:
            row = self._cursor.fetchone()
            if isinstance(row, dict):
                self._lastrowid = row.get('id')
            else:
                self._lastrowid = row[0] if row else None
        else:
            self._lastrowid = None
        return result

    def executemany(self, query, params=None):
        return self._cursor.executemany(self._translate(query), params)

    @property
    def lastrowid(self):
        return self._lastrowid

    def __getattr__(self, name):
        return getattr(self._cursor, name)

    def __enter__(self):
        self._cursor.__enter__()
        return self

    def __exit__(self, *args):
        return self._cursor.__exit__(*args)


class _PostgresConnectionProxy:
    """Wrap a psycopg2 connection so .cursor() returns the adapting cursor."""

    def __init__(self, connection):
        self._connection = connection

    def cursor(self, *args, **kwargs):
        return _PostgresCursorProxy(self._connection.cursor(*args, **kwargs))

    def autocommit(self, value=None):
        """MySQL-compatible autocommit accessor for psycopg2 connections."""
        if value is None:
            return self._connection.autocommit
        self._connection.autocommit = bool(value)
        return self._connection.autocommit

    def commit(self):
        return self._connection.commit()

    def rollback(self):
        return self._connection.rollback()

    def close(self):
        return self._connection.close()

    def __getattr__(self, name):
        return getattr(self._connection, name)

    def __enter__(self):
        self._connection.__enter__()
        return self

    def __exit__(self, *args):
        return self._connection.__exit__(*args)


def get_db_connection():
    """Establish a connection for MySQL (local) or PostgreSQL/Neon (production)."""
    db_engine = get_db_engine()

    if db_engine == 'postgresql':
        # Prefer DATABASE_URL when provided (Render/Neon standard).
        database_url = os.getenv('DATABASE_URL', '').strip()
        if database_url:
            connection = psycopg2.connect(
                database_url, cursor_factory=psycopg2_extras.RealDictCursor
            )
        else:
            host = os.getenv('DB_HOST_POSTGRES') or os.getenv('DB_HOST', 'localhost')
            port = int(os.getenv('DB_PORT_POSTGRES') or os.getenv('DB_PORT', 5432))
            user = os.getenv('DB_USER_POSTGRES') or os.getenv('DB_USER', 'postgres')
            password = os.getenv('DB_PASSWORD_POSTGRES') or os.getenv('DB_PASSWORD', '')
            database = os.getenv('DB_NAME_POSTGRES') or os.getenv('DB_NAME', 'venuehub')
            sslmode = os.getenv('DB_SSLMODE', 'require')
            connection = psycopg2.connect(
                host=host,
                port=port,
                user=user,
                password=password,
                dbname=database,
                cursor_factory=psycopg2_extras.RealDictCursor,
                sslmode=sslmode,
            )
        connection.autocommit = True
        return _PostgresConnectionProxy(connection)

    connection = pymysql.connect(
        host=os.getenv('DB_HOST', 'localhost'),
        port=int(os.getenv('DB_PORT', 3306)),
        user=os.getenv('DB_USER', 'root'),
        password=os.getenv('DB_PASSWORD', ''),
        database=os.getenv('DB_NAME', 'venuehub'),
        cursorclass=pymysql.cursors.DictCursor,
        autocommit=True,
    )
    return connection


def insert_returning_id(cursor, sql, params=None, id_column='id'):
    """Execute an INSERT and return the new row id for both MySQL and Postgres."""
    engine = get_db_engine()
    params = params or ()
    if engine == 'postgresql':
        normalized = sql.strip().rstrip(';')
        if 'RETURNING' not in normalized.upper():
            normalized = f"{normalized} RETURNING {id_column}"
        cursor.execute(normalized, params)
        row = cursor.fetchone()
        if row is None:
            return None
        return row[id_column] if isinstance(row, dict) else row[0]
    else:
        cursor.execute(sql, params)
        return cursor.lastrowid
