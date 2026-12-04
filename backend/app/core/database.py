import ssl
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


def normalize_database_url(raw_url: str) -> str:
    if raw_url.startswith("postgres://"):
        return raw_url.replace("postgres://", "postgresql://", 1)
    return raw_url


def get_engine_connect_args(url: str, ssl_ca: str = "", ssl_required: bool = False) -> dict:
    """Return driver-specific connect_args, enabling TLS for TiDB Cloud / SSL MySQL."""
    if url.startswith("sqlite"):
        return {"check_same_thread": False}
    if url.startswith("mysql"):
        lower_url = url.lower()
        needs_tls = ssl_required or bool(ssl_ca.strip()) or "tidbcloud.com" in lower_url
        if needs_tls and "ssl_ca=" not in lower_url:
            ca_file = ssl_ca.strip() or None
            ssl_ctx = ssl.create_default_context(cafile=ca_file)
            return {"ssl": ssl_ctx}
    return {}


database_url = normalize_database_url(settings.DATABASE_URL)
is_sqlite = database_url.startswith("sqlite")

engine_kwargs: dict = {}
connect_args = get_engine_connect_args(
    database_url,
    ssl_ca=settings.DB_SSL_CA,
    ssl_required=settings.DB_SSL_REQUIRED,
)
if connect_args:
    engine_kwargs["connect_args"] = connect_args
if not is_sqlite:
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 3600

engine = create_engine(database_url, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    """Yield a transactional database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
