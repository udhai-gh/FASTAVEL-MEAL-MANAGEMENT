import base64
import csv
import io
from datetime import date, time

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import hash_password
from app.dependencies.auth import get_current_admin, get_current_admin_catering_id
from app.models.audit import AuditLog, RejectedScanAttempt
from app.models.auth_otp import OTPVerification
from app.models.catering import Catering
from app.models.photo_collection import PendingStudentPhoto, PhotoCollectionLink
from app.models.registration import (
    AcademicYearOption,
    DepartmentOption,
    HostelOption,
    PendingStudentRegistration,
)
from app.models.meal import (
    MEAL_LABELS,
    MEAL_ORDER,
    MealCollection,
    MealSession,
    MealSessionConfig,
    MealToken,
    MealTransaction,
)
from app.models.server import FoodServer
from app.models.student import AccountStatus, FoodCategory, Student
from app.models.user import User, UserRole
from app.repositories.audit_repo import AuditRepository
from app.repositories.meal_repo import MealRepository
from app.repositories.user_repo import UserRepository
from app.schemas.admin import (
    ServerCreateRequest,
    ServerUpdateRequest,
    StudentBulkDeleteRequest,
    StudentCreateRequest,
    StudentUpdateRequest,
)
from app.schemas.common import APIResponse
from app.schemas.meal import (
    DateMealMenuRequest,
    GenerateMealTokensRequest,
    MealConfigUpdateRequest,
    WeeklyTimetableSaveRequest,
)
from app.services.bulk_import_service import BulkImportService, ServerExcelService
from app.services.meal_service import MealService
from app.services.photo_collection_service import PhotoCollectionService
from app.services.registration_service import RegistrationService
from app.utils.time_utils import (
    current_time_kolkata,
    ensure_aware,
    format_time_12h,
    format_time_24h,
    now_kolkata,
    today_kolkata,
)

router = APIRouter(prefix="/admin", tags=["Admin"])


def _parse_hhmm(value: str) -> time:
    hh, mm = value.split(":")
    return time(int(hh), int(mm))


@router.get("/dashboard", response_model=APIResponse[dict])
def get_admin_dashboard(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    today = today_kolkata()
    now_dt = now_kolkata()
    now_t = now_dt.timetz().replace(tzinfo=None)
    sessions = MealRepository.ensure_sessions_for_date(db, today, catering_id=catering_id)

    total_students = db.scalar(select(func.count(Student.id)).where(Student.catering_id == catering_id)) or 0
    active_students = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.catering_id == catering_id, Student.is_active.is_(True)
            )
        )
        or 0
    )
    veg_students = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.catering_id == catering_id,
                Student.is_active.is_(True),
                Student.food_category == FoodCategory.VEG.value,
            )
        )
        or 0
    )
    non_veg_students = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.catering_id == catering_id,
                Student.is_active.is_(True),
                Student.food_category == FoodCategory.NON_VEG.value,
            )
        )
        or 0
    )

    session_ids = [s.id for s in sessions]
    today_collections = db.scalars(
        select(MealCollection).where(MealCollection.meal_session_id.in_(session_ids))
    ).all()

    meal_stats = []
    active_meal_type = None
    for s in sessions:
        cols = [c for c in today_collections if c.meal_session_id == s.id]
        veg_c = sum(1 for c in cols if c.food_category == FoodCategory.VEG.value)
        non_veg_c = sum(1 for c in cols if c.food_category == FoodCategory.NON_VEG.value)
        is_live = bool(s.is_enabled and s.start_time <= now_t <= s.end_time)
        if is_live:
            active_meal_type = s.meal_type
        meal_stats.append(
            {
                "meal_type": s.meal_type,
                "meal_label": MEAL_LABELS.get(s.meal_type, s.meal_type),
                "timing_display": f"{format_time_12h(s.start_time)} – {format_time_12h(s.end_time)}",
                "is_enabled": s.is_enabled,
                "is_live": is_live,
                "eligible": active_students if s.is_enabled else 0,
                "collected": len(cols),
                "remaining": max(0, (active_students if s.is_enabled else 0) - len(cols)),
                "veg_collected": veg_c,
                "non_veg_collected": non_veg_c,
            }
        )

    rejected_today = (
        db.scalar(
            select(func.count(RejectedScanAttempt.id)).where(
                RejectedScanAttempt.catering_id == catering_id,
                func.date(RejectedScanAttempt.created_at) == today,
            )
        )
        or 0
    )

    return APIResponse(
        data={
            "date": str(today),
            "server_time_ist": now_dt.isoformat(),
            "active_meal_type": active_meal_type,
            "total_students": total_students,
            "active_students": active_students,
            "veg_students": veg_students,
            "non_veg_students": non_veg_students,
            "total_distributed_today": len(today_collections),
            "rejected_today": rejected_today,
            "meal_stats": meal_stats,
        },
        message="Admin dashboard retrieved.",
    )


# ─── STUDENT MANAGEMENT ────────────────────────────────────────────────────────

@router.get("/students", response_model=APIResponse[list])
def list_students(
    search: str | None = Query(default=None),
    food_category: str | None = Query(default=None),
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    stmt = select(Student).where(Student.catering_id == catering_id).order_by(Student.student_id.asc())
    if food_category in (FoodCategory.VEG.value, FoodCategory.NON_VEG.value):
        stmt = stmt.where(Student.food_category == food_category)
    students = db.scalars(stmt).all()

    if search:
        q = search.strip().lower()
        students = [
            s
            for s in students
            if q in s.student_id.lower()
            or q in s.name.lower()
            or q in s.email.lower()
            or q in s.department.lower()
            or q in s.hostel_name.lower()
        ]

    data = [
        {
            "id": s.id,
            "student_id": s.student_id,
            "email": s.email,
            "name": s.name,
            "department": s.department,
            "hostel_name": s.hostel_name,
            "food_category": s.food_category,
            "profile_photo_url": s.profile_photo_url,
            "first_login_completed": s.first_login_completed,
            "account_status": s.account_status,
            "is_active": s.is_active,
            "created_at": ensure_aware(s.created_at).isoformat(),
        }
        for s in students
    ]
    return APIResponse(data=data, message="Students retrieved.")


@router.post("/students", response_model=APIResponse[dict], status_code=status.HTTP_201_CREATED)
def create_student(
    req: StudentCreateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    sid = req.student_id.strip().upper()
    clean_email = UserRepository.format_student_email(sid, req.email)
    if (
        UserRepository.get_by_username_ci(db, sid)
        or UserRepository.get_by_email_ci(db, clean_email)
        or UserRepository.get_student_by_student_id(db, sid)
        or UserRepository.get_student_by_email(db, clean_email)
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "DUPLICATE_ACCOUNT",
                "message": "An account already exists with this Student ID or email address.",
            },
        )

    initial_password = (req.password or "").strip() or sid[-6:]
    pw_hash = hash_password(initial_password)
    try:
        user = User(
            catering_id=catering_id,
            username=sid,
            email=clean_email,
            password_hash=pw_hash,
            role=UserRole.STUDENT.value,
            account_status=AccountStatus.ACTIVE.value,
            first_login_completed=False,
            is_active=True,
        )
        db.add(user)
        db.flush()

        student = Student(
            catering_id=catering_id,
            user_id=user.id,
            student_id=sid,
            email=clean_email,
            password_hash=pw_hash,
            name=req.name.strip(),
            department=req.department.strip(),
            hostel_name=req.hostel_name.strip(),
            food_category=req.food_category,
            first_login_completed=False,
            account_status=AccountStatus.ACTIVE.value,
            is_active=True,
        )
        db.add(student)
        db.commit()
        db.refresh(student)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "DUPLICATE_ACCOUNT",
                "message": "An account already exists with this Student ID or email address.",
            },
        ) from exc

    AuditRepository.log(
        db=db,
        action="STUDENT_CREATED",
        user_id=admin.id,
        entity_type="Student",
        entity_id=str(student.id),
        metadata={"student_id": sid, "food_category": student.food_category},
    )

    return APIResponse(
        data={
            "id": student.id,
            "student_id": student.student_id,
            "email": student.email,
            "name": student.name,
            "department": student.department,
            "hostel_name": student.hostel_name,
            "food_category": student.food_category,
            "first_login_completed": student.first_login_completed,
            "account_status": student.account_status,
            "is_active": student.is_active,
            "profile_photo_url": student.profile_photo_url,
        },
        message="Student created successfully.",
    )


