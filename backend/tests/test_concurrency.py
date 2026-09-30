from datetime import time
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.models.server import MessServer
from app.models.session import DinnerSession
from app.models.student import Student
from app.models.user import User, UserRole
from app.utils.time_utils import today_kolkata


def setup_test_data(db: Session):
    # Create student
    u_st = User(username="23IT200", password_hash=get_password_hash("pass123"), role=UserRole.STUDENT.value, is_active=True)
    db.add(u_st)
    db.flush()
    st = Student(
        student_id="23IT200",
        user_id=u_st.id,
        name="Concurrent Test Student",
        email="concurrent@hostel.edu",
        hostel="A Block",
        block="1",
        room_number="101",
        is_active=True,
    )
    db.add(st)

    # Create two mess servers
    u_srv1 = User(username="srv_race1", password_hash=get_password_hash("pass123"), role=UserRole.MESS_SERVER.value, is_active=True)
    u_srv2 = User(username="srv_race2", password_hash=get_password_hash("pass123"), role=UserRole.MESS_SERVER.value, is_active=True)
    db.add_all([u_srv1, u_srv2])
    db.flush()

    srv1 = MessServer(user_id=u_srv1.id, employee_id="RACE01", name="Server Race 1", is_active=True)
    srv2 = MessServer(user_id=u_srv2.id, employee_id="RACE02", name="Server Race 2", is_active=True)
    db.add_all([srv1, srv2])

    # Today's dinner session
    session = DinnerSession(
        session_date=today_kolkata(),
        meal_type="DINNER",
        start_time=time(18, 0),
        end_time=time(22, 0),
        is_active=True,
    )
    db.add(session)
    db.commit()


def test_concurrent_dinner_approvals(client: TestClient, db_session: Session):
    """
    Simulates race condition / duplicate approval prevention:
    Two mess servers attempt to approve the same student's token.
    Request 1 -> SUCCESS (200)
    Request 2 -> TOKEN_ALREADY_USED (409 Conflict)
    """
    setup_test_data(db_session)

    # Login student and both servers
    st_token = client.post("/api/v1/auth/student/login", json={"username": "23IT200", "password": "pass123"}).json()["data"]["access_token"]
    srv1_token = client.post("/api/v1/auth/server/login", json={"username": "srv_race1", "password": "pass123"}).json()["data"]["access_token"]
    srv2_token = client.post("/api/v1/auth/server/login", json={"username": "srv_race2", "password": "pass123"}).json()["data"]["access_token"]

    # Student generates QR token
    token_resp = client.post("/api/v1/student/dinner/token", headers={"Authorization": f"Bearer {st_token}"}).json()
    token_id = token_resp["data"]["token_id"]

    # Server 1 approves -> Must succeed
    res1 = client.post(
        "/api/v1/server/dinner/approve",
        json={"token_id": token_id},
        headers={"Authorization": f"Bearer {srv1_token}"},
    )
    assert res1.status_code == 200
    assert res1.json()["success"] is True
    assert res1.json()["data"]["student_id"] == "23IT200"

    # Server 2 attempts to approve the same token -> Must be rejected with 409 Conflict
    res2 = client.post(
        "/api/v1/server/dinner/approve",
        json={"token_id": token_id},
        headers={"Authorization": f"Bearer {srv2_token}"},
    )
    assert res2.status_code == 409
    assert res2.json()["success"] is False
    assert res2.json()["error"]["code"] in ("TOKEN_ALREADY_USED", "TOKEN_USED")
