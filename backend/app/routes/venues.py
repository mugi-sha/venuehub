import datetime
import os

from flask import Blueprint, current_app, jsonify, request

from app.database import get_db_connection
from app.auth_utils import verify_request_token
from app.services.image_records import (
    delete_local_image,
    delete_remote_asset,
    serialize_image,
)
from app.services.image_storage import ImageStorageConfigurationError, get_image_storage
from app.utils.image_validation import (
    ImageValidationError,
    build_safe_file_name,
    validate_image_bytes,
)

# Create venues Blueprint
venues_bp = Blueprint('venues', __name__)

import re

PRICING_TYPES = {'fixed', 'semi_fixed', 'negotiable'}
VENUE_TYPES = {'indoor', 'outdoor', 'both'}
# Supported business limit for a customer's exact expected guest count.
# Existing venue capacity data tops out at 1,500 guests; 10,000 leaves
# headroom for larger listings while rejecting invalid/excessive values.
MAX_GUEST_COUNT = 10000
GUEST_COUNT_ERROR = f'guest_count must be a whole number between 1 and {MAX_GUEST_COUNT}'
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGES_PER_VENUE = 10

IMAGE_COLUMNS = """
    id, venue_id, provider, file_id, file_path, image_url, thumbnail_url,
    original_filename, size_bytes, image_format, width, height,
    is_primary, sort_order, caption, uploaded_by, moderation_status,
    moderation_note, moderated_by, moderated_at, created_at
"""

VENUE_SELECT = """
    SELECT v.id, v.owner_id, v.name, v.description, v.address, v.city, v.state, v.pincode,
           v.capacity_min, v.capacity_max, v.base_price, v.pricing_type, v.venue_type,
           v.status, v.is_active, v.created_at,
           (
               SELECT vi.image_url FROM venue_images vi
               WHERE vi.venue_id = v.id AND vi.moderation_status = 'approved'
               ORDER BY vi.is_primary DESC, vi.sort_order ASC, vi.id ASC
               LIMIT 1
           ) AS primary_image_url,
           (
               SELECT COUNT(*) FROM venue_images vi
               WHERE vi.venue_id = v.id AND vi.moderation_status = 'approved'
           ) AS image_count,
           COALESCE(
               (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.venue_id = v.id),
               0
           ) AS average_rating,
           (SELECT COUNT(*) FROM reviews r WHERE r.venue_id = v.id) AS review_count,
           (
               SELECT COUNT(*) FROM bookings b
               WHERE b.venue_id = v.id AND b.status IN ('confirmed', 'completed')
           ) AS booking_count,
           (
               SELECT GROUP_CONCAT(vf.facility_id ORDER BY vf.facility_id SEPARATOR ',')
               FROM venue_facilities vf WHERE vf.venue_id = v.id
           ) AS facility_ids,
           (
               SELECT GROUP_CONCAT(f.name ORDER BY f.name SEPARATOR ',')
               FROM venue_facilities vf
               JOIN facilities f ON f.id = vf.facility_id
               WHERE vf.venue_id = v.id
           ) AS facility_names
    FROM venues v
"""

SORT_OPTIONS = {
    'recommended': 'average_rating DESC, review_count DESC, v.created_at DESC, v.id DESC',
    'popular': 'booking_count DESC, average_rating DESC, review_count DESC, v.id DESC',
    'rating': 'average_rating DESC, review_count DESC, v.id DESC',
    'price_low': 'v.base_price ASC, v.name ASC',
    'price_high': 'v.base_price DESC, v.name ASC',
    'capacity_high': 'v.capacity_max DESC, v.name ASC',
    'newest': 'v.created_at DESC, v.id DESC',
    'name': 'v.name ASC',
}


def _parse_guest_count(raw_value):
    """Validate one exact expected guest count.

    Returns (guest_count, error_response). An empty value means no guest filter.
    """
    value = str(raw_value or '').strip()
    if not value:
        return None, None
    if not re.fullmatch(r'[0-9]+', value):
        return None, (jsonify({
            'status': 'error',
            'message': GUEST_COUNT_ERROR,
        }), 400)
    guest_count = int(value)
    if guest_count < 1 or guest_count > MAX_GUEST_COUNT:
        return None, (jsonify({
            'status': 'error',
            'message': GUEST_COUNT_ERROR,
        }), 400)
    return guest_count, None


def _clean_id_list(raw_value):
    """Parse a comma-separated string or list into a unique sorted int list."""
    if raw_value is None:
        return []
    if isinstance(raw_value, (list, tuple)):
        items = raw_value
    else:
        items = str(raw_value).split(',')
    cleaned = set()
    for item in items:
        try:
            value = int(str(item).strip())
        except (TypeError, ValueError):
            continue
        if value > 0:
            cleaned.add(value)
    return sorted(cleaned)


def _serialize_venue(row):
    """Normalize MySQL values for JSON responses."""
    if not row:
        return row

    for field in ('base_price', 'average_rating'):
        if row.get(field) is not None:
            row[field] = float(row[field])

    for field in ('capacity_min', 'capacity_max', 'image_count', 'review_count', 'booking_count'):
        if row.get(field) is not None:
            row[field] = int(row[field])

    row['pricing_type'] = row.get('pricing_type') or 'fixed'
    row['venue_type'] = row.get('venue_type') or 'both'
    row['primary_image_url'] = row.get('primary_image_url') or None
    row['facility_ids'] = _clean_id_list(row.get('facility_ids'))
    row['facilities'] = [
        name.strip() for name in (row.get('facility_names') or '').split(',') if name.strip()
    ]

    created_at = row.get('created_at')
    if isinstance(created_at, (datetime.datetime, datetime.date)):
        row['created_at'] = created_at.strftime('%Y-%m-%d %H:%M:%S')

    return row


def _fetch_venue_rows(where_clauses, params, order_by, limit=None, offset=0):
    connection = get_db_connection()
    try:
        with connection.cursor() as cursor:
            sql = f"{VENUE_SELECT} WHERE {' AND '.join(where_clauses)} ORDER BY {order_by}"
            query_params = list(params)
            if limit is not None:
                sql += ' LIMIT %s OFFSET %s'
                query_params.extend([int(limit), int(offset)])
            cursor.execute(sql, tuple(query_params))
            return [_serialize_venue(row) for row in cursor.fetchall()]
    finally:
        connection.close()


def _count_venue_rows(where_clauses, params):
    connection = get_db_connection()
    try:
        with connection.cursor() as cursor:
            sql = f"SELECT COUNT(*) AS total FROM venues v WHERE {' AND '.join(where_clauses)}"
            cursor.execute(sql, tuple(params))
            row = cursor.fetchone()
            return int(row['total']) if row else 0
    finally:
        connection.close()


