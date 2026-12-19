# VenueHub: Smart Venue Discovery, Comparison & Event Booking Platform

**Tagline:** Discover • Compare • Quote • Book  
**Domain:** Web Application / Software Engineering / Multi-Vendor Marketplace  
**License:** Academic / Open Source  

---

## 📌 Project Overview

**VenueHub** is an end-to-end multi-vendor venue marketplace designed to digitize and automate event space selection, pricing quotation, date availability management, and venue booking. Built with a decoupled architecture featuring a **React 19** frontend, **Python Flask** REST API backend, and **MySQL 8.0** database, VenueHub connects event organizers with venue managers seamlessly.

---

## 🌟 Key Features

* **Multi-Criteria Search Engine:** Filter public venues by city, minimum/maximum guest capacity, event type, and base price limits.
* **Side-by-Side Venue Compare:** Compare up to 3 selected venues side-by-side across pricing, location, capacities, and facilities.
* **Customer Wishlist:** Save favorite venue listings to a personal customer account wishlist.
* **Itemized Quotation Workflow:** Customers submit quote inquiries specifying date and guest count; venue owners respond with itemized cost breakdowns (rental, catering, decoration, audio/visual).
* **Venue Photo Management:** Owners upload multiple gallery photos with progress and previews, choose a cover, reorder, replace and delete. ImageKit delivers optimized responsive images; admin moderation controls what appears publicly.
* **Automated Booking & Date Protection:** Confirming an accepted quotation automatically locks the venue's calendar date to `booked`, blocking duplicate reservations.
* **Verified Post-Booking Reviews:** Restricts review submission (1–5 stars and comments) strictly to customers with verified completed bookings.
* **Real-Time Notifications:** Notification alerts for quotation creation, owner price responses, quote acceptances, and booking confirmations.
* **Admin Governance:** Comprehensive dashboard to approve/reject new venue listings, toggle venue visibility, and manage user accounts.

---

## 🛠️ Technology Stack

* **Frontend:** React (v19.2.8), React Router DOM (v7.18.3), Axios (v1.20.0), Vanilla CSS3, Vite (v8.2.2), `@imagekit/react` (v5.0.3)
* **Backend:** Python (v3.12.0), Flask (v3.1.3), Flask-CORS (v6.0.5), ImageKit Python SDK (v5.12.0), Pillow (v12.3.0)
* **Database:** MySQL (v8.0+) with PyMySQL (v1.2.0) driver, 17 Relational InnoDB Tables
* **Authentication & Hashing:** PyJWT (v2.13.0) and bcrypt (v5.0.0)
* **Testing:** pytest (backend), Vitest + Testing Library (frontend)

---

## 📁 Project Structure

```text
VenueHub/
├── backend/                  # Python Flask REST API Service
│   ├── app/
│   │   ├── __init__.py       # Application factory & Blueprint registration
│   │   ├── database.py       # PyMySQL database connection management
│   │   ├── routes/           # REST API blueprint routes (auth, venues, quotations, etc.)
│   │   ├── services/         # Image storage provider abstraction & shared records
│   │   └── utils/            # JWT helpers and Pillow image validation
│   ├── tests/                # pytest suite (mocked ImageKit, isolated test DB)
│   ├── requirements.txt      # Python dependencies
│   └── run.py                # Server entry point
├── database/                 # MySQL Database Management
│   ├── schema.sql            # Master schema (17 InnoDB tables with constraints)
│   ├── migrations/           # Incremental, idempotent SQL migrations
│   └── README.md             # Database import instructions
├── docs/                     # Project Documentation & Viva Preparation
│   ├── image-management.md   # ImageKit setup, upload flow, moderation, operations
│   ├── project-documentation.md # 39-Section Academic Project Report
│   ├── er-diagram.md         # Entity-Relationship Documentation & Mermaid Diagram
│   ├── system-architecture.md# 3-Tier Architecture & Sequence Diagrams
│   ├── dfd.md                # Level 0 & Level 1 Data Flow Diagrams
│   ├── flowcharts.md         # Flowcharts for 6 Key Workflows
│   ├── api-documentation.md  # Complete REST API Specifications
│   ├── security.md           # Security, JWT, bcrypt & RBAC Documentation
│   ├── test-cases.md         # Master Test Cases & Verification Results Log
│   ├── presentation-content.md# 15-Slide Presentation Blueprint & Speaker Notes
│   ├── demo-script.md        # 10-15 Minute Live Presentation Demo Script
│   ├── viva-questions.md     # 50+ Viva Q&A Bank across 25 Categories
│   └── screenshot-checklist.md # 17 Screenshots Checklist for Reports
├── frontend/                 # React Single Page Application (SPA)
│   ├── src/
│   │   ├── components/       # Reusable UI + venue image components
│   │   ├── pages/            # Page view controllers (Home, Venues, Compare, Dashboards)
│   │   ├── services/         # Axios API HTTP client & venue-image upload layer
│   │   ├── test/             # Vitest setup
│   │   └── utils/            # Auth, formatting & ImageKit delivery helpers
│   ├── package.json          # Frontend dependencies
│   └── vite.config.js        # Vite bundler + Vitest configuration
└── README.md                 # Root Project Readme
```

