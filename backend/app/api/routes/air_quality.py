from fastapi import APIRouter, HTTPException, Query

from app.schemas.air_quality import AirQualityResponse
from app.services.air_quality.provider import (
    AirQualityProviderError,
    fetch_air_quality,
)


router = APIRouter(prefix="/air-quality", tags=["Air Quality"])


@router.get("/forecast", response_model=AirQualityResponse)
async def air_quality_forecast(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
    forecast_days: int = Query(default=3, ge=1, le=7),
):
    try:
        result = await fetch_air_quality(
            latitude,
            longitude,
            forecast_days,
        )
    except AirQualityProviderError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    return AirQualityResponse(**result)