@router.put("/students/{student_db_id}", response_model=APIResponse[dict])
def update_student(
    student_db_id: int,
    req: StudentUpdateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    student = db.scalar(
        select(Student).where(Student.id == student_db_id, Student.catering_id == catering_id)
    )
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Student not found."},
        )

    if req.email is not None:
        clean_email = UserRepository.format_student_email(student.student_id, req.email)
        existing_user_email = UserRepository.get_by_email_ci(db, clean_email)
        existing_email_owner = UserRepository.get_student_by_email(db, clean_email)
        if (existing_user_email and existing_user_email.id != student.user_id) or (
            existing_email_owner and existing_email_owner.id != student.id
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_ACCOUNT",
                    "message": "An account already exists with this Student ID or email address.",
                },
            )
        student.email = clean_email
        student.user.email = clean_email

    if req.name is not None:
        student.name = req.name.strip()
    if req.department is not None:
        student.department = req.department.strip()
    if req.hostel_name is not None:
        student.hostel_name = req.hostel_name.strip()
    if req.food_category is not None:
        student.food_category = req.food_category
    if req.is_active is not None:
        student.is_active = req.is_active
        new_acc_status = AccountStatus.ACTIVE.value if req.is_active else AccountStatus.INACTIVE.value
        student.account_status = new_acc_status
        student.user.account_status = new_acc_status
        student.user.is_active = req.is_active
    if req.password:
        pw_hash = hash_password(req.password)
        student.password_hash = pw_hash
        student.user.password_hash = pw_hash
    if req.remove_photo:
        student.profile_photo_url = None
    elif req.profile_photo_url is not None:
        clean_photo = req.profile_photo_url.strip()
        if clean_photo == "":
            student.profile_photo_url = None
        else:
            if not _is_valid_photo_data_url(clean_photo):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail={
                        "code": "INVALID_PHOTO",
                        "message": "Invalid photo format or size (max 512 KB JPEG/PNG/WebP).",
                    },
                )
            student.profile_photo_url = clean_photo

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "DUPLICATE_ACCOUNT",
                "message": "An account already exists with this Student ID or email address.",
            },
        ) from exc
    db.refresh(student)

    AuditRepository.log(
        db=db,
        action="STUDENT_UPDATED",
        user_id=admin.id,
        entity_type="Student",
        entity_id=str(student.id),
        metadata={"student_id": student.student_id, "food_category": student.food_category},
    )

    return APIResponse(
        data={
            "id": student.id,
            "student_id": student.student_id,
            "email": student.email,
            "name": student.name,
            "department": student.department,
            "hostel_name": student.hostel_name,
            "food_category": student.food_category,
            "first_login_completed": student.first_login_completed,
            "account_status": student.account_status,
            "is_active": student.is_active,
            "profile_photo_url": student.profile_photo_url,
        },
        message="Student updated successfully.",
    )


@router.patch("/students/{student_db_id}/status", response_model=APIResponse[dict])
def toggle_student_status(
    student_db_id: int,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    student = db.scalar(
        select(Student).where(Student.id == student_db_id, Student.catering_id == catering_id)
    )
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Student not found."},
        )
    new_status = not student.is_active
    new_acc_status = AccountStatus.ACTIVE.value if new_status else AccountStatus.INACTIVE.value
    student.is_active = new_status
    student.account_status = new_acc_status
    student.user.account_status = new_acc_status
    student.user.is_active = new_status
    db.commit()

    AuditRepository.log(
        db=db,
        action="STUDENT_STATUS_TOGGLED",
        user_id=admin.id,
        entity_type="Student",
        entity_id=str(student.id),
        metadata={"student_id": student.student_id, "is_active": new_status},
    )

    return APIResponse(
        data={"id": student.id, "is_active": new_status, "account_status": student.account_status},
        message=f"Student {'activated' if new_status else 'deactivated'}.",
    )


class BulkPhotoItem(BaseModel):
    student_id: str = Field(..., min_length=2, max_length=60)
    photo_data_url: str = Field(..., min_length=20, max_length=750000)


class BulkPhotoUploadRequest(BaseModel):
    items: list[BulkPhotoItem] = Field(..., min_length=1, max_length=100)


