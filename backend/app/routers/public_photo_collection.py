from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.common import APIResponse
from app.services.photo_collection_service import PhotoCollectionService
from app.services.registration_service import RegistrationService

router = APIRouter(prefix="/public/photo-collection", tags=["Public Photo Collection"])


@router.get("/{token}", response_model=APIResponse[dict])
def get_photo_collection_link_info(
    token: str,
    db: Session = Depends(get_db),
):
    link = PhotoCollectionService.get_active_link_or_raise(db, token)
    return APIResponse(
        data={
            "class_name": link.class_name,
            "is_active": link.is_active,
            "expires_at": link.expires_at.isoformat() if link.expires_at else None,
        },
        message="Photo collection link is active.",
    )


@router.post("/{token}/submit", response_model=APIResponse[dict])
async def submit_student_photo(
    token: str,
    roll_number: str = Form(...),
    student_name: str = Form(...),
    photo: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    raw_bytes = await photo.read()
    data = PhotoCollectionService.submit_student_photo(
        db=db,
        token=token,
        roll_number=roll_number,
        student_name=student_name,
        photo_bytes=raw_bytes,
        filename=photo.filename or "photo.jpg",
    )
    return APIResponse(
        data=data,
        message="Photo submitted successfully and saved for Admin review.",
    )


@router.get("/{token}/registration-options", response_model=APIResponse[dict])
def get_public_registration_options(
    token: str,
    db: Session = Depends(get_db),
):
    data = RegistrationService.get_public_options(db, token)
    return APIResponse(data=data, message="Registration options loaded.")


@router.post("/{token}/register", response_model=APIResponse[dict])
async def submit_student_registration(
    token: str,
    student_id: str = Form(...),
    name: str = Form(...),
    email: str = Form(...),
    department: str = Form(...),
    year: str = Form(...),
    food_category: str = Form(...),
    hostel_name: str = Form(...),
    photo: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
):
    raw_bytes = await photo.read() if photo is not None else None
    data = RegistrationService.submit_registration(
        db=db,
        token=token,
        student_id=student_id,
        name=name,
        email=email,
        department=department,
        year=year,
        food_category=food_category,
        hostel_name=hostel_name,
        photo_bytes=raw_bytes,
        filename=photo.filename if photo is not None else None,
    )
    return APIResponse(
        data=data,
        message="Registration submitted successfully and is awaiting Admin approval.",
    )
