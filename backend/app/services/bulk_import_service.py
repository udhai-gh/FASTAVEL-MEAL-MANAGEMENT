import csv
import io
import re
from dataclasses import dataclass

from fastapi import HTTPException, status
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.student import AccountStatus, FoodCategory, Student
from app.models.user import User, UserRole
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository

TEMPLATE_COLUMNS = ["Student ID", "Name", "Department", "Hostel", "Food Category"]
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_IMPORT_ROWS = 15000
PREVIEW_ROW_LIMIT = 500
COMMIT_BATCH_SIZE = 500
DEFAULT_BULK_STUDENT_PASSWORD = "Student@1234"

STUDENT_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{2,40}$")

HEADER_ALIASES = {
    "student id": "student_id",
    "student_id": "student_id",
    "studentid": "student_id",
    "roll no": "student_id",
    "roll number": "student_id",
    "name": "name",
    "student name": "name",
    "full name": "name",
    "department": "department",
    "dept": "department",
    "hostel": "hostel_name",
    "hostel name": "hostel_name",
    "hostel_name": "hostel_name",
    "food category": "food_category",
    "food_category": "food_category",
    "category": "food_category",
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
        }


class BulkImportService:
    @staticmethod
    def build_excel_template() -> bytes:
        wb = Workbook()
        ws = wb.active
        ws.title = "Students"

        header_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
        header_font = Font(color="34D399", bold=True, size=11)

        ws.append(TEMPLATE_COLUMNS)
        for col_idx, width in enumerate([18, 26, 22, 22, 18], start=1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="left", vertical="center")
            col_letter = chr(64 + col_idx)
            ws.column_dimensions[col_letter].width = width
        ws.row_dimensions[1].height = 24

        # Sample rows showing expected formatting
        ws.append(["717825F253", "Sundar R", "IT", "H BLOCK", "NON-VEG"])
        ws.append(["717825F254", "Priya K", "CSE", "Emerald Hostel", "VEG"])

        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    @staticmethod
    def _extract_raw_rows(file_bytes: bytes, filename: str) -> list[tuple[int, dict[str, str]]]:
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
            raw_rows_iter = BulkImportService._read_csv_rows(file_bytes)
        elif lower_name.endswith(".xlsx"):
            raw_rows_iter = BulkImportService._read_xlsx_rows(file_bytes)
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
            mapped = HEADER_ALIASES.get(normalized)
            if mapped and mapped not in col_map.values():
                col_map[idx] = mapped

        required_keys = {"student_id", "name", "department", "hostel_name", "food_category"}
        missing = required_keys - set(col_map.values())
        if missing:
            readable = {
                "student_id": "Student ID",
                "name": "Name",
                "department": "Department",
                "hostel_name": "Hostel",
                "food_category": "Food Category",
            }
            missing_names = ", ".join(readable[k] for k in sorted(missing))
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "MISSING_COLUMNS",
                    "message": f"Missing required column(s): {missing_names}. Required columns: {', '.join(TEMPLATE_COLUMNS)}.",
                },
            )

        parsed: list[tuple[int, dict[str, str]]] = []
        for row_num, values in enumerate(raw_rows_iter[1:], start=2):
            row_dict = {key: "" for key in required_keys}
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
                        "message": f"File exceeds the maximum limit of {MAX_IMPORT_ROWS} student rows per import.",
                    },
                )

        if not parsed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "NO_DATA_ROWS", "message": "The uploaded file contains no student data rows."},
            )
        return parsed

    @staticmethod
    def _read_csv_rows(file_bytes: bytes) -> list[list[str]]:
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
        reader = csv.reader(io.StringIO(text))
        return [list(r) for r in reader]

    @staticmethod
    def _read_xlsx_rows(file_bytes: bytes) -> list[list[object]]:
        try:
            wb = load_workbook(io.BytesIO(file_bytes), read_only=True, data_only=True)
            ws = wb.active
            rows = [list(r) for r in ws.iter_rows(values_only=True)]
            wb.close()
            return rows
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_XLSX", "message": "Unable to read .xlsx spreadsheet file."},
            ) from exc

    @staticmethod
    def parse_and_validate(db: Session, file_bytes: bytes, filename: str) -> dict:
        raw_rows = BulkImportService._extract_raw_rows(file_bytes, filename)

        # Single batch query for existing IDs and emails across users & students (case-insensitive)
        db_ids = {
            u.strip().lower()
            for u in db.scalars(select(User.username)).all()
            if u
        } | {
            s.strip().lower()
            for s in db.scalars(select(Student.student_id)).all()
            if s
        }
        db_emails = {
            e.strip().lower()
            for e in db.scalars(select(User.email)).all()
            if e
        } | {
            e.strip().lower()
            for e in db.scalars(select(Student.email)).all()
            if e
        }

        seen_ids: set[str] = set()
        seen_emails: set[str] = set()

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
            generated_email = (
                UserRepository.format_student_email(sid) if sid and STUDENT_ID_PATTERN.match(sid) else ""
            )

            errors: list[str] = []
            if not sid_raw:
                errors.append("Student ID is required")
            elif not STUDENT_ID_PATTERN.match(sid_raw):
                errors.append("Student ID must be 2–40 characters (letters, digits, '-' or '_')")

            if not name or len(name) < 2 or len(name) > 120:
                errors.append("Name is required (2–120 chars)")
            if not dept or len(dept) < 2 or len(dept) > 100:
                errors.append("Department is required (2–100 chars)")
            if not hostel or len(hostel) < 2 or len(hostel) > 100:
                errors.append("Hostel is required (2–100 chars)")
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
                    )
                )
                continue

            dup_reason: str | None = None
            sid_lower = sid.lower()
            email_lower = generated_email.lower()
            if sid_lower in db_ids:
                dup_reason = f"Duplicate Student ID '{sid}' already exists in database"
            elif email_lower in db_emails:
                dup_reason = f"Duplicate email '{generated_email}' already exists in database"
            elif sid_lower in seen_ids:
                dup_reason = f"Duplicate Student ID '{sid}' repeated in uploaded file"
            elif email_lower in seen_emails:
                dup_reason = f"Duplicate email '{generated_email}' repeated in uploaded file"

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
    def build_preview_response(db: Session, file_bytes: bytes, filename: str) -> dict:
        result = BulkImportService.parse_and_validate(db, file_bytes, filename)
        all_rows: list[ValidatedStudentRow] = result["validated_rows"]
        return {
            "filename": result["filename"],
            "total_rows": result["total_rows"],
            "valid_count": result["valid_count"],
            "invalid_count": result["invalid_count"],
            "duplicate_count": result["duplicate_count"],
            "skipped_count": result["skipped_count"],
            "preview_truncated": len(all_rows) > PREVIEW_ROW_LIMIT,
            "preview_limit": PREVIEW_ROW_LIMIT,
            "preview_rows": [r.to_dict() for r in all_rows[:PREVIEW_ROW_LIMIT]],
            "rejected_rows": [r.to_dict() for r in all_rows if r.status != "valid"][:PREVIEW_ROW_LIMIT],
        }

    @staticmethod
    def commit_import(db: Session, file_bytes: bytes, filename: str, admin_user: User) -> dict:
        result = BulkImportService.parse_and_validate(db, file_bytes, filename)
        all_rows: list[ValidatedStudentRow] = result["validated_rows"]
        valid_rows = [r for r in all_rows if r.status == "valid"]
        skipped_rows = [r.to_dict() for r in all_rows if r.status != "valid"]

        if not valid_rows:
            return {
                "filename": result["filename"],
                "total_rows": result["total_rows"],
                "imported_count": 0,
                "valid_count": 0,
                "invalid_count": result["invalid_count"],
                "duplicate_count": result["duplicate_count"],
                "skipped_count": len(skipped_rows),
                "default_password": DEFAULT_BULK_STUDENT_PASSWORD,
                "skipped_rows": skipped_rows,
            }

        # Hash initial default password once for fast, non-blocking large-batch import
        batch_pw_hash = hash_password(DEFAULT_BULK_STUDENT_PASSWORD)

        try:
            for offset in range(0, len(valid_rows), COMMIT_BATCH_SIZE):
                chunk = valid_rows[offset : offset + COMMIT_BATCH_SIZE]
                chunk_users: list[tuple[ValidatedStudentRow, User]] = []
                for row in chunk:
                    user = User(
                        username=row.student_id,
                        email=UserRepository.format_student_email(row.student_id),
                        password_hash=batch_pw_hash,
                        role=UserRole.STUDENT.value,
                        account_status=AccountStatus.ACTIVE.value,
                        first_login_completed=False,
                        is_active=True,
                    )
                    db.add(user)
                    chunk_users.append((row, user))

                db.flush()

                students_batch = [
                    Student(
                        user_id=user.id,
                        student_id=row.student_id,
                        email=user.email,
                        password_hash=batch_pw_hash,
                        name=row.name,
                        department=row.department,
                        hostel_name=row.hostel_name,
                        food_category=row.food_category,
                        first_login_completed=False,
                        account_status=AccountStatus.ACTIVE.value,
                        is_active=True,
                    )
                    for row, user in chunk_users
                ]
                db.add_all(students_batch)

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
                "imported_count": len(valid_rows),
                "skipped_count": len(skipped_rows),
            },
        )

        return {
            "filename": result["filename"],
            "total_rows": result["total_rows"],
            "imported_count": len(valid_rows),
            "valid_count": len(valid_rows),
            "invalid_count": result["invalid_count"],
            "duplicate_count": result["duplicate_count"],
            "skipped_count": len(skipped_rows),
            "default_password": DEFAULT_BULK_STUDENT_PASSWORD,
            "skipped_rows": skipped_rows,
        }
