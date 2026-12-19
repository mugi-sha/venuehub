"""Entry point for the VenueHub Flask backend.

Can be run directly with `python run.py` (development) or via Gunicorn
for production hosting on Render, Heroku, etc.

Usage:
    python run.py                                          # development
    gunicorn run:app                                     # production (Gunicorn)
    gunicorn backend.app:create_app                     # production alternative
"""
import os
from app import create_app

# Determine the port: Render sets $PORT, fall back to 5000
port = int(os.getenv('PORT', 5000))

# Determine the environment
flask_env = os.getenv('FLASK_ENV', 'development').lower()
debug = flask_env != 'production' and os.getenv('FLASK_DEBUG', '').lower() != 'false'

app = create_app()

if __name__ == '__main__':
    # Development: run with Flask's built server
    app.run(host='0.0.0.0', port=port, debug=debug)
# When used with Gunicorn, the `app` object is imported directly
