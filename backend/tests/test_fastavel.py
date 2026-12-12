import concurrent.futures
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import pytz
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import Base, get_db
from app.core.security import hash_password
from app.main import app
from app.models import (
    Catering,
    CateringAdmin,
    FoodCategory,
    FoodServer,
    OTPVerification,
    Student,
    User,
    UserRole,
    WeeklyMenuEntry,
)
from app.repositories.meal_repo import MealRepository

IST = pytz.timezone("Asia/Kolkata")


def _ist_dt(hour: int, minute: int = 0) -> datetime:
    return IST.localize(datetime(2026, 12, 2, hour, minute, 0))


def _seed_entities(db: Session) -> dict:
    default_catering = Catering(
        id=1,
        code="DEFAULT",
        name="Fastavel Default Catering",
        contact_email="admin@fastavel.edu",
        status="ACTIVE",
        is_active=True,
    )
    db.add(default_catering)
    db.flush()

    MealRepository.ensure_default_configs(db, catering_id=1)
    MealRepository.ensure_sessions_for_date(db, _ist_dt(10, 0).date(), catering_id=1)

    # Super Admin (Platform Owner)
    u_super = User(
        username="superadmin",
        email="superadmin@fastavel.edu",
        password_hash=hash_password("SuperAdmin@1234"),
        role=UserRole.SUPER_ADMIN.value,
        catering_id=None,
        account_status="ACTIVE",
        first_login_completed=False,
        is_active=True,
    )
    db.add(u_super)

    # Admin
    u_admin = User(
        username="admin@fastavel.edu",
        email="admin@fastavel.edu",
        password_hash=hash_password("Admin@1234"),
        role=UserRole.ADMIN.value,
        catering_id=1,
        account_status="ACTIVE",
        first_login_completed=False,
        is_active=True,
    )
    db.add(u_admin)
    db.flush()
    db.add(CateringAdmin(catering_id=1, user_id=u_admin.id, name="Default Admin", is_active=True))

    # 2 Food Servers
    u_srv1 = User(
        username="server01",
        email="server01@server.fastavel.edu",
        password_hash=hash_password("Server@1234"),
        role=UserRole.FOOD_SERVER.value,
        catering_id=1,
        account_status="ACTIVE",
        first_login_completed=False,
        is_active=True,
    )
    u_srv2 = User(
        username="server02",
        email="server02@server.fastavel.edu",
        password_hash=hash_password("Server@1234"),
        role=UserRole.FOOD_SERVER.value,
        catering_id=1,
        account_status="ACTIVE",
        first_login_completed=False,
        is_active=True,
    )
    db.add_all([u_srv1, u_srv2])
    db.flush()

    srv1 = FoodServer(
        catering_id=1,
        user_id=u_srv1.id,
        server_code="server01",
        email="server01@server.fastavel.edu",
        name="Ramesh",
        counter_name="Counter A",
        is_active=True,
    )
    srv2 = FoodServer(
        catering_id=1,
        user_id=u_srv2.id,
        server_code="server02",
        email="server02@server.fastavel.edu",
        name="Suresh",
        counter_name="Counter B",
        is_active=True,
    )
    db.add_all([srv1, srv2])

    # Student (NON_VEG)
    st_pw_hash = hash_password("Student@1234")
    u_st = User(
        username="23IT101",
        email="23it101@fastavel.edu",
        password_hash=st_pw_hash,
        role=UserRole.STUDENT.value,
        catering_id=1,
        account_status="ACTIVE",
        first_login_completed=False,
        is_active=True,
    )
    db.add(u_st)
    db.flush()
    st = Student(
        catering_id=1,
        user_id=u_st.id,
        student_id="23IT101",
        email="23it101@fastavel.edu",
        name="Udhaya Kumar",
        department="Information Technology",
        hostel_name="Emerald Hostel",
        food_category=FoodCategory.NON_VEG.value,
        password_hash=st_pw_hash,
        first_login_completed=False,
        account_status="ACTIVE",
        is_active=True,
    )
    db.add(st)
    # Seed published Special Dishes for Wednesday (2026-12-02) so legacy QR tests have an eligible Special Dish
    for mt in ("BREAKFAST", "LUNCH", "SNACKS", "DINNER"):
        db.add(
            WeeklyMenuEntry(
                day_of_week=_ist_dt(10, 0).date().weekday(),
                meal_type=mt,
                regular_dish="Idli, Sambar",
                veg_dish="Idli, Sambar",
                non_veg_dish="Idli, Sambar",
                veg_special_dish="Veg Special",
                non_veg_special_dish="Non-Veg Special",
                special_dish="Veg Special",
                special_dish_available=True,
                is_published=True,
                published_at=_ist_dt(6, 0),
            )
        )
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

    # 1. At 5:00 PM IST -> Snacks QR generates cleanly; Lunch & Dinner remain independent
    dt_5pm = _ist_dt(17, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_5pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_5pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_5pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_5pm.date()):
        assert client.post("/api/v1/student/meals/SNACKS/qr", headers=st_headers).status_code == 200

    dt_1230pm = _ist_dt(12, 30)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_1230pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_1230pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_1230pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_1230pm.date()), \
         patch("app.routers.server.now_kolkata", return_value=dt_1230pm), \
         patch("app.routers.server.today_kolkata", return_value=dt_1230pm.date()):
        qr_res = client.post("/api/v1/student/meals/LUNCH/qr", headers=st_headers)
        assert qr_res.status_code == 200
        lunch_raw = qr_res.json()["data"]["raw_token"]
        lunch_token_id = qr_res.json()["data"]["token_id"]

        ver = client.post("/api/v1/server/scan/verify", json={"token": lunch_raw}, headers=srv_headers)
        assert ver.status_code == 200
        assert ver.json()["data"]["food_category"] == "NON_VEG"
        assert ver.json()["data"]["meal_type"] == "LUNCH"

        app_res = client.post("/api/v1/server/scan/approve", json={"token_id": lunch_token_id}, headers=srv_headers)
        assert app_res.status_code == 200
        assert app_res.json()["data"]["message"] == "Lunch Received Successfully"

        # Duplicate scan of Lunch QR fails
        dup = client.post("/api/v1/server/scan/verify", json={"token": lunch_raw}, headers=srv_headers)
        assert dup.status_code == 409
        assert dup.json()["error"]["message"] == "Meal Already Received. Duplicate Collection Not Allowed."

        # Dashboard counts show 1 Lunch distributed (1 Non-Veg)
        sdash = client.get("/api/v1/server/dashboard", headers=srv_headers).json()["data"]
        assert sdash["current_session"]["meal_type"] == "LUNCH"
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
        assert by_type["LUNCH"]["availability"] == "RECEIVED"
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
        assert res.json()["error"]["message"] == "This QR Code has expired"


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
            "email": "24cs999@fastavel.edu",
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
        pw_hash = hash_password("Student@1234")
        u = User(
            catering_id=1,
            username=sid,
            email=f"{sid.lower()}@fastavel.edu",
            password_hash=pw_hash,
            role=UserRole.STUDENT.value,
            account_status="ACTIVE",
            first_login_completed=False,
            is_active=True,
        )
        db_session.add(u)
        db_session.flush()
        db_session.add(
            Student(
                catering_id=1,
                user_id=u.id,
                student_id=sid,
                email=f"{sid.lower()}@fastavel.edu",
                name=name,
                department="IT",
                hostel_name="Emerald Hostel",
                food_category=cat,
                password_hash=pw_hash,
                first_login_completed=False,
                account_status="ACTIVE",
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


def test_student_first_login_and_second_login_otp_flow(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    # Scenario 9a: Unauthenticated student dashboard access rejected
    assert client.get("/api/v1/student/meals/today").status_code == 401
    assert client.get("/api/v1/student/profile").status_code == 401

    # Register a new student account (starts with first_login_completed=False)
    reg = client.post(
        "/api/v1/auth/student/register",
        json={
            "student_id": "24IT500",
            "name": "Priya Dharshini",
            "email": "priya.500@fastavel.edu",
            "department": "IT",
            "hostel_name": "Pearl Hostel",
            "password": "MyPassword@99",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["data"]["student_id"] == "24IT500"

    # Scenario 1: First login succeeds without email OTP and persists first_login_completed=True
    sent_otps: list[tuple[str, str]] = []

    def _capture_email(to_email: str, otp: str) -> None:
        sent_otps.append((to_email, otp))

    with patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_email):
        first_login = client.post("/api/v1/auth/student/login", json={"username": "24IT500", "password": "MyPassword@99"})
    assert first_login.status_code == 200
    first_data = first_login.json()["data"]
    assert first_data["first_login"] is True
    assert "access_token" in first_data
    assert len(sent_otps) == 0  # No OTP sent on first login

    db_session.expire_all()
    student_row = db_session.scalar(select(Student).where(Student.student_id == "24IT500"))
    assert student_row is not None
    assert student_row.first_login_completed is True

    prof = client.get("/api/v1/student/profile", headers={"Authorization": f"Bearer {first_data['access_token']}"})
    assert prof.status_code == 200
    assert prof.json()["data"]["email"] == "priya.500@fastavel.edu"

    # Scenario 2: Second login requires OTP and does NOT issue dashboard access token yet
    base_now = _ist_dt(8, 0)
    with patch("app.services.auth_service.now_kolkata", return_value=base_now), \
         patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_email):
        second_login = client.post("/api/v1/auth/student/login", json={"username": "24IT500", "password": "MyPassword@99"})
    assert second_login.status_code == 200
    sec_data = second_login.json()["data"]
    assert sec_data["otp_required"] is True
    assert "access_token" not in sec_data
    assert sec_data["challenge_token"]
    assert len(sent_otps) == 1
    assert sent_otps[0][0] == "priya.500@fastavel.edu"
    otp_1 = sent_otps[0][1]
    assert len(otp_1) == 6 and otp_1.isdigit()
    # OTP is never exposed in API JSON response
    assert otp_1 not in str(second_login.json())

    # OTP is hashed in database (never plaintext)
    otp_rows = db_session.scalars(
        select(OTPVerification).where(OTPVerification.student_id == student_row.id).order_by(OTPVerification.otp_id.asc())
    ).all()
    assert len(otp_rows) == 1
    assert otp_rows[0].otp_hash != otp_1

    # Scenario 9b: Challenge token cannot bypass OTP verification to access dashboard
    assert client.get(
        "/api/v1/student/meals/today",
        headers={"Authorization": f"Bearer {sec_data['challenge_token']}"},
    ).status_code == 401

    # Scenario 4a: Immediate resend is blocked by 60s cooldown
    with patch("app.services.auth_service.now_kolkata", return_value=base_now + timedelta(seconds=10)):
        cooldown_res = client.post("/api/v1/auth/student/resend-otp", json={"challenge_token": sec_data["challenge_token"]})
    assert cooldown_res.status_code == 429

    # Scenario 4b: Resend after 60s generates new OTP and invalidates previous OTP
    after_cd = base_now + timedelta(seconds=65)
    with patch("app.services.auth_service.now_kolkata", return_value=after_cd), \
         patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_email):
        resend_res = client.post("/api/v1/auth/student/resend-otp", json={"challenge_token": sec_data["challenge_token"]})
    assert resend_res.status_code == 200
    new_challenge = resend_res.json()["data"]["challenge_token"]
    assert len(sent_otps) == 2
    otp_2 = sent_otps[1][1]

    # Previous OTP is invalidated and rejected even with correct otp_1
    with patch("app.services.auth_service.now_kolkata", return_value=after_cd + timedelta(seconds=5)):
        old_try = client.post(
            "/api/v1/auth/student/verify-otp",
            json={"challenge_token": sec_data["challenge_token"], "otp": otp_1},
        )
    assert old_try.status_code == 400

    # Scenario 4c: Incorrect OTP increments attempts and locks after max attempts (5)
    wrong_otp = "000000" if otp_2 != "000000" else "999999"
    with patch("app.services.auth_service.now_kolkata", return_value=after_cd + timedelta(seconds=10)):
        for attempt in range(4):
            bad = client.post(
                "/api/v1/auth/student/verify-otp",
                json={"challenge_token": new_challenge, "otp": wrong_otp},
            )
            assert bad.status_code == 401
        locked = client.post(
            "/api/v1/auth/student/verify-otp",
            json={"challenge_token": new_challenge, "otp": wrong_otp},
        )
        assert locked.status_code == 429

    # Scenario 5: Expired OTP (> 5 minutes) is rejected
    t_exp_login = after_cd + timedelta(seconds=70)
    with patch("app.services.auth_service.now_kolkata", return_value=t_exp_login), \
         patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_email):
        login_3 = client.post("/api/v1/auth/student/login", json={"username": "24IT500", "password": "MyPassword@99"})
    assert login_3.status_code == 200
    ch_3 = login_3.json()["data"]["challenge_token"]
    otp_3 = sent_otps[2][1]

    with patch("app.services.auth_service.now_kolkata", return_value=t_exp_login + timedelta(minutes=5, seconds=5)):
        expired_res = client.post("/api/v1/auth/student/verify-otp", json={"challenge_token": ch_3, "otp": otp_3})
    assert expired_res.status_code == 410

    # Scenario 3 & 6: Fresh OTP verifies once, then reuse is rejected
    t_valid = t_exp_login + timedelta(minutes=6)
    with patch("app.services.auth_service.now_kolkata", return_value=t_valid), \
         patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_email):
        login_4 = client.post("/api/v1/auth/student/login", json={"username": "24IT500", "password": "MyPassword@99"})
    ch_4 = login_4.json()["data"]["challenge_token"]
    otp_4 = sent_otps[3][1]

    with patch("app.services.auth_service.now_kolkata", return_value=t_valid + timedelta(seconds=15)):
        verified_res = client.post("/api/v1/auth/student/verify-otp", json={"challenge_token": ch_4, "otp": otp_4})
        assert verified_res.status_code == 200
        verified_tokens = verified_res.json()["data"]
        assert verified_tokens["first_login"] is False
        assert "access_token" in verified_tokens

        # Reusing the same OTP fails
        reuse_res = client.post("/api/v1/auth/student/verify-otp", json={"challenge_token": ch_4, "otp": otp_4})
        assert reuse_res.status_code == 400

    # Scenario 10: Existing Meal QR generation & server redemption continue working for OTP-authenticated student
    srv_tok = client.post("/api/v1/auth/server/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post(
            "/api/v1/student/meals/BREAKFAST/qr",
            headers={"Authorization": f"Bearer {verified_tokens['access_token']}"},
        )
        assert qr.status_code == 200
        approve = client.post(
            "/api/v1/server/scan/approve",
            json={"token_id": qr.json()["data"]["token_id"]},
            headers={"Authorization": f"Bearer {srv_tok}"},
        )
        assert approve.status_code == 200


