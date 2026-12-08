from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict

from app.services.weather.history import (
    HistoricalWeatherProviderError,
    fetch_historical_weather,
)

router = APIRouter(prefix="/weather", tags=["Weather History"])


class HistoricalHourlyPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")
    time: str
    temperature_c: float | None
    feels_like_c: float | None
    humidity_pct: float | None
    precipitation_mm: float | None
    rain_mm: float | None
    snowfall_cm: float | None
    weather_code: int | None
    weather_description: str
    wind_speed_kmh: float | None
    wind_direction_deg: float | None
    pressure_hpa: float | None
    cloud_cover_pct: float | None


class HistoricalDailyPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: str
    weather_code: int | None
    weather_description: str
    temperature_max_c: float | None
    temperature_min_c: float | None
    precipitation_sum_mm: float | None
    rain_sum_mm: float | None
    snowfall_sum_cm: float | None
    wind_speed_max_kmh: float | None
    wind_gusts_max_kmh: float | None


class HistoricalWeatherResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    latitude: float | None
    longitude: float | None
    elevation_m: float | None
    timezone: str
    requested_days: int
    start_date: str
    end_date: str
    hourly: list[HistoricalHourlyPoint]
    daily: list[HistoricalDailyPoint]
    data_status: str
    provider: str
    dataset_note: str
    availability_note: str
    attribution: str


@router.get("/history", response_model=HistoricalWeatherResponse)
async def historical_weather(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
    days: int = Query(default=7, ge=1, le=30),
):
    if days not in (7, 30):
        raise HTTPException(
            status_code=422,
            detail="Historical range must be 7 or 30 days.",
        )

    try:
        result = await fetch_historical_weather(latitude, longitude, days)
    except HistoricalWeatherProviderError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return HistoricalWeatherResponse(**result)