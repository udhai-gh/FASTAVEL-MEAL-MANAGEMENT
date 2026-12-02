import concurrent.futures
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import pytz
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import Base, get_db
from app.core.security import hash_password
from app.main import app
from app.models import FoodCategory, FoodServer, Student, User, UserRole
from app.repositories.meal_repo import MealRepository

IST = pytz.timezone("Asia/Kolkata")


def _ist_dt(hour: int, minute: int = 0) -> datetime:
    return IST.localize(datetime(2026, 12, 2, hour, minute, 0))


def _seed_entities(db: Session) -> dict:
    MealRepository.ensure_default_configs(db)
    MealRepository.ensure_sessions_for_date(db, _ist_dt(10, 0).date())

    # Admin
    u_admin = User(username="admin@fastavel.edu", password_hash=hash_password("Admin@1234"), role=UserRole.ADMIN.value, is_active=True)
    db.add(u_admin)

    # 2 Food Servers
    u_srv1 = User(username="server01", password_hash=hash_password("Server@1234"), role=UserRole.FOOD_SERVER.value, is_active=True)
    u_srv2 = User(username="server02", password_hash=hash_password("Server@1234"), role=UserRole.FOOD_SERVER.value, is_active=True)
    db.add_all([u_srv1, u_srv2])
    db.flush()

    srv1 = FoodServer(user_id=u_srv1.id, server_code="server01", name="Ramesh", counter_name="Counter A", is_active=True)
    srv2 = FoodServer(user_id=u_srv2.id, server_code="server02", name="Suresh", counter_name="Counter B", is_active=True)
    db.add_all([srv1, srv2])

    # Student (NON_VEG)
    u_st = User(username="23IT101", password_hash=hash_password("Student@1234"), role=UserRole.STUDENT.value, is_active=True)
    db.add(u_st)
    db.flush()
    st = Student(
        user_id=u_st.id,
        student_id="23IT101",
        name="Udhaya Kumar",
        department="Information Technology",
        hostel_name="Emerald Hostel",
        food_category=FoodCategory.NON_VEG.value,
        is_active=True,
    )
    db.add(st)
    db.commit()
    return {"student": st, "srv1": srv1, "srv2": srv2}


def test_health_and_auth_guards(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["data"]["timezone"] == "Asia/Kolkata"

    # Student cannot log into admin portal
    bad = client.post("/api/v1/auth/admin/login", json={"username": "23IT101", "password": "Student@1234"})
    assert bad.status_code == 403

    # Student login succeeds and returns profile
    login = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"})
    assert login.status_code == 200
    tokens = login.json()["data"]
    assert tokens["role"] == "STUDENT"

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert me.status_code == 200
    assert me.json()["data"]["food_category"] == "NON_VEG"
    assert me.json()["data"]["department"] == "Information Technology"

    # Refresh token rotation & logout invalidation
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert ref.status_code == 200
    new_refresh = ref.json()["data"]["refresh_token"]

    # Old refresh token is now revoked
    reused = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert reused.status_code == 401

    # Logout invalidates new refresh token
    out = client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": new_refresh},
        headers={"Authorization": f"Bearer {ref.json()['data']['access_token']}"},
    )
    assert out.status_code == 200
    after_logout = client.post("/api/v1/auth/refresh", json={"refresh_token": new_refresh})
    assert after_logout.status_code == 401


def test_meal_timings_and_availability_rules(client: TestClient, db_session: Session):
    _seed_entities(db_session)
    st_tok = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    headers = {"Authorization": f"Bearer {st_tok}"}

    # Scenario A: At 10:00 AM IST -> Breakfast Expired, Lunch/Snacks/Dinner Not Available
    with patch("app.services.meal_service.now_kolkata", return_value=_ist_dt(10, 0)), \
         patch("app.services.meal_service.today_kolkata", return_value=_ist_dt(10, 0).date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=_ist_dt(10, 0)), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=_ist_dt(10, 0).date()):
        resp = client.get("/api/v1/student/meals/today", headers=headers).json()["data"]["meals"]
        by_type = {m["meal_type"]: m for m in resp}
        assert by_type["BREAKFAST"]["availability"] == "EXPIRED"
        assert by_type["LUNCH"]["availability"] == "NOT_AVAILABLE"
        assert by_type["SNACKS"]["availability"] == "NOT_AVAILABLE"
        assert by_type["DINNER"]["availability"] == "NOT_AVAILABLE"

        # Cannot generate QR for future meal (Lunch)
        future_qr = client.post("/api/v1/student/meals/LUNCH/qr", headers=headers)
        assert future_qr.status_code == 400
        assert future_qr.json()["error"]["code"] == "SESSION_NOT_STARTED"

    # Scenario B: At 5:00 PM IST -> Breakfast Expired, Lunch Expired, Snacks Available, Dinner Not Available
    with patch("app.services.meal_service.now_kolkata", return_value=_ist_dt(17, 0)), \
         patch("app.services.meal_service.today_kolkata", return_value=_ist_dt(17, 0).date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=_ist_dt(17, 0)), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=_ist_dt(17, 0).date()):
        resp = client.get("/api/v1/student/meals/today", headers=headers).json()["data"]["meals"]
        by_type = {m["meal_type"]: m for m in resp}
        assert by_type["BREAKFAST"]["availability"] == "EXPIRED"
        assert by_type["LUNCH"]["availability"] == "EXPIRED"
        assert by_type["SNACKS"]["availability"] == "AVAILABLE"
        assert by_type["SNACKS"]["can_generate_qr"] is True
        assert by_type["DINNER"]["availability"] == "NOT_AVAILABLE"