def test_duplicate_student_prevention_and_email_failure(client: TestClient, db_session: Session):
    from app.services.email_service import EmailDeliveryError

    _seed_entities(db_session)
    adm_tok = client.post("/api/v1/auth/admin/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # Scenario 7: Duplicate Student ID rejected (case-insensitive)
    dup_id = client.post(
        "/api/v1/auth/student/register",
        json={
            "student_id": "23it101",
            "name": "Duplicate ID User",
            "email": "brandnew@fastavel.edu",
            "department": "IT",
            "hostel_name": "Emerald Hostel",
            "password": "Password@123",
        },
    )
    assert dup_id.status_code == 409
    assert dup_id.json()["error"]["message"] == "An account already exists with this Student ID or email address."

    # Scenario 8: Duplicate Email rejected (case-insensitive)
    dup_email = client.post(
        "/api/v1/auth/student/register",
        json={
            "student_id": "24IT998",
            "name": "Duplicate Email User",
            "email": "23IT101@FASTAVEL.EDU",
            "department": "IT",
            "hostel_name": "Emerald Hostel",
            "password": "Password@123",
        },
    )
    assert dup_email.status_code == 409
    assert dup_email.json()["error"]["message"] == "An account already exists with this Student ID or email address."

    # Admin create also enforces duplicate Student ID & email
    adm_dup_email = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "24IT997",
            "email": "23it101@fastavel.edu",
            "name": "Admin Dup",
            "department": "CSE",
            "hostel_name": "Ruby Hostel",
            "food_category": "VEG",
            "password": "Password@123",
        },
        headers=adm_headers,
    )
    assert adm_dup_email.status_code == 409
    assert adm_dup_email.json()["error"]["message"] == "An account already exists with this Student ID or email address."

    # Email delivery failure returns 503 EMAIL_DELIVERY_FAILED on second login
    first = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"})
    assert first.status_code == 200

    with patch("app.services.auth_service.EmailService.send_otp_email", side_effect=EmailDeliveryError("Email delivery failed.")):
        second = client.post("/api/v1/auth/student/login", json={"username": "23IT101", "password": "Student@1234"})
    assert second.status_code == 503
    assert second.json()["error"]["code"] == "EMAIL_DELIVERY_FAILED"


def test_unified_login_rbac_and_all_role_otp(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    # Req 10: Direct access to protected Student, Server & Admin portal APIs without authentication is rejected
    assert client.get("/api/v1/student/meals/today").status_code == 401
    assert client.get("/api/v1/server/dashboard").status_code == 401
    assert client.get("/api/v1/admin/dashboard").status_code == 401

    # Req 4: Invalid credentials rejected on unified login (including Admin)
    bad_pw = client.post("/api/v1/auth/login", json={"username": "23IT101", "password": "WrongPassword"})
    assert bad_pw.status_code == 401
    bad_adm = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "WrongAdminPassword"})
    assert bad_adm.status_code == 401
    bad_user = client.post("/api/v1/auth/login", json={"username": "unknown_user", "password": "Password@123"})
    assert bad_user.status_code == 401

    sent_otps: list[tuple[str, str]] = []

    def _capture_otp(to_email: str, otp: str) -> None:
        sent_otps.append((to_email, otp))

    # Req 1, 2, 3, 5: First login works WITHOUT OTP for Student, Food Server, and Admin
    # and resolves role + redirect path strictly from backend DB (case-insensitive username)
    with patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_otp):
        st_first = client.post("/api/v1/auth/login", json={"username": "23it101", "password": "Student@1234"})
        srv_first = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"})
        adm_first = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"})

    assert len(sent_otps) == 0  # Zero OTPs sent on first login for all 3 roles

    assert st_first.status_code == 200
    st_data = st_first.json()["data"]
    assert st_data["first_login"] is True
    assert st_data["role"] == "STUDENT"
    assert st_data["redirect_to"] == "/student/dashboard"

    assert srv_first.status_code == 200
    srv_data = srv_first.json()["data"]
    assert srv_data["first_login"] is True
    assert srv_data["role"] == "FOOD_SERVER"
    assert srv_data["redirect_to"] == "/server/dashboard"

    assert adm_first.status_code == 200
    adm_data = adm_first.json()["data"]
    assert adm_data["first_login"] is True
    assert adm_data["otp_required"] is False
    assert adm_data["role"] == "ADMIN"
    assert adm_data["redirect_to"] == "/admin/dashboard"

    # Req 8: Students cannot access Server or Admin portals
    st_headers = {"Authorization": f"Bearer {st_data['access_token']}"}
    assert client.get("/api/v1/student/meals/today", headers=st_headers).status_code == 200
    assert client.get("/api/v1/server/dashboard", headers=st_headers).status_code == 403
    assert client.get("/api/v1/admin/dashboard", headers=st_headers).status_code == 403

    # Req 9: Food Servers cannot access Student or Admin portals
    srv_headers = {"Authorization": f"Bearer {srv_data['access_token']}"}
    assert client.get("/api/v1/server/dashboard", headers=srv_headers).status_code == 200
    assert client.get("/api/v1/student/meals/today", headers=srv_headers).status_code == 403
    assert client.get("/api/v1/admin/dashboard", headers=srv_headers).status_code == 403

    # Admin can access Admin portal (and not Student or Server portals)
    adm_headers = {"Authorization": f"Bearer {adm_data['access_token']}"}
    assert client.get("/api/v1/admin/dashboard", headers=adm_headers).status_code == 200
    assert client.get("/api/v1/student/meals/today", headers=adm_headers).status_code == 403
    assert client.get("/api/v1/server/dashboard", headers=adm_headers).status_code == 403

    # Unique username enforced across all three roles (e.g. server cannot use existing student_id)
    dup_srv_code = client.post(
        "/api/v1/admin/servers",
        json={
            "server_code": "23IT101",
            "email": "unique.server@fastavel.edu",
            "name": "Conflict Server",
            "counter_name": "Counter Z",
            "password": "Password@123",
        },
        headers=adm_headers,
    )
    assert dup_srv_code.status_code == 409

    # Subsequent Admin login (both /auth/login and /auth/admin/login) succeeds WITHOUT OTP
    sent_otps.clear()
    with patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_otp):
        adm_second = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"})
        adm_portal_login = client.post("/api/v1/auth/admin/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"})
    assert len(sent_otps) == 0
    for r in (adm_second, adm_portal_login):
        assert r.status_code == 200
        d_adm = r.json()["data"]
        assert d_adm["otp_required"] is False
        assert d_adm["role"] == "ADMIN"
        assert d_adm["redirect_to"] == "/admin/dashboard"
        assert "access_token" in d_adm
        assert client.get("/api/v1/admin/dashboard", headers={"Authorization": f"Bearer {d_adm['access_token']}"}).status_code == 200

    # Subsequent Food Server login also succeeds WITHOUT OTP
    sent_otps.clear()
    with patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_otp):
        srv_second = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"})
    assert len(sent_otps) == 0
    assert srv_second.status_code == 200
    d_srv = srv_second.json()["data"]
    assert d_srv["otp_required"] is False
    assert d_srv["role"] == "FOOD_SERVER"
    assert d_srv["redirect_to"] == "/server/dashboard"
    assert "access_token" in d_srv

    # Req 6 & 7: Subsequent login requires email OTP for Student and redirects properly after OTP
    role_cases = [
        ("23IT101", "Student@1234", "23it101@fastavel.edu", "STUDENT", "/student/dashboard", "/api/v1/student/meals/today"),
    ]
    base_now = _ist_dt(9, 0)
    for idx, (uname, pw, expected_email, expected_role, expected_redirect, portal_url) in enumerate(role_cases):
        sent_otps.clear()
        t_step = base_now + timedelta(minutes=idx * 5)
        with patch("app.services.auth_service.now_kolkata", return_value=t_step), \
             patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_otp):
            res_2 = client.post("/api/v1/auth/login", json={"username": uname, "password": pw})
        assert res_2.status_code == 200
        d2 = res_2.json()["data"]
        assert d2["otp_required"] is True
        assert d2["role"] == expected_role
        assert "access_token" not in d2
        assert len(sent_otps) == 1
        assert sent_otps[0][0] == expected_email
        otp_val = sent_otps[0][1]

        # Challenge token alone cannot access protected Student portal URL (no OTP bypass)
        if expected_role == "STUDENT":
            assert client.get(portal_url, headers={"Authorization": f"Bearer {d2['challenge_token']}"}).status_code == 401

        # Verify OTP -> returns role-specific access token & redirect_to
        with patch("app.services.auth_service.now_kolkata", return_value=t_step + timedelta(seconds=10)):
            ver = client.post(
                "/api/v1/auth/verify-otp",
                json={"challenge_token": d2["challenge_token"], "otp": otp_val},
            )
        assert ver.status_code == 200
        ver_data = ver.json()["data"]
        assert ver_data["role"] == expected_role
        assert ver_data["redirect_to"] == expected_redirect
        assert ver_data["first_login"] is False
        assert client.get(portal_url, headers={"Authorization": f"Bearer {ver_data['access_token']}"}).status_code == 200

    # Forgot Password + Reset Password OTP flow works cleanly
    reset_otps: list[tuple[str, str]] = []

    def _capture_reset(to_email: str, otp: str) -> None:
        reset_otps.append((to_email, otp))

    t_reset = base_now + timedelta(minutes=30)
    with patch("app.services.auth_service.now_kolkata", return_value=t_reset), \
         patch("app.services.auth_service.EmailService.send_password_reset_otp_email", side_effect=_capture_reset):
        fp = client.post("/api/v1/auth/forgot-password", json={"username": "server01"})
    assert fp.status_code == 200
    assert len(reset_otps) == 1
    assert reset_otps[0][0] == "server01@server.fastavel.edu"

    fp_ch = fp.json()["data"]["challenge_token"]
    # Reset OTP cannot be used on login verify-otp endpoint
    with patch("app.services.auth_service.now_kolkata", return_value=t_reset + timedelta(seconds=5)):
        wrong_purpose = client.post("/api/v1/auth/verify-otp", json={"challenge_token": fp_ch, "otp": reset_otps[0][1]})
    assert wrong_purpose.status_code == 401

    with patch("app.services.auth_service.now_kolkata", return_value=t_reset + timedelta(seconds=10)):
        rp = client.post(
            "/api/v1/auth/reset-password",
            json={"challenge_token": fp_ch, "otp": reset_otps[0][1], "new_password": "NewServer@999"},
        )
    assert rp.status_code == 200

    # Old password rejected, new password succeeds without OTP for Food Server
    assert client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"}).status_code == 401
    with patch("app.services.auth_service.now_kolkata", return_value=t_reset + timedelta(seconds=20)), \
         patch("app.services.auth_service.EmailService.send_otp_email", side_effect=_capture_otp):
        relogin = client.post("/api/v1/auth/login", json={"username": "server01", "password": "NewServer@999"})
    assert relogin.status_code == 200
    assert relogin.json()["data"]["otp_required"] is False


def test_student_kce_email_format_and_duplicate_guard(client: TestClient, db_session: Session):
    _seed_entities(db_session)
    adm_tok = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # Creating a student without explicit email automatically assigns lowercase studentid@kce.ac.in
    created = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "717825F255",
            "name": "Sundar R",
            "department": "IT",
            "hostel_name": "H BLOCK",
            "food_category": "NON_VEG",
            "password": "Student@1234",
        },
        headers=adm_headers,
    )
    assert created.status_code == 201
    st_data = created.json()["data"]
    assert st_data["student_id"] == "717825F255"
    assert st_data["email"] == "717825f255@kce.ac.in"
    assert st_data["name"] == "Sundar R"
    assert st_data["department"] == "IT"
    assert st_data["hostel_name"] == "H BLOCK"
    assert st_data["food_category"] == "NON_VEG"

    # Creating another student whose email collides with 717825f255@kce.ac.in (case-insensitive) is blocked
    dup = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "717825F299",
            "email": "717825F255@kce.ac.in",
            "name": "Other Student",
            "department": "IT",
            "hostel_name": "H BLOCK",
            "food_category": "VEG",
            "password": "Student@1234",
        },
        headers=adm_headers,
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["message"] == "An account already exists with this Student ID or email address."


