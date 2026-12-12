from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import settings
from app.routers import admin, auth, public_photo_collection, server, student, super_admin

app = FastAPI(
    title=settings.APP_NAME,
    version="2.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/api/v1/openapi.json",
    description="Fastavel Meal Management API for hostel food distribution, time-slotted QR meal validation, Veg/Non-Veg tracking, and duplicate prevention.",
)

origins = settings.CORS_ORIGINS if isinstance(settings.CORS_ORIGINS, list) else [settings.CORS_ORIGINS]
lan_origin_regex = (
    r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$"
    if settings.APP_ENV == "development"
    else None
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=lan_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    detail = exc.detail
    code = "HTTP_ERROR"
    if isinstance(detail, dict) and "code" in detail:
        code = detail.get("code", "HTTP_ERROR")
        detail = detail.get("message", detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "error": {"code": code, "message": str(detail)}},
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = exc.errors()
    first_error = errors[0]["msg"] if errors else "Validation error"
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "success": False,
            "error": {
                "code": "VALIDATION_ERROR",
                "message": first_error,
                "details": [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in errors],
            },
        },
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "success": False,
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected error occurred. Please try again later.",
            },
        },
    )


@app.get("/health", tags=["System"])
async def health_check():
    return {
        "success": True,
        "data": {"status": "healthy", "app": settings.APP_NAME, "timezone": settings.TIMEZONE},
        "message": "Service is operational",
    }


@app.get("/", tags=["System"])
async def root():
    return {
        "success": True,
        "message": "Fastavel Meal Management API. Explore /docs for OpenAPI documentation.",
    }


app.include_router(auth.router, prefix="/api/v1")
app.include_router(super_admin.router, prefix="/api/v1")
app.include_router(student.router, prefix="/api/v1")
app.include_router(server.router, prefix="/api/v1")
app.include_router(admin.router, prefix="/api/v1")
app.include_router(public_photo_collection.router, prefix="/api/v1")
