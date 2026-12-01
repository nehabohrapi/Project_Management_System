from typing import Generic, TypeVar

from pydantic import BaseModel


DataT = TypeVar("DataT")
ItemT = TypeVar("ItemT")


class ApiResponse(BaseModel, Generic[DataT]):
    success: bool = True
    message: str
    data: DataT


class Pagination(BaseModel):
    page: int
    limit: int
    total: int
    total_pages: int


class PaginatedData(BaseModel, Generic[ItemT]):
    items: list[ItemT]
    pagination: Pagination
