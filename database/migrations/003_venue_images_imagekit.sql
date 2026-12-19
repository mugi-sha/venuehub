-- VenueHub ImageKit image-management migration
-- Incrementally extends venue_images with provider metadata and moderation,
-- adds short-lived upload sessions and a provider cleanup queue.
-- Safe to run more than once.

USE venuehub;

-- ------------------------------------------------------------
-- 1. Extend venue_images
-- ------------------------------------------------------------

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN provider VARCHAR(32) NOT NULL DEFAULT ''local'' AFTER venue_id',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'provider'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN file_id VARCHAR(255) NULL AFTER provider',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'file_id'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN file_path VARCHAR(512) NULL AFTER file_id',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'file_path'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN thumbnail_url VARCHAR(512) NULL AFTER file_path',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'thumbnail_url'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN original_filename VARCHAR(255) NULL AFTER thumbnail_url',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'original_filename'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN size_bytes BIGINT UNSIGNED NULL AFTER original_filename',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'size_bytes'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN image_format VARCHAR(16) NULL AFTER size_bytes',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'image_format'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN width INT UNSIGNED NULL AFTER image_format',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'width'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN height INT UNSIGNED NULL AFTER width',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'height'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN uploaded_by INT NULL AFTER height',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'uploaded_by'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN moderation_status ENUM(''pending'', ''approved'', ''rejected'') NOT NULL DEFAULT ''approved'' AFTER uploaded_by',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'moderation_status'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN moderation_note VARCHAR(255) NULL AFTER moderation_status',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'moderation_note'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN moderated_by INT NULL AFTER moderation_note',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'moderated_by'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN moderated_at DATETIME NULL AFTER moderated_by',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'moderated_at'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Existing rows are trusted local seed/demo images.
UPDATE venue_images
SET provider = 'local', moderation_status = 'approved'
WHERE file_id IS NULL AND provider = 'local' AND moderation_status = 'pending';

-- Widen image_url for provider URLs (ImageKit URLs are longer than 255).
SET @sql = (
    SELECT IF(
        CHARACTER_MAXIMUM_LENGTH < 512,
        'ALTER TABLE venue_images MODIFY COLUMN image_url VARCHAR(512) NOT NULL',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'image_url'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 2. Uniqueness and lookup indexes
-- ------------------------------------------------------------

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD UNIQUE KEY uniq_venue_images_provider_file (provider, file_id)',
        'SELECT 1'
    )
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND INDEX_NAME = 'uniq_venue_images_provider_file'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD INDEX idx_venue_images_file_id (file_id)',
        'SELECT 1'
    )
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND INDEX_NAME = 'idx_venue_images_file_id'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD INDEX idx_venue_images_moderation (venue_id, moderation_status, sort_order)',
        'SELECT 1'
    )
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND INDEX_NAME = 'idx_venue_images_moderation'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD CONSTRAINT fk_venue_images_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL',
        'SELECT 1'
    )
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND CONSTRAINT_NAME = 'fk_venue_images_uploader'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD CONSTRAINT fk_venue_images_moderator FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL',
        'SELECT 1'
    )
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND CONSTRAINT_NAME = 'fk_venue_images_moderator'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- One primary image per venue. NULLs are distinct in a unique index, so
-- non-primary rows do not conflict.
SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD COLUMN primary_venue_slot INT GENERATED ALWAYS AS (CASE WHEN is_primary = 1 THEN venue_id ELSE NULL END) STORED',
        'SELECT 1'
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND COLUMN_NAME = 'primary_venue_slot'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE venue_images ADD UNIQUE KEY uniq_venue_images_primary (primary_venue_slot)',
        'SELECT 1'
    )
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'venue_images' AND INDEX_NAME = 'uniq_venue_images_primary'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 3. Short-lived upload sessions
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS image_upload_sessions (
    id CHAR(36) NOT NULL PRIMARY KEY,
    venue_id INT NOT NULL,
    user_id INT NOT NULL,
    provider VARCHAR(32) NOT NULL DEFAULT 'imagekit',
    token VARCHAR(128) NOT NULL,
    folder VARCHAR(512) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    declared_mime VARCHAR(100) NOT NULL,
    declared_size BIGINT UNSIGNED NOT NULL,
    status ENUM('pending', 'finalized', 'expired') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    finalized_at DATETIME NULL,
    UNIQUE KEY uniq_upload_sessions_token (token),
    KEY idx_upload_sessions_venue_status (venue_id, status),
    KEY idx_upload_sessions_user (user_id),
    CONSTRAINT fk_upload_sessions_venue FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    CONSTRAINT fk_upload_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- 4. Remote asset cleanup queue (orphan reconciliation)
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS image_cleanup_queue (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    provider VARCHAR(32) NOT NULL,
    file_id VARCHAR(255) NOT NULL,
    reason VARCHAR(255) NULL,
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    last_error VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_cleanup_provider_file (provider, file_id),
    KEY idx_cleanup_attempts (attempts, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
