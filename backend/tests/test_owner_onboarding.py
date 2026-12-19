"""Mandatory owner-onboarding and access-control scenarios A-H."""

import json
import uuid

from conftest import auth_headers
from app.auth_utils import generate_jwt_token


PASSWORD = 'OwnerPass123!'


def _application_payload(**overrides):
    suffix = uuid.uuid4().hex[:10]
    payload = {
        'full_name': f'Owner {suffix}',
        'email': f'owner-{suffix}@test.venuehub',
        'phone': f'+2507{int(suffix[:6], 16) % 100000000:08d}',
        'password': PASSWORD,
        'business_name': f'Venues {suffix}',
        'business_address': 'KG 123 St',
        'city': 'Kigali',
        'state': 'Kigali',
        'business_registration_number': f'REG-{suffix}',
        'message': 'Applying to list a wedding venue.',
    }
    payload.update(overrides)
    return payload


def _venue_payload(name='Lifecycle Hall'):
    return {
        'name': name,
        'address': 'KG 456 St',
        'city': 'Kigali',
        'state': 'Kigali',
        'capacity_min': 50,
        'capacity_max': 300,
        'base_price': 500000,
        'is_active': True,
    }


def _submit(client, **overrides):
    payload = _application_payload(**overrides)
    response = client.post('/api/owner-applications', json=payload)
    assert response.status_code == 201, response.get_json()
    return payload, response.get_json()['data']['id']


def _user_by_email(db_connection, email):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """SELECT id, role, status, onboarding_status, approved_by,
               approved_at, email_verified_at FROM users WHERE email = %s""",
            (email,)
        )
        return cursor.fetchone()


def _approve(client, application_id, admin_headers):
    response = client.post(
        f'/api/admin/owner-applications/{application_id}/approve',
        json={},
        headers=admin_headers,
    )
    assert response.status_code == 200, response.get_json()
    return response.get_json()['data']


def _activate(client, token, password=PASSWORD):
    response = client.post('/api/owner-applications/activate', json={
        'token': token,
        'password': password,
    })
    assert response.status_code == 200, response.get_json()
    return response


def _create_active_owner(client, db_connection, admin_headers):
    payload, application_id = _submit(client)
    approval = _approve(client, application_id, admin_headers)
    _activate(client, approval['activation_token'])
    user = _user_by_email(db_connection, payload['email'])
    login = client.post('/api/auth/login', json={
        'email': payload['email'],
        'password': PASSWORD,
    })
    assert login.status_code == 200, login.get_json()
    return {
        'payload': payload,
        'application_id': application_id,
        'user_id': user['id'],
        'token': login.get_json()['token'],
        'headers': auth_headers(login.get_json()['token']),
    }


def _latest_audit(db_connection, action):
    with db_connection.cursor() as cursor:
        cursor.execute(
            """SELECT actor_user_id, target_id, metadata_json
               FROM admin_audit_logs WHERE action = %s ORDER BY id DESC LIMIT 1""",
            (action,)
        )
        row = cursor.fetchone()
    if not row:
        return None
    row['metadata'] = json.loads(row['metadata_json']) if row['metadata_json'] else None
    return row


def test_a_public_registration_cannot_self_assign_owner_or_admin(client, tokens):
    customer_payload = _application_payload(full_name='Public Customer', password=PASSWORD)
    customer_payload.pop('business_name')
    customer_payload.pop('business_address')

    owner_attempt = client.post('/api/auth/register', json={
        **customer_payload,
        'role': 'venue_owner',
    })
    assert owner_attempt.status_code == 400
    assert 'administrator approval' in owner_attempt.get_json()['message'].lower()

    admin_attempt = client.post('/api/auth/register', json={
        **customer_payload,
        'role': 'admin',
    })
    assert admin_attempt.status_code == 400

    customer_headers = auth_headers(tokens['customer'])
    assert client.get('/api/venues/my', headers=customer_headers).status_code == 403
    assert client.get('/api/admin/stats', headers=customer_headers).status_code == 403