def test_bulk_import_students_xlsx_csv_and_rbac(client: TestClient, db_session: Session):
    import io
    from openpyxl import Workbook, load_workbook

    _seed_entities(db_session)

    st_tok = client.post("/api/v1/auth/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    adm_tok = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # Admin-only authorization enforced on all bulk import endpoints
    assert client.get("/api/v1/admin/students/bulk-import/template").status_code == 401
    assert client.get("/api/v1/admin/students/bulk-import/template", headers={"Authorization": f"Bearer {st_tok}"}).status_code == 403
    assert client.get("/api/v1/admin/students/bulk-import/template", headers={"Authorization": f"Bearer {srv_tok}"}).status_code == 403
    assert client.post(
        "/api/v1/admin/students/bulk-import/preview",
        files={"file": ("t.csv", b"Student ID,Name,Department,Hostel,Food Category\n", "text/csv")},
        headers={"Authorization": f"Bearer {st_tok}"},
    ).status_code == 403

    # Download Excel template and verify required headers
    tpl = client.get("/api/v1/admin/students/bulk-import/template", headers=adm_headers)
    assert tpl.status_code == 200
    assert "spreadsheetml.sheet" in tpl.headers["content-type"]
    wb_tpl = load_workbook(io.BytesIO(tpl.content))
    headers_row = [cell.value for cell in wb_tpl.active[1]]
    assert headers_row == ["Student ID", "Name", "Department", "Hostel", "Food Category", "Photo"]

    # CSV upload with valid rows (incl. whitespace trimming, NON-VEG normalization, ignored Role column),
    # invalid rows (missing field, bad food category), and duplicates (existing DB + in-file duplicate)
    csv_payload = (
        "Student ID,Name,Department,Hostel,Food Category,Role\n"
        "  717825f401  ,  Ananya   S  , IT , H BLOCK , non-veg , ADMIN\n"
        "717825F402,Vikram R,CSE,Emerald Hostel,VEG,FOOD_SERVER\n"
        "23IT101,Existing Student,IT,Emerald Hostel,VEG,\n"
        "717825F401,Duplicate In File,IT,H BLOCK,VEG,\n"
        "717825F403,,CSE,Ruby Hostel,VEG,\n"
        "717825F404,Bad Cat,CSE,Ruby Hostel,EGG,\n"
    ).encode("utf-8")

    prev = client.post(
        "/api/v1/admin/students/bulk-import/preview",
        files={"file": ("students.csv", csv_payload, "text/csv")},
        headers=adm_headers,
    )
    assert prev.status_code == 200
    pd = prev.json()["data"]
    assert pd["total_rows"] == 6
    assert pd["valid_count"] == 2
    assert pd["duplicate_count"] == 2
    assert pd["invalid_count"] == 2
    assert pd["skipped_count"] == 4
    assert pd["preview_rows"][0]["student_id"] == "717825F401"
    assert pd["preview_rows"][0]["name"] == "Ananya S"
    assert pd["preview_rows"][0]["email"] == "717825f401@kce.ac.in"
    assert pd["preview_rows"][0]["food_category"] == "NON_VEG"
    assert pd["preview_rows"][0]["status"] == "valid"

    # Commit valid rows only in safe transaction
    commit = client.post(
        "/api/v1/admin/students/bulk-import/commit",
        files={"file": ("students.csv", csv_payload, "text/csv")},
        headers=adm_headers,
    )
    assert commit.status_code == 200
    cd = commit.json()["data"]
    assert cd["imported_count"] == 2
    assert cd["skipped_count"] == 4
    assert [r["row_number"] for r in cd["skipped_rows"]] == [4, 5, 6, 7]

    # Imported student has STUDENT role (not ADMIN/FOOD_SERVER), first_login_completed=False,
    # lowercase @kce.ac.in, and initial password = last 6 characters of Student ID ("25F401")
    imported_login = client.post(
        "/api/v1/auth/login",
        json={"username": "717825F401", "password": "25F401"},
    )
    assert imported_login.status_code == 200
    login_data = imported_login.json()["data"]
    assert login_data["role"] == "STUDENT"
    assert login_data["redirect_to"] == "/student/dashboard"
    assert login_data["first_login"] is True
    prof = client.get("/api/v1/student/profile", headers={"Authorization": f"Bearer {login_data['access_token']}"})
    assert prof.status_code == 200
    assert prof.json()["data"]["email"] == "717825f401@kce.ac.in"

    # Creating a student without a password defaults initial password to last 6 characters of Student ID
    create_no_pw = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "717825F201",
            "name": "Default Pass Student",
            "department": "IT",
            "hostel_name": "Hostel A",
            "food_category": "VEG",
        },
        headers=adm_headers,
    )
    assert create_no_pw.status_code == 201
    assert client.post(
        "/api/v1/auth/login",
        json={"username": "717825F201", "password": "25F201"},
    ).status_code == 200

    # Large .xlsx batch (600 rows > PREVIEW_ROW_LIMIT & COMMIT_BATCH_SIZE) imports cleanly without freezing/errors
    wb_big = Workbook()
    ws_big = wb_big.active
    ws_big.append(["Student ID", "Name", "Department", "Hostel", "Food Category"])
    for i in range(1, 601):
        ws_big.append([f"25BULK{i:04d}", f"Bulk Student {i}", "CSE", "Emerald Hostel", "VEG" if i % 2 == 0 else "NON-VEG"])
    buf_big = io.BytesIO()
    wb_big.save(buf_big)
    xlsx_bytes = buf_big.getvalue()

    big_prev = client.post(
        "/api/v1/admin/students/bulk-import/preview",
        files={
            "file": (
                "large.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        headers=adm_headers,
    )
    assert big_prev.status_code == 200
    assert big_prev.json()["data"]["total_rows"] == 600
    assert big_prev.json()["data"]["valid_count"] == 600
    assert big_prev.json()["data"]["preview_truncated"] is True
    assert len(big_prev.json()["data"]["preview_rows"]) == 500

    big_commit = client.post(
        "/api/v1/admin/students/bulk-import/commit",
        files={
            "file": (
                "large.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        headers=adm_headers,
    )
    assert big_commit.status_code == 200
    assert big_commit.json()["data"]["imported_count"] == 600
    assert big_commit.json()["data"]["skipped_count"] == 0


def test_admin_bulk_select_and_delete_students(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    st_tok = client.post("/api/v1/auth/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    adm_tok = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # Create two additional students (one will stay unselected, one selected without meal history)
    s_no_history = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "24DEL001",
            "name": "No History Student",
            "department": "CSE",
            "hostel_name": "Ruby Hostel",
            "food_category": "VEG",
            "password": "Student@1234",
        },
        headers=adm_headers,
    ).json()["data"]
    s_unselected = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "24KEEP01",
            "name": "Keep Student",
            "department": "IT",
            "hostel_name": "Pearl Hostel",
            "food_category": "NON_VEG",
            "password": "Student@1234",
        },
        headers=adm_headers,
    ).json()["data"]

    # Give seeded 23IT101 a verified meal collection record
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers={"Authorization": f"Bearer {st_tok}"}).json()["data"]
        assert client.post(
            "/api/v1/server/scan/approve",
            json={"token_id": qr["token_id"]},
            headers={"Authorization": f"Bearer {srv_tok}"},
        ).status_code == 200

    # Admin-only authorization enforced
    assert client.request("DELETE", "/api/v1/admin/students", json={"student_ids": [s_no_history["id"]]}).status_code == 401
    assert client.request(
        "DELETE",
        "/api/v1/admin/students",
        json={"student_ids": [s_no_history["id"]]},
        headers={"Authorization": f"Bearer {st_tok}"},
    ).status_code == 403
    assert client.request(
        "DELETE",
        "/api/v1/admin/students",
        json={"student_ids": [s_no_history["id"]]},
        headers={"Authorization": f"Bearer {srv_tok}"},
    ).status_code == 403

    # Invalid payloads rejected cleanly
    assert client.request("DELETE", "/api/v1/admin/students", json={"student_ids": []}, headers=adm_headers).status_code == 422
    assert client.request("DELETE", "/api/v1/admin/students", json={"student_ids": [-5]}, headers=adm_headers).status_code == 422
    assert client.request("DELETE", "/api/v1/admin/students", json={"student_ids": [999999]}, headers=adm_headers).status_code == 404

    students_list = client.get("/api/v1/admin/students", headers=adm_headers).json()["data"]
    seeded_id = next(s["id"] for s in students_list if s["student_id"] == "23IT101")

    # Select seeded (has meal collection) + s_no_history (no history) + duplicate ID + non-existent ID
    res = client.request(
        "DELETE",
        "/api/v1/admin/students",
        json={"student_ids": [seeded_id, s_no_history["id"], s_no_history["id"], 888888]},
        headers=adm_headers,
    )
    assert res.status_code == 200
    d = res.json()["data"]
    assert d["requested_count"] == 3  # deduplicated
    assert d["deleted_count"] == 1
    assert d["deactivated_count"] == 1
    assert d["deleted_ids"] == [s_no_history["id"]]
    assert d["deactivated_ids"] == [seeded_id]
    assert d["missing_ids"] == [888888]

    # Verify post-state:
    after_list = client.get("/api/v1/admin/students", headers=adm_headers).json()["data"]
    after_by_code = {s["student_id"]: s for s in after_list}
    # 1) No-history student was permanently deleted
    assert "24DEL001" not in after_by_code
    # 2) Student with meal collection history was soft-deactivated (records preserved!)
    assert after_by_code["23IT101"]["is_active"] is False
    assert after_by_code["23IT101"]["account_status"] == "INACTIVE"
    collections = client.get("/api/v1/admin/collections", headers=adm_headers).json()["data"]
    assert any(c["student_id"] == "23IT101" for c in collections)
    # 3) Unselected student remains untouched & active
    assert after_by_code[s_unselected["student_id"]]["is_active"] is True


def _make_xlsx_bytes(headers: list[str], rows: list[list[object]]) -> bytes:
    import io
    import openpyxl

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(headers)
    for row in rows:
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_student_excel_export_and_delete(client: TestClient, db_session: Session):
    import io
    import openpyxl

    _seed_entities(db_session)

    adm_tok = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    st_tok = client.post("/api/v1/auth/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # Create two extra students: one without history, one to remain untouched
    for sid, name in [("24XLS001", "Excel Delete NoHist"), ("24XLS002", "Excel Untouched")]:
        res = client.post(
            "/api/v1/admin/students",
            json={
                "student_id": sid,
                "name": name,
                "department": "IT",
                "hostel_name": "Hostel A",
                "food_category": "VEG",
                "password": "Student@1234",
            },
            headers=adm_headers,
        )
        assert res.status_code == 201

    # Seed a meal collection for 23IT101 so it triggers soft-deactivation on Excel delete
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers={"Authorization": f"Bearer {st_tok}"}).json()["data"]
        assert client.post(
            "/api/v1/server/scan/approve",
            json={"token_id": qr["token_id"]},
            headers={"Authorization": f"Bearer {srv_tok}"},
        ).status_code == 200

    # RBAC on new student Excel endpoints
    assert client.get("/api/v1/admin/students/export-excel").status_code == 401
    assert client.get("/api/v1/admin/students/export-excel", headers={"Authorization": f"Bearer {st_tok}"}).status_code == 403
    assert client.get("/api/v1/admin/students/bulk-delete/template", headers={"Authorization": f"Bearer {srv_tok}"}).status_code == 403

    # Export students (read-only)
    before_count = len(client.get("/api/v1/admin/students", headers=adm_headers).json()["data"])
    exp_res = client.get("/api/v1/admin/students/export-excel", headers=adm_headers)
    assert exp_res.status_code == 200
    wb = openpyxl.load_workbook(io.BytesIO(exp_res.content))
    ws = wb.active
    exported_headers = [cell.value for cell in ws[1]]
    assert "Student ID" in exported_headers
    assert "Email" in exported_headers
    assert ws.max_row - 1 == before_count

    # Delete template check
    tpl_res = client.get("/api/v1/admin/students/bulk-delete/template", headers=adm_headers)
    assert tpl_res.status_code == 200
    tpl_wb = openpyxl.load_workbook(io.BytesIO(tpl_res.content))
    assert tpl_wb.active.cell(1, 1).value == "Student ID"

    # Build delete spreadsheet: 23IT101 (history -> deactivate), 24XLS001 (no history -> delete),
    # duplicate 24XLS001, admin (protected), server01 (protected), missing ID, blank ID
    del_xlsx = _make_xlsx_bytes(
        ["Student ID"],
        [
            ["23IT101"],
            ["24XLS001"],
            ["24xls001"],
            ["admin@fastavel.edu"],
            ["server01"],
            ["99UNKNOWN99"],
            [""],
        ],
    )

    prev = client.post(
        "/api/v1/admin/students/bulk-delete/preview",
        files={"file": ("del_students.xlsx", del_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=adm_headers,
    )
    assert prev.status_code == 200
    pdata = prev.json()["data"]
    assert pdata["matched_count"] == 2
    assert pdata["permanent_delete_count"] == 1
    assert pdata["deactivate_count"] == 1
    assert pdata["duplicate_count"] == 1
    assert pdata["not_found_count"] == 1  # 99UNKNOWN99
    assert pdata["invalid_count"] == 2    # admin@fastavel.edu, server01

    commit = client.post(
        "/api/v1/admin/students/bulk-delete/commit",
        files={"file": ("del_students.xlsx", del_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=adm_headers,
    )
    assert commit.status_code == 200
    cdata = commit.json()["data"]
    assert cdata["deleted_count"] == 1
    assert cdata["deactivated_count"] == 1
    assert cdata["deleted_student_codes"] == ["24XLS001"]
    assert cdata["deactivated_student_codes"] == ["23IT101"]

    after = {s["student_id"]: s for s in client.get("/api/v1/admin/students", headers=adm_headers).json()["data"]}
    assert "24XLS001" not in after
    assert after["23IT101"]["is_active"] is False
    assert after["24XLS002"]["is_active"] is True


def test_server_excel_import_export_and_delete(client: TestClient, db_session: Session):
    import io
    import openpyxl

    _seed_entities(db_session)

    adm_tok = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    st_tok = client.post("/api/v1/auth/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # RBAC checks
    assert client.get("/api/v1/admin/servers/export-excel").status_code == 401
    assert client.get("/api/v1/admin/servers/export-excel", headers={"Authorization": f"Bearer {srv_tok}"}).status_code == 403
    assert client.get("/api/v1/admin/servers/bulk-import/template", headers={"Authorization": f"Bearer {st_tok}"}).status_code == 403
    assert client.get("/api/v1/admin/servers/bulk-delete/template", headers={"Authorization": f"Bearer {st_tok}"}).status_code == 403

    # Template check
    tpl_res = client.get("/api/v1/admin/servers/bulk-import/template", headers=adm_headers)
    assert tpl_res.status_code == 200
    tpl_wb = openpyxl.load_workbook(io.BytesIO(tpl_res.content))
    assert [tpl_wb.active.cell(1, i).value for i in range(1, 5)] == ["Server ID", "Name", "Email", "Counter"]
    assert tpl_wb.active.cell(2, 3).value == "karthik.m@gmail.com"

    # Import servers: srv_xls_1 (valid), srv_xls_2 (valid), duplicate server01, invalid email, blank email, cross-role collision admin
    imp_xlsx = _make_xlsx_bytes(
        ["Server ID", "Name", "Email", "Counter"],
        [
            ["srv_xls_1", "Excel Server One", "srv_xls_1@gmail.com", "North Counter"],
            ["srv_xls_2", "Excel Server Two", "srv_xls_2@gmail.com", "South Counter"],
            ["server01", "Duplicate Seeded", "dup01@gmail.com", "Main Counter"],
            ["srv_bad_email", "Bad Email", "not-an-email", "Counter X"],
            ["srv_no_email", "Blank Email", "", "Counter Z"],
            ["23IT101", "Student Collision", "st_col@gmail.com", "Counter Y"],
        ],
    )
    prev = client.post(
        "/api/v1/admin/servers/bulk-import/preview",
        files={"file": ("servers_imp.xlsx", imp_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=adm_headers,
    )
    assert prev.status_code == 200
    pdata = prev.json()["data"]
    assert pdata["valid_count"] == 2
    assert pdata["duplicate_count"] == 2  # server01 & 23IT101
    assert pdata["invalid_count"] == 2    # bad email & blank email

    commit = client.post(
        "/api/v1/admin/servers/bulk-import/commit",
        files={"file": ("servers_imp.xlsx", imp_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=adm_headers,
    )
    assert commit.status_code == 200
    assert commit.json()["data"]["imported_count"] == 2

    # Export servers (read-only)
    servers_before = client.get("/api/v1/admin/servers", headers=adm_headers).json()["data"]
    exp_res = client.get("/api/v1/admin/servers/export-excel", headers=adm_headers)
    assert exp_res.status_code == 200
    exp_wb = openpyxl.load_workbook(io.BytesIO(exp_res.content))
    assert exp_wb.active.max_row - 1 == len(servers_before)

    # Record a meal served by server01 so Excel delete soft-deactivates server01 while purging srv_xls_1
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers={"Authorization": f"Bearer {st_tok}"}).json()["data"]
        assert client.post(
            "/api/v1/server/scan/approve",
            json={"token_id": qr["token_id"]},
            headers={"Authorization": f"Bearer {srv_tok}"},
        ).status_code == 200

    del_xlsx = _make_xlsx_bytes(
        ["Server ID"],
        [
            ["server01"],            # has serving history -> deactivate
            ["srv_xls_1"],           # no history -> permanent delete
            ["admin@fastavel.edu"],  # protected
            ["23IT101"],             # student account -> rejected
            ["missing_srv"],         # not found
        ],
    )
    del_prev = client.post(
        "/api/v1/admin/servers/bulk-delete/preview",
        files={"file": ("servers_del.xlsx", del_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=adm_headers,
    )
    assert del_prev.status_code == 200
    dp = del_prev.json()["data"]
    assert dp["matched_count"] == 2
    assert dp["permanent_delete_count"] == 1
    assert dp["deactivate_count"] == 1
    assert dp["not_found_count"] == 1  # missing_srv
    assert dp["invalid_count"] == 2    # admin@fastavel.edu, 23IT101

    del_commit = client.post(
        "/api/v1/admin/servers/bulk-delete/commit",
        files={"file": ("servers_del.xlsx", del_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=adm_headers,
    )
    assert del_commit.status_code == 200
    dc = del_commit.json()["data"]
    assert dc["deleted_count"] == 1
    assert dc["deactivated_count"] == 1
    assert dc["deleted_server_codes"] == ["srv_xls_1"]
    assert dc["deactivated_server_codes"] == ["server01"]

    after_servers = {s["server_code"]: s for s in client.get("/api/v1/admin/servers", headers=adm_headers).json()["data"]}
    assert "srv_xls_1" not in after_servers
    assert after_servers["server01"]["is_active"] is False
    assert after_servers["srv_xls_2"]["is_active"] is True


def test_weekly_meal_timetable_veg_and_non_veg_students(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    adm_tok = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"}).json()["data"]["access_token"]
    srv_tok = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"}).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # 23IT101 is NON_VEG in _seed_entities; create a VEG student for comparison
    assert client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "24VEG001",
            "name": "Veg Student",
            "department": "IT",
            "hostel_name": "Hostel B",
            "food_category": "VEG",
            "password": "Student@1234",
        },
        headers=adm_headers,
    ).status_code == 201

    non_veg_tok = client.post("/api/v1/auth/login", json={"username": "23IT101", "password": "Student@1234"}).json()["data"]["access_token"]
    veg_tok = client.post("/api/v1/auth/login", json={"username": "24VEG001", "password": "Student@1234"}).json()["data"]["access_token"]

    veg_headers = {"Authorization": f"Bearer {veg_tok}"}
    non_veg_headers = {"Authorization": f"Bearer {non_veg_tok}"}

    # Reset seeded weekly entries to test draft -> publish workflow cleanly
    db_session.query(WeeklyMenuEntry).delete()
    db_session.commit()

    # RBAC: Students and Servers cannot read or edit Admin weekly timetable
    assert client.get("/api/v1/admin/weekly-timetable").status_code == 401
    assert client.get("/api/v1/admin/weekly-timetable", headers=veg_headers).status_code == 403
    assert client.put(
        "/api/v1/admin/weekly-timetable",
        json={"entries": [{"day_of_week": 0, "meal_type": "LUNCH", "veg_dish": "X", "non_veg_dish": "Y"}], "publish": True},
        headers=veg_headers,
    ).status_code == 403
    assert client.put(
        "/api/v1/admin/weekly-timetable",
        json={"entries": [{"day_of_week": 0, "meal_type": "LUNCH", "veg_dish": "X", "non_veg_dish": "Y"}], "publish": True},
        headers={"Authorization": f"Bearer {srv_tok}"},
    ).status_code == 403

    # Build 7-day entries: Monday (day 0) Breakfast -> Regular "Bread" only;
    # Lunch -> Regular "Rice, Sambar", Veg Special "Paneer", Non-Veg Special "Chicken Gravy";
    # Dinner -> Regular "Chapati", Veg Special "Veg Kurma", Non-Veg Special ""
    entries = []
    for day_idx in range(7):
        for meal_type in ("BREAKFAST", "LUNCH", "SNACKS", "DINNER"):
            regular_dish = f"Regular {meal_type.title()} D{day_idx}"
            veg_special_dish = ""
            non_veg_special_dish = ""
            if day_idx == 0 and meal_type == "BREAKFAST":
                regular_dish = "Bread"
            elif day_idx == 0 and meal_type == "LUNCH":
                regular_dish = "Rice, Sambar"
                veg_special_dish = "Paneer"
                non_veg_special_dish = "Chicken Gravy"
            elif day_idx == 0 and meal_type == "DINNER":
                regular_dish = "Chapati"
                veg_special_dish = "Veg Kurma"
            entries.append(
                {
                    "day_of_week": day_idx,
                    "meal_type": meal_type,
                    "regular_dish": regular_dish,
                    "veg_dish": regular_dish,
                    "non_veg_dish": regular_dish,
                    "veg_special_dish": veg_special_dish,
                    "non_veg_special_dish": non_veg_special_dish,
                }
            )

    # Save as draft first -> students still see "Not scheduled" in weekly menu
    draft_res = client.put(
        "/api/v1/admin/weekly-timetable",
        json={"entries": entries, "publish": False},
        headers=adm_headers,
    )
    assert draft_res.status_code == 200
    assert draft_res.json()["data"]["is_published"] is False

    veg_pre = client.get("/api/v1/student/weekly-menu", headers=veg_headers).json()["data"]
    assert veg_pre["is_published"] is False
    assert veg_pre["days"][0]["meals"]["LUNCH"]["dish"] == "Not scheduled"

    # Publish timetable
    pub_res = client.put(
        "/api/v1/admin/weekly-timetable",
        json={"entries": entries, "publish": True},
        headers=adm_headers,
    )
    assert pub_res.status_code == 200
    assert pub_res.json()["data"]["is_published"] is True

    # Veg student sees Regular Dish + Veg Special Dish ONLY (never Non-Veg Special Dish)
    veg_menu = client.get("/api/v1/student/weekly-menu", headers=veg_headers).json()["data"]
    assert veg_menu["food_category"] == "VEG"
    assert veg_menu["is_published"] is True
    assert veg_menu["days"][0]["meals"]["BREAKFAST"]["dish"] == "Bread"
    assert veg_menu["days"][0]["meals"]["LUNCH"]["dish"] == "Rice, Sambar"
    assert veg_menu["days"][0]["meals"]["LUNCH"]["special_dish"] == "Paneer"
    assert veg_menu["days"][0]["meals"]["DINNER"]["dish"] == "Chapati"
    assert veg_menu["days"][0]["meals"]["DINNER"]["special_dish"] == "Veg Kurma"
    assert "non_veg_dish" not in veg_menu["days"][0]["meals"]["LUNCH"]

    # Non-Veg student sees Regular Dish + Non-Veg Special Dish ONLY (no Veg Special Dish)
    nv_menu = client.get("/api/v1/student/weekly-menu", headers=non_veg_headers).json()["data"]
    assert nv_menu["food_category"] == "NON_VEG"
    assert nv_menu["days"][0]["meals"]["BREAKFAST"]["dish"] == "Bread"
    assert nv_menu["days"][0]["meals"]["LUNCH"]["dish"] == "Rice, Sambar"
    assert nv_menu["days"][0]["meals"]["LUNCH"]["special_dish"] == "Chicken Gravy"
    assert nv_menu["days"][0]["meals"]["DINNER"]["dish"] == "Chapati"
    assert nv_menu["days"][0]["meals"]["DINNER"]["special_dish"] == ""
    assert "veg_dish" not in nv_menu["days"][0]["meals"]["LUNCH"]

    # Student Dashboard Today's Meals reflects the published timetable for a Monday date
    monday_dt = datetime(2026, 6, 15, 12, 30, 0)  # 2026-06-15 is Monday
    monday_ist = IST.localize(monday_dt)
    with patch("app.services.meal_service.now_kolkata", return_value=monday_ist), \
         patch("app.services.meal_service.today_kolkata", return_value=monday_ist.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=monday_ist), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=monday_ist.date()):
        veg_today = client.get("/api/v1/student/meals/today", headers=veg_headers).json()["data"]["meals"]
        nv_today = client.get("/api/v1/student/meals/today", headers=non_veg_headers).json()["data"]["meals"]

    veg_lunch = next(m for m in veg_today if m["meal_type"] == "LUNCH")
    nv_lunch = next(m for m in nv_today if m["meal_type"] == "LUNCH")
    nv_dinner = next(m for m in nv_today if m["meal_type"] == "DINNER")
    assert veg_lunch["assigned_menu"] == "Rice, Sambar"
    assert veg_lunch["special_dish"] == "Paneer"
    assert veg_lunch["can_generate_qr"] is True
    assert nv_lunch["assigned_menu"] == "Rice, Sambar"
    assert nv_lunch["special_dish"] == "Chicken Gravy"
    assert nv_lunch["can_generate_qr"] is True
    assert nv_dinner["assigned_menu"] == "Chapati"
    assert nv_dinner["can_generate_qr"] is False

    # QR generation blocked when student's category has no Special Dish, allowed when category Special Dish exists
    monday_dinner_ist = IST.localize(datetime(2026, 6, 15, 20, 0, 0))
    with patch("app.services.meal_service.now_kolkata", return_value=monday_dinner_ist), \
         patch("app.services.meal_service.today_kolkata", return_value=monday_dinner_ist.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=monday_dinner_ist), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=monday_dinner_ist.date()):
        assert client.post("/api/v1/student/meals/DINNER/qr", headers=non_veg_headers).status_code == 400
        assert client.post("/api/v1/student/meals/DINNER/qr", headers=veg_headers).status_code == 200

    # Admin updates Monday Lunch Regular Dish to "Veg Pulao" & publishes -> Student Dashboard & Weekly Menu update immediately
    entries[1]["regular_dish"] = "Veg Pulao"
    entries[1]["veg_dish"] = "Veg Pulao"
    entries[1]["non_veg_dish"] = "Veg Pulao"
    assert client.put(
        "/api/v1/admin/weekly-timetable",
        json={"entries": entries, "publish": True},
        headers=adm_headers,
    ).status_code == 200

    veg_menu_after = client.get("/api/v1/student/weekly-menu", headers=veg_headers).json()["data"]
    assert veg_menu_after["days"][0]["meals"]["LUNCH"]["dish"] == "Veg Pulao"
    with patch("app.services.meal_service.now_kolkata", return_value=monday_ist), \
         patch("app.services.meal_service.today_kolkata", return_value=monday_ist.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=monday_ist), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=monday_ist.date()):
        veg_today_after = client.get("/api/v1/student/meals/today", headers=veg_headers).json()["data"]["meals"]
    assert next(m for m in veg_today_after if m["meal_type"] == "LUNCH")["assigned_menu"] == "Veg Pulao"


def test_change_password_student_and_server(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    # Student login and change password
    st_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "23IT101", "password": "Student@1234"},
    ).json()["data"]["access_token"]
    st_headers = {"Authorization": f"Bearer {st_tok}"}

    bad_res = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword", "new_password": "NewStudent@123"},
        headers=st_headers,
    )
    assert bad_res.status_code == 401

    ok_res = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Student@1234", "new_password": "NewStudent@123"},
        headers=st_headers,
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["data"]["changed"] is True

    assert client.post(
        "/api/v1/auth/login",
        json={"username": "23IT101", "password": "Student@1234"},
    ).status_code == 401
    with patch("app.services.auth_service.EmailService.send_otp_email", return_value=None):
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "23IT101", "password": "NewStudent@123"},
        ).status_code == 200

    # Server profile & change password (authenticated Food Server)
    srv_login = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"})
    assert srv_login.status_code == 200
    srv_headers = {"Authorization": f"Bearer {srv_login.json()['data']['access_token']}"}

    srv_profile = client.get("/api/v1/server/profile", headers=srv_headers)
    assert srv_profile.status_code == 200
    assert srv_profile.json()["data"]["server_code"] == "server01"

    bad_srv = client.post(
        "/api/v1/server/change-password",
        json={"current_password": "WrongPassword", "new_password": "NewServer@123"},
        headers=srv_headers,
    )
    assert bad_srv.status_code == 401

    ok_srv = client.post(
        "/api/v1/server/change-password",
        json={"current_password": "Server@1234", "new_password": "NewServer@123"},
        headers=srv_headers,
    )
    assert ok_srv.status_code == 200
    assert ok_srv.json()["data"]["changed"] is True

    assert client.post(
        "/api/v1/auth/server/login",
        json={"username": "server01", "password": "Server@1234"},
    ).status_code == 401
    with patch("app.services.auth_service.EmailService.send_otp_email", return_value=None):
        assert client.post(
            "/api/v1/auth/server/login",
            json={"username": "server01", "password": "NewServer@123"},
        ).status_code == 200


def test_admin_date_menus_manual_tokens_and_student_isolation(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    st_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "23IT101", "password": "Student@1234"},
    ).json()["data"]["access_token"]
    srv_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "server01", "password": "Server@1234"},
    ).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}
    st_headers = {"Authorization": f"Bearer {st_tok}"}
    srv_headers = {"Authorization": f"Bearer {srv_tok}"}

    # RBAC: student cannot create menus
    assert client.post(
        "/api/v1/admin/meal-menus",
        json={"meal_date": "2026-12-02", "meal_type": "BREAKFAST", "veg_dish": "Idli", "non_veg_dish": "Idli"},
        headers=st_headers,
    ).status_code == 403

    # 1. Admin saves a menu with multiple dishes -> NO tokens generated
    r1 = client.post(
        "/api/v1/admin/meal-menus",
        json={
            "meal_date": "2026-12-02",
            "meal_type": "BREAKFAST",
            "veg_dish": "Idli, Sambar, Bread, Chutney",
            "non_veg_dish": "Idli, Sambar, Bread, Bread Omelette, Chutney",
            "description": "Morning Breakfast",
        },
        headers=adm_headers,
    )
    assert r1.status_code == 201
    r2 = client.post(
        "/api/v1/admin/meal-menus",
        json={
            "meal_date": "2026-12-15",
            "meal_type": "DINNER",
            "veg_dish": "Chapati & Dal",
            "non_veg_dish": "Chapati & Mutton Curry",
            "description": "Future Menu",
        },
        headers=adm_headers,
    )
    assert r2.status_code == 201
    assert client.get("/api/v1/student/tokens", headers=st_headers).json()["data"] == []

    # 2. Student sees every saved dish even if no tokens exist
    st_menus = client.get("/api/v1/student/meal-menus", headers=st_headers).json()["data"]
    assert st_menus["food_category"] == "NON_VEG"
    assert len(st_menus["menus"]) == 2
    assert st_menus["menus"][0]["dish"] == "Idli, Sambar, Bread, Bread Omelette, Chutney"
    assert st_menus["menus"][1]["dish"] == "Chapati & Mutton Curry"

    # 3 & 4. Generating a token via existing workflow & scanning does NOT hide any menu dishes
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr_res = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=st_headers)
        assert qr_res.status_code == 200
        qr_data = qr_res.json()["data"]

        ver = client.post("/api/v1/server/scan/verify", json={"token": qr_data["raw_token"]}, headers=srv_headers)
        assert ver.status_code == 200
        app_res = client.post("/api/v1/server/scan/approve", json={"token_id": qr_data["token_id"]}, headers=srv_headers)
        assert app_res.status_code == 200

    st_menus_after = client.get("/api/v1/student/meal-menus", headers=st_headers).json()["data"]
    assert len(st_menus_after["menus"]) == 2
    assert st_menus_after["menus"][0]["dish"] == "Idli, Sambar, Bread, Bread Omelette, Chutney"


