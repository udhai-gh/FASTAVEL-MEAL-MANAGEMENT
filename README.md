# Fastavel Meal Management

A modern full-stack web application for managing college hostel student food distribution, preventing food scarcity, duplicate food collection, and food wastage through time-slotted cryptographic QR passes across four independent daily meals (**Breakfast**, **Lunch**, **Snacks**, and **Dinner**) in **Asia/Kolkata** timezone.

---

## Key Features

### 1. Three Role-Based Portals
* **Student Portal:** Displays Student Name, Student ID, Department, Hostel Name, and Admin-assigned Food Category (**Veg** / **Non-Veg**), along with 4 independent meal cards (**Breakfast**, **Lunch**, **Snacks**, **Dinner**).
* **Food Server Portal:** Displays live active meal session, total eligible students, meals distributed, remaining meals, Veg & Non-Veg distribution counts, and a custom mobile-first camera QR scanner (`html5-qrcode`) with verification preview & atomic approval.
* **Admin Console:** Manage students (add, edit, assign Veg/Non-Veg, activate/deactivate, reset credentials), manage food servers, configure timings & daily Veg/Non-Veg menus for all 4 meals, inspect rejected attempts & audit logs, and export CSV reports.

### 2. Independent Time-Slotted Meal Rules (`Asia/Kolkata`)
| Meal | Default Window (IST) | Behavior |
|---|---|---|
| **Breakfast** | `7:00 AM – 9:00 AM` | Enabled only during window; expires at 9:00 AM |
| **Lunch** | `11:45 AM – 1:30 PM` | Enabled only during window; expires at 1:30 PM |
| **Snacks** | `4:00 PM – 6:00 PM` | Enabled only during window; expires at 6:00 PM |
| **Dinner** | Configurable (`7:00 PM – 9:30 PM` default) | Fully configurable by Admin; isolated from other slots |

* Collecting **Snacks** never blocks **Dinner**; each `(student_id, meal_session_id)` has an independent one-time DB constraint (`uq_student_meal_session`).
* Future meal QR generation is strictly blocked.

---

## Local Development Setup

### 1. Backend (FastAPI + SQLAlchemy + Alembic)

```powershell
cd backend
.venv\Scripts\activate
alembic upgrade head
python -m app.utils.seed
uvicorn app.main:app --reload --port 8000
```

* Swagger API Docs: [http://localhost:8000/docs](http://localhost:8000/docs)

### 2. Frontend (React + Vite + TypeScript + Tailwind CSS)

```powershell
cd frontend
npm run dev
```

* Web App: [http://localhost:5173](http://localhost:5173)

---

## Development Credentials

| Role | Portal Tab | Username / ID | Password |
|---|---|---|---|
| **Student (Non-Veg)** | Student | `23IT101` | `Student@1234` |
| **Student (Veg)** | Student | `23IT102` | `Student@1234` |
| **Food Server** | Food Server | `server01` | `Server@1234` |
| **Admin** | Admin | `admin@fastavel.edu` | `Admin@1234` |

---

## Automated Tests

```powershell
cd backend
.venv\Scripts\pytest.exe -v tests/
```
