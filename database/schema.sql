-- ============================================================
-- VenueHub MySQL Database Schema
-- Smart Venue Discovery, Comparison & Event Booking Platform
-- ============================================================

CREATE DATABASE IF NOT EXISTS venuehub;
USE venuehub;

-- ============================================================
-- DROP TABLES IN SAFE REVERSE DEPENDENCY ORDER
-- ============================================================
DROP TABLE IF EXISTS admin_audit_logs;
DROP TABLE IF EXISTS admin_invitations;
DROP TABLE IF EXISTS owner_application_history;
DROP TABLE IF EXISTS owner_applications;
DROP TABLE IF EXISTS image_upload_sessions;
DROP TABLE IF EXISTS image_cleanup_queue;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS wishlist;
DROP TABLE IF EXISTS booking_history;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS quotation_items;
DROP TABLE IF EXISTS quotations;
DROP TABLE IF EXISTS availability;
DROP TABLE IF EXISTS venue_pricing;
DROP TABLE IF EXISTS venue_facilities;
DROP TABLE IF EXISTS facilities;
DROP TABLE IF EXISTS venue_event_types;
DROP TABLE IF EXISTS event_types;
DROP TABLE IF EXISTS venue_images;
DROP TABLE IF EXISTS venues;
DROP TABLE IF EXISTS users;

-- ============================================================
-- 1. USERS TABLE
-- Stores accounts for Customers, Venue Owners, and Admins
-- ============================================================
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    role ENUM('customer', 'venue_owner', 'admin') NOT NULL DEFAULT 'customer',
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    phone VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    status ENUM('active', 'inactive', 'suspended', 'revoked') NOT NULL DEFAULT 'active',
    onboarding_status ENUM('not_applicant', 'application_pending', 'approved', 'rejected', 'invitation_pending', 'active', 'suspended', 'access_revoked') NOT NULL DEFAULT 'not_applicant',
    approved_by INT NULL,
    approved_at DATETIME NULL,
    owner_rejection_reason VARCHAR(500) NULL,
    email_verified_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_role (role),
    INDEX idx_users_email (email),
    INDEX idx_users_onboarding (role, onboarding_status),
    CONSTRAINT fk_users_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 1B. VENUE OWNER APPLICATIONS
