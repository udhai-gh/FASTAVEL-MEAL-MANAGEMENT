# Smart Hostel Mess Authentication & Duplicate Meal Prevention System

A **production-ready full-stack web application** designed for university and college hostel messes to eliminate meal duplication, eliminate paper meal coupons, authenticate students and mess staff, and maintain an immutable meal serving audit trail.

---

## 1. Project Overview

In residential universities and colleges, hostel messes cater to hundreds or thousands of students daily. Manual coupon tearing and register ticking suffer from proxy collections, card sharing, duplicate servings, food shortages for genuine students, and inaccurate mess billing.

**Smart Mess** is an end-to-end digital authentication solution that enforces this fundamental invariant:

> **One active student can receive exactly ONE dinner serving per dinner session/day.**

The entire lifecycle—from token generation on the student's mobile device, live camera QR scanning by mess servers, backend cryptographic verification, atomic approval, duplicate prevention, to real-time administrative analytics—is orchestrated through a secure, containerized architecture.

---

## 2. Problem Statement

* **Proxy and Duplicate Servings:** Students sharing ID cards, duplicate tokens, or claiming meals multiple times in the same session.
* **Food Scarcity for Genuine Students:** Mess management kitchens prepare food for registered student quotas, but proxy eating results in kitchens running out of food prematurely.
* **Operational Inefficiencies:** Slow physical queues caused by manual registry checking.
* **Lack of Real-Time Audit:** Administrators cannot track meal consumption velocity or investigate rejected access attempts.

---

## 3. Solution Architecture

```
                                  ┌────────────────────────┐
                                  │      React 19 SPA      │
                                  │ (Vite + TS + Tailwind) │
                                  └───────────┬────────────┘
                                              │
                       REST APIs / Bearer JWT │ (HTTPS / JSON)
                                              ▼
                                  ┌────────────────────────┐
                                  │   FastAPI Application  │
                                  │   (Python 3.12 Slim)   │
                                  └───────────┬────────────┘
                                              │
                      SQLAlchemy 2.0 ORM /    │ Transactional Engine
                      PyMySQL Pool            │ (Unique Constraints + Locks)
                                              ▼
                                  ┌────────────────────────┐
                                  │      MySQL 8.0 DB      │
                                  │ (InnoDB, Asia/Kolkata) │
                                  └────────────────────────┘
```

1. **Student generates temporary QR:** The student logs into the portal and requests today's dinner token. The backend validates eligibility and creates a random 256-bit token (`DNR_...`), stores its SHA-256 hash with an expiration timestamp (default 5 minutes), and delivers a base64 QR code.
2. **Server scans QR:** The mess staff member opens the in-app scanner (`html5-qrcode`), scans the QR, and the backend verifies the token hash against the database without consuming it.
3. **Identity verification:** The server reviews the student's name, roll number, hostel block, room number, and photo.
4. **Atomic Server Approval:** Upon the server pressing **"APPROVE DINNER"**, the backend executes a transactional operation:
   - Changes token status to `USED`.
   - Inserts a record in `meal_servings` protected by database unique constraint `(student_id, dinner_session_id)`.
   - Records an immutable audit log entry.
5. **Immediate Feedback:** Server UI displays `"Dinner Approved ✓"`; student UI immediately transitions to `"Dinner Received ✓"`.

---

## 4. Key Features

### Student Role
* Single-click mobile dashboard showing current dinner eligibility and session time (Asia/Kolkata).
* Dynamic cryptographic QR token generation with live animated countdown timer.
* Instant visual status transitions (`ELIGIBLE` → `ACTIVE QR` → `DINNER RECEIVED`).
* Complete dinner consumption history log.
* Personal hostel accommodation details.

### Mess Server Role
* In-app camera QR code scanner with fallback manual token entry.
* Physical student identity verification card (Name, ID, Hostel, Block, Room).
* Two-step server confirmation flow (`Verify` → `Approve`).
* Real-time counter of meals served during the current shift.
* Live feed of recent servings.