def test_weekly_menu_special_dish_qr_rules(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}

    # Add a second student with VEG preference (23IT101 is NON_VEG)
    assert (
        client.post(
            "/api/v1/admin/students",
            json={
                "student_id": "24VEG002",
                "name": "Veg Tester",
                "department": "CSE",
                "hostel_name": "Sapphire",
                "food_category": "VEG",
            },
            headers=adm_headers,
        ).status_code
        == 201
    )

    nv_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "23IT101", "password": "Student@1234"},
    ).json()["data"]["access_token"]
    veg_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "24VEG002", "password": "24VEG002"[-6:]},
    ).json()["data"]["access_token"]
    srv_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "server01", "password": "Server@1234"},
    ).json()["data"]["access_token"]

    nv_headers = {"Authorization": f"Bearer {nv_tok}"}
    veg_headers = {"Authorization": f"Bearer {veg_tok}"}
    srv_headers = {"Authorization": f"Bearer {srv_tok}"}

    # 2026-12-02 is Wednesday (weekday == 2)
    # 1. Saving Snacks (even with special fields sent) strips special dishes and generates QR for all active students
    # 2. Saving Regular Dish only (LUNCH) creates NO tokens
    dt_morning = _ist_dt(7, 30)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_morning), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_morning.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_morning), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_morning.date()):
        res_1_2 = client.put(
            "/api/v1/admin/weekly-timetable",
            json={
                "entries": [
                    {
                        "day_of_week": 2,
                        "meal_type": "SNACKS",
                        "meal_date": "2026-12-02",
                        "regular_dish": "Tea, Samosa",
                        "veg_special_dish": "ShouldBeIgnored",
                        "non_veg_special_dish": "ShouldBeIgnored",
                    },
                    {
                        "day_of_week": 2,
                        "meal_type": "LUNCH",
                        "meal_date": "2026-12-02",
                        "regular_dish": "Rice, Dal",
                        "veg_special_dish": "",
                        "non_veg_special_dish": "",
                    },
                ],
                "publish": True,
            },
            headers=adm_headers,
        )
        assert res_1_2.status_code == 200
        assert res_1_2.json()["data"]["token_summary"]["generated_count"] == 2
        assert res_1_2.json()["data"]["token_summary"]["veg_generated_count"] == 1
        assert res_1_2.json()["data"]["token_summary"]["non_veg_generated_count"] == 1
        assert len(client.get("/api/v1/student/tokens", headers=veg_headers).json()["data"]) == 1
        assert len(client.get("/api/v1/student/tokens", headers=nv_headers).json()["data"]) == 1

        # Snacks has no special dish on student view
        veg_wed = client.get("/api/v1/student/weekly-menu", headers=veg_headers).json()["data"]["days"][2]["meals"]
        assert veg_wed["SNACKS"]["dish"] == "Tea, Samosa"
        assert veg_wed["SNACKS"]["special_dish"] == ""
        assert veg_wed["LUNCH"]["dish"] == "Rice, Dal"

        # 3. Saving a Veg Special Dish (BREAKFAST) automatically creates tokens ONLY for Veg students
        res_veg = client.put(
            "/api/v1/admin/weekly-timetable",
            json={
                "entries": [
                    {
                        "day_of_week": 2,
                        "meal_type": "BREAKFAST",
                        "meal_date": "2026-12-02",
                        "regular_dish": "Idli, Sambar, Chutney",
                        "veg_special_dish": "Ghee Pongal",
                        "non_veg_special_dish": "",
                    }
                ],
                "publish": True,
            },
            headers=adm_headers,
        )
        assert res_veg.status_code == 200
        assert res_veg.json()["data"]["token_summary"]["veg_generated_count"] == 1
        assert res_veg.json()["data"]["token_summary"]["non_veg_generated_count"] == 0
        assert len(client.get("/api/v1/student/tokens", headers=veg_headers).json()["data"]) == 2
        assert len(client.get("/api/v1/student/tokens", headers=nv_headers).json()["data"]) == 1

        # 4. Saving a Non-Veg Special Dish (LUNCH) automatically creates tokens ONLY for Non-Veg students
        res_nv = client.put(
            "/api/v1/admin/weekly-timetable",
            json={
                "entries": [
                    {
                        "day_of_week": 2,
                        "meal_type": "LUNCH",
                        "meal_date": "2026-12-02",
                        "regular_dish": "Rice, Dal",
                        "veg_special_dish": "",
                        "non_veg_special_dish": "Chicken Biryani",
                    }
                ],
                "publish": True,
            },
            headers=adm_headers,
        )
        assert res_nv.status_code == 200
        assert res_nv.json()["data"]["token_summary"]["veg_generated_count"] == 0
        assert res_nv.json()["data"]["token_summary"]["non_veg_generated_count"] == 1
        assert len(client.get("/api/v1/student/tokens", headers=veg_headers).json()["data"]) == 2
        assert len(client.get("/api/v1/student/tokens", headers=nv_headers).json()["data"]) == 2

        # 5. Saving both special dishes (DINNER) creates tokens for BOTH matching categories
        dinner_entry = {
            "day_of_week": 2,
            "meal_type": "DINNER",
            "meal_date": "2026-12-02",
            "regular_dish": "Chapathi",
            "veg_special_dish": "Paneer Kurma",
            "non_veg_special_dish": "Chicken Gravy",
        }
        res_both = client.put(
            "/api/v1/admin/weekly-timetable",
            json={"entries": [dinner_entry], "publish": True},
            headers=adm_headers,
        )
        assert res_both.status_code == 200
        assert res_both.json()["data"]["token_summary"]["veg_generated_count"] == 1
        assert res_both.json()["data"]["token_summary"]["non_veg_generated_count"] == 1

        veg_dn_tok = next(
            t for t in client.get("/api/v1/student/tokens", headers=veg_headers).json()["data"]
            if t["meal_type"] == "DINNER"
        )
        nv_dn_tok = next(
            t for t in client.get("/api/v1/student/tokens", headers=nv_headers).json()["data"]
            if t["meal_type"] == "DINNER"
        )
        assert veg_dn_tok["special_dish_name"] == "Paneer Kurma"
        assert nv_dn_tok["special_dish_name"] == "Chicken Gravy"

        # 6. Saving the same menu again creates NO duplicates (idempotent)
        res_dup = client.put(
            "/api/v1/admin/weekly-timetable",
            json={"entries": [dinner_entry], "publish": True},
            headers=adm_headers,
        )
        assert res_dup.status_code == 200
        assert res_dup.json()["data"]["token_summary"]["generated_count"] == 0
        assert res_dup.json()["data"]["token_summary"]["skipped_count"] == 2

    # Non-Veg student collects DINNER QR; duplicate scan is rejected
    dt_8pm = _ist_dt(20, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8pm.date()):
        ver = client.post(
            "/api/v1/server/scan/verify",
            json={"token": nv_dn_tok["raw_token"]},
            headers=srv_headers,
        )
        assert ver.status_code == 200
        app_res = client.post(
            "/api/v1/server/scan/approve",
            json={"token_id": nv_dn_tok["token_id"]},
            headers=srv_headers,
        )
        assert app_res.status_code == 200
        dup_scan = client.post(
            "/api/v1/server/scan/verify",
            json={"token": nv_dn_tok["raw_token"]},
            headers=srv_headers,
        )
        assert dup_scan.status_code == 409

        # 7. Editing/removing special dishes handles existing tokens safely:
        # - Uncollected Veg ACTIVE token ("Paneer Kurma") is REVOKED & replaced with "Mushroom Masala"
        # - Already-collected Non-Veg USED token ("Chicken Gravy") is preserved untouched
        res_edit = client.put(
            "/api/v1/admin/weekly-timetable",
            json={
                "entries": [
                    {
                        "day_of_week": 2,
                        "meal_type": "DINNER",
                        "meal_date": "2026-12-02",
                        "regular_dish": "Chapathi",
                        "veg_special_dish": "Mushroom Masala",
                        "non_veg_special_dish": "",
                    }
                ],
                "publish": True,
            },
            headers=adm_headers,
        )
        assert res_edit.status_code == 200
        summary_edit = res_edit.json()["data"]["token_summary"]
        assert summary_edit["revoked_count"] == 1
        assert summary_edit["generated_count"] == 1
        assert summary_edit["preserved_used_count"] >= 1

        veg_dn_after = next(
            t for t in client.get("/api/v1/student/tokens", headers=veg_headers).json()["data"]
            if t["meal_type"] == "DINNER"
        )
        assert veg_dn_after["special_dish_name"] == "Mushroom Masala"
        nv_dn_after = next(
            t for t in client.get("/api/v1/student/tokens", headers=nv_headers).json()["data"]
            if t["meal_type"] == "DINNER"
        )
        assert nv_dn_after["status"] == "USED"
        assert nv_dn_after["special_dish_name"] == "Chicken Gravy"