def test_b_pending_owner_application_is_denied(client, db_connection, tokens):
    payload, application_id = _submit(client)
    user = _user_by_email(db_connection, payload['email'])
    assert user['role'] == 'venue_owner'
    assert user['status'] == 'inactive'
    assert user['onboarding_status'] == 'application_pending'

    with db_connection.cursor() as cursor:
        cursor.execute("SELECT status FROM owner_applications WHERE id = %s", (application_id,))
        assert cursor.fetchone()['status'] == 'pending'

    login = client.post('/api/auth/login', json={
        'email': payload['email'], 'password': PASSWORD,
    })
    assert login.status_code == 403

    pending_headers = auth_headers(generate_jwt_token(user['id'], payload['email'], 'venue_owner'))
    assert client.get('/api/venues/my', headers=pending_headers).status_code == 403
    assert client.post('/api/venues', json=_venue_payload(), headers=pending_headers).status_code == 403
    assert client.get('/api/admin/owner-applications', headers=pending_headers).status_code == 403


def test_c_admin_approval_activation_and_venue_creation(client, db_connection, tokens):
    admin_headers = auth_headers(tokens['admin'])
    payload, application_id = _submit(client)

    approval = _approve(client, application_id, admin_headers)
    assert approval['status'] == 'approved'
    assert approval['activation_token']

    user = _user_by_email(db_connection, payload['email'])
    assert user['status'] == 'inactive'
    assert user['onboarding_status'] == 'approved'
    assert user['approved_by'] == 1
    assert user['approved_at'] is not None

    audit = _latest_audit(db_connection, 'owner_application_approve')
    assert audit is not None
    assert audit['actor_user_id'] == 1
    assert audit['metadata']['previous_status'] == 'pending'
    assert audit['metadata']['new_status'] == 'approved'
    assert audit['metadata']['timestamp']

    _activate(client, approval['activation_token'])
    activated = _user_by_email(db_connection, payload['email'])
    assert activated['status'] == 'active'
    assert activated['onboarding_status'] == 'active'
    assert activated['email_verified_at'] is not None

    login = client.post('/api/auth/login', json={
        'email': payload['email'], 'password': PASSWORD,
    })
    assert login.status_code == 200
    headers = auth_headers(login.get_json()['token'])

    dashboard = client.get('/api/venues/my', headers=headers)
    assert dashboard.status_code == 200

    created = client.post('/api/venues', json=_venue_payload('Approved Owner Hall'), headers=headers)
    assert created.status_code == 201, created.get_json()
    assert created.get_json()['data']['owner_id'] == user['id']


def test_d_admin_rejection_denies_owner_access(client, db_connection, tokens):
    admin_headers = auth_headers(tokens['admin'])
    payload, application_id = _submit(client)

    rejection = client.post(
        f'/api/admin/owner-applications/{application_id}/reject',
        json={'reason': 'Business documents could not be verified.'},
        headers=admin_headers,
    )
    assert rejection.status_code == 200, rejection.get_json()

    user = _user_by_email(db_connection, payload['email'])
    assert user['status'] == 'inactive'
    assert user['onboarding_status'] == 'rejected'

    with db_connection.cursor() as cursor:
        cursor.execute(
            "SELECT status, rejection_reason FROM owner_applications WHERE id = %s",
            (application_id,)
        )
        application = cursor.fetchone()
    assert application['status'] == 'rejected'
    assert application['rejection_reason'] == 'Business documents could not be verified.'

    assert client.post('/api/auth/login', json={
        'email': payload['email'], 'password': PASSWORD,
    }).status_code == 403

    rejected_headers = auth_headers(generate_jwt_token(user['id'], payload['email'], 'venue_owner'))
    assert client.get('/api/venues/my', headers=rejected_headers).status_code == 403
    assert client.post('/api/venues', json=_venue_payload(), headers=rejected_headers).status_code == 403
    assert _latest_audit(db_connection, 'owner_application_reject') is not None