def _is_valid_photo_data_url(data_url: str) -> bool:
    if not data_url.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")):
        return False
    try:
        raw = base64.b64decode(data_url.split(";base64,", 1)[1], validate=True)
    except Exception:
        return False
    if not raw or len(raw) > 512 * 1024:
        return False
    return (
        (len(raw) >= 3 and raw[:3] == b"\xff\xd8\xff")
        or (len(raw) >= 8 and raw[:8] == b"\x89PNG\r\n\x1a\n")
        or (len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP")
    )


@router.post("/students/bulk-photos", response_model=APIResponse[dict])
def bulk_upload_student_photos(
    req: BulkPhotoUploadRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    updated_count = 0
    invalid_count = 0
    unmatched_ids: list[str] = []

    students_by_sid = {
        s.student_id.upper(): s
        for s in db.scalars(select(Student).where(Student.catering_id == catering_id)).all()
    }

    for item in req.items:
        sid = item.student_id.strip().upper()
        if not _is_valid_photo_data_url(item.photo_data_url):
            invalid_count += 1
            continue
        st = students_by_sid.get(sid)
        if not st:
            unmatched_ids.append(sid)
            continue
        st.profile_photo_url = item.photo_data_url
        updated_count += 1

    if updated_count > 0:
        db.commit()
        AuditRepository.log(
            db=db,
            action="STUDENTS_BULK_PHOTOS_UPLOADED",
            user_id=admin.id,
            entity_type="Student",
            entity_id="bulk",
            metadata={
                "updated_count": updated_count,
                "invalid_count": invalid_count,
                "unmatched_count": len(unmatched_ids),
            },
        )

    return APIResponse(
        data={
            "updated_count": updated_count,
            "invalid_count": invalid_count,
            "unmatched_ids": unmatched_ids,
            "total_submitted": len(req.items),
        },
        message=f"Updated {updated_count} student photo(s).",
    )


def _purge_student_records(db: Session, student: Student) -> None:
    """Permanently remove a student and dependent non-collection rows in FK-safe order."""
    user_id = student.user_id
    token_ids = list(db.scalars(select(MealToken.id).where(MealToken.student_id == student.id)).all())
    if token_ids:
        db.execute(
            update(RejectedScanAttempt)
            .where(RejectedScanAttempt.token_id.in_(token_ids))
            .values(token_id=None)
        )
    db.execute(
        update(RejectedScanAttempt)
        .where(RejectedScanAttempt.student_id == student.id)
        .values(student_id=None)
    )
    db.execute(
        delete(OTPVerification).where(
            (OTPVerification.user_id == user_id) | (OTPVerification.student_id == student.id)
        )
    )
    db.execute(delete(MealCollection).where(MealCollection.student_id == student.id))
    db.execute(delete(MealTransaction).where(MealTransaction.student_id == student.id))
    db.execute(delete(MealToken).where(MealToken.student_id == student.id))
    db.execute(delete(Student).where(Student.id == student.id))
    db.execute(delete(User).where(User.id == user_id))


@router.delete("/students", response_model=APIResponse[dict])
def bulk_delete_students(
    req: StudentBulkDeleteRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    unique_ids = req.student_ids
    students = db.scalars(
        select(Student).where(Student.catering_id == catering_id, Student.id.in_(unique_ids))
    ).all()
    if not students:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "None of the selected students were found."},
        )

    students_by_id = {s.id: s for s in students}
    missing_ids = [sid for sid in unique_ids if sid not in students_by_id]

    students_with_collections = set(
        db.scalars(
            select(MealCollection.student_id)
            .where(MealCollection.student_id.in_(list(students_by_id.keys())))
            .distinct()
        ).all()
    )

    deleted_ids: list[int] = []
    deleted_codes: list[str] = []
    deactivated_ids: list[int] = []
    deactivated_codes: list[str] = []

    try:
        for sid in unique_ids:
            student = students_by_id.get(sid)
            if not student:
                continue
            if student.id in students_with_collections:
                student.is_active = False
                student.account_status = AccountStatus.INACTIVE.value
                student.user.is_active = False
                student.user.account_status = AccountStatus.INACTIVE.value
                deactivated_ids.append(student.id)
                deactivated_codes.append(student.student_id)
            else:
                deleted_ids.append(student.id)
                deleted_codes.append(student.student_id)
                _purge_student_records(db, student)

        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "BULK_DELETE_FAILED",
                "message": "Unable to complete bulk student deletion. No changes were saved.",
            },
        ) from exc

    AuditRepository.log(
        db=db,
        action="STUDENTS_BULK_DELETED",
        user_id=admin.id,
        entity_type="Student",
        metadata={
            "deleted_ids": deleted_ids,
            "deleted_codes": deleted_codes,
            "deactivated_ids": deactivated_ids,
            "deactivated_codes": deactivated_codes,
            "missing_ids": missing_ids,
        },
    )

    parts: list[str] = []
    if deleted_ids:
        parts.append(f"{len(deleted_ids)} permanently deleted")
    if deactivated_ids:
        parts.append(f"{len(deactivated_ids)} deactivated (meal collection history preserved)")
    if missing_ids:
        parts.append(f"{len(missing_ids)} not found")

    return APIResponse(
        data={
            "requested_count": len(unique_ids),
            "deleted_count": len(deleted_ids),
            "deactivated_count": len(deactivated_ids),
            "missing_ids": missing_ids,
            "deleted_ids": deleted_ids,
            "deactivated_ids": deactivated_ids,
            "deleted_student_codes": deleted_codes,
            "deactivated_student_codes": deactivated_codes,
        },
        message="Selected students processed: " + ", ".join(parts) + ".",
    )


@router.delete("/students/{student_db_id}", response_model=APIResponse[dict])
def delete_student(
    student_db_id: int,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    student = db.scalar(
        select(Student).where(Student.id == student_db_id, Student.catering_id == catering_id)
    )
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Student not found."},
        )

    student_code = student.student_id
    student_name = student.name
    _purge_student_records(db, student)
    db.commit()

    AuditRepository.log(
        db=db,
        action="STUDENT_DELETED",
        user_id=admin.id,
        entity_type="Student",
        entity_id=str(student_db_id),
        metadata={"student_id": student_code, "name": student_name},
    )

    return APIResponse(
        data={"id": student_db_id, "student_id": student_code},
        message=f"Student {student_code} deleted permanently.",
    )


@router.get("/students/bulk-import/template")
def download_student_bulk_template(
    format: str = Query(default="default"),
    admin: User = Depends(get_current_admin),
):
    xlsx_bytes = BulkImportService.build_excel_template(include_email_format=(format == "zip"))
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="fastavel_students_template.xlsx"'},
    )


