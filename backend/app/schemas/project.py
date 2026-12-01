from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    description: str | None = None

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class ProjectUpdate(ProjectCreate):
    pass


class ProjectMemberAdd(BaseModel):
    user_id: int | None = Field(default=None, gt=0)
    email: EmailStr | None = None

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @model_validator(mode="after")
    def require_one_user_identifier(self) -> "ProjectMemberAdd":
        if (self.user_id is None) == (self.email is None):
            raise ValueError("Provide exactly one of user_id or email")
        return self


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    owner_id: int
    created_at: datetime
    updated_at: datetime


class ProjectListItem(ProjectRead):
    member_count: int
    task_count: int


class ProjectTaskCounts(BaseModel):
    total: int
    todo: int
    in_progress: int
    completed: int


class ProjectMemberRead(BaseModel):
    user_id: int
    name: str
    email: EmailStr
    joined_at: datetime


class ProjectDetail(ProjectRead):
    members: list[ProjectMemberRead]
    task_counts: ProjectTaskCounts