def test_e_suspension_invalidates_previously_issued_token(client, db_connection, tokens):
    admin_headers = auth_headers(tokens['admin'])
    owner = _create_active_owner(client, db_connection, admin_headers)
    venue = client.post('/api/venues', json=_venue_payload('Suspension Hall'), headers=owner['headers'])
    assert venue.status_code == 201
    venue_id = venue.get_json()['data']['id']

    suspended = client.post(
        f"/api/admin/owners/{owner['user_id']}/suspend",
        json={'reason': 'Verification follow-up required.'},
        headers=admin_headers,
    )
    assert suspended.status_code == 200, suspended.get_json()

    user = _user_by_email(db_connection, owner['payload']['email'])
    assert user['status'] == 'suspended'
    assert user['onboarding_status'] == 'suspended'

    # The JWT obtained before suspension must no longer work.
    assert client.get('/api/venues/my', headers=owner['headers']).status_code == 403
    assert client.post('/api/venues', json=_venue_payload(), headers=owner['headers']).status_code == 403
    assert client.put(
        f'/api/venues/{venue_id}', json=_venue_payload('Renamed Hall'), headers=owner['headers']
    ).status_code == 403

    audit = _latest_audit(db_connection, 'owner_access_suspend')
    assert audit['metadata']['previous_status'] == 'active'
    assert audit['metadata']['new_status'] == 'suspended'
    assert audit['metadata']['reason'] == 'Verification follow-up required.'


def test_f_admin_reactivation_restores_owner_access(client, db_connection, tokens):
    admin_headers = auth_headers(tokens['admin'])
    owner = _create_active_owner(client, db_connection, admin_headers)

    assert client.post(
        f"/api/admin/owners/{owner['user_id']}/suspend",
        json={'reason': 'Temporary review.'},
        headers=admin_headers,
    ).status_code == 200

    reactivated = client.post(
        f"/api/admin/owners/{owner['user_id']}/reactivate",
        json={'reason': 'Review completed.'},
        headers=admin_headers,
    )
    assert reactivated.status_code == 200, reactivated.get_json()

    user = _user_by_email(db_connection, owner['payload']['email'])
    assert user['status'] == 'active'
    assert user['onboarding_status'] == 'active'

    login = client.post('/api/auth/login', json={
        'email': owner['payload']['email'], 'password': PASSWORD,
    })
    assert login.status_code == 200
    headers = auth_headers(login.get_json()['token'])
    assert client.get('/api/venues/my', headers=headers).status_code == 200
    assert client.post(
        '/api/venues', json=_venue_payload('Reactivated Hall'), headers=headers
    ).status_code == 201
    assert _latest_audit(db_connection, 'owner_access_reactivate') is not None


def test_admin_revocation_denies_previously_issued_token(client, db_connection, tokens):
    admin_headers = auth_headers(tokens['admin'])
    owner = _create_active_owner(client, db_connection, admin_headers)

    revoked = client.post(
        f"/api/admin/owners/{owner['user_id']}/revoke",
        json={'reason': 'Owner agreement withdrawn.'},
        headers=admin_headers,
    )
    assert revoked.status_code == 200, revoked.get_json()

    user = _user_by_email(db_connection, owner['payload']['email'])
    assert user['status'] == 'inactive'
    assert user['onboarding_status'] == 'access_revoked'

    with db_connection.cursor() as cursor:
        cursor.execute(
            'SELECT status FROM owner_applications WHERE id = %s', (owner['application_id'],)
        )
        assert cursor.fetchone()['status'] == 'revoked'

    assert client.get('/api/venues/my', headers=owner['headers']).status_code == 403
    assert client.post('/api/venues', json=_venue_payload(), headers=owner['headers']).status_code == 403
    assert client.post('/api/auth/login', json={
        'email': owner['payload']['email'], 'password': PASSWORD,
    }).status_code == 403

    audit = _latest_audit(db_connection, 'owner_access_revoke')
    assert audit['metadata']['previous_status'] == 'active'
    assert audit['metadata']['new_status'] == 'access_revoked'
    assert audit['metadata']['reason'] == 'Owner agreement withdrawn.'


