import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from 'geojson';

export interface TrafficProperties {
  section_id: string;
  occupancy: number | null;
  intensity: number | null;
  speed: number | null;
  observed_at: string | null;
  stale: boolean;
}

export type TrafficFeature = Feature<Polygon | MultiPolygon, TrafficProperties>;
export interface TrafficData extends FeatureCollection<Polygon | MultiPolygon, TrafficProperties> {
  metadata: {
    status: 'empty' | 'ok' | 'degraded';
    fetched_at: string | null;
    latest_observed_at: string | null;
    last_attempt_at: string | null;
    last_error: string | null;
    source_url: string;
    catalog_url: string;
    attribution: string;
    update_interval_seconds: number;
    stale_after_seconds: number;
    total_sections: number;
    stale_sections: number;
  };
}

export async function fetchTraffic(): Promise<TrafficData> {
  const response = await fetch('/api/v1/traffic');
  if (!response.ok) throw new Error('No se puede conectar con el servicio de tráfico.');
  return response.json();
}

export interface AirReading {
  name: string;
  value: number;
  unit: string;
}

export interface AirProperties {
  station_id: string;
  name: string;
  address: string | null;
  quality: string;
  observed_at: string;
  stale: boolean;
  readings: AirReading[];
}

export type AirFeature = Feature<Point, AirProperties>;
export interface AirData extends FeatureCollection<Point, AirProperties> {
  metadata: {
    status: 'empty' | 'ok' | 'degraded';
    fetched_at: string | null;
    last_attempt_at: string | null;
    last_error: string | null;
    source_url: string;
    catalog_url: string;
    attribution: string;
    update_interval_seconds: number;
    stale_after_seconds: number;
    stale_stations: number;
  };
}

export async function fetchAirQuality(signal?: AbortSignal): Promise<AirData> {
  const response = await fetch('/api/v1/air-quality', { signal });
  if (!response.ok) throw new Error('No se puede consultar la calidad del aire.');
  return response.json();
}

interface WeatherConditions {
  valid_at: string;
  temperature: number;
  weather_code: number;
  is_day: boolean;
}

export interface WeatherCurrent extends WeatherConditions {
  apparent_temperature: number | null;
  humidity: number | null;
  precipitation: number | null;
  interval_seconds: number;
  wind_speed: number | null;
  wind_direction: number | null;
}

export interface WeatherHour extends WeatherConditions {
  precipitation_probability: number | null;
}

export interface WeatherData {
  location: { name: string; coordinates: [number, number] };
  current: WeatherCurrent | null;
  hourly: WeatherHour[];
  metadata: {
    status: 'empty' | 'ok' | 'degraded';
    stale: boolean;
    fetched_at: string | null;
    last_attempt_at: string | null;
    last_error: string | null;
    source_url: string;
    catalog_url: string;
    attribution: string;
    update_interval_seconds: number;
    stale_after_seconds: number;
  };
}

export async function fetchWeather(signal?: AbortSignal): Promise<WeatherData> {
  const response = await fetch('/api/v1/weather', { signal });
  if (!response.ok) throw new Error('No se puede consultar la meteorología.');
  return response.json();
}

export interface BikeAvailability {
  bikes_available: number;
  docks_available: number | null;
  is_installed: boolean;
  is_renting: boolean;
  is_returning: boolean;
  reported_at: string;
}

export interface BikeProperties {
  station_id: string;
  name: string;
  address: string | null;
  stale: boolean;
  availability: BikeAvailability | null;
}

export type BikeFeature = Feature<Point, BikeProperties>;
export interface BikeData extends FeatureCollection<Point, BikeProperties> {
  metadata: {
    status: 'empty' | 'ok' | 'degraded';
    stale_stations: number;
    published_at: string | null;
    fetched_at: string | null;
    last_attempt_at: string | null;
    last_error: string | null;
    source_url: string;
    catalog_url: string;
    attribution: string;
    update_interval_seconds: number;
    stale_after_seconds: number;
  };
}

export async function fetchBilbaobizi(signal?: AbortSignal): Promise<BikeData> {
  const response = await fetch('/api/v1/bilbaobizi', { signal });
  if (!response.ok) throw new Error('No se pudo consultar Bilbaobizi.');
  return response.json();
}

export interface WorkProperties {
  work_id: string;
  reference: string | null;
  kind: string;
  subtype: string | null;
  importance: string | null;
  description: string | null;
  starts_on: string | null;
  ends_on: string | null;
  time_restriction: boolean | null;
  phase: 'scheduled' | 'in_period' | 'undated';
}

export type WorkFeature = Feature<Point, WorkProperties>;
export interface WorksData extends FeatureCollection<Point, WorkProperties> {
  metadata: {
    status: 'empty' | 'ok' | 'degraded';
    stale: boolean;
    fetched_at: string | null;
    last_attempt_at: string | null;
    last_error: string | null;
    source_url: string;
    catalog_url: string;
    attribution: string;
    update_interval_seconds: number;
    stale_after_seconds: number;
  };
}

export async function fetchWorks(signal?: AbortSignal): Promise<WorksData> {
  const response = await fetch('/api/v1/works', { signal });
  if (!response.ok) throw new Error('No se pudieron consultar las obras.');
  return response.json();
}

export interface NoiseProperties {
  station_id: string;
  address: string | null;
  reading: { decibels: number; observed_at: string } | null;
  stale: boolean;
}

export interface NoiseData extends FeatureCollection<Point, NoiseProperties> {
  metadata: {
    status: 'empty' | 'ok' | 'degraded';
    fetched_at: string | null;
    last_attempt_at: string | null;
    last_error: string | null;
    source_url: string;
    catalog_url: string;
    attribution: string;
    update_interval_seconds: number;
    stale_after_seconds: number;
  };
}

export async function fetchNoise(signal?: AbortSignal): Promise<NoiseData> {
  const response = await fetch('/api/v1/noise', { signal });
  if (!response.ok) throw new Error('No se pudo consultar el ruido urbano.');
  return response.json();
}

export function formatDate(value: string | null): string {
  if (!value) return 'Sin fecha disponible';
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    year: 'numeric', timeZone: 'Europe/Madrid',
  }).format(new Date(value));
}

export function occupancyLevel(properties: TrafficProperties): string {
  if (properties.stale) return 'Medición antigua';
  if (properties.occupancy === null) return 'Sin ocupación disponible';
  if (properties.occupancy < 10) return 'Ocupación baja';
  if (properties.occupancy < 30) return 'Ocupación media';
  return 'Ocupación alta';
}
