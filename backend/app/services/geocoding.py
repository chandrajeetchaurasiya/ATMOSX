import httpx

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"


class GeocodingProviderError(Exception):
    pass


async def search_locations(
    name: str,
    count: int = 8,
    language: str = "en",
    country_code: str | None = None,
) -> list[dict]:
    params = {
        "name": name,
        "count": count,
        "language": language,
        "format": "json",
    }

    if country_code:
        params["countryCode"] = country_code.upper()

    timeout = httpx.Timeout(5.0, connect=2.0)

    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
        ) as client:
            response = await client.get(
                GEOCODING_URL,
                params=params,
            )

            if response.status_code == 429:
                raise GeocodingProviderError(
                    "The location provider is temporarily rate-limiting requests."
                )

            response.raise_for_status()
            payload = response.json()

    except GeocodingProviderError:
        raise
    except httpx.TimeoutException as exc:
        raise GeocodingProviderError(
            "The location provider request timed out."
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise GeocodingProviderError(
            "The location provider returned an unsuccessful response."
        ) from exc
    except (httpx.RequestError, ValueError) as exc:
        raise GeocodingProviderError(
            "Unable to retrieve location search results."
        ) from exc

    if not isinstance(payload, dict):
        raise GeocodingProviderError(
            "The location provider returned an invalid response."
        )

    results = payload.get("results") or []

    if not isinstance(results, list):
        raise GeocodingProviderError(
            "The location provider returned invalid location records."
        )

    return [
        {
            "id": item.get("id"),
            "name": item.get("name"),
            "latitude": item.get("latitude"),
            "longitude": item.get("longitude"),
            "elevation": item.get("elevation"),
            "feature_code": item.get("feature_code"),
            "country_code": item.get("country_code"),
            "country": item.get("country"),
            "admin1": item.get("admin1"),
            "admin2": item.get("admin2"),
            "admin3": item.get("admin3"),
            "timezone": item.get("timezone"),
            "population": item.get("population"),
        }
        for item in results
        if isinstance(item, dict)
        and isinstance(item.get("latitude"), (int, float))
        and isinstance(item.get("longitude"), (int, float))
    ]
