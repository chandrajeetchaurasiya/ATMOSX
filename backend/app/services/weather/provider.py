from datetime import datetime
import math

import httpx

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"

CURRENT_VARIABLES = ",".join(
    [
        "temperature_2m",
        "relative_humidity_2m",
        "apparent_temperature",
        "is_day",
        "precipitation",
        "rain",
        "showers",
        "snowfall",
        "weather_code",
        "cloud_cover",
        "pressure_msl",
        "wind_speed_10m",
        "wind_direction_10m",
        "wind_gusts_10m",
    ]
)

WEATHER_DESCRIPTIONS = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snowfall",
    73: "Moderate snowfall",
    75: "Heavy snowfall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


class WeatherProviderError(Exception):
    """Raised when the upstream weather provider cannot return usable data."""


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None

    number = float(value)
    return number if math.isfinite(number) else None


def _nearest_visibility(current_time, hourly):
    if not isinstance(hourly, dict):
        return None

    times = hourly.get("time")
    values = hourly.get("visibility")

    if not isinstance(times, list) or not isinstance(values, list):
        return None

    if len(times) != len(values) or not times:
        return None

    try:
        target = datetime.fromisoformat(current_time)
        candidates = []

        for index, timestamp in enumerate(times):
            parsed = datetime.fromisoformat(timestamp)
            value = _number(values[index])

            if value is not None:
                candidates.append(
                    (abs((parsed - target).total_seconds()), value)
                )

        if not candidates:
            return None

        difference, visibility = min(candidates, key=lambda item: item[0])

        # Do not use a distant hourly value as if it were current.
        if difference > 60 * 60:
            return None

        return visibility

    except (TypeError, ValueError):
        return None