@router.post("/students/bulk-import/preview", response_model=APIResponse[dict])
async def preview_student_bulk_import(
    file: UploadFile = File(...),
    photos_zip: UploadFile | None = File(default=None),
    overwrite_existing: bool = Form(default=False),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    zip_bytes = await photos_zip.read() if photos_zip is not None else None
    data = BulkImportService.build_preview_response(
        db,
        content,
        file.filename or "upload.xlsx",
        zip_bytes=zip_bytes,
        overwrite_existing=overwrite_existing,
    )
    return APIResponse(data=data, message="Spreadsheet validated for preview.")


@router.post("/students/bulk-import/commit", response_model=APIResponse[dict])
async def commit_student_bulk_import(
    file: UploadFile = File(...),
    photos_zip: UploadFile | None = File(default=None),
    overwrite_existing: bool = Form(default=False),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    zip_bytes = await photos_zip.read() if photos_zip is not None else None
    data = BulkImportService.commit_import(
        db,
        content,
        file.filename or "upload.xlsx",
        admin,
        zip_bytes=zip_bytes,
        overwrite_existing=overwrite_existing,
    )
    return APIResponse(
        data=data,
        message=f"Imported {data['imported_count']} student(s); skipped {data['skipped_count']} row(s).",
    )


@router.get("/students/export-excel")
def export_students_excel(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    xlsx_bytes = BulkImportService.export_students_excel(db)
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="fastavel_students_export.xlsx"'},
    )


@router.get("/students/bulk-delete/template")
def download_student_delete_template(admin: User = Depends(get_current_admin)):
    xlsx_bytes = BulkImportService.build_student_delete_template()
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="fastavel_students_delete_template.xlsx"'},
    )


@router.post("/students/bulk-delete/preview", response_model=APIResponse[dict])
async def preview_student_excel_delete(
    file: UploadFile = File(...),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    data = BulkImportService.preview_student_delete(db, content, file.filename or "delete_students.xlsx")
    return APIResponse(data=data, message="Student deletion spreadsheet validated for preview.")


@router.post("/students/bulk-delete/commit", response_model=APIResponse[dict])
async def commit_student_excel_delete(
    file: UploadFile = File(...),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    data = BulkImportService.commit_student_delete(db, content, file.filename or "delete_students.xlsx", admin)
    return APIResponse(
        data=data,
        message=(
            f"Processed {data['processed_count']} student(s): "
            f"{data['deleted_count']} deleted, {data['deactivated_count']} deactivated; "
            f"{data['skipped_count']} skipped."
        ),
    )


# ─── FOOD SERVER MANAGEMENT ────────────────────────────────────────────────────

@router.get("/servers", response_model=APIResponse[list])
def list_servers(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    servers = db.scalars(
        select(FoodServer)
        .where(FoodServer.catering_id == catering_id)
        .order_by(FoodServer.server_code.asc())
    ).all()
    data = [
        {
            "id": s.id,
            "server_code": s.server_code,
            "email": s.email,
            "name": s.name,
            "counter_name": s.counter_name,
            "is_active": s.is_active,
            "created_at": ensure_aware(s.created_at).isoformat(),
        }
        for s in servers
    ]
    return APIResponse(data=data, message="Food servers retrieved.")


@router.post("/servers", response_model=APIResponse[dict], status_code=status.HTTP_201_CREATED)
def create_server(
    req: ServerCreateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    code = req.server_code.strip().lower()
    clean_email = (req.email or f"{code}@server.fastavel.edu").strip().lower()
    if (
        UserRepository.get_by_username_ci(db, code)
        or db.scalar(select(FoodServer).where(FoodServer.server_code == code))
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "DUPLICATE_SERVER_CODE", "message": f"Username or server code '{code}' already exists."},
        )
    if UserRepository.get_by_email_ci(db, clean_email) or db.scalar(
        select(FoodServer).where(FoodServer.email == clean_email)
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "DUPLICATE_EMAIL", "message": f"Email '{clean_email}' is already registered."},
        )

    user = User(
        catering_id=catering_id,
        username=code,
        email=clean_email,
        password_hash=hash_password(req.password),
        role=UserRole.FOOD_SERVER.value,
        account_status=AccountStatus.ACTIVE.value,
        first_login_completed=False,
        is_active=True,
    )
    db.add(user)
    db.flush()

    server = FoodServer(
        catering_id=catering_id,
        user_id=user.id,
        server_code=code,
        email=clean_email,
        name=req.name.strip(),
        counter_name=req.counter_name.strip(),
        is_active=True,
    )
    db.add(server)
    db.commit()
    db.refresh(server)

    return APIResponse(
        data={
            "id": server.id,
            "server_code": server.server_code,
            "email": server.email,
            "name": server.name,
            "counter_name": server.counter_name,
            "is_active": server.is_active,
        },
        message="Food server created successfully.",
    )


@router.put("/servers/{server_id}", response_model=APIResponse[dict])
def update_server(
    server_id: int,
    req: ServerUpdateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    server = db.scalar(
        select(FoodServer).where(FoodServer.id == server_id, FoodServer.catering_id == catering_id)
    )
    if not server:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Food server not found."},
        )
    if req.email is not None:
        clean_email = req.email.strip().lower()
        existing_user_email = UserRepository.get_by_email_ci(db, clean_email)
        if existing_user_email and existing_user_email.id != server.user_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "DUPLICATE_EMAIL", "message": f"Email '{clean_email}' is already registered."},
            )
        server.email = clean_email
        server.user.email = clean_email
    if req.name is not None:
        server.name = req.name.strip()
    if req.counter_name is not None:
        server.counter_name = req.counter_name.strip()
    if req.is_active is not None:
        server.is_active = req.is_active
        server.user.is_active = req.is_active
        server.user.account_status = AccountStatus.ACTIVE.value if req.is_active else AccountStatus.INACTIVE.value
    if req.password:
        server.user.password_hash = hash_password(req.password)
    db.commit()
    db.refresh(server)
    return APIResponse(
        data={
            "id": server.id,
            "server_code": server.server_code,
            "email": server.email,
            "name": server.name,
            "counter_name": server.counter_name,
            "is_active": server.is_active,
        },
        message="Food server updated.",
    )


@router.patch("/servers/{server_id}/status", response_model=APIResponse[dict])
def toggle_server_status(
    server_id: int,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    server = db.scalar(
        select(FoodServer).where(FoodServer.id == server_id, FoodServer.catering_id == catering_id)
    )
    if not server:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Food server not found."},
        )
    new_status = not server.is_active
    server.is_active = new_status
    server.user.is_active = new_status
    server.user.account_status = AccountStatus.ACTIVE.value if new_status else AccountStatus.INACTIVE.value
    db.commit()
    return APIResponse(
        data={"id": server.id, "is_active": new_status},
        message=f"Food server {'activated' if new_status else 'deactivated'}.",
    )


@router.delete("/servers/{server_id}", response_model=APIResponse[dict])
def delete_server(
    server_id: int,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    server = db.scalar(
        select(FoodServer).where(FoodServer.id == server_id, FoodServer.catering_id == catering_id)
    )
    if not server:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Food server not found."},
        )

    server_code = server.server_code
    server_name = server.name
    user_id = server.user_id

    # Preserve historical meal collections & logs while removing server references cleanly
    db.execute(
        update(MealToken)
        .where(MealToken.used_by_server_id == server.id)
        .values(used_by_server_id=None)
    )
    db.execute(
        update(MealTransaction)
        .where(MealTransaction.server_id == server.id)
        .values(server_id=None)
    )
    db.execute(
        update(MealCollection)
        .where(MealCollection.server_id == server.id)
        .values(server_id=None)
    )
    db.execute(
        update(RejectedScanAttempt)
        .where(RejectedScanAttempt.server_id == server.id)
        .values(server_id=None)
    )
    db.execute(delete(OTPVerification).where(OTPVerification.user_id == user_id))
    db.execute(delete(FoodServer).where(FoodServer.id == server.id))
    db.execute(delete(User).where(User.id == user_id))
    db.commit()

    AuditRepository.log(
        db=db,
        action="SERVER_DELETED",
        user_id=admin.id,
        entity_type="FoodServer",
        entity_id=str(server_id),
        metadata={"server_code": server_code, "name": server_name},
    )

    return APIResponse(
        data={"id": server_id, "server_code": server_code},
        message=f"Food server {server_code} deleted permanently.",
    )


@router.get("/servers/export-excel")
def export_servers_excel(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    xlsx_bytes = ServerExcelService.export_servers_excel(db)
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="fastavel_servers_export.xlsx"'},
    )


@router.get("/servers/bulk-import/template")
def download_server_bulk_template(admin: User = Depends(get_current_admin)):
    xlsx_bytes = ServerExcelService.build_excel_template()
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="fastavel_servers_template.xlsx"'},
    )