def test_independent_meal_collection_snacks_does_not_block_dinner(client: TestClient, db_session: Session):
    _seed_entities(db_session)
    st_tok = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    st_headers = {"Authorization": f"Bearer {st_tok}"}
    srv_headers = {"Authorization": f"Bearer {srv_tok}"}

    # 1. At 5:00 PM IST -> Generate & Collect Snacks
    dt_5pm = _ist_dt(17, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_5pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_5pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_5pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_5pm.date()), \
         patch("app.routers.server.now_kolkata", return_value=dt_5pm), \
         patch("app.routers.server.today_kolkata", return_value=dt_5pm.date()):
        qr_res = client.post("/api/v1/student/meals/SNACKS/qr", headers=st_headers)
        assert qr_res.status_code == 200
        snacks_raw = qr_res.json()["data"]["raw_token"]
        snacks_token_id = qr_res.json()["data"]["token_id"]

        ver = client.post("/api/v1/server/scan/verify", json={"token": snacks_raw}, headers=srv_headers)
        assert ver.status_code == 200
        assert ver.json()["data"]["food_category"] == "NON_VEG"
        assert ver.json()["data"]["meal_type"] == "SNACKS"

        app_res = client.post("/api/v1/server/scan/approve", json={"token_id": snacks_token_id}, headers=srv_headers)
        assert app_res.status_code == 200
        assert app_res.json()["data"]["message"] == "Snacks Received Successfully"

        # Duplicate scan of Snacks QR fails
        dup = client.post("/api/v1/server/scan/verify", json={"token": snacks_raw}, headers=srv_headers)
        assert dup.status_code == 409
        assert dup.json()["error"]["message"] == "Meal Already Received. Duplicate Collection Not Allowed."

        # Dashboard counts show 1 Snacks distributed (1 Non-Veg)
        sdash = client.get("/api/v1/server/dashboard", headers=srv_headers).json()["data"]
        assert sdash["current_session"]["meal_type"] == "SNACKS"
        assert sdash["total_meals_distributed"] == 1
        assert sdash["non_veg_meal_count"] == 1
        assert sdash["veg_meal_count"] == 0

    # 2. At 7:30 PM IST -> Dinner MUST still be available!
    dt_730pm = _ist_dt(19, 30)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_730pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_730pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_730pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_730pm.date()):
        meals = client.get("/api/v1/student/meals/today", headers=st_headers).json()["data"]["meals"]
        by_type = {m["meal_type"]: m for m in meals}
        assert by_type["SNACKS"]["availability"] == "RECEIVED"
        assert by_type["DINNER"]["availability"] == "AVAILABLE"
        assert by_type["DINNER"]["can_generate_qr"] is True

        # Generate & Redeem Dinner QR
        dnr_qr = client.post("/api/v1/student/meals/DINNER/qr", headers=st_headers).json()["data"]
        dnr_ver = client.post("/api/v1/server/scan/verify", json={"token": dnr_qr["raw_token"]}, headers=srv_headers)
        assert dnr_ver.status_code == 200
        assert dnr_ver.json()["data"]["meal_type"] == "DINNER"

        dnr_app = client.post("/api/v1/server/scan/approve", json={"token_id": dnr_qr["token_id"]}, headers=srv_headers)
        assert dnr_app.status_code == 200
        assert dnr_app.json()["data"]["message"] == "Dinner Received Successfully"


