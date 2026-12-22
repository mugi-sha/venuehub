"""Seed VenueHub with clearly-marked demo accounts, venues, and reviews.

Run from the backend directory:
    python seed_demo_data.py

Demo credentials:
    Customer : customer@venuehub.rw / Customer@123
    Owner    : owner@venuehub.rw    / Owner@123
    Admin    : admin@venuehub.rw    / Admin@123

This script is idempotent and never deletes existing production data.
"""

import datetime
import os
import sys

import bcrypt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.database import get_db_connection  # noqa: E402


DEMO_USERS = [
    ('Eric Niyonzima', 'customer@venuehub.rw', '+250 788 100 101', 'Customer@123', 'customer'),
    ('Grace Mutoni', 'grace@venuehub.rw', '+250 788 100 102', 'Customer@123', 'customer'),
    ('Aline Uwase', 'owner@venuehub.rw', '+250 788 200 201', 'Owner@123', 'venue_owner'),
    ('VenueHub Admin', 'admin@venuehub.rw', '+250 788 300 301', 'Admin@123', 'admin'),
]

DEMO_VENUES = [
    {
        'name': 'The Grand Ballroom',
        'description': 'A luminous, column-free ballroom in the heart of Kigali with crystal chandeliers, a grand pre-function lounge, and an experienced events team. Ideal for elegant weddings and high-profile receptions.',
        'address': '12 Convention Avenue, Nyarugenge',
        'city': 'Kigali',
        'state': 'Kigali City',
        'pincode': '250101',
        'capacity_min': 150,
        'capacity_max': 600,
        'base_price': 1800000,
        'pricing_type': 'fixed',
        'venue_type': 'indoor',
        'images': ['grand-ballroom.jpg', 'ballroom-detail.jpg', 'reception-detail.jpg'],
        'event_types': ['Wedding', 'Reception', 'Corporate Event', 'Anniversary'],
        'facilities': ['Air Conditioning', 'Parking', 'Catering', 'Wi-Fi', 'Sound System', 'Stage', 'Bridal Suite', 'Backup Generator', 'Security', 'Dance Floor', 'Decoration', 'Restrooms', 'Accommodation'],
        'pricing': [
            ('venue_rental', 'Ballroom venue rental', 1800000, False),
            ('food_per_person', 'Signature plated dinner (per guest)', 35000, False),
            ('decoration', 'Premium floral and stage styling', 450000, True),
            ('dj_music', 'DJ and professional sound system', 250000, True),
        ],
    },
    {
        'name': 'Lakeview Garden Estate',
        'description': 'An expansive lakeside garden with manicured lawns, a covered marquee, and sunset views over Lake Kivu. A romantic setting for outdoor ceremonies and relaxed receptions.',
        'address': '7 Lakeside Road, Gisenyi',
        'city': 'Rubavu',
        'state': 'Western Province',
        'pincode': '250201',
        'capacity_min': 100,
        'capacity_max': 450,
        'base_price': 1250000,
        'pricing_type': 'semi_fixed',
        'venue_type': 'outdoor',
        'images': ['garden-lawn.jpg', 'outdoor-ceremony.jpg', 'garden-tent.jpg'],
        'event_types': ['Wedding', 'Reception', 'Engagement', 'Anniversary'],
        'facilities': ['Parking', 'Catering', 'Garden / Lawn', 'Stage', 'Backup Generator', 'Security', 'Bar Area', 'Dance Floor', 'Decoration', 'Restrooms', 'Accommodation'],
        'pricing': [
            ('venue_rental', 'Garden and marquee rental', 1250000, False),
            ('food_per_person', 'Garden buffet (per guest)', 28000, False),
            ('decoration', 'Outdoor ceremony styling', 350000, True),
            ('parking', 'Overnight guest parking', 50000, True),
        ],
    },
    {
        'name': 'Royal Courtyard Hall',
        'description': 'A stately indoor-outdoor venue wrapped around a private courtyard. Rich wood finishes, a sweeping staircase, and flexible reception spaces create a timeless backdrop for grand celebrations.',
        'address': '45 Heritage Square, Ngoma',
        'city': 'Huye',
        'state': 'Southern Province',
        'pincode': '250301',
        'capacity_min': 200,
        'capacity_max': 800,
        'base_price': 2400000,
        'pricing_type': 'fixed',
        'venue_type': 'both',
        'images': ['royal-courtyard.jpg', 'heritage-hall.jpg', 'ballroom-detail.jpg'],
        'event_types': ['Wedding', 'Reception', 'Cultural Event', 'Conference'],
        'facilities': ['Air Conditioning', 'Parking', 'Catering', 'Wi-Fi', 'Sound System', 'Stage', 'Bridal Suite', 'Garden / Lawn', 'Security', 'Valet Parking', 'Decoration', 'Restrooms', 'Accommodation'],
        'pricing': [
            ('venue_rental', 'Royal hall and courtyard rental', 2400000, False),
            ('food_per_person', 'Royal banquet menu (per guest)', 42000, False),
            ('decoration', 'Heritage-inspired decor package', 600000, True),
            ('dj_music', 'Live band coordination and sound', 400000, True),
        ],
    },
    {
        'name': 'The Rooftop Terrace',
        'description': 'A stylish rooftop venue with panoramic city views, an open-air terrace, and a sleek indoor lounge. Perfect for intimate weddings, cocktail receptions, and brand launches.',
        'address': '88 Skyline Tower, Kacyiru',
        'city': 'Kigali',
        'state': 'Kigali City',
        'pincode': '250102',
        'capacity_min': 60,
        'capacity_max': 220,
        'base_price': 850000,
        'pricing_type': 'negotiable',
        'venue_type': 'outdoor',
        'images': ['rooftop-terrace.jpg', 'reception-detail.jpg', 'poolside-reception.jpg'],
        'event_types': ['Reception', 'Corporate Event', 'Birthday Party', 'Engagement'],
        'facilities': ['Air Conditioning', 'Wi-Fi', 'Sound System', 'Bar Area', 'Security', 'Wheelchair Access', 'Decoration', 'Restrooms'],
        'pricing': [
            ('venue_rental', 'Rooftop exclusive-use rental', 850000, False),
            ('food_per_person', 'Cocktail and canape package (per guest)', 22000, False),
            ('dj_music', 'DJ and lighting setup', 180000, True),
            ('decoration', 'Minimalist rooftop styling', 200000, True),
        ],
    },
    {
        'name': 'Heritage Conference Centre',
        'description': 'A polished conference and event centre with divisible halls, high-speed connectivity, and dedicated breakout rooms. Built for productive summits, launches, and gala dinners.',
        'address': '3 Innovation Park, Kicukiro',
        'city': 'Kigali',
        'state': 'Kigali City',
        'pincode': '250103',
        'capacity_min': 80,
        'capacity_max': 500,
        'base_price': 1100000,
        'pricing_type': 'fixed',
        'venue_type': 'indoor',
        'images': ['modern-conference.jpg', 'heritage-hall.jpg', 'poolside-reception.jpg'],
        'event_types': ['Corporate Event', 'Conference', 'Graduation Party', 'Wedding'],
        'facilities': ['Air Conditioning', 'Parking', 'Catering', 'Wi-Fi', 'Sound System', 'Stage', 'Backup Generator', 'Security', 'Wheelchair Access', 'Decoration', 'Restrooms', 'Accommodation'],
        'pricing': [
            ('venue_rental', 'Main conference hall rental', 1100000, False),
            ('food_per_person', 'Working lunch package (per guest)', 18000, False),
            ('decoration', 'Branded stage and entrance setup', 250000, True),
            ('parking', 'Reserved delegate parking', 60000, True),
        ],
    },
    {
        'name': 'Lakeside Pavilion',
        'description': 'A light-filled pavilion set directly on the water with wraparound glass walls and a generous sunset deck. An unforgettable setting for ceremonies and seated dinners.',
        'address': '19 Bay View Drive, Kibuye',
        'city': 'Karongi',
        'state': 'Western Province',
        'pincode': '250202',
        'capacity_min': 120,
        'capacity_max': 350,
        'base_price': 950000,
        'pricing_type': 'semi_fixed',
        'venue_type': 'both',
        'images': ['lakeside-pavilion.jpg', 'garden-lawn.jpg', 'outdoor-ceremony.jpg'],
        'event_types': ['Wedding', 'Reception', 'Engagement', 'Anniversary'],
        'facilities': ['Parking', 'Catering', 'Sound System', 'Stage', 'Garden / Lawn', 'Backup Generator', 'Security', 'Bar Area', 'Decoration', 'Restrooms'],
        'pricing': [
            ('venue_rental', 'Pavilion and sunset deck rental', 950000, False),
            ('food_per_person', 'Lakeside dinner (per guest)', 30000, False),
            ('decoration', 'Waterfront ceremony styling', 300000, True),
            ('dj_music', 'Acoustic trio or DJ', 220000, True),
        ],
    },
    {
        'name': 'Amahoro Convention Centre',
        'description': 'One of Kigali\'s largest purpose-built event venues, with a pillarless plenary hall, exhibition space, and full production capabilities. Designed for major conferences and celebrations.',
        'address': '1 Amahoro Way, Remera',
        'city': 'Kigali',
        'state': 'Kigali City',
        'pincode': '250104',
        'capacity_min': 300,
        'capacity_max': 1500,
        'base_price': 3200000,
        'pricing_type': 'fixed',
        'venue_type': 'indoor',
        'images': ['heritage-hall.jpg', 'modern-conference.jpg', 'ballroom-detail.jpg'],
        'event_types': ['Conference', 'Corporate Event', 'Wedding', 'Cultural Event'],
        'facilities': ['Air Conditioning', 'Parking', 'Catering', 'Wi-Fi', 'Sound System', 'Stage', 'Backup Generator', 'Security', 'Wheelchair Access', 'Valet Parking', 'Decoration', 'Restrooms', 'Accommodation'],
        'pricing': [
            ('venue_rental', 'Plenary hall rental', 3200000, False),
            ('food_per_person', 'Convention catering (per guest)', 25000, False),
            ('decoration', 'Large-scale stage production', 900000, True),
            ('parking', 'Exhibition and delegate parking', 120000, True),
        ],
    },
    {
        'name': 'The Secret Garden',
        'description': 'A hidden garden retreat surrounded by mature trees, flowering hedges, and a charming glasshouse. Intimate, photogenic, and wonderfully private for small celebrations.',
        'address': '22 Volcano View Lane, Kinigi',
        'city': 'Musanze',
        'state': 'Northern Province',
        'pincode': '250401',
        'capacity_min': 50,
        'capacity_max': 180,
        'base_price': 600000,
        'pricing_type': 'negotiable',
        'venue_type': 'outdoor',
        'images': ['garden-tent.jpg', 'garden-lawn.jpg', 'outdoor-ceremony.jpg'],
        'event_types': ['Wedding', 'Engagement', 'Baby Shower', 'Birthday Party'],
        'facilities': ['Parking', 'Catering', 'Garden / Lawn', 'Stage', 'Backup Generator', 'Security', 'Decoration', 'Restrooms'],
        'pricing': [
            ('venue_rental', 'Private garden rental', 600000, False),
            ('food_per_person', 'Garden lunch (per guest)', 20000, False),
            ('decoration', 'Romantic garden styling', 180000, True),
            ('parking', 'Guest parking', 30000, True),
        ],
    },
]

