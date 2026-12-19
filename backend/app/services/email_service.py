import os
import smtplib
from email.message import EmailMessage


def smtp_configured():
    host = (os.getenv('SMTP_HOST') or '').strip()
    from_addr = (os.getenv('SMTP_FROM') or '').strip()
    password = os.getenv('SMTP_PASS') or ''
    return bool(host and from_addr and password)


def build_admin_invite_link(token):
    base = (os.getenv('APP_BASE_URL') or 'http://127.0.0.1:5173').strip().rstrip('/')
    return f"{base}/admin/invite?token={token}"


def build_owner_activation_link(token):
    """Link used by approved/invited venue owners to activate their account."""
    base = (os.getenv('APP_BASE_URL') or 'http://127.0.0.1:5173').strip().rstrip('/')
    return f"{base}/owner/activate?token={token}"


def send_admin_invitation_email(*, to_email, full_name, invite_link, expires_at):
    host = (os.getenv('SMTP_HOST') or '').strip()
    port = int((os.getenv('SMTP_PORT') or '587').strip() or '587')
    username = (os.getenv('SMTP_USER') or '').strip()
    password = os.getenv('SMTP_PASS') or ''
    from_addr = (os.getenv('SMTP_FROM') or '').strip()
    use_tls = (os.getenv('SMTP_USE_TLS') or 'true').strip().lower() not in ('0', 'false', 'no')

    if not host or not from_addr:
        return False, 'SMTP is not configured'

    msg = EmailMessage()
    msg['Subject'] = 'You are invited to join WeBook as an administrator'
    msg['From'] = from_addr
    msg['To'] = to_email
    safe_name = (full_name or 'Administrator').strip() or 'Administrator'
    msg.set_content(
        f"Hello {safe_name},\n\n"
        "You have been invited to create a WeBook administrator account.\n\n"
        f"Complete your registration here:\n{invite_link}\n\n"
        f"This invitation expires at: {expires_at} UTC.\n"
        "If you did not expect this invitation, you can ignore this message.\n"
    )

    with smtplib.SMTP(host, port, timeout=15) as server:
        if use_tls:
            server.starttls()
        if username:
            server.login(username, password)
        server.send_message(msg)

    return True, None


def send_owner_activation_email(*, to_email, full_name, activation_link, expires_at):
    host = (os.getenv('SMTP_HOST') or '').strip()
    port = int((os.getenv('SMTP_PORT') or '587').strip() or '587')
    username = (os.getenv('SMTP_USER') or '').strip()
    password = os.getenv('SMTP_PASS') or ''
    from_addr = (os.getenv('SMTP_FROM') or '').strip()
    use_tls = (os.getenv('SMTP_USE_TLS') or 'true').strip().lower() not in ('0', 'false', 'no')

    if not host or not from_addr:
        return False, 'SMTP is not configured'

    msg = EmailMessage()
    msg['Subject'] = 'Your WeBook venue-owner account is ready'
    msg['From'] = from_addr
    msg['To'] = to_email
    safe_name = (full_name or 'Venue Owner').strip() or 'Venue Owner'
    msg.set_content(
        f"Hello {safe_name},\n\n"
        "An administrator has approved your venue-owner application.\n\n"
        f"Complete your account activation here:\n{activation_link}\n\n"
        f"This link expires at: {expires_at} UTC.\n"
        "If you did not expect this message, contact WeBook support.\n"
    )

    with smtplib.SMTP(host, port, timeout=15) as server:
        if use_tls:
            server.starttls()
        if username:
            server.login(username, password)
        server.send_message(msg)

    return True, None
