import base64
import csv
import io
import re
import zipfile
from dataclasses import dataclass

from fastapi import HTTPException, status
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.audit import RejectedScanAttempt
from app.models.auth_otp import OTPVerification
from app.models.meal import MealCollection, MealToken, MealTransaction
from app.models.server import FoodServer
from app.models.student import AccountStatus, FoodCategory, Student
from app.models.user import User, UserRole
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.utils.time_utils import ensure_aware

TEMPLATE_COLUMNS = ["Student ID", "Name", "Department", "Hostel", "Food Category", "Photo"]
STUDENT_DELETE_TEMPLATE_COLUMNS = ["Student ID"]
SERVER_TEMPLATE_COLUMNS = ["Server ID", "Name", "Email", "Counter"]
SERVER_DELETE_TEMPLATE_COLUMNS = ["Server ID"]

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_IMPORT_ROWS = 15000
PREVIEW_ROW_LIMIT = 500
COMMIT_BATCH_SIZE = 500
DEFAULT_BULK_STUDENT_PASSWORD = "Last 6 characters of Student ID (e.g. 25F201)"
DEFAULT_BULK_SERVER_PASSWORD = "Server@1234"

ID_CODE_PATTERN = re.compile(r"^[A-Za-z0-9_-]{2,40}$")
EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

STUDENT_HEADER_ALIASES = {
    "student id": "student_id",
    "student_id": "student_id",
    "studentid": "student_id",
    "roll no": "student_id",
    "roll number": "student_id",
    "name": "name",
    "student name": "name",
    "full name": "name",
    "email": "email",
    "email address": "email",
    "mail": "email",
    "department": "department",
    "dept": "department",
    "hostel": "hostel_name",
    "hostel name": "hostel_name",
    "hostel_name": "hostel_name",
    "food category": "food_category",
    "food_category": "food_category",
    "category": "food_category",
    "photo": "photo",
    "image": "photo",
    "profile photo": "photo",
}

STUDENT_DELETE_HEADER_ALIASES = {
    "student id": "student_id",
    "student_id": "student_id",
    "studentid": "student_id",
    "roll no": "student_id",
    "roll number": "student_id",
}

SERVER_HEADER_ALIASES = {
    "server id": "server_code",
    "server_id": "server_code",
    "serverid": "server_code",
    "server code": "server_code",
    "server_code": "server_code",
    "username": "server_code",
    "name": "name",
    "server name": "name",
    "full name": "name",
    "email": "email",
    "email address": "email",
    "counter": "counter_name",
    "counter name": "counter_name",
    "counter_name": "counter_name",
}

SERVER_DELETE_HEADER_ALIASES = {
    "server id": "server_code",
    "server_id": "server_code",
    "serverid": "server_code",
    "server code": "server_code",
    "server_code": "server_code",
    "username": "server_code",
}


def _clean_space(val: object) -> str:
    if val is None:
        return ""
    return " ".join(str(val).strip().split())


def _normalize_food_category(raw: str) -> str | None:
    norm = raw.strip().upper().replace("-", "_").replace(" ", "_")
    if norm == FoodCategory.VEG.value:
        return FoodCategory.VEG.value
    if norm == FoodCategory.NON_VEG.value:
        return FoodCategory.NON_VEG.value
    return None


def _build_styled_workbook(
    sheet_title: str,
    headers: list[str],
    widths: list[int],
    rows: list[list[object]],
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title

    header_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    header_font = Font(color="34D399", bold=True, size=11)

    ws.append(headers)
    for col_idx, width in enumerate(widths, start=1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")
        ws.column_dimensions[chr(64 + col_idx)].width = width
    ws.row_dimensions[1].height = 24

    for row_vals in rows:
        ws.append(row_vals)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def purge_student_records(db: Session, student: Student) -> None:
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


def purge_server_records(db: Session, server: FoodServer) -> None:
    """Permanently remove a food server while nulling non-collection references safely."""
    user_id = server.user_id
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


def _read_spreadsheet_rows(
    file_bytes: bytes,
    filename: str,
    header_aliases: dict[str, str],
    required_keys: set[str],
    readable_names: dict[str, str],
    expected_columns: list[str],
    optional_keys: set[str] | None = None,
) -> list[tuple[int, dict[str, str]]]:
    if len(file_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_FILE", "message": "Uploaded file is empty."},
        )
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "FILE_TOO_LARGE", "message": "File exceeds the 10 MB upload limit."},
        )

    lower_name = (filename or "").strip().lower()
    if lower_name.endswith(".csv"):
        text: str | None = None
        for enc in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                text = file_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_ENCODING", "message": "Unable to decode CSV file text."},
            )
        raw_rows_iter: list[list[object]] = [list(r) for r in csv.reader(io.StringIO(text))]
    elif lower_name.endswith(".xlsx"):
        try:
            wb = load_workbook(io.BytesIO(file_bytes), read_only=True, data_only=True)
            ws = wb.active
            raw_rows_iter = [list(r) for r in ws.iter_rows(values_only=True)]
            wb.close()
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_XLSX", "message": "Unable to read .xlsx spreadsheet file."},
            ) from exc
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "UNSUPPORTED_FILE", "message": "Only .xlsx and .csv files are supported."},
        )

    if not raw_rows_iter:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_FILE", "message": "No header row found in the uploaded file."},
        )

    header_row = raw_rows_iter[0]
    col_map: dict[int, str] = {}
    for idx, raw_header in enumerate(header_row):
        normalized = " ".join(str(raw_header or "").strip().lower().split())
        mapped = header_aliases.get(normalized)
        if mapped and mapped not in col_map.values():
            col_map[idx] = mapped

    missing = required_keys - set(col_map.values())
    if missing:
        missing_names = ", ".join(readable_names[k] for k in sorted(missing))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "MISSING_COLUMNS",
                "message": f"Missing required column(s): {missing_names}. Expected columns: {', '.join(expected_columns)}.",
            },
        )

    all_keys = required_keys | (optional_keys or set())
    parsed: list[tuple[int, dict[str, str]]] = []
    for row_num, values in enumerate(raw_rows_iter[1:], start=2):
        row_dict = {key: "" for key in all_keys}
        has_any_value = False
        for col_idx, field_key in col_map.items():
            val = _clean_space(values[col_idx]) if col_idx < len(values) else ""
            if val:
                has_any_value = True
            row_dict[field_key] = val

        if not has_any_value:
            continue

        parsed.append((row_num, row_dict))
        if len(parsed) > MAX_IMPORT_ROWS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "TOO_MANY_ROWS",
                    "message": f"File exceeds the maximum limit of {MAX_IMPORT_ROWS} rows per upload.",
                },
            )

    if not parsed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "NO_DATA_ROWS", "message": "The uploaded file contains no data rows."},
        )
    return parsed