DEMO_REVIEWS = [
    ('customer@venuehub.rw', 'The Grand Ballroom', 5, 'The ballroom looked incredible and the team handled every detail. Our guests are still talking about the lighting and dinner service.'),
    ('grace@venuehub.rw', 'The Grand Ballroom', 4, 'Beautiful venue and very professional staff. Parking was easy and the sound system was excellent.'),
    ('customer@venuehub.rw', 'Lakeview Garden Estate', 5, 'Sunset over the lake made our ceremony unforgettable. The garden was immaculate and the marquee was a perfect backup.'),
    ('grace@venuehub.rw', 'Royal Courtyard Hall', 5, 'A truly regal setting. The courtyard photos are stunning and the banquet menu was outstanding.'),
    ('customer@venuehub.rw', 'The Rooftop Terrace', 4, 'Perfect for our intimate reception. The city views at night were spectacular and the cocktails were great.'),
    ('grace@venuehub.rw', 'Heritage Conference Centre', 4, 'Our conference ran smoothly. Fast Wi-Fi, helpful AV team, and a very flexible hall layout.'),
]

DEMO_PIPELINE_MARKER = 'VenueHub demo pipeline'

# (customer_email, venue_name, day_offset_from_today, guests, total, advance, status)
DEMO_ACTIVITY_BOOKINGS = [
    ('customer@venuehub.rw', 'The Grand Ballroom', -160, 320, 4850000, 1500000, 'completed'),
    ('grace@venuehub.rw', 'Lakeview Garden Estate', -135, 240, 3200000, 1000000, 'completed'),
    ('customer@venuehub.rw', 'Royal Courtyard Hall', -108, 420, 5400000, 1800000, 'completed'),
    ('grace@venuehub.rw', 'The Rooftop Terrace', -82, 130, 1950000, 600000, 'completed'),
    ('customer@venuehub.rw', 'Heritage Conference Centre', -58, 360, 3600000, 1200000, 'completed'),
    ('grace@venuehub.rw', 'The Secret Garden', -45, 110, 1350000, 400000, 'cancelled'),
    ('grace@venuehub.rw', 'Lakeside Pavilion', -34, 200, 2650000, 850000, 'completed'),
    ('customer@venuehub.rw', 'Amahoro Convention Centre', -12, 700, 6200000, 2000000, 'completed'),
    ('customer@venuehub.rw', 'The Grand Ballroom', 12, 260, 4200000, 1300000, 'confirmed'),
    ('grace@venuehub.rw', 'The Secret Garden', 26, 130, 1600000, 500000, 'confirmed'),
    ('customer@venuehub.rw', 'Royal Courtyard Hall', 44, 330, 4600000, 1400000, 'confirmed'),
    ('grace@venuehub.rw', 'Lakeview Garden Estate', 63, 210, 2800000, 900000, 'confirmed'),
    ('customer@venuehub.rw', 'The Rooftop Terrace', 88, 100, 1300000, 400000, 'confirmed'),
]

