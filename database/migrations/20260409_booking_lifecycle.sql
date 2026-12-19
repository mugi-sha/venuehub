-- Booking lifecycle hardening (additive, non-destructive, MySQL 8 compatible).
-- Creates booking history and adds cancellation/completion metadata.
-- Safe to re-run: each ALTER is guarded by information_schema.

CREATE TABLE IF NOT EXISTS booking_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL,
    previous_status VARCHAR(40) NULL,
    new_status VARCHAR(40) NOT NULL,
    actor_user_id INT NULL,
    actor_role VARCHAR(20) NULL,
    reason VARCHAR(500) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_booking_history_booking (booking_id, created_at),
    INDEX idx_booking_history_actor (actor_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @db := DATABASE();

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'cancellation_reason') = 0,
    'ALTER TABLE bookings ADD COLUMN cancellation_reason VARCHAR(500) NULL AFTER status',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'cancelled_at') = 0,
    'ALTER TABLE bookings ADD COLUMN cancelled_at DATETIME NULL AFTER cancellation_reason',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'cancelled_by') = 0,
    'ALTER TABLE bookings ADD COLUMN cancelled_by INT NULL AFTER cancelled_at',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'completed_at') = 0,
    'ALTER TABLE bookings ADD COLUMN completed_at DATETIME NULL AFTER cancelled_by',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Preserve existing values and add cancellation_requested for future approval-based policy.
ALTER TABLE bookings
    MODIFY COLUMN status ENUM('confirmed', 'cancellation_requested', 'cancelled', 'completed') NOT NULL DEFAULT 'confirmed';

-- Optional FK for cancelled_by. Uncomment only if no equivalent FK exists.
-- ALTER TABLE bookings ADD CONSTRAINT fk_bookings_cancelled_by
--     FOREIGN KEY (cancelled_by) REFERENCES users(id) ON DELETE SET NULL;
