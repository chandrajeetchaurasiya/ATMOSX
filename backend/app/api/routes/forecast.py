from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict

from app.services.weather.provider import (
    WeatherProviderError,
    fetch_forecast,
)

router = APIRouter(prefix="/weather", tags=["Weather"])


class HourlyForecastPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    time: str
    temperature_c: float | None
    feels_like_c: float | None
    humidity_pct: float | None
    precipitation_probability_pct: float | None
    precipitation_mm: float | None
    weather_code: int | None
    weather_description: str
    wind_speed_kmh: float | None
    wind_direction_deg: float | None
    visibility_m: float | None
    cloud_cover_pct: float | None


class DailyForecastPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: str
    weather_code: int | None
    weather_description: str
    temperature_max_c: float | None
    temperature_min_c: float | None
    precipitation_sum_mm: float | None
    precipitation_probability_max_pct: float | None
    sunrise: str | None
    sunset: str | None
    uv_index_max: float | None
    wind_speed_max_kmh: float | None


class ForecastResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float | None
    longitude: float | None
    elevation_m: float | None
    timezone: str
    forecast_reference_time: str | None
    hourly: list[HourlyForecastPoint]
    daily: list[DailyForecastPoint]
    data_status: str
    provider: str
    attribution: str


@router.get("/forecast", response_model=ForecastResponse)
async def weather_forecast(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
):
    try:
        result = await fetch_forecast(latitude, longitude)
    except WeatherProviderError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    return ForecastResponse(**result)
