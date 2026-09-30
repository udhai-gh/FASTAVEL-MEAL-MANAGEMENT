from datetime import time, timedelta

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.server import MessServer
from app.models.serving import MealServing
from app.models.session import DinnerSession
from app.models.student import Student
from app.models.token import DinnerToken, TokenStatus
from app.models.user import User, UserRole
from app.utils.time_utils import now_kolkata, today_kolkata


def test_user_student_relation(db_session: Session):
    user = User(
        username="23IT101",
        password_hash="mock_hash",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    student = Student(
        student_id="23IT101",
        user_id=user.id,
        name="Udhaya Kumar",
        email="udhaya@hostel.edu",
        hostel="A Block",
        block="First Floor",
        room_number="204",
        is_active=True,
    )
    db_session.add(student)
    db_session.commit()
    db_session.refresh(student)

    assert student.id is not None
    assert student.user.username == "23IT101"
    assert user.student_profile.name == "Udhaya Kumar"


def test_dinner_session_unique_constraint(db_session: Session):
    s1 = DinnerSession(
        session_date=today_kolkata(),
        meal_type="DINNER",
        start_time=time(18, 30),
        end_time=time(21, 0),
        is_active=True,
    )
    db_session.add(s1)
    db_session.commit()

    # Attempt to insert same session_date + meal_type
    s2 = DinnerSession(
        session_date=today_kolkata(),
        meal_type="DINNER",
        start_time=time(19, 0),
        end_time=time(22, 0),
        is_active=True,
    )
    db_session.add(s2)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_serving_unique_constraint_duplicate_prevention(db_session: Session):
    # Setup user & student
    u1 = User(username="23IT102", password_hash="hash", role=UserRole.STUDENT.value)
    db_session.add(u1)
    db_session.commit()
    student = Student(
        student_id="23IT102",
        user_id=u1.id,
        name="Arun",
        email="arun@hostel.edu",
        hostel="B Block",
        block="Ground",
        room_number="101",
    )
    db_session.add(student)

    # Setup server
    u2 = User(username="server01", password_hash="hash", role=UserRole.MESS_SERVER.value)
    db_session.add(u2)
    db_session.commit()
    server = MessServer(
        user_id=u2.id,
        employee_id="EMP01",
        name="Ramesh Server",
    )
    db_session.add(server)

    # Setup session
    session = DinnerSession(
        session_date=today_kolkata(),
        meal_type="DINNER",
        start_time=time(18, 30),
        end_time=time(21, 0),
    )
    db_session.add(session)
    db_session.commit()

    # Create tokens
    t1 = DinnerToken(
        student_id=student.id,
        dinner_session_id=session.id,
        token_hash="hash1",
        status=TokenStatus.ACTIVE.value,
        expires_at=now_kolkata() + timedelta(minutes=5),
    )
    t2 = DinnerToken(
        student_id=student.id,
        dinner_session_id=session.id,
        token_hash="hash2",
        status=TokenStatus.ACTIVE.value,
        expires_at=now_kolkata() + timedelta(minutes=5),
    )
    db_session.add_all([t1, t2])
    db_session.commit()

    # First serving succeeds
    srv1 = MealServing(
        student_id=student.id,
        dinner_session_id=session.id,
        token_id=t1.id,
        server_id=server.id,
    )
    db_session.add(srv1)
    db_session.commit()

    # Second serving for same student and same dinner_session MUST FAIL at DB constraint level
    srv2 = MealServing(
        student_id=student.id,
        dinner_session_id=session.id,
        token_id=t2.id,
        server_id=server.id,
    )
    db_session.add(srv2)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