MAX_IMPORT_PHOTO_BYTES = 512 * 1024
MAX_ZIP_UPLOAD_BYTES = 25 * 1024 * 1024


def _detect_image_mime(raw: bytes) -> str | None:
    if len(raw) >= 3 and raw[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if len(raw) >= 8 and raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    return None


def _extract_zip_photos(zip_bytes: bytes | None) -> tuple[dict[str, dict[str, str]], list[str]]:
    """Extract JPG/JPEG/PNG photos from a ZIP archive keyed by uppercase Student ID stem."""
    if not zip_bytes:
        return {}, []
    if len(zip_bytes) > MAX_ZIP_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={"code": "ZIP_TOO_LARGE", "message": "Photo ZIP file exceeds the 25 MB limit."},
        )
    photos: dict[str, dict[str, str]] = {}
    invalid_files: list[str] = []
    try:
        with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                norm_name = info.filename.replace("\\", "/")
                if norm_name.startswith("__MACOSX/") or "/__MACOSX/" in norm_name:
                    continue
                basename = norm_name.rsplit("/", 1)[-1].strip()
                if not basename or basename.startswith("."):
                    continue
                if "." not in basename:
                    invalid_files.append(basename)
                    continue
                stem_raw, ext = basename.rsplit(".", 1)
                ext_lower = ext.lower()
                if ext_lower not in {"jpg", "jpeg", "png"}:
                    invalid_files.append(basename)
                    continue
                stem = stem_raw.strip().upper()
                if not stem:
                    invalid_files.append(basename)
                    continue
                raw = zf.read(info)
                if not raw or len(raw) > MAX_IMPORT_PHOTO_BYTES:
                    invalid_files.append(f"{basename} (>512 KB)" if len(raw) > MAX_IMPORT_PHOTO_BYTES else basename)
                    continue
                mime = _detect_image_mime(raw)
                expected_mime = "image/png" if ext_lower == "png" else "image/jpeg"
                if mime != expected_mime:
                    invalid_files.append(basename)
                    continue
                photos[stem] = {
                    "data_url": f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}",
                    "filename": basename,
                }
    except zipfile.BadZipFile as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_ZIP", "message": "Uploaded photo archive is not a valid ZIP file."},
        ) from exc
    return photos, invalid_files


def _extract_xlsx_row_photos(file_bytes: bytes) -> dict[int, str]:
    """Extract embedded images from an .xlsx worksheet keyed by 1-based Excel row number."""
    photos: dict[int, str] = {}
    try:
        wb = load_workbook(io.BytesIO(file_bytes), read_only=False, data_only=True)
        ws = wb.active
        for img in getattr(ws, "_images", []):
            anchor = getattr(img, "anchor", None)
            anchor_from = getattr(anchor, "_from", None)
            row_idx = getattr(anchor_from, "row", None)
            if row_idx is None:
                continue
            row_num = int(row_idx) + 1
            raw = img._data()
            if not raw or len(raw) > MAX_IMPORT_PHOTO_BYTES:
                continue
            mime = _detect_image_mime(raw)
            if not mime:
                continue
            photos[row_num] = f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"
        wb.close()
    except Exception:
        return {}
    return photos


@dataclass
class ValidatedStudentRow:
    row_number: int
    student_id: str
    name: str
    department: str
    hostel_name: str
    food_category: str
    email: str
    status: str  # "valid" | "invalid" | "duplicate"
    reason: str | None = None
    profile_photo_url: str | None = None
    photo_status: str = "missing"  # "matched" | "missing"
    photo_filename: str | None = None
    action: str = "create"  # "create" | "update" | "skip"

    def to_dict(self) -> dict:
        return {
            "row_number": self.row_number,
            "student_id": self.student_id,
            "name": self.name,
            "department": self.department,
            "hostel_name": self.hostel_name,
            "food_category": self.food_category,
            "email": self.email,
            "status": self.status,
            "reason": self.reason,
            "profile_photo_url": self.profile_photo_url,
            "photo_status": self.photo_status,
            "photo_filename": self.photo_filename,
            "action": self.action,
        }


@dataclass
class ValidatedServerRow:
    row_number: int
    server_code: str
    name: str
    email: str
    counter_name: str
    status: str  # "valid" | "invalid" | "duplicate"
    reason: str | None = None

    def to_dict(self) -> dict:
        return {
            "row_number": self.row_number,
            "server_code": self.server_code,
            "name": self.name,
            "email": self.email,
            "counter_name": self.counter_name,
            "status": self.status,
            "reason": self.reason,
        }


