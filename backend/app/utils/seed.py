"""
Seed script for Fastavel Meal Management.
Run: python -m app.utils.seed
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(__file__))))

from sqlalchemy.orm import Session

from app.core.database import SessionLocal, engine
from app.core.security import hash_password
from app.models import Base, FoodCategory, FoodServer, Student, User, UserRole
from app.repositories.meal_repo import MealRepository


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    db: Session = SessionLocal()
    try:
        MealRepository.ensure_default_configs(db)
        MealRepository.ensure_sessions_for_date(db)

        if db.query(User).filter(User.username == "admin@fastavel.edu").first():
            print("[INFO] Seed data already exists. Skipping user creation.")
            return

        print("[*] Seeding Fastavel Meal Management data...")

        # Admin
        admin_user = User(
            username="admin@fastavel.edu",
            password_hash=hash_password("Admin@1234"),
            role=UserRole.ADMIN.value,
            is_active=True,
        )
        db.add(admin_user)
        db.flush()
        print("  [+] Admin: admin@fastavel.edu / Admin@1234")

        # Food Servers
        servers = [
            ("server01", "Ramesh Kumar", "Main Dining Hall - Counter A"),
            ("server02", "Suresh Babu", "Main Dining Hall - Counter B"),
        ]
        for code, name, counter in servers:
            u = User(
                username=code,
                password_hash=hash_password("Server@1234"),
                role=UserRole.FOOD_SERVER.value,
                is_active=True,
            )
            db.add(u)
            db.flush()
            db.add(FoodServer(user_id=u.id, server_code=code, name=name, counter_name=counter, is_active=True))
            print(f"  [+] Food Server: {code} / Server@1234 ({name})")

        # Students (Veg & Non-Veg mix across departments and hostels)
        students = [
            ("23IT101", "Udhaya Kumar", "Information Technology", "Emerald Hostel", FoodCategory.NON_VEG.value),
            ("23IT102", "Arun Prakash", "Information Technology", "Emerald Hostel", FoodCategory.VEG.value),
            ("23CS101", "Deepika R", "Computer Science", "Sapphire Hostel", FoodCategory.VEG.value),
            ("23EC105", "Mohammed Rafi", "Electronics & Comm", "Emerald Hostel", FoodCategory.NON_VEG.value),
            ("23ME110", "Priya Devi", "Mechanical Engg", "Sapphire Hostel", FoodCategory.VEG.value),
            ("23AD104", "Karthik S", "AI & Data Science", "Ruby Hostel", FoodCategory.NON_VEG.value),
        ]
        for sid, name, dept, hostel, cat in students:
            u = User(
                username=sid,
                password_hash=hash_password("Student@1234"),
                role=UserRole.STUDENT.value,
                is_active=True,
            )
            db.add(u)
            db.flush()
            db.add(
                Student(
                    user_id=u.id,
                    student_id=sid,
                    name=name,
                    department=dept,
                    hostel_name=hostel,
                    food_category=cat,
                    is_active=True,
                )
            )
            print(f"  [+] Student: {sid} / Student@1234 ({name} - {cat})")

        db.commit()
        print("\n[SUCCESS] Fastavel seed complete!")
    except Exception as exc:
        db.rollback()
        print(f"[ERROR] Seed failed: {exc}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed()
