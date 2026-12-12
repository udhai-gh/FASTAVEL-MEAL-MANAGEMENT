import json
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import hash_password
from app.dependencies.auth import get_current_super_admin
from app.models.audit import AuditLog
from app.models.catering import Catering, CateringAdmin, PlatformSetting
from app.models.meal import MealCollection, MealSession
from app.models.registration import AcademicYearOption, DepartmentOption, HostelOption
from app.models.server import FoodServer
from app.models.student import Student
from app.models.user import User, UserRole
from app.schemas.common import APIResponse
from app.repositories.meal_repo import MealRepository
from app.utils.time_utils import today_kolkata

router = APIRouter(prefix="/super-admin", tags=["Super Admin"])

CODE_RE = re.compile(r"^[A-Za-z0-9_-]{2,40}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class CateringCreateRequest(BaseModel):
    code: str
    name: str
    contact_email: str | None = ""
    contact_phone: str | None = ""
    address: str | None = ""


class CateringUpdateRequest(BaseModel):
    code: str | None = None
    name: str | None = None
    contact_email: str | None = None
    contact_phone: str | None = None
    address: str | None = None
    status: str | None = None
    is_active: bool | None = None


class CateringStatusRequest(BaseModel):
    status: str | None = None


class CateringAdminCreateRequest(BaseModel):
    catering_id: int
    username: str
    email: str
    name: str
    password: str


class PlatformSettingsUpdateRequest(BaseModel):
    settings: dict[str, str] = {}


def _seed_catering_defaults(db: Session, catering_id: int) -> None:
    MealRepository.ensure_default_configs(db, catering_id=catering_id)
    for dept in [
        "Computer Science and Engineering",
        "Information Technology",
        "Electronics and Communication Engineering",
        "Electrical and Electronics Engineering",
        "Mechanical Engineering",
    ]:
        if not db.scalar(select(DepartmentOption).where(DepartmentOption.catering_id == catering_id, DepartmentOption.name == dept)):
            db.add(DepartmentOption(catering_id=catering_id, name=dept, is_active=True))
    for idx, yr in enumerate(["1st Year", "2nd Year", "3rd Year", "4th Year"], start=1):
        if not db.scalar(select(AcademicYearOption).where(AcademicYearOption.catering_id == catering_id, AcademicYearOption.name == yr)):
            db.add(AcademicYearOption(catering_id=catering_id, name=yr, sort_order=idx, is_active=True))
    for hostel in ["H BLOCK", "J BLOCK", "K BLOCK"]:
        if not db.scalar(select(HostelOption).where(HostelOption.catering_id == catering_id, HostelOption.name == hostel)):
            db.add(HostelOption(catering_id=catering_id, name=hostel, is_active=True))
    db.commit()


def _serialize_catering(db: Session, c: Catering) -> dict:
    stu_cnt = db.scalar(select(func.count(Student.id)).where(Student.catering_id == c.id)) or 0
    srv_cnt = db.scalar(select(func.count(FoodServer.id)).where(FoodServer.catering_id == c.id)) or 0
    adm_cnt = db.scalar(select(func.count(CateringAdmin.id)).where(CateringAdmin.catering_id == c.id)) or 0
    return {
        "id": c.id,
        "code": c.code,
        "name": c.name,
        "contact_email": c.contact_email,
        "contact_phone": c.contact_phone,
        "address": c.address,
        "status": c.status,
        "is_active": c.is_active,
        "student_count": stu_cnt,
        "server_count": srv_cnt,
        "admin_count": adm_cnt,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


@router.get("/dashboard", response_model=APIResponse[dict])
def get_dashboard(
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    caterings = list(db.scalars(select(Catering).order_by(Catering.id.asc())))
    total_students = db.scalar(select(func.count(Student.id))) or 0
    total_servers = db.scalar(select(func.count(FoodServer.id))) or 0
    today = today_kolkata()
    today_meals = (
        db.scalar(
            select(func.count(MealCollection.id))
            .join(MealSession, MealSession.id == MealCollection.meal_session_id)
            .where(MealSession.session_date == today)
        )
        or 0
    )

    active_caterings = sum(1 for c in caterings if c.is_active and c.status == "ACTIVE")
    suspended_caterings = sum(1 for c in caterings if (not c.is_active) or c.status == "SUSPENDED")

    return APIResponse(
        data={
            "total_caterings": len(caterings),
            "active_caterings": active_caterings,
            "suspended_caterings": suspended_caterings,
            "total_students": total_students,
            "total_servers": total_servers,
            "today_meals_collected": today_meals,
            "caterings": [_serialize_catering(db, c) for c in caterings],
        },
        message="Super Admin dashboard loaded.",
    )


@router.get("/caterings", response_model=APIResponse[list])
def list_caterings(
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    caterings = list(db.scalars(select(Catering).order_by(Catering.id.asc())))
    return APIResponse(data=[_serialize_catering(db, c) for c in caterings], message="Caterings loaded.")


@router.post("/caterings", response_model=APIResponse[dict])
def create_catering(
    req: CateringCreateRequest,
    super_admin: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    code = req.code.strip().upper()
    name = req.name.strip()
    if not CODE_RE.match(code):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "VALIDATION_ERROR", "message": "Catering code must be 2–40 alphanumeric/dash/underscore chars."},
        )
    if len(name) < 2 or len(name) > 160:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "VALIDATION_ERROR", "message": "Catering name must be 2–160 characters."},
        )
    if db.scalar(select(Catering).where(func.upper(Catering.code) == code)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "DUPLICATE_CATERING", "message": f"Catering code '{code}' already exists."},
        )

    cat = Catering(
        code=code,
        name=name,
        contact_email=(req.contact_email or "").strip().lower(),
        contact_phone=(req.contact_phone or "").strip(),
        address=(req.address or "").strip(),
        status="ACTIVE",
        is_active=True,
        settings_json="{}",
    )
    db.add(cat)
    db.commit()
    db.refresh(cat)

    _seed_catering_defaults(db, cat.id)
    db.add(
        AuditLog(
            user_id=super_admin.id,
            catering_id=cat.id,
            action="CATERING_CREATED",
            entity_type="Catering",
            entity_id=str(cat.id),
            metadata_json=json.dumps({"code": code, "name": name}),
        )
    )
    db.commit()
    return APIResponse(data=_serialize_catering(db, cat), message=f"Catering '{name}' created.")