class BulkImportService:
    @staticmethod
    def build_excel_template(include_email_format: bool = False) -> bytes:
        if include_email_format:
            return _build_styled_workbook(
                sheet_title="Students",
                headers=["Student ID", "Full Name", "Email", "Department", "Hostel Name", "Food Category"],
                widths=[18, 24, 28, 22, 22, 18],
                rows=[
                    ["717825F253", "Sundar R", "717825f253@kce.ac.in", "IT", "H BLOCK", "NON-VEG"],
                    ["717825F254", "Priya K", "717825f254@kce.ac.in", "CSE", "Emerald Hostel", "VEG"],
                ],
            )
        return _build_styled_workbook(
            sheet_title="Students",
            headers=TEMPLATE_COLUMNS,
            widths=[18, 26, 22, 22, 18, 26],
            rows=[
                ["717825F253", "Sundar R", "IT", "H BLOCK", "NON-VEG", ""],
                ["717825F254", "Priya K", "CSE", "Emerald Hostel", "VEG", ""],
            ],
        )

    @staticmethod
    def build_student_delete_template() -> bytes:
        return _build_styled_workbook(
            sheet_title="DeleteStudents",
            headers=STUDENT_DELETE_TEMPLATE_COLUMNS,
            widths=[22],
            rows=[["717825F253"]],
        )

    @staticmethod
    def export_students_excel(db: Session) -> bytes:
        students = db.scalars(select(Student).order_by(Student.student_id.asc())).all()
        rows = [
            [
                s.student_id,
                s.name,
                s.email,
                s.department,
                s.hostel_name,
                s.food_category,
                s.account_status,
                "Yes" if s.first_login_completed else "No",
                ensure_aware(s.created_at).strftime("%Y-%m-%d %H:%M IST"),
            ]
            for s in students
        ]
        return _build_styled_workbook(
            sheet_title="Students Export",
            headers=[
                "Student ID",
                "Name",
                "Email",
                "Department",
                "Hostel",
                "Food Category",
                "Account Status",
                "First Login Completed",
                "Created At",
            ],
            widths=[16, 24, 28, 20, 20, 16, 16, 22, 22],
            rows=rows,
        )

    @staticmethod
    def parse_and_validate(
        db: Session,
        file_bytes: bytes,
        filename: str,
        zip_bytes: bytes | None = None,
        overwrite_existing: bool = False,
    ) -> dict:
        raw_rows = _read_spreadsheet_rows(
            file_bytes=file_bytes,
            filename=filename,
            header_aliases=STUDENT_HEADER_ALIASES,
            required_keys={"student_id", "name", "department", "hostel_name", "food_category"},
            optional_keys={"photo", "email"},
            readable_names={
                "student_id": "Student ID",
                "name": "Name",
                "department": "Department",
                "hostel_name": "Hostel",
                "food_category": "Food Category",
            },
            expected_columns=TEMPLATE_COLUMNS,
        )
        embedded_photos = (
            _extract_xlsx_row_photos(file_bytes) if (filename or "").strip().lower().endswith(".xlsx") else {}
        )
        zip_photos, invalid_photo_files = _extract_zip_photos(zip_bytes)

        existing_students_by_sid = {
            s.student_id.strip().upper(): s
            for s in db.scalars(select(Student)).all()
            if s.student_id
        }
        db_usernames = {u.strip().lower() for u in db.scalars(select(User.username)).all() if u}
        db_email_to_user_id = {
            u.email.strip().lower(): u.id
            for u in db.scalars(select(User)).all()
            if u.email
        }

        seen_ids: set[str] = set()
        seen_emails: set[str] = set()
        matched_zip_sids: set[str] = set()

        validated_rows: list[ValidatedStudentRow] = []
        valid_count = 0
        invalid_count = 0
        duplicate_count = 0

        for row_num, raw in raw_rows:
            sid_raw = raw["student_id"].strip()
            sid = sid_raw.upper()
            name = raw["name"]
            dept = raw["department"]
            hostel = raw["hostel_name"]
            raw_cat = raw["food_category"]
            norm_cat = _normalize_food_category(raw_cat) if raw_cat else None
            raw_email = raw.get("email", "").strip()

            zip_hit = zip_photos.get(sid) if sid else None
            if zip_hit:
                matched_zip_sids.add(sid)

            row_photo = zip_hit["data_url"] if zip_hit else embedded_photos.get(row_num)
            photo_filename = zip_hit["filename"] if zip_hit else None
            if not row_photo:
                photo_cell = raw.get("photo", "").strip()
                if photo_cell.startswith("data:image/") and ";base64," in photo_cell:
                    try:
                        b64_part = photo_cell.split(";base64,", 1)[1]
                        decoded = base64.b64decode(b64_part, validate=True)
                        if 0 < len(decoded) <= MAX_IMPORT_PHOTO_BYTES and _detect_image_mime(decoded):
                            row_photo = photo_cell
                    except Exception:
                        row_photo = None

            photo_status = "matched" if row_photo else "missing"

            errors: list[str] = []
            if not sid_raw:
                errors.append("Student ID is required")
            elif not ID_CODE_PATTERN.match(sid_raw):
                errors.append("Student ID must be 2–40 characters (letters, digits, '-' or '_')")

            if raw_email:
                if not EMAIL_REGEX.match(raw_email):
                    errors.append(f"Invalid email '{raw_email}'")
                    generated_email = raw_email
                else:
                    generated_email = raw_email.lower()
            else:
                generated_email = (
                    UserRepository.format_student_email(sid) if sid and ID_CODE_PATTERN.match(sid) else ""
                )

            if not name or len(name) < 2 or len(name) > 120:
                errors.append("Name is required (2–120 chars)")
            if not dept or len(dept) < 1 or len(dept) > 100:
                errors.append("Department is required (1–100 chars)")
            if not hostel or len(hostel) < 1 or len(hostel) > 100:
                errors.append("Hostel is required (1–100 chars)")
            if not raw_cat:
                errors.append("Food Category is required (VEG or NON-VEG)")
            elif not norm_cat:
                errors.append(f"Invalid Food Category '{raw_cat}' (allowed: VEG, NON-VEG)")

            if errors:
                invalid_count += 1
                validated_rows.append(
                    ValidatedStudentRow(
                        row_number=row_num,
                        student_id=sid or sid_raw,
                        name=name,
                        department=dept,
                        hostel_name=hostel,
                        food_category=raw_cat,
                        email=generated_email,
                        status="invalid",
                        reason="; ".join(errors),
                        profile_photo_url=row_photo,
                        photo_status=photo_status,
                        photo_filename=photo_filename,
                        action="skip",
                    )
                )
                continue

            dup_reason: str | None = None
            row_action = "create"
            sid_lower = sid.lower()
            email_lower = generated_email.lower()
            existing_student = existing_students_by_sid.get(sid)

            if sid_lower in seen_ids:
                dup_reason = f"Duplicate Student ID '{sid}' repeated in uploaded file"
            elif email_lower in seen_emails:
                dup_reason = f"Duplicate email '{generated_email}' repeated in uploaded file"
            elif existing_student is not None:
                if not overwrite_existing:
                    dup_reason = f"Duplicate Student ID '{sid}' already exists in database"
                else:
                    owner_uid = db_email_to_user_id.get(email_lower)
                    if owner_uid is not None and owner_uid != existing_student.user_id:
                        dup_reason = f"Duplicate email '{generated_email}' already belongs to another account"
                    else:
                        row_action = "update"
            elif sid_lower in db_usernames:
                dup_reason = f"Duplicate Student ID '{sid}' already exists in database"
            elif email_lower in db_email_to_user_id:
                dup_reason = f"Duplicate email '{generated_email}' already exists in database"

            if dup_reason:
                duplicate_count += 1
                validated_rows.append(
                    ValidatedStudentRow(
                        row_number=row_num,
                        student_id=sid,
                        name=name,
                        department=dept,
                        hostel_name=hostel,
                        food_category=norm_cat or raw_cat,
                        email=generated_email,
                        status="duplicate",
                        reason=dup_reason,
                        profile_photo_url=row_photo,
                        photo_status=photo_status,
                        photo_filename=photo_filename,
                        action="skip",
                    )
                )
                continue

            seen_ids.add(sid_lower)
            seen_emails.add(email_lower)
            valid_count += 1
            validated_rows.append(
                ValidatedStudentRow(
                    row_number=row_num,
                    student_id=sid,
                    name=name,
                    department=dept,
                    hostel_name=hostel,
                    food_category=norm_cat or FoodCategory.VEG.value,
                    email=generated_email,
                    status="valid",
                    reason="Will update existing student (explicitly confirmed)" if row_action == "update" else None,
                    profile_photo_url=row_photo,
                    photo_status=photo_status,
                    photo_filename=photo_filename,
                    action=row_action,
                )
            )

        unmatched_photos = [
            info["filename"] for stem, info in zip_photos.items() if stem not in matched_zip_sids
        ]
        matched_photo_count = sum(1 for r in validated_rows if r.status == "valid" and r.photo_status == "matched")
        missing_photo_count = sum(1 for r in validated_rows if r.status == "valid" and r.photo_status == "missing")

        return {
            "filename": filename,
            "total_rows": len(validated_rows),
            "valid_count": valid_count,
            "invalid_count": invalid_count,
            "duplicate_count": duplicate_count,
            "skipped_count": invalid_count + duplicate_count,
            "matched_photo_count": matched_photo_count,
            "missing_photo_count": missing_photo_count,
            "unmatched_photos": unmatched_photos,
            "invalid_photo_files": invalid_photo_files,
            "validated_rows": validated_rows,
        }

    @staticmethod
    def build_preview_response(
        db: Session,
        file_bytes: bytes,
        filename: str,
        zip_bytes: bytes | None = None,
        overwrite_existing: bool = False,
    ) -> dict:
        result = BulkImportService.parse_and_validate(
            db, file_bytes, filename, zip_bytes=zip_bytes, overwrite_existing=overwrite_existing
        )
        all_rows: list[ValidatedStudentRow] = result["validated_rows"]
        return {
            "filename": result["filename"],
            "total_rows": result["total_rows"],
            "valid_count": result["valid_count"],
            "invalid_count": result["invalid_count"],
            "duplicate_count": result["duplicate_count"],
            "skipped_count": result["skipped_count"],
            "matched_photo_count": result["matched_photo_count"],
            "missing_photo_count": result["missing_photo_count"],
            "unmatched_photos": result["unmatched_photos"],
            "invalid_photo_files": result["invalid_photo_files"],
            "preview_truncated": len(all_rows) > PREVIEW_ROW_LIMIT,
            "preview_limit": PREVIEW_ROW_LIMIT,
            "preview_rows": [r.to_dict() for r in all_rows[:PREVIEW_ROW_LIMIT]],
            "rejected_rows": [r.to_dict() for r in all_rows if r.status != "valid"][:PREVIEW_ROW_LIMIT],
        }

    @staticmethod
    def commit_import(
        db: Session,
        file_bytes: bytes,
        filename: str,
        admin_user: User,
        zip_bytes: bytes | None = None,
        overwrite_existing: bool = False,
    ) -> dict:
        result = BulkImportService.parse_and_validate(
            db, file_bytes, filename, zip_bytes=zip_bytes, overwrite_existing=overwrite_existing
        )
        all_rows: list[ValidatedStudentRow] = result["validated_rows"]
        valid_rows = [r for r in all_rows if r.status == "valid"]
        create_rows = [r for r in valid_rows if r.action == "create"]
        update_rows = [r for r in valid_rows if r.action == "update"]
        skipped_rows = [r.to_dict() for r in all_rows if r.status != "valid"]

        if not valid_rows:
            return {
                "filename": result["filename"],
                "total_rows": result["total_rows"],
                "imported_count": 0,
                "updated_count": 0,
                "valid_count": 0,
                "invalid_count": result["invalid_count"],
                "duplicate_count": result["duplicate_count"],
                "skipped_count": len(skipped_rows),
                "matched_photo_count": result["matched_photo_count"],
                "missing_photo_count": result["missing_photo_count"],
                "unmatched_photos": result["unmatched_photos"],
                "invalid_photo_files": result["invalid_photo_files"],
                "default_password": DEFAULT_BULK_STUDENT_PASSWORD,
                "skipped_rows": skipped_rows,
            }

        catering_id = admin_user.catering_id or 1
        try:
            for offset in range(0, len(create_rows), COMMIT_BATCH_SIZE):
                chunk = create_rows[offset : offset + COMMIT_BATCH_SIZE]
                chunk_users: list[tuple[ValidatedStudentRow, User, str]] = []
                for row in chunk:
                    row_pw_hash = hash_password(row.student_id[-6:])
                    user = User(
                        catering_id=catering_id,
                        username=row.student_id,
                        email=row.email,
                        password_hash=row_pw_hash,
                        role=UserRole.STUDENT.value,
                        account_status=AccountStatus.ACTIVE.value,
                        first_login_completed=False,
                        is_active=True,
                    )
                    db.add(user)
                    chunk_users.append((row, user, row_pw_hash))

                db.flush()

                students_batch = [
                    Student(
                        catering_id=catering_id,
                        user_id=user.id,
                        student_id=row.student_id,
                        email=user.email,
                        password_hash=row_pw_hash,
                        name=row.name,
                        department=row.department,
                        hostel_name=row.hostel_name,
                        food_category=row.food_category,
                        profile_photo_url=row.profile_photo_url,
                        first_login_completed=False,
                        account_status=AccountStatus.ACTIVE.value,
                        is_active=True,
                    )
                    for row, user, row_pw_hash in chunk_users
                ]
                db.add_all(students_batch)

            if update_rows:
                existing_map = {
                    s.student_id.strip().upper(): s
                    for s in db.scalars(
                        select(Student).where(Student.student_id.in_([r.student_id for r in update_rows]))
                    ).all()
                }
                for row in update_rows:
                    st = existing_map.get(row.student_id)
                    if not st:
                        continue
                    st.name = row.name
                    st.email = row.email
                    st.user.email = row.email
                    st.department = row.department
                    st.hostel_name = row.hostel_name
                    st.food_category = row.food_category
                    if row.profile_photo_url:
                        st.profile_photo_url = row.profile_photo_url

            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "BULK_IMPORT_CONFLICT",
                    "message": "Database conflict encountered during bulk import. No rows were saved.",
                },
            ) from exc
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail={
                    "code": "BULK_IMPORT_FAILED",
                    "message": "Bulk import failed safely; no partial student records were written.",
                },
            ) from exc

        AuditRepository.log(
            db=db,
            action="STUDENTS_BULK_IMPORTED",
            user_id=admin_user.id,
            entity_type="Student",
            metadata={
                "filename": filename,
                "imported_count": len(create_rows),
                "updated_count": len(update_rows),
                "skipped_count": len(skipped_rows),
            },
        )

        return {
            "filename": result["filename"],
            "total_rows": result["total_rows"],
            "imported_count": len(create_rows),
            "updated_count": len(update_rows),
            "valid_count": len(valid_rows),
            "invalid_count": result["invalid_count"],
            "duplicate_count": result["duplicate_count"],
            "skipped_count": len(skipped_rows),
            "matched_photo_count": result["matched_photo_count"],
            "missing_photo_count": result["missing_photo_count"],
            "unmatched_photos": result["unmatched_photos"],
            "invalid_photo_files": result["invalid_photo_files"],
            "default_password": DEFAULT_BULK_STUDENT_PASSWORD,
            "skipped_rows": skipped_rows,
        }

    # ─── STUDENT EXCEL DELETION ───────────────────────────────────────────────

    @staticmethod
    def parse_student_delete_file(db: Session, file_bytes: bytes, filename: str) -> dict:
        raw_rows = _read_spreadsheet_rows(
            file_bytes=file_bytes,
            filename=filename,
            header_aliases=STUDENT_DELETE_HEADER_ALIASES,
            required_keys={"student_id"},
            readable_names={"student_id": "Student ID"},
            expected_columns=STUDENT_DELETE_TEMPLATE_COLUMNS,
        )

        all_users = db.scalars(select(User)).all()
        users_by_uname = {u.username.strip().lower(): u for u in all_users if u.username}
        all_students = db.scalars(select(Student)).all()
        students_by_sid = {s.student_id.strip().lower(): s for s in all_students if s.student_id}
        students_with_collections = set(
            db.scalars(select(MealCollection.student_id).distinct()).all()
        )

        seen_sids: set[str] = set()
        rows_out: list[dict] = []
        matched_students: list[tuple[Student, bool]] = []
        matched_count = 0
        permanent_delete_count = 0
        deactivate_count = 0
        invalid_count = 0
        duplicate_count = 0
        not_found_count = 0

        for row_num, raw in raw_rows:
            sid_raw = raw["student_id"].strip()
            sid_upper = sid_raw.upper()
            sid_lower = sid_raw.lower()

            if not sid_raw or not ID_CODE_PATTERN.match(sid_raw):
                invalid_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "student_id": sid_upper or sid_raw,
                        "student_db_id": None,
                        "name": "",
                        "email": "",
                        "department": "",
                        "hostel_name": "",
                        "food_category": "",
                        "status": "invalid",
                        "action": "skip",
                        "reason": "Invalid Student ID format",
                    }
                )
                continue

            matched_user = users_by_uname.get(sid_lower)
            if matched_user and matched_user.role != UserRole.STUDENT.value:
                invalid_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "student_id": sid_upper,
                        "student_db_id": None,
                        "name": matched_user.username,
                        "email": matched_user.email,
                        "department": "",
                        "hostel_name": "",
                        "food_category": "",
                        "status": "invalid",
                        "action": "skip",
                        "reason": f"Account belongs to {matched_user.role}; Admin and Food Server accounts cannot be deleted here",
                    }
                )
                continue

            if sid_lower in seen_sids:
                duplicate_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "student_id": sid_upper,
                        "student_db_id": None,
                        "name": "",
                        "email": "",
                        "department": "",
                        "hostel_name": "",
                        "food_category": "",
                        "status": "duplicate",
                        "action": "skip",
                        "reason": f"Duplicate Student ID '{sid_upper}' repeated in deletion file",
                    }
                )
                continue

            seen_sids.add(sid_lower)
            student = students_by_sid.get(sid_lower)
            if not student:
                not_found_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "student_id": sid_upper,
                        "student_db_id": None,
                        "name": "",
                        "email": "",
                        "department": "",
                        "hostel_name": "",
                        "food_category": "",
                        "status": "not_found",
                        "action": "skip",
                        "reason": f"Student ID '{sid_upper}' not found in database",
                    }
                )
                continue

            has_history = student.id in students_with_collections
            matched_count += 1
            if has_history:
                deactivate_count += 1
                action = "deactivate"
                reason = "Deactivate account (meal collection history preserved)"
            else:
                permanent_delete_count += 1
                action = "delete"
                reason = "Delete permanently (no meal collection history)"

            matched_students.append((student, has_history))
            rows_out.append(
                {
                    "row_number": row_num,
                    "student_id": student.student_id,
                    "student_db_id": student.id,
                    "name": student.name,
                    "email": student.email,
                    "department": student.department,
                    "hostel_name": student.hostel_name,
                    "food_category": student.food_category,
                    "status": "matched",
                    "action": action,
                    "reason": reason,
                }
            )

        return {
            "filename": filename,
            "total_rows": len(rows_out),
            "matched_count": matched_count,
            "permanent_delete_count": permanent_delete_count,
            "deactivate_count": deactivate_count,
            "invalid_count": invalid_count,
            "duplicate_count": duplicate_count,
            "not_found_count": not_found_count,
            "skipped_count": invalid_count + duplicate_count + not_found_count,
            "rows_out": rows_out,
            "matched_students": matched_students,
        }

    @staticmethod
    def preview_student_delete(db: Session, file_bytes: bytes, filename: str) -> dict:
        res = BulkImportService.parse_student_delete_file(db, file_bytes, filename)
        all_rows = res["rows_out"]
        return {
            "filename": res["filename"],
            "total_rows": res["total_rows"],
            "matched_count": res["matched_count"],
            "permanent_delete_count": res["permanent_delete_count"],
            "deactivate_count": res["deactivate_count"],
            "invalid_count": res["invalid_count"],
            "duplicate_count": res["duplicate_count"],
            "not_found_count": res["not_found_count"],
            "skipped_count": res["skipped_count"],
            "preview_truncated": len(all_rows) > PREVIEW_ROW_LIMIT,
            "preview_limit": PREVIEW_ROW_LIMIT,
            "preview_rows": all_rows[:PREVIEW_ROW_LIMIT],
            "rejected_rows": [r for r in all_rows if r["status"] != "matched"][:PREVIEW_ROW_LIMIT],
        }

    @staticmethod
    def commit_student_delete(db: Session, file_bytes: bytes, filename: str, admin_user: User) -> dict:
        res = BulkImportService.parse_student_delete_file(db, file_bytes, filename)
        matched: list[tuple[Student, bool]] = res["matched_students"]
        skipped_rows = [r for r in res["rows_out"] if r["status"] != "matched"]

        deleted_codes: list[str] = []
        deactivated_codes: list[str] = []

        if matched:
            try:
                for student, has_history in matched:
                    if has_history:
                        student.is_active = False
                        student.account_status = AccountStatus.INACTIVE.value
                        student.user.is_active = False
                        student.user.account_status = AccountStatus.INACTIVE.value
                        deactivated_codes.append(student.student_id)
                    else:
                        deleted_codes.append(student.student_id)
                        purge_student_records(db, student)
                db.commit()
            except Exception as exc:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail={
                        "code": "BULK_DELETE_FAILED",
                        "message": "Student Excel deletion failed safely; no records were modified.",
                    },
                ) from exc

            AuditRepository.log(
                db=db,
                action="STUDENTS_EXCEL_BULK_DELETED",
                user_id=admin_user.id,
                entity_type="Student",
                metadata={
                    "filename": filename,
                    "deleted_codes": deleted_codes,
                    "deactivated_codes": deactivated_codes,
                    "skipped_count": len(skipped_rows),
                },
            )

        return {
            "filename": res["filename"],
            "total_rows": res["total_rows"],
            "deleted_count": len(deleted_codes),
            "deactivated_count": len(deactivated_codes),
            "processed_count": len(deleted_codes) + len(deactivated_codes),
            "skipped_count": len(skipped_rows),
            "deleted_student_codes": deleted_codes,
            "deactivated_student_codes": deactivated_codes,
            "skipped_rows": skipped_rows,
        }