async def fetch_current_weather(latitude: float, longitude: float) -> dict:
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": CURRENT_VARIABLES,
        "hourly": "visibility",
        "forecast_days": 1,
        "timezone": "auto",
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
    }

    timeout = httpx.Timeout(8.0, connect=3.0)

    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
        ) as client:
            response = await client.get(WEATHER_URL, params=params)

            if response.status_code == 429:
                raise WeatherProviderError(
                    "The weather provider is temporarily rate-limiting requests."
                )

            response.raise_for_status()
            payload = response.json()

    except WeatherProviderError:
        raise
    except httpx.TimeoutException as exc:
        raise WeatherProviderError(
            "The weather provider request timed out."
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise WeatherProviderError(
            "The weather provider returned an unsuccessful response."
        ) from exc
    except (httpx.RequestError, ValueError) as exc:
        raise WeatherProviderError(
            "Unable to retrieve weather data from the provider."
        ) from exc

    if not isinstance(payload, dict):
        raise WeatherProviderError("The weather provider returned invalid data.")

    current = payload.get("current")

    if not isinstance(current, dict):
        raise WeatherProviderError(
            "Current weather conditions are unavailable for this location."
        )

    current_time = current.get("time")
    timezone = payload.get("timezone")

    if not isinstance(current_time, str) or not isinstance(timezone, str):
        raise WeatherProviderError(
            "The weather provider returned incomplete time information."
        )

    weather_code = current.get("weather_code")
    if isinstance(weather_code, bool) or not isinstance(weather_code, int):
        weather_code = None

    return {
        "latitude": _number(payload.get("latitude")),
        "longitude": _number(payload.get("longitude")),
        "elevation_m": _number(payload.get("elevation")),
        "timezone": timezone,
        "updated_at": current_time,
        "is_day": current.get("is_day") if current.get("is_day") in (0, 1) else None,
        "weather_code": weather_code,
        "weather_description": WEATHER_DESCRIPTIONS.get(
            weather_code, "Conditions unavailable"
        ),
        "temperature_c": _number(current.get("temperature_2m")),
        "feels_like_c": _number(current.get("apparent_temperature")),
        "relative_humidity_pct": _number(
            current.get("relative_humidity_2m")
        ),
        "wind_speed_kmh": _number(current.get("wind_speed_10m")),
        "wind_direction_deg": _number(current.get("wind_direction_10m")),
        "wind_gusts_kmh": _number(current.get("wind_gusts_10m")),
        "visibility_m": _nearest_visibility(
            current_time, payload.get("hourly")
        ),
        "pressure_hpa": _number(current.get("pressure_msl")),
        "cloud_cover_pct": _number(current.get("cloud_cover")),
        "precipitation_mm": _number(current.get("precipitation")),
        "rain_mm": _number(current.get("rain")),
        "showers_mm": _number(current.get("showers")),
        "snowfall_cm": _number(current.get("snowfall")),
        "data_status": "modelled_current_conditions",
        "provider": "Open-Meteo",
        "attribution": "Weather data by Open-Meteo.com",
    }

FORECAST_HOURLY_VARIABLES = ",".join(
    [
        "temperature_2m",
        "relative_humidity_2m",
        "apparent_temperature",
        "precipitation_probability",
        "precipitation",
        "weather_code",
        "wind_speed_10m",
        "wind_direction_10m",
        "visibility",
        "cloud_cover",
    ]
)

FORECAST_DAILY_VARIABLES = ",".join(
    [
        "weather_code",
        "temperature_2m_max",
        "temperature_2m_min",
        "precipitation_sum",
        "precipitation_probability_max",
        "sunrise",
        "sunset",
        "uv_index_max",
        "wind_speed_10m_max",
    ]
)


def _forecast_item(series, index):
    if not isinstance(series, list) or index >= len(series):
        return None
    return _number(series[index])


def _forecast_weather_code(series, index):
    value = _forecast_item(series, index)
    if value is None or not value.is_integer():
        return None
    return int(value)


async def fetch_forecast(latitude: float, longitude: float) -> dict:
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": "temperature_2m",
        "hourly": FORECAST_HOURLY_VARIABLES,
        "daily": FORECAST_DAILY_VARIABLES,
        "forecast_days": 7,
        "timezone": "auto",
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
    }

    timeout = httpx.Timeout(10.0, connect=3.0)

    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
        ) as client:
            response = await client.get(WEATHER_URL, params=params)

            if response.status_code == 429:
                raise WeatherProviderError(
                    "The weather provider is temporarily rate-limiting requests."
                )

            response.raise_for_status()
            payload = response.json()

    except WeatherProviderError:
        raise
    except httpx.TimeoutException as exc:
        raise WeatherProviderError(
            "The forecast provider request timed out."
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise WeatherProviderError(
            "The forecast provider returned an unsuccessful response."
        ) from exc
    except (httpx.RequestError, ValueError) as exc:
        raise WeatherProviderError(
            "Unable to retrieve forecast data from the provider."
        ) from exc

    if not isinstance(payload, dict):
        raise WeatherProviderError("The forecast provider returned invalid data.")

    timezone = payload.get("timezone")
    hourly = payload.get("hourly")
    daily = payload.get("daily")
    current = payload.get("current")

    if not isinstance(timezone, str):
        raise WeatherProviderError("Forecast timezone information is unavailable.")

    if not isinstance(hourly, dict) or not isinstance(hourly.get("time"), list):
        raise WeatherProviderError("Hourly forecast data is unavailable.")

    if not isinstance(daily, dict) or not isinstance(daily.get("time"), list):
        raise WeatherProviderError("Daily forecast data is unavailable.")

    hourly_points = []
    hourly_times = hourly["time"]

    for index, timestamp in enumerate(hourly_times):
        if not isinstance(timestamp, str):
            continue

        code = _forecast_weather_code(hourly.get("weather_code"), index)

        hourly_points.append(
            {
                "time": timestamp,
                "temperature_c": _forecast_item(
                    hourly.get("temperature_2m"), index
                ),
                "feels_like_c": _forecast_item(
                    hourly.get("apparent_temperature"), index
                ),
                "humidity_pct": _forecast_item(
                    hourly.get("relative_humidity_2m"), index
                ),
                "precipitation_probability_pct": _forecast_item(
                    hourly.get("precipitation_probability"), index
                ),
                "precipitation_mm": _forecast_item(
                    hourly.get("precipitation"), index
                ),
                "weather_code": code,
                "weather_description": WEATHER_DESCRIPTIONS.get(
                    code, "Conditions unavailable"
                ),
                "wind_speed_kmh": _forecast_item(
                    hourly.get("wind_speed_10m"), index
                ),
                "wind_direction_deg": _forecast_item(
                    hourly.get("wind_direction_10m"), index
                ),
                "visibility_m": _forecast_item(
                    hourly.get("visibility"), index
                ),
                "cloud_cover_pct": _forecast_item(
                    hourly.get("cloud_cover"), index
                ),
            }
        )

    daily_points = []
    daily_times = daily["time"]

    for index, date in enumerate(daily_times):
        if not isinstance(date, str):
            continue

        code = _forecast_weather_code(daily.get("weather_code"), index)

        def daily_text(key):
            values = daily.get(key)
            if not isinstance(values, list) or index >= len(values):
                return None
            value = values[index]
            return value if isinstance(value, str) else None

        daily_points.append(
            {
                "date": date,
                "weather_code": code,
                "weather_description": WEATHER_DESCRIPTIONS.get(
                    code, "Conditions unavailable"
                ),
                "temperature_max_c": _forecast_item(
                    daily.get("temperature_2m_max"), index
                ),
                "temperature_min_c": _forecast_item(
                    daily.get("temperature_2m_min"), index
                ),
                "precipitation_sum_mm": _forecast_item(
                    daily.get("precipitation_sum"), index
                ),
                "precipitation_probability_max_pct": _forecast_item(
                    daily.get("precipitation_probability_max"), index
                ),
                "sunrise": daily_text("sunrise"),
                "sunset": daily_text("sunset"),
                "uv_index_max": _forecast_item(
                    daily.get("uv_index_max"), index
                ),
                "wind_speed_max_kmh": _forecast_item(
                    daily.get("wind_speed_10m_max"), index
                ),
            }
        )

    if not hourly_points or not daily_points:
        raise WeatherProviderError("The provider returned an empty forecast.")

    current_time = current.get("time") if isinstance(current, dict) else None

    return {
        "latitude": _number(payload.get("latitude")),
        "longitude": _number(payload.get("longitude")),
        "elevation_m": _number(payload.get("elevation")),
        "timezone": timezone,
        "forecast_reference_time": (
            current_time if isinstance(current_time, str) else None
        ),
        "hourly": hourly_points,
        "daily": daily_points,
        "data_status": "model_forecast",
        "provider": "Open-Meteo",
        "attribution": "Weather forecast by Open-Meteo.com",
    }
