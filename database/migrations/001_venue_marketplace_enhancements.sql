-- VenueHub marketplace enhancement migration
-- Adds pricing/venue classifications, gallery ordering, and master seed data.
-- Safe to run more than once.

USE venuehub;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venues ADD COLUMN pricing_type ENUM(''fixed'', ''semi_fixed'', ''negotiable'') NOT NULL DEFAULT ''fixed'' AFTER base_price',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venues' AND COLUMN_NAME = 'pricing_type'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venues ADD COLUMN venue_type ENUM(''indoor'', ''outdoor'', ''both'') NOT NULL DEFAULT ''both'' AFTER pricing_type',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venues' AND COLUMN_NAME = 'venue_type'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN sort_order INT NOT NULL DEFAULT 0 AFTER is_primary',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'sort_order'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venues ADD INDEX idx_venues_pricing_type (pricing_type)',
        'SELECT 1'
    )
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venues' AND INDEX_NAME = 'idx_venues_pricing_type'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venues ADD INDEX idx_venues_venue_type (venue_type)',
        'SELECT 1'
    )
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venues' AND INDEX_NAME = 'idx_venues_venue_type'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

INSERT INTO event_types (name, description) VALUES
    ('Wedding', 'Wedding ceremonies and receptions'),
    ('Reception', 'Post-wedding receptions and dinners'),
    ('Engagement', 'Engagement and introduction ceremonies'),
    ('Corporate Event', 'Conferences, launches, and team events'),
    ('Birthday Party', 'Birthday celebrations for all ages'),
    ('Anniversary', 'Wedding and relationship anniversaries'),
    ('Baby Shower', 'Baby shower and welcome celebrations'),
    ('Graduation Party', 'Graduation and achievement celebrations'),
    ('Cultural Event', 'Cultural performances and community gatherings'),
    ('Conference', 'Business conferences and seminars')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO facilities (name, icon) VALUES
    ('Air Conditioning', '❄️'),
    ('Parking', '🅿️'),
    ('Catering', '🍽️'),
    ('Wi-Fi', '📶'),
    ('Sound System', '🔊'),
    ('Stage', '🎭'),
    ('Bridal Suite', '👰'),
    ('Swimming Pool', '🏊'),
    ('Garden / Lawn', '🌿'),
    ('Backup Generator', '⚡'),
    ('Security', '🛡️'),
    ('Wheelchair Access', '♿'),
    ('Bar Area', '🥂'),
    ('Dance Floor', '💃'),
    ('Valet Parking', '🚗')
ON DUPLICATE KEY UPDATE icon = VALUES(icon);