class ServerExcelService:
    @staticmethod
    def build_excel_template() -> bytes:
        return _build_styled_workbook(
            sheet_title="Servers",
            headers=SERVER_TEMPLATE_COLUMNS,
            widths=[18, 24, 30, 24],
            rows=[
                ["server03", "Karthik M", "karthik.m@gmail.com", "Counter C"],
                ["server04", "Lakshmi N", "lakshmi.n@gmail.com", "Counter D"],
            ],
        )

    @staticmethod
    def build_delete_template() -> bytes:
        return _build_styled_workbook(
            sheet_title="DeleteServers",
            headers=SERVER_DELETE_TEMPLATE_COLUMNS,
            widths=[22],
            rows=[["server03"]],
        )

    @staticmethod
    def export_servers_excel(db: Session) -> bytes:
        servers = db.scalars(select(FoodServer).order_by(FoodServer.server_code.asc())).all()
        rows = [
            [
                s.server_code,
                s.name,
                s.email,
                s.counter_name,
                "Active" if s.is_active else "Inactive",
                ensure_aware(s.created_at).strftime("%Y-%m-%d %H:%M IST"),
            ]
            for s in servers
        ]
        return _build_styled_workbook(
            sheet_title="Servers Export",
            headers=["Server ID", "Name", "Email", "Counter", "Status", "Created At"],
            widths=[18, 24, 30, 24, 14, 22],
            rows=rows,
        )

    @staticmethod
    def parse_and_validate_import(db: Session, file_bytes: bytes, filename: str) -> dict:
        raw_rows = _read_spreadsheet_rows(
            file_bytes=file_bytes,
            filename=filename,
            header_aliases=SERVER_HEADER_ALIASES,
            required_keys={"server_code", "name", "email"},
            optional_keys={"counter_name"},
            readable_names={
                "server_code": "Server ID",
                "name": "Name",
                "email": "Email",
            },
            expected_columns=SERVER_TEMPLATE_COLUMNS,
        )

        db_usernames = {u.strip().lower() for u in db.scalars(select(User.username)).all() if u} | {
            s.strip().lower() for s in db.scalars(select(FoodServer.server_code)).all() if s
        }
        db_emails = {e.strip().lower() for e in db.scalars(select(User.email)).all() if e} | {
            e.strip().lower() for e in db.scalars(select(FoodServer.email)).all() if e
        }

        seen_codes: set[str] = set()
        seen_emails: set[str] = set()

        validated_rows: list[ValidatedServerRow] = []
        valid_count = 0
        invalid_count = 0
        duplicate_count = 0

        for row_num, raw in raw_rows:
            code_raw = raw["server_code"].strip()
            code = code_raw.lower()
            name = raw["name"]
            counter = raw.get("counter_name", "") or "Main Counter"
            raw_email = raw.get("email", "").strip().lower()
            resolved_email = raw_email

            errors: list[str] = []
            if not code_raw:
                errors.append("Server ID is required")
            elif not ID_CODE_PATTERN.match(code_raw):
                errors.append("Server ID must be 2–40 characters (letters, digits, '-' or '_')")

            if not name or len(name) < 2 or len(name) > 120:
                errors.append("Name is required (2–120 chars)")
            if len(counter) < 2 or len(counter) > 80:
                errors.append("Counter name must be 2–80 chars")
            if not resolved_email or not EMAIL_REGEX.match(resolved_email):
                errors.append("Valid Email address is required")

            if errors:
                invalid_count += 1
                validated_rows.append(
                    ValidatedServerRow(
                        row_number=row_num,
                        server_code=code or code_raw,
                        name=name,
                        email=resolved_email,
                        counter_name=counter,
                        status="invalid",
                        reason="; ".join(errors),
                    )
                )
                continue

            dup_reason: str | None = None
            if code in db_usernames:
                dup_reason = f"Duplicate Server ID '{code}' already exists in database"
            elif resolved_email in db_emails:
                dup_reason = f"Duplicate email '{resolved_email}' already exists in database"
            elif code in seen_codes:
                dup_reason = f"Duplicate Server ID '{code}' repeated in uploaded file"
            elif resolved_email in seen_emails:
                dup_reason = f"Duplicate email '{resolved_email}' repeated in uploaded file"

            if dup_reason:
                duplicate_count += 1
                validated_rows.append(
                    ValidatedServerRow(
                        row_number=row_num,
                        server_code=code,
                        name=name,
                        email=resolved_email,
                        counter_name=counter,
                        status="duplicate",
                        reason=dup_reason,
                    )
                )
                continue

            seen_codes.add(code)
            seen_emails.add(resolved_email)
            valid_count += 1
            validated_rows.append(
                ValidatedServerRow(
                    row_number=row_num,
                    server_code=code,
                    name=name,
                    email=resolved_email,
                    counter_name=counter,
                    status="valid",
                    reason=None,
                )
            )

        return {
            "filename": filename,
            "total_rows": len(validated_rows),
            "valid_count": valid_count,
            "invalid_count": invalid_count,
            "duplicate_count": duplicate_count,
            "skipped_count": invalid_count + duplicate_count,
            "validated_rows": validated_rows,
        }

    @staticmethod
    def preview_import(db: Session, file_bytes: bytes, filename: str) -> dict:
        res = ServerExcelService.parse_and_validate_import(db, file_bytes, filename)
        all_rows: list[ValidatedServerRow] = res["validated_rows"]
        return {
            "filename": res["filename"],
            "total_rows": res["total_rows"],
            "valid_count": res["valid_count"],
            "invalid_count": res["invalid_count"],
            "duplicate_count": res["duplicate_count"],
            "skipped_count": res["skipped_count"],
            "preview_truncated": len(all_rows) > PREVIEW_ROW_LIMIT,
            "preview_limit": PREVIEW_ROW_LIMIT,
            "preview_rows": [r.to_dict() for r in all_rows[:PREVIEW_ROW_LIMIT]],
            "rejected_rows": [r.to_dict() for r in all_rows if r.status != "valid"][:PREVIEW_ROW_LIMIT],
        }

    @staticmethod
    def commit_import(db: Session, file_bytes: bytes, filename: str, admin_user: User) -> dict:
        res = ServerExcelService.parse_and_validate_import(db, file_bytes, filename)
        all_rows: list[ValidatedServerRow] = res["validated_rows"]
        valid_rows = [r for r in all_rows if r.status == "valid"]
        skipped_rows = [r.to_dict() for r in all_rows if r.status != "valid"]

        if not valid_rows:
            return {
                "filename": res["filename"],
                "total_rows": res["total_rows"],
                "imported_count": 0,
                "valid_count": 0,
                "invalid_count": res["invalid_count"],
                "duplicate_count": res["duplicate_count"],
                "skipped_count": len(skipped_rows),
                "default_password": DEFAULT_BULK_SERVER_PASSWORD,
                "skipped_rows": skipped_rows,
            }

        catering_id = admin_user.catering_id or 1
        batch_pw_hash = hash_password(DEFAULT_BULK_SERVER_PASSWORD)
        try:
            for offset in range(0, len(valid_rows), COMMIT_BATCH_SIZE):
                chunk = valid_rows[offset : offset + COMMIT_BATCH_SIZE]
                chunk_users: list[tuple[ValidatedServerRow, User]] = []
                for row in chunk:
                    user = User(
                        catering_id=catering_id,
                        username=row.server_code,
                        email=row.email,
                        password_hash=batch_pw_hash,
                        role=UserRole.FOOD_SERVER.value,
                        account_status=AccountStatus.ACTIVE.value,
                        first_login_completed=False,
                        is_active=True,
                    )
                    db.add(user)
                    chunk_users.append((row, user))

                db.flush()
                db.add_all(
                    [
                        FoodServer(
                            catering_id=catering_id,
                            user_id=user.id,
                            server_code=row.server_code,
                            email=row.email,
                            name=row.name,
                            counter_name=row.counter_name,
                            is_active=True,
                        )
                        for row, user in chunk_users
                    ]
                )
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "BULK_SERVER_IMPORT_CONFLICT",
                    "message": "Database conflict encountered during server import. No rows were saved.",
                },
            ) from exc
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail={
                    "code": "BULK_SERVER_IMPORT_FAILED",
                    "message": "Server bulk import failed safely; no partial records were written.",
                },
            ) from exc

        AuditRepository.log(
            db=db,
            action="SERVERS_BULK_IMPORTED",
            user_id=admin_user.id,
            entity_type="FoodServer",
            metadata={
                "filename": filename,
                "imported_count": len(valid_rows),
                "skipped_count": len(skipped_rows),
            },
        )

        return {
            "filename": res["filename"],
            "total_rows": res["total_rows"],
            "imported_count": len(valid_rows),
            "valid_count": len(valid_rows),
            "invalid_count": res["invalid_count"],
            "duplicate_count": res["duplicate_count"],
            "skipped_count": len(skipped_rows),
            "default_password": DEFAULT_BULK_SERVER_PASSWORD,
            "skipped_rows": skipped_rows,
        }

    @staticmethod
    def parse_server_delete_file(db: Session, file_bytes: bytes, filename: str) -> dict:
        raw_rows = _read_spreadsheet_rows(
            file_bytes=file_bytes,
            filename=filename,
            header_aliases=SERVER_DELETE_HEADER_ALIASES,
            required_keys={"server_code"},
            readable_names={"server_code": "Server ID"},
            expected_columns=SERVER_DELETE_TEMPLATE_COLUMNS,
        )

        all_users = db.scalars(select(User)).all()
        users_by_uname = {u.username.strip().lower(): u for u in all_users if u.username}
        users_by_email = {u.email.strip().lower(): u for u in all_users if u.email}
        all_servers = db.scalars(select(FoodServer)).all()
        servers_by_code = {s.server_code.strip().lower(): s for s in all_servers if s.server_code}
        servers_with_collections = set(
            sid
            for sid in db.scalars(select(MealCollection.server_id).distinct()).all()
            if sid is not None
        )

        seen_codes: set[str] = set()
        rows_out: list[dict] = []
        matched_servers: list[tuple[FoodServer, bool]] = []
        matched_count = 0
        permanent_delete_count = 0
        deactivate_count = 0
        invalid_count = 0
        duplicate_count = 0
        not_found_count = 0

        for row_num, raw in raw_rows:
            code_raw = raw["server_code"].strip()
            code_lower = code_raw.lower()

            if not code_raw:
                invalid_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "server_code": "",
                        "name": "",
                        "email": "",
                        "counter_name": "",
                        "status": "invalid",
                        "action": "skip",
                        "reason": "Server ID is required",
                    }
                )
                continue

            matched_user = users_by_uname.get(code_lower) or users_by_email.get(code_lower)
            if matched_user and matched_user.role != UserRole.FOOD_SERVER.value:
                invalid_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "server_code": code_raw,
                        "name": matched_user.username,
                        "email": matched_user.email,
                        "counter_name": "",
                        "status": "invalid",
                        "action": "skip",
                        "reason": f"Account belongs to {matched_user.role}; Admin and Student accounts cannot be deleted here",
                    }
                )
                continue

            if not ID_CODE_PATTERN.match(code_raw):
                invalid_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "server_code": code_raw,
                        "name": "",
                        "email": "",
                        "counter_name": "",
                        "status": "invalid",
                        "action": "skip",
                        "reason": "Invalid Server ID format",
                    }
                )
                continue

            if code_lower in seen_codes:
                duplicate_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "server_code": code_lower,
                        "name": "",
                        "email": "",
                        "counter_name": "",
                        "status": "duplicate",
                        "action": "skip",
                        "reason": f"Duplicate Server ID '{code_lower}' repeated in deletion file",
                    }
                )
                continue

            seen_codes.add(code_lower)
            server = servers_by_code.get(code_lower)
            if not server:
                not_found_count += 1
                rows_out.append(
                    {
                        "row_number": row_num,
                        "server_code": code_lower,
                        "name": "",
                        "email": "",
                        "counter_name": "",
                        "status": "not_found",
                        "action": "skip",
                        "reason": f"Server ID '{code_lower}' not found in database",
                    }
                )
                continue

            has_history = server.id in servers_with_collections
            matched_count += 1
            if has_history:
                deactivate_count += 1
                action = "deactivate"
                reason = "Deactivate server account (served meal history preserved)"
            else:
                permanent_delete_count += 1
                action = "delete"
                reason = "Delete permanently (no served meal history)"

            matched_servers.append((server, has_history))
            rows_out.append(
                {
                    "row_number": row_num,
                    "server_code": server.server_code,
                    "name": server.name,
                    "email": server.email,
                    "counter_name": server.counter_name,
                    "status": "matched",
                    "action": action,
                    "reason": reason,
                }
            )

        return {
            "filename": filename,
            "total_rows": len(rows_out),
            "matched_count": matched_count,
            "permanent_delete_count": permanent_delete_count,
            "deactivate_count": deactivate_count,
            "invalid_count": invalid_count,
            "duplicate_count": duplicate_count,
            "not_found_count": not_found_count,
            "skipped_count": invalid_count + duplicate_count + not_found_count,
            "rows_out": rows_out,
            "matched_servers": matched_servers,
        }

    @staticmethod
    def preview_server_delete(db: Session, file_bytes: bytes, filename: str) -> dict:
        res = ServerExcelService.parse_server_delete_file(db, file_bytes, filename)
        all_rows = res["rows_out"]
        return {
            "filename": res["filename"],
            "total_rows": res["total_rows"],
            "matched_count": res["matched_count"],
            "permanent_delete_count": res["permanent_delete_count"],
            "deactivate_count": res["deactivate_count"],
            "invalid_count": res["invalid_count"],
            "duplicate_count": res["duplicate_count"],
            "not_found_count": res["not_found_count"],
            "skipped_count": res["skipped_count"],
            "preview_truncated": len(all_rows) > PREVIEW_ROW_LIMIT,
            "preview_limit": PREVIEW_ROW_LIMIT,
            "preview_rows": all_rows[:PREVIEW_ROW_LIMIT],
            "rejected_rows": [r for r in all_rows if r["status"] != "matched"][:PREVIEW_ROW_LIMIT],
        }

    @staticmethod
    def commit_server_delete(db: Session, file_bytes: bytes, filename: str, admin_user: User) -> dict:
        res = ServerExcelService.parse_server_delete_file(db, file_bytes, filename)
        matched: list[tuple[FoodServer, bool]] = res["matched_servers"]
        skipped_rows = [r for r in res["rows_out"] if r["status"] != "matched"]

        deleted_codes: list[str] = []
        deactivated_codes: list[str] = []

        if matched:
            try:
                for server, has_history in matched:
                    if has_history:
                        server.is_active = False
                        server.user.is_active = False
                        server.user.account_status = AccountStatus.INACTIVE.value
                        deactivated_codes.append(server.server_code)
                    else:
                        deleted_codes.append(server.server_code)
                        purge_server_records(db, server)
                db.commit()
            except Exception as exc:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail={
                        "code": "BULK_SERVER_DELETE_FAILED",
                        "message": "Server Excel deletion failed safely; no records were modified.",
                    },
                ) from exc

            AuditRepository.log(
                db=db,
                action="SERVERS_EXCEL_BULK_DELETED",
                user_id=admin_user.id,
                entity_type="FoodServer",
                metadata={
                    "filename": filename,
                    "deleted_codes": deleted_codes,
                    "deactivated_codes": deactivated_codes,
                    "skipped_count": len(skipped_rows),
                },
            )

        return {
            "filename": res["filename"],
            "total_rows": res["total_rows"],
            "deleted_count": len(deleted_codes),
            "deactivated_count": len(deactivated_codes),
            "processed_count": len(deleted_codes) + len(deactivated_codes),
            "skipped_count": len(skipped_rows),
            "deleted_server_codes": deleted_codes,
            "deactivated_server_codes": deactivated_codes,
            "skipped_rows": skipped_rows,
        }
