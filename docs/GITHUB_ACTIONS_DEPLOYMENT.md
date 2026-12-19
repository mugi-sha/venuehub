# GitHub Actions Deployment Setup

The repository contains two automated deployment workflows:

- `.github/workflows/deploy-backend.yml` — Render API service
- `.github/workflows/deploy-frontend.yml` — Vercel production deployment

Both workflows read credentials from GitHub Actions secrets. Secrets are never committed to the repository.

## Required GitHub secrets

Set them with:

```bash
gh secret set NAME --repo mugi-sha/venuehub
```

### Render backend

| Secret | Value |
| --- | --- |
| `RENDER_DEPLOY_HOOK` | Optional. Render deploy hook URL. If set, it is used instead of the API path. |
| `RENDER_API_KEY` | Render API key. Required only when no deploy hook is set. |
| `RENDER_OWNER_ID` | Optional Render workspace ID. Auto-detected when omitted. |
| `NEON_HOST` | Neon pooler host |
| `NEON_PORT` | `5432` |
| `NEON_USER` | Neon database user |
| `NEON_PASSWORD` | Neon database password |
| `NEON_DB_NAME` | `neondb` |
| `NEON_SSLMODE` | `require` |
| `JWT_SECRET_KEY` | Strong random JWT secret |
| `SECRET_KEY` | Strong random Flask secret |
| `IMAGEKIT_PUBLIC_KEY` | ImageKit public key |
| `IMAGEKIT_PRIVATE_KEY` | ImageKit private key |
| `IMAGEKIT_URL_ENDPOINT` | ImageKit URL endpoint |
| `SMTP_PASS` | Gmail App Password for `mugishadavid910@gmail.com` |

Optional Render overrides: `RENDER_PLAN`, `RENDER_REGION`, `CORS_ALLOWED_ORIGINS`, `APP_BASE_URL`.

### Vercel frontend

| Secret | Value |
| --- | --- |
| `VERCEL_TOKEN` | Vercel access token |
| `VERCEL_ORG_ID` | Vercel account or team ID |
| `VERCEL_PROJECT_ID` | Vercel project ID |
| `VITE_API_URL` | Public Render API URL, e.g. `https://venuehub-api.onrender.com` |

`VITE_SUPPORT_EMAIL` is fixed in the workflow to `mugishadavid910@gmail.com`.

### Administrator password

| Secret | Value |
| --- | --- |
| `ADMIN_PASSWORD` | Password for `admin@venuehub.com` |
| `NEON_DATABASE_URL` | Optional alternative to individual `NEON_*` variables |

After setting `ADMIN_PASSWORD`, run:

```bash
ADMIN_PASSWORD='...' NEON_DATABASE_URL='...' python scripts/set_admin_password.py
```

## One-time Vercel project bootstrap

If the Vercel project does not exist yet:

```bash
vercel project add venuehub --token "$VERCEL_TOKEN"
vercel project inspect venuehub --json --token "$VERCEL_TOKEN"
```

Copy the returned `id` into `VERCEL_PROJECT_ID` and the account/team ID into `VERCEL_ORG_ID`.

## Trigger a deployment

```bash
gh workflow run deploy-backend.yml --repo mugi-sha/venuehub
gh workflow run deploy-frontend.yml --repo mugi-sha/venuehub
```

Both workflows also run automatically on pushes to `main` when their relevant files change.

## Domain DNS

After the frontend workflow attaches `webook.rw` and `www.webook.rw`, Vercel will show the required DNS records. Add those records at your domain registrar. Until DNS propagates, the deployment is reachable at its generated `.vercel.app` URL.
