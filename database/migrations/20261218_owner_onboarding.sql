-- ============================================================
-- VenueHub migration: administrator-controlled venue-owner onboarding
-- Date: 2026-12-18
--
-- Additive and data-preserving. Run against an existing venuehub database.
-- Fresh installs should use database/schema.sql instead; it already contains
-- the same definitions.
-- ============================================================

SET @db_name = DATABASE();

-- 1. users.status gains the explicit revoked state used by admin actions.
ALTER TABLE users
  MODIFY COLUMN status ENUM('active', 'inactive', 'suspended', 'revoked')
  NOT NULL DEFAULT 'active';

-- 2. Owner onboarding state columns on the existing users table.
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'onboarding_status'),
  'SELECT 1',
  "ALTER TABLE users ADD COLUMN onboarding_status ENUM('not_applicant','application_pending','approved','rejected','invitation_pending','active','suspended','access_revoked') NOT NULL DEFAULT 'not_applicant' AFTER status"
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'approved_by'),
  'SELECT 1',
  'ALTER TABLE users ADD COLUMN approved_by INT NULL AFTER onboarding_status'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'approved_at'),
  'SELECT 1',
  'ALTER TABLE users ADD COLUMN approved_at DATETIME NULL AFTER approved_by'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'owner_rejection_reason'),
  'SELECT 1',
  'ALTER TABLE users ADD COLUMN owner_rejection_reason VARCHAR(500) NULL AFTER approved_at'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'email_verified_at'),
  'SELECT 1',
  'ALTER TABLE users ADD COLUMN email_verified_at DATETIME NULL AFTER owner_rejection_reason'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users'
           AND INDEX_NAME = 'idx_users_onboarding'),
  'SELECT 1',
  'ALTER TABLE users ADD INDEX idx_users_onboarding (role, onboarding_status)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users'
           AND CONSTRAINT_NAME = 'fk_users_approved_by'
           AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'SELECT 1',
  'ALTER TABLE users ADD CONSTRAINT fk_users_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Backfill owners that were already active before this workflow existed.
--    Their historical approver is attributed to an existing administrator
--    (or to the owner themselves when no administrator row exists).
SELECT id INTO @backfill_admin_id FROM users WHERE role = 'admin' LIMIT 1;

UPDATE users
SET onboarding_status = 'active',
    approved_by = COALESCE(approved_by, @backfill_admin_id, id),
    approved_at = COALESCE(approved_at, created_at, NOW()),
    email_verified_at = COALESCE(email_verified_at, created_at, NOW())
WHERE role = 'venue_owner'
  AND status = 'active'
  AND (onboarding_status = 'not_applicant' OR approved_by IS NULL OR approved_at IS NULL);

-- 4. Owner applications: one record per applicant, no duplicate user rows.
CREATE TABLE IF NOT EXISTS owner_applications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    business_name VARCHAR(150) NOT NULL,
    business_registration_number VARCHAR(100) NULL,
    business_address VARCHAR(255) NOT NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NULL,
    identity_document_type VARCHAR(50) NULL,
    identity_reference VARCHAR(50) NULL,
    message TEXT NULL,
    status ENUM('pending', 'approved', 'rejected', 'activated', 'revoked') NOT NULL DEFAULT 'pending',
    rejection_reason VARCHAR(500) NULL,
    reviewed_by INT NULL,
    reviewed_at DATETIME NULL,
    activated_at DATETIME NULL,
    activation_token_hash CHAR(64) NULL,
    activation_expires_at DATETIME NULL,
    activation_attempts INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_owner_application_user (user_id),
    INDEX idx_owner_application_email (email),
    INDEX idx_owner_application_status (status, created_at),
    INDEX idx_owner_application_token (activation_token_hash),
    CONSTRAINT fk_owner_application_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_owner_application_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. Complete administrative/onboarding transition history.
CREATE TABLE IF NOT EXISTS owner_application_history (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    application_id INT NULL,
    user_id INT NULL,
    actor_user_id INT NULL,
    previous_status VARCHAR(40) NULL,
    new_status VARCHAR(40) NOT NULL,
    reason VARCHAR(500) NULL,
    metadata_json JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_owner_app_history_application (application_id, created_at),
    INDEX idx_owner_app_history_user (user_id, created_at),
    CONSTRAINT fk_owner_app_history_application FOREIGN KEY (application_id) REFERENCES owner_applications(id) ON DELETE CASCADE,
    CONSTRAINT fk_owner_app_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_owner_app_history_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Migration complete. Existing users, venues, quotations and bookings are
-- untouched apart from the additive onboarding state backfill above.