def test_student_profile_photo_qr_and_server_scanner(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    st_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "23IT101", "password": "Student@1234"},
    ).json()["data"]["access_token"]
    srv_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "server01", "password": "Server@1234"},
    ).json()["data"]["access_token"]
    st_headers = {"Authorization": f"Bearer {st_tok}"}
    srv_headers = {"Authorization": f"Bearer {srv_tok}"}

    # 1. Invalid image type and oversized photo are rejected; valid PNG upload succeeds
    bad_type = client.post(
        "/api/v1/student/profile/photo",
        files={"file": ("not_image.txt", b"hello world", "text/plain")},
        headers=st_headers,
    )
    assert bad_type.status_code == 422

    too_big = client.post(
        "/api/v1/student/profile/photo",
        files={"file": ("big.png", b"\x89PNG\r\n\x1a\n" + b"0" * (520 * 1024), "image/png")},
        headers=st_headers,
    )
    assert too_big.status_code == 413

    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    ok_photo = client.post(
        "/api/v1/student/profile/photo",
        files={"file": ("avatar.png", png_bytes, "image/png")},
        headers=st_headers,
    )
    assert ok_photo.status_code == 200
    photo_url = ok_photo.json()["data"]["profile_photo_url"]
    assert photo_url.startswith("data:image/png;base64,")

    # Server cannot upload to student photo endpoint (RBAC)
    assert (
        client.post(
            "/api/v1/student/profile/photo",
            files={"file": ("avatar.png", png_bytes, "image/png")},
            headers=srv_headers,
        ).status_code
        == 403
    )

    # 2. Student updates permitted personal fields; student_id & food_category remain protected
    upd = client.put(
        "/api/v1/student/profile",
        json={
            "name": "Udhaya K",
            "department": "CSE",
            "hostel_name": "Sapphire Hostel",
            "student_id": "HACKED",
            "food_category": "VEG",
        },
        headers=st_headers,
    )
    assert upd.status_code == 200
    upd_data = upd.json()["data"]
    assert upd_data["name"] == "Udhaya K"
    assert upd_data["department"] == "CSE"
    assert upd_data["hostel_name"] == "Sapphire Hostel"
    assert upd_data["student_id"] == "23IT101"
    assert upd_data["food_category"] == "NON_VEG"

    # 3. QR generation returns valid meal token payload + student profile photo
    dt_8pm = _ist_dt(20, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8pm.date()):
        qr_res = client.post("/api/v1/student/meals/DINNER/qr", headers=st_headers)
        assert qr_res.status_code == 200
        qr_data = qr_res.json()["data"]
        assert qr_data["raw_token"].startswith("FST_")
        assert "Student@1234" not in qr_data["raw_token"]
        assert qr_data["profile_photo_url"] == photo_url

        # 4. Food Server scan verify & approve displays student photo, name, ID, meal, date, category
        ver = client.post(
            "/api/v1/server/scan/verify",
            json={"token": qr_data["raw_token"]},
            headers=srv_headers,
        )
        assert ver.status_code == 200
        vdata = ver.json()["data"]
        assert vdata["profile_photo_url"] == photo_url
        assert vdata["student_name"] == "Udhaya K"
        assert vdata["student_id"] == "23IT101"
        assert vdata["meal_type"] == "DINNER"
        assert vdata["session_date"] == "2026-12-02"
        assert vdata["food_category"] == "NON_VEG"
        assert vdata["token_status"] == "ACTIVE"

        app_res = client.post(
            "/api/v1/server/scan/approve",
            json={"token_id": qr_data["token_id"]},
            headers=srv_headers,
        )
        assert app_res.status_code == 200
        assert app_res.json()["data"]["profile_photo_url"] == photo_url

        # 5. Invalid token & duplicate scan rejected
        assert (
            client.post(
                "/api/v1/server/scan/verify",
                json={"token": "FST_nonexistent_invalid_token_12345"},
                headers=srv_headers,
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/v1/server/scan/verify",
                json={"token": qr_data["raw_token"]},
                headers=srv_headers,
            ).status_code
            == 409
        )