---

## 🚀 Quick Setup & Installation Guide

### Prerequisites
* **Node.js:** v18.0+ & npm
* **Python:** v3.10+
* **MySQL Server:** v8.0+

---

### 1. Database Setup
1. Open terminal and log into MySQL CLI:
   ```bash
   mysql -u root -p
   ```
2. Import the schema file:
   ```sql
   SOURCE database/schema.sql;
   ```
   *(Creates database `venuehub` and the relational tables).*
3. **Existing installations only:** apply pending migrations once (they are idempotent):
   ```bash
   mysql -u root -p venuehub < database/migrations/003_venue_images_imagekit.sql
   ```

---

### 2. Backend Setup (Flask API)
1. Navigate to the `backend/` directory:
   ```bash
   cd backend
   ```
2. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows: venv\Scripts\activate
   ```
3. Install required Python packages:
   ```bash
   pip install -r requirements.txt
   ```
4. Create a `.env` file in `backend/`:
   ```env
   FLASK_APP=run.py
   FLASK_ENV=development
   SECRET_KEY=your_jwt_secret_key_here
   JWT_SECRET_KEY=your_jwt_secret_key_here
   DB_HOST=127.0.0.1
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=venuehub
   DB_PORT=3306

   # Optional: leave all three blank to disable cloud uploads
   IMAGEKIT_PUBLIC_KEY=
   IMAGEKIT_PRIVATE_KEY=
   IMAGEKIT_URL_ENDPOINT=
   MAX_IMAGE_UPLOAD_BYTES=8388608
   ```
   ImageKit credentials are available in the ImageKit dashboard under
   **Developer Options → API Keys / URL-endpoint**. Never commit `.env`.
   See [`docs/image-management.md`](./docs/image-management.md) for the complete
   configuration, upload flow, moderation and troubleshooting guide.
5. Start the Flask REST API server:
   ```bash
   python run.py
   ```
   *(Server starts at `http://127.0.0.1:5000/`)*.

---

### 3. Frontend Setup (React SPA)
1. Open a new terminal and navigate to `frontend/`:
   ```bash
   cd frontend
   ```
2. Install npm dependencies:
   ```bash
   npm install
   ```
3. Start the Vite development server:
   ```bash
   npm run dev
   ```
   *(Application opens at `http://localhost:5173/`)*.

---

## 🧪 Testing & Verification

* **Backend test suite** (isolated `venuehub_test` database, mocked ImageKit provider):
  ```bash
  cd backend
  python -m pytest -q
  ```
  *Covers authentication/ownership, upload validation, finalize and replacement, primary selection, reordering, deletion, moderation, provider/database failures, cleanup queue, and configuration validation.*

* **Frontend test suite** (Vitest + Testing Library):
  ```bash
  cd frontend
  npm test
  ```
  *Covers ImageKit URL transforms, responsive `srcSet` attributes, fallback rendering, gallery/lightbox behaviour, uploader validation, cloud upload orchestration, and the local development fallback.*

* **Production build verification:**
  ```bash
  cd frontend
  npm run build
  ```
  *(Compiles production assets into `frontend/dist` with 0 build errors).*

> Live ImageKit uploads/deletes require real credentials and have not been exercised in this repository's test environment. Provider calls are mocked in automated tests.

---

## 📄 Academic Project Documentation

All detailed project reports, ER diagrams, system flowcharts, DFDs, REST API specifications, security specs, test logs, presentation slides, live demo scripts, and viva Q&A banks are located in the [`docs/`](./docs/) directory.

For the image platform specifically, see [`docs/image-management.md`](./docs/image-management.md): environment variables, migration, upload/finalize sequence, moderation, delivery presets, monitoring queries, troubleshooting, and provider migration.