# (customer_email, venue_name, event_type, day_offset, guests, total, status, message)
DEMO_ACTIVITY_QUOTATIONS = [
    ('customer@venuehub.rw', 'The Grand Ballroom', 'Wedding', 30, 250, 0, 'pending',
     'Planning a wedding reception for 250 guests. We would like the ballroom, dinner service, and stage styling.'),
    ('grace@venuehub.rw', 'Lakeview Garden Estate', 'Reception', 48, 180, 0, 'pending',
     'We would love a lakeside sunset reception with a seated dinner for 180 guests.'),
    ('customer@venuehub.rw', 'The Secret Garden', 'Anniversary', 16, 90, 0, 'pending',
     'Looking for an intimate anniversary dinner under the trees for around 90 guests.'),
    ('grace@venuehub.rw', 'Royal Courtyard Hall', 'Wedding', 40, 300, 4800000, 'quoted',
     'We need the courtyard and the royal banquet menu for a 300-guest wedding.'),
    ('customer@venuehub.rw', 'Heritage Conference Centre', 'Corporate Event', 22, 220, 3250000, 'quoted',
     'Two-day leadership summit with breakout rooms, AV support, and working lunches.'),
    ('grace@venuehub.rw', 'The Rooftop Terrace', 'Birthday Party', 12, 110, 1850000, 'quoted',
     'Cocktail-style birthday party with a DJ, canapes, and evening city views.'),
    ('customer@venuehub.rw', 'Lakeview Garden Estate', 'Wedding', -70, 200, 3100000, 'quoted',
     'Garden wedding ceremony followed by dinner in the marquee.'),
    ('grace@venuehub.rw', 'Royal Courtyard Hall', 'Reception', -50, 280, 4200000, 'quoted',
     'Post-wedding reception with a plated dinner and live band.'),
    ('customer@venuehub.rw', 'The Grand Ballroom', 'Anniversary', -20, 180, 2900000, 'quoted',
     'Anniversary gala with a three-course dinner and dance floor.'),
    ('customer@venuehub.rw', 'Amahoro Convention Centre', 'Conference', -25, 500, 5400000, 'accepted',
     'Annual industry conference with exhibition space and full catering.'),
    ('grace@venuehub.rw', 'Lakeside Pavilion', 'Engagement', -10, 140, 2400000, 'rejected',
     'Engagement ceremony on the sunset deck for close family and friends.'),
]

