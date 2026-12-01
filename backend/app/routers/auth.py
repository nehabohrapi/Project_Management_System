from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.authorization.dependencies import get_current_user
from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.database.connection import get_db
from app.models import User
from app.schemas.auth import (
    LoginData,
    RefreshData,
    RefreshRequest,
    UserLogin,
    UserPublic,
    UserRegister,
)
from app.schemas.common import ApiResponse


router = APIRouter(prefix="/api/auth", tags=["authentication"])


@router.post(
    "/register",
    response_model=ApiResponse[UserPublic],
    status_code=status.HTTP_201_CREATED,
)
def register(
    user_data: UserRegister,
    db: Annotated[Session, Depends(get_db)],
) -> ApiResponse[UserPublic]:
    email = str(user_data.email)
    existing_user = db.scalar(select(User).where(User.email == email))
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered",
        )

    user = User(
        name=user_data.name,
        email=email,
        password_hash=hash_password(user_data.password),
    )
    db.add(user)

    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if db.scalar(select(User.id).where(User.email == email)) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email is already registered",
            ) from error
        raise

    db.refresh(user)
    return ApiResponse(
        message="User registered",
        data=UserPublic.model_validate(user),
    )


@router.post("/login", response_model=ApiResponse[LoginData])
def login(
    credentials: UserLogin,
    db: Annotated[Session, Depends(get_db)],
) -> ApiResponse[LoginData]:
    user = db.scalar(select(User).where(User.email == str(credentials.email)))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token(str(user.id))
    return ApiResponse(
        message="Login successful",
        data=LoginData(
            access_token=token,
            refresh_token=create_refresh_token(str(user.id)),
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            refresh_expires_in=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
            user=UserPublic.model_validate(user),
        ),
    )


@router.post("/refresh", response_model=ApiResponse[RefreshData])
def refresh_access_token(
    token_data: RefreshRequest,
    db: Annotated[Session, Depends(get_db)],
) -> ApiResponse[RefreshData]:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired refresh token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    subject = decode_token(token_data.refresh_token, "refresh")
    if subject is None:
        raise unauthorized

    try:
        user_id = int(subject)
    except ValueError:
        raise unauthorized from None

    if db.get(User, user_id) is None:
        raise unauthorized

    return ApiResponse(
        message="Access token refreshed",
        data=RefreshData(
            access_token=create_access_token(subject),
            refresh_token=token_data.refresh_token,
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        ),
    )


@router.post("/logout", response_model=ApiResponse[None])
def logout(
    _user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[None]:
    return ApiResponse(message="Logged out", data=None)


@router.get("/me", response_model=ApiResponse[UserPublic])
def current_user(
    user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[UserPublic]:
    return ApiResponse(
        message="Current user",
        data=UserPublic.model_validate(user),
    )