def _authorize_venue_owner(cursor, venue_id, user_id, user_role):
    cursor.execute("SELECT id, owner_id FROM venues WHERE id = %s", (venue_id,))
    venue = cursor.fetchone()
    if not venue:
        return None, ({"status": "error", "message": "Venue not found"}, 404)
    if user_role != 'admin' and venue['owner_id'] != user_id:
        return None, ({"status": "error", "message": "Access denied. You do not own this venue."}, 403)
    return venue, None


def _image_payload(image):
    return serialize_image(image)


def _save_uploaded_image(file_storage, venue_id):
    """Validate and store a legacy local image (development fallback).

    Cloud-enabled deployments use the ImageKit auth/finalize flow instead.
    """
    if not file_storage or not file_storage.filename:
        return None, 'No image file was provided'

    try:
        data = file_storage.read()
        validated = validate_image_bytes(
            data,
            declared_mime=file_storage.mimetype,
            filename=file_storage.filename,
            max_bytes=MAX_IMAGE_BYTES,
        )
        provider_file_name, original_name = build_safe_file_name(file_storage.filename)
    except ImageValidationError as exc:
        return None, str(exc)

    upload_root = current_app.config['UPLOAD_FOLDER']
    venue_folder = os.path.join(upload_root, 'venues', str(venue_id))
    os.makedirs(venue_folder, exist_ok=True)

    destination = os.path.join(venue_folder, provider_file_name)
    try:
        with open(destination, 'wb') as output:
            output.write(data)
    except OSError:
        if os.path.isfile(destination):
            os.remove(destination)
        return None, 'The image could not be stored. Please try again.'

    return {
        'image_url': f"/uploads/venues/{venue_id}/{provider_file_name}",
        'original_filename': original_name,
        'size_bytes': validated.size,
        'image_format': validated.image_format.lower(),
        'width': validated.width,
        'height': validated.height,
    }, None


def _optional_viewer():
    """Return (user_id, role, response_error) for optional authenticated GETs."""
    if not request.headers.get('Authorization'):
        return None, None, None
    payload, auth_error = verify_request_token(request)
    if auth_error:
        body, status = auth_error
        return None, None, (jsonify(body), status)
    return payload.get('user_id'), payload.get('role'), None


@venues_bp.route('', methods=['GET'])
@venues_bp.route('/', methods=['GET'])
def get_venues():
    """
    Get All Approved & Active Public Venues Endpoint
    GET /api/venues
    """
    guest_count, guest_error = _parse_guest_count(request.args.get('guest_count'))
    if guest_error:
        return guest_error

    where_clauses = ["v.status = 'approved'", "v.is_active = TRUE"]
    params = []
    if guest_count is not None:
        where_clauses.append("v.capacity_min <= %s AND v.capacity_max >= %s")
        params.extend([guest_count, guest_count])

    try:
        venues = _fetch_venue_rows(where_clauses, params, SORT_OPTIONS['name'])
        body = {
            "status": "success",
            "count": len(venues),
            "data": venues,
        }
        if guest_count is not None:
            body["guest_count"] = guest_count
        return jsonify(body), 200
    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching venues",
        }), 500