-- One application per applicant email; approved applications carry the
-- single-use activation token hash used to complete owner onboarding.
-- ============================================================
CREATE TABLE owner_applications (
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

-- ============================================================
-- 1C. OWNER APPLICATION / ACCESS HISTORY
-- Tracks every administrative onboarding/access transition.
-- ============================================================
CREATE TABLE owner_application_history (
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

-- ============================================================
-- 2. VENUES TABLE
-- Stores event venue listings created by Venue Owners
-- ============================================================
CREATE TABLE venues (
    id INT AUTO_INCREMENT PRIMARY KEY,
    owner_id INT NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    address VARCHAR(255) NOT NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    pincode VARCHAR(20),
    capacity_min INT NOT NULL DEFAULT 0,
    capacity_max INT NOT NULL,
    base_price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    pricing_type ENUM('fixed', 'semi_fixed', 'negotiable') NOT NULL DEFAULT 'fixed',
    venue_type ENUM('indoor', 'outdoor', 'both') NOT NULL DEFAULT 'both',
    status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_venues_city (city),
    INDEX idx_venues_status (status),
    INDEX idx_venues_capacity (capacity_min, capacity_max),
    INDEX idx_venues_price (base_price),
    INDEX idx_venues_pricing_type (pricing_type),
    INDEX idx_venues_venue_type (venue_type),
    INDEX idx_venues_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 3. VENUE_IMAGES TABLE
-- Stores image metadata only; binaries live in ImageKit or local uploads.
-- `primary_venue_slot` plus its unique index enforces at most one primary
-- image per venue while allowing any number of non-primary rows (NULLs).
-- ============================================================
CREATE TABLE venue_images (
    id INT AUTO_INCREMENT PRIMARY KEY,
    venue_id INT NOT NULL,
    provider VARCHAR(32) NOT NULL DEFAULT 'local',
    file_id VARCHAR(255) NULL,
    file_path VARCHAR(512) NULL,
    thumbnail_url VARCHAR(512) NULL,
    original_filename VARCHAR(255) NULL,
    size_bytes BIGINT UNSIGNED NULL,
    image_format VARCHAR(16) NULL,
    width INT UNSIGNED NULL,
    height INT UNSIGNED NULL,
    uploaded_by INT NULL,
    moderation_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'approved',
    moderation_note VARCHAR(255) NULL,
    moderated_by INT NULL,
    moderated_at DATETIME NULL,
    image_url VARCHAR(512) NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0,
    caption VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    primary_venue_slot INT GENERATED ALWAYS AS (
        CASE WHEN is_primary = 1 THEN venue_id ELSE NULL END
    ) STORED,
    CONSTRAINT fk_venue_images_venue FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    CONSTRAINT fk_venue_images_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_venue_images_moderator FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE KEY uniq_venue_images_primary (primary_venue_slot),
    UNIQUE KEY uniq_venue_images_provider_file (provider, file_id),
    INDEX idx_venue_images_venue (venue_id),
    INDEX idx_venue_images_file_id (file_id),
    INDEX idx_venue_images_moderation (venue_id, moderation_status, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 3a. IMAGE_UPLOAD_SESSIONS TABLE
-- Short-lived server-side records for direct-to-ImageKit browser uploads.
-- ============================================================
CREATE TABLE image_upload_sessions (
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

-- ============================================================
-- 3b. IMAGE_CLEANUP_QUEUE TABLE
-- Tracks remote assets whose deletion failed, for retry/reconciliation.
-- ============================================================
CREATE TABLE image_cleanup_queue (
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

-- ============================================================
-- 4. EVENT_TYPES TABLE
-- Master lookup table for supported event types (Wedding, Birthday, etc.)
-- ============================================================
CREATE TABLE event_types (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 5. VENUE_EVENT_TYPES TABLE (Junction Table)
-- Maps many-to-many relationship between Venues and Event Types
-- ============================================================
CREATE TABLE venue_event_types (
    venue_id INT NOT NULL,
    event_type_id INT NOT NULL,
    PRIMARY KEY (venue_id, event_type_id),
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    FOREIGN KEY (event_type_id) REFERENCES event_types(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 6. FACILITIES TABLE
-- Master lookup table for venue amenities (AC, Parking, Catering, etc.)
-- ============================================================
CREATE TABLE facilities (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    icon VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 7. VENUE_FACILITIES TABLE (Junction Table)
-- Maps many-to-many relationship between Venues and Facilities
-- ============================================================
CREATE TABLE venue_facilities (
    venue_id INT NOT NULL,
    facility_id INT NOT NULL,
    PRIMARY KEY (venue_id, facility_id),
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 8. VENUE_PRICING TABLE
-- Stores detailed pricing components for venues
-- ============================================================
CREATE TABLE venue_pricing (
    id INT AUTO_INCREMENT PRIMARY KEY,
    venue_id INT NOT NULL,
    pricing_type ENUM('venue_rental', 'food_per_person', 'decoration', 'dj_music', 'parking', 'other', 'tax') NOT NULL,
    item_name VARCHAR(100) NOT NULL,
    price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    is_optional BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    INDEX idx_venue_pricing_venue (venue_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 9. AVAILABILITY TABLE
-- Tracks venue date availability and blockages
-- ============================================================
CREATE TABLE availability (
    id INT AUTO_INCREMENT PRIMARY KEY,
    venue_id INT NOT NULL,
    date DATE NOT NULL,
    status ENUM('available', 'booked', 'blocked') NOT NULL DEFAULT 'available',
    notes VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_venue_date (venue_id, date),
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    INDEX idx_availability_search (venue_id, date, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 10. QUOTATIONS TABLE
-- Manages quotation requests from Customers and responses from Venue Owners
-- ============================================================
CREATE TABLE quotations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NOT NULL,
    venue_id INT NOT NULL,
    event_type_id INT,
    event_date DATE NOT NULL,
    guest_count INT NOT NULL,
    message TEXT,
    total_amount DECIMAL(10, 2) DEFAULT 0.00,
    status ENUM('pending', 'quoted', 'accepted', 'rejected', 'expired') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    FOREIGN KEY (event_type_id) REFERENCES event_types(id) ON DELETE SET NULL,
    INDEX idx_quotations_customer (customer_id),
    INDEX idx_quotations_venue (venue_id),
    INDEX idx_quotations_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 11. QUOTATION_ITEMS TABLE
-- Detailed line-item breakdown inside a quotation
-- ============================================================
CREATE TABLE quotation_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    quotation_id INT NOT NULL,
    item_name VARCHAR(150) NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    quantity INT NOT NULL DEFAULT 1,
    total_price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
    INDEX idx_quotation_items_quotation (quotation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 12. BOOKINGS TABLE
-- Stores finalized venue bookings
-- ============================================================
CREATE TABLE bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NOT NULL,
    venue_id INT NOT NULL,
    quotation_id INT,
    event_date DATE NOT NULL,
    guest_count INT NOT NULL,
    total_amount DECIMAL(10, 2) NOT NULL,
    advance_paid DECIMAL(10, 2) DEFAULT 0.00,
    status ENUM('confirmed', 'cancellation_requested', 'cancelled', 'completed') NOT NULL DEFAULT 'confirmed',
    cancellation_reason VARCHAR(500) NULL,
    cancelled_at DATETIME NULL,
    cancelled_by INT NULL,
    completed_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE SET NULL,
    FOREIGN KEY (cancelled_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_bookings_customer (customer_id),
    INDEX idx_bookings_venue (venue_id),
    INDEX idx_bookings_status (status),
    INDEX idx_bookings_event_date (event_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 13. REVIEWS TABLE
-- Customer reviews and ratings post-booking
-- ============================================================
CREATE TABLE reviews (
    id INT AUTO_INCREMENT PRIMARY KEY,
    venue_id INT NOT NULL,
    customer_id INT NOT NULL,
    booking_id INT UNIQUE,
    rating TINYINT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL,
    INDEX idx_reviews_venue (venue_id),
    INDEX idx_reviews_customer (customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 14. WISHLIST TABLE
-- Saved favorite venues per customer
-- ============================================================
-- ============================================================
-- 12B. BOOKING HISTORY TABLE
-- Audit trail for booking lifecycle transitions
-- ============================================================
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

CREATE TABLE wishlist (
    id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NOT NULL,
    venue_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_customer_venue (customer_id, venue_id),
    FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (venue_id) REFERENCES venues(id) ON DELETE CASCADE,
    INDEX idx_wishlist_customer (customer_id),
    INDEX idx_wishlist_venue (venue_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 15. NOTIFICATIONS TABLE
-- Platform alerts and status notifications for users
-- ============================================================
CREATE TABLE notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    title VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_notifications_user_read (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================

-- ============================================================
-- 16. ADMIN INVITATIONS TABLE
-- Secure one-time invitations for administrator onboarding
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_invitations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    invited_email VARCHAR(100) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    invited_by INT NULL,
    status ENUM('pending', 'used', 'revoked', 'expired') NOT NULL DEFAULT 'pending',
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    used_by_user_id INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_admin_invitation_token_hash (token_hash),
    INDEX idx_admin_invitation_email_status (invited_email, status),
    INDEX idx_admin_invitation_status_expiry (status, expires_at),
    CONSTRAINT fk_admin_invitation_invited_by FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_admin_invitation_used_by FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- 17. ADMIN AUDIT LOGS TABLE
-- Tracks administrative security-sensitive actions
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    actor_user_id INT NULL,
    action VARCHAR(100) NOT NULL,
    target_type VARCHAR(50) NULL,
    target_id VARCHAR(100) NULL,
    metadata_json JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_admin_audit_actor (actor_user_id, created_at),
    INDEX idx_admin_audit_action (action, created_at),
    CONSTRAINT fk_admin_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- MASTER LOOKUP SEED DATA
-- ============================================================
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
    ('Conference', 'Business conferences and seminars');

INSERT INTO facilities (name, icon) VALUES
    ('Air Conditioning', 'â„ï¸'),
    ('Parking', 'ðŸ…¿ï¸'),
    ('Catering', 'ðŸ½ï¸'),
    ('Wi-Fi', 'ðŸ“¶'),
    ('Sound System', 'ðŸ”Š'),
    ('Stage', 'ðŸŽ­'),
    ('Bridal Suite', 'ðŸ‘°'),
    ('Swimming Pool', 'ðŸŠ'),
    ('Garden / Lawn', 'ðŸŒ¿'),
    ('Backup Generator', 'âš¡'),
    ('Security', 'ðŸ›¡ï¸'),
    ('Wheelchair Access', 'â™¿'),
    ('Bar Area', 'ðŸ¥‚'),
    ('Dance Floor', 'ðŸ’ƒ'),
    ('Valet Parking', 'ðŸš—'),
    ('Decoration', 'ðŸŽ€'),
    ('Accommodation', 'ðŸ›ï¸'),
    ('Restrooms', 'ðŸš»');

