from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict

from app.services.weather.provider import (
    WeatherProviderError,
    fetch_current_weather,
    fetch_forecast,
)

router = APIRouter(prefix="/weather", tags=["Weather"])


class CurrentWeatherResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float | None
    longitude: float | None
    elevation_m: float | None
    timezone: str
    updated_at: str
    is_day: int | None
    weather_code: int | None
    weather_description: str
    temperature_c: float | None
    feels_like_c: float | None
    relative_humidity_pct: float | None
    wind_speed_kmh: float | None
    wind_direction_deg: float | None
    wind_gusts_kmh: float | None
    visibility_m: float | None
    pressure_hpa: float | None
    cloud_cover_pct: float | None
    precipitation_mm: float | None
    rain_mm: float | None
    showers_mm: float | None
    snowfall_cm: float | None
    data_status: str
    provider: str
    attribution: str



class ForecastHourlyPoint(BaseModel):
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


class ForecastDailyPoint(BaseModel):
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


class WeatherForecastResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float | None
    longitude: float | None
    elevation_m: float | None
    timezone: str
    forecast_reference_time: str | None
    hourly: list[ForecastHourlyPoint]
    daily: list[ForecastDailyPoint]
    data_status: str
    provider: str
    attribution: str
@router.get("/current", response_model=CurrentWeatherResponse)
async def current_weather(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
):
    try:
        result = await fetch_current_weather(latitude, longitude)
    except WeatherProviderError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    return CurrentWeatherResponse(**result)

@router.get("/forecast", response_model=WeatherForecastResponse)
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

    return WeatherForecastResponse(**result)
