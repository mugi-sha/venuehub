"""Create or update the VenueHub API service on Render.

This script is used by GitHub Actions and can also be run locally. It reads all
credentials from environment variables and never writes them to the repository.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE_URL = 'https://api.render.com/v1'


def required(name, default=''):
    value = os.getenv(name, default).strip()
    if not value:
        raise RuntimeError(f'Missing required environment variable: {name}')
    return value


def api(method, path, body=None):
    data = json.dumps(body).encode('utf-8') if body is not None else None
    request = urllib.request.Request(
        f'{BASE_URL}{path}',
        data=data,
        method=method,
        headers={
            'Accept': 'application/json',
            'Authorization': f'Bearer {required("RENDER_API_KEY")}',
            'Content-Type': 'application/json',
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            payload = response.read().decode('utf-8')
            return json.loads(payload) if payload else None
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode('utf-8', errors='replace')[:800]
        raise RuntimeError(f'{method} {path} failed ({exc.code}): {detail}') from exc


def unwrap(item):
    if isinstance(item, dict):
        for key in ('service', 'owner', 'deploy'):
            if key in item and isinstance(item[key], dict):
                return item[key]
    return item


def collection(payload):
    if isinstance(payload, list):
        return [unwrap(item) for item in payload]
    if isinstance(payload, dict):
        for key in ('data', 'services', 'owners', 'deploys'):
            if isinstance(payload.get(key), list):
                return [unwrap(item) for item in payload[key]]
    return []


def resolve_owner_id():
    configured = os.getenv('RENDER_OWNER_ID', '').strip()
    if configured:
        return configured
    owners = collection(api('GET', '/owners?limit=50'))
    if not owners:
        raise RuntimeError('No Render workspaces found for this API key')
    return owners[0]['id']


def build_env_vars():
    env_vars = [
        {'key': 'FLASK_ENV', 'value': 'production'},
        {'key': 'DB_ENGINE', 'value': 'postgresql'},
        {'key': 'DB_HOST', 'value': required('NEON_HOST')},
        {'key': 'DB_PORT', 'value': os.getenv('NEON_PORT', '5432').strip()},
        {'key': 'DB_USER', 'value': required('NEON_USER')},
        {'key': 'DB_PASSWORD', 'value': required('NEON_PASSWORD')},
        {'key': 'DB_NAME', 'value': required('NEON_DB_NAME', 'neondb')},
        {'key': 'DB_SSLMODE', 'value': os.getenv('NEON_SSLMODE', 'require').strip()},
        {'key': 'JWT_SECRET_KEY', 'value': required('JWT_SECRET_KEY')},
        {'key': 'SECRET_KEY', 'value': required('SECRET_KEY')},
        {
            'key': 'CORS_ALLOWED_ORIGINS',
            'value': os.getenv('CORS_ALLOWED_ORIGINS', 'https://webook.rw,https://www.webook.rw'),
        },
        {'key': 'IMAGEKIT_PUBLIC_KEY', 'value': required('IMAGEKIT_PUBLIC_KEY')},
        {'key': 'IMAGEKIT_PRIVATE_KEY', 'value': required('IMAGEKIT_PRIVATE_KEY')},
        {'key': 'IMAGEKIT_URL_ENDPOINT', 'value': required('IMAGEKIT_URL_ENDPOINT')},
        {'key': 'APP_BASE_URL', 'value': os.getenv('APP_BASE_URL', 'https://webook.rw')},
    ]
    # Email sending is enabled only when an SMTP app password is available.
    # Without it, notifications are still stored in the database.
    smtp_pass = os.getenv('SMTP_PASS', '').strip()
    if smtp_pass:
        env_vars.extend([
            {'key': 'SMTP_HOST', 'value': 'smtp.gmail.com'},
            {'key': 'SMTP_PORT', 'value': '587'},
            {'key': 'SMTP_USER', 'value': 'mugishadavid910@gmail.com'},
            {'key': 'SMTP_PASS', 'value': smtp_pass},
            {'key': 'SMTP_FROM', 'value': 'mugishadavid910@gmail.com'},
            {'key': 'SMTP_USE_TLS', 'value': 'true'},
        ])
    else:
        print('SMTP_PASS not set; deploying with database-only notifications.')
    return env_vars


def find_service(name):
    services = collection(api('GET', '/services?limit=100'))
    for service in services:
        if service.get('name') == name:
            return service
    return None


def service_details():
    return {
        'runtime': 'python',
        'plan': os.getenv('RENDER_PLAN', 'free').strip(),
        'region': os.getenv('RENDER_REGION', 'singapore').strip(),
        'numInstances': 1,
        'healthCheckPath': '/api/health',
        'envSpecificDetails': {
            'buildCommand': 'pip install -r requirements.txt',
            'startCommand': 'gunicorn run:app --bind 0.0.0.0:$PORT --workers 2 --timeout 120',
        },
    }


def wait_for_deploy(service_id):
    for attempt in range(30):
        deploys = collection(api('GET', f'/services/{service_id}/deploys?limit=1'))
        if not deploys:
            print('Deploy queued; no deploy record yet.')
            time.sleep(10)
            continue
        status = deploys[0].get('status', 'unknown')
        print(f'Deploy status: {status}')
        if status in ('succeeded', 'live'):
            return True
        if status in ('failed', 'build_failed', 'canceled', 'cancelled'):
            return False
        time.sleep(10)
    print('Deploy did not finish within the wait window; check the Render dashboard.')
    return False


def main():
    service_name = os.getenv('RENDER_SERVICE_NAME', 'venuehub-api').strip()
    owner_id = resolve_owner_id()
    env_vars = build_env_vars()
    existing = find_service(service_name)

    if existing:
        service_id = existing['id']
        print(f'Updating Render service {service_name} ({service_id})')
        api('PUT', f'/services/{service_id}/env-vars', env_vars)
        api('PUT', f'/services/{service_id}', {'serviceDetails': service_details()})
    else:
        body = {
            'type': 'web',
            'name': service_name,
            'ownerId': owner_id,
            'repo': required('GITHUB_REPO_URL'),
            'branch': 'main',
            'rootDir': 'backend',
            'autoDeployTrigger': 'commit',
            'serviceDetails': service_details(),
            'envVars': env_vars,
        }
        created = api('POST', '/services', body)
        service = unwrap(created)
        service_id = service['id']
        print(f'Created Render service {service_name} ({service_id})')

    details = unwrap(api('GET', f'/services/{service_id}'))
    print('Service URL:', details.get('serviceUrl') or details.get('url') or '<pending>')

    if not wait_for_deploy(service_id):
        print('ERROR: Render deployment did not complete successfully.')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