@venues_bp.route('/home-stats', methods=['GET'])
def get_home_stats():
    """Return public platform statistics shown in the homepage hero.

    Counts are derived from existing tables (venues, users, reviews) so no
    schema changes or background jobs are required.
    GET /api/venues/home-stats
    """
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT COUNT(*) AS total FROM venues WHERE status = 'approved' AND is_active = TRUE"
            )
            approved_venues = int(cursor.fetchone()['total'] or 0)
            cursor.execute(
                "SELECT COUNT(*) AS total FROM users "
                "WHERE role = 'venue_owner' AND status = 'active'"
            )
            venue_owners = int(cursor.fetchone()['total'] or 0)
            cursor.execute("SELECT COUNT(*) AS total FROM reviews")
            verified_reviews = int(cursor.fetchone()['total'] or 0)

        return jsonify({
            "status": "success",
            "data": {
                "approved_venues": approved_venues,
                "venue_owners": venue_owners,
                "verified_reviews": verified_reviews,
            },
        }), 200
    except Exception:
        current_app.logger.exception('Failed to load homepage statistics')
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching platform statistics",
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/login-background', methods=['GET'])
def get_login_background():
    """Pick an approved venue photo for the login screen.

    The selection is derived entirely from existing venue/venue_images rows.
    Reception and ballroom photos rank first, followed by outdoor/garden
    imagery, then indoor halls. Primary, landscape, higher-resolution records
    win ties. No new table or duplicated image asset is required.
    """
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT vi.image_url, vi.venue_id, vi.caption, vi.width, vi.height,
                       v.name AS venue_name,
                       CASE
                           WHEN LOWER(CONCAT_WS(' ', v.name, vi.caption, vi.original_filename))
                                REGEXP '(reception|ballroom)' THEN 4
                           WHEN LOWER(CONCAT_WS(' ', v.name, vi.caption, vi.original_filename))
                                REGEXP '(garden|outdoor|courtyard|ceremony|lawn)' THEN 3
                           WHEN LOWER(CONCAT_WS(' ', v.name, vi.caption, vi.original_filename))
                                REGEXP '(hall|pavilion|terrace|estate)' THEN 2
                           ELSE 1
                       END AS subject_score
                FROM venue_images vi
                INNER JOIN venues v ON v.id = vi.venue_id
                WHERE vi.moderation_status = 'approved'
                  AND v.status = 'approved'
                  AND v.is_active = TRUE
                  AND vi.image_url IS NOT NULL
                  AND vi.image_url <> ''
                ORDER BY subject_score DESC,
                         vi.is_primary DESC,
                         (vi.width IS NOT NULL AND vi.height IS NOT NULL
                          AND vi.width > vi.height) DESC,
                         COALESCE(vi.width * vi.height, 0) DESC,
                         vi.sort_order ASC,
                         vi.id ASC
                LIMIT 1
                """
            )
            row = cursor.fetchone()

        if not row:
            return jsonify({"status": "success", "data": None}), 200

        return jsonify({
            "status": "success",
            "data": {
                "image_url": row['image_url'],
                "venue_id": int(row['venue_id']),
                "venue_name": row['venue_name'],
                "caption": row['caption'],
                "width": int(row['width']) if row['width'] is not None else None,
                "height": int(row['height']) if row['height'] is not None else None,
            },
        }), 200
    except Exception:
        current_app.logger.exception('Could not select the login background image')
        return jsonify({
            "status": "error",
            "message": "Could not load the login background image",
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/search', methods=['GET'])
def search_venues():
    """
    Search and Filter Approved & Active Public Venues Endpoint
    GET /api/venues/search
    """
    args = request.args
    filters_applied = {}
    where_clauses = ["v.status = 'approved'", "v.is_active = TRUE"]
    params = []

    city = (args.get('city') or '').strip()
    if city:
        filters_applied['city'] = city
        where_clauses.append("LOWER(v.city) LIKE LOWER(%s)")
        params.append(f"%{city}%")

    query_text = (args.get('q') or '').strip()
    if query_text:
        filters_applied['q'] = query_text
        like_value = f"%{query_text}%"
        where_clauses.append(
            "(LOWER(v.name) LIKE LOWER(%s) OR LOWER(v.city) LIKE LOWER(%s) OR LOWER(v.description) LIKE LOWER(%s))"
        )
        params.extend([like_value, like_value, like_value])

    event_type_id_raw = (args.get('event_type_id') or '').strip()
    if event_type_id_raw:
        try:
            event_type_id = int(event_type_id_raw)
            if event_type_id <= 0:
                raise ValueError()
        except (ValueError, TypeError):
            return jsonify({
                "status": "error",
                "message": "event_type_id must be a positive integer",
            }), 400
        filters_applied['event_type_id'] = event_type_id
        where_clauses.append("""
            EXISTS (
                SELECT 1 FROM venue_event_types vet
                WHERE vet.venue_id = v.id AND vet.event_type_id = %s
            )
        """)
        params.append(event_type_id)

    event_date = (args.get('event_date') or '').strip()
    if event_date:
        try:
            datetime.datetime.strptime(event_date, '%Y-%m-%d')
        except (ValueError, TypeError):
            return jsonify({
                "status": "error",
                "message": "event_date must be in YYYY-MM-DD format",
            }), 400
        filters_applied['event_date'] = event_date
        where_clauses.append("""
            NOT EXISTS (
                SELECT 1 FROM availability a
                WHERE a.venue_id = v.id AND a.date = %s AND a.status IN ('booked', 'blocked')
            )
        """)
        where_clauses.append("""
            NOT EXISTS (
                SELECT 1 FROM bookings b
                WHERE b.venue_id = v.id AND b.event_date = %s AND b.status = 'confirmed'
            )
        """)
        params.extend([event_date, event_date])

    guest_count, guest_error = _parse_guest_count(args.get('guest_count'))
    if guest_error:
        return guest_error
    if guest_count is not None:
        filters_applied['guest_count'] = guest_count
        where_clauses.append("v.capacity_min <= %s AND v.capacity_max >= %s")
        params.extend([guest_count, guest_count])

    for bound_name, operator, column in (
        ('capacity_min', '>=', 'v.capacity_max'),
        ('capacity_max', '<=', 'v.capacity_min'),
    ):
        raw_value = (args.get(bound_name) or '').strip()
        if raw_value:
            try:
                value = int(raw_value)
                if value < 0:
                    raise ValueError()
            except (ValueError, TypeError):
                return jsonify({
                    "status": "error",
                    "message": f"{bound_name} must be a non-negative integer",
                }), 400
            filters_applied[bound_name] = value
            where_clauses.append(f"{column} {operator} %s")
            params.append(value)

    for arg_name, filter_name in (('min_price', 'min_price'), ('max_price', 'max_price'), ('max_budget', 'max_budget')):
        raw_value = (args.get(arg_name) or '').strip()
        if not raw_value:
            continue
        try:
            value = float(raw_value)
            if value < 0:
                raise ValueError()
        except (ValueError, TypeError):
            return jsonify({
                "status": "error",
                "message": f"{arg_name} must be a non-negative number",
            }), 400
        filters_applied[filter_name] = int(value) if value.is_integer() else value
        if arg_name == 'min_price':
            where_clauses.append("v.base_price >= %s")
        else:
            where_clauses.append("v.base_price <= %s")
        params.append(value)

    min_rating_raw = (args.get('min_rating') or '').strip()
    if min_rating_raw:
        try:
            min_rating = float(min_rating_raw)
            if min_rating < 0 or min_rating > 5:
                raise ValueError()
        except (ValueError, TypeError):
            return jsonify({
                "status": "error",
                "message": "min_rating must be between 0 and 5",
            }), 400
        filters_applied['min_rating'] = min_rating
        where_clauses.append("""
            COALESCE((SELECT AVG(r.rating) FROM reviews r WHERE r.venue_id = v.id), 0) >= %s
        """)
        params.append(min_rating)

    pricing_types = _clean_id_list([])
    raw_pricing = args.get('pricing_type') or args.get('pricing_types')
    if raw_pricing:
        requested = {item.strip() for item in raw_pricing.split(',') if item.strip()}
        invalid = requested - PRICING_TYPES
        if invalid:
            return jsonify({
                "status": "error",
                "message": "pricing_type must contain fixed, semi_fixed, or negotiable",
            }), 400
        pricing_types = sorted(requested)
        filters_applied['pricing_types'] = pricing_types
        placeholders = ','.join(['%s'] * len(pricing_types))
        where_clauses.append(f"v.pricing_type IN ({placeholders})")
        params.extend(pricing_types)

    venue_types = []
    raw_venue_types = args.get('venue_type') or args.get('venue_types')
    if raw_venue_types:
        requested = {item.strip() for item in raw_venue_types.split(',') if item.strip()}
        invalid = requested - VENUE_TYPES
        if invalid:
            return jsonify({
                "status": "error",
                "message": "venue_type must contain indoor, outdoor, or both",
            }), 400
        venue_types = sorted(requested)
        filters_applied['venue_types'] = venue_types
        placeholders = ','.join(['%s'] * len(venue_types))
        where_clauses.append(f"v.venue_type IN ({placeholders})")
        params.extend(venue_types)

    facility_ids = _clean_id_list(args.get('facility_ids') or args.get('facilities'))
    if facility_ids:
        filters_applied['facility_ids'] = facility_ids
        for facility_id in facility_ids:
            where_clauses.append("""
                EXISTS (
                    SELECT 1 FROM venue_facilities vf
                    WHERE vf.venue_id = v.id AND vf.facility_id = %s
                )
            """)
            params.append(facility_id)

    sort_key = (args.get('sort') or 'recommended').strip()
    if sort_key not in SORT_OPTIONS:
        return jsonify({
            "status": "error",
            "message": "sort must be one of: recommended, popular, rating, price_low, price_high, capacity_high, newest, name",
        }), 400

    try:
        limit = int(args.get('limit', 100))
        limit = max(1, min(limit, 100))
    except (ValueError, TypeError):
        limit = 100

    try:
        offset = max(0, int(args.get('offset', 0)))
    except (ValueError, TypeError):
        offset = 0

    try:
        total = _count_venue_rows(where_clauses, params)
        venues = _fetch_venue_rows(
            where_clauses,
            params,
            SORT_OPTIONS[sort_key],
            limit=limit,
            offset=offset,
        )
        response_body = {
            "status": "success",
            "count": len(venues),
            "total": total,
            "filters_applied": filters_applied,
            "sort": sort_key,
            "data": venues,
        }
        if guest_count is not None:
            response_body["guest_count"] = guest_count
        return jsonify(response_body), 200
    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred while searching venues",
        }), 500


@venues_bp.route('/my', methods=['GET'])
def get_my_venues():
    """
    Get Logged-in Venue Owner's Venues Endpoint
    GET /api/venues/my
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    owner_id = payload.get('user_id')
    user_role = payload.get('role')

    if user_role != 'venue_owner':
        return jsonify({
            "status": "error",
            "message": "Access denied. Only venue owners can view their venues."
        }), 403

    try:
        venues = _fetch_venue_rows(
            ["v.owner_id = %s"],
            [owner_id],
            'v.created_at DESC, v.id DESC',
        )
        return jsonify({
            "status": "success",
            "count": len(venues),
            "data": venues,
        }), 200
    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching your venues",
        }), 500


