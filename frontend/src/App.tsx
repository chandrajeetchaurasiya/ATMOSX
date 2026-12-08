import { useEffect, useMemo, useRef, useState } from 'react'
import { BufferGeometry, FileLoader, Float32BufferAttribute, SRGBColorSpace, TextureLoader } from 'three'
import type { Group } from 'three'
import { Canvas, useFrame, useLoader } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import {
  Activity, Bell, Bookmark, ChevronDown, Cloud, CloudRain,
  Compass, Droplets, Eye, Gauge, Globe2, Layers3, Map,
  Menu, Search, Settings2, ShieldCheck, Sun, Thermometer,
  Wind, Zap
} from 'lucide-react'
import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import type { Map as MapLibreMapInstance, MapMouseEvent } from 'maplibre-gl'
import { feature as topoFeature, mesh as topoMesh } from 'topojson-client'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'

type CountrySelection = {
  name: string
  latitude: number
  longitude: number
  coordinateType: 'clicked' | 'geocoded'
}

type GeocodingResult = {
  id: number
  name: string
  latitude: number
  longitude: number
  country: string
  country_code: string
  admin1: string | null
  admin2: string | null
  timezone: string | null
  population: number | null
  feature_code: string | null
}

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

type CurrentWeather = {
  latitude: number | null
  longitude: number | null
  elevation_m: number | null
  timezone: string
  updated_at: string
  is_day: number | null
  weather_code: number | null
  weather_description: string
  temperature_c: number | null
  feels_like_c: number | null
  relative_humidity_pct: number | null
  wind_speed_kmh: number | null
  wind_direction_deg: number | null
  wind_gusts_kmh: number | null
  visibility_m: number | null
  pressure_hpa: number | null
  cloud_cover_pct: number | null
  precipitation_mm: number | null
  rain_mm: number | null
  showers_mm: number | null
  snowfall_cm: number | null
  data_status: string
  provider: string
  attribution: string
}
type HourlyForecastPoint = {
  time: string
  temperature_c: number | null
  feels_like_c: number | null
  humidity_pct: number | null
  precipitation_probability_pct: number | null
  precipitation_mm: number | null
  weather_code: number | null
  weather_description: string
  wind_speed_kmh: number | null
  wind_direction_deg: number | null
  visibility_m: number | null
  cloud_cover_pct: number | null
}

type DailyForecastPoint = {
  date: string
  weather_code: number | null
  weather_description: string
  temperature_max_c: number | null
  temperature_min_c: number | null
  precipitation_sum_mm: number | null
  precipitation_probability_max_pct: number | null
  sunrise: string | null
  sunset: string | null
  uv_index_max: number | null
  wind_speed_max_kmh: number | null
}

type ForecastResponse = {
  latitude: number | null
  longitude: number | null
  elevation_m: number | null
  timezone: string
  forecast_reference_time: string | null
  hourly: HourlyForecastPoint[]
  daily: DailyForecastPoint[]
  data_status: string
  provider: string
  attribution: string
}

function formatForecastDay(date: string) {
  const parsed = new Date(`${date}T12:00:00Z`)

  if (Number.isNaN(parsed.getTime())) {
    return date
  }

  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  })
}
type HistoricalHourlyPoint = {
  time: string
  temperature_c: number | null
  feels_like_c: number | null
  humidity_pct: number | null
  precipitation_mm: number | null
  rain_mm: number | null
  snowfall_cm: number | null
  weather_code: number | null
  weather_description: string
  wind_speed_kmh: number | null
  wind_direction_deg: number | null
  pressure_hpa: number | null
  cloud_cover_pct: number | null
}

type HistoricalDailyPoint = {
  date: string
  weather_code: number | null
  weather_description: string
  temperature_max_c: number | null
  temperature_min_c: number | null
  precipitation_sum_mm: number | null
  rain_sum_mm: number | null
  snowfall_sum_cm: number | null
  wind_speed_max_kmh: number | null
  wind_gusts_max_kmh: number | null
}

type HistoricalWeatherResponse = {
  latitude: number | null
  longitude: number | null
  elevation_m: number | null
  timezone: string
  requested_days: number
  start_date: string
  end_date: string
  hourly: HistoricalHourlyPoint[]
  daily: HistoricalDailyPoint[]
  data_status: string
  provider: string
  dataset_note: string
  availability_note: string
  attribution: string
}
type AirQualityReading = {
  pm10: number | null
  pm2_5: number | null
  carbon_monoxide: number | null
  nitrogen_dioxide: number | null
  sulphur_dioxide: number | null
  ozone: number | null
  ammonia: number | null
  european_aqi: number | null
  us_aqi: number | null
}

type HourlyAirQualityPoint = AirQualityReading & {
  time: string
}

type AirQualityResponse = {
  latitude: number | null
  longitude: number | null
  elevation_m: number | null
  timezone: string
  current_valid_time: string
  retrieved_at: string
  current: AirQualityReading
  hourly: HourlyAirQualityPoint[]
  current_units: Record<string, string>
  hourly_units: Record<string, string>
  data_status: string
  measurement_type: string
  provider: string
  model_source: string
  attribution: string
  limitations: string
}

function formatAirQualityTimestamp(value: string, timezone?: string) {
  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) {
    return value
  }

  try {
    return parsed.toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      ...(timezone ? { timeZone: timezone } : {})
    })
  } catch {
    return value
  }
}

type RotationTarget = {
  current: { x: number; y: number } | null
}

const navigation = [
  { label: 'Overview', icon: Globe2 },
  { label: 'World Explorer', icon: Map },
  { label: 'Location Weather', icon: Cloud },
  { label: 'Forecast & History', icon: Activity },
  { label: 'Weather Maps', icon: Layers3 },
  { label: 'Air Quality', icon: Wind },
  { label: 'Alerts & Disasters', icon: Bell },
  { label: 'Intelligence', icon: Gauge },
]

const layers = [
  { label: 'Temperature', icon: Thermometer },
  { label: 'Precipitation', icon: CloudRain },
  { label: 'Wind flow', icon: Wind },
  { label: 'Cloud cover', icon: Cloud },
  { label: 'Air quality', icon: Activity },
]


function CountryBoundaries({ selectedName }: { selectedName: string | null }) {
  const rawData = useLoader(FileLoader, '/data/countries-50m.json') as string

  const geometry = useMemo(() => {
    const topology = JSON.parse(rawData)
    const countries = topology.objects.countries
    const selectedFeature = selectedName
      ? countries.geometries.find(
          (item: any) => item.properties?.name === selectedName
        )
      : null

    if (!selectedFeature) {
      return null
    }

    const selectedBoundary = topoMesh(
      topology,
      countries,
      (a, b) => a === selectedFeature || b === selectedFeature
    ) as unknown as { coordinates: number[][][] }

    const positions: number[] = []
    const radius = 1.012

    const toPosition = (coordinate: number[]) => {
      const lon = (coordinate[0] * Math.PI) / 180
      const lat = (coordinate[1] * Math.PI) / 180
      const cosLat = Math.cos(lat)

      return [
        -radius * cosLat * Math.sin(lon),
        radius * Math.sin(lat),
        radius * cosLat * Math.cos(lon)
      ]
    }

    for (const line of selectedBoundary.coordinates) {
      for (let i = 1; i < line.length; i++) {
        const start = toPosition(line[i - 1])
        const end = toPosition(line[i])

        positions.push(
          start[0], start[1], start[2],
          end[0], end[1], end[2]
        )
      }
    }

    const result = new BufferGeometry()
    result.setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3)
    )

    return result
  }, [rawData, selectedName])

  return (
    <>
      <CountryBaseBoundaries rawData={rawData} />

      {geometry && (
        <lineSegments geometry={geometry}>
          <lineBasicMaterial
            color="#54d7ff"
            transparent
            opacity={0.98}
            depthWrite={false}
          />
        </lineSegments>
      )}
    </>
  )
}

function CountryBaseBoundaries({ rawData }: { rawData: string }) {
  const geometry = useMemo(() => {
    const topology = JSON.parse(rawData)
    const boundaries = topoMesh(
      topology,
      topology.objects.countries
    ) as unknown as { coordinates: number[][][] }

    const positions: number[] = []
    const radius = 1.008

    const toPosition = (coordinate: number[]) => {
      const lon = (coordinate[0] * Math.PI) / 180
      const lat = (coordinate[1] * Math.PI) / 180
      const cosLat = Math.cos(lat)

      return [
        -radius * cosLat * Math.sin(lon),
        radius * Math.sin(lat),
        radius * cosLat * Math.cos(lon)
      ]
    }

    for (const line of boundaries.coordinates) {
      for (let i = 1; i < line.length; i++) {
        const start = toPosition(line[i - 1])
        const end = toPosition(line[i])

        positions.push(
          start[0], start[1], start[2],
          end[0], end[1], end[2]
        )
      }
    }

    const result = new BufferGeometry()
    result.setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3)
    )

    return result
  }, [rawData])

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial
        color="#b8d9ec"
        transparent
        opacity={0.48}
        depthWrite={false}
      />
    </lineSegments>
  )
}

function shortestAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

