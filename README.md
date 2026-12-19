# Fastavel — Multi-Catering Hostel Meal Management Platform

A full-stack multi-catering SaaS web application for managing college hostel dining operations, preventing food scarcity, duplicate meal collections, and food wastage through time-slotted cryptographic QR passes, weekly mess menus, and role-based portals in the **Asia/Kolkata (IST)** timezone.

---

## Architecture

- **Frontend:** React, TypeScript, Vite, Tailwind CSS (deployed on **Cloudflare Pages**)
- **Backend API:** Hono on **Cloudflare Workers** + **Cloudflare D1** (SQLite-compatible)
- **Authentication:** Unified login with JWT access/refresh tokens, mandatory **6-digit Email OTP** verification (via Brevo), and strict tenant (`catering_id`) isolation
- **Legacy Reference Backend:** FastAPI + SQLAlchemy + Alembic (`backend/`)

---

## Four Role-Based Portals

- **Super Admin:** Manage multiple catering companies, assign/edit Catering Admins, view platform-wide statistics, configure platform settings, and inspect audit logs.
- **Catering Admin:** Manage students and food servers (including Excel import/export), approve student self-registrations with photos, configure departments/years/hostels, publish Weekly Mess Menus with Veg & Non-Veg Special Dishes, set meal timings, and view collection reports & audit logs.
- **Student Portal:** View today's meals, browse the Weekly Mess Menu, view Veg/Non-Veg food preferences, generate time-slotted QR passes (for available Special Dishes and Snacks) embedded with student profile photos, and track meal history.
- **Food Server Portal:** Scan student QR meal passes with camera verification, view student photo and meal eligibility, and record atomic single-use meal collections with duplicate-scan prevention.

---

## Key Meal & QR Rules (`Asia/Kolkata`)

- **Weekly Mess Menu:** Monday–Sunday schedule with Regular Dishes for all students, plus Veg Special Dish and Non-Veg Special Dish for Breakfast, Lunch, and Dinner.
- **Special Dish QR Passes:** QR codes are generated only for Meals with a configured Special Dish matching the student's food preference (and Snacks when scheduled during `4:00 PM – 6:00 PM`). Regular-menu-only meals do not generate or expire QR passes.
- **Duplicate Prevention:** Enforced per `(student_id, meal_session_id)` in D1 and validated server-side on every scan.