def test_excel_photo_import_expired_qrs_and_snacks_timing(client: TestClient, db_session: Session):
    import io
    import zlib
    import struct
    from openpyxl import Workbook, load_workbook
    from openpyxl.drawing.image import Image as XLImage

    _seed_entities(db_session)

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    srv_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "server01", "password": "Server@1234"},
    ).json()["data"]["access_token"]
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}
    srv_headers = {"Authorization": f"Bearer {srv_tok}"}

    # 1. Import template includes Photo column
    tpl_res = client.get("/api/v1/admin/students/bulk-import/template", headers=adm_headers)
    assert tpl_res.status_code == 200
    tpl_wb = load_workbook(io.BytesIO(tpl_res.content))
    tpl_headers = [c.value for c in tpl_wb.active[1]]
    assert "Photo" in tpl_headers
    assert tpl_headers == ["Student ID", "Name", "Department", "Hostel", "Food Category", "Photo"]

    # Build a valid 1x1 PNG in memory for embedded Excel image test
    def _make_1x1_png() -> bytes:
        def _chunk(ctype: bytes, data: bytes) -> bytes:
            return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", zlib.crc32(ctype + data) & 0xFFFFFFFF)
        ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
        idat = zlib.compress(b"\x00\x10\xb9\x81")
        return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")

    png_bytes = _make_1x1_png()
    wb = Workbook()
    ws = wb.active
    ws.append(["Student ID", "Name", "Department", "Hostel", "Food Category", "Photo"])
    ws.append(["717825F901", "Photo Student", "IT", "H", "VEG", ""])
    ws.append(["717825F902", "No Photo Student", "CSE", "A", "NON_VEG", ""])
    img = XLImage(io.BytesIO(png_bytes))
    ws.add_image(img, "F2")  # Row 2 = 717825F901; Row 3 has no photo
    buf = io.BytesIO()
    wb.save(buf)

    # 2 & 3. Bulk import with embedded photo + missing photo row succeeds gracefully
    imp_res = client.post(
        "/api/v1/admin/students/bulk-import/commit",
        files={"file": ("students_with_photos.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=adm_headers,
    )
    assert imp_res.status_code == 200
    assert imp_res.json()["data"]["imported_count"] == 2

    s1_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "717825F901", "password": "25F901"},
    ).json()["data"]["access_token"]
    s2_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "717825F902", "password": "25F902"},
    ).json()["data"]["access_token"]
    s1_headers = {"Authorization": f"Bearer {s1_tok}"}
    s2_headers = {"Authorization": f"Bearer {s2_tok}"}

    s1_prof = client.get("/api/v1/student/profile", headers=s1_headers).json()["data"]
    s2_prof = client.get("/api/v1/student/profile", headers=s2_headers).json()["data"]
    assert s1_prof["profile_photo_url"].startswith("data:image/png;base64,")
    assert s2_prof["profile_photo_url"] is None

    # 4 & 5 & 7. Generate Breakfast (8 AM) and Lunch (12:30 PM) QRs, then check at 3:00 PM (both expired)
    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        bf_qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=s1_headers).json()["data"]
        assert bf_qr["profile_photo_url"] == s1_prof["profile_photo_url"]

    dt_1230pm = _ist_dt(12, 30)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_1230pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_1230pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_1230pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_1230pm.date()):
        ln_qr = client.post("/api/v1/student/meals/LUNCH/qr", headers=s1_headers).json()["data"]

    # At 3:00 PM IST -> Breakfast & Lunch are EXPIRED, hidden from /tokens & active_token,
    # Snacks is NOT_AVAILABLE ("Snacks QR Available at 04:00 PM"), and scanner rejects expired QRs
    dt_3pm = _ist_dt(15, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_3pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_3pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_3pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_3pm.date()):
        assert client.get("/api/v1/student/tokens", headers=s1_headers).json()["data"] == []
        meals_3pm = {
            m["meal_type"]: m
            for m in client.get("/api/v1/student/meals/today", headers=s1_headers).json()["data"]["meals"]
        }
        assert meals_3pm["BREAKFAST"]["availability"] == "EXPIRED"
        assert meals_3pm["BREAKFAST"]["active_token"] is None
        assert meals_3pm["LUNCH"]["availability"] == "EXPIRED"
        assert meals_3pm["LUNCH"]["active_token"] is None
        assert meals_3pm["SNACKS"]["availability"] == "NOT_AVAILABLE"
        assert meals_3pm["SNACKS"]["can_generate_qr"] is False
        assert "4:00 PM" in meals_3pm["SNACKS"]["next_available_text"]

        # Scanner rejects expired Breakfast & Lunch tokens with exact message
        for tok in (bf_qr["raw_token"], ln_qr["raw_token"]):
            rej = client.post("/api/v1/server/scan/verify", json={"token": tok}, headers=srv_headers)
            assert rej.status_code == 410
            assert rej.json()["error"]["message"] == "This QR Code has expired"

    # 6 & 8. Snacks QR works ONLY 4:00 PM - 6:00 PM, then expires after 6:00 PM
    dt_5pm = _ist_dt(17, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_5pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_5pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_5pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_5pm.date()):
        sn_qr = client.post("/api/v1/student/meals/SNACKS/qr", headers=s1_headers)
        assert sn_qr.status_code == 200
        sn_raw = sn_qr.json()["data"]["raw_token"]
        assert len(client.get("/api/v1/student/tokens", headers=s1_headers).json()["data"]) == 1

        # Valid QR works in scanner
        ver_ok = client.post("/api/v1/server/scan/verify", json={"token": sn_raw}, headers=srv_headers)
        assert ver_ok.status_code == 200
        assert ver_ok.json()["data"]["profile_photo_url"] == s1_prof["profile_photo_url"]

    # After 6:00 PM (at 6:15 PM), uncollected Snacks QR is hidden & marked EXPIRED
    dt_615pm = _ist_dt(18, 15)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_615pm), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_615pm.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_615pm), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_615pm.date()):
        assert client.get("/api/v1/student/tokens", headers=s1_headers).json()["data"] == []
        meals_615 = {
            m["meal_type"]: m
            for m in client.get("/api/v1/student/meals/today", headers=s1_headers).json()["data"]["meals"]
        }
        assert meals_615["SNACKS"]["availability"] == "EXPIRED"
        assert meals_615["SNACKS"]["next_available_text"] == "Snacks QR Expired"
        assert client.post("/api/v1/server/scan/verify", json={"token": sn_raw}, headers=srv_headers).status_code == 410


