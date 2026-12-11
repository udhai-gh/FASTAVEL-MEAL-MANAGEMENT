import base64
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_student
from app.models.meal import MEAL_LABELS, MealCollection
from app.models.student import Student
from app.repositories.audit_repo import AuditRepository
from app.schemas.common import APIResponse
from app.services.meal_service import MealService
from app.utils.time_utils import ensure_aware, now_kolkata

router = APIRouter(prefix="/student", tags=["Student"])

MAX_PROFILE_PHOTO_BYTES = 512 * 1024


def _detect_image_mime(raw: bytes) -> str | None:
    if len(raw) >= 3 and raw[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if len(raw) >= 8 and raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    return None


def _serialize_student_profile(student: Student) -> dict:
    return {
        "id": student.id,
        "student_id": student.student_id,
        "email": student.email,
        "name": student.name,
        "department": student.department,
        "hostel_name": student.hostel_name,
        "food_category": student.food_category,
        "profile_photo_url": student.profile_photo_url,
        "first_login_completed": student.first_login_completed,
        "account_status": student.account_status,
        "is_active": student.is_active,
    }


class StudentProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    department: str | None = Field(default=None, min_length=1, max_length=100)
    hostel_name: str | None = Field(default=None, min_length=1, max_length=100)


@router.get("/profile", response_model=APIResponse[dict])
def get_student_profile(student: Student = Depends(get_current_student)):
    return APIResponse(
        data=_serialize_student_profile(student),
        message="Student profile retrieved.",
    )


@router.put("/profile", response_model=APIResponse[dict])
def update_student_profile(
    req: StudentProfileUpdateRequest,
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    if req.name is not None:
        student.name = req.name.strip()
    if req.department is not None:
        student.department = req.department.strip()
    if req.hostel_name is not None:
        student.hostel_name = req.hostel_name.strip()
    student.updated_at = now_kolkata()
    db.commit()
    db.refresh(student)

    AuditRepository.log(
        db=db,
        action="STUDENT_PROFILE_UPDATED",
        user_id=student.user_id,
        entity_type="Student",
        entity_id=str(student.id),
        ip_address=request.client.host if request.client else None,
        metadata={"student_id": student.student_id},
    )
    return APIResponse(data=_serialize_student_profile(student), message="Student profile updated.")


@router.post("/profile/photo", response_model=APIResponse[dict])
async def upload_student_profile_photo(
    request: Request,
    file: UploadFile = File(...),
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    raw = await file.read(MAX_PROFILE_PHOTO_BYTES + 1)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "EMPTY_FILE", "message": "Please select an image file."},
        )
    if len(raw) > MAX_PROFILE_PHOTO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={"code": "FILE_TOO_LARGE", "message": "Profile photo must be 512 KB or smaller."},
        )
    mime = _detect_image_mime(raw)
    if not mime:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "INVALID_IMAGE_TYPE", "message": "Only JPEG, PNG, and WebP images are allowed."},
        )

    student.profile_photo_url = f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"
    student.updated_at = now_kolkata()
    db.commit()
    db.refresh(student)

    AuditRepository.log(
        db=db,
        action="STUDENT_PHOTO_UPDATED",
        user_id=student.user_id,
        entity_type="Student",
        entity_id=str(student.id),
        ip_address=request.client.host if request.client else None,
        metadata={"student_id": student.student_id, "mime": mime, "bytes": len(raw)},
    )
    return APIResponse(data=_serialize_student_profile(student), message="Profile photo updated.")


@router.delete("/profile/photo", response_model=APIResponse[dict])
def delete_student_profile_photo(
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    student.profile_photo_url = None
    student.updated_at = now_kolkata()
    db.commit()
    db.refresh(student)

    AuditRepository.log(
        db=db,
        action="STUDENT_PHOTO_REMOVED",
        user_id=student.user_id,
        entity_type="Student",
        entity_id=str(student.id),
        ip_address=request.client.host if request.client else None,
        metadata={"student_id": student.student_id},
    )
    return APIResponse(data=_serialize_student_profile(student), message="Profile photo removed.")


@router.get("/meals/today", response_model=APIResponse[dict])
def get_today_meals(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_meals_dashboard(db, student)
    return APIResponse(data=data, message="Today's meal status retrieved.")


@router.get("/weekly-menu", response_model=APIResponse[dict])
def get_student_weekly_menu(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_weekly_menu(db, student)
    return APIResponse(data=data, message="Weekly meal menu retrieved.")


@router.post("/meals/{meal_type}/qr", response_model=APIResponse[dict])
def generate_meal_qr(
    meal_type: str,
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    ip = request.client.host if request.client else None
    data = MealService.generate_meal_qr(db, student, meal_type, student.user_id, ip)
    return APIResponse(data=data, message=f"{data['meal_label']} QR Code generated.")


@router.get("/meals/history", response_model=APIResponse[list])
def get_meal_history(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(MealCollection)
        .where(MealCollection.student_id == student.id)
        .order_by(MealCollection.collected_at.desc())
        .limit(60)
    ).all()

    history = [
        {
            "collection_id": row.id,
            "meal_type": row.meal_type,
            "meal_label": MEAL_LABELS.get(row.meal_type, row.meal_type.title()),
            "food_category": row.food_category,
            "session_date": str(row.session.session_date) if row.session else None,
            "collected_at": ensure_aware(row.collected_at).isoformat(),
            "server_name": row.server.name if row.server else "Mess Counter",
        }
        for row in rows
    ]
    return APIResponse(data=history, message="Meal collection history retrieved.")


@router.get("/meal-menus", response_model=APIResponse[dict])
def get_student_saved_menus(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_saved_menus(db, student)
    return APIResponse(data=data, message="Saved meal menus retrieved.")


@router.get("/tokens", response_model=APIResponse[list])
def get_student_tokens(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    data = MealService.get_student_tokens(db, student)
    return APIResponse(data=data, message="Student meal tokens retrieved.")