DEMO_ACTIVITY_NOTIFICATIONS = [
    ('New quotation request', 'A customer requested a wedding quote for The Grand Ballroom.'),
    ('New quotation request', 'A lakeside reception quote request is waiting for your review.'),
    ('Payout summary ready', 'Your completed events are ready for this month\'s payout review.'),
]



def ensure_user(cursor, full_name, email, phone, password, role, approved_by=None):
    cursor.execute("SELECT id, role FROM users WHERE email = %s", (email,))
    existing = cursor.fetchone()
    if existing:
        # Demo owners must be fully approved and activated so every
        # owner-authenticated route (auth_utils.verify_request_token) succeeds.
        if role == 'venue_owner':
            cursor.execute(
                """
                UPDATE users
                   SET onboarding_status = 'active', status = 'active',
                       approved_by = COALESCE(approved_by, %s),
                       approved_at = COALESCE(approved_at, NOW())
                 WHERE id = %s
                """,
                (approved_by, existing['id']),
            )
        return existing['id']

    password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    onboarding_status = 'active' if role == 'venue_owner' else 'not_applicant'
    cursor.execute("""
        INSERT INTO users
            (full_name, email, phone, password_hash, role, status, onboarding_status,
             approved_by, approved_at)
        VALUES (%s, %s, %s, %s, %s, 'active', %s, %s, CASE WHEN %s IS NOT NULL THEN NOW() ELSE NULL END)
    """, (
        full_name, email, phone, password_hash, role, onboarding_status,
        approved_by if role == 'venue_owner' else None,
        approved_by if role == 'venue_owner' else None,
    ))
    return cursor.lastrowid


