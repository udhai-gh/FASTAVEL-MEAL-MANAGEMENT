from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import settings

app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/api/v1/openapi.json",
    description="Production-ready API for hostel dinner authentication, temporary cryptographic QR token generation, and duplicate meal prevention.",
)

# CORS Middleware
origins = settings.CORS_ORIGINS if isinstance(settings.CORS_ORIGINS, list) else [settings.CORS_ORIGINS]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    detail = exc.detail
    code = "HTTP_ERROR"
    if isinstance(detail, dict) and "code" in detail:
        code = detail.get("code")
        detail = detail.get("message", detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "error": {
                "code": code,
                "message": str(detail),
            },
        },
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
                "details": [
                    {"loc": err["loc"], "msg": err["msg"], "type": err["type"]}
                    for err in errors
                ],
            },
        },
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    # Hide internal stack traces in production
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
        "data": {
            "status": "healthy",
            "environment": settings.APP_ENV,
            "timezone": settings.TIMEZONE,
        },
        "message": "Service is operational",
    }


@app.get("/", tags=["System"])
async def root():
    return {
        "success": True,
        "message": "Welcome to Smart Hostel Mess Authentication API. Explore /docs for documentation.",
    }


from app.routers import auth, student, server, admin  # noqa: E402

app.include_router(auth.router, prefix="/api/v1")
app.include_router(student.router, prefix="/api/v1")
app.include_router(server.router, prefix="/api/v1")
app.include_router(admin.router, prefix="/api/v1")