def test_g_cross_owner_operations_are_denied(client, tokens):
    owner_one = auth_headers(tokens['owner'])      # owns venue 101
    owner_two = auth_headers(tokens['other_owner'])  # owns venue 102

    assert client.get('/api/venues/my', headers=owner_one).status_code == 200
    assert client.get('/api/venues/my', headers=owner_two).status_code == 200

    forbidden = [
        client.post('/api/venues/102/pricing', json={
            'pricing_type': 'venue_rental', 'item_name': 'Hall', 'price': 100,
        }, headers=owner_one),
        client.post('/api/venues/102/availability', json={
            'date': '2031-01-01', 'status': 'available',
        }, headers=owner_one),
        client.get('/api/venues/102/quotations', headers=owner_one),
        client.get('/api/venues/102/bookings', headers=owner_one),
        client.put('/api/venues/102', json=_venue_payload('Hijacked'), headers=owner_one),
        client.put('/api/venues/102/status', json={
            'status': 'approved', 'is_active': True,
        }, headers=owner_one),
        client.delete('/api/venues/102', headers=owner_one),
    ]
    for index, response in enumerate(forbidden):
        assert response.status_code in (403, 404), (index, response.get_json())
        assert response.status_code != 200


def test_h_customer_cannot_gain_admin_or_approve_applications(client, tokens):
    customer_headers = auth_headers(tokens['customer'])

    assert client.put(
        '/api/admin/users/4/role', json={'role': 'admin'}, headers=customer_headers
    ).status_code in (403, 404, 405)
    assert client.get('/api/admin/stats', headers=customer_headers).status_code == 403
    assert client.get('/api/admin/owner-applications', headers=customer_headers).status_code == 403
    assert client.post(
        '/api/admin/owner-applications/1/approve', json={}, headers=customer_headers
    ).status_code == 403


def test_legacy_user_status_endpoint_rejects_owner_changes(client, db_connection, tokens):
    admin_headers = auth_headers(tokens['admin'])

    response = client.put(
        '/api/admin/users/2/status', json={'status': 'inactive'}, headers=admin_headers
    )
    assert response.status_code == 409, response.get_json()
    assert 'Owner Access' in response.get_json()['message']

    owner = _user_by_email(db_connection, 'owner1@test.venuehub')
    assert owner['status'] == 'active'
    assert owner['onboarding_status'] == 'active'


def test_admin_owner_stats_and_history_reflect_transitions(client, db_connection, tokens):
    admin_headers = auth_headers(tokens['admin'])
    stats = client.get('/api/admin/owner-applications/stats', headers=admin_headers)
    assert stats.status_code == 200, stats.get_json()
    data = stats.get_json()['data']
    for key in ('total_applications', 'pending_applications', 'approved_owners',
                'active_owners', 'suspended_owners', 'rejected_applications',
                'revoked_accounts'):
        assert isinstance(data[key], int)

    owner = _create_active_owner(client, db_connection, admin_headers)
    assert client.post(
        f"/api/admin/owners/{owner['user_id']}/suspend",
        json={'reason': 'Audit check.'},
        headers=admin_headers,
    ).status_code == 200

    history = client.get(f"/api/admin/owners/{owner['user_id']}/history", headers=admin_headers)
    assert history.status_code == 200
    statuses = [row['new_status'] for row in history.get_json()['data']]
    assert 'pending' in statuses  # application submission
    assert 'approved' in statuses
    assert 'activated' in statuses
    assert 'suspended' in statuses

    venues = client.get(f"/api/admin/owners/{owner['user_id']}/venues", headers=admin_headers)
    assert venues.status_code == 200

    audit_logs = client.get(
        '/api/admin/audit-logs?action=owner_access_suspend', headers=admin_headers
    )
    assert audit_logs.status_code == 200
    assert any(
        str(row.get('target_id')) == str(owner['user_id']) for row in audit_logs.get_json()['data']
    )