### Admin Role
* Real-time metrics: Active Students, Eligible Today, Meals Served, Expected Remaining, Rejected Attempts.
* Visual interactive charts powered by Recharts (Served vs. Remaining distribution and summary metrics).
* Food demand estimation insight to aid kitchen preparation and minimize waste.
* Student CRUD management with instantaneous account activation/deactivation toggles.
* Mess Server staff credential management.
* Configurable dinner sessions with dynamic date, meal type, start time, and end time.
* Serving logs and rejected attempts tracking (reason, server ID, timestamp, IP address).
* Comprehensive system audit logging.

---

## 5. Technology Stack

### Frontend
* **React 19 & TypeScript:** Type-safe single-page application.
* **Vite 6:** Rapid development server and optimized rollup bundling.
* **Tailwind CSS:** Utility-first styling with responsive, mobile-first design.
* **React Router v6:** Declarative nested routing and role-based route guards.
* **TanStack Query (React Query v5):** Asynchronous state management and polling.
* **React Hook Form & Zod:** Type-safe form validation.
* **Recharts:** Responsive analytical charts.
* **Lucide React:** Iconography.
* **html5-qrcode:** In-browser QR code scanning supporting webcam and mobile cameras.

### Backend
* **Python 3.12+:** High-performance async backend runtime.
* **FastAPI:** Modern async REST API framework with automatic OpenAPI/Swagger documentation.
* **SQLAlchemy 2.0:** Object-relational mapping with connection pooling (`pool_pre_ping=True`).
* **Alembic:** Database schema migration versioning.
* **MySQL 8.0:** ACID-compliant relational storage engine.
* **PyMySQL / Cryptography:** Database drivers and cryptographic primitives.
* **Direct Bcrypt Hashing:** Passwords securely hashed with 12 rounds of salt.
* **PyJWT:** Standard RFC 7519 JSON Web Token access (15 min) and refresh (7 day) tokens.
* **Pillow & qrcode:** Base64 dynamic QR generation.
* **Pytz:** Timezone-aware datetime handling pinned to `Asia/Kolkata`.
* **Pytest & HTTPX:** Automated unit, integration, and race condition test suite.

---

## 6. Database Design & Relational Constraints

### Relational Schema

```text
 users (id, username, password_hash, role, is_active, created_at, updated_at, last_login_at)
   │
   ├── 1:1 ── students (id, student_id, user_id, name, email, hostel, block, room_number, is_active)
   │             │
   │             ├── 1:N ── dinner_tokens (id, student_id, dinner_session_id, token_hash, status, expires_at)
   │             │             │
   │             └── 1:N ── meal_servings (id, student_id, dinner_session_id, token_id, server_id, served_at)
   │                           ▲
   └── 1:1 ── mess_servers ────┤
```

### Critical Database Constraints
* **Duplicate Prevention Constraint:**
  ```sql
  UNIQUE KEY `uq_student_dinner_session` (`student_id`, `dinner_session_id`)
  ```
  Guarantees at the database engine level that no race condition or concurrent request can insert multiple servings for the same student in the same dinner session.
* **Session Uniqueness:**
  ```sql
  UNIQUE KEY `uq_session_date_meal_type` (`session_date`, `meal_type`)
  ```
* **Token Uniqueness:**
  ```sql
  UNIQUE KEY `ix_dinner_tokens_token_hash` (`token_hash`)
  ```

---

