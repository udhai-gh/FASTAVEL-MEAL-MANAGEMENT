from datetime import date, time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_password_hash
from app.dependencies.auth import get_current_admin
from app.models.audit import AuditLog
from app.models.rejected import RejectedAttempt
from app.models.server import MessServer
from app.models.serving import MealServing
from app.models.session import DinnerSession
from app.models.student import Student
from app.models.user import User, UserRole
from app.repositories.dinner_repo import DinnerSessionRepository, MealServingRepository
from app.schemas.common import APIResponse

router = APIRouter(prefix="/admin", tags=["Admin"])


# ─── Dashboard ─────────────────────────────────────────────────────────────────


@router.get("/dashboard", response_model=APIResponse[dict])
def admin_dashboard(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    today_session = DinnerSessionRepository.get_today_session(db)
    total_students = db.scalar(select(func.count()).select_from(Student).where(Student.is_active == True))  # noqa: E712
    served = 0
    rejected = 0

    if today_session:
        served = MealServingRepository.count_servings_today(db, today_session.id)
        rejected = db.scalar(
            select(func.count()).select_from(RejectedAttempt)
        ) or 0

    return APIResponse(
        success=True,
        data={
            "total_active_students": total_students or 0,
            "eligible_today": total_students or 0,
            "served_today": served,
            "remaining_today": max(0, (total_students or 0) - served),
            "rejected_attempts": rejected,
            "session": {
                "id": today_session.id,
                "session_date": str(today_session.session_date),
                "meal_type": today_session.meal_type,
                "start_time": str(today_session.start_time),
                "end_time": str(today_session.end_time),
            } if today_session else None,
        },
        message="Admin dashboard data",
    )


# ─── Students ──────────────────────────────────────────────────────────────────


class CreateStudentRequest(BaseModel):
    student_id: str
    name: str
    email: str
    hostel: str
    block: str
    room_number: str
    password: str


class UpdateStudentRequest(BaseModel):
    name: str | None = None
    email: str | None = None
    hostel: str | None = None
    block: str | None = None
    room_number: str | None = None


@router.get("/students", response_model=APIResponse[list])
def list_students(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    students = db.scalars(select(Student).order_by(Student.student_id)).all()
    data = [
        {
            "id": s.id,
            "student_id": s.student_id,
            "name": s.name,
            "email": s.email,
            "hostel": s.hostel,
            "block": s.block,
            "room_number": s.room_number,
            "is_active": s.is_active,
            "created_at": s.created_at.isoformat(),
        }
        for s in students
    ]
    return APIResponse(success=True, data=data, message=f"{len(data)} students found")


@router.post("/students", response_model=APIResponse[dict], status_code=201)
def create_student(
    req: CreateStudentRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if db.scalar(select(User).where(User.username == req.student_id)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "STUDENT_EXISTS", "message": f"Student ID {req.student_id} already exists."},
        )
    user = User(
        username=req.student_id,
        password_hash=get_password_hash(req.password),
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add(user)
    db.flush()
    student = Student(
        student_id=req.student_id,
        user_id=user.id,
        name=req.name,
        email=req.email,
        hostel=req.hostel,
        block=req.block,
        room_number=req.room_number,
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return APIResponse(
        success=True,
        data={"id": student.id, "student_id": student.student_id, "name": student.name},
        message="Student created successfully",
    )


@router.put("/students/{student_id_pk}", response_model=APIResponse[dict])
def update_student(
    student_id_pk: int,
    req: UpdateStudentRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.id == student_id_pk))
    if not student:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Student not found"})
    if req.name:
        student.name = req.name
    if req.email:
        student.email = req.email
    if req.hostel:
        student.hostel = req.hostel
    if req.block:
        student.block = req.block
    if req.room_number:
        student.room_number = req.room_number
    db.commit()
    db.refresh(student)
    return APIResponse(success=True, data={"id": student.id, "name": student.name}, message="Student updated")


@router.patch("/students/{student_id_pk}/status", response_model=APIResponse[dict])
def toggle_student_status(
    student_id_pk: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.id == student_id_pk))
    if not student:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Student not found"})
    student.is_active = not student.is_active
    student.user.is_active = student.is_active
    db.commit()
    action = "STUDENT_ACTIVATED" if student.is_active else "STUDENT_DEACTIVATED"
    return APIResponse(
        success=True,
        data={"student_id": student.student_id, "is_active": student.is_active},
        message=f"Student {action.lower().replace('_', ' ')}",
    )


# ─── Servers ────────────────────────────────────────────────────────────────────


class CreateServerRequest(BaseModel):
    username: str
    employee_id: str
    name: str
    password: str


@router.get("/servers", response_model=APIResponse[list])
def list_servers(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    servers = db.scalars(select(MessServer)).all()
    data = [
        {
            "id": s.id,
            "employee_id": s.employee_id,
            "name": s.name,
            "username": s.user.username if s.user else None,
            "is_active": s.is_active,
        }
        for s in servers
    ]
    return APIResponse(success=True, data=data, message=f"{len(data)} servers found")


@router.post("/servers", response_model=APIResponse[dict], status_code=201)
def create_server(
    req: CreateServerRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if db.scalar(select(User).where(User.username == req.username)):
        raise HTTPException(
            status_code=409,
            detail={"code": "SERVER_EXISTS", "message": f"Username {req.username} already exists."},
        )
    user = User(
        username=req.username,
        password_hash=get_password_hash(req.password),
        role=UserRole.MESS_SERVER.value,
        is_active=True,
    )
    db.add(user)
    db.flush()
    server = MessServer(
        user_id=user.id,
        employee_id=req.employee_id,
        name=req.name,
    )
    db.add(server)
    db.commit()
    db.refresh(server)
    return APIResponse(
        success=True,
        data={"id": server.id, "employee_id": server.employee_id, "name": server.name},
        message="Mess server created successfully",
    )


@router.patch("/servers/{server_id_pk}/status", response_model=APIResponse[dict])
def toggle_server_status(
    server_id_pk: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    server = db.scalar(select(MessServer).where(MessServer.id == server_id_pk))
    if not server:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Server not found"})
    server.is_active = not server.is_active
    server.user.is_active = server.is_active
    db.commit()
    return APIResponse(
        success=True,
        data={"employee_id": server.employee_id, "is_active": server.is_active},
        message="Server status updated",
    )


# ─── Dinner Sessions ────────────────────────────────────────────────────────────


class CreateSessionRequest(BaseModel):
    session_date: date
    meal_type: str = "DINNER"
    start_time: time
    end_time: time


@router.get("/dinner-sessions", response_model=APIResponse[list])
def list_sessions(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    sessions = DinnerSessionRepository.list_all(db)
    data = [
        {
            "id": s.id,
            "session_date": str(s.session_date),
            "meal_type": s.meal_type,
            "start_time": str(s.start_time),
            "end_time": str(s.end_time),
            "is_active": s.is_active,
            "total_servings": len(s.servings),
        }
        for s in sessions
    ]
    return APIResponse(success=True, data=data, message=f"{len(data)} sessions found")


@router.post("/dinner-sessions", response_model=APIResponse[dict], status_code=201)
def create_session(
    req: CreateSessionRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    session = DinnerSessionRepository.create(
        db,
        session_date=req.session_date,
        meal_type=req.meal_type,
        start_time=req.start_time,
        end_time=req.end_time,
    )
    return APIResponse(
        success=True,
        data={
            "id": session.id,
            "session_date": str(session.session_date),
            "meal_type": session.meal_type,
            "start_time": str(session.start_time),
            "end_time": str(session.end_time),
        },
        message="Dinner session created",
    )


# ─── Servings ────────────────────────────────────────────────────────────────


@router.get("/servings", response_model=APIResponse[list])
def list_servings(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
    limit: int = 50,
):
    servings = db.scalars(
        select(MealServing).order_by(MealServing.served_at.desc()).limit(limit)
    ).all()
    data = [
        {
            "id": s.id,
            "student_name": s.student.name if s.student else "N/A",
            "student_id": s.student.student_id if s.student else "N/A",
            "session_date": str(s.session.session_date) if s.session else None,
            "meal_type": s.session.meal_type if s.session else None,
            "server_name": s.server.name if s.server else None,
            "served_at": s.served_at.isoformat(),
        }
        for s in servings
    ]
    return APIResponse(success=True, data=data, message=f"{len(data)} servings")


# ─── Rejected Attempts ─────────────────────────────────────────────────────────


@router.get("/rejected-attempts", response_model=APIResponse[list])
def list_rejected_attempts(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
    limit: int = 50,
):
    attempts = db.scalars(
        select(RejectedAttempt).order_by(RejectedAttempt.created_at.desc()).limit(limit)
    ).all()
    data = [
        {
            "id": a.id,
            "reason": a.reason,
            "student_id": a.student.student_id if a.student else None,
            "server_id": a.server.employee_id if a.server else None,
            "ip_address": a.ip_address,
            "created_at": a.created_at.isoformat(),
        }
        for a in attempts
    ]
    return APIResponse(success=True, data=data, message=f"{len(data)} rejected attempts")


# ─── Audit Logs ────────────────────────────────────────────────────────────────


@router.get("/audit-logs", response_model=APIResponse[list])
def list_audit_logs(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
    limit: int = 100,
):
    logs = db.scalars(
        select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
    ).all()
    data = [
        {
            "id": log.id,
            "action": log.action,
            "user_id": log.user_id,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "ip_address": log.ip_address,
            "created_at": log.created_at.isoformat(),
        }
        for log in logs
    ]
    return APIResponse(success=True, data=data, message=f"{len(data)} audit log entries")
