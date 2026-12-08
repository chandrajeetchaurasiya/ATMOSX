import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.geocoding import router as geocoding_router
from app.api.routes.weather import router as weather_router
from app.api.routes.history import router as history_router
from app.api.routes.air_quality import router as air_quality_router

app = FastAPI(
    title="ATMOSX API",
    description="Global Weather Intelligence Platform",
    version="0.3.0",
)

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "ATMOSX_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["Accept", "Content-Type"],
)

app.include_router(
    geocoding_router,
    prefix="/api/v1",
)

app.include_router(
    weather_router,
    prefix="/api/v1",
)


app.include_router(
    history_router,
    prefix="/api/v1",
)

app.include_router(
    air_quality_router,
    prefix="/api/v1",
)

@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy",
        "application": "ATMOSX",
        "version": app.version,
    }