@router.put("/caterings/{catering_id}", response_model=APIResponse[dict])
def update_catering(
    catering_id: int,
    req: CateringUpdateRequest,
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    cat = db.scalar(select(Catering).where(Catering.id == catering_id))
    if not cat:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Catering not found."})
    if req.code is not None:
        clean_code = req.code.strip().upper()
        if not CODE_RE.match(clean_code):
            raise HTTPException(
                status_code=422,
                detail={"code": "VALIDATION_ERROR", "message": "Catering code must be 2–40 alphanumeric/dash/underscore chars."},
            )
        if clean_code != cat.code and db.scalar(
            select(Catering).where(func.upper(Catering.code) == clean_code, Catering.id != catering_id)
        ):
            raise HTTPException(
                status_code=409,
                detail={"code": "DUPLICATE_CATERING", "message": f"Catering code '{clean_code}' already exists."},
            )
        cat.code = clean_code
    if req.name is not None:
        clean_name = req.name.strip()
        if len(clean_name) < 2 or len(clean_name) > 160:
            raise HTTPException(status_code=422, detail={"code": "VALIDATION_ERROR", "message": "Catering name must be 2–160 characters."})
        cat.name = clean_name
    if req.contact_email is not None:
        cat.contact_email = req.contact_email.strip().lower()
    if req.contact_phone is not None:
        cat.contact_phone = req.contact_phone.strip()
    if req.address is not None:
        cat.address = req.address.strip()
    if req.status is not None:
        cat.status = req.status.upper()
    if req.is_active is not None:
        cat.is_active = req.is_active
    else:
        cat.is_active = cat.status == "ACTIVE"
    db.commit()
    db.refresh(cat)
    return APIResponse(data=_serialize_catering(db, cat), message="Catering updated.")


@router.patch("/caterings/{catering_id}/status", response_model=APIResponse[dict])
def toggle_catering_status(
    catering_id: int,
    req: CateringStatusRequest | None = None,
    super_admin: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    cat = db.scalar(select(Catering).where(Catering.id == catering_id))
    if not cat:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Catering not found."})
    if req and req.status:
        next_status = req.status.upper()
    else:
        next_status = "SUSPENDED" if cat.status == "ACTIVE" else "ACTIVE"
    next_active = next_status == "ACTIVE"
    cat.status = next_status
    cat.is_active = next_active
    db.add(
        AuditLog(
            user_id=super_admin.id,
            catering_id=cat.id,
            action="CATERING_STATUS_CHANGED",
            entity_type="Catering",
            entity_id=str(cat.id),
            metadata_json=json.dumps({"status": next_status}),
        )
    )
    db.commit()
    return APIResponse(
        data={"id": cat.id, "status": next_status, "is_active": next_active},
        message=f"Catering {'activated' if next_active else 'suspended'}.",
    )


@router.get("/catering-admins", response_model=APIResponse[list])
def list_catering_admins(
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(CateringAdmin, User, Catering)
        .join(User, User.id == CateringAdmin.user_id)
        .join(Catering, Catering.id == CateringAdmin.catering_id)
        .order_by(CateringAdmin.id.desc())
    ).all()
    data = [
        {
            "id": ca.id,
            "catering_id": ca.catering_id,
            "user_id": ca.user_id,
            "name": ca.name,
            "is_active": ca.is_active,
            "created_at": ca.created_at.isoformat() if ca.created_at else None,
            "username": u.username,
            "email": u.email,
            "catering_name": c.name,
            "catering_code": c.code,
        }
        for ca, u, c in rows
    ]
    return APIResponse(data=data, message="Catering admins loaded.")


@router.post("/catering-admins", response_model=APIResponse[dict])
def create_catering_admin(
    req: CateringAdminCreateRequest,
    super_admin: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    cat = db.scalar(select(Catering).where(Catering.id == req.catering_id))
    if not cat:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Catering company not found."})
    username = req.username.strip()
    email = req.email.strip().lower()
    name = req.name.strip()
    if len(username) < 3 or not EMAIL_RE.match(email) or len(name) < 2 or len(req.password) < 6:
        raise HTTPException(
            status_code=422,
            detail={"code": "VALIDATION_ERROR", "message": "Valid username, email, name, and password (min 6 chars) required."},
        )
    if db.scalar(select(User).where((func.lower(User.username) == username.lower()) | (func.lower(User.email) == email))):
        raise HTTPException(status_code=409, detail={"code": "DUPLICATE_ACCOUNT", "message": "Username or email already exists."})

    user = User(
        username=username,
        email=email,
        password_hash=hash_password(req.password),
        role=UserRole.ADMIN.value,
        catering_id=cat.id,
        account_status="ACTIVE",
        first_login_completed=True,
        is_active=True,
    )
    db.add(user)
    db.flush()

    ca = CateringAdmin(catering_id=cat.id, user_id=user.id, name=name, is_active=True)
    db.add(ca)
    db.flush()

    db.add(
        AuditLog(
            user_id=super_admin.id,
            catering_id=cat.id,
            action="CATERING_ADMIN_CREATED",
            entity_type="CateringAdmin",
            entity_id=str(ca.id),
            metadata_json=json.dumps({"username": username, "email": email}),
        )
    )
    db.commit()
    return APIResponse(
        data={
            "id": ca.id,
            "catering_id": cat.id,
            "catering_name": cat.name,
            "user_id": user.id,
            "username": username,
            "email": email,
            "name": name,
            "is_active": True,
        },
        message=f"Assigned Catering Admin '{username}' to {cat.name}.",
    )


@router.patch("/catering-admins/{admin_id}/status", response_model=APIResponse[dict])
def toggle_catering_admin_status(
    admin_id: int,
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    ca = db.scalar(select(CateringAdmin).where(CateringAdmin.id == admin_id))
    if not ca:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Catering Admin not found."})
    next_active = not ca.is_active
    ca.is_active = next_active
    user = db.scalar(select(User).where(User.id == ca.user_id))
    if user:
        user.is_active = next_active
        user.account_status = "ACTIVE" if next_active else "INACTIVE"
    db.commit()
    return APIResponse(
        data={"id": admin_id, "is_active": next_active},
        message=f"Catering Admin {'activated' if next_active else 'deactivated'}.",
    )


@router.get("/settings", response_model=APIResponse[list])
def get_settings(
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    rows = list(db.scalars(select(PlatformSetting).order_by(PlatformSetting.id.asc())))
    return APIResponse(
        data=[
            {
                "setting_key": r.setting_key,
                "setting_value": r.setting_value,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ],
        message="Platform settings loaded.",
    )


@router.put("/settings", response_model=APIResponse[dict])
def update_settings(
    req: PlatformSettingsUpdateRequest,
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    updated = 0
    for k, v in req.settings.items():
        clean_key = k.strip()
        if not clean_key:
            continue
        row = db.scalar(select(PlatformSetting).where(PlatformSetting.setting_key == clean_key))
        if row:
            row.setting_value = str(v if v is not None else "")
            row.updated_at = datetime.now(timezone.utc)
        else:
            db.add(PlatformSetting(setting_key=clean_key, setting_value=str(v if v is not None else "")))
        updated += 1
    db.commit()
    return APIResponse(data={"updated": updated}, message="Platform settings updated.")


@router.get("/audit-logs", response_model=APIResponse[list])
def get_audit_logs(
    catering_id: str | None = Query(default=None),
    _: User = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(AuditLog, User.username, Catering.name)
        .outerjoin(User, User.id == AuditLog.user_id)
        .outerjoin(Catering, Catering.id == AuditLog.catering_id)
        .order_by(AuditLog.created_at.desc())
        .limit(200)
    )
    if catering_id in ("platform", "0"):
        stmt = stmt.where(AuditLog.catering_id.is_(None))
    elif catering_id is not None and catering_id.isdigit():
        stmt = stmt.where(AuditLog.catering_id == int(catering_id))
    rows = db.execute(stmt).all()
    data = [
        {
            "id": a.id,
            "user_id": a.user_id,
            "catering_id": a.catering_id,
            "username": uname,
            "catering_name": cname,
            "action": a.action,
            "entity_type": a.entity_type,
            "entity_id": a.entity_id,
            "metadata_json": a.metadata_json,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a, uname, cname in rows
    ]
    return APIResponse(data=data, message="Platform audit logs loaded.")