def test_admin_bulk_upload_student_photos_by_roll_number(client: TestClient, db_session: Session):
    import base64

    _seed_entities(db_session)

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    stu_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "23IT101", "password": "Student@1234"},
    ).json()["data"]["access_token"]
    admin_headers = {"Authorization": f"Bearer {adm_tok}"}
    stu_headers = {"Authorization": f"Bearer {stu_tok}"}

    png_b64 = base64.b64encode(
        b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + b"\x00" * 16
    ).decode("ascii")
    valid_data_url = f"data:image/png;base64,{png_b64}"

    # Non-admin must be rejected
    forbidden = client.post(
        "/api/v1/admin/students/bulk-photos",
        json={"items": [{"student_id": "23IT101", "photo_data_url": valid_data_url}]},
        headers=stu_headers,
    )
    assert forbidden.status_code == 403

    # Admin bulk upload: 1 matched student, 1 unmatched roll number, 1 invalid photo payload
    res = client.post(
        "/api/v1/admin/students/bulk-photos",
        json={
            "items": [
                {"student_id": "23it101", "photo_data_url": valid_data_url},
                {"student_id": "99XX999", "photo_data_url": valid_data_url},
                {"student_id": "23IT102", "photo_data_url": "data:text/plain;base64,aGVsbG8="},
            ]
        },
        headers=admin_headers,
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["updated_count"] == 1
    assert data["invalid_count"] == 1
    assert data["unmatched_ids"] == ["99XX999"]
    assert data["total_submitted"] == 3

    # Verify student profile reflects the uploaded photo
    profile_res = client.get("/api/v1/student/profile", headers=stu_headers)
    assert profile_res.status_code == 200
    assert profile_res.json()["data"]["profile_photo_url"] == valid_data_url


def test_admin_update_student_edit_and_delete_photo(client: TestClient, db_session: Session):
    import base64

    entities = _seed_entities(db_session)
    student_db_id = entities["student"].id

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    admin_headers = {"Authorization": f"Bearer {adm_tok}"}

    png_b64 = base64.b64encode(
        b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + b"\x00" * 16
    ).decode("ascii")
    valid_data_url = f"data:image/png;base64,{png_b64}"

    # Invalid photo payload is rejected
    bad_res = client.put(
        f"/api/v1/admin/students/{student_db_id}",
        json={"profile_photo_url": "data:text/plain;base64,aGVsbG8="},
        headers=admin_headers,
    )
    assert bad_res.status_code == 422

    # Edit photo via Update Student
    edit_res = client.put(
        f"/api/v1/admin/students/{student_db_id}",
        json={"profile_photo_url": valid_data_url},
        headers=admin_headers,
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["data"]["profile_photo_url"] == valid_data_url

    # Delete photo via Update Student
    del_res = client.put(
        f"/api/v1/admin/students/{student_db_id}",
        json={"remove_photo": True},
        headers=admin_headers,
    )
    assert del_res.status_code == 200
    assert del_res.json()["data"]["profile_photo_url"] is None


def test_bulk_import_students_with_photos_zip_and_overwrite_guard(client: TestClient, db_session: Session):
    import io
    import struct
    import zipfile
    import zlib
    from openpyxl import Workbook, load_workbook

    _seed_entities(db_session)

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    admin_headers = {"Authorization": f"Bearer {adm_tok}"}

    # 1. Template with ?format=zip has expected 6 columns
    tpl_res = client.get("/api/v1/admin/students/bulk-import/template?format=zip", headers=admin_headers)
    assert tpl_res.status_code == 200
    tpl_wb = load_workbook(io.BytesIO(tpl_res.content))
    assert [c.value for c in tpl_wb.active[1]] == [
        "Student ID",
        "Full Name",
        "Email",
        "Department",
        "Hostel Name",
        "Food Category",
    ]

    # Build sample Excel with valid, missing-photo, duplicate, and invalid-email rows
    wb = Workbook()
    ws = wb.active
    ws.append(["Student ID", "Full Name", "Email", "Department", "Hostel Name", "Food Category"])
    ws.append(["717825F101", "Aarav S", "aarav101@kce.ac.in", "CSE", "Emerald", "VEG"])
    ws.append(["717825F102", "Diya M", "diya102@kce.ac.in", "IT", "Pearl", "NON_VEG"])
    ws.append(["717825F103", "Kiran R", "kiran103@kce.ac.in", "ECE", "Ruby", "VEG"])
    ws.append(["23IT101", "Overwrite Attempt", "23it101@fastavel.edu", "IT", "Emerald", "VEG"])
    ws.append(["717825F104", "Bad Email", "not-an-email", "IT", "Ruby", "VEG"])
    xlsx_buf = io.BytesIO()
    wb.save(xlsx_buf)

    # Build sample ZIP with JPG (101), PNG (102), and unmatched JPG (999)
    def _chunk(ctype: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", zlib.crc32(ctype + data) & 0xFFFFFFFF)

    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
        + _chunk(b"IDAT", zlib.compress(b"\x00\x10\xb9\x81"))
        + _chunk(b"IEND", b"")
    )
    jpg_bytes = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("717825F101.jpg", jpg_bytes)
        zf.writestr("photos/717825f102.png", png_bytes)
        zf.writestr("999.jpg", jpg_bytes)

    # 2. Preview detects duplicates, invalid email, matched/missing/unmatched photos
    prev_res = client.post(
        "/api/v1/admin/students/bulk-import/preview",
        files={
            "file": ("students.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            "photos_zip": ("photos.zip", zip_buf.getvalue(), "application/zip"),
        },
        headers=admin_headers,
    )
    assert prev_res.status_code == 200
    prev = prev_res.json()["data"]
    assert prev["total_rows"] == 5
    assert prev["valid_count"] == 3
    assert prev["invalid_count"] == 1
    assert prev["duplicate_count"] == 1
    assert prev["matched_photo_count"] == 2
    assert prev["missing_photo_count"] == 1
    assert prev["unmatched_photos"] == ["999.jpg"]
    row_101 = next(r for r in prev["preview_rows"] if r["student_id"] == "717825F101")
    assert row_101["profile_photo_url"].startswith("data:image/jpeg;base64,")

    # 3. Commit without overwrite preserves existing 23IT101 and imports 3 new students
    commit_res = client.post(
        "/api/v1/admin/students/bulk-import/commit",
        files={
            "file": ("students.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            "photos_zip": ("photos.zip", zip_buf.getvalue(), "application/zip"),
        },
        headers=admin_headers,
    )
    assert commit_res.status_code == 200
    comm = commit_res.json()["data"]
    assert comm["imported_count"] == 3
    assert comm["updated_count"] == 0
    assert comm["skipped_count"] == 2
    assert comm["missing_photo_count"] == 1
    assert comm["unmatched_photos"] == ["999.jpg"]

    # Existing student 23IT101 was NOT overwritten
    existing_st = db_session.scalar(select(Student).where(Student.student_id == "23IT101"))
    assert existing_st is not None and existing_st.name == "Udhaya Kumar"

    # Imported student 717825F101 sees their photo in My Profile and QR
    s101_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "717825F101", "password": "25F101"},
    ).json()["data"]["access_token"]
    s101_headers = {"Authorization": f"Bearer {s101_tok}"}
    prof = client.get("/api/v1/student/profile", headers=s101_headers).json()["data"]
    assert prof["profile_photo_url"].startswith("data:image/jpeg;base64,")

    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=s101_headers).json()["data"]
        assert qr["profile_photo_url"] == prof["profile_photo_url"]

    # 4. Explicit overwrite_existing=true updates 23IT101 when confirmed
    ow_res = client.post(
        "/api/v1/admin/students/bulk-import/commit",
        files={
            "file": ("students.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            "photos_zip": ("photos.zip", zip_buf.getvalue(), "application/zip"),
        },
        data={"overwrite_existing": "true"},
        headers=admin_headers,
    )
    assert ow_res.status_code == 200
    assert ow_res.json()["data"]["updated_count"] == 4
    db_session.expire_all()
    updated_st = db_session.scalar(select(Student).where(Student.student_id == "23IT101"))
    assert updated_st is not None and updated_st.name == "Overwrite Attempt"


def test_two_stage_student_photo_collection_and_bulk_import(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    stu_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "23IT101", "password": "Student@1234"},
    ).json()["data"]["access_token"]
    admin_headers = {"Authorization": f"Bearer {adm_tok}"}
    stu_headers = {"Authorization": f"Bearer {stu_tok}"}

    # RBAC: non-admin cannot create link or view pending photos
    assert (
        client.post(
            "/api/v1/admin/photo-collection/links",
            json={"class_name": "II IT - A"},
            headers=stu_headers,
        ).status_code
        == 403
    )
    assert client.get("/api/v1/admin/photo-collection/pending", headers=stu_headers).status_code == 403

    # Stage 1: Admin generates link
    link_res = client.post(
        "/api/v1/admin/photo-collection/links",
        json={"class_name": "II IT - A", "expires_in_days": 7},
        headers=admin_headers,
    )
    assert link_res.status_code == 200
    token = link_res.json()["data"]["token"]

    # Public link info works without auth
    info_res = client.get(f"/api/v1/public/photo-collection/{token}")
    assert info_res.status_code == 200
    assert info_res.json()["data"]["class_name"] == "II IT - A"

    jpg_bytes = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"

    # Unknown roll number rejected
    bad_roll = client.post(
        f"/api/v1/public/photo-collection/{token}/submit",
        data={"roll_number": "99ZZ999", "student_name": "Unknown"},
        files={"photo": ("99ZZ999.jpg", jpg_bytes, "image/jpeg")},
    )
    assert bad_roll.status_code == 404

    # Invalid file type rejected
    bad_ext = client.post(
        f"/api/v1/public/photo-collection/{token}/submit",
        data={"roll_number": "23IT101", "student_name": "Udhaya Kumar"},
        files={"photo": ("23IT101.txt", b"hello", "text/plain")},
    )
    assert bad_ext.status_code == 422

    # Valid submission goes to Pending storage without updating Student profile yet
    sub_res = client.post(
        f"/api/v1/public/photo-collection/{token}/submit",
        data={"roll_number": "23IT101", "student_name": "Udhaya Kumar"},
        files={"photo": ("23IT101.jpg", jpg_bytes, "image/jpeg")},
    )
    assert sub_res.status_code == 200
    pending_id = sub_res.json()["data"]["id"]

    prof_before = client.get("/api/v1/student/profile", headers=stu_headers).json()["data"]
    assert prof_before["profile_photo_url"] is None

    # Duplicate pending submission rejected
    dup_res = client.post(
        f"/api/v1/public/photo-collection/{token}/submit",
        data={"roll_number": "23IT101", "student_name": "Udhaya Kumar"},
        files={"photo": ("23IT101.jpg", jpg_bytes, "image/jpeg")},
    )
    assert dup_res.status_code == 409

    # Calling link generation again reuses the existing active link
    reused_res = client.post(
        "/api/v1/admin/photo-collection/links",
        json={},
        headers=admin_headers,
    )
    assert reused_res.status_code == 200
    assert reused_res.json()["data"]["token"] == token
    assert reused_res.json()["data"]["reused"] is True

    # Stage 2: Admin lists pending (with match_status), previews, and commits import
    pend_list = client.get("/api/v1/admin/photo-collection/pending", headers=admin_headers).json()["data"]
    assert len(pend_list) == 1
    assert pend_list[0]["roll_number"] == "23IT101"
    assert pend_list[0]["match_status"] == "MATCHED"

    prev = client.post(
        "/api/v1/admin/photo-collection/import/preview",
        json={"pending_photo_ids": [pending_id], "overwrite_existing": False},
        headers=admin_headers,
    ).json()["data"]
    assert prev["matched_count"] == 1
    assert prev["unmatched_count"] == 0

    comm = client.post(
        "/api/v1/admin/photo-collection/import/commit",
        json={"pending_photo_ids": [pending_id], "overwrite_existing": False},
        headers=admin_headers,
    ).json()["data"]
    assert comm["imported_count"] == 1

    # Profile and QR now have the imported photo
    prof_after = client.get("/api/v1/student/profile", headers=stu_headers).json()["data"]
    assert prof_after["profile_photo_url"].startswith("data:image/jpeg;base64,")

    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=stu_headers).json()["data"]
        assert qr["profile_photo_url"] == prof_after["profile_photo_url"]

    # Subsequent submission for already-assigned student requires explicit overwrite confirmation
    sub2 = client.post(
        f"/api/v1/public/photo-collection/{token}/submit",
        data={"roll_number": "23IT101", "student_name": "Wrong Name"},
        files={"photo": ("23IT101.jpg", jpg_bytes, "image/jpeg")},
    )
    assert sub2.status_code == 200
    pending2_id = sub2.json()["data"]["id"]

    prev2 = client.post(
        "/api/v1/admin/photo-collection/import/preview",
        json={"pending_photo_ids": [pending2_id], "overwrite_existing": False},
        headers=admin_headers,
    ).json()["data"]
    assert prev2["already_assigned_count"] == 1
    assert prev2["name_mismatch_count"] == 1
    assert prev2["matched_count"] == 0

    # Admin can delete pending photo
    del_res = client.delete(f"/api/v1/admin/photo-collection/pending/{pending2_id}", headers=admin_headers)
    assert del_res.status_code == 200