def test_wrong_session_and_expired_qr_rejections(client: TestClient, db_session: Session):
    _seed_entities(db_session)
    st_tok = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    st_headers = {"Authorization": f"Bearer {st_tok}"}
    srv_headers = {"Authorization": f"Bearer {srv_tok}"}

    # Generate Breakfast QR at 8:00 AM
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        bf_raw = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=st_headers).json()["data"]["raw_token"]

    # Try scanning Breakfast QR during Lunch at 12:30 PM -> Expired
    dt_1230pm = _ist_dt(12, 30)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_1230pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_1230pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_1230pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_1230pm.date()):
        res = client.post("/api/v1/server/scan/verify", json={"token": bf_raw}, headers=srv_headers)
        assert res.status_code == 410
        assert res.json()["error"]["message"] == "QR Code Expired. Please Use The QR Code During The Correct Meal Timing."


def test_admin_crud_meal_config_and_concurrent_redemption(client: TestClient, db_session: Session, tmp_path: Path):
    _seed_entities(db_session)
    adm_tok = client.post("/api/v1/auth/admin/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # Admin updates Dinner timing and menus
    dt_8pm = _ist_dt(20, 0)
    with patch("app.routers.admin.today_kolkata", return_value=dt_8pm.date()), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8pm.date()):
        upd = client.put(
            "/api/v1/admin/meal-configs/DINNER",
            json={
                "start_time": "19:30",
                "end_time": "22:00",
                "is_enabled": True,
                "veg_menu": "Veg Biryani, Raita",
                "non_veg_menu": "Chicken Biryani, Boiled Egg",
            },
            headers=adm_headers,
        )
        assert upd.status_code == 200
        assert upd.json()["data"]["non_veg_menu"] == "Chicken Biryani, Boiled Egg"

    # Admin creates & edits student
    created = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "24CS999",
            "name": "Test Student",
            "department": "CSE",
            "hostel_name": "Ruby Hostel",
            "food_category": "VEG",
            "password": "Password@123",
        },
        headers=adm_headers,
    )
    assert created.status_code == 201
    new_id = created.json()["data"]["id"]
    edited = client.put(
        f"/api/v1/admin/students/{new_id}",
        json={"food_category": "NON_VEG", "hostel_name": "Emerald Hostel"},
        headers=adm_headers,
    )
    assert edited.status_code == 200
    assert edited.json()["data"]["food_category"] == "NON_VEG"

    # Concurrent approval race-condition test using independent per-thread DB connections
    conc_db = tmp_path / "concurrent.db"
    conc_engine = create_engine(
        f"sqlite:///{conc_db}",
        connect_args={"check_same_thread": False, "timeout": 15},
    )
    Base.metadata.create_all(bind=conc_engine)
    ConcSession = sessionmaker(autocommit=False, autoflush=False, bind=conc_engine)
    with ConcSession() as s:
        _seed_entities(s)

    def override_conc_db():
        s = ConcSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override_conc_db
    try:
        with TestClient(app) as conc_client:
            st_tok = conc_client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
            srv1_tok = conc_client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
            srv2_tok = conc_client.post("/api/v1/auth/server/login", json={"username": "server02", "password": "Server@1234"}).json()["data"]["access_token"]

            with patch("app.services.meal_service.now_kolkata", return_value=dt_8pm), \
                 patch("app.services.meal_service.today_kolkata", return_value=dt_8pm.date()), \
                 patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8pm), \
                 patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8pm.date()):
                token_id = conc_client.post(
                    "/api/v1/student/meals/DINNER/qr",
                    headers={"Authorization": f"Bearer {st_tok}"},
                ).json()["data"]["token_id"]

                def approve_call(tok: str):
                    r = conc_client.post(
                        "/api/v1/server/scan/approve",
                        json={"token_id": token_id},
                        headers={"Authorization": f"Bearer {tok}"},
                    )
                    return r.status_code

                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                    f1 = ex.submit(approve_call, srv1_tok)
                    f2 = ex.submit(approve_call, srv2_tok)
                    codes = sorted([f1.result(), f2.result()])

                assert codes == [200, 409]
    finally:
        conc_engine.dispose()

    # Restore standard fixture override & export CSV
    def restore_db():
        yield db_session

    app.dependency_overrides[get_db] = restore_db
    csv_res = client.get("/api/v1/admin/collections/export", headers=adm_headers)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]