@router.post("/servers/bulk-import/preview", response_model=APIResponse[dict])
async def preview_server_bulk_import(
    file: UploadFile = File(...),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    data = ServerExcelService.preview_import(db, content, file.filename or "servers_import.xlsx")
    return APIResponse(data=data, message="Server spreadsheet validated for preview.")


@router.post("/servers/bulk-import/commit", response_model=APIResponse[dict])
async def commit_server_bulk_import(
    file: UploadFile = File(...),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    data = ServerExcelService.commit_import(db, content, file.filename or "servers_import.xlsx", admin)
    return APIResponse(
        data=data,
        message=f"Imported {data['imported_count']} server(s); skipped {data['skipped_count']} row(s).",
    )


@router.get("/servers/bulk-delete/template")
def download_server_delete_template(admin: User = Depends(get_current_admin)):
    xlsx_bytes = ServerExcelService.build_delete_template()
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="fastavel_servers_delete_template.xlsx"'},
    )


@router.post("/servers/bulk-delete/preview", response_model=APIResponse[dict])
async def preview_server_excel_delete(
    file: UploadFile = File(...),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    data = ServerExcelService.preview_server_delete(db, content, file.filename or "delete_servers.xlsx")
    return APIResponse(data=data, message="Server deletion spreadsheet validated for preview.")


@router.post("/servers/bulk-delete/commit", response_model=APIResponse[dict])
async def commit_server_excel_delete(
    file: UploadFile = File(...),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    data = ServerExcelService.commit_server_delete(db, content, file.filename or "delete_servers.xlsx", admin)
    return APIResponse(
        data=data,
        message=(
            f"Processed {data['processed_count']} server(s): "
            f"{data['deleted_count']} deleted, {data['deactivated_count']} deactivated; "
            f"{data['skipped_count']} skipped."
        ),
    )


# ─── MEAL SESSION & MENU CONFIGURATION ────────────────────────────────────────

@router.get("/meal-configs", response_model=APIResponse[list])
def list_meal_configs(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    today = today_kolkata()
    now_t = current_time_kolkata()
    configs = MealRepository.ensure_default_configs(db, catering_id=catering_id)
    sessions = {
        s.meal_type: s
        for s in MealRepository.ensure_sessions_for_date(db, today, catering_id=catering_id)
    }

    result = []
    for cfg in configs:
        s = sessions.get(cfg.meal_type)
        start_t = s.start_time if s else cfg.start_time
        end_t = s.end_time if s else cfg.end_time
        enabled = s.is_enabled if s else cfg.is_enabled
        result.append(
            {
                "meal_type": cfg.meal_type,
                "display_name": cfg.display_name,
                "start_time": format_time_24h(start_t),
                "end_time": format_time_24h(end_t),
                "timing_display": f"{format_time_12h(start_t)} – {format_time_12h(end_t)}",
                "is_enabled": enabled,
                "is_live_now": bool(enabled and start_t <= now_t <= end_t),
                "veg_menu": s.veg_menu if s else cfg.veg_menu,
                "non_veg_menu": s.non_veg_menu if s else cfg.non_veg_menu,
            }
        )
    return APIResponse(data=result, message="Meal session configurations retrieved.")


@router.put("/meal-configs/{meal_type}", response_model=APIResponse[dict])
def update_meal_config(
    meal_type: str,
    req: MealConfigUpdateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    meal_type = meal_type.upper().strip()
    if meal_type not in MEAL_ORDER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_MEAL_TYPE", "message": "Invalid meal type."},
        )

    start_t = _parse_hhmm(req.start_time)
    end_t = _parse_hhmm(req.end_time)
    if start_t >= end_t:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_TIME_RANGE", "message": "End time must be after start time."},
        )

    MealRepository.ensure_default_configs(db, catering_id=catering_id)
    cfg = db.scalar(
        select(MealSessionConfig).where(
            MealSessionConfig.catering_id == catering_id,
            MealSessionConfig.meal_type == meal_type,
        )
    )
    if not cfg:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Meal config not found."})

    cfg.start_time = start_t
    cfg.end_time = end_t
    cfg.is_enabled = req.is_enabled
    cfg.veg_menu = req.veg_menu.strip()
    cfg.non_veg_menu = req.non_veg_menu.strip()

    # Sync today's live MealSession immediately
    today = today_kolkata()
    session = MealRepository.get_session(db, today, meal_type, catering_id=catering_id)
    if session:
        session.start_time = start_t
        session.end_time = end_t
        session.is_enabled = req.is_enabled
        session.veg_menu = cfg.veg_menu
        session.non_veg_menu = cfg.non_veg_menu

    db.commit()

    AuditRepository.log(
        db=db,
        action="MEAL_CONFIG_UPDATED",
        user_id=admin.id,
        entity_type="MealSessionConfig",
        entity_id=meal_type,
        metadata={
            "start_time": req.start_time,
            "end_time": req.end_time,
            "is_enabled": req.is_enabled,
        },
    )

    return APIResponse(
        data={
            "meal_type": meal_type,
            "display_name": cfg.display_name,
            "start_time": format_time_24h(start_t),
            "end_time": format_time_24h(end_t),
            "timing_display": f"{format_time_12h(start_t)} – {format_time_12h(end_t)}",
            "is_enabled": cfg.is_enabled,
            "veg_menu": cfg.veg_menu,
            "non_veg_menu": cfg.non_veg_menu,
        },
        message=f"{cfg.display_name} session updated successfully.",
    )


@router.get("/weekly-timetable", response_model=APIResponse[dict])
def get_weekly_timetable(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = MealService.get_admin_weekly_timetable(db, catering_id=catering_id)
    return APIResponse(data=data, message="Weekly meal timetable retrieved.")


@router.put("/weekly-timetable", response_model=APIResponse[dict])
def save_weekly_timetable(
    req: WeeklyTimetableSaveRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = MealService.save_weekly_timetable(db, req.entries, req.publish, admin.id, catering_id=catering_id)
    msg = (
        "Weekly meal timetable saved and published."
        if req.publish
        else "Weekly meal timetable draft saved."
    )
    return APIResponse(data=data, message=msg)


# ─── COLLECTIONS, REJECTED ATTEMPTS, AUDIT LOGS & EXPORT ──────────────────────

@router.get("/collections", response_model=APIResponse[list])
def list_collections(
    meal_type: str | None = Query(default=None),
    session_date: date | None = Query(default=None),
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    stmt = (
        select(MealCollection)
        .join(MealSession)
        .where(MealCollection.catering_id == catering_id)
        .order_by(MealCollection.collected_at.desc())
    )
    if meal_type and meal_type.upper() in MEAL_ORDER:
        stmt = stmt.where(MealCollection.meal_type == meal_type.upper())
    if session_date:
        stmt = stmt.where(MealSession.session_date == session_date)
    rows = db.scalars(stmt.limit(200)).all()

    data = [
        {
            "id": r.id,
            "student_id": r.student.student_id,
            "student_name": r.student.name,
            "department": r.student.department,
            "hostel_name": r.student.hostel_name,
            "food_category": r.food_category,
            "meal_type": r.meal_type,
            "meal_label": MEAL_LABELS.get(r.meal_type, r.meal_type),
            "session_date": str(r.session.session_date),
            "server_name": r.server.name if r.server else "Unknown",
            "collected_at": ensure_aware(r.collected_at).isoformat(),
        }
        for r in rows
    ]
    return APIResponse(data=data, message="Meal collections retrieved.")


@router.get("/collections/export")
def export_collections_csv(
    meal_type: str | None = Query(default=None),
    session_date: date | None = Query(default=None),
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    stmt = (
        select(MealCollection)
        .join(MealSession)
        .where(MealCollection.catering_id == catering_id)
        .order_by(MealCollection.collected_at.desc())
    )
    if meal_type and meal_type.upper() in MEAL_ORDER:
        stmt = stmt.where(MealCollection.meal_type == meal_type.upper())
    if session_date:
        stmt = stmt.where(MealSession.session_date == session_date)
    rows = db.scalars(stmt.limit(2000)).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Collection ID", "Date", "Meal", "Student ID", "Student Name", "Department", "Hostel", "Category", "Served By", "Collected At (IST)"])
    for r in rows:
        writer.writerow([
            r.id,
            str(r.session.session_date),
            MEAL_LABELS.get(r.meal_type, r.meal_type),
            r.student.student_id,
            r.student.name,
            r.student.department,
            r.student.hostel_name,
            r.food_category,
            r.server.name if r.server else "",
            ensure_aware(r.collected_at).strftime("%Y-%m-%d %H:%M:%S"),
        ])

    output.seek(0)
    filename = f"fastavel_meals_{session_date or today_kolkata()}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


def _build_rejected_rows(db: Session, catering_id: int, limit: int = 200) -> list[dict]:
    rows = db.scalars(
        select(RejectedScanAttempt)
        .where(RejectedScanAttempt.catering_id == catering_id)
        .order_by(RejectedScanAttempt.created_at.desc())
        .limit(limit)
    ).all()
    student_ids = {r.student_id for r in rows if r.student_id is not None}
    server_ids = {r.server_id for r in rows if r.server_id is not None}
    students_by_id = (
        {s.id: s for s in db.scalars(select(Student).where(Student.id.in_(student_ids))).all()}
        if student_ids
        else {}
    )
    servers_by_id = (
        {s.id: s for s in db.scalars(select(FoodServer).where(FoodServer.id.in_(server_ids))).all()}
        if server_ids
        else {}
    )

    result = []
    for r in rows:
        st = students_by_id.get(r.student_id) if r.student_id else None
        srv = servers_by_id.get(r.server_id) if r.server_id else None
        created_ist = ensure_aware(r.created_at)
        result.append(
            {
                "id": r.id,
                "reason": r.reason,
                "detail": r.detail,
                "meal_type": r.meal_type,
                "meal_label": MEAL_LABELS.get(r.meal_type, r.meal_type) if r.meal_type else "Unknown",
                "student_db_id": r.student_id,
                "student_id": st.student_id if st else "Unknown",
                "student_name": st.name if st else "Unknown Student",
                "server_id": r.server_id,
                "server_code": srv.server_code if srv else None,
                "server_name": srv.name if srv else "N/A",
                "ip_address": r.ip_address,
                "created_at": created_ist.isoformat(),
                "rejected_time_ist": created_ist.strftime("%Y-%m-%d %I:%M:%S %p IST"),
            }
        )
    return result


@router.get("/rejected-attempts", response_model=APIResponse[list])
def list_rejected_attempts(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = _build_rejected_rows(db, catering_id, limit=150)
    return APIResponse(data=data, message="Rejected attempts retrieved.")


@router.get("/rejected-attempts/export")
def export_rejected_attempts_csv(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    rows = _build_rejected_rows(db, catering_id, limit=2000)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Attempt ID", "Student ID", "Student Name", "Meal", "Reason", "Detail", "Server", "IP Address", "Rejected Time (IST)"])
    for r in rows:
        writer.writerow([
            r["id"],
            r["student_id"],
            r["student_name"],
            r["meal_label"],
            r["reason"],
            r["detail"],
            r["server_name"],
            r["ip_address"] or "",
            r["rejected_time_ist"],
        ])

    output.seek(0)
    filename = f"fastavel_rejected_report_{today_kolkata()}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/audit-logs", response_model=APIResponse[list])
def list_audit_logs(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.catering_id == catering_id)
        .order_by(AuditLog.created_at.desc())
        .limit(150)
    ).all()
    data = [
        {
            "id": r.id,
            "user_id": r.user_id,
            "action": r.action,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "ip_address": r.ip_address,
            "metadata": r.metadata_json,
            "created_at": ensure_aware(r.created_at).isoformat(),
        }
        for r in rows
    ]
    return APIResponse(data=data, message="Audit logs retrieved.")


@router.get("/meal-menus", response_model=APIResponse[list])
def list_date_meal_menus(
    meal_date: str | None = Query(default=None),
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = MealService.list_date_meal_menus(db, meal_date, catering_id=catering_id)
    return APIResponse(data=data, message="Meal menu entries retrieved.")


@router.post("/meal-menus", response_model=APIResponse[dict], status_code=status.HTTP_201_CREATED)
def create_date_meal_menu(
    req: DateMealMenuRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = MealService.create_date_meal_menu(
        db=db,
        meal_date_str=req.meal_date,
        meal_type=req.meal_type,
        veg_dish=req.veg_dish,
        non_veg_dish=req.non_veg_dish,
        description=req.description,
        admin_user_id=admin.id,
        catering_id=catering_id,
    )
    return APIResponse(data=data, message="Meal menu entry saved.")


@router.put("/meal-menus/{menu_id}", response_model=APIResponse[dict])
def update_date_meal_menu(
    menu_id: int,
    req: DateMealMenuRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = MealService.update_date_meal_menu(
        db=db,
        menu_id=menu_id,
        meal_date_str=req.meal_date,
        meal_type=req.meal_type,
        veg_dish=req.veg_dish,
        non_veg_dish=req.non_veg_dish,
        description=req.description,
        admin_user_id=admin.id,
        catering_id=catering_id,
    )
    return APIResponse(data=data, message="Meal menu entry updated.")


@router.delete("/meal-menus/{menu_id}", response_model=APIResponse[dict])
def delete_date_meal_menu(
    menu_id: int,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = MealService.delete_date_meal_menu(
        db=db, menu_id=menu_id, admin_user_id=admin.id, catering_id=catering_id
    )
    return APIResponse(data=data, message="Meal menu entry deleted.")


@router.post("/tokens/generate", response_model=APIResponse[dict])
def generate_meal_tokens(
    req: GenerateMealTokensRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = MealService.generate_tokens_for_date_meal(
        db=db,
        meal_date_str=req.meal_date,
        meal_type=req.meal_type,
        admin_user_id=admin.id,
        catering_id=catering_id,
    )
    return APIResponse(
        data=data,
        message=f"Generated {data['generated_count']} token(s) for {data['meal_label']} on {data['meal_date']}.",
    )


class CreatePhotoCollectionLinkRequest(BaseModel):
    class_name: str = Field(default="All Students", min_length=2, max_length=120)
    expires_in_days: int | None = Field(default=None, ge=1, le=365)
    example_roll_number: str | None = Field(default=None, min_length=2, max_length=40)
    example_email: str | None = Field(default=None, min_length=5, max_length=160)


class PendingPhotoImportRequest(BaseModel):
    pending_photo_ids: list[int] | None = None
    overwrite_existing: bool = False


class PendingPhotoBulkDeleteRequest(BaseModel):
    pending_photo_ids: list[int] = Field(..., min_length=1, max_length=1000)


@router.post("/photo-collection/links", response_model=APIResponse[dict])
def create_photo_collection_link(
    req: CreatePhotoCollectionLinkRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    data = PhotoCollectionService.create_link(
        db=db,
        admin=admin,
        class_name=req.class_name,
        expires_in_days=req.expires_in_days,
        example_roll_number=req.example_roll_number,
        example_email=req.example_email,
    )
    return APIResponse(data=data, message="Photo collection link generated.")


@router.get("/photo-collection/links", response_model=APIResponse[list[dict]])
def list_photo_collection_links(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    return APIResponse(
        data=PhotoCollectionService.list_links(db, catering_id=catering_id),
        message="Photo collection links loaded.",
    )


@router.patch("/photo-collection/links/{link_id}/toggle", response_model=APIResponse[dict])
def toggle_photo_collection_link(
    link_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    link = db.scalar(select(PhotoCollectionLink).where(PhotoCollectionLink.id == link_id))
    if not link:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Photo collection link not found."},
        )
    link.is_active = not link.is_active
    db.commit()
    db.refresh(link)
    return APIResponse(
        data={"id": link.id, "is_active": link.is_active},
        message=f"Link {'activated' if link.is_active else 'deactivated'}.",
    )


@router.get("/photo-collection/pending", response_model=APIResponse[list[dict]])
def list_pending_student_photos(
    status_filter: str = Query(default="PENDING", alias="status"),
    link_id: int | None = Query(default=None),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    data = PhotoCollectionService.list_pending_photos(db=db, status_filter=status_filter, link_id=link_id)
    return APIResponse(data=data, message="Pending student photos loaded.")


@router.delete("/photo-collection/pending/{photo_id}", response_model=APIResponse[dict])
def delete_pending_student_photo(
    photo_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    row = db.scalar(select(PendingStudentPhoto).where(PendingStudentPhoto.id == photo_id))
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Pending photo not found."},
        )
    db.delete(row)
    db.commit()
    return APIResponse(data={"id": photo_id}, message="Pending photo deleted.")


@router.post("/photo-collection/pending/bulk-delete", response_model=APIResponse[dict])
def bulk_delete_pending_student_photos(
    req: PendingPhotoBulkDeleteRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    res = db.execute(delete(PendingStudentPhoto).where(PendingStudentPhoto.id.in_(req.pending_photo_ids)))
    db.commit()
    return APIResponse(
        data={"deleted_count": int(res.rowcount or 0)},
        message=f"Deleted {int(res.rowcount or 0)} pending photo(s).",
    )


@router.post("/photo-collection/import/preview", response_model=APIResponse[dict])
def preview_pending_photo_import(
    req: PendingPhotoImportRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    data = PhotoCollectionService.preview_import(
        db=db, pending_photo_ids=req.pending_photo_ids, overwrite_existing=req.overwrite_existing
    )
    return APIResponse(data=data, message="Pending photo import preview ready.")


@router.post("/photo-collection/import/commit", response_model=APIResponse[dict])
def commit_pending_photo_import(
    req: PendingPhotoImportRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    data = PhotoCollectionService.commit_import(
        db=db,
        admin=admin,
        pending_photo_ids=req.pending_photo_ids,
        overwrite_existing=req.overwrite_existing,
    )
    return APIResponse(
        data=data,
        message=f"Imported {data['imported_count']} student photo(s).",
    )


class RegistrationOptionCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    sort_order: int = Field(default=0, ge=0, le=1000)


class RegistrationOptionUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    is_active: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=1000)


class RejectRegistrationRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class BulkApproveRegistrationsRequest(BaseModel):
    registration_ids: list[int] = Field(..., min_length=1, max_length=500)


def _get_option_model(kind: str):
    if kind == "departments":
        return DepartmentOption
    if kind == "years":
        return AcademicYearOption
    if kind == "hostels":
        return HostelOption
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": "INVALID_OPTION_KIND", "message": "Unknown option category."},
    )


@router.get("/registrations/options", response_model=APIResponse[dict])
def get_admin_registration_options(
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    return APIResponse(
        data=RegistrationService.get_admin_options(db, catering_id=catering_id),
        message="Registration options loaded.",
    )


@router.post("/registrations/options/{kind}", response_model=APIResponse[dict])
def create_registration_option(
    kind: str,
    req: RegistrationOptionCreateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    model = _get_option_model(kind)
    clean_name = " ".join(req.name.strip().split())
    existing = db.scalar(
        select(model).where(model.catering_id == catering_id, func.lower(model.name) == clean_name.lower())
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "DUPLICATE_OPTION", "message": f"'{clean_name}' already exists."},
        )
    if kind == "years":
        row = AcademicYearOption(catering_id=catering_id, name=clean_name, sort_order=req.sort_order, is_active=True)
    else:
        row = model(catering_id=catering_id, name=clean_name, is_active=True)
    db.add(row)
    db.commit()
    db.refresh(row)
    return APIResponse(
        data={"id": row.id, "name": row.name, "is_active": row.is_active},
        message=f"Added '{row.name}'.",
    )


@router.put("/registrations/options/{kind}/{option_id}", response_model=APIResponse[dict])
def update_registration_option(
    kind: str,
    option_id: int,
    req: RegistrationOptionUpdateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    model = _get_option_model(kind)
    row = db.scalar(select(model).where(model.id == option_id, model.catering_id == catering_id))
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Option not found."},
        )
    if req.name is not None:
        clean_name = " ".join(req.name.strip().split())
        dup = db.scalar(
            select(model).where(
                model.catering_id == catering_id,
                func.lower(model.name) == clean_name.lower(),
                model.id != option_id,
            )
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "DUPLICATE_OPTION", "message": f"'{clean_name}' already exists."},
            )
        row.name = clean_name
    if req.is_active is not None:
        row.is_active = req.is_active
    if kind == "years" and req.sort_order is not None:
        row.sort_order = req.sort_order
    db.commit()
    db.refresh(row)
    return APIResponse(
        data={"id": row.id, "name": row.name, "is_active": row.is_active},
        message="Option updated.",
    )


@router.delete("/registrations/options/{kind}/{option_id}", response_model=APIResponse[dict])
def delete_registration_option(
    kind: str,
    option_id: int,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    model = _get_option_model(kind)
    row = db.scalar(select(model).where(model.id == option_id, model.catering_id == catering_id))
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Option not found."},
        )
    db.delete(row)
    db.commit()
    return APIResponse(data={"id": option_id}, message="Option deleted.")


@router.get("/registrations", response_model=APIResponse[list[dict]])
def list_student_registrations(
    search: str | None = Query(default=None),
    department: str | None = Query(default=None),
    year: str | None = Query(default=None),
    status_filter: str | None = Query(default="ALL", alias="status"),
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    data = RegistrationService.list_registrations(
        db=db, search=search, department=department, year=year, status_filter=status_filter, catering_id=catering_id
    )
    return APIResponse(data=data, message="Student registrations loaded.")


@router.post("/registrations/{reg_id}/approve", response_model=APIResponse[dict])
def approve_student_registration(
    reg_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    data = RegistrationService.approve_registration(db=db, reg_id=reg_id, admin=admin)
    return APIResponse(data=data, message=f"Approved registration for {data['student_id']}.")


@router.post("/registrations/bulk-approve", response_model=APIResponse[dict])
def bulk_approve_student_registrations(
    req: BulkApproveRegistrationsRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    data = RegistrationService.bulk_approve_registrations(db=db, registration_ids=req.registration_ids, admin=admin)
    return APIResponse(
        data=data,
        message=f"Approved {data['approved_count']} registration(s); {data['conflict_count']} conflict(s).",
    )


@router.post("/registrations/{reg_id}/reject", response_model=APIResponse[dict])
def reject_student_registration(
    reg_id: int,
    req: RejectRegistrationRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    reg = db.scalar(
        select(PendingStudentRegistration).where(
            PendingStudentRegistration.id == reg_id,
            PendingStudentRegistration.catering_id == catering_id,
        )
    )
    if not reg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Registration not found."},
        )
    if reg.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "INVALID_STATE", "message": f"Registration is already {reg.status}."},
        )
    reg.status = "REJECTED"
    reg.rejection_reason = (req.reason or "").strip() or "Rejected by Admin"
    reg.reviewed_by_user_id = admin.id
    reg.reviewed_at = now_kolkata()
    db.commit()
    db.refresh(reg)
    AuditRepository.log(
        db=db,
        action="STUDENT_REGISTRATION_REJECTED",
        user_id=admin.id,
        entity_type="PendingStudentRegistration",
        entity_id=str(reg.id),
        metadata={"student_id": reg.student_id, "reason": reg.rejection_reason},
    )
    return APIResponse(
        data=RegistrationService._serialize_registration(reg),
        message=f"Rejected registration for {reg.student_id}.",
    )


@router.delete("/registrations/{reg_id}", response_model=APIResponse[dict])
def delete_student_registration(
    reg_id: int,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    reg = db.scalar(
        select(PendingStudentRegistration).where(
            PendingStudentRegistration.id == reg_id,
            PendingStudentRegistration.catering_id == catering_id,
        )
    )
    if not reg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Registration not found."},
        )
    db.delete(reg)
    db.commit()
    return APIResponse(data={"id": reg_id}, message="Registration deleted.")


class CateringProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    contact_email: str | None = Field(default=None, max_length=160)
    contact_phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=500)


@router.get("/catering-profile", response_model=APIResponse[dict])
def get_catering_profile(
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    cat = db.scalar(select(Catering).where(Catering.id == catering_id))
    if not cat:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Catering not found."})
    return APIResponse(
        data={
            "id": cat.id,
            "code": cat.code,
            "name": cat.name,
            "contact_email": cat.contact_email,
            "contact_phone": cat.contact_phone,
            "address": cat.address,
            "status": cat.status,
            "is_active": cat.is_active,
            "created_at": cat.created_at.isoformat() if cat.created_at else None,
            "updated_at": cat.updated_at.isoformat() if cat.updated_at else None,
        },
        message="Catering profile retrieved.",
    )


@router.put("/catering-profile", response_model=APIResponse[dict])
def update_catering_profile(
    req: CateringProfileUpdateRequest,
    admin: User = Depends(get_current_admin),
    catering_id: int = Depends(get_current_admin_catering_id),
    db: Session = Depends(get_db),
):
    cat = db.scalar(select(Catering).where(Catering.id == catering_id))
    if not cat:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Catering not found."})
    if req.name is not None:
        cat.name = req.name.strip()
    if req.contact_email is not None:
        cat.contact_email = req.contact_email.strip().lower()
    if req.contact_phone is not None:
        cat.contact_phone = req.contact_phone.strip()
    if req.address is not None:
        cat.address = req.address.strip()
    db.commit()
    db.refresh(cat)
    AuditRepository.log(
        db=db,
        action="CATERING_PROFILE_UPDATED",
        user_id=admin.id,
        entity_type="Catering",
        entity_id=str(cat.id),
        metadata={"name": cat.name},
    )
    return APIResponse(
        data={
            "id": cat.id,
            "code": cat.code,
            "name": cat.name,
            "contact_email": cat.contact_email,
            "contact_phone": cat.contact_phone,
            "address": cat.address,
            "status": cat.status,
            "is_active": cat.is_active,
            "created_at": cat.created_at.isoformat() if cat.created_at else None,
            "updated_at": cat.updated_at.isoformat() if cat.updated_at else None,
        },
        message="Catering profile updated.",
    )


