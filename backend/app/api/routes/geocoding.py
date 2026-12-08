from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict

from app.services.geocoding import (
    GeocodingProviderError,
    search_locations,
)

router = APIRouter(prefix="/geocoding", tags=["Geographic Search"])


class LocationResult(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: int
    name: str
    latitude: float
    longitude: float
    elevation: float | None = None
    feature_code: str | None = None
    country_code: str | None = None
    country: str | None = None
    admin1: str | None = None
    admin2: str | None = None
    admin3: str | None = None
    timezone: str | None = None
    population: int | None = None


class GeocodingResponse(BaseModel):
    results: list[LocationResult]
    provider: Literal["Open-Meteo Geocoding"] = "Open-Meteo Geocoding"
    attribution: str = "Location data based on GeoNames via Open-Meteo"


@router.get("/search", response_model=GeocodingResponse)
async def geocoding_search(
    q: str = Query(min_length=2, max_length=100),
    count: int = Query(default=8, ge=1, le=8),
    language: str = Query(default="en", min_length=2, max_length=5),
    country_code: str | None = Query(
        default=None,
        alias="countryCode",
        min_length=2,
        max_length=2,
        pattern=r"^[A-Za-z]{2}$",
    ),
):
    query = q.strip()

    if len(query) < 2:
        raise HTTPException(
            status_code=422,
            detail="Enter at least two characters.",
        )

    try:
        results = await search_locations(
            name=query,
            count=count,
            language=language,
            country_code=country_code,
        )
    except GeocodingProviderError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    return GeocodingResponse(results=results)