def seed_dashboard_activity(cursor, user_ids, venue_ids, event_type_ids, owner_id):
    """Seed recent bookings, quotation pipeline, and notifications for rich dashboards."""
    cursor.execute(
        "SELECT id FROM quotations WHERE message LIKE %s LIMIT 1",
        (f'{DEMO_PIPELINE_MARKER}%',),
    )
    if cursor.fetchone():
        return False

    today = datetime.date.today()

    for email, venue_name, day_offset, guest_count, total, advance, status in DEMO_ACTIVITY_BOOKINGS:
        customer_id = user_ids.get(email)
        venue_id = venue_ids.get(venue_name)
        if not customer_id or not venue_id:
            continue

        event_date = today + datetime.timedelta(days=day_offset)
        cursor.execute(
            "SELECT id FROM bookings WHERE customer_id = %s AND venue_id = %s AND event_date = %s",
            (customer_id, venue_id, event_date),
        )
        if cursor.fetchone():
            continue

        cursor.execute("""
            INSERT INTO bookings (
                customer_id, venue_id, event_date, guest_count, total_amount,
                advance_paid, status
            ) VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (customer_id, venue_id, event_date, guest_count, total, advance, status))

    for email, venue_name, event_type_name, day_offset, guest_count, total, status, message in DEMO_ACTIVITY_QUOTATIONS:
        customer_id = user_ids.get(email)
        venue_id = venue_ids.get(venue_name)
        if not customer_id or not venue_id:
            continue

        event_date = today + datetime.timedelta(days=day_offset)
        cursor.execute(
            "SELECT id FROM quotations WHERE customer_id = %s AND venue_id = %s AND event_date = %s",
            (customer_id, venue_id, event_date),
        )
        if cursor.fetchone():
            continue

        cursor.execute("""
            INSERT INTO quotations (
                customer_id, venue_id, event_type_id, event_date, guest_count,
                message, total_amount, status
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            customer_id, venue_id, event_type_ids.get(event_type_name), event_date,
            guest_count, f'{DEMO_PIPELINE_MARKER}: {message}', total, status,
        ))

    for title, message in DEMO_ACTIVITY_NOTIFICATIONS:
        cursor.execute(
            "SELECT id FROM notifications WHERE user_id = %s AND title = %s AND message = %s",
            (owner_id, title, message),
        )
        if cursor.fetchone():
            continue
        cursor.execute(
            "INSERT INTO notifications (user_id, title, message, is_read) VALUES (%s, %s, %s, FALSE)",
            (owner_id, title, message),
        )

    return True


def main():
    connection = get_db_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")
            admin_row = cursor.fetchone()
            approver_id = admin_row['id'] if admin_row else None

            user_ids = {}
            for full_name, email, phone, password, role in DEMO_USERS:
                user_ids[email] = ensure_user(
                    cursor, full_name, email, phone, password, role,
                    approved_by=approver_id if role == 'venue_owner' else None,
                )

            owner_id = user_ids['owner@venuehub.rw']

            cursor.execute("SELECT id, name FROM event_types")
            event_type_ids = {row['name']: row['id'] for row in cursor.fetchall()}
            cursor.execute("SELECT id, name FROM facilities")
            facility_ids = {row['name']: row['id'] for row in cursor.fetchall()}

            venue_ids = {}
            for venue in DEMO_VENUES:
                cursor.execute(
                    "SELECT id FROM venues WHERE owner_id = %s AND name = %s",
                    (owner_id, venue['name']),
                )
                existing = cursor.fetchone()
                if existing:
                    venue_id = existing['id']
                    cursor.execute("""
                        UPDATE venues SET description = %s, address = %s, city = %s, state = %s,
                            pincode = %s, capacity_min = %s, capacity_max = %s, base_price = %s,
                            pricing_type = %s, venue_type = %s, status = 'approved', is_active = TRUE
                        WHERE id = %s
                    """, (
                        venue['description'], venue['address'], venue['city'], venue['state'],
                        venue['pincode'], venue['capacity_min'], venue['capacity_max'],
                        venue['base_price'], venue['pricing_type'], venue['venue_type'], venue_id,
                    ))
                else:
                    cursor.execute("""
                        INSERT INTO venues (
                            owner_id, name, description, address, city, state, pincode,
                            capacity_min, capacity_max, base_price, pricing_type, venue_type,
                            status, is_active
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'approved', TRUE)
                    """, (
                        owner_id, venue['name'], venue['description'], venue['address'],
                        venue['city'], venue['state'], venue['pincode'], venue['capacity_min'],
                        venue['capacity_max'], venue['base_price'], venue['pricing_type'],
                        venue['venue_type'],
                    ))
                    venue_id = cursor.lastrowid

                venue_ids[venue['name']] = venue_id

                for event_name in venue['event_types']:
                    event_type_id = event_type_ids.get(event_name)
                    if event_type_id:
                        cursor.execute(
                            "INSERT IGNORE INTO venue_event_types (venue_id, event_type_id) VALUES (%s, %s)",
                            (venue_id, event_type_id),
                        )

                for facility_name in venue['facilities']:
                    facility_id = facility_ids.get(facility_name)
                    if facility_id:
                        cursor.execute(
                            "INSERT IGNORE INTO venue_facilities (venue_id, facility_id) VALUES (%s, %s)",
                            (venue_id, facility_id),
                        )

                cursor.execute("SELECT COUNT(*) AS total FROM venue_images WHERE venue_id = %s", (venue_id,))
                if cursor.fetchone()['total'] == 0:
                    for index, filename in enumerate(venue['images']):
                        cursor.execute("""
                            INSERT INTO venue_images (venue_id, image_url, is_primary, sort_order)
                            VALUES (%s, %s, %s, %s)
                        """, (venue_id, f'/uploads/seed/{filename}', 'TRUE' if index == 0 else 'FALSE', index))

                cursor.execute("SELECT COUNT(*) AS total FROM venue_pricing WHERE venue_id = %s", (venue_id,))
                if cursor.fetchone()['total'] == 0:
                    for pricing_type, item_name, price, is_optional in venue['pricing']:
                        cursor.execute("""
                            INSERT INTO venue_pricing (venue_id, pricing_type, item_name, price, is_optional)
                            VALUES (%s, %s, %s, %s, %s)
                        """, (venue_id, pricing_type, item_name, price, is_optional))

            for email, venue_name, rating, comment in DEMO_REVIEWS:
                customer_id = user_ids[email]
                venue_id = venue_ids[venue_name]
                cursor.execute(
                    "SELECT id FROM reviews WHERE customer_id = %s AND venue_id = %s",
                    (customer_id, venue_id),
                )
                if cursor.fetchone():
                    continue

                event_date = datetime.date(2025, 8, 15)
                cursor.execute(
                    "SELECT id FROM bookings WHERE customer_id = %s AND venue_id = %s AND event_date = %s",
                    (customer_id, venue_id, event_date),
                )
                booking = cursor.fetchone()
                if booking:
                    booking_id = booking['id']
                else:
                    cursor.execute("""
                        INSERT INTO bookings (
                            customer_id, venue_id, event_date, guest_count, total_amount,
                            advance_paid, status
                        ) VALUES (%s, %s, %s, %s, %s, %s, 'completed')
                    """, (customer_id, venue_id, event_date, 150, 1500000, 450000))
                    booking_id = cursor.lastrowid

                cursor.execute("""
                    INSERT INTO reviews (venue_id, customer_id, booking_id, rating, comment)
                    VALUES (%s, %s, %s, %s, %s)
                """, (venue_id, customer_id, booking_id, rating, comment))

            seeded_activity = seed_dashboard_activity(
                cursor, user_ids, venue_ids, event_type_ids, owner_id
            )

        print('Demo data seeded successfully.')
        if seeded_activity:
            print('Recent bookings, quotation pipeline, and owner notifications added.')
        else:
            print('Recent dashboard activity already present; skipped.')
        print('Customer: customer@venuehub.rw / Customer@123')
        print('Owner   : owner@venuehub.rw / Owner@123')
        print('Admin   : admin@venuehub.rw / Admin@123')
    finally:
        connection.close()


if __name__ == '__main__':
    main()
