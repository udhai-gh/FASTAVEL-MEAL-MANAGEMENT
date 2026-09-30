"""
Seed script for development data.
Run: python -m app.utils.seed
Creates admin, mess servers, and students with documented dev credentials.
"""

import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(__file__))))

from datetime import time
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, engine
from app.core.security import get_password_hash
from app.models import Base
from app.models.user import User, UserRole
from app.models.student import Student
from app.models.server import MessServer
from app.models.session import DinnerSession
from app.utils.time_utils import today_kolkata


def seed():
    # Ensure tables exist
    Base.metadata.create_all(bind=engine)

    db: Session = SessionLocal()
    try:
        # Skip if already seeded
        if db.query(User).filter(User.username == "admin@mess.local").first():
            print("[INFO] Seed data already exists. Skipping.")
            return

        print("[*] Seeding development data...")

        # -- Admin --
        admin_user = User(
            username="admin@mess.local",
            password_hash=get_password_hash("Admin@1234"),
            role=UserRole.ADMIN.value,
            is_active=True,
        )
        db.add(admin_user)
        db.flush()
        print("  [+] Admin: admin@mess.local / Admin@1234")

        # -- Mess Servers --
        server_credentials = [
            ("server01", "SRV01", "Ramesh Kumar"),
            ("server02", "SRV02", "Suresh Babu"),
        ]
        for username, emp_id, name in server_credentials:
            su = User(
                username=username,
                password_hash=get_password_hash("Server@1234"),
                role=UserRole.MESS_SERVER.value,
                is_active=True,
            )
            db.add(su)
            db.flush()
            db.add(MessServer(user_id=su.id, employee_id=emp_id, name=name, is_active=True))
            print(f"  [+] Server: {username} / Server@1234")

        # -- Students --
        students_data = [
            ("23IT101", "Udhaya Kumar",    "udhaya@hostel.edu",   "A Block", "First Floor", "204"),
            ("23IT102", "Arun Prakash",    "arun@hostel.edu",     "A Block", "First Floor", "205"),
            ("23IT103", "Priya Devi",      "priya@hostel.edu",    "B Block", "Ground Floor", "101"),
            ("23IT104", "Mohammed Rafi",   "rafi@hostel.edu",     "B Block", "Ground Floor", "102"),
            ("23CS101", "Deepika R",       "deepika@hostel.edu",  "C Block", "Second Floor", "302"),
        ]
        for sid, name, email, hostel, block, room in students_data:
            su = User(
                username=sid,
                password_hash=get_password_hash("Student@1234"),
                role=UserRole.STUDENT.value,
                is_active=True,
            )
            db.add(su)
            db.flush()
            db.add(Student(
                student_id=sid,
                user_id=su.id,
                name=name,
                email=email,
                hostel=hostel,
                block=block,
                room_number=room,
                is_active=True,
            ))
            print(f"  [+] Student: {sid} / Student@1234  ({name})")

        # -- Today's Dinner Session --
        today = today_kolkata()
        existing = db.query(DinnerSession).filter(
            DinnerSession.session_date == today,
            DinnerSession.meal_type == "DINNER",
        ).first()
        if not existing:
            db.add(DinnerSession(
                session_date=today,
                meal_type="DINNER",
                start_time=time(18, 30),
                end_time=time(21, 0),
                is_active=True,
            ))
            print(f"  [+] Dinner session created for {today} (18:30-21:00)")

        db.commit()
        print("\n[SUCCESS] Development seed complete!")
        print("\nDevelopment Login Credentials:")
        print("  Admin:   admin@mess.local  /  Admin@1234   -> /api/v1/auth/admin/login")
        print("  Server:  server01          /  Server@1234  -> /api/v1/auth/server/login")
        print("  Student: 23IT101           /  Student@1234 -> /api/v1/auth/student/login")

    except Exception as e:
        db.rollback()
        print(f"[ERROR] Seed failed: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed()