def test_student_self_registration_and_admin_approval(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    adm_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "admin@fastavel.edu", "password": "Admin@1234"},
    ).json()["data"]["access_token"]
    admin_headers = {"Authorization": f"Bearer {adm_tok}"}

    # 1. Admin generates common link and manages dropdown options
    link_res = client.post("/api/v1/admin/photo-collection/links", json={}, headers=admin_headers)
    assert link_res.status_code == 200
    token = link_res.json()["data"]["token"]

    add_dept = client.post(
        "/api/v1/admin/registrations/options/departments",
        json={"name": "Artificial Intelligence"},
        headers=admin_headers,
    )
    assert add_dept.status_code == 200
    dept_id = add_dept.json()["data"]["id"]

    upd_dept = client.put(
        f"/api/v1/admin/registrations/options/departments/{dept_id}",
        json={"name": "AI and Data Science"},
        headers=admin_headers,
    )
    assert upd_dept.status_code == 200

    # Public options include newly added active department, years, and hostels
    pub_opts = client.get(f"/api/v1/public/photo-collection/{token}/registration-options")
    assert pub_opts.status_code == 200
    opts_data = pub_opts.json()["data"]
    assert any(d["name"] == "AI and Data Science" for d in opts_data["departments"])
    assert [h["name"] for h in opts_data["hostels"]] == ["H BLOCK", "J BLOCK", "K BLOCK"]
    assert len(opts_data["years"]) >= 4
    assert len(opts_data["hostels"]) >= 3

    jpg_bytes = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"

    # 2. Reject non-@kce.ac.in email
    bad_email = client.post(
        f"/api/v1/public/photo-collection/{token}/register",
        data={
            "student_id": "717825F301",
            "name": "Karthik M",
            "email": "karthik@gmail.com",
            "department": "AI and Data Science",
            "year": "1st Year",
            "food_category": "VEG",
            "hostel_name": "H BLOCK",
        },
        files={"photo": ("717825F301.jpg", jpg_bytes, "image/jpeg")},
    )
    assert bad_email.status_code == 422

    # 3. Reject existing Student ID (23IT101)
    dup_existing = client.post(
        f"/api/v1/public/photo-collection/{token}/register",
        data={
            "student_id": "23IT101",
            "name": "Duplicate Student",
            "email": "23it101@kce.ac.in",
            "department": "AI and Data Science",
            "year": "1st Year",
            "food_category": "VEG",
            "hostel_name": "H BLOCK",
        },
        files={"photo": ("23IT101.jpg", jpg_bytes, "image/jpeg")},
    )
    assert dup_existing.status_code == 409

    # 4. Valid registration submission -> stored as PENDING, account NOT active yet
    reg_res = client.post(
        f"/api/v1/public/photo-collection/{token}/register",
        data={
            "student_id": "717825F301",
            "name": "Karthik M",
            "email": "karthik.m@kce.ac.in",
            "department": "AI and Data Science",
            "year": "2nd Year",
            "food_category": "NON_VEG",
            "hostel_name": "H BLOCK",
        },
        files={"photo": ("717825F301.jpg", jpg_bytes, "image/jpeg")},
    )
    assert reg_res.status_code == 200
    reg_id = reg_res.json()["data"]["id"]
    assert reg_res.json()["data"]["status"] == "PENDING"

    # Cannot login before approval
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"username": "717825F301", "password": "25F301"},
        ).status_code
        == 401
    )

    # Duplicate pending registration rejected
    dup_pending = client.post(
        f"/api/v1/public/photo-collection/{token}/register",
        data={
            "student_id": "717825F301",
            "name": "Karthik M",
            "email": "karthik.m@kce.ac.in",
            "department": "AI and Data Science",
            "year": "2nd Year",
            "food_category": "NON_VEG",
            "hostel_name": "H BLOCK",
        },
        files={"photo": ("717825F301.jpg", jpg_bytes, "image/jpeg")},
    )
    assert dup_pending.status_code == 409

    # 5. Admin filters & approves registration
    list_res = client.get(
        "/api/v1/admin/registrations?search=717825F301&status=PENDING",
        headers=admin_headers,
    )
    assert list_res.status_code == 200
    assert len(list_res.json()["data"]) == 1

    app_res = client.post(f"/api/v1/admin/registrations/{reg_id}/approve", headers=admin_headers)
    assert app_res.status_code == 200
    assert app_res.json()["data"]["status"] == "APPROVED"

    # 6. Approved student can log in, see photo in profile and QR
    stu_tok = client.post(
        "/api/v1/auth/login",
        json={"username": "717825F301", "password": "25F301"},
    ).json()["data"]["access_token"]
    stu_headers = {"Authorization": f"Bearer {stu_tok}"}
    prof = client.get("/api/v1/student/profile", headers=stu_headers).json()["data"]
    assert prof["email"] == "karthik.m@kce.ac.in"
    assert prof["profile_photo_url"].startswith("data:image/jpeg;base64,")

    dt_8am = _ist_dt(8, 0)
    with patch("app.services.meal_service.now_kolkata", return_value=dt_8am), \
         patch("app.services.meal_service.today_kolkata", return_value=dt_8am.date()), \
         patch("app.repositories.meal_repo.now_kolkata", return_value=dt_8am), \
         patch("app.repositories.meal_repo.today_kolkata", return_value=dt_8am.date()):
        qr = client.post("/api/v1/student/meals/BREAKFAST/qr", headers=stu_headers).json()["data"]
        assert qr["profile_photo_url"] == prof["profile_photo_url"]

    # 7. Reject and delete another registration
    reg2 = client.post(
        f"/api/v1/public/photo-collection/{token}/register",
        data={
            "student_id": "717825F302",
            "name": "Meera N",
            "email": "717825f302@kce.ac.in",
            "department": "AI and Data Science",
            "year": "1st Year",
            "food_category": "VEG",
            "hostel_name": "J BLOCK",
        },
        files={"photo": ("717825F302.jpg", jpg_bytes, "image/jpeg")},
    )
    assert reg2.status_code == 200
    reg2_id = reg2.json()["data"]["id"]

    rej_res = client.post(
        f"/api/v1/admin/registrations/{reg2_id}/reject",
        json={"reason": "Blurry photo"},
        headers=admin_headers,
    )
    assert rej_res.status_code == 200
    assert rej_res.json()["data"]["status"] == "REJECTED"

    del_res = client.delete(f"/api/v1/admin/registrations/{reg2_id}", headers=admin_headers)
    assert del_res.status_code == 200

    # 8. Registration without photo is rejected (photo is compulsory)
    no_photo_reg = client.post(
        f"/api/v1/public/photo-collection/{token}/register",
        data={
            "student_id": "717825F303",
            "name": "Bharath T",
            "email": "717825f303@kce.ac.in",
            "department": "AI and Data Science",
            "year": "2nd Year",
            "food_category": "VEG",
            "hostel_name": "H BLOCK",
        },
    )
    assert no_photo_reg.status_code == 422


def test_multi_catering_saas_roles_and_strict_isolation(client: TestClient, db_session: Session):
    _seed_entities(db_session)

    # 1. Super Admin logs in via unified /auth/login
    sa_login = client.post("/api/v1/auth/login", json={"username": "superadmin", "password": "SuperAdmin@1234"})
    assert sa_login.status_code == 200
    sa_data = sa_login.json()["data"]
    assert sa_data["role"] == "SUPER_ADMIN"
    assert sa_data["redirect_to"] == "/super-admin/dashboard"
    sa_headers = {"Authorization": f"Bearer {sa_data['access_token']}"}

    # Regular admin cannot access Super Admin endpoints
    adm1_login = client.post("/api/v1/auth/login", json={"username": "admin@fastavel.edu", "password": "Admin@1234"})
    assert adm1_login.status_code == 200
    adm1_headers = {"Authorization": f"Bearer {adm1_login.json()['data']['access_token']}"}
    assert client.get("/api/v1/super-admin/caterings", headers=adm1_headers).status_code == 403

    # 2. Super Admin creates Catering 2 and assigns Catering Admin 2
    cat2_res = client.post(
        "/api/v1/super-admin/caterings",
        json={"code": "NORTH_MESS", "name": "North Block Catering", "contact_email": "north@fastavel.edu"},
        headers=sa_headers,
    )
    assert cat2_res.status_code == 200
    cat2_id = cat2_res.json()["data"]["id"]
    assert cat2_id != 1

    adm2_create = client.post(
        "/api/v1/super-admin/catering-admins",
        json={
            "catering_id": cat2_id,
            "username": "north_admin",
            "email": "north_admin@fastavel.edu",
            "name": "North Admin",
            "password": "NorthAdmin@123",
        },
        headers=sa_headers,
    )
    assert adm2_create.status_code == 200

    adm2_login = client.post("/api/v1/auth/login", json={"username": "north_admin", "password": "NorthAdmin@123"})
    assert adm2_login.status_code == 200
    assert adm2_login.json()["data"]["catering_id"] == cat2_id
    adm2_headers = {"Authorization": f"Bearer {adm2_login.json()['data']['access_token']}"}

    # 3. Strict Admin Tenant Isolation: Admin 2 sees 0 students/servers from Catering 1
    assert len(client.get("/api/v1/admin/students", headers=adm1_headers).json()["data"]) >= 1
    assert len(client.get("/api/v1/admin/students", headers=adm2_headers).json()["data"]) == 0
    assert len(client.get("/api/v1/admin/servers", headers=adm2_headers).json()["data"]) == 0

    # Admin 2 creates a student and server in Catering 2
    st2_res = client.post(
        "/api/v1/admin/students",
        json={
            "student_id": "24NORTH01",
            "name": "North Student",
            "email": "24north01@kce.ac.in",
            "department": "CSE",
            "hostel_name": "K BLOCK",
            "food_category": "VEG",
        },
        headers=adm2_headers,
    )
    assert st2_res.status_code == 201
    st2_db_id = st2_res.json()["data"]["id"]

    # Admin 1 cannot view, update, or delete Catering 2's student by ID
    assert client.put(f"/api/v1/admin/students/{st2_db_id}", json={"name": "Hijack"}, headers=adm1_headers).status_code == 404
    assert client.delete(f"/api/v1/admin/students/{st2_db_id}", headers=adm1_headers).status_code == 404

    # 4. Cross-catering QR scan rejection: Server 1 (Catering 1) cannot verify Catering 2's student QR
    srv1_login = client.post("/api/v1/auth/login", json={"username": "server01", "password": "Server@1234"})
    assert srv1_login.status_code == 200
    srv1_headers = {"Authorization": f"Bearer {srv1_login.json()['data']['access_token']}"}

    st2_login = client.post("/api/v1/auth/login", json={"username": "24NORTH01", "password": "ORTH01"})
    assert st2_login.status_code == 200
    st2_headers = {"Authorization": f"Bearer {st2_login.json()['data']['access_token']}"}

    fixed_now = _ist_dt(12, 30)
    with (
        patch("app.services.meal_service.now_kolkata", return_value=fixed_now),
        patch("app.services.meal_service.today_kolkata", return_value=fixed_now.date()),
        patch("app.repositories.meal_repo.now_kolkata", return_value=fixed_now),
        patch("app.repositories.meal_repo.today_kolkata", return_value=fixed_now.date()),
    ):
        # Publish Catering 2's Lunch special dish so Student 2 gets a QR
        client.put(
            "/api/v1/admin/weekly-timetable",
            json={
                "publish": True,
                "entries": [
                    {
                        "day_of_week": fixed_now.date().weekday(),
                        "meal_type": "LUNCH",
                        "regular_dish": "Rice, Dal",
                        "veg_special_dish": "Paneer Biryani",
                    }
                ],
            },
            headers=adm2_headers,
        )
        qr_res = client.post("/api/v1/student/meals/LUNCH/qr", headers=st2_headers)
        assert qr_res.status_code == 200
        raw_tok = qr_res.json()["data"]["raw_token"]

        # Server 1 tries to verify Catering 2's token -> 403 CATERING_MISMATCH
        cross_scan = client.post("/api/v1/server/scan/verify", json={"token": raw_tok}, headers=srv1_headers)
        assert cross_scan.status_code == 403
        assert cross_scan.json()["error"]["code"] == "CATERING_MISMATCH"

    # 5. Suspending Catering 2 blocks login for its Admin and Student
    susp = client.patch(f"/api/v1/super-admin/caterings/{cat2_id}/status", json={"status": "SUSPENDED"}, headers=sa_headers)
    assert susp.status_code == 200
    assert susp.json()["data"]["is_active"] is False

    blocked_adm2 = client.post("/api/v1/auth/login", json={"username": "north_admin", "password": "NorthAdmin@123"})
    assert blocked_adm2.status_code == 403
    assert blocked_adm2.json()["error"]["code"] == "CATERING_SUSPENDED"

    # Reactivating Catering 2 restores access
    react = client.patch(f"/api/v1/super-admin/caterings/{cat2_id}/status", json={"status": "ACTIVE"}, headers=sa_headers)
    assert react.status_code == 200
    assert client.post("/api/v1/auth/login", json={"username": "north_admin", "password": "NorthAdmin@123"}).status_code == 200

    # Super Admin dashboard and audit logs reflect both caterings
    sa_dash = client.get("/api/v1/super-admin/dashboard", headers=sa_headers)
    assert sa_dash.status_code == 200
    assert sa_dash.json()["data"]["total_caterings"] >= 2
    assert len(client.get("/api/v1/super-admin/audit-logs", headers=sa_headers).json()["data"]) >= 1















