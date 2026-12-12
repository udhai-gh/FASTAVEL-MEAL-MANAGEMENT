import base64
import re
import secrets
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.photo_collection import PendingStudentPhoto, PhotoCollectionLink
from app.models.student import Student
from app.models.user import User
from app.repositories.audit_repo import AuditRepository
from app.utils.time_utils import ensure_aware, now_kolkata

MAX_PENDING_PHOTO_BYTES = 512 * 1024
ROLL_NUMBER_RE = re.compile(r"^[A-Za-z0-9_-]{2,40}$")


def _detect_jpg_or_png(raw: bytes) -> str | None:
    if len(raw) >= 3 and raw[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if len(raw) >= 8 and raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    return None


def _names_roughly_match(submitted_name: str, registered_name: str) -> bool:
    s_norm = " ".join(re.findall(r"[a-z0-9]+", submitted_name.lower()))
    r_norm = " ".join(re.findall(r"[a-z0-9]+", registered_name.lower()))
    if not s_norm or not r_norm:
        return False
    if s_norm == r_norm or s_norm in r_norm or r_norm in s_norm:
        return True
    s_tokens = {t for t in s_norm.split() if len(t) >= 2}
    r_tokens = {t for t in r_norm.split() if len(t) >= 2}
    return bool(s_tokens and r_tokens and (s_tokens & r_tokens))


class PhotoCollectionService:
    @staticmethod
    def get_active_link_or_raise(db: Session, token: str) -> PhotoCollectionLink:
        clean_tok = (token or "").strip()
        link = db.scalar(select(PhotoCollectionLink).where(PhotoCollectionLink.token == clean_tok))
        if not link:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "LINK_NOT_FOUND", "message": "Photo collection link not found."},
            )
        if not link.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "LINK_INACTIVE", "message": "This photo collection link has been deactivated by Admin."},
            )
        if link.expires_at is not None and ensure_aware(link.expires_at) < now_kolkata():
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail={"code": "LINK_EXPIRED", "message": "This photo collection link has expired."},
            )
        return link

    @staticmethod
    def create_link(
        db: Session,
        admin: User,
        class_name: str = "All Students",
        expires_in_days: int | None = None,
        example_roll_number: str | None = None,
        example_email: str | None = None,
    ) -> dict:
        clean_class = " ".join((class_name or "All Students").strip().split()) or "All Students"
        if len(clean_class) < 2 or len(clean_class) > 120:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "VALIDATION_ERROR", "message": "Class name must be 2–120 characters."},
            )

        clean_ex_roll = (example_roll_number or "").strip().upper()
        clean_ex_email = (example_email or "").strip().lower()
        if clean_ex_roll and not ROLL_NUMBER_RE.match(clean_ex_roll):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "VALIDATION_ERROR", "message": "Example Roll Number must be 2–40 alphanumeric characters."},
            )
        if clean_ex_email and ("@" not in clean_ex_email or "." not in clean_ex_email.split("@", 1)[1]):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "VALIDATION_ERROR", "message": "Please enter a valid Example College Email."},
            )

        # Reuse existing active non-expired link for this catering instead of creating duplicate links
        catering_id = admin.catering_id or 1
        now = now_kolkata()
        active_links = db.scalars(
            select(PhotoCollectionLink)
            .where(PhotoCollectionLink.catering_id == catering_id, PhotoCollectionLink.is_active.is_(True))
            .order_by(PhotoCollectionLink.created_at.desc())
        ).all()
        for existing in active_links:
            if existing.expires_at is None or ensure_aware(existing.expires_at) >= now:
                if clean_ex_roll:
                    existing.example_roll_number = clean_ex_roll
                if clean_ex_email:
                    existing.example_email = clean_ex_email
                if clean_ex_roll or clean_ex_email:
                    db.commit()
                    db.refresh(existing)
                ex_email = existing.example_email or "717825f255@kce.ac.in"
                ex_domain = "@" + ex_email.split("@", 1)[1] if "@" in ex_email else "@kce.ac.in"
                pending_cnt = int(
                    db.scalar(
                        select(func.count(PendingStudentPhoto.id)).where(
                            PendingStudentPhoto.collection_link_id == existing.id,
                            PendingStudentPhoto.status == "PENDING",
                        )
                    )
                    or 0
                )
                imported_cnt = int(
                    db.scalar(
                        select(func.count(PendingStudentPhoto.id)).where(
                            PendingStudentPhoto.collection_link_id == existing.id,
                            PendingStudentPhoto.status == "IMPORTED",
                        )
                    )
                    or 0
                )
                return {
                    "id": existing.id,
                    "token": existing.token,
                    "class_name": existing.class_name,
                    "example_roll_number": existing.example_roll_number or "717825F255",
                    "example_email": ex_email,
                    "email_domain": ex_domain,
                    "is_active": existing.is_active,
                    "expires_at": existing.expires_at.isoformat() if existing.expires_at else None,
                    "created_at": existing.created_at.isoformat(),
                    "pending_count": pending_cnt,
                    "imported_count": imported_cnt,
                    "reused": True,
                }

        expires_at = None
        if expires_in_days is not None:
            if expires_in_days < 1 or expires_in_days > 365:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail={"code": "VALIDATION_ERROR", "message": "Expiry days must be between 1 and 365."},
                )
            expires_at = now + timedelta(days=expires_in_days)

        final_ex_roll = clean_ex_roll or "717825F255"
        final_ex_email = clean_ex_email or "717825f255@kce.ac.in"
        final_domain = "@" + final_ex_email.split("@", 1)[1] if "@" in final_ex_email else "@kce.ac.in"
        link = PhotoCollectionLink(
            catering_id=catering_id,
            token=secrets.token_urlsafe(18),
            class_name=clean_class,
            example_roll_number=final_ex_roll,
            example_email=final_ex_email,
            is_active=True,
            expires_at=expires_at,
            created_by_user_id=admin.id,
        )
        db.add(link)
        db.commit()
        db.refresh(link)
        AuditRepository.log(
            db=db,
            action="PHOTO_COLLECTION_LINK_CREATED",
            user_id=admin.id,
            entity_type="PhotoCollectionLink",
            entity_id=str(link.id),
            metadata={"class_name": link.class_name, "example_roll_number": final_ex_roll, "example_email": final_ex_email},
        )
        return {
            "id": link.id,
            "token": link.token,
            "class_name": link.class_name,
            "example_roll_number": link.example_roll_number,
            "example_email": link.example_email,
            "email_domain": final_domain,
            "is_active": link.is_active,
            "expires_at": link.expires_at.isoformat() if link.expires_at else None,
            "created_at": link.created_at.isoformat(),
            "pending_count": 0,
            "imported_count": 0,
        }

    @staticmethod
    def list_links(db: Session, catering_id: int = 1) -> list[dict]:
        links = db.scalars(
            select(PhotoCollectionLink)
            .where(PhotoCollectionLink.catering_id == catering_id)
            .order_by(PhotoCollectionLink.created_at.desc())
        ).all()
        counts_rows = db.execute(
            select(
                PendingStudentPhoto.collection_link_id,
                PendingStudentPhoto.status,
                func.count(PendingStudentPhoto.id),
            ).group_by(PendingStudentPhoto.collection_link_id, PendingStudentPhoto.status)
        ).all()
        count_map: dict[tuple[int, str], int] = {(lid, st): int(cnt) for lid, st, cnt in counts_rows}
        return [
            {
                "id": link.id,
                "token": link.token,
                "class_name": link.class_name,
                "example_roll_number": link.example_roll_number or "717825F255",
                "example_email": link.example_email or "717825f255@kce.ac.in",
                "email_domain": (
                    "@" + (link.example_email or "717825f255@kce.ac.in").split("@", 1)[1]
                    if "@" in (link.example_email or "")
                    else "@kce.ac.in"
                ),
                "is_active": link.is_active,
                "expires_at": link.expires_at.isoformat() if link.expires_at else None,
                "created_at": link.created_at.isoformat(),
                "pending_count": count_map.get((link.id, "PENDING"), 0),
                "imported_count": count_map.get((link.id, "IMPORTED"), 0),
            }
            for link in links
        ]

    @staticmethod
    def submit_student_photo(
        db: Session,
        token: str,
        roll_number: str,
        student_name: str,
        photo_bytes: bytes,
        filename: str,
    ) -> dict:
        link = PhotoCollectionService.get_active_link_or_raise(db, token)
        clean_roll = (roll_number or "").strip().upper()
        clean_name = " ".join((student_name or "").strip().split())

        if not ROLL_NUMBER_RE.match(clean_roll):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_ROLL_NUMBER", "message": "Please enter a valid Student Roll Number."},
            )
        if len(clean_name) < 2 or len(clean_name) > 120:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_NAME", "message": "Student Name must be 2–120 characters."},
            )

        # Stage 1 validation: Roll Number must exist in student records of this catering
        student = db.scalar(
            select(Student).where(
                Student.catering_id == link.catering_id,
                func.upper(Student.student_id) == clean_roll,
            )
        )
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "code": "ROLL_NUMBER_NOT_FOUND",
                    "message": f"Roll Number '{clean_roll}' was not found in student records.",
                },
            )

        # Prevent duplicate pending submissions for the same Roll Number on this link
        existing_pending = db.scalar(
            select(PendingStudentPhoto).where(
                PendingStudentPhoto.collection_link_id == link.id,
                func.upper(PendingStudentPhoto.roll_number) == clean_roll,
                PendingStudentPhoto.status == "PENDING",
            )
        )
        if existing_pending:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "DUPLICATE_SUBMISSION",
                    "message": f"A photo for Roll Number '{clean_roll}' has already been submitted and is pending review.",
                },
            )

        safe_name = (filename or "photo.jpg").strip()
        ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else ""
        if ext not in {"jpg", "jpeg", "png"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_FILE_TYPE", "message": "Only JPG, JPEG, and PNG images are allowed."},
            )
        if not photo_bytes or len(photo_bytes) > MAX_PENDING_PHOTO_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail={"code": "FILE_TOO_LARGE", "message": "Photo must be non-empty and at most 512 KB."},
            )
        mime = _detect_jpg_or_png(photo_bytes)
        expected_mime = "image/png" if ext == "png" else "image/jpeg"
        if mime != expected_mime:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "INVALID_IMAGE_CONTENT", "message": "Uploaded file is not a valid JPG/JPEG/PNG image."},
            )

        data_url = f"data:{mime};base64,{base64.b64encode(photo_bytes).decode('ascii')}"
        pending = PendingStudentPhoto(
            catering_id=link.catering_id,
            collection_link_id=link.id,
            roll_number=clean_roll,
            submitted_name=clean_name,
            photo_data_url=data_url,
            original_filename=safe_name[:255],
            mime_type=mime,
            file_size_bytes=len(photo_bytes),
            status="PENDING",
        )
        db.add(pending)
        db.commit()
        db.refresh(pending)

        return {
            "id": pending.id,
            "roll_number": pending.roll_number,
            "submitted_name": pending.submitted_name,
            "class_name": link.class_name,
            "status": pending.status,
            "created_at": pending.created_at.isoformat(),
        }

    @staticmethod
    def list_pending_photos(db: Session, status_filter: str = "PENDING", link_id: int | None = None) -> list[dict]:
        q = (
            select(PendingStudentPhoto, PhotoCollectionLink.class_name)
            .join(PhotoCollectionLink, PendingStudentPhoto.collection_link_id == PhotoCollectionLink.id)
            .order_by(PendingStudentPhoto.created_at.desc(), PendingStudentPhoto.id.desc())
        )
        if status_filter and status_filter.upper() != "ALL":
            q = q.where(PendingStudentPhoto.status == status_filter.upper())
        if link_id is not None:
            q = q.where(PendingStudentPhoto.collection_link_id == link_id)
        rows = db.execute(q).all()

        students_by_sid = {
            s.student_id.strip().upper(): s
            for s in db.scalars(select(Student)).all()
            if s.student_id
        }
        seen_rolls: set[str] = set()
        result: list[dict] = []

        for p, class_name in rows:
            roll = p.roll_number.strip().upper()
            student = students_by_sid.get(roll)
            is_dup = p.status == "PENDING" and roll in seen_rolls
            if p.status == "PENDING":
                seen_rolls.add(roll)

            if is_dup:
                match_status = "DUPLICATE"
                registered_name = student.name if student else None
                has_existing_photo = bool(student and student.profile_photo_url)
                name_mismatch = False
            elif not student:
                match_status = "UNMATCHED"
                registered_name = None
                has_existing_photo = False
                name_mismatch = False
            else:
                registered_name = student.name
                has_existing_photo = bool(student.profile_photo_url)
                name_mismatch = not _names_roughly_match(p.submitted_name, student.name)
                match_status = "ALREADY_ASSIGNED" if has_existing_photo else "MATCHED"

            result.append(
                {
                    "id": p.id,
                    "collection_link_id": p.collection_link_id,
                    "class_name": class_name,
                    "roll_number": p.roll_number,
                    "submitted_name": p.submitted_name,
                    "photo_data_url": p.photo_data_url,
                    "original_filename": p.original_filename,
                    "mime_type": p.mime_type,
                    "file_size_bytes": p.file_size_bytes,
                    "status": p.status,
                    "created_at": p.created_at.isoformat(),
                    "imported_at": p.imported_at.isoformat() if p.imported_at else None,
                    "match_status": match_status,
                    "registered_name": registered_name,
                    "has_existing_photo": has_existing_photo,
                    "name_mismatch": name_mismatch,
                }
            )
        return result

    @staticmethod
    def _build_import_plan(
        db: Session,
        pending_photo_ids: list[int] | None,
        overwrite_existing: bool,
    ) -> dict:
        q = (
            select(PendingStudentPhoto, PhotoCollectionLink.class_name)
            .join(PhotoCollectionLink, PendingStudentPhoto.collection_link_id == PhotoCollectionLink.id)
            .where(PendingStudentPhoto.status == "PENDING")
            .order_by(PendingStudentPhoto.created_at.desc(), PendingStudentPhoto.id.desc())
        )
        if pending_photo_ids:
            q = q.where(PendingStudentPhoto.id.in_(pending_photo_ids))

        rows = db.execute(q).all()
        students_by_sid = {
            s.student_id.strip().upper(): s
            for s in db.scalars(select(Student)).all()
            if s.student_id
        }

        seen_rolls: set[str] = set()
        items: list[dict] = []
        matched_count = 0
        unmatched_count = 0
        duplicate_count = 0
        already_assigned_count = 0
        name_mismatch_count = 0

        for p, class_name in rows:
            roll = p.roll_number.strip().upper()
            student = students_by_sid.get(roll)
            is_duplicate = roll in seen_rolls
            seen_rolls.add(roll)

            if is_duplicate:
                duplicate_count += 1
                match_status = "DUPLICATE"
                can_import = False
                reason = f"Duplicate pending submission for Roll Number {roll}"
                registered_name = student.name if student else None
                has_existing_photo = bool(student and student.profile_photo_url)
                name_mismatch = False
            elif not student:
                unmatched_count += 1
                match_status = "UNMATCHED"
                can_import = False
                reason = f"No existing student found with Roll Number {roll}"
                registered_name = None
                has_existing_photo = False
                name_mismatch = False
            else:
                registered_name = student.name
                has_existing_photo = bool(student.profile_photo_url)
                name_mismatch = not _names_roughly_match(p.submitted_name, student.name)
                if name_mismatch:
                    name_mismatch_count += 1

                if has_existing_photo and not overwrite_existing:
                    already_assigned_count += 1
                    match_status = "ALREADY_ASSIGNED"
                    can_import = False
                    reason = "Student already has a profile photo (confirm overwrite to replace)"
                else:
                    matched_count += 1
                    match_status = "MATCHED"
                    can_import = True
                    reason = (
                        "Matched (Name differs from registered name — please verify)"
                        if name_mismatch
                        else "Matched by Roll Number"
                    )

            items.append(
                {
                    "pending_id": p.id,
                    "class_name": class_name,
                    "roll_number": roll,
                    "submitted_name": p.submitted_name,
                    "registered_name": registered_name,
                    "student_db_id": student.id if student else None,
                    "photo_data_url": p.photo_data_url,
                    "original_filename": p.original_filename,
                    "has_existing_photo": has_existing_photo,
                    "name_mismatch": name_mismatch,
                    "match_status": match_status,
                    "can_import": can_import,
                    "reason": reason,
                }
            )

        return {
            "total_selected": len(items),
            "matched_count": matched_count,
            "unmatched_count": unmatched_count,
            "duplicate_count": duplicate_count,
            "already_assigned_count": already_assigned_count,
            "name_mismatch_count": name_mismatch_count,
            "items": items,
        }

    @staticmethod
    def preview_import(db: Session, pending_photo_ids: list[int] | None, overwrite_existing: bool) -> dict:
        return PhotoCollectionService._build_import_plan(db, pending_photo_ids, overwrite_existing)

    @staticmethod
    def commit_import(
        db: Session,
        admin: User,
        pending_photo_ids: list[int] | None,
        overwrite_existing: bool,
    ) -> dict:
        plan = PhotoCollectionService._build_import_plan(db, pending_photo_ids, overwrite_existing)
        items = plan["items"]
        importable = [i for i in items if i["can_import"]]

        pending_by_id = {
            p.id: p
            for p in db.scalars(
                select(PendingStudentPhoto).where(
                    PendingStudentPhoto.id.in_([i["pending_id"] for i in importable])
                )
            ).all()
        } if importable else {}

        students_by_id = {
            s.id: s
            for s in db.scalars(
                select(Student).where(Student.id.in_([i["student_db_id"] for i in importable if i["student_db_id"]]))
            ).all()
        } if importable else {}

        now = now_kolkata()
        imported_items: list[dict] = []
        failed_items: list[dict] = []

        for item in importable:
            p = pending_by_id.get(item["pending_id"])
            st = students_by_id.get(item["student_db_id"])
            if not p or not st:
                failed_items.append(item)
                continue
            st.profile_photo_url = p.photo_data_url
            p.status = "IMPORTED"
            p.imported_at = now
            imported_items.append(item)

        db.commit()

        unmatched_items = [i for i in items if i["match_status"] == "UNMATCHED"]
        duplicate_items = [i for i in items if i["match_status"] == "DUPLICATE"]
        skipped_assigned_items = [i for i in items if i["match_status"] == "ALREADY_ASSIGNED"]

        AuditRepository.log(
            db=db,
            action="PENDING_PHOTOS_BULK_IMPORTED",
            user_id=admin.id,
            entity_type="Student",
            metadata={
                "imported_count": len(imported_items),
                "unmatched_count": len(unmatched_items),
                "skipped_already_assigned_count": len(skipped_assigned_items),
            },
        )

        return {
            "imported_count": len(imported_items),
            "failed_count": len(failed_items) + len(duplicate_items),
            "unmatched_count": len(unmatched_items),
            "skipped_already_assigned_count": len(skipped_assigned_items),
            "imported_items": imported_items,
            "failed_items": failed_items + duplicate_items,
            "unmatched_items": unmatched_items,
        }