function Earth({
  selectedCountry,
  onCountrySelect,
  rotationTarget
}: {
  selectedCountry: CountrySelection | null
  onCountrySelect: (selection: CountrySelection) => void
  rotationTarget: RotationTarget
}) {
  const globe = useRef<Group>(null)
  const earthTexture = useLoader(TextureLoader, '/textures/earth-day.jpg')
  const rawData = useLoader(FileLoader, '/data/countries-50m.json') as string

  earthTexture.colorSpace = SRGBColorSpace

  const countryFeatures = useMemo(() => {
    const topology = JSON.parse(rawData)
    const collection = topoFeature(
      topology,
      topology.objects.countries
    ) as any

    return collection.features
  }, [rawData])

  useEffect(() => {
    if (!selectedCountry) {
      rotationTarget.current = null
      return
    }

    rotationTarget.current = {
      x: selectedCountry.latitude * Math.PI / 180,
      y: selectedCountry.longitude * Math.PI / 180
    }
  }, [selectedCountry, rotationTarget])

  const handleCountryClick = (event: any) => {
    event.stopPropagation()

    if (!globe.current) return

    const localPoint = globe.current.worldToLocal(event.point.clone())

    const latitude = Math.asin(
      Math.max(-1, Math.min(1, localPoint.y))
    ) * 180 / Math.PI

    const longitude = Math.atan2(
      -localPoint.x,
      localPoint.z
    ) * 180 / Math.PI

    const selectedFeature = countryFeatures.find((feature: any) =>
      booleanPointInPolygon([longitude, latitude], feature)
    )

    const name = selectedFeature?.properties?.name

    if (name) {
      onCountrySelect({
        name,
        latitude,
        longitude,
        coordinateType: 'clicked'
      })
    }
  }

  useFrame((_, delta) => {
    if (!globe.current) return

    const target = rotationTarget.current

    if (target) {
      const current = globe.current.rotation
      const alpha = 1 - Math.exp(-4.5 * delta)

      const differenceX = shortestAngle(target.x - current.x)
      const differenceY = shortestAngle(target.y - current.y)

      current.x += differenceX * alpha
      current.y += differenceY * alpha

      if (
        Math.abs(differenceX) < 0.001 &&
        Math.abs(differenceY) < 0.001
      ) {
        current.x = target.x
        current.y = target.y
        rotationTarget.current = null
      }
    } else {
      globe.current.rotation.y += delta * 0.035
    }
  })

  return (
    <group>
      <group ref={globe}>
        <mesh onClick={handleCountryClick}>
          <sphereGeometry args={[1, 96, 96]} />
          <meshStandardMaterial
            map={earthTexture}
            roughness={1}
            metalness={0}
          />
        </mesh>

        <CountryBoundaries selectedName={selectedCountry?.name ?? null} />
      </group>

      <mesh scale={1.055}>
        <sphereGeometry args={[1, 64, 64]} />
        <meshBasicMaterial
          color="#43a9ff"
          transparent
          opacity={0.035}
          side={2}
        />
      </mesh>
    </group>
  )
}

function EarthScene({
  selectedCountry,
  onCountrySelect
}: {
  selectedCountry: CountrySelection | null
  onCountrySelect: (selection: CountrySelection) => void
}) {
  const rotationTarget = useRef<{ x: number; y: number } | null>(null)

  return (
    <Canvas camera={{ position: [0, 0, 2.9], fov: 42 }} dpr={[1, 1.7]}>
      <ambientLight intensity={0.9} />
      <directionalLight position={[4, 2, 3]} intensity={1.7} color="#d7edff" />
      <pointLight position={[-3, -1, -2]} intensity={1.2} color="#268bff" />

      <Stars radius={80} depth={45} count={1000} factor={2} fade speed={0.3} />

      <Earth
        selectedCountry={selectedCountry}
        onCountrySelect={onCountrySelect}
        rotationTarget={rotationTarget}
      />

      <OrbitControls
        enablePan={false}
        minDistance={2.0}
        maxDistance={4.5}
        enableDamping
        dampingFactor={0.05}
        onStart={() => {
          rotationTarget.current = null
        }}
      />
    </Canvas>
  )
}