def test_student_wise_independent_collection_statuses(client: TestClient, db_session: Session):
    """
    Verifies all 5 student-isolation requirements:
    1. Student 101 scans breakfast -> ONLY 101 becomes Received; 102 & 103 stay Not Received.
    2. Student 102 scans breakfast -> ONLY 102 becomes Received; 103 stays Not Received.
    3. Student 101 cannot collect breakfast again (409).
    4. Student 101 can still collect lunch, snacks, and dinner independently.
    5. Student 103 remains Not Received until they collect their own meal.
    """
    _seed_entities(db_session)

    # Add students 102 and 103
    for sid, name, cat in [
        ("23IT102", "Student 102", FoodCategory.VEG.value),
        ("23IT103", "Student 103", FoodCategory.NON_VEG.value),
    ]:
        u = User(username=sid, password_hash=hash_password("Student@1234"), role=UserRole.STUDENT.value, is_active=True)
        db_session.add(u)
        db_session.flush()
        db_session.add(
            Student(
                user_id=u.id,
                student_id=sid,
                name=name,
                department="IT",
                hostel_name="Emerald Hostel",
                food_category=cat,
                is_active=True,
            )
        )
    db_session.commit()

    def login_student(sid: str):
        tok = client.post("/api/v1/auth/student/login", json={"username": sid, "password": "Student@1234"}).json()["data"]["access_token"]
        return {"Authorization": f"Bearer {tok}"}

    h101 = login_student("23IT101")
    h102 = login_student("23IT102")
    h103 = login_student("23IT103")
    srv_tok = client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    srv_headers = {"Authorization": f"Bearer {srv_tok}"}

    def meals_map(headers: dict) -> dict:
        res = client.get("/api/v1/student/meals/today", headers=headers)
        assert res.status_code == 200
        return {m["meal_type"]: m for m in res.json()["data"]["meals"]}

    # 1. Breakfast time (8:00 AM IST): Student 101 scans & collects Breakfast
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()), \
         patch("app.routers.server.now_kolkata", return_value=dt_8am), \
         patch("app.routers.server.today_kolkata", return_value=dt_8am.date()):
        qr101 = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=h101).json()["data"]
        assert client.post("/api/v1/server/scan/verify", json={"token": qr101["raw_token"]}, headers=srv_headers).status_code == 200
        assert client.post("/api/v1/server/scan/approve", json={"token_id": qr101["token_id"]}, headers=srv_headers).status_code == 200

        # ONLY 101 is Received; 102 and 103 remain Available / Not Received
        assert meals_map(h101)["BREAKFAST"]["availability"] == "RECEIVED"
        assert meals_map(h102)["BREAKFAST"]["availability"] == "AVAILABLE"
        assert meals_map(h103)["BREAKFAST"]["availability"] == "AVAILABLE"

        # Server dashboard per-student status matches independently
        sdash = client.get("/api/v1/server/dashboard", headers=srv_headers).json()["data"]
        statuses = {s["student_id"]: s["collection_status"] for s in sdash["student_statuses"]}
        assert statuses == {"23IT101": "Received", "23IT102": "Not Received", "23IT103": "Not Received"}

        # 3. Student 101 cannot collect Breakfast again
        dup_qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=h101)
        assert dup_qr.status_code == 409
        dup_scan = client.post("/api/v1/server/scan/verify", json={"token": qr101["raw_token"]}, headers=srv_headers)
        assert dup_scan.status_code == 409
        assert "Meal Already Received" in dup_scan.json()["error"]["message"]

        # 2. Student 102 scans & collects Breakfast independently -> ONLY 102 becomes Received; 103 stays Not Received
        qr102 = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=h102).json()["data"]
        assert client.post("/api/v1/server/scan/verify", json={"token": qr102["raw_token"]}, headers=srv_headers).status_code == 200
        assert client.post("/api/v1/server/scan/approve", json={"token_id": qr102["token_id"]}, headers=srv_headers).status_code == 200

        assert meals_map(h101)["BREAKFAST"]["availability"] == "RECEIVED"
        assert meals_map(h102)["BREAKFAST"]["availability"] == "RECEIVED"
        assert meals_map(h103)["BREAKFAST"]["availability"] == "AVAILABLE"

        sdash2 = client.get("/api/v1/server/dashboard", headers=srv_headers).json()["data"]
        statuses2 = {s["student_id"]: s["collection_status"] for s in sdash2["student_statuses"]}
        assert statuses2 == {"23IT101": "Received", "23IT102": "Received", "23IT103": "Not Received"}

        # 5. Student 103 collects later and becomes Received
        qr103 = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=h103).json()["data"]
        assert client.post("/api/v1/server/scan/approve", json={"token_id": qr103["token_id"]}, headers=srv_headers).status_code == 200
        assert meals_map(h103)["BREAKFAST"]["availability"] == "RECEIVED"

    # 4. Student 101 can still collect Lunch, Snacks, and Dinner independently
    for hour, minute, meal in [(12, 15, "LUNCH"), (16, 30, "SNACKS"), (19, 30, "DINNER")]:
        dt_m = _ist_dt(hour, minute)
        with patch("app.services.meal_service.now_kolkata", return_value=dt_m), \
             patch("app.services.meal_service.today_kolkata", return_value=dt_m.date()), \
             patch("app.repositories.meal_repo.now_kolkata", return_value=dt_m), \
             patch("app.repositories.meal_repo.today_kolkata", return_value=dt_m.date()):
            assert meals_map(h101)[meal]["availability"] == "AVAILABLE"
            qrm = client.post(f"/api/v1/student/meals/{meal}/qr", headers=h101).json()["data"]
            assert client.post("/api/v1/server/scan/approve", json={"token_id": qrm["token_id"]}, headers=srv_headers).status_code == 200
            assert meals_map(h101)[meal]["availability"] == "RECEIVED"
            # Student 102 remains AVAILABLE for that meal
            assert meals_map(h102)[meal]["availability"] == "AVAILABLE"