@venues_bp.route('/my/dashboard', methods=['GET'])
def get_owner_dashboard():
    """
    Aggregated Venue Owner Dashboard Endpoint
    GET /api/venues/my/dashboard
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    owner_id = payload.get('user_id')
    user_role = payload.get('role')

    if user_role != 'venue_owner':
        return jsonify({
            "status": "error",
            "message": "Access denied. Only venue owners can view this dashboard."
        }), 403

    connection = None
    try:
        venues = _fetch_venue_rows(
            ["v.owner_id = %s"],
            [owner_id],
            'v.created_at DESC, v.id DESC',
        )

        venue_ids = [venue['id'] for venue in venues]
        bookings = []
        quotations = []
        reviews = []
        unread_notifications = 0
        reviews_by_venue = {
            str(venue_id): {"average": 0.0, "count": 0} for venue_id in venue_ids
        }

        if venue_ids:
            placeholders = ', '.join(['%s'] * len(venue_ids))
            connection = get_db_connection()
            with connection.cursor() as cursor:
                if venue_ids:
                    cursor.execute(f"""
                        SELECT b.id, b.quotation_id, b.venue_id, b.customer_id,
                               u.full_name AS customer_name, u.email AS customer_email,
                               u.phone AS customer_phone,
                               DATE_FORMAT(b.event_date, '%%Y-%%m-%%d') AS event_date,
                               b.guest_count, b.total_amount, b.advance_paid, b.status,
                               DATE_FORMAT(b.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at,
                               DATE_FORMAT(b.updated_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS updated_at,
                               v.name AS venue_name
                        FROM bookings b
                        JOIN users u ON b.customer_id = u.id
                        JOIN venues v ON b.venue_id = v.id
                        WHERE b.venue_id IN ({placeholders})
                        ORDER BY b.event_date ASC, b.id ASC
                    """, tuple(venue_ids))
                    bookings = cursor.fetchall()

                    for booking in bookings:
                        booking['total_amount'] = float(booking['total_amount'])
                        booking['advance_paid'] = float(booking['advance_paid'])

                    cursor.execute(f"""
                        SELECT q.id, q.customer_id, q.venue_id,
                               u.full_name AS customer_name, u.email AS customer_email,
                               u.phone AS customer_phone,
                               q.event_type_id, et.name AS event_type_name,
                               DATE_FORMAT(q.event_date, '%%Y-%%m-%%d') AS event_date,
                               q.guest_count, q.message, q.total_amount, q.status,
                               DATE_FORMAT(q.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at,
                               v.name AS venue_name
                        FROM quotations q
                        JOIN users u ON q.customer_id = u.id
                        JOIN venues v ON q.venue_id = v.id
                        LEFT JOIN event_types et ON q.event_type_id = et.id
                        WHERE q.venue_id IN ({placeholders})
                        ORDER BY q.created_at DESC, q.id DESC
                    """, tuple(venue_ids))
                    quotations = cursor.fetchall()

                    for quotation in quotations:
                        quotation['total_amount'] = (
                            float(quotation['total_amount'])
                            if quotation['total_amount'] is not None
                            else None
                        )

                    cursor.execute(f"""
                        SELECT r.id, r.customer_id, r.venue_id,
                               u.full_name AS customer_name, r.rating, r.comment,
                               DATE_FORMAT(r.created_at, '%%Y-%%m-%%d %%H:%%i:%%s') AS created_at,
                               v.name AS venue_name
                        FROM reviews r
                        JOIN users u ON r.customer_id = u.id
                        JOIN venues v ON r.venue_id = v.id
                        WHERE r.venue_id IN ({placeholders})
                        ORDER BY r.created_at DESC, r.id DESC
                    """, tuple(venue_ids))
                    reviews = cursor.fetchall()

                    rating_totals = {}
                    for review in reviews:
                        bucket = rating_totals.setdefault(review['venue_id'], {"total": 0, "sum": 0})
                        bucket['total'] += 1
                        bucket['sum'] += int(review['rating'])

                    for venue_id, bucket in rating_totals.items():
                        reviews_by_venue[str(venue_id)] = {
                            "average": round(bucket['sum'] / bucket['total'], 1),
                            "count": bucket['total'],
                        }

                cursor.execute(
                    "SELECT COUNT(*) AS total FROM notifications WHERE user_id = %s AND is_read = FALSE",
                    (owner_id,),
                )
                unread_row = cursor.fetchone()
                unread_notifications = int(unread_row['total']) if unread_row else 0

        return jsonify({
            "status": "success",
            "data": {
                "venues": venues,
                "bookings": bookings,
                "quotations": quotations,
                "reviews": reviews,
                "reviews_by_venue": reviews_by_venue,
                "unread_notifications": unread_notifications,
            },
        }), 200
    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred while loading the owner dashboard",
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('', methods=['POST'])
@venues_bp.route('/', methods=['POST'])
def create_venue():
    """
    Create Venue Endpoint (Venue Owner Only)
    POST /api/venues
    """
    # 1. Authenticate user via JWT token
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    # 2. Authorize role: Only 'venue_owner' can create venues
    user_role = payload.get('role')
    if user_role != 'venue_owner':
        return jsonify({
            "status": "error",
            "message": "Access denied. Only venue owners can create venue listings."
        }), 403

    # 3. Obtain owner_id strictly from the authenticated JWT payload
    owner_id = payload.get('user_id')

    # 4. Parse request JSON payload
    data = request.get_json()
    if not data:
        return jsonify({
            "status": "error",
            "message": "Request body must be valid JSON"
        }), 400

    name = data.get('name', '').strip() if data.get('name') else ''
    description = data.get('description', '').strip() if data.get('description') else None
    address = data.get('address', '').strip() if data.get('address') else ''
    city = data.get('city', '').strip() if data.get('city') else ''
    state = data.get('state', '').strip() if data.get('state') else ''
    pincode = data.get('pincode', '').strip() if data.get('pincode') else None

    # 5. Required fields check
    if not name or not address or not city or not state:
        return jsonify({
            "status": "error",
            "message": "name, address, city, and state are required fields"
        }), 400

    if 'capacity_max' not in data or data.get('capacity_max') is None:
        return jsonify({
            "status": "error",
            "message": "capacity_max is required"
        }), 400

    if 'base_price' not in data or data.get('base_price') is None:
        return jsonify({
            "status": "error",
            "message": "base_price is required"
        }), 400

    # 6. Numeric fields validation
    try:
        capacity_min = int(data.get('capacity_min', 0))
        capacity_max = int(data.get('capacity_max'))
        base_price = float(data.get('base_price'))
    except (ValueError, TypeError):
        return jsonify({
            "status": "error",
            "message": "capacity_min, capacity_max, and base_price must be valid numbers"
        }), 400

    if capacity_min < 0:
        return jsonify({
            "status": "error",
            "message": "capacity_min must not be negative"
        }), 400

    if capacity_max <= capacity_min:
        return jsonify({
            "status": "error",
            "message": "capacity_max must be greater than capacity_min"
        }), 400

    if base_price < 0:
        return jsonify({
            "status": "error",
            "message": "base_price must not be negative"
        }), 400

    pricing_type = (data.get('pricing_type') or 'fixed').strip()
    if pricing_type not in PRICING_TYPES:
        return jsonify({
            "status": "error",
            "message": "pricing_type must be fixed, semi_fixed, or negotiable"
        }), 400

    venue_type = (data.get('venue_type') or 'both').strip()
    if venue_type not in VENUE_TYPES:
        return jsonify({
            "status": "error",
            "message": "venue_type must be indoor, outdoor, or both"
        }), 400

    # 7. Insert venue into database using parameterized query
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            sql = """
                INSERT INTO venues (
                    owner_id, name, description, address, city, state, pincode,
                    capacity_min, capacity_max, base_price, pricing_type, venue_type,
                    status, is_active
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending', TRUE)
            """
            from app.database import insert_returning_id
            venue_id = insert_returning_id(cursor, sql, (
                owner_id, name, description, address, city, state, pincode,
                capacity_min, capacity_max, base_price, pricing_type, venue_type
            ))

            # Link event types if provided
            event_type_ids = data.get('event_type_ids')
            if isinstance(event_type_ids, list) and len(event_type_ids) > 0:
                clean_et_ids = list(set([int(et_id) for et_id in event_type_ids if str(et_id).isdigit()]))
                if clean_et_ids:
                    insert_et_sql = "INSERT INTO venue_event_types (venue_id, event_type_id) VALUES (%s, %s)"
                    cursor.executemany(insert_et_sql, [(venue_id, et_id) for et_id in clean_et_ids])

            # Link facilities if provided
            facility_ids = data.get('facility_ids')
            if isinstance(facility_ids, list) and len(facility_ids) > 0:
                clean_f_ids = list(set([int(f_id) for f_id in facility_ids if str(f_id).isdigit()]))
                if clean_f_ids:
                    insert_f_sql = "INSERT INTO venue_facilities (venue_id, facility_id) VALUES (%s, %s)"
                    cursor.executemany(insert_f_sql, [(venue_id, f_id) for f_id in clean_f_ids])

        # 8. Return HTTP 201 Created with safe venue summary
        return jsonify({
            "status": "success",
            "message": "Venue created successfully and is pending approval",
            "data": {
                "id": venue_id,
                "name": name,
                "owner_id": owner_id,
                "status": "pending",
                "is_active": True
            }
        }), 201

    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while creating the venue"
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>/event-types', methods=['POST', 'PUT'])
def assign_event_types(venue_id):
    """
    Assign Event Types to Venue Endpoint (Venue Owner or Admin)
    POST/PUT /api/venues/<venue_id>/event-types
    """
    # 1. Authenticate user via JWT token
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    # 2. Parse request JSON payload
    data = request.get_json()
    if not data or 'event_type_ids' not in data:
        return jsonify({
            "status": "error",
            "message": "event_type_ids array is required"
        }), 400

    event_type_ids = data.get('event_type_ids')
    if not isinstance(event_type_ids, list):
        return jsonify({
            "status": "error",
            "message": "event_type_ids must be a list of integers"
        }), 400

    # Clean and deduplicate IDs
    unique_ids = list(set([int(et_id) for et_id in event_type_ids if isinstance(et_id, (int, str)) and str(et_id).isdigit()]))

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 3. Check venue existence and ownership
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

            # 4. Verify all provided event_type_ids exist in event_types table
            if unique_ids:
                format_strings = ','.join(['%s'] * len(unique_ids))
                check_et_sql = f"SELECT id FROM event_types WHERE id IN ({format_strings})"
                cursor.execute(check_et_sql, tuple(unique_ids))
                found_ets = cursor.fetchall()
                if len(found_ets) != len(unique_ids):
                    return jsonify({
                        "status": "error",
                        "message": "One or more event type IDs are invalid"
                    }), 400

            # 5. Clear existing event types for this venue and re-insert new list
            delete_sql = "DELETE FROM venue_event_types WHERE venue_id = %s"
            cursor.execute(delete_sql, (venue_id,))

            if unique_ids:
                insert_sql = "INSERT INTO venue_event_types (venue_id, event_type_id) VALUES (%s, %s)"
                insert_tuples = [(venue_id, et_id) for et_id in unique_ids]
                cursor.executemany(insert_sql, insert_tuples)

        return jsonify({
            "status": "success",
            "message": "Event types assigned to venue successfully",
            "data": {
                "venue_id": venue_id,
                "event_type_ids": unique_ids
            }
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while assigning event types to venue"
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>/facilities', methods=['POST', 'PUT'])
def assign_facilities(venue_id):
    """
    Assign Facilities to Venue Endpoint (Venue Owner or Admin)
    POST/PUT /api/venues/<venue_id>/facilities
    """
    # 1. Authenticate user via JWT token
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    # 2. Parse request JSON payload
    data = request.get_json()
    if not data or 'facility_ids' not in data:
        return jsonify({
            "status": "error",
            "message": "facility_ids array is required"
        }), 400

    facility_ids = data.get('facility_ids')
    if not isinstance(facility_ids, list):
        return jsonify({
            "status": "error",
            "message": "facility_ids must be a list of integers"
        }), 400

    # Clean and deduplicate IDs
    unique_ids = list(set([int(f_id) for f_id in facility_ids if isinstance(f_id, (int, str)) and str(f_id).isdigit()]))

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # 3. Check venue existence and ownership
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

            # 4. Verify all provided facility_ids exist in facilities table
            if unique_ids:
                format_strings = ','.join(['%s'] * len(unique_ids))
                check_fac_sql = f"SELECT id FROM facilities WHERE id IN ({format_strings})"
                cursor.execute(check_fac_sql, tuple(unique_ids))
                found_facs = cursor.fetchall()
                if len(found_facs) != len(unique_ids):
                    return jsonify({
                        "status": "error",
                        "message": "One or more facility IDs are invalid"
                    }), 400

            # 5. Clear existing facilities for this venue and re-insert new list
            delete_sql = "DELETE FROM venue_facilities WHERE venue_id = %s"
            cursor.execute(delete_sql, (venue_id,))

            if unique_ids:
                insert_sql = "INSERT INTO venue_facilities (venue_id, facility_id) VALUES (%s, %s)"
                insert_tuples = [(venue_id, f_id) for f_id in unique_ids]
                cursor.executemany(insert_sql, insert_tuples)

        return jsonify({
            "status": "success",
            "message": "Facilities assigned to venue successfully",
            "data": {
                "venue_id": venue_id,
                "facility_ids": unique_ids
            }
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while assigning facilities to venue"
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>', methods=['GET'])
@venues_bp.route('/<int:venue_id>/details', methods=['GET'])
def get_venue_details(venue_id):
    """
    Get Venue Details Endpoint (Public)
    GET /api/venues/<venue_id>/details
    Returns basic venue information, assigned event types, and facilities.
    """
    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            cursor.execute(f"{VENUE_SELECT} WHERE v.id = %s", (venue_id,))
            venue = _serialize_venue(cursor.fetchone())

            if not venue:
                return jsonify({
                    "status": "error",
                    "message": "Venue not found"
                }), 404

            et_sql = """
                SELECT et.id, et.name, et.description
                FROM event_types et
                JOIN venue_event_types vet ON et.id = vet.event_type_id
                WHERE vet.venue_id = %s
                ORDER BY et.name ASC
            """
            cursor.execute(et_sql, (venue_id,))
            event_types = cursor.fetchall()

            fac_sql = """
                SELECT f.id, f.name, f.icon
                FROM facilities f
                JOIN venue_facilities vf ON f.id = vf.facility_id
                WHERE vf.venue_id = %s
                ORDER BY f.name ASC
            """
            cursor.execute(fac_sql, (venue_id,))
            facilities = cursor.fetchall()

            images_sql = f"""
                SELECT {IMAGE_COLUMNS}
                FROM venue_images
                WHERE venue_id = %s AND moderation_status = 'approved'
                ORDER BY is_primary DESC, sort_order ASC, id ASC
            """
            cursor.execute(images_sql, (venue_id,))
            images = [_image_payload(image) for image in cursor.fetchall()]

            owner_sql = """
                SELECT u.id, u.full_name, u.email, u.phone,
                       DATE_FORMAT(u.created_at, '%%Y-%%m-%%d') AS member_since
                FROM users u
                JOIN venues v ON v.owner_id = u.id
                WHERE v.id = %s
            """
            cursor.execute(owner_sql, (venue_id,))
            owner = cursor.fetchone()

        return jsonify({
            "status": "success",
            "data": {
                "venue": venue,
                "event_types": event_types,
                "facilities": facilities,
                "images": images,
                "owner": owner,
            }
        }), 200
    except Exception:
        return jsonify({
            "status": "error",
            "message": "An error occurred while fetching venue details"
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>/images', methods=['GET'])
def get_venue_images(venue_id):
    """Get the ordered photo gallery for a venue.

    Public callers only see approved images. The venue owner and admins can
    authenticate to see every status for management/moderation previews.
    """
    viewer_id, viewer_role, viewer_error = _optional_viewer()
    if viewer_error:
        return viewer_error

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, owner_id FROM venues WHERE id = %s", (venue_id,))
            venue = cursor.fetchone()
            if not venue:
                return jsonify({"status": "error", "message": "Venue not found"}), 404

            can_view_all = viewer_role == 'admin' or (
                viewer_id is not None and int(venue['owner_id']) == int(viewer_id)
            )

            sql = f"""
                SELECT {IMAGE_COLUMNS}
                FROM venue_images
                WHERE venue_id = %s
            """
            params = [venue_id]
            if not can_view_all:
                sql += " AND moderation_status = 'approved'"
            sql += " ORDER BY is_primary DESC, sort_order ASC, id ASC"

            cursor.execute(sql, tuple(params))
            images = [_image_payload(image) for image in cursor.fetchall()]

        return jsonify({"status": "success", "data": images}), 200
    except Exception:
        return jsonify({"status": "error", "message": "An error occurred while fetching venue images"}), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>/images', methods=['POST'])
def upload_venue_images(venue_id):
    """Upload gallery images to local storage (development fallback).

    Production deployments use the ImageKit auth/finalize flow, but this
    endpoint remains supported so existing installations keep working.
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    files = request.files.getlist('images')
    if not files:
        files = request.files.getlist('image')
    files = [file for file in files if file and file.filename]
    if not files:
        return jsonify({"status": "error", "message": "At least one image file is required"}), 400
    if len(files) > MAX_IMAGES_PER_VENUE:
        return jsonify({
            "status": "error",
            "message": f"Upload at most {MAX_IMAGES_PER_VENUE} images at a time",
        }), 400

    connection = None
    saved_paths = []
    try:
        connection = get_db_connection()
        connection.begin()
        with connection.cursor() as cursor:
            _, auth_failure = _authorize_venue_owner(cursor, venue_id, user_id, user_role)
            if auth_failure:
                connection.rollback()
                return jsonify(auth_failure[0]), auth_failure[1]

            cursor.execute(
                """
                SELECT COUNT(*) AS total,
                       COALESCE(SUM(is_primary), 0) AS primaries
                FROM venue_images
                WHERE venue_id = %s
                """,
                (venue_id,),
            )
            state = cursor.fetchone()
            existing_count = int(state['total'])
            primaries = int(state['primaries'])
            if existing_count + len(files) > MAX_IMAGES_PER_VENUE:
                connection.rollback()
                return jsonify({
                    "status": "error",
                    "message": f"A venue can have at most {MAX_IMAGES_PER_VENUE} gallery images",
                }), 400

            cursor.execute(
                "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM venue_images WHERE venue_id = %s",
                (venue_id,),
            )
            next_order = int(cursor.fetchone()['max_order']) + 1
            moderation_status = 'approved' if user_role == 'admin' else 'pending'

            created_images = []
            for index, file_storage in enumerate(files):
                stored, save_error = _save_uploaded_image(file_storage, venue_id)
                if save_error:
                    connection.rollback()
                    for path in saved_paths:
                        delete_local_image(path)
                    return jsonify({"status": "error", "message": save_error}), 400

                image_url = stored['image_url']
                saved_paths.append(image_url)
                is_primary = bool(primaries == 0 and index == 0)

                cursor.execute("""
                    INSERT INTO venue_images (
                        venue_id, provider, image_url, original_filename, size_bytes,
                        image_format, width, height, is_primary, sort_order,
                        uploaded_by, moderation_status
                    ) VALUES (%s, 'local', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    venue_id,
                    image_url,
                    stored['original_filename'],
                    stored['size_bytes'],
                    stored['image_format'],
                    stored['width'],
                    stored['height'],
                    is_primary,
                    next_order + index,
                    user_id,
                    moderation_status,
                ))
                cursor.execute(
                    f"SELECT {IMAGE_COLUMNS} FROM venue_images WHERE id = %s",
                    (venue_id,),
                )
                created_images.append(_image_payload(cursor.fetchone()))

        connection.commit()
        return jsonify({
            "status": "success",
            "message": "Venue images uploaded successfully",
            "data": created_images,
        }), 201
    except Exception:
        if connection:
            connection.rollback()
        for path in saved_paths:
            delete_local_image(path)
        return jsonify({"status": "error", "message": "An error occurred while uploading venue images"}), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>/images/<int:image_id>', methods=['PUT'])
def update_venue_image(venue_id, image_id):
    """Update image metadata or set the primary gallery photo (owner/admin only)."""
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')
    data = request.get_json() or {}

    connection = None
    try:
        connection = get_db_connection()
        connection.begin()
        with connection.cursor() as cursor:
            _, auth_failure = _authorize_venue_owner(cursor, venue_id, user_id, user_role)
            if auth_failure:
                connection.rollback()
                return jsonify(auth_failure[0]), auth_failure[1]

            cursor.execute(
                """
                SELECT id, image_url, is_primary, sort_order, caption, moderation_status
                FROM venue_images
                WHERE id = %s AND venue_id = %s
                """,
                (image_id, venue_id),
            )
            image = cursor.fetchone()
            if not image:
                connection.rollback()
                return jsonify({"status": "error", "message": "Venue image not found"}), 404

            if data.get('is_primary') is True:
                if image['moderation_status'] == 'rejected':
                    connection.rollback()
                    return jsonify({
                        "status": "error",
                        "message": "A rejected image cannot be used as the venue cover.",
                    }), 400
                cursor.execute(
                    "UPDATE venue_images SET is_primary = FALSE WHERE venue_id = %s AND is_primary = TRUE",
                    (venue_id,),
                )
                cursor.execute("UPDATE venue_images SET is_primary = TRUE WHERE id = %s", (image_id,))
            elif data.get('is_primary') is False:
                cursor.execute("UPDATE venue_images SET is_primary = FALSE WHERE id = %s", (image_id,))

            if 'caption' in data:
                caption = (data.get('caption') or '').strip() or None
                if caption and len(caption) > 100:
                    connection.rollback()
                    return jsonify({
                        "status": "error",
                        "message": "Captions must be 100 characters or fewer",
                    }), 400
                cursor.execute("UPDATE venue_images SET caption = %s WHERE id = %s", (caption, image_id))

            if 'sort_order' in data:
                try:
                    sort_order = int(data.get('sort_order'))
                except (ValueError, TypeError):
                    connection.rollback()
                    return jsonify({"status": "error", "message": "sort_order must be an integer"}), 400
                if sort_order < 0:
                    connection.rollback()
                    return jsonify({"status": "error", "message": "sort_order must not be negative"}), 400
                cursor.execute("UPDATE venue_images SET sort_order = %s WHERE id = %s", (sort_order, image_id))

            cursor.execute(
                f"SELECT {IMAGE_COLUMNS} FROM venue_images WHERE id = %s AND venue_id = %s",
                (image_id, venue_id),
            )
            updated = _image_payload(cursor.fetchone())

        connection.commit()
        return jsonify({
            "status": "success",
            "message": "Venue image updated successfully",
            "data": updated,
        }), 200
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({"status": "error", "message": "An error occurred while updating venue image"}), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>/images/<int:image_id>', methods=['DELETE'])
def delete_venue_image(venue_id, image_id):
    """Delete a gallery image and promote another photo when needed."""
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    connection = None
    image = None
    try:
        connection = get_db_connection()
        connection.begin()
        with connection.cursor() as cursor:
            _, auth_failure = _authorize_venue_owner(cursor, venue_id, user_id, user_role)
            if auth_failure:
                connection.rollback()
                return jsonify(auth_failure[0]), auth_failure[1]

            cursor.execute(
                """
                SELECT id, provider, file_id, image_url, is_primary
                FROM venue_images
                WHERE id = %s AND venue_id = %s
                FOR UPDATE
                """,
                (image_id, venue_id),
            )
            image = cursor.fetchone()
            if not image:
                connection.rollback()
                return jsonify({"status": "error", "message": "Venue image not found"}), 404

            cursor.execute("DELETE FROM venue_images WHERE id = %s", (image_id,))

            if image['is_primary']:
                cursor.execute("""
                    SELECT id FROM venue_images
                    WHERE venue_id = %s AND moderation_status = 'approved'
                    ORDER BY sort_order ASC, id ASC
                    LIMIT 1
                """, (venue_id,))
                next_image = cursor.fetchone()
                if next_image:
                    cursor.execute("UPDATE venue_images SET is_primary = TRUE WHERE id = %s", (next_image['id'],))

        connection.commit()

        remote_cleanup_pending = False
        if (image.get('provider') or 'local') == 'local':
            delete_local_image(image.get('image_url'))
        else:
            storage = None
            try:
                storage = get_image_storage()
            except ImageStorageConfigurationError:
                storage = None
            deleted = delete_remote_asset(
                storage,
                image.get('provider') or 'imagekit',
                image.get('file_id'),
                'owner deleted venue image',
            )
            remote_cleanup_pending = not deleted

        return jsonify({
            "status": "success",
            "message": "Venue image deleted successfully",
            "data": {"cloud_cleanup_queued": remote_cleanup_pending},
        }), 200
    except Exception:
        if connection:
            connection.rollback()
        return jsonify({"status": "error", "message": "An error occurred while deleting venue image"}), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>', methods=['PUT'])
def update_venue(venue_id):
    """
    Update Venue Details Endpoint (Venue Owner or Admin)
    PUT /api/venues/<venue_id>
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    if user_role not in ('venue_owner', 'admin'):
        return jsonify({
            "status": "error",
            "message": "Access denied. Only venue owners can update venue details."
        }), 403

    data = request.get_json()
    if not data:
        return jsonify({
            "status": "error",
            "message": "Request body must be valid JSON"
        }), 400

    name = data.get('name', '').strip() if data.get('name') else ''
    description = data.get('description', '').strip() if data.get('description') else None
    address = data.get('address', '').strip() if data.get('address') else ''
    city = data.get('city', '').strip() if data.get('city') else ''
    state = data.get('state', '').strip() if data.get('state') else ''
    pincode = data.get('pincode', '').strip() if data.get('pincode') else None

    if not name or not address or not city or not state:
        return jsonify({
            "status": "error",
            "message": "name, address, city, and state are required fields"
        }), 400

    try:
        capacity_min = int(data.get('capacity_min', 0))
        capacity_max = int(data.get('capacity_max'))
        base_price = float(data.get('base_price'))
    except (ValueError, TypeError):
        return jsonify({
            "status": "error",
            "message": "capacity_min, capacity_max, and base_price must be valid numbers"
        }), 400

    if capacity_min < 0:
        return jsonify({
            "status": "error",
            "message": "capacity_min must not be negative"
        }), 400

    if capacity_max <= capacity_min:
        return jsonify({
            "status": "error",
            "message": "capacity_max must be greater than capacity_min"
        }), 400

    if base_price < 0:
        return jsonify({
            "status": "error",
            "message": "base_price must not be negative"
        }), 400

    pricing_type = (data.get('pricing_type') or 'fixed').strip()
    if pricing_type not in PRICING_TYPES:
        return jsonify({
            "status": "error",
            "message": "pricing_type must be fixed, semi_fixed, or negotiable"
        }), 400

    venue_type = (data.get('venue_type') or 'both').strip()
    if venue_type not in VENUE_TYPES:
        return jsonify({
            "status": "error",
            "message": "venue_type must be indoor, outdoor, or both"
        }), 400

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            # Check ownership
            check_sql = "SELECT id, owner_id, status FROM venues WHERE id = %s"
            cursor.execute(check_sql, (venue_id,))
            venue = cursor.fetchone()

            if not venue:
                return jsonify({
                    "status": "error",
                    "message": "Venue not found"
                }), 404

            if user_role != 'admin' and venue['owner_id'] != user_id:
                return jsonify({
                    "status": "error",
                    "message": "Access denied. You do not own this venue."
                }), 403

            # Update venue table (never change owner_id or status)
            update_sql = """
                UPDATE venues SET
                    name = %s, description = %s, address = %s, city = %s, state = %s, pincode = %s,
                    capacity_min = %s, capacity_max = %s, base_price = %s,
                    pricing_type = %s, venue_type = %s
                WHERE id = %s
            """
            cursor.execute(update_sql, (
                name, description, address, city, state, pincode,
                capacity_min, capacity_max, base_price, pricing_type, venue_type, venue_id
            ))

            # Update event types if provided
            event_type_ids = data.get('event_type_ids')
            if isinstance(event_type_ids, list):
                clean_et_ids = list(set([int(et_id) for et_id in event_type_ids if str(et_id).isdigit()]))
                cursor.execute("DELETE FROM venue_event_types WHERE venue_id = %s", (venue_id,))
                if clean_et_ids:
                    cursor.executemany(
                        "INSERT INTO venue_event_types (venue_id, event_type_id) VALUES (%s, %s)",
                        [(venue_id, et_id) for et_id in clean_et_ids]
                    )

            # Update facilities if provided
            facility_ids = data.get('facility_ids')
            if isinstance(facility_ids, list):
                clean_f_ids = list(set([int(f_id) for f_id in facility_ids if str(f_id).isdigit()]))
                cursor.execute("DELETE FROM venue_facilities WHERE venue_id = %s", (venue_id,))
                if clean_f_ids:
                    cursor.executemany(
                        "INSERT INTO venue_facilities (venue_id, facility_id) VALUES (%s, %s)",
                        [(venue_id, f_id) for f_id in clean_f_ids]
                    )

        return jsonify({
            "status": "success",
            "message": "Venue updated successfully",
            "data": {
                "id": venue_id,
                "name": name,
                "description": description,
                "address": address,
                "city": city,
                "state": state,
                "pincode": pincode,
                "capacity_min": capacity_min,
                "capacity_max": capacity_max,
                "base_price": base_price,
                "pricing_type": pricing_type,
                "venue_type": venue_type,
                "status": venue.get('status', 'pending')
            }
        }), 200

    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while updating the venue"
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>/status', methods=['PUT'])
def update_venue_status(venue_id):
    """
    Toggle Venue Active/Inactive Status Endpoint (Venue Owner or Admin)
    PUT /api/venues/<venue_id>/status
    Payload: { "is_active": boolean }
    Note: Venue Owner CANNOT change approval status (status column), only is_active!
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    if user_role not in ('venue_owner', 'admin'):
        return jsonify({
            "status": "error",
            "message": "Access denied. Only venue owners can modify venue active status."
        }), 403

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
            check_sql = "SELECT id, owner_id FROM venues WHERE id = %s"
            cursor.execute(check_sql, (venue_id,))
            venue = cursor.fetchone()

            if not venue:
                return jsonify({
                    "status": "error",
                    "message": "Venue not found"
                }), 404

            if user_role != 'admin' and venue['owner_id'] != user_id:
                return jsonify({
                    "status": "error",
                    "message": "Access denied. You do not own this venue."
                }), 403

            # Update ONLY is_active column. Never modify status (approval).
            update_sql = "UPDATE venues SET is_active = %s WHERE id = %s"
            cursor.execute(update_sql, (is_active, venue_id))

        return jsonify({
            "status": "success",
            "message": f"Venue marked as {'active' if is_active else 'inactive'}",
            "data": {
                "id": venue_id,
                "is_active": is_active,
                "status": venue.get('status', 'pending')
            }
        }), 200

    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while updating venue status"
        }), 500
    finally:
        if connection:
            connection.close()


@venues_bp.route('/<int:venue_id>', methods=['DELETE'])
def delete_venue(venue_id):
    """
    Delete Venue Endpoint (Venue Owner or Admin)
    DELETE /api/venues/<venue_id>
    """
    payload, auth_error = verify_request_token(request)
    if auth_error:
        return jsonify(auth_error[0]), auth_error[1]

    user_id = payload.get('user_id')
    user_role = payload.get('role')

    if user_role not in ('venue_owner', 'admin'):
        return jsonify({
            "status": "error",
            "message": "Access denied. Only venue owners can delete their venues."
        }), 403

    connection = None
    try:
        connection = get_db_connection()
        with connection.cursor() as cursor:
            check_sql = "SELECT id, owner_id FROM venues WHERE id = %s"
            cursor.execute(check_sql, (venue_id,))
            venue = cursor.fetchone()

            if not venue:
                return jsonify({
                    "status": "error",
                    "message": "Venue not found"
                }), 404

            if user_role != 'admin' and venue['owner_id'] != user_id:
                return jsonify({
                    "status": "error",
                    "message": "Access denied. You do not own this venue."
                }), 403

            # Delete related child records first
            cursor.execute("DELETE FROM venue_event_types WHERE venue_id = %s", (venue_id,))
            cursor.execute("DELETE FROM venue_facilities WHERE venue_id = %s", (venue_id,))
            cursor.execute("DELETE FROM wishlist WHERE venue_id = %s", (venue_id,))
            cursor.execute("DELETE FROM venues WHERE id = %s", (venue_id,))

        return jsonify({
            "status": "success",
            "message": "Venue deleted successfully"
        }), 200
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": "An error occurred while deleting the venue"
        }), 500
    finally:
        if connection:
            connection.close()


