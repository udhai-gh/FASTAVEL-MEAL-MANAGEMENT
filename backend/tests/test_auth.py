from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.models.audit import AuditLog
from app.models.server import MessServer
from app.models.student import Student
from app.models.user import User, UserRole


def setup_users(db: Session):
    # Student
    u_student = User(
        username="23IT101",
        password_hash=get_password_hash("password123"),
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add(u_student)
    db.flush()
    s = Student(
        student_id="23IT101",
        user_id=u_student.id,
        name="Udhaya",
        email="udhaya@hostel.edu",
        hostel="A Block",
        block="First Floor",
        room_number="204",
    )
    db.add(s)

    # Server
    u_server = User(
        username="server01",
        password_hash=get_password_hash("serverpass123"),
        role=UserRole.MESS_SERVER.value,
        is_active=True,
    )
    db.add(u_server)
    db.flush()
    srv = MessServer(
        user_id=u_server.id,
        employee_id="SRV01",
        name="Mess Staff 1",
    )
    db.add(srv)

    # Admin
    u_admin = User(
        username="admin@mess.local",
        password_hash=get_password_hash("adminpass123"),
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    db.add(u_admin)
    db.commit()


def test_student_login_and_me(client: TestClient, db_session: Session):
    setup_users(db_session)

    # Student login
    resp = client.post(
        "/api/v1/auth/student/login",
        json={"username": "23IT101", "password": "password123"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["data"]["role"] == "STUDENT"
    assert data["data"]["name"] == "Udhaya"
    token = data["data"]["access_token"]

    # Verify /me endpoint
    resp_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp_me.status_code == 200
    me_data = resp_me.json()
    assert me_data["data"]["username"] == "23IT101"
    assert me_data["data"]["profile_details"]["hostel"] == "A Block"


def test_login_invalid_password(client: TestClient, db_session: Session):
    setup_users(db_session)
    resp = client.post(
        "/api/v1/auth/student/login",
        json={"username": "23IT101", "password": "wrongpassword"},
    )
    assert resp.status_code == 401
    assert resp.json()["success"] is False
    assert resp.json()["error"]["code"] == "INVALID_CREDENTIALS"

    # Check audit log logged failed attempt
    log = db_session.scalar(select(AuditLog).where(AuditLog.action == "LOGIN_FAILED"))
    assert log is not None


def test_student_cannot_login_to_admin_portal(client: TestClient, db_session: Session):
    setup_users(db_session)
    resp = client.post(
        "/api/v1/auth/admin/login",
        json={"username": "23IT101", "password": "password123"},
    )
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "FORBIDDEN"


def test_token_refresh(client: TestClient, db_session: Session):
    setup_users(db_session)
    resp = client.post(
        "/api/v1/auth/student/login",
        json={"username": "23IT101", "password": "password123"},
    )
    refresh_token = resp.json()["data"]["refresh_token"]

    resp_ref = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert resp_ref.status_code == 200
    assert "access_token" in resp_ref.json()["data"]