def test_admin_delete_student_with_existing_collections(client: TestClient, db_session: Session):
    _seed_entities(db_session)
    adm_tok = client.post("/api/v1/auth/admin/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}
    st_tok = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]

    # Create a token, collect meal, and create a rejected duplicate scan attempt for student 23IT101
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers={"Authorization": f"Bearer {st_tok}"}).json()["data"]
        assert client.post("/api/v1/server/scan/approve", json={"token_id": qr["token_id"]}, headers={"Authorization": f"Bearer {srv_tok}"}).status_code == 200
        # Trigger rejected attempt row referencing token & student
        assert client.post("/api/v1/server/scan/verify", json={"token": qr["raw_token"]}, headers={"Authorization": f"Bearer {srv_tok}"}).status_code == 409

    students = client.get("/api/v1/admin/students", headers=adm_headers).json()["data"]
    target_id = next(s["id"] for s in students if s["student_id"] == "23IT101")

    # Delete student permanently
    del_res = client.delete(f"/api/v1/admin/students/{target_id}", headers=adm_headers)
    assert del_res.status_code == 200
    assert del_res.json()["data"]["student_id"] == "23IT101"

    # Student no longer exists and cannot log in
    assert client.delete(f"/api/v1/admin/students/{target_id}", headers=adm_headers).status_code == 404
    assert client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"}).status_code == 401


def test_admin_delete_server_and_rejected_report_with_student_id_and_time(client: TestClient, db_session: Session):
    _seed_entities(db_session)
    adm_tok = client.post("/api/v1/auth/admin/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}
    st_tok = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]

    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers={"Authorization": f"Bearer {st_tok}"}).json()["data"]
        assert client.post("/api/v1/server/scan/approve", json={"token_id": qr["token_id"]}, headers={"Authorization": f"Bearer {srv_tok}"}).status_code == 200
        # Trigger rejected duplicate attempt
        assert client.post("/api/v1/server/scan/verify", json={"token": qr["raw_token"]}, headers={"Authorization": f"Bearer {srv_tok}"}).status_code == 409

    # Verify rejected report API & CSV export contain Student ID & IST timestamp
    rej_list = client.get("/api/v1/admin/rejected-attempts", headers=adm_headers).json()["data"]
    assert len(rej_list) == 1
    assert rej_list[0]["student_id"] == "23IT101"
    assert rej_list[0]["student_name"] == "Udhaya Kumar"
    assert "IST" in rej_list[0]["rejected_time_ist"]

    rej_csv = client.get("/api/v1/admin/rejected-attempts/export", headers=adm_headers)
    assert rej_csv.status_code == 200
    assert "text/csv" in rej_csv.headers["content-type"]
    assert "23IT101" in rej_csv.text
    assert "Rejected Time (IST)" in rej_csv.text

    # Permanently delete server01 even after serving meals
    servers = client.get("/api/v1/admin/servers", headers=adm_headers).json()["data"]
    srv_id = next(s["id"] for s in servers if s["server_code"] == "server01")
    del_srv = client.delete(f"/api/v1/admin/servers/{srv_id}", headers=adm_headers)
    assert del_srv.status_code == 200
    assert del_srv.json()["data"]["server_code"] == "server01"

    # Server cannot log in anymore, but student's meal history remains intact
    assert client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).status_code == 401
    hist = client.get("/api/v1/student/meals/history", headers={"Authorization": f"Bearer {st_tok}"}).json()["data"]
    assert len(hist) == 1
