import os

from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from app.database import get_db_connection
from app.routes.auth import auth_bp
from app.routes.venues import venues_bp
from app.routes.event_types import event_types_bp
from app.routes.facilities import facilities_bp
from app.routes.pricing import pricing_bp
from app.routes.availability import availability_bp
from app.routes.quotations import quotations_bp
from app.routes.bookings import bookings_bp
from app.routes.reviews import reviews_bp
from app.routes.wishlist import wishlist_bp
from app.routes.notifications import notifications_bp
from app.routes.admin import admin_bp
from app.routes.venue_images import venue_images_bp, admin_venue_images_bp
from app.routes.admin_invitations import admin_invites_bp
from app.routes.owner_onboarding import admin_owner_bp, owner_onboarding_bp
from app.services.image_storage import validate_image_storage_at_startup


def create_app():
    """
    Application factory function to initialize and configure the Flask app.
    """
    app = Flask(__name__)

    upload_folder = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'uploads')
    os.makedirs(upload_folder, exist_ok=True)
    app.config['UPLOAD_FOLDER'] = upload_folder
    app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024

    # CORS: restrict allowed origins via CORS_ALLOWED_ORIGINS (comma-separated)
    # in production. Local development keeps the previous permissive default
    # because the Vite proxy uses the same origin.
    allowed_origins = [
        origin.strip()
        for origin in os.getenv('CORS_ALLOWED_ORIGINS', '').split(',')
        if origin.strip()
    ]
    is_production = os.getenv('FLASK_ENV', '').strip().lower() == 'production' or \
        os.getenv('APP_ENV', '').strip().lower() == 'production'
    if allowed_origins:
        CORS(app, resources={r"/api/*": {"origins": allowed_origins}})
    elif is_production:
        CORS(app, resources={r"/api/*": {"origins": []}})
    else:
        CORS(app)

    # Validate cloud image-storage configuration at startup. All three ImageKit
    # values may be empty (uploads disabled), but a partial configuration fails
    # fast with a safe message that never includes credentials.
    validate_image_storage_at_startup()

    # Register Blueprints
    app.register_blueprint(auth_bp, url_prefix='/api/auth')
    app.register_blueprint(venues_bp, url_prefix='/api/venues')
    app.register_blueprint(venue_images_bp, url_prefix='/api/venues')
    app.register_blueprint(event_types_bp, url_prefix='/api/event-types')
    app.register_blueprint(facilities_bp, url_prefix='/api/facilities')
    app.register_blueprint(pricing_bp, url_prefix='/api/venues')
    app.register_blueprint(availability_bp, url_prefix='/api/venues')
    app.register_blueprint(quotations_bp, url_prefix='/api')
    app.register_blueprint(bookings_bp, url_prefix='/api')
    app.register_blueprint(reviews_bp, url_prefix='/api')
    app.register_blueprint(wishlist_bp, url_prefix='/api')
    app.register_blueprint(notifications_bp, url_prefix='/api')
    app.register_blueprint(admin_bp, url_prefix='/api/admin')
    app.register_blueprint(admin_venue_images_bp, url_prefix='/api/admin')
    app.register_blueprint(admin_invites_bp, url_prefix='/api/admin')
    app.register_blueprint(owner_onboarding_bp, url_prefix='/api/owner-applications')
    app.register_blueprint(admin_owner_bp, url_prefix='/api/admin')

    @app.route('/uploads/<path:filename>', methods=['GET'])
    def serve_upload(filename):
        return send_from_directory(app.config['UPLOAD_FOLDER'], filename)

    # Health check route to verify backend server status
    @app.route('/api/health', methods=['GET'])
    def health_check():
        return jsonify({
            "status": "success",
            "message": "WeBook backend is running"
        }), 200

    # Database connectivity test endpoint
    @app.route('/api/db-test', methods=['GET'])
    def db_test():
        connection = None
        try:
            connection = get_db_connection()
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1 AS result;")
                data = cursor.fetchone()
            return jsonify({
                "status": "success",
                "message": "Database connection successful",
                "data": data
            }), 200
        except Exception as e:
            return jsonify({
                "status": "error",
                "message": "Database connection failed",
                "details": str(e)
            }), 500
        finally:
            if connection:
                connection.close()

    return app


