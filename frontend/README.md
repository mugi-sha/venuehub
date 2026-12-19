# VenueHub Frontend (React + Vite)

React 19 single-page application for VenueHub, built with Vite and Vanilla CSS.

## Quick Start

```bash
cd frontend
npm install
npm run dev
```

The app starts at `http://127.0.0.1:5173`. It calls the Flask API at
`http://127.0.0.1:5000/api` by default; override with `VITE_API_URL`.

## Venue Images

* Owners manage photos in **My Venues → Manage → Photos**.
* Admins moderate uploads in **Admin → Venues → Photos**.
* Cloud uploads use `@imagekit/react` with a short-lived signature issued by
  Flask. The private key never reaches the browser.
* When ImageKit is not configured, development builds can fall back to the
  legacy local upload endpoint; production shows a configuration notice.
* Delivery helpers in `src/utils/media.js` apply ImageKit transforms only to
  `*.ik.imagekit.io` URLs and leave local images untouched.

See [`../docs/image-management.md`](../docs/image-management.md) for setup and
troubleshooting.

## Testing and Build

```bash
npm test
npm run build
```

`npm test` runs Vitest + Testing Library. `npm run build` produces `dist/`.
Targeted ESLint checks pass for the image components; the project-wide
`npm run lint` still reports pre-existing React hook warnings in older pages.
