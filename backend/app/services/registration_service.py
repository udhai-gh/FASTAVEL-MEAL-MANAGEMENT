import base64
import re

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.registration import (
    AcademicYearOption,
    DepartmentOption,
    HostelOption,
    PendingStudentRegistration,
)
from app.models.student import AccountStatus, FoodCategory, Student
from app.models.user import User, UserRole
from app.repositories.audit_repo import AuditRepository
from app.services.photo_collection_service import (
    MAX_PENDING_PHOTO_BYTES,
    PhotoCollectionService,
    ROLL_NUMBER_RE,
    _detect_jpg_or_png,
)
from app.utils.time_utils import now_kolkata

EMAIL_FORMAT_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_food_pref(raw: str) -> str | None:
    norm = (raw or "").strip().upper().replace("-", "_").replace(" ", "_")
    if norm == FoodCategory.VEG.value:
        return FoodCategory.VEG.value
    if norm == FoodCategory.NON_VEG.value:
        return FoodCategory.NON_VEG.value
    return None


class RegistrationService:
    @staticmethod
    def ensure_default_options(db: Session, catering_id: int = 1) -> None:
        changed = False
        if (
            db.scalar(select(func.count(DepartmentOption.id)).where(DepartmentOption.catering_id == catering_id))
            or 0
        ) == 0:
            for name in [
                "Computer Science and Engineering",
                "Information Technology",
                "Electronics and Communication Engineering",
                "Electrical and Electronics Engineering",
                "Mechanical Engineering",
            ]:
                db.add(DepartmentOption(catering_id=catering_id, name=name, is_active=True))
            changed = True
        if (
            db.scalar(select(func.count(AcademicYearOption.id)).where(AcademicYearOption.catering_id == catering_id))
            or 0
        ) == 0:
            for idx, name in enumerate(["1st Year", "2nd Year", "3rd Year", "4th Year"], start=1):
                db.add(AcademicYearOption(catering_id=catering_id, name=name, sort_order=idx, is_active=True))
            changed = True
        if (
            db.scalar(select(func.count(HostelOption.id)).where(HostelOption.catering_id == catering_id))
            or 0
        ) == 0:
            for name in ["H BLOCK", "J BLOCK", "K BLOCK"]:
                db.add(HostelOption(catering_id=catering_id, name=name, is_active=True))
            changed = True
        if changed:
            db.commit()

    @staticmethod
    def get_public_options(db: Session, token: str) -> dict:
        link = PhotoCollectionService.get_active_link_or_raise(db, token)
        catering_id = link.catering_id
        RegistrationService.ensure_default_options(db, catering_id=catering_id)
        depts = db.scalars(
            select(DepartmentOption)
            .where(DepartmentOption.catering_id == catering_id, DepartmentOption.is_active.is_(True))
            .order_by(DepartmentOption.name.asc())
        ).all()
        years = db.scalars(
            select(AcademicYearOption)
            .where(AcademicYearOption.catering_id == catering_id, AcademicYearOption.is_active.is_(True))
            .order_by(AcademicYearOption.sort_order.asc(), AcademicYearOption.name.asc())
        ).all()
        hostels = db.scalars(
            select(HostelOption)
            .where(HostelOption.catering_id == catering_id, HostelOption.is_active.is_(True))
            .order_by(HostelOption.name.asc())
        ).all()
        ex_roll = getattr(link, "example_roll_number", None) or "717825F255"
        ex_email = getattr(link, "example_email", None) or "717825f255@kce.ac.in"
        ex_domain = "@" + ex_email.split("@", 1)[1] if "@" in ex_email else "@kce.ac.in"
        return {
            "is_active": True,
            "example_roll_number": ex_roll,
            "example_email": ex_email,
            "email_domain": ex_domain,
            "departments": [{"id": d.id, "name": d.name} for d in depts],
            "years": [{"id": y.id, "name": y.name} for y in years],
            "hostels": [{"id": h.id, "name": h.name} for h in hostels],
        }

    @staticmethod
    def get_admin_options(db: Session, catering_id: int = 1) -> dict:
        RegistrationService.ensure_default_options(db, catering_id=catering_id)
        depts = db.scalars(
            select(DepartmentOption)
            .where(DepartmentOption.catering_id == catering_id)
            .order_by(DepartmentOption.name.asc())
        ).all()
        years = db.scalars(
            select(AcademicYearOption)
            .where(AcademicYearOption.catering_id == catering_id)
            .order_by(AcademicYearOption.sort_order.asc(), AcademicYearOption.name.asc())
        ).all()
        hostels = db.scalars(
            select(HostelOption)
            .where(HostelOption.catering_id == catering_id)
            .order_by(HostelOption.name.asc())
        ).all()
        return {
            "departments": [{"id": d.id, "name": d.name, "is_active": d.is_active} for d in depts],
            "years": [
                {"id": y.id, "name": y.name, "sort_order": y.sort_order, "is_active": y.is_active} for y in years
            ],
            "hostels": [{"id": h.id, "name": h.name, "is_active": h.is_active} for h in hostels],
        }

    @staticmethod
    def submit_registration(
        db: Session,
        token: str,
        student_id: str,
        name: str,
        email: str,
        department: str,
        year: str,
        food_category: str,
        hostel_name: str,
        photo_bytes: bytes | None = None,
        filename: str | None = None,
    ) -> dict:
        link = PhotoCollectionService.get_active_link_or_raise(db, token)
        catering_id = link.catering_id
        RegistrationService.ensure_default_options(db, catering_id=catering_id)

        clean_sid = (student_id or "").strip().upper()
        clean_name = " ".join((name or "").strip().split())
        clean_email = (email or "").strip().lower()
        clean_dept = " ".join((department or "").strip().split())
        clean_year = " ".join((year or "").strip().split())
        clean_hostel = " ".join((hostel_name or "").strip().split())
        norm_food = _normalize_food_pref(food_category)

        if not ROLL_NUMBER_RE.match(clean_sid):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_STUDENT_ID", "message": "Please enter a valid Student ID."},
            )
        if len(clean_name) < 2 or len(clean_name) > 120:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_NAME", "message": "Student Name must be 2–120 characters."},
            )
        ex_email = getattr(link, "example_email", None) or "717825f255@kce.ac.in"
        email_domain = "@" + ex_email.split("@", 1)[1].lower() if "@" in ex_email else "@kce.ac.in"
        if not EMAIL_FORMAT_RE.match(clean_email) or not clean_email.endswith(email_domain):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_EMAIL", "message": f"College Email must be a valid {email_domain} address."},
            )
        if not norm_food:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_FOOD_PREFERENCE", "message": "Food Preference must be Veg or Non-Veg."},
            )

        # Validate active Department, Year, Hostel from DB
        dept_row = db.scalar(
            select(DepartmentOption).where(
                DepartmentOption.catering_id == catering_id,
                func.lower(DepartmentOption.name) == clean_dept.lower(),
                DepartmentOption.is_active.is_(True),
            )
        )
        if not dept_row:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_DEPARTMENT", "message": "Please select an active Department."},
            )
        year_row = db.scalar(
            select(AcademicYearOption).where(
                AcademicYearOption.catering_id == catering_id,
                func.lower(AcademicYearOption.name) == clean_year.lower(),
                AcademicYearOption.is_active.is_(True),
            )
        )
        if not year_row:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_YEAR", "message": "Please select an active Academic Year."},
            )
        hostel_row = db.scalar(
            select(HostelOption).where(
                HostelOption.catering_id == catering_id,
                func.lower(HostelOption.name) == clean_hostel.lower(),
                HostelOption.is_active.is_(True),
            )
        )
        if not hostel_row:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_HOSTEL", "message": "Please select an active Hostel Name."},
            )

        # Validate photo (JPG, JPEG, PNG <= 512 KB, compulsory)
        if not photo_bytes:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "VALIDATION_ERROR", "message": "Student Photo upload is required."},
            )
        safe_name = (filename or "photo.jpg").strip()[:255]
        ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else ""
        if ext not in {"jpg", "jpeg", "png"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_FILE_TYPE", "message": "Only JPG, JPEG, and PNG images are allowed."},
            )
        if len(photo_bytes) > MAX_PENDING_PHOTO_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail={"code": "FILE_TOO_LARGE", "message": "Photo must be at most 512 KB."},
            )
        mime = _detect_jpg_or_png(photo_bytes)
        expected_mime = "image/png" if ext == "png" else "image/jpeg"
        if mime != expected_mime:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_IMAGE_CONTENT", "message": "Uploaded file is not a valid JPG/JPEG/PNG image."},
            )
        data_url = f"data:{mime};base64,{base64.b64encode(photo_bytes).decode('ascii')}"
        file_size = len(photo_bytes)

        # Check against existing student/user records
        existing_student = db.scalar(select(Student).where(func.upper(Student.student_id) == clean_sid))
        existing_user = db.scalar(select(User).where(func.lower(User.username) == clean_sid.lower()))
        if existing_student or existing_user:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_STUDENT_ID",
                    "message": f"Student ID '{clean_sid}' is already registered.",
                },
            )
        existing_email = db.scalar(
            select(User).where(func.lower(User.email) == clean_email)
        ) or db.scalar(select(Student).where(func.lower(Student.email) == clean_email))
        if existing_email:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_EMAIL",
                    "message": f"College Email '{clean_email}' is already registered.",
                },
            )

        # Prevent duplicate pending registrations
        pending_dup = db.scalar(
            select(PendingStudentRegistration).where(
                PendingStudentRegistration.status == "PENDING",
                or_(
                    func.upper(PendingStudentRegistration.student_id) == clean_sid,
                    func.lower(PendingStudentRegistration.email) == clean_email,
                ),
            )
        )
        if pending_dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_PENDING_REGISTRATION",
                    "message": "A registration with this Student ID or College Email is already pending Admin approval.",
                },
            )

        reg = PendingStudentRegistration(
            catering_id=catering_id,
            collection_link_id=link.id,
            student_id=clean_sid,
            name=clean_name,
            email=clean_email,
            department=dept_row.name,
            year=year_row.name,
            food_category=norm_food,
            hostel_name=hostel_row.name,
            photo_data_url=data_url,
            original_filename=safe_name,
            mime_type=mime,
            file_size_bytes=file_size,
            status="PENDING",
        )
        db.add(reg)
        db.commit()
        db.refresh(reg)

        return {
            "id": reg.id,
            "student_id": reg.student_id,
            "name": reg.name,
            "email": reg.email,
            "department": reg.department,
            "year": reg.year,
            "food_category": reg.food_category,
            "hostel_name": reg.hostel_name,
            "status": reg.status,
            "created_at": reg.created_at.isoformat(),
        }

    @staticmethod
    def _serialize_registration(r: PendingStudentRegistration) -> dict:
        return {
            "id": r.id,
            "student_id": r.student_id,
            "name": r.name,
            "email": r.email,
            "department": r.department,
            "year": r.year,
            "food_category": r.food_category,
            "hostel_name": r.hostel_name,
            "photo_data_url": r.photo_data_url,
            "original_filename": r.original_filename,
            "status": r.status,
            "rejection_reason": r.rejection_reason,
            "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
            "created_at": r.created_at.isoformat(),
        }

    @staticmethod
    def list_registrations(
        db: Session,
        search: str | None = None,
        department: str | None = None,
        year: str | None = None,
        status_filter: str | None = None,
        catering_id: int = 1,
    ) -> list[dict]:
        q = (
            select(PendingStudentRegistration)
            .where(PendingStudentRegistration.catering_id == catering_id)
            .order_by(PendingStudentRegistration.created_at.desc(), PendingStudentRegistration.id.desc())
        )
        if status_filter and status_filter.upper() != "ALL":
            q = q.where(PendingStudentRegistration.status == status_filter.upper())
        if department:
            q = q.where(func.lower(PendingStudentRegistration.department) == department.strip().lower())
        if year:
            q = q.where(func.lower(PendingStudentRegistration.year) == year.strip().lower())
        if search and search.strip():
            term = f"%{search.strip().lower()}%"
            q = q.where(
                or_(
                    func.lower(PendingStudentRegistration.student_id).like(term),
                    func.lower(PendingStudentRegistration.name).like(term),
                    func.lower(PendingStudentRegistration.email).like(term),
                )
            )
        rows = db.scalars(q).all()
        return [RegistrationService._serialize_registration(r) for r in rows]

    @staticmethod
    def _approve_single_internal(db: Session, reg: PendingStudentRegistration, admin: User) -> tuple[bool, str | None]:
        if reg.status != "PENDING":
            return False, f"Registration {reg.student_id} is already {reg.status}."

        existing_sid = db.scalar(select(Student).where(func.upper(Student.student_id) == reg.student_id.upper()))
        existing_uname = db.scalar(select(User).where(func.lower(User.username) == reg.student_id.lower()))
        if existing_sid or existing_uname:
            return (
                False,
                f"Student ID '{reg.student_id}' already exists in students database. Existing account preserved; please review.",
            )

        existing_email = db.scalar(
            select(User).where(func.lower(User.email) == reg.email.lower())
        ) or db.scalar(select(Student).where(func.lower(Student.email) == reg.email.lower()))
        if existing_email:
            return (
                False,
                f"College Email '{reg.email}' already exists in students database. Existing account preserved; please review.",
            )

        pw_hash = hash_password(reg.student_id[-6:])
        catering_id = admin.catering_id or reg.catering_id
        user = User(
            catering_id=catering_id,
            username=reg.student_id,
            email=reg.email.lower(),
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
            student_id=reg.student_id,
            email=reg.email.lower(),
            password_hash=pw_hash,
            name=reg.name,
            department=reg.department,
            year=reg.year,
            hostel_name=reg.hostel_name,
            food_category=reg.food_category,
            profile_photo_url=reg.photo_data_url,
            first_login_completed=False,
            account_status=AccountStatus.ACTIVE.value,
            is_active=True,
        )
        db.add(student)
        reg.status = "APPROVED"
        reg.rejection_reason = None
        reg.reviewed_by_user_id = admin.id
        reg.reviewed_at = now_kolkata()
        return True, None

    @staticmethod
    def approve_registration(db: Session, reg_id: int, admin: User) -> dict:
        catering_id = admin.catering_id or 1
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
        ok, err_msg = RegistrationService._approve_single_internal(db, reg, admin)
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "REGISTRATION_CONFLICT", "message": err_msg or "Unable to approve registration."},
            )
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "DUPLICATE_ACCOUNT", "message": "Duplicate Student ID or email conflict."},
            ) from exc
        db.refresh(reg)
        AuditRepository.log(
            db=db,
            action="STUDENT_REGISTRATION_APPROVED",
            user_id=admin.id,
            entity_type="PendingStudentRegistration",
            entity_id=str(reg.id),
            metadata={"student_id": reg.student_id},
        )
        return RegistrationService._serialize_registration(reg)

    @staticmethod
    def bulk_approve_registrations(db: Session, registration_ids: list[int], admin: User) -> dict:
        catering_id = admin.catering_id or 1
        regs = db.scalars(
            select(PendingStudentRegistration)
            .where(
                PendingStudentRegistration.catering_id == catering_id,
                PendingStudentRegistration.id.in_(registration_ids),
            )
            .order_by(PendingStudentRegistration.id.asc())
        ).all()
        approved_ids: list[int] = []
        conflicts: list[dict] = []

        for reg in regs:
            ok, err_msg = RegistrationService._approve_single_internal(db, reg, admin)
            if ok:
                approved_ids.append(reg.id)
            else:
                conflicts.append({"id": reg.id, "student_id": reg.student_id, "reason": err_msg})

        db.commit()
        if approved_ids:
            AuditRepository.log(
                db=db,
                action="STUDENT_REGISTRATIONS_BULK_APPROVED",
                user_id=admin.id,
                entity_type="PendingStudentRegistration",
                metadata={"approved_count": len(approved_ids), "conflict_count": len(conflicts)},
            )
        return {
            "approved_count": len(approved_ids),
            "conflict_count": len(conflicts),
            "approved_ids": approved_ids,
            "conflicts": conflicts,
        }