function WeatherMapWorkspace({
  selectedCountry,
  onLocationSelect
}: {
  selectedCountry: CountrySelection | null
  onLocationSelect: (selection: CountrySelection) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMapInstance | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const onLocationSelectRef = useRef(onLocationSelect)

  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [radarStatus, setRadarStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [radarFrames, setRadarFrames] = useState<{ time: number; path: string }[]>([])
  const [radarHost, setRadarHost] = useState('')
  const [activeRadarFrame, setActiveRadarFrame] = useState(0)
  const [radarEnabled, setRadarEnabled] = useState(true)
  const [radarPlaying, setRadarPlaying] = useState(false)

  const [weatherLayer, setWeatherLayer] = useState<
    'none' | 'tmp2m' | 'precip' | 'pressure' | 'wind'
  >('tmp2m')

  const [weatherMapTime, setWeatherMapTime] = useState(() =>
    new Date().toISOString().slice(0, 13).replace(/[-T]/g, '')
  )

  const [weatherForecastHour, setWeatherForecastHour] = useState(0)
  const [weatherOpacity, setWeatherOpacity] = useState(68)

  const weatherTileTime = useMemo(() => {
    const year = Number(weatherMapTime.slice(0, 4))
    const month = Number(weatherMapTime.slice(4, 6))
    const day = Number(weatherMapTime.slice(6, 8))
    const hour = Number(weatherMapTime.slice(8, 10))

    const timestamp =
      Date.UTC(year, month - 1, day, hour) +
      weatherForecastHour * 60 * 60 * 1000

    const date = new Date(timestamp)

    return [
      date.getUTCFullYear(),
      String(date.getUTCMonth() + 1).padStart(2, '0'),
      String(date.getUTCDate()).padStart(2, '0'),
      String(date.getUTCHours()).padStart(2, '0')
    ].join('')
  }, [weatherMapTime, weatherForecastHour])

  onLocationSelectRef.current = onLocationSelect

  useEffect(() => {
    const updateWeatherMapTime = () => {
      const timestamp = new Date()
        .toISOString()
        .slice(0, 13)
        .replace(/[-T]/g, '')

      setWeatherMapTime(current =>
        current === timestamp ? current : timestamp
      )
    }

    const timer = setInterval(updateWeatherMapTime, 30_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!containerRef.current) return

    const map = new MapLibreMap({
      container: containerRef.current,
      center: [78.9629, 20.5937],
      zoom: 4.2,
      minZoom: 2,
      maxZoom: 18,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          openstreetmap: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors'
          }
        },
        layers: [
          {
            id: 'openstreetmap-raster',
            type: 'raster',
            source: 'openstreetmap',
            minzoom: 0,
            maxzoom: 19
          }
        ]
      }
    })

    mapRef.current = map

    map.addControl(
      new NavigationControl({ showCompass: true, showZoom: true }),
      'top-right'
    )

    let disposed = false
    let refreshTimer: ReturnType<typeof setInterval> | undefined
    const controller = new AbortController()

    const loadRadarFrames = async () => {
      try {
        const response = await fetch(
          'https://api.rainviewer.com/public/weather-maps.json',
          { signal: controller.signal }
        )

        if (!response.ok) {
          throw new Error(`Radar service returned HTTP ${response.status}`)
        }

        const payload = await response.json()

        if (
          typeof payload.host !== 'string' ||
          !payload.host.startsWith('https://') ||
          !Array.isArray(payload.radar?.past)
        ) {
          throw new Error('Invalid radar manifest')
        }

        const frames = payload.radar.past.filter(
          (frame: { time?: unknown; path?: unknown }) =>
            Number.isFinite(frame.time) &&
            typeof frame.path === 'string' &&
            frame.path.startsWith('/v2/radar/')
        ) as { time: number; path: string }[]

        if (frames.length === 0) {
          throw new Error('No historical radar frames available')
        }

        if (disposed) return

        setRadarHost(payload.host.replace(/\/$/, ''))
        setRadarFrames(frames)
        setActiveRadarFrame(frames.length - 1)
        setRadarStatus('ready')
      } catch (error) {
        if (disposed || controller.signal.aborted) return
        console.error('RainViewer radar loading failed:', error)
        setRadarStatus('error')
      }
    }

    map.on('load', () => {
      if (disposed) return
      setMapStatus('ready')
      void loadRadarFrames()
      refreshTimer = setInterval(() => {
        void loadRadarFrames()
      }, 10 * 60 * 1000)
    })

    map.on('error', () => {
      if (!disposed && !map.isStyleLoaded()) {
        setMapStatus('error')
      }
    })

    map.on('click', (event: MapMouseEvent) => {
      const latitude = event.lngLat.lat
      const longitude = event.lngLat.lng

      if (markerRef.current) {
        markerRef.current.setLngLat([longitude, latitude])
      } else {
        markerRef.current = new Marker({ color: '#61c8ff' })
          .setLngLat([longitude, latitude])
          .addTo(map)
      }

      onLocationSelectRef.current({
        name: 'Map-selected location',
        latitude,
        longitude,
        coordinateType: 'clicked'
      })
    })

    return () => {
      disposed = true
      controller.abort()
      if (refreshTimer) clearInterval(refreshTimer)
      markerRef.current?.remove()
      markerRef.current = null
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return

    if (map.getLayer('rainviewer-radar-layer')) {
      map.removeLayer('rainviewer-radar-layer')
    }

    if (map.getSource('rainviewer-radar')) {
      map.removeSource('rainviewer-radar')
    }

    const frame = radarFrames[activeRadarFrame]

    if (!radarEnabled || !frame || !radarHost) return

    map.addSource('rainviewer-radar', {
      type: 'raster',
      tiles: [
        `${radarHost}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`
      ],
      tileSize: 256,
      maxzoom: 7,
      attribution: 'Weather radar © RainViewer'
    })

    map.addLayer({
      id: 'rainviewer-radar-layer',
      type: 'raster',
      source: 'rainviewer-radar',
      paint: {
        'raster-opacity': 0.78,
        'raster-fade-duration': 250
      },
      minzoom: 0,
      maxzoom: 18
    })
  }, [radarFrames, activeRadarFrame, radarHost, radarEnabled])

  useEffect(() => {
    const map = mapRef.current

    if (!map || mapStatus !== 'ready' || !map.isStyleLoaded()) return

    const sourceId = 'weather-api-map-source'
    const layerId = 'weather-api-map-layer'

    if (weatherLayer === 'none') {
      if (map.getLayer(layerId)) map.removeLayer(layerId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
      return
    }

    const tileUrl =
      `https://weathermaps.weatherapi.com/${weatherLayer}/tiles/${weatherTileTime}/{z}/{x}/{y}.png`

    const existingSource = map.getSource(sourceId) as
      | { setTiles?: (tiles: string[]) => unknown }
      | undefined

    if (existingSource && typeof existingSource.setTiles === 'function') {
      existingSource.setTiles([tileUrl])

      if (!map.getLayer(layerId)) {
        map.addLayer({
          id: layerId,
          type: 'raster',
          source: sourceId,
          paint: {
            'raster-opacity': weatherOpacity / 100,
            'raster-fade-duration': 250
          },
          minzoom: 0,
          maxzoom: 18
        })
      }

      return
    }

    if (map.getLayer(layerId)) map.removeLayer(layerId)
    if (map.getSource(sourceId)) map.removeSource(sourceId)

    map.addSource(sourceId, {
      type: 'raster',
      tiles: [tileUrl],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 18,
      attribution: 'Weather map data ' + String.fromCharCode(169) + ' WeatherAPI.com'
    })

    map.addLayer({
      id: layerId,
      type: 'raster',
      source: sourceId,
      paint: {
        'raster-opacity': weatherOpacity / 100,
        'raster-fade-duration': 250
      },
      minzoom: 0,
      maxzoom: 18
    })
  }, [mapStatus, weatherLayer, weatherTileTime])

  useEffect(() => {
    const map = mapRef.current
    const layerId = 'weather-api-map-layer'

    if (!map || !map.getLayer(layerId)) return

    map.setPaintProperty(
      layerId,
      'raster-opacity',
      weatherOpacity / 100
    )
  }, [weatherOpacity, mapStatus])

  useEffect(() => {
    if (!radarPlaying || radarFrames.length < 2) return

    const timer = setInterval(() => {
      setActiveRadarFrame(current =>
        current >= radarFrames.length - 1 ? 0 : current + 1
      )
    }, 700)

    return () => clearInterval(timer)
  }, [radarPlaying, radarFrames.length])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !selectedCountry) return

    const coordinates: [number, number] = [
      selectedCountry.longitude,
      selectedCountry.latitude
    ]

    map.flyTo({
      center: coordinates,
      zoom: Math.max(map.getZoom(), 7),
      duration: 1100
    })

    if (markerRef.current) {
      markerRef.current.setLngLat(coordinates)
    } else {
      markerRef.current = new Marker({ color: '#61c8ff' })
        .setLngLat(coordinates)
        .addTo(map)
    }
  }, [
    selectedCountry?.latitude,
    selectedCountry?.longitude,
    selectedCountry?.name
  ])

  const currentFrame = radarFrames[activeRadarFrame]

  return (
    <section className="weather-map-workspace">
      <div className="workspace-panel-heading weather-map-heading">
        <div>
          <span className="section-kicker">GEOSPATIAL WEATHER PLATFORM</span>
          <h2>Interactive Weather Map</h2>
          <p>Explore locations and historical precipitation radar.</p>
        </div>
        <Map size={22} />
      </div>

      <div className="weather-map-toolbar">
        <div>
          <span className="weather-map-label">SELECTED LOCATION</span>
          <strong>{selectedCountry?.name ?? 'No location selected'}</strong>
          <span className="weather-map-coordinates">
            {selectedCountry
              ? `${selectedCountry.latitude.toFixed(4)}°, ${selectedCountry.longitude.toFixed(4)}°`
              : 'Click anywhere on the map to select coordinates'}
          </span>
        </div>

        <div className={`weather-map-status weather-map-status-${mapStatus}`}>
          <span />
          {mapStatus === 'ready'
            ? 'Map ready'
            : mapStatus === 'error'
              ? 'Tile loading issue'
              : 'Loading map'}
        </div>
      </div>

      <div className="weather-map-layer-panel">
        <div className="weather-map-layer-heading">
          <div>
            <span className="weather-map-label">LIVE WEATHER OVERLAYS</span>
            <strong>Global weather layers</strong>
            <span>Hourly weather map tiles from WeatherAPI.com</span>
          </div>

          <span className={`weather-map-layer-indicator ${
            weatherLayer === 'none' ? 'inactive' : 'active'
          }`}>
            {weatherLayer === 'none' ? 'Overlay hidden' : 'Overlay enabled'}
          </span>
        </div>

        <div className="weather-map-layer-controls">
          <label htmlFor="weather-map-layer-select">Map layer</label>

          <select
            id="weather-map-layer-select"
            value={weatherLayer}
            onChange={event =>
              setWeatherLayer(
                event.target.value as
                  | 'none'
                  | 'tmp2m'
                  | 'precip'
                  | 'pressure'
                  | 'wind'
              )
            }
          >
            <option value="none">No weather overlay</option>
            <option value="tmp2m">Temperature at 2 m</option>
            <option value="precip">Precipitation</option>
            <option value="pressure">Atmospheric pressure</option>
            <option value="wind">Wind speed</option>
          </select>

          <div className="weather-map-forecast-timeline">
            <div className="weather-map-control-heading">
              <label htmlFor="weather-forecast-hour">
                Forecast timeline
              </label>
              <div className="weather-map-heading-actions">
                <strong>
                  {weatherForecastHour === 0
                    ? 'Current hour'
                    : `+${weatherForecastHour} hours`}
                </strong>
                <button
                  type="button"
                  className="weather-map-reset-button"
                  disabled={weatherLayer === 'none' || weatherForecastHour === 0}
                  onClick={() => setWeatherForecastHour(0)}
                >
                  Reset
                </button>
              </div>
            </div>

            <input
              id="weather-forecast-hour"
              type="range"
              min="0"
              max="72"
              step="1"
              value={weatherForecastHour}
              disabled={weatherLayer === 'none'}
              onChange={event =>
                setWeatherForecastHour(Number(event.target.value))
              }
              aria-label="Weather map forecast hour"
            />

            <div className="weather-map-quick-presets">
              {[
                { label: 'Now', hour: 0 },
                { label: '+6h', hour: 6 },
                { label: '+12h', hour: 12 },
                { label: '+24h', hour: 24 },
                { label: '+48h', hour: 48 },
                { label: '+72h', hour: 72 }
              ].map(preset => (
                <button
                  key={preset.hour}
                  type="button"
                  className={`weather-map-preset-button ${
                    weatherForecastHour === preset.hour ? 'selected' : ''
                  }`}
                  disabled={weatherLayer === 'none'}
                  aria-pressed={weatherForecastHour === preset.hour}
                  onClick={() => setWeatherForecastHour(preset.hour)}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="weather-map-timeline-labels">
              <span>Now</span>
              <span>+24h</span>
              <span>+48h</span>
              <span>+72h</span>
            </div>

            <div className="weather-map-valid-time">
              <span>Forecast valid time</span>
              <strong>
                {weatherTileTime.slice(0, 4)}-
                {weatherTileTime.slice(4, 6)}-
                {weatherTileTime.slice(6, 8)}{' '}
                {weatherTileTime.slice(8, 10)}:00 UTC
              </strong>
              <span className="weather-map-time-note">
                The tile endpoint does not expose a separate publication or update timestamp.
              </span>
            </div>
          </div>

          <div className="weather-map-opacity-control">
            <div className="weather-map-control-heading">
              <label htmlFor="weather-map-opacity">
                Overlay opacity
              </label>
              <div className="weather-map-heading-actions">
                <strong>{weatherOpacity}%</strong>
                <button
                  type="button"
                  className="weather-map-reset-button"
                  disabled={weatherLayer === 'none' || weatherOpacity === 68}
                  onClick={() => setWeatherOpacity(68)}
                >
                  Reset
                </button>
              </div>
            </div>

            <input
              id="weather-map-opacity"
              type="range"
              min="0"
              max="100"
              step="1"
              value={weatherOpacity}
              disabled={weatherLayer === 'none'}
              onChange={event =>
                setWeatherOpacity(Number(event.target.value))
              }
              aria-label="Weather map overlay opacity"
            />
          </div>
        </div>

        <div className="weather-map-layer-description">
            {weatherLayer === 'tmp2m' && (
              <span>Near-surface air temperature at approximately 2 metres. Unit: °C.</span>
            )}
            {weatherLayer === 'precip' && (
              <span>Precipitation forecast layer. Follow the provider's displayed map scale.</span>
            )}
            {weatherLayer === 'pressure' && (
              <span>Atmospheric pressure distribution. Interpret values using the provider's map scale.</span>
            )}
            {weatherLayer === 'wind' && (
              <span>Forecast wind-speed distribution. Refer to the provider's map scale for units.</span>
            )}
          </div>

          {weatherLayer !== 'none' && (
            <div className="weather-map-legend" role="note">
              <div className="weather-map-legend-heading">
                <strong>Layer guide</strong>
                <span>How to interpret this map</span>
              </div>

              <div className="weather-map-legend-content">
                {weatherLayer === 'tmp2m' && (
                  <p>
                    <strong>Temperature:</strong> Shows modelled air temperature
                    near the surface, approximately 2 metres above ground.
                    Values are expressed in degrees Celsius.
                  </p>
                )}

                {weatherLayer === 'precip' && (
                  <p>
                    <strong>Precipitation:</strong> Shows the spatial
                    distribution of forecast precipitation. Consult the
                    provider's native scale for intensity and units.
                  </p>
                )}

                {weatherLayer === 'pressure' && (
                  <p>
                    <strong>Atmospheric pressure:</strong> Shows the
                    distribution of modelled atmospheric pressure. Consult
                    the provider's native scale for values and units.
                  </p>
                )}

                {weatherLayer === 'wind' && (
                  <p>
                    <strong>Wind speed:</strong> Shows the distribution of
                    forecast wind speed. Consult the provider's native scale
                    for speed values and units.
                  </p>
                )}
              </div>

              <p className="weather-map-legend-disclaimer">
                Tiles are provider-rendered images. This service does not
                expose numerical legend thresholds separately, so no
                unverified colour ranges are displayed here.
              </p>
            </div>
          )}

          <p className="weather-map-layer-note">
          Weather overlays are model-based map products. Values may be
          uncertain or inaccurate and are provided for general information.
          Do not rely on these layers alone for safety-critical decisions.
          Consult official meteorological services for warnings and
          emergency guidance.
        </p>
      </div>

      <div className="weather-map-radar-panel">
        <div className="weather-map-radar-heading">
          <div>
            <span className="weather-map-label">PRECIPITATION RADAR</span>
            <strong>RainViewer historical radar</strong>
          </div>
          <span className={`weather-map-status weather-map-status-${radarStatus}`}>
            <span />
            {radarStatus === 'ready'
              ? 'Radar available'
              : radarStatus === 'error'
                ? 'Radar unavailable'
                : 'Loading radar'}
          </span>
        </div>

        <div className="weather-map-radar-controls">
          <button
            type="button"
            onClick={() => setRadarEnabled(value => !value)}
            aria-pressed={radarEnabled}
          >
            {radarEnabled ? 'Hide radar' : 'Show radar'}
          </button>

          <button
            type="button"
            disabled={!radarFrames.length}
            onClick={() => {
              setRadarPlaying(false)
              setActiveRadarFrame(current =>
                Math.max(0, current - 1)
              )
            }}
          >
            Previous
          </button>

          <button
            type="button"
            disabled={radarFrames.length < 2}
            onClick={() => setRadarPlaying(value => !value)}
          >
            {radarPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            disabled={!radarFrames.length}
            onClick={() => {
              setRadarPlaying(false)
              setActiveRadarFrame(current =>
                Math.min(radarFrames.length - 1, current + 1)
              )
            }}
          >
            Next
          </button>
        </div>

        <div className="weather-map-radar-timeline">
          <input
            type="range"
            min={0}
            max={Math.max(0, radarFrames.length - 1)}
            value={activeRadarFrame}
            disabled={!radarFrames.length}
            onChange={event => {
              setRadarPlaying(false)
              setActiveRadarFrame(Number(event.target.value))
            }}
            aria-label="Historical radar frame"
          />
          <span>
            {currentFrame
              ? `Frame generated: ${new Date(currentFrame.time * 1000).toLocaleString()}`
              : 'Waiting for radar frame metadata'}
          </span>
        </div>

        <p className="weather-map-radar-note">
          Historical radar imagery only. Frames represent past radar
          composites, not future precipitation forecasts. Native radar
          tile zoom is limited to level 7.
        </p>
      </div>

      <div className="weather-map-canvas">
        <div
          ref={containerRef}
          className="weather-map-container"
          role="application"
          aria-label="Interactive map. Pan, zoom and select a location."
        />

        {mapStatus === 'error' && (
          <div className="weather-map-message" role="status">
            Some map tiles could not be loaded. Check your internet connection.
          </div>
        )}

        {radarStatus === 'error' && (
          <div className="weather-map-message" role="status">
            Historical radar is temporarily unavailable. The base map remains available.
          </div>
        )}
      </div>

      <div className="weather-map-footer">
        <div>
          <strong>Basemap</strong>
          <span>OpenStreetMap raster tiles</span>
        </div>
        <div>
          <strong>Weather overlay</strong>
          <span>WeatherAPI.com overlays and RainViewer historical radar</span>
        </div>
        <div>
          <strong>Map controls</strong>
          <span>Pan · Zoom · Compass · Location selection</span>
        </div>
      </div>

      <p className="weather-map-attribution">
        Map data © OpenStreetMap contributors. Weather map overlays by{' '}
        <a href="https://www.weatherapi.com/" target="_blank" rel="noreferrer">
          WeatherAPI.com
        </a>. Historical radar data by{' '}
        <a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer">
          RainViewer
        </a>. Coverage and availability vary by location.
      </p>
    </section>
  )
}
function App() {
  const [activePage, setActivePage] = useState('Overview')
  const [activeLayer, setActiveLayer] = useState('Temperature')
  const [search, setSearch] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [selectedCountry, setSelectedCountry] = useState<CountrySelection | null>(null)
  const [showSearchResults, setShowSearchResults] = useState(false)
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [activeSearchIndex, setActiveSearchIndex] = useState(0)
  const [weather, setWeather] = useState<CurrentWeather | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [weatherError, setWeatherError] = useState<string | null>(null)
  const [forecast, setForecast] = useState<ForecastResponse | null>(null)
  const [forecastLoading, setForecastLoading] = useState(false)
  const [forecastError, setForecastError] = useState<string | null>(null)
  const [historyDays, setHistoryDays] = useState<7 | 30>(7)
  const [history, setHistory] = useState<HistoricalWeatherResponse | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [airQuality, setAirQuality] = useState<AirQualityResponse | null>(null)
  const [airQualityLoading, setAirQualityLoading] = useState(false)
  const [airQualityError, setAirQualityError] = useState<string | null>(null)

  useEffect(() => {
    const query = search.trim()
    const controller = new AbortController()

    if (query.length < 2) {
      setSearchResults([])
      setSearchLoading(false)
      setSearchError(null)
      setActiveSearchIndex(0)
      return () => controller.abort()
    }

    const timer = window.setTimeout(async () => {
      setSearchLoading(true)
      setSearchError(null)

      try {
        const params = new URLSearchParams({
          q: query,
          count: '8',
          language: 'en'
        })

        const response = await fetch(
          `${API_BASE_URL}/api/v1/geocoding/search?${params.toString()}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal
          }
        )

        if (!response.ok) {
          throw new Error(
            response.status === 503
              ? 'Location search is temporarily unavailable.'
              : 'Unable to search locations. Please try again.'
          )
        }

        const payload = await response.json() as {
          results?: GeocodingResult[]
        }

        if (!Array.isArray(payload.results)) {
          throw new Error('The location service returned an invalid response.')
        }

        setSearchResults(payload.results)
        setActiveSearchIndex(0)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }

        setSearchResults([])
        setSearchError(
          error instanceof Error
            ? error.message
            : 'Location search failed. Please try again.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setSearchLoading(false)
        }
      }
    }, 300)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [search])

  useEffect(() => {
    if (!selectedCountry) {
      setWeather(null)
      setWeatherLoading(false)
      setWeatherError(null)
      return
    }

    const controller = new AbortController()

    const loadWeather = async () => {
      setWeather(null)
      setWeatherLoading(true)
      setWeatherError(null)

      try {
        const params = new URLSearchParams({
          latitude: String(selectedCountry.latitude),
          longitude: String(selectedCountry.longitude)
        })

        const response = await fetch(
          `${API_BASE_URL}/api/v1/weather/current?${params.toString()}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal
          }
        )

        if (!response.ok) {
          let message = 'Unable to retrieve weather for this location.'

          try {
            const payload = await response.json() as { detail?: string }
            if (typeof payload.detail === 'string') {
              message = payload.detail
            }
          } catch {
            // Keep the safe fallback message.
          }

          throw new Error(message)
        }

        const payload = await response.json() as CurrentWeather

        if (
          typeof payload !== 'object' ||
          payload === null ||
          typeof payload.provider !== 'string' ||
          typeof payload.timezone !== 'string'
        ) {
          throw new Error('The weather service returned an invalid response.')
        }

        setWeather(payload)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }

        setWeather(null)
        setWeatherError(
          error instanceof Error
            ? error.message
            : 'Weather data is temporarily unavailable.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setWeatherLoading(false)
        }
      }
    }

    void loadWeather()

    return () => controller.abort()
  }, [selectedCountry?.latitude, selectedCountry?.longitude])
  useEffect(() => {
    if (!selectedCountry) {
      setForecast(null)
      setForecastLoading(false)
      setForecastError(null)
      return
    }

    const controller = new AbortController()

    const loadForecast = async () => {
      setForecast(null)
      setForecastLoading(true)
      setForecastError(null)

      try {
        const params = new URLSearchParams({
          latitude: String(selectedCountry.latitude),
          longitude: String(selectedCountry.longitude)
        })

        const response = await fetch(
          `${API_BASE_URL}/api/v1/weather/forecast?${params.toString()}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal
          }
        )

        if (!response.ok) {
          let message = 'Unable to retrieve the forecast for this location.'

          try {
            const payload = await response.json() as { detail?: string }
            if (typeof payload.detail === 'string') {
              message = payload.detail
            }
          } catch {
            // Retain the fallback error message.
          }

          throw new Error(message)
        }

        const payload = await response.json() as ForecastResponse

        if (
          typeof payload !== 'object' ||
          payload === null ||
          typeof payload.timezone !== 'string' ||
          !Array.isArray(payload.hourly) ||
          !Array.isArray(payload.daily) ||
          typeof payload.provider !== 'string'
        ) {
          throw new Error('The forecast service returned an invalid response.')
        }

        setForecast(payload)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }

        setForecast(null)
        setForecastError(
          error instanceof Error
            ? error.message
            : 'Forecast data is temporarily unavailable.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setForecastLoading(false)
        }
      }
    }

    void loadForecast()

    return () => controller.abort()
  }, [selectedCountry?.latitude, selectedCountry?.longitude])
  useEffect(() => {
    if (!selectedCountry) {
      setHistory(null)
      setHistoryLoading(false)
      setHistoryError(null)
      return
    }

    const controller = new AbortController()

    const loadHistory = async () => {
      setHistory(null)
      setHistoryLoading(true)
      setHistoryError(null)

      try {
        const params = new URLSearchParams({
          latitude: String(selectedCountry.latitude),
          longitude: String(selectedCountry.longitude),
          days: String(historyDays)
        })

        const response = await fetch(
          `${API_BASE_URL}/api/v1/weather/history?${params.toString()}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal
          }
        )

        if (!response.ok) {
          let message = 'Unable to retrieve historical weather for this location.'

          try {
            const payload = await response.json() as { detail?: string }
            if (typeof payload.detail === 'string') {
              message = payload.detail
            }
          } catch {
            // Keep the fallback message.
          }

          throw new Error(message)
        }

        const payload = await response.json() as HistoricalWeatherResponse

        if (
          typeof payload !== 'object' ||
          payload === null ||
          typeof payload.timezone !== 'string' ||
          typeof payload.provider !== 'string' ||
          !Array.isArray(payload.hourly) ||
          !Array.isArray(payload.daily) ||
          typeof payload.start_date !== 'string' ||
          typeof payload.end_date !== 'string'
        ) {
          throw new Error('The historical weather service returned an invalid response.')
        }

        setHistory(payload)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }

        setHistory(null)
        setHistoryError(
          error instanceof Error
            ? error.message
            : 'Historical weather data is temporarily unavailable.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setHistoryLoading(false)
        }
      }
    }

    void loadHistory()

    return () => controller.abort()
  }, [selectedCountry?.latitude, selectedCountry?.longitude, historyDays])

  useEffect(() => {
    if (!selectedCountry) {
      setAirQuality(null)
      setAirQualityLoading(false)
      setAirQualityError(null)
      return
    }

    const controller = new AbortController()

    const loadAirQuality = async () => {
      setAirQuality(null)
      setAirQualityLoading(true)
      setAirQualityError(null)

      try {
        const params = new URLSearchParams({
          latitude: String(selectedCountry.latitude),
          longitude: String(selectedCountry.longitude),
          forecast_days: "3"
        })

        const response = await fetch(
          `${API_BASE_URL}/api/v1/air-quality/forecast?${params.toString()}`,
          {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: controller.signal
          }
        )

        if (!response.ok) {
          let message = "Unable to retrieve air-quality data for this location."

          try {
            const payload = await response.json() as { detail?: string }
            if (typeof payload.detail === "string") {
              message = payload.detail
            }
          } catch {
            // Retain the safe fallback message.
          }

          throw new Error(message)
        }

        const payload = await response.json() as AirQualityResponse

        if (
          typeof payload !== "object" ||
          payload === null ||
          typeof payload.timezone !== "string" ||
          typeof payload.provider !== "string" ||
          typeof payload.measurement_type !== "string" ||
          typeof payload.current_valid_time !== "string" ||
          typeof payload.retrieved_at !== "string" ||
          typeof payload.current !== "object" ||
          payload.current === null ||
          !Array.isArray(payload.hourly) ||
          typeof payload.attribution !== "string" ||
          typeof payload.limitations !== "string"
        ) {
          throw new Error("The air-quality service returned an invalid response.")
        }

        setAirQuality(payload)
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return
        }

        setAirQuality(null)
        setAirQualityError(
          error instanceof Error
            ? error.message
            : "Air-quality data is temporarily unavailable."
        )
      } finally {
        if (!controller.signal.aborted) {
          setAirQualityLoading(false)
        }
      }
    }

    void loadAirQuality()

    return () => controller.abort()
  }, [selectedCountry?.latitude, selectedCountry?.longitude])

  const selectLocation = (location: GeocodingResult) => {
    setSelectedCountry({
      name: location.name,
      latitude: location.latitude,
      longitude: location.longitude,
      coordinateType: 'geocoded'
    })
    setSearch(location.name)
    setShowSearchResults(false)
    setActiveSearchIndex(0)
  }

  const handleGlobeCountrySelect = (selection: CountrySelection) => {
    setSelectedCountry(selection)
    setSearch(selection.name)
    setShowSearchResults(false)
  }

  const formatCoordinate = (
    value: number,
    positive: string,
    negative: string
  ) => {
    const direction = value >= 0 ? positive : negative
    return `${Math.abs(value).toFixed(2)}° ${direction}`
  }

  const coordinateLabel = selectedCountry
    ? `LAT ${formatCoordinate(selectedCountry.latitude, 'N', 'S')} / LON ${formatCoordinate(selectedCountry.longitude, 'E', 'W')}`
    : 'SEARCH OR SELECT A LOCATION TO VIEW COORDINATES'

  const weatherMetrics = [
    {
      label: 'Temperature',
      value: weather?.temperature_c ?? null,
      unit: '°C',
      detail: weather?.feels_like_c == null
        ? 'Feels-like value unavailable'
        : `Feels like ${weather.feels_like_c.toFixed(1)}°C`,
      icon: Thermometer
    },
    {
      label: 'Humidity',
      value: weather?.relative_humidity_pct ?? null,
      unit: '%',
      detail: 'Relative humidity',
      icon: Droplets
    },
    {
      label: 'Wind speed',
      value: weather?.wind_speed_kmh ?? null,
      unit: 'km/h',
      detail: weather?.wind_direction_deg == null
        ? 'Wind direction unavailable'
        : `Direction ${Math.round(weather.wind_direction_deg)}°`,
      icon: Wind
    },
    {
      label: 'Visibility',
      value: weather?.visibility_m ?? null,
      unit: 'km',
      detail: weather?.visibility_m == null
        ? 'Visibility unavailable'
        : 'Nearest available hourly model value',
      icon: Eye
    }
  ]
  return (
    <main className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Globe2 size={23} /></div>
          <div>
            <div className="brand-name">ATMOS<span>X</span></div>
            <div className="brand-caption">WEATHER INTELLIGENCE</div>
          </div>
        </div>

        <div className="nav-heading">WORKSPACE</div>
        <nav className="main-nav">
          {navigation.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={`nav-item ${activePage === label ? 'active' : ''}`}
              onClick={() => { setActivePage(label); setMenuOpen(false) }}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {label === 'Alerts & Disasters' && <span className="nav-dot" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="trust-card">
            <ShieldCheck size={18} />
            <div>
              <strong>Data transparency</strong>
              <span>Sources matter. Always.</span>
            </div>
          </div>
          <button className="nav-item settings-item">
            <Settings2 size={18} /><span>Settings</span>
          </button>
          <div className="version">ATMOSX PREVIEW · 0.1.0</div>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation">
            <Menu size={20} />
          </button>

          <div className="breadcrumb">
            <span>Workspace</span><span className="crumb-divider">/</span><strong>{activePage}</strong>
          </div>

          <div className="search-wrap">
            <label className="global-search">
              <Search size={17} />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setShowSearchResults(true)
                }}
                onFocus={() => setShowSearchResults(true)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setShowSearchResults(false)
                    setActiveSearchIndex(0)
                  }

                  if (event.key === 'ArrowDown' && searchResults.length > 0) {
                    event.preventDefault()
                    setActiveSearchIndex(index =>
                      Math.min(index + 1, searchResults.length - 1)
                    )
                  }

                  if (event.key === 'ArrowUp' && searchResults.length > 0) {
                    event.preventDefault()
                    setActiveSearchIndex(index => Math.max(index - 1, 0))
                  }

                  if (event.key === 'Enter' && searchResults.length > 0) {
                    event.preventDefault()
                    selectLocation(searchResults[activeSearchIndex] ?? searchResults[0])
                  }
                }}
                placeholder="Search cities, countries or regions..."
                aria-label="Search locations"
                aria-expanded={showSearchResults && search.trim().length >= 2}
                aria-controls="country-search-results"
                aria-autocomplete="list"
                aria-activedescendant={
                  showSearchResults && searchResults[activeSearchIndex]
                    ? `location-option-${searchResults[activeSearchIndex].id}`
                    : undefined
                }
                aria-busy={searchLoading}
                autoComplete="off"
              />
              <kbd>âŒ˜ K</kbd>
            </label>

            {showSearchResults && search.trim().length >= 2 && (
              <div
                className="search-results"
                id="country-search-results"
                role="listbox"
                aria-label="Location suggestions"
              >
                {searchLoading && (
                  <div className="search-status">Searching locations...</div>
                )}

                {!searchLoading && searchError && (
                  <div className="search-empty" role="alert">
                    {searchError}
                  </div>
                )}

                {!searchLoading && !searchError && searchResults.length > 0 && (
                  searchResults.map((location, index) => (
                    <button
                      type="button"
                      role="option"
                      id={`location-option-${location.id}`}
                      aria-selected={activeSearchIndex === index}
                      key={`${location.id}-${location.country_code}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveSearchIndex(index)}
                      onClick={() => selectLocation(location)}
                    >
                      <Globe2 size={15} />
                      <span className="location-result-copy">
                        <strong>{location.name}</strong>
                        <small>
                          {[location.admin1, location.admin2, location.country]
                            .filter(Boolean)
                            .join(', ')}
                        </small>
                      </span>
                      <small className="location-result-code">
                        {location.country_code}
                      </small>
                    </button>
                  ))
                )}

                {!searchLoading && !searchError && searchResults.length === 0 && (
                  <div className="search-empty">
                    No matching locations found.
                  </div>
                )}

                <div className="search-attribution">
                  Location data © GeoNames via Open-Meteo
                </div>
              </div>
            )}
          </div>

          <div className="top-actions">
            <button className="icon-button" aria-label="Notifications"><Bell size={19} /><i /></button>
            <button className="unit-button">°C <ChevronDown size={13} /></button>
            <div className="avatar">A</div>
          </div>
        </header>

        {activePage === 'Overview' ? (
        <div className="dashboard-content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><span className="live-dot" /> GLOBAL WEATHER SYSTEM</div>
              <h1>Weather, in a <span>new perspective.</span></h1>
              <p>Explore the atmosphere. Understand our planet. Make informed decisions.</p>
            </div>
            <div className="date-chip">
              <Sun size={17} />
              <span>GLOBAL OVERVIEW</span>
            </div>
          </section>

          <section className="command-layout">
            <div className="earth-panel">
              <div className="panel-topline">
                <div>
                  <span className="section-kicker">PLANETARY VIEW</span>
                  <h2>Earth Command Centre</h2>
                </div>
                <span className="preview-tag">3D INTERACTIVE</span>
              </div>

              <div className="earth-stage">
                <div className="orbit orbit-one" />
                <div className="orbit orbit-two" />
                <div className="earth-canvas">
                  <EarthScene
                    selectedCountry={selectedCountry}
                    onCountrySelect={handleGlobeCountrySelect}
                  />
                </div>
                <div className="earth-label label-north"><span /> NORTHERN HEMISPHERE</div>
                <div className="earth-label label-south"><span /> SOUTHERN HEMISPHERE</div>
                <div className="coordinate-label">{coordinateLabel}</div>
                {selectedCountry && (
                  <div className="country-selection">
                    <span className="country-selection-label">SELECTED LOCATION</span>
                    <strong>{selectedCountry.name}</strong>
                    <small>
                      {selectedCountry.coordinateType === 'clicked'
                        ? 'Coordinates from clicked globe position'
                        : 'Coordinates from location search'}
                    </small>
                    <button
                      type="button"
                      onClick={() => setSelectedCountry(null)}
                      aria-label="Clear selected country"
                    >
                      Clear
                    </button>
                  </div>
                )}
                <div className="earth-hint">
                  <Compass size={13} /> DRAG TO EXPLORE · SELECT A LOCATION · SCROLL TO ZOOM
                </div>
              </div>

              <div className="globe-footer">
                <div><span className="footer-indicator" /> Globe rendering active</div>
                <span>NASA Blue Marble · Historical surface imagery</span>
              </div>
            </div>

            <aside className="layers-panel">
              <div className="panel-topline">
                <div>
                  <span className="section-kicker">VISUALIZATION</span>
                  <h2>Weather layers</h2>
                </div>
                <Layers3 size={18} className="muted-icon" />
              </div>
              <p className="panel-description">Choose a layer to explore atmospheric conditions.</p>

              <div className="layer-list">
                {layers.map(({ label, icon: Icon }) => (
                  <button
                    key={label}
                    onClick={() => setActiveLayer(label)}
                    className={`layer-item ${activeLayer === label ? 'selected' : ''}`}
                  >
                    <span className="layer-icon"><Icon size={17} /></span>
                    <span>{label}</span>
                    <span className="layer-radio" />
                  </button>
                ))}
              </div>

              <div className="layer-note">
                <Zap size={15} />
                <span>Layer selection is a UI preview. Live map data will be connected later.</span>
              </div>
              <button className="explore-button" onClick={() => setActivePage('Weather Maps')}>
                Explore weather maps <span>â†—</span>
              </button>
            </aside>
          </section>


          <section className="bottom-grid">
            <article className="bottom-card">
              <div className="bottom-card-heading">
                <div><span className="section-kicker">YOUR PLACES</span><h2>Saved locations</h2></div>
                <Bookmark size={18} />
              </div>
              <div className="empty-state">
                <Globe2 size={22} />
                <span>Your saved locations will appear here.</span>
              </div>
            </article>

            <article className="bottom-card">
              <div className="bottom-card-heading">
                <div><span className="section-kicker">GLOBAL PULSE</span><h2>Atmospheric outlook</h2></div>
                <Activity size={18} />
              </div>
              <div className="empty-state">
                <CloudRain size={22} />
                <span>Verified global weather insights will appear here.</span>
              </div>
            </article>
          </section>

          <footer className="dashboard-footer">
            <span>ATMOSX â€” THE FUTURE OF WEATHER INTELLIGENCE.</span>
            <span>Built around transparency, accuracy and trust.</span>
          </footer>
        </div>
      ) : (
        <div className="dashboard-content workspace-content">
          <section className="workspace-hero">
            <div className="workspace-heading">
              <span className="eyebrow">ATMOSX INTELLIGENCE WORKSPACE</span>
              <h1>{activePage}</h1>
              <p>
                {activePage === 'Air Quality'
                  ? 'Understand atmospheric conditions through transparent air-quality observations and scientifically grounded data.'
                  : activePage === 'Forecast & History'
                    ? 'Explore hourly forecasts, daily outlooks and historical weather records for your selected location.'
                    : activePage === 'Location Weather'
                      ? 'View current atmospheric conditions and weather data for your selected location.'
                      : 'Explore this dedicated ATMOSX workspace. Its data services and interactive capabilities are being developed.'}
              </p>
            </div>

            <div className="workspace-icon">
              {activePage === 'Air Quality' ? <Wind size={27} /> : <Activity size={27} />}
            </div>
          </section>

          {activePage === 'Weather Maps' ? (
            <WeatherMapWorkspace
              selectedCountry={selectedCountry}
              onLocationSelect={setSelectedCountry}
            />
          ) : activePage === 'World Explorer' ? (
            <WeatherMapWorkspace
              selectedCountry={selectedCountry}
              onLocationSelect={setSelectedCountry}
            />
          ) : activePage === 'Air Quality' ? (
            <div className="aqi-workspace">
              <section className="workspace-panel">
                <div className="workspace-panel-heading">
                  <div>
                    <span className="section-kicker">INDIAN AIR QUALITY MONITORING</span>
                    <h2>CPCB station observations</h2>
                  </div>
                  <ShieldCheck size={19} />
                </div>

                <p className="workspace-description">
                  Indian National AQI and monitoring-station readings will be
                  displayed here after the official CPCB data connection and
                  station-level validation are implemented.
                </p>

                <div className="aqi-pending">
                  <span className="aqi-pending-indicator" />
                  <div>
                    <strong>CPCB integration pending</strong>
                    <span>
                      No CPCB station reading or Indian National AQI is currently
                      being claimed by this workspace.
                    </span>
                  </div>
                </div>
              </section>

              <section className="workspace-panel aqi-cams-panel">
                <div className="workspace-panel-heading">
                  <div>
                    <span className="section-kicker">COPERNICUS ATMOSPHERE MONITORING SERVICE</span>
                    <h2>Modelled air-quality outlook</h2>
                  </div>
                  <Wind size={19} />
                </div>

                <div className="aqi-location-line">
                  <div>
                    <span>SELECTED LOCATION</span>
                    <strong>{selectedCountry?.name ?? "No location selected"}</strong>
                  </div>
                  <span className="aqi-model-badge">CAMs MODEL ESTIMATE</span>
                </div>

                {!selectedCountry && (
                  <div className="aqi-state" role="status">
                    <Globe2 size={23} />
                    <div>
                      <strong>Select a location to view air quality</strong>
                      <span>
                        Search for a city or select a position on the Overview globe.
                      </span>
                    </div>
                  </div>
                )}

                {selectedCountry && airQualityLoading && (
                  <div className="aqi-state" role="status">
                    <span className="weather-spinner" />
                    <div>
                      <strong>Retrieving CAMS model data</strong>
                      <span>Loading pollutant estimates for {selectedCountry.name}.</span>
                    </div>
                  </div>
                )}

                {selectedCountry && airQualityError && (
                  <div className="aqi-state aqi-state-error" role="alert">
                    <Activity size={22} />
                    <div>
                      <strong>Air-quality data unavailable</strong>
                      <span>{airQualityError}</span>
                    </div>
                  </div>
                )}

                {selectedCountry && airQuality && (
                  <>
                    <div className="aqi-data-summary">
                      <div>
                        <span>MODEL VALID TIME</span>
                        <strong>
                          {formatAirQualityTimestamp(
                            airQuality.current_valid_time,
                            airQuality.timezone
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>DATA RETRIEVED</span>
                        <strong>
                          {formatAirQualityTimestamp(airQuality.retrieved_at)}
                        </strong>
                      </div>
                      <div>
                        <span>MODEL TIMEZONE</span>
                        <strong>{airQuality.timezone}</strong>
                      </div>
                    </div>

                    <div className="aqi-index-grid">
                      <article className="aqi-index-card">
                        <span>EUROPEAN AQI</span>
                        <strong>
                          {airQuality.current.european_aqi == null
                            ? "?"
                            : airQuality.current.european_aqi.toFixed(0)}
                        </strong>
                        <small>Modelled European index</small>
                      </article>
                      <article className="aqi-index-card">
                        <span>US AQI</span>
                        <strong>
                          {airQuality.current.us_aqi == null
                            ? "?"
                            : airQuality.current.us_aqi.toFixed(0)}
                        </strong>
                        <small>Modelled United States index</small>
                      </article>
                    </div>

                    <div className="aqi-section-heading">
                      <div>
                        <span className="section-kicker">CURRENT MODEL ESTIMATES</span>
                        <h3>Pollutant concentrations</h3>
                      </div>
                      <span>Concentration units as supplied by provider</span>
                    </div>

                    <div className="aqi-pollutant-grid">
                      {([
                        { key: "pm2_5", label: "PM2.5", description: "Fine particles" },
                        { key: "pm10", label: "PM10", description: "Coarse particles" },
                        { key: "nitrogen_dioxide", label: "NO?", description: "Nitrogen dioxide" },
                        { key: "sulphur_dioxide", label: "SO?", description: "Sulphur dioxide" },
                        { key: "carbon_monoxide", label: "CO", description: "Carbon monoxide" },
                        { key: "ozone", label: "O?", description: "Ozone" },
                        { key: "ammonia", label: "NH?", description: "Ammonia" }
                      ] as const).map((pollutant) => {
                        const value = airQuality.current[pollutant.key]
                        const unit = airQuality.current_units[pollutant.key] ?? ""

                        return (
                          <article className="aqi-pollutant-card" key={pollutant.key}>
                            <span>{pollutant.label}</span>
                            <strong>
                              {value == null ? "Unavailable" : value.toFixed(1)}
                            </strong>
                            <small>
                              {value == null ? "No valid value returned" : unit}
                            </small>
                            <span className="aqi-pollutant-description">
                              {pollutant.description}
                            </span>
                          </article>
                        )
                      })}
                    </div>

                    <article className="aqi-chart-panel">
                      <div className="aqi-section-heading">
                        <div>
                          <span className="section-kicker">THREE-DAY FORECAST DATA</span>
                          <h3>Hourly particulate matter</h3>
                        </div>
                        <span>First 48 hours ? provider local time</span>
                      </div>

                      {airQuality.hourly.some(
                        (point) => point.pm2_5 != null || point.pm10 != null
                      ) ? (
                        <div className="aqi-chart">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart
                              data={airQuality.hourly.slice(0, 48)}
                              margin={{ top: 12, right: 12, left: 0, bottom: 4 }}
                            >
                              <CartesianGrid
                                stroke="#263b50"
                                strokeDasharray="3 4"
                                vertical={false}
                              />
                              <XAxis
                                dataKey="time"
                                tickFormatter={(value: string) => value.slice(11, 16)}
                                minTickGap={30}
                                tick={{ fill: "#829bb1", fontSize: 10 }}
                                axisLine={{ stroke: "#31475d" }}
                                tickLine={false}
                              />
                              <YAxis
                                width={42}
                                tick={{ fill: "#829bb1", fontSize: 10 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                labelFormatter={(value) => String(value)}
                                formatter={(value, name) => [
                                  value == null ? "Unavailable" : `${Number(value).toFixed(1)} ?g/m?`,
                                  name
                                ]}
                                contentStyle={{
                                  background: "#102033",
                                  border: "1px solid #31516b",
                                  borderRadius: 8,
                                  color: "#e8f3ff",
                                  fontSize: 11
                                }}
                              />
                              <Line
                                type="monotone"
                                dataKey="pm2_5"
                                name="PM2.5"
                                stroke="#70cbb9"
                                strokeWidth={2.2}
                                dot={false}
                                connectNulls={false}
                              />
                              <Line
                                type="monotone"
                                dataKey="pm10"
                                name="PM10"
                                stroke="#83a9e8"
                                strokeWidth={2}
                                dot={false}
                                connectNulls={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="forecast-empty">
                          No valid hourly particulate data is available.
                        </div>
                      )}

                      <div className="aqi-chart-legend">
                        <span><i className="aqi-legend-pm25" /> PM2.5</span>
                        <span><i className="aqi-legend-pm10" /> PM10</span>
                      </div>
                    </article>

                    <div className="aqi-provenance">
                      <div>
                        <strong>Data provider</strong>
                        <span>{airQuality.provider}</span>
                      </div>
                      <div>
                        <strong>Model source</strong>
                        <span>{airQuality.model_source}</span>
                      </div>
                      <div>
                        <strong>Measurement type</strong>
                        <span>{airQuality.measurement_type}</span>
                      </div>
                      <p>{airQuality.attribution}</p>
                    </div>

                    <div className="workspace-notice aqi-model-notice" role="note">
                      <ShieldCheck size={18} />
                      <p>
                        {airQuality.limitations} These values are model estimates,
                        not direct monitoring-station observations. European AQI
                        and US AQI are separate indices and must not be interpreted
                        as India's CPCB National AQI.
                      </p>
                    </div>
                  </>
                )}
              </section>
            </div>
          ) : activePage === 'Location Weather' ? (
            <div className="location-weather-workspace">
          <section className="metrics-section">
        <div className="section-heading">
          <div>
            <span className="section-kicker">ATMOSPHERIC CONDITIONS</span>
            <h2>Weather snapshot</h2>
          </div>
          <span className={`weather-status ${
            weatherLoading ? 'loading' :
            weatherError ? 'unavailable' :
            weather ? 'available' : ''
          }`}>
            {!selectedCountry
              ? 'LOCATION REQUIRED'
              : weatherLoading
                ? 'FETCHING WEATHER'
                : weatherError
                  ? 'DATA UNAVAILABLE'
                  : weather
                    ? 'MODELLED CURRENT DATA'
                    : 'WEATHER UNAVAILABLE'}
          </span>
        </div>

        {!selectedCountry && (
          <div className="weather-message">
            <Cloud size={21} />
            <div>
              <strong>Select a location to view weather</strong>
              <span>Search for a city or select a position on the globe.</span>
            </div>
          </div>
        )}

        {selectedCountry && weatherLoading && (
          <div className="weather-message">
            <span className="weather-spinner" />
            <div>
              <strong>Retrieving current weather</strong>
              <span>Requesting weather data for {selectedCountry.name}.</span>
            </div>
          </div>
        )}

        {selectedCountry && weatherError && (
          <div className="weather-message weather-message-error" role="alert">
            <Cloud size={21} />
            <div>
              <strong>Weather data unavailable</strong>
              <span>{weatherError}</span>
            </div>
          </div>
        )}

        {selectedCountry && weather && (
          <>
            <div className="weather-condition-line">
              <strong>{weather.weather_description}</strong>
              <span>{weather.timezone}</span>
            </div>

            <div className="metrics-grid">
              {weatherMetrics.map(({ label, value, unit, detail, icon: Icon }) => {
                const displayValue = value == null
                  ? 'â€”'
                  : label === 'Visibility'
                    ? (value / 1000).toFixed(1)
                    : value.toFixed(1)

                return (
                  <article className="metric-card" key={label}>
                    <div className="metric-top">
                      <span>{label}</span>
                      <Icon size={18} />
                    </div>
                    <div className="metric-value">
                      {displayValue}<small>{unit}</small>
                    </div>
                    <div className="metric-detail">{detail}</div>
                  </article>
                )
              })}
            </div>

            <div className="weather-source">
              <span>{weather.attribution}</span>
              <span>
                Modelled conditions · Updated {weather.updated_at} ({weather.timezone})
              </span>
            </div>
          </>
        )}
      </section>
            </div>
          ) : activePage === 'Forecast & History' ? (
            <div className="forecast-history-workspace">
          <section className="forecast-section">
            <div className="section-heading forecast-heading">
              <div>
                <span className="section-kicker">WEATHER OUTLOOK</span>
                <h2>Forecast &amp; outlook</h2>
              </div>
              <span className={`weather-status ${
                forecastLoading ? 'loading' :
                forecastError ? 'unavailable' :
                forecast ? 'available' : ''
              }`}>
                {!selectedCountry
                  ? 'LOCATION REQUIRED'
                  : forecastLoading
                    ? 'LOADING FORECAST'
                    : forecastError
                      ? 'FORECAST UNAVAILABLE'
                      : forecast
                        ? 'MODEL FORECAST'
                        : 'NO FORECAST DATA'}
              </span>
            </div>

            {!selectedCountry && (
              <div className="weather-message">
                <CloudRain size={21} />
                <div>
                  <strong>Select a location to view the forecast</strong>
                  <span>Search for a city or select a position on the globe.</span>
                </div>
              </div>
            )}

            {selectedCountry && forecastLoading && (
              <div className="weather-message">
                <span className="weather-spinner" />
                <div>
                  <strong>Preparing your forecast</strong>
                  <span>Retrieving hourly and daily model data for {selectedCountry.name}.</span>
                </div>
              </div>
            )}

            {selectedCountry && forecastError && (
              <div className="weather-message weather-message-error" role="alert">
                <CloudRain size={21} />
                <div>
                  <strong>Forecast unavailable</strong>
                  <span>{forecastError}</span>
                </div>
              </div>
            )}

            {selectedCountry && forecast && (
              <>
                <article className="forecast-panel">
                  <div className="forecast-panel-heading">
                    <div>
                      <h3>Next 24 hours</h3>
                      <span>Hourly temperature trend</span>
                    </div>
                    <span className="forecast-unit">°C</span>
                  </div>

                  {forecast.hourly.length > 0 && (
                    <div className="forecast-chart">
                      <ResponsiveContainer width="100%" height={220}>
                        <LineChart
                          data={forecast.hourly.slice(0, 24).map((point) => ({
                            time: point.time.slice(11, 16),
                            temperature: point.temperature_c
                          }))}
                          margin={{ top: 12, right: 12, left: -18, bottom: 2 }}
                        >
                          <CartesianGrid
                            stroke="#24384c"
                            strokeDasharray="3 5"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="time"
                            tick={{ fill: '#8299af', fontSize: 10 }}
                            axisLine={{ stroke: '#2b4055' }}
                            tickLine={false}
                            minTickGap={22}
                          />
                          <YAxis
                            tick={{ fill: '#8299af', fontSize: 10 }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(value: number) => `${value}°`}
                          />
                          <Tooltip
                            contentStyle={{
                              background: '#102033',
                              border: '1px solid #31516b',
                              borderRadius: 8,
                              color: '#e8f3ff',
                              fontSize: 11
                            }}
                            labelStyle={{ color: '#91b4ce' }}
                            formatter={(value) => [
                              value == null ? 'Unavailable' : `${Number(value).toFixed(1)} °C`,
                              'Temperature'
                            ]}
                          />
                          <Line
                            type="monotone"
                            dataKey="temperature"
                            stroke="#69caff"
                            strokeWidth={2.5}
                            dot={false}
                            activeDot={{ r: 5, fill: '#8bdbff', stroke: '#102033' }}
                            connectNulls={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {forecast.hourly.length === 0 && (
                    <div className="forecast-empty">
                      Hourly forecast points are unavailable.
                    </div>
                  )}

                  <div className="hourly-strip">
                    {forecast.hourly.slice(0, 24).map((point) => (
                      <div className="hourly-item" key={point.time}>
                        <span className="hourly-time">{point.time.slice(11, 16)}</span>
                        <strong>
                          {point.temperature_c == null
                            ? 'â€”'
                            : `${Math.round(point.temperature_c)}°`}
                        </strong>
                        <span className="hourly-rain">
                          <Droplets size={12} />
                          {point.precipitation_probability_pct == null
                            ? 'â€”'
                            : `${Math.round(point.precipitation_probability_pct)}%`}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="hourly-caption">
                    <span>Temperature</span>
                    <span>Precipitation probability</span>
                  </div>
                </article>

                <article className="forecast-panel daily-panel">
                  <div className="forecast-panel-heading">
                    <div>
                      <h3>7-day forecast</h3>
                      <span>Daily model outlook</span>
                    </div>
                    <span className="forecast-unit">{forecast.daily.length} DAYS</span>
                  </div>

                  {forecast.daily.length > 0 ? (
                    <div className="daily-forecast-grid">
                      {forecast.daily.slice(0, 7).map((day) => (
                        <article className="daily-forecast-card" key={day.date}>
                          <span className="daily-date">
                            {formatForecastDay(day.date)}
                          </span>
                          <Cloud size={20} />
                          <span className="daily-condition">
                            {day.weather_description}
                          </span>
                          <div className="daily-temperatures">
                            <strong>
                              {day.temperature_max_c == null
                                ? 'â€”'
                                : `${Math.round(day.temperature_max_c)}°`}
                            </strong>
                            <span>
                              {day.temperature_min_c == null
                                ? 'â€”'
                                : `${Math.round(day.temperature_min_c)}°`}
                            </span>
                          </div>
                          <span className="daily-rain">
                            <Droplets size={12} />
                            {day.precipitation_probability_max_pct == null
                              ? 'â€”'
                              : `${Math.round(day.precipitation_probability_max_pct)}%`}
                          </span>
                          <span className="daily-extra">
                            UV {day.uv_index_max == null
                              ? 'â€”'
                              : day.uv_index_max.toFixed(1)}
                          </span>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="forecast-empty">
                      Daily forecast points are unavailable.
                    </div>
                  )}
                </article>

                <div className="forecast-source">
                  <span>{forecast.attribution}</span>
                  <span>
                    Model forecast · {forecast.timezone}
                    {forecast.forecast_reference_time
                      ? ` · Reference ${forecast.forecast_reference_time}`
                      : ''}
                  </span>
                </div>
              </>
            )}
          </section>
          <section className="history-section">
            <div className="section-heading history-heading">
              <div>
                <span className="section-kicker">WEATHER ARCHIVE</span>
                <h2>Historical weather</h2>
              </div>
              <div className="history-controls" aria-label="Historical date range">
                <button
                  type="button"
                  className={historyDays === 7 ? 'history-range active' : 'history-range'}
                  aria-pressed={historyDays === 7}
                  onClick={() => setHistoryDays(7)}
                >
                  7 days
                </button>
                <button
                  type="button"
                  className={historyDays === 30 ? 'history-range active' : 'history-range'}
                  aria-pressed={historyDays === 30}
                  onClick={() => setHistoryDays(30)}
                >
                  30 days
                </button>
              </div>
            </div>

            <div className="history-panel">
              {!selectedCountry && (
                <div className="weather-message">
                  <Activity size={21} />
                  <div>
                    <strong>Select a location to explore historical weather</strong>
                    <span>Choose a city from search or select a position on the globe.</span>
                  </div>
                </div>
              )}

              {selectedCountry && historyLoading && (
                <div className="weather-message">
                  <span className="weather-spinner" />
                  <div>
                    <strong>Loading historical records</strong>
                    <span>Retrieving the previous {historyDays} days for {selectedCountry.name}.</span>
                  </div>
                </div>
              )}

              {selectedCountry && historyError && (
                <div className="weather-message weather-message-error" role="alert">
                  <Activity size={21} />
                  <div>
                    <strong>Historical data unavailable</strong>
                    <span>{historyError}</span>
                  </div>
                </div>
              )}

              {selectedCountry && history && (
                <>
                  <div className="history-summary">
                    <div>
                      <span>PERIOD</span>
                      <strong>{history.start_date} — {history.end_date}</strong>
                    </div>
                    <div>
                      <span>DAILY RECORDS</span>
                      <strong>{history.daily.length}</strong>
                    </div>
                    <div>
                      <span>HOURLY RECORDS</span>
                      <strong>{history.hourly.length}</strong>
                    </div>
                    <div>
                      <span>TIMEZONE</span>
                      <strong>{history.timezone}</strong>
                    </div>
                  </div>

                  <article className="history-chart-panel">
                    <div className="forecast-panel-heading">
                      <div>
                        <h3>Historical temperature</h3>
                        <span>Daily maximum and minimum · °C</span>
                      </div>
                      <span className="forecast-unit">{history.requested_days} DAYS</span>
                    </div>

                    {history.daily.length > 0 ? (
                      <div className="history-chart">
                        <ResponsiveContainer width="100%" height={230}>
                          <LineChart
                            data={history.daily.map((point) => ({
                              date: formatForecastDay(point.date),
                              maximum: point.temperature_max_c,
                              minimum: point.temperature_min_c
                            }))}
                            margin={{ top: 12, right: 12, left: -18, bottom: 2 }}
                          >
                            <CartesianGrid stroke="#24384c" strokeDasharray="3 5" vertical={false} />
                            <XAxis
                              dataKey="date"
                              tick={{ fill: '#8299af', fontSize: 9 }}
                              axisLine={{ stroke: '#2b4055' }}
                              tickLine={false}
                              minTickGap={20}
                            />
                            <YAxis
                              tick={{ fill: '#8299af', fontSize: 10 }}
                              axisLine={false}
                              tickLine={false}
                              tickFormatter={(value: number) => `${value}°`}
                            />
                            <Tooltip
                              contentStyle={{
                                background: '#102033',
                                border: '1px solid #31516b',
                                borderRadius: 8,
                                color: '#e8f3ff',
                                fontSize: 11
                              }}
                              formatter={(value) => [
                                value == null ? 'Unavailable' : `${Number(value).toFixed(1)} °C`
                              ]}
                            />
                            <Line
                              type="monotone"
                              dataKey="maximum"
                              name="Maximum"
                              stroke="#f2a66b"
                              strokeWidth={2}
                              dot={false}
                              connectNulls={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="minimum"
                              name="Minimum"
                              stroke="#69caff"
                              strokeWidth={2}
                              dot={false}
                              connectNulls={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="forecast-empty">Daily temperature records are unavailable.</div>
                    )}
                  </article>

                  <article className="history-chart-panel">
                    <div className="forecast-panel-heading">
                      <div>
                        <h3>Historical precipitation</h3>
                        <span>Daily total precipitation · mm</span>
                      </div>
                      <span className="forecast-unit">MM</span>
                    </div>

                    {history.daily.length > 0 ? (
                      <div className="history-chart history-chart-short">
                        <ResponsiveContainer width="100%" height={190}>
                          <LineChart
                            data={history.daily.map((point) => ({
                              date: formatForecastDay(point.date),
                              precipitation: point.precipitation_sum_mm
                            }))}
                            margin={{ top: 12, right: 12, left: -18, bottom: 2 }}
                          >
                            <CartesianGrid stroke="#24384c" strokeDasharray="3 5" vertical={false} />
                            <XAxis
                              dataKey="date"
                              tick={{ fill: '#8299af', fontSize: 9 }}
                              axisLine={{ stroke: '#2b4055' }}
                              tickLine={false}
                              minTickGap={20}
                            />
                            <YAxis
                              tick={{ fill: '#8299af', fontSize: 10 }}
                              axisLine={false}
                              tickLine={false}
                              tickFormatter={(value: number) => `${value}`}
                            />
                            <Tooltip
                              contentStyle={{
                                background: '#102033',
                                border: '1px solid #31516b',
                                borderRadius: 8,
                                color: '#e8f3ff',
                                fontSize: 11
                              }}
                              formatter={(value) => [
                                value == null ? 'Unavailable' : `${Number(value).toFixed(1)} mm`,
                                'Precipitation'
                              ]}
                            />
                            <Line
                              type="monotone"
                              dataKey="precipitation"
                              name="Precipitation"
                              stroke="#70cbb9"
                              strokeWidth={2.2}
                              dot={{ r: 2 }}
                              activeDot={{ r: 5 }}
                              connectNulls={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="forecast-empty">Precipitation records are unavailable.</div>
                    )}
                  </article>

                  <div className="history-notice">
                    <ShieldCheck size={15} />
                    <span>{history.dataset_note}</span>
                  </div>
                  <div className="forecast-source">
                    <span>{history.attribution}</span>
                    <span>{history.availability_note}</span>
                  </div>
                </>
              )}
            </div>
          </section>
            </div>
          ) : activePage === 'Alerts & Disasters' ? (
            <div className="alerts-workspace">
              <section className="alerts-hero">
                <div>
                  <span className="section-kicker">ATMOSX EARLY WARNING SYSTEM</span>
                  <h2>Alerts &amp; Disasters</h2>
                  <p>Monitor severe weather threats and environmental hazards.</p>
                </div>
                <div className="alerts-system-status">
                  <span className="alerts-status-indicator" />
                  Monitoring setup
                </div>
              </section>

              <section className="alerts-status-panel">
                <div className="alerts-status-icon">
                  <ShieldCheck size={25} />
                </div>
                <div>
                  <span className="section-kicker">VERIFIED ALERT FEED</span>
                  <h3>Live alert integration pending</h3>
                  <p>
                    No authoritative alert feed is currently connected.
                    Active warnings cannot yet be verified. This does not
                    mean that no weather hazards exist.
                  </p>
                </div>
              </section>

              <section className="alerts-category-section">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">HAZARD MONITORING</span>
                    <h2>Threat categories</h2>
                  </div>
                  <Activity size={19} />
                </div>

                <div className="alerts-category-grid">
                  <article className="alerts-category-card">
                    <span className="alerts-category-symbol">⛈</span>
                    <div><h3>Thunderstorms</h3><p>Lightning and severe storm warnings</p></div>
                    <span className="alerts-feed-pending">Feed pending</span>
                  </article>
                  <article className="alerts-category-card">
                    <span className="alerts-category-symbol">🌧</span>
                    <div><h3>Heavy rainfall</h3><p>Intense rainfall and flood risk</p></div>
                    <span className="alerts-feed-pending">Feed pending</span>
                  </article>
                  <article className="alerts-category-card">
                    <span className="alerts-category-symbol">🌡</span>
                    <div><h3>Heatwaves</h3><p>Extreme temperature conditions</p></div>
                    <span className="alerts-feed-pending">Feed pending</span>
                  </article>
                  <article className="alerts-category-card">
                    <span className="alerts-category-symbol">🌀</span>
                    <div><h3>Cyclones</h3><p>Tropical cyclone and wind threats</p></div>
                    <span className="alerts-feed-pending">Feed pending</span>
                  </article>
                  <article className="alerts-category-card">
                    <span className="alerts-category-symbol">🌫</span>
                    <div><h3>Dense fog</h3><p>Reduced visibility conditions</p></div>
                    <span className="alerts-feed-pending">Feed pending</span>
                  </article>
                  <article className="alerts-category-card">
                    <span className="alerts-category-symbol">🌊</span>
                    <div><h3>Flooding</h3><p>Flood and water-related hazards</p></div>
                    <span className="alerts-feed-pending">Feed pending</span>
                  </article>
                </div>
              </section>

              <section className="alerts-information-panel">
                <div>
                  <span className="section-kicker">DATA INTEGRITY</span>
                  <h3>Official warnings only</h3>
                  <p>
                    This workspace is designed for verified warnings from
                    authoritative meteorological and disaster-management
                    agencies. Alert severity, affected areas, issue times,
                    expiry times and source attribution will appear when
                    a verified provider is integrated.
                  </p>
                </div>
                <div className="alerts-source-label">
                  <ShieldCheck size={17} />
                  <span>Unverified alerts are not displayed as facts.</span>
                </div>
              </section>
            </div>
          ) : (
            <section className="workspace-panel">
              <div className="workspace-panel-heading">
                <div>
                  <span className="section-kicker">MODULE DEVELOPMENT</span>
                  <h2>{activePage} workspace</h2>
                </div>
                <Activity size={19} />
              </div>

              <p className="workspace-description">
                This workspace has its own navigation destination. Its dedicated
                functionality and verified data integrations will be implemented
                in the upcoming development stages.
              </p>

              <div className="workspace-notice" role="status">
                <Activity size={18} />
                <p>
                  Development in progress. Existing Overview weather services
                  remain available from the Overview workspace.
                </p>
              </div>
            </section>
          )}

          <button
            type="button"
            className="workspace-return"
            onClick={() => setActivePage('Overview')}
          >
            Return to Overview
          </button>
        </div>
      )}
      </section>
    </main>
  )
}

export default App
