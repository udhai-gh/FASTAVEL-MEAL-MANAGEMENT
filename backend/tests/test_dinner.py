import hashlib
from datetime import date, time, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.models.server import MessServer
from app.models.serving import MealServing
from app.models.session import DinnerSession
from app.models.student import Student
from app.models.token import DinnerToken, TokenStatus
from app.models.user import User, UserRole
from app.utils.time_utils import ensure_aware, now_kolkata, today_kolkata


def _setup_full(db: Session):
    """Seeds a complete environment: admin, server, student, dinner session."""
    # Student
    u_st = User(username="23IT101", password_hash=get_password_hash("Student@1234"), role=UserRole.STUDENT.value)
    db.add(u_st)
    db.flush()
    student = Student(
        student_id="23IT101", user_id=u_st.id,
        name="Udhaya", email="u@h.edu",
        hostel="A Block", block="First", room_number="204",
    )
    db.add(student)

    # Server
    u_srv = User(username="server01", password_hash=get_password_hash("Server@1234"), role=UserRole.MESS_SERVER.value)
    db.add(u_srv)
    db.flush()
    server = MessServer(user_id=u_srv.id, employee_id="SRV01", name="Ramesh")
    db.add(server)

    # Admin
    u_adm = User(username="admin@mess.local", password_hash=get_password_hash("Admin@1234"), role=UserRole.ADMIN.value)
    db.add(u_adm)

    # Today's dinner session
    session = DinnerSession(
        session_date=today_kolkata(), meal_type="DINNER",
        start_time=time(18, 30), end_time=time(21, 0), is_active=True,
    )
    db.add(session)
    db.commit()
    db.refresh(student)
    db.refresh(server)
    db.refresh(session)
    return student, server, session


