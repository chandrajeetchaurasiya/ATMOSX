from pydantic import BaseModel, ConfigDict


class AirQualityReading(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pm10: float | None
    pm2_5: float | None
    carbon_monoxide: float | None
    nitrogen_dioxide: float | None
    sulphur_dioxide: float | None
    ozone: float | None
    ammonia: float | None
    european_aqi: float | None
    us_aqi: float | None


class HourlyAirQualityPoint(AirQualityReading):
    time: str


class AirQualityResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float | None
    longitude: float | None
    elevation_m: float | None
    timezone: str
    current_valid_time: str
    retrieved_at: str
    current: AirQualityReading
    hourly: list[HourlyAirQualityPoint]
    current_units: dict[str, str]
    hourly_units: dict[str, str]
    data_status: str
    measurement_type: str
    provider: str
    model_source: str
    attribution: str
    limitations: str