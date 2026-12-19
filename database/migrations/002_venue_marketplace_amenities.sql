-- VenueHub marketplace amenities migration
-- Adds amenities used by the redesigned filter sidebar and links them to
-- existing demo venues so the filters return meaningful results.
-- Safe to run more than once.

USE venuehub;

INSERT INTO facilities (name, icon) VALUES
    ('Decoration', '🎀'),
    ('Accommodation', '🛏️'),
    ('Restrooms', '🚻')
ON DUPLICATE KEY UPDATE icon = VALUES(icon);

INSERT IGNORE INTO venue_facilities (venue_id, facility_id)
SELECT v.id, f.id
FROM venues v
JOIN facilities f ON f.name IN ('Decoration', 'Restrooms')
WHERE v.status = 'approved';

INSERT IGNORE INTO venue_facilities (venue_id, facility_id)
SELECT v.id, f.id
FROM venues v
JOIN facilities f ON f.name = 'Accommodation'
WHERE v.name IN (
    'The Grand Ballroom',
    'Lakeview Garden Estate',
    'Royal Courtyard Hall',
    'Heritage Conference Centre',
    'Amahoro Convention Centre'
);
