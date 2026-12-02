import hashlib
import secrets
from datetime import date, datetime, time

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.meal import (
    MEAL_ORDER,
    MealCollection,
    MealSession,
    MealSessionConfig,
    MealToken,
    MealType,
    TokenStatus,
)
from app.utils.time_utils import (
    current_time_kolkata,
    ensure_aware,
    now_kolkata,
    today_kolkata,
)

DEFAULT_MEAL_CONFIGS = [
    {
        "meal_type": MealType.BREAKFAST.value,
        "display_name": "Breakfast",
        "start_time": time(7, 0),
        "end_time": time(9, 0),
        "is_enabled": True,
        "veg_menu": "Idli, Sambar, Coconut Chutney, Pongal, Tea/Coffee",
        "non_veg_menu": "Idli, Sambar, Boiled Egg, Omelette, Tea/Coffee",
    },
    {
        "meal_type": MealType.LUNCH.value,
        "display_name": "Lunch",
        "start_time": time(11, 45),
        "end_time": time(13, 30),
        "is_enabled": True,
        "veg_menu": "Steamed Rice, Dal Tadka, Veg Kurma, Rasam, Curd, Papad",
        "non_veg_menu": "Steamed Rice, Chicken Gravy, Dal, Rasam, Curd",
    },
    {
        "meal_type": MealType.SNACKS.value,
        "display_name": "Snacks",
        "start_time": time(16, 0),
        "end_time": time(18, 0),
        "is_enabled": True,
        "veg_menu": "Masala Sundal, Samosa, Mint Chutney, Tea/Milk",
        "non_veg_menu": "Egg Puff, Samosa, Mint Chutney, Tea/Milk",
    },
    {
        "meal_type": MealType.DINNER.value,
        "display_name": "Dinner",
        "start_time": time(19, 0),
        "end_time": time(21, 30),
        "is_enabled": True,
        "veg_menu": "Chapati, Paneer Butter Masala, Jeera Rice, Dal Fry",
        "non_veg_menu": "Chapati, Chicken Curry, Jeera Rice, Pepper Egg",
    },
]


class MealRepository:
    @staticmethod
    def ensure_default_configs(db: Session) -> list[MealSessionConfig]:
        existing = {
            c.meal_type: c
            for c in db.scalars(select(MealSessionConfig)).all()
        }
        created = False
        for cfg in DEFAULT_MEAL_CONFIGS:
            if cfg["meal_type"] not in existing:
                db.add(MealSessionConfig(**cfg))
                created = True
        if created:
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
        configs = list(db.scalars(select(MealSessionConfig)).all())
        configs.sort(key=lambda c: MEAL_ORDER.index(c.meal_type))
        return configs

    @staticmethod
    def ensure_sessions_for_date(db: Session, target_date: date | None = None) -> list[MealSession]:
        target_date = target_date or today_kolkata()
        configs = MealRepository.ensure_default_configs(db)
        existing = {
            s.meal_type: s
            for s in db.scalars(select(MealSession).where(MealSession.session_date == target_date)).all()
        }
        created = False
        for cfg in configs:
            if cfg.meal_type not in existing:
                db.add(
                    MealSession(
                        session_date=target_date,
                        meal_type=cfg.meal_type,
                        start_time=cfg.start_time,
                        end_time=cfg.end_time,
                        is_enabled=cfg.is_enabled,
                        veg_menu=cfg.veg_menu,
                        non_veg_menu=cfg.non_veg_menu,
                    )
                )
                created = True
        if created:
            try:
                db.commit()
            except IntegrityError:
                db.rollback()

        sessions = list(
            db.scalars(select(MealSession).where(MealSession.session_date == target_date)).all()
        )
        sessions.sort(key=lambda s: MEAL_ORDER.index(s.meal_type))
        return sessions

    @staticmethod
    def get_session(db: Session, target_date: date, meal_type: str) -> MealSession | None:
        MealRepository.ensure_sessions_for_date(db, target_date)
        return db.scalar(
            select(MealSession).where(
                MealSession.session_date == target_date,
                MealSession.meal_type == meal_type,
            )
        )

    @staticmethod
    def get_active_sessions_now(db: Session) -> list[MealSession]:
        today = today_kolkata()
        now_t = current_time_kolkata()
        sessions = MealRepository.ensure_sessions_for_date(db, today)
        return [
            s
            for s in sessions
            if s.is_enabled and s.start_time <= now_t <= s.end_time
        ]

    @staticmethod
    def get_collection(db: Session, student_id: int, meal_session_id: int) -> MealCollection | None:
        return db.scalar(
            select(MealCollection).where(
                MealCollection.student_id == student_id,
                MealCollection.meal_session_id == meal_session_id,
            )
        )

    @staticmethod
    def get_active_token(db: Session, student_id: int, meal_session_id: int) -> MealToken | None:
        token = db.scalar(
            select(MealToken)
            .where(
                MealToken.student_id == student_id,
                MealToken.meal_session_id == meal_session_id,
                MealToken.status == TokenStatus.ACTIVE.value,
            )
            .order_by(MealToken.id.desc())
        )
        if token and ensure_aware(token.expires_at) < now_kolkata():
            token.status = TokenStatus.EXPIRED.value
            db.commit()
            return None
        return token

    @staticmethod
    def create_token(
        db: Session, student_id: int, meal_session_id: int, expires_at: datetime
    ) -> tuple[MealToken, str]:
        # Revoke any previously active unused token for this exact meal slot
        db.execute(
            update(MealToken)
            .where(
                MealToken.student_id == student_id,
                MealToken.meal_session_id == meal_session_id,
                MealToken.status == TokenStatus.ACTIVE.value,
            )
            .values(status=TokenStatus.REVOKED.value)
        )
        raw_token = f"FST_{secrets.token_hex(32)}"
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        token = MealToken(
            student_id=student_id,
            meal_session_id=meal_session_id,
            token_hash=token_hash,
            status=TokenStatus.ACTIVE.value,
            expires_at=expires_at,
        )
        db.add(token)
        db.commit()
        db.refresh(token)
        return token, raw_token

    @staticmethod
    def get_token_by_hash(db: Session, token_hash: str) -> MealToken | None:
        return db.scalar(select(MealToken).where(MealToken.token_hash == token_hash))

    @staticmethod
    def get_token_by_id(db: Session, token_id: int) -> MealToken | None:
        return db.scalar(select(MealToken).where(MealToken.id == token_id))
