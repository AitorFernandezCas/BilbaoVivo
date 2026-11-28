import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';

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
