import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.logging_config import configure_logging
from app.routers import auth_router, dashboard_router, projects_router, tasks_router


configure_logging()
logger = logging.getLogger(__name__)

app = FastAPI(title="Project Management API")
allowed_origins = [
    origin.strip()
    for origin in settings.CORS_ORIGINS.split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(auth_router)
app.include_router(dashboard_router)
app.include_router(projects_router)
app.include_router(tasks_router)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(
    request: Request,
    exc: StarletteHTTPException,
) -> JSONResponse:
    codes = {
        400: "BAD_REQUEST",
        401: "UNAUTHENTICATED",
        403: "FORBIDDEN",
        404: "NOT_FOUND",
        405: "METHOD_NOT_ALLOWED",
        409: "CONFLICT",
        422: "VALIDATION_ERROR",
        500: "INTERNAL_ERROR",
    }
    if exc.status_code < 500:
        logger.warning(
            "HTTP error status=%s method=%s path=%s",
            exc.status_code,
            request.method,
            request.url.path,
        )
    detail = exc.detail
    if isinstance(detail, dict):
        message = detail.get("message", "Request failed")
        details = detail.get("details", [])
    else:
        message = detail if isinstance(detail, str) else "Request failed"
        details = []
    if exc.status_code >= 500:
        message = "An unexpected error occurred"
        details = []
    return JSONResponse(
        status_code=exc.status_code,
        headers=exc.headers,
        content={
            "success": False,
            "message": message,
            "error": {
                "code": codes.get(exc.status_code, "HTTP_ERROR"),
                "details": details,
            },
        },
    )


@app.exception_handler(RequestValidationError)
async def request_validation_exception_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    details = [
        {
            "field": ".".join(
                str(part) for part in error["loc"] if part not in {"body", "query", "path"}
            ),
            "issue": error["msg"],
        }
        for error in exc.errors()
    ]
    logger.warning(
        "Request validation failed method=%s path=%s error_count=%d",
        request.method,
        request.url.path,
        len(details),
    )
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "message": "Request validation failed",
            "error": {
                "code": "VALIDATION_ERROR",
                "details": details,
            },
        },
    )


@app.exception_handler(Exception)
async def internal_exception_handler(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    logger.error(
        "Unhandled request error method=%s path=%s",
        request.method,
        request.url.path,
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "message": "An unexpected error occurred",
            "error": {
                "code": "INTERNAL_ERROR",
                "details": [],
            },
        },
    )