## 7. Environment Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Default Value | Description |
|---|---|---|
| `APP_ENV` | `development` | Application runtime environment |
| `DATABASE_URL` | `mysql+pymysql://mess_user:mess_secure_password_2026@127.0.0.1:3306/mess_db` | SQLAlchemy connection string |
| `JWT_SECRET` | *(Random 32+ char secret)* | Secret for signing JWT access tokens |
| `JWT_REFRESH_SECRET` | *(Random 32+ char secret)* | Secret for signing JWT refresh tokens |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `15` | Lifetime of JWT access token |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | Lifetime of JWT refresh token |
| `QR_EXPIRY_MINUTES` | `5` | Validity period of generated QR token |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:3000` | Allowed origins |
| `TIMEZONE` | `Asia/Kolkata` | Business timezone |

---

## 8. Setup & Running Instructions

### Option A: Docker Compose (Recommended)

1. Clone repository and start all containers:
   ```bash
   docker compose up --build
   ```
2. The containers will initialize MySQL 8, run Alembic migrations, seed development data, and start the FastAPI backend on port `8000` and the React frontend on port `5173`.
3. Open your browser:
   * **Web App:** [http://localhost:5173](http://localhost:5173)
   * **API Docs (Swagger):** [http://localhost:8000/docs](http://localhost:8000/docs)
   * **API Docs (ReDoc):** [http://localhost:8000/redoc](http://localhost:8000/redoc)

---

### Option B: Local Development Setup

#### 1. Backend Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt

# Run migrations
alembic upgrade head

# Seed development users and today's dinner session
python -m app.utils.seed

# Start FastAPI dev server
uvicorn app.main:app --reload --port 8000
```

#### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The frontend will run at [http://localhost:5173](http://localhost:5173).

---

## 9. Development Seed Credentials

| Role | Portal / Endpoint | Username | Password |
|---|---|---|---|
| **Student** | `/login` (Student Tab) | `23IT101` | `Student@1234` |
| **Student** | `/login` (Student Tab) | `23IT102` | `Student@1234` |
| **Student** | `/login` (Student Tab) | `23IT103` | `Student@1234` |
| **Mess Server** | `/login` (Server Tab) | `server01` | `Server@1234` |
| **Mess Server** | `/login` (Server Tab) | `server02` | `Server@1234` |
| **Admin** | `/login` (Admin Tab) | `admin@mess.local` | `Admin@1234` |

---

## 10. Automated Testing Suite

The repository includes a 100% passing test suite covering unit tests, end-to-end integration flows, security boundaries, and concurrency race-condition simulations:

```bash
cd backend
pytest -v
```

### Test Coverage Highlights
* `tests/test_smoke.py`: Healthcheck and root endpoints.
* `tests/test_models.py`: Relational mapping and DB unique constraint verification.
* `tests/test_auth.py`: Role-based authentication, password hashing, token refresh, and login audit logs.
* `tests/test_dinner.py`: Full dinner flow (`Generate QR` → `Server Scan` → `Verify` → `Approve` → `Token USED`), expired token rejection, invalid token handling, and role barriers.
* `tests/test_concurrency.py`: Deterministic race-condition simulation verifying that simultaneous approvals for the same token reject duplicate servings with HTTP 409 `TOKEN_ALREADY_USED`.

---

## 11. Security Implementation

* **Cryptographic QR Tokens:** The QR code encodes only an opaque token identifier (`DNR_...`). No passwords, student IDs, or editable fields are encoded.
* **Token Hashing at Rest:** The database stores only the SHA-256 hash of the token.
* **Defense in Depth:** Validation occurs on the backend during verification AND inside the atomic transaction during approval.
* **Timing Attack Mitigation:** Generic error responses for authentication failures to prevent username enumeration.
* **Structured Audit Logging:** Every login, token generation, QR verification, dinner approval, and rejection is recorded with timestamp, user ID, IP address, and user-agent. Sensitive secrets are never logged.

---

## 12. Future Extensibility

* Expansion to multi-meal sessions (`BREAKFAST`, `LUNCH`, `DINNER`, `SPECIAL_EVENT`).
* Multi-counter mess halls with counter-level throughput tracking.
* RFID/NFC physical smart card reader integration.
* Automated Telegram / WhatsApp notifications for dinner session opening.
* Predictive food quantity demand analytics utilizing historical attendance trends.
