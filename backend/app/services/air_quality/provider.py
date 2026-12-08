from datetime import datetime, timezone
import math

import httpx


AIR_QUALITY_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"

POLLUTANT_VARIABLES = (
    "pm10",
    "pm2_5",
    "carbon_monoxide",
    "nitrogen_dioxide",
    "sulphur_dioxide",
    "ozone",
    "ammonia",
)

INDEX_VARIABLES = (
    "european_aqi",
    "us_aqi",
)

CURRENT_VARIABLES = ",".join(
    (*POLLUTANT_VARIABLES, *INDEX_VARIABLES)
)

HOURLY_VARIABLES = CURRENT_VARIABLES


class AirQualityProviderError(Exception):
    """Raised when the upstream air-quality provider returns unusable data."""


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None

    result = float(value)
    return result if math.isfinite(result) else None


def _reading(source, key):
    if not isinstance(source, dict):
        return None
    return _number(source.get(key))


def _hourly_value(source, key, index):
    values = source.get(key)

    if not isinstance(values, list) or index >= len(values):
        return None

    return _number(values[index])


def _build_reading(source):
    return {
        "pm10": _reading(source, "pm10"),
        "pm2_5": _reading(source, "pm2_5"),
        "carbon_monoxide": _reading(source, "carbon_monoxide"),
        "nitrogen_dioxide": _reading(source, "nitrogen_dioxide"),
        "sulphur_dioxide": _reading(source, "sulphur_dioxide"),
        "ozone": _reading(source, "ozone"),
        "ammonia": _reading(source, "ammonia"),
        "european_aqi": _reading(source, "european_aqi"),
        "us_aqi": _reading(source, "us_aqi"),
    }


async def fetch_air_quality(
    latitude: float,
    longitude: float,
    forecast_days: int = 3,
) -> dict:
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": CURRENT_VARIABLES,
        "hourly": HOURLY_VARIABLES,
        "forecast_days": forecast_days,
        "timezone": "auto",
        "domains": "auto",
    }

    timeout = httpx.Timeout(12.0, connect=4.0)

    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
        ) as client:
            response = await client.get(AIR_QUALITY_URL, params=params)

            if response.status_code == 429:
                raise AirQualityProviderError(
                    "The air-quality provider is temporarily rate-limiting requests."
                )

            response.raise_for_status()
            payload = response.json()

    except AirQualityProviderError:
        raise
    except httpx.TimeoutException as exc:
        raise AirQualityProviderError(
            "The air-quality provider request timed out."
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise AirQualityProviderError(
            "The air-quality provider returned an unsuccessful response."
        ) from exc
    except (httpx.RequestError, ValueError) as exc:
        raise AirQualityProviderError(
            "Unable to retrieve air-quality data from the provider."
        ) from exc

    if not isinstance(payload, dict):
        raise AirQualityProviderError(
            "The air-quality provider returned an invalid response."
        )

    timezone_name = payload.get("timezone")
    current = payload.get("current")
    hourly = payload.get("hourly")

    if not isinstance(timezone_name, str) or not timezone_name:
        raise AirQualityProviderError(
            "Air-quality timezone information is unavailable."
        )

    if not isinstance(current, dict):
        raise AirQualityProviderError(
            "Current modelled air-quality data is unavailable."
        )

    current_time = current.get("time")

    if not isinstance(current_time, str):
        raise AirQualityProviderError(
            "The provider returned invalid current-data time information."
        )

    if not isinstance(hourly, dict):
        raise AirQualityProviderError(
            "Hourly air-quality forecast data is unavailable."
        )

    times = hourly.get("time")

    if not isinstance(times, list) or not times:
        raise AirQualityProviderError(
            "The provider returned an empty hourly air-quality forecast."
        )

    hourly_points = []

    for index, timestamp in enumerate(times):
        if not isinstance(timestamp, str):
            continue

        values = {
            key: _hourly_value(hourly, key, index)
            for key in (*POLLUTANT_VARIABLES, *INDEX_VARIABLES)
        }

        hourly_points.append({
            "time": timestamp,
            **values,
        })

    if not hourly_points:
        raise AirQualityProviderError(
            "No usable hourly air-quality forecast records were returned."
        )

    units = payload.get("current_units")
    if not isinstance(units, dict):
        units = {}

    hourly_units = payload.get("hourly_units")
    if not isinstance(hourly_units, dict):
        hourly_units = {}

    safe_units = {
        key: value
        for key, value in units.items()
        if isinstance(key, str) and isinstance(value, str)
    }

    safe_hourly_units = {
        key: value
        for key, value in hourly_units.items()
        if isinstance(key, str) and isinstance(value, str)
    }

    return {
        "latitude": _number(payload.get("latitude")),
        "longitude": _number(payload.get("longitude")),
        "elevation_m": _number(payload.get("elevation")),
        "timezone": timezone_name,
        "current_valid_time": current_time,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "current": _build_reading(current),
        "hourly": hourly_points,
        "current_units": safe_units,
        "hourly_units": safe_hourly_units,
        "data_status": "modelled_air_quality_forecast",
        "measurement_type": "CAMS model output",
        "provider": "Open-Meteo Air Quality API",
        "model_source": (
            "Copernicus Atmosphere Monitoring Service (CAMS) "
            "European and global atmospheric composition models. "
            "The provider selects the applicable domain automatically."
        ),
        "attribution": (
            "Air-quality data: Copernicus Atmosphere Monitoring Service "
            "(CAMS) via Open-Meteo.com."
        ),
        "limitations": (
            "These are modelled grid-cell estimates, not direct monitoring-station "
            "measurements. Spatial and temporal resolution varies by model domain. "
            "European AQI and US AQI are not India's CPCB National AQI."
        ),
    }