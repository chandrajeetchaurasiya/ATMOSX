from datetime import datetime, timedelta, timezone
import math

import httpx

from app.services.weather.provider import WEATHER_DESCRIPTIONS

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

HOURLY_VARIABLES = ",".join([
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "precipitation",
    "rain",
    "snowfall",
    "weather_code",
    "wind_speed_10m",
    "wind_direction_10m",
    "pressure_msl",
    "cloud_cover",
])

DAILY_VARIABLES = ",".join([
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "rain_sum",
    "snowfall_sum",
    "wind_speed_10m_max",
    "wind_gusts_10m_max",
])


class HistoricalWeatherProviderError(Exception):
    """Historical weather provider or data validation error."""


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    result = float(value)
    return result if math.isfinite(result) else None


def _value(series, index):
    if not isinstance(series, list) or index >= len(series):
        return None
    return _number(series[index])


def _code(series, index):
    value = _value(series, index)
    if value is None or not value.is_integer():
        return None
    return int(value)


async def fetch_historical_weather(latitude: float, longitude: float, days: int = 7) -> dict:
    if days not in (7, 30):
        raise HistoricalWeatherProviderError("Historical range must be 7 or 30 days.")

    end = datetime.now(timezone.utc).date() - timedelta(days=5)
    start = end - timedelta(days=days - 1)

    params = {
        "latitude": latitude,
        "longitude": longitude,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "hourly": HOURLY_VARIABLES,
        "daily": DAILY_VARIABLES,
        "timezone": "auto",
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
    }

    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(15.0, connect=4.0),
            follow_redirects=False,
        ) as client:
            response = await client.get(ARCHIVE_URL, params=params)

            if response.status_code == 429:
                raise HistoricalWeatherProviderError(
                    "Historical provider is temporarily rate-limiting requests."
                )

            response.raise_for_status()
            payload = response.json()

    except HistoricalWeatherProviderError:
        raise
    except httpx.TimeoutException as exc:
        raise HistoricalWeatherProviderError(
            "Historical weather request timed out."
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HistoricalWeatherProviderError(
            "Historical provider returned an unsuccessful response."
        ) from exc
    except (httpx.RequestError, ValueError) as exc:
        raise HistoricalWeatherProviderError(
            "Unable to retrieve historical weather data."
        ) from exc

    if not isinstance(payload, dict):
        raise HistoricalWeatherProviderError("Provider returned invalid data.")

    timezone_name = payload.get("timezone")
    hourly = payload.get("hourly")
    daily = payload.get("daily")

    if not isinstance(timezone_name, str) or not timezone_name:
        raise HistoricalWeatherProviderError("Historical timezone is unavailable.")

    if not isinstance(hourly, dict) or not isinstance(hourly.get("time"), list):
        raise HistoricalWeatherProviderError("Historical hourly data is unavailable.")

    if not isinstance(daily, dict) or not isinstance(daily.get("time"), list):
        raise HistoricalWeatherProviderError("Historical daily data is unavailable.")

    hourly_points = []

    for index, timestamp in enumerate(hourly["time"]):
        if not isinstance(timestamp, str):
            continue

        code = _code(hourly.get("weather_code"), index)

        hourly_points.append({
            "time": timestamp,
            "temperature_c": _value(hourly.get("temperature_2m"), index),
            "feels_like_c": _value(hourly.get("apparent_temperature"), index),
            "humidity_pct": _value(hourly.get("relative_humidity_2m"), index),
            "precipitation_mm": _value(hourly.get("precipitation"), index),
            "rain_mm": _value(hourly.get("rain"), index),
            "snowfall_cm": _value(hourly.get("snowfall"), index),
            "weather_code": code,
            "weather_description": WEATHER_DESCRIPTIONS.get(code, "Conditions unavailable"),
            "wind_speed_kmh": _value(hourly.get("wind_speed_10m"), index),
            "wind_direction_deg": _value(hourly.get("wind_direction_10m"), index),
            "pressure_hpa": _value(hourly.get("pressure_msl"), index),
            "cloud_cover_pct": _value(hourly.get("cloud_cover"), index),
        })

    daily_points = []

    for index, date in enumerate(daily["time"]):
        if not isinstance(date, str):
            continue

        code = _code(daily.get("weather_code"), index)

        daily_points.append({
            "date": date,
            "weather_code": code,
            "weather_description": WEATHER_DESCRIPTIONS.get(code, "Conditions unavailable"),
            "temperature_max_c": _value(daily.get("temperature_2m_max"), index),
            "temperature_min_c": _value(daily.get("temperature_2m_min"), index),
            "precipitation_sum_mm": _value(daily.get("precipitation_sum"), index),
            "rain_sum_mm": _value(daily.get("rain_sum"), index),
            "snowfall_sum_cm": _value(daily.get("snowfall_sum"), index),
            "wind_speed_max_kmh": _value(daily.get("wind_speed_10m_max"), index),
            "wind_gusts_max_kmh": _value(daily.get("wind_gusts_10m_max"), index),
        })

    if not hourly_points or not daily_points:
        raise HistoricalWeatherProviderError("Provider returned an empty historical range.")

    return {
        "latitude": _number(payload.get("latitude")),
        "longitude": _number(payload.get("longitude")),
        "elevation_m": _number(payload.get("elevation")),
        "timezone": timezone_name,
        "requested_days": days,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "hourly": hourly_points,
        "daily": daily_points,
        "data_status": "historical_reanalysis",
        "provider": "Open-Meteo Historical Weather API",
        "dataset_note": (
            "Reanalysis/model-derived historical weather data; "
            "not guaranteed to represent direct station observations."
        ),
        "availability_note": (
            "The requested window ends five days before the current UTC date "
            "to allow for archive publication delay."
        ),
        "attribution": "Historical weather data by Open-Meteo.com",
    }