def _login(client: TestClient, username: str, password: str, role_path: str) -> str:
    resp = client.post(f"/api/v1/auth/{role_path}/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.json()
    return resp.json()["data"]["access_token"]


# ─── Student flow ──────────────────────────────────────────────────────────────

def test_student_today_dinner_eligible(client: TestClient, db_session: Session):
    _setup_full(db_session)
    token = _login(client, "23IT101", "Student@1234", "student")
    resp = client.get("/api/v1/student/dinner/today", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["eligible"] is True
    assert data["reason"] == "ELIGIBLE"


def test_student_generate_qr_token(client: TestClient, db_session: Session):
    _setup_full(db_session)
    token = _login(client, "23IT101", "Student@1234", "student")
    resp = client.post("/api/v1/student/dinner/token", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["raw_token"].startswith("DNR_")
    assert data["qr_image"].startswith("data:image/png;base64,")
    assert data["status"] == "ACTIVE"


def test_qr_token_expires(db_session: Session):
    """QR token must be expired by expiry time."""
    student, server, session = _setup_full(db_session)
    raw = "DNR_" + "a" * 64
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    token = DinnerToken(
        student_id=student.id,
        dinner_session_id=session.id,
        token_hash=token_hash,
        status=TokenStatus.ACTIVE.value,
        expires_at=now_kolkata() - timedelta(minutes=1),  # already expired
    )
    db_session.add(token)
    db_session.commit()

    assert ensure_aware(token.expires_at) < now_kolkata()
    assert token.status == TokenStatus.ACTIVE.value  # hasn't been swept yet


# ─── Full flow: generate → verify → approve ────────────────────────────────────

def test_full_dinner_flow(client: TestClient, db_session: Session):
    _setup_full(db_session)

    student_token = _login(client, "23IT101", "Student@1234", "student")
    server_token = _login(client, "server01", "Server@1234", "server")

    # 1. Generate QR
    gen_resp = client.post("/api/v1/student/dinner/token", headers={"Authorization": f"Bearer {student_token}"})
    assert gen_resp.status_code == 200
    raw_token = gen_resp.json()["data"]["raw_token"]
    token_id = gen_resp.json()["data"]["token_id"]

    # 2. Server verifies
    verify_resp = client.post(
        "/api/v1/server/dinner/verify",
        json={"raw_token": raw_token},
        headers={"Authorization": f"Bearer {server_token}"},
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["data"]["student_id"] == "23IT101"
    assert verify_resp.json()["data"]["status"] == "ACTIVE"

    # 3. Server approves
    approve_resp = client.post(
        "/api/v1/server/dinner/approve",
        json={"token_id": token_id},
        headers={"Authorization": f"Bearer {server_token}"},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["data"]["student_id"] == "23IT101"

    # 4. Token is now USED
    db_token = db_session.scalar(select(DinnerToken).where(DinnerToken.id == token_id))
    assert db_token.status == TokenStatus.USED.value


# ─── Duplicate prevention tests ────────────────────────────────────────────────

def test_same_token_cannot_be_used_twice(client: TestClient, db_session: Session):
    _setup_full(db_session)
    student_token = _login(client, "23IT101", "Student@1234", "student")
    server_token = _login(client, "server01", "Server@1234", "server")

    gen_resp = client.post("/api/v1/student/dinner/token", headers={"Authorization": f"Bearer {student_token}"})
    raw_token = gen_resp.json()["data"]["raw_token"]
    token_id = gen_resp.json()["data"]["token_id"]

    # First approve succeeds
    r1 = client.post(
        "/api/v1/server/dinner/approve",
        json={"token_id": token_id},
        headers={"Authorization": f"Bearer {server_token}"},
    )
    assert r1.status_code == 200

    # Second approve must fail
    r2 = client.post(
        "/api/v1/server/dinner/approve",
        json={"token_id": token_id},
        headers={"Authorization": f"Bearer {server_token}"},
    )
    assert r2.status_code == 409
    assert r2.json()["error"]["code"] in ("TOKEN_ALREADY_USED", "TOKEN_USED")


def test_student_cannot_receive_dinner_twice(client: TestClient, db_session: Session):
    """Even with a fresh QR, student cannot be served twice in same session."""
    _setup_full(db_session)
    student_token = _login(client, "23IT101", "Student@1234", "student")
    server_token = _login(client, "server01", "Server@1234", "server")

    # First serving
    gen1 = client.post("/api/v1/student/dinner/token", headers={"Authorization": f"Bearer {student_token}"})
    token_id_1 = gen1.json()["data"]["token_id"]
    client.post(
        "/api/v1/server/dinner/approve",
        json={"token_id": token_id_1},
        headers={"Authorization": f"Bearer {server_token}"},
    )

    # Attempt second QR generation
    gen2 = client.post("/api/v1/student/dinner/token", headers={"Authorization": f"Bearer {student_token}"})
    assert gen2.status_code == 409
    assert gen2.json()["error"]["code"] == "ALREADY_SERVED"


def test_invalid_token_rejected(client: TestClient, db_session: Session):
    _setup_full(db_session)
    server_token = _login(client, "server01", "Server@1234", "server")

    resp = client.post(
        "/api/v1/server/dinner/verify",
        json={"raw_token": "DNR_fakefakefake000000000000000000000000000000000000000000000000000000"},
        headers={"Authorization": f"Bearer {server_token}"},
    )
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "INVALID_TOKEN"


def test_expired_token_rejected(client: TestClient, db_session: Session):
    student, server, session = _setup_full(db_session)
    server_token = _login(client, "server01", "Server@1234", "server")

    raw = "DNR_" + "b" * 64
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    expired_token = DinnerToken(
        student_id=student.id,
        dinner_session_id=session.id,
        token_hash=token_hash,
        status=TokenStatus.ACTIVE.value,
        expires_at=now_kolkata() - timedelta(minutes=10),
    )
    db_session.add(expired_token)
    db_session.commit()

    resp = client.post(
        "/api/v1/server/dinner/verify",
        json={"raw_token": raw},
        headers={"Authorization": f"Bearer {server_token}"},
    )
    assert resp.status_code == 410
    assert resp.json()["error"]["code"] == "TOKEN_EXPIRED"


def test_student_role_cannot_access_server_endpoint(client: TestClient, db_session: Session):
    _setup_full(db_session)
    student_token = _login(client, "23IT101", "Student@1234", "student")

    resp = client.post(
        "/api/v1/server/dinner/verify",
        json={"raw_token": "DNR_anything"},
        headers={"Authorization": f"Bearer {student_token}"},
    )
    assert resp.status_code == 403
