import { ArrowUpRight, Wind, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { formatDate, type AirData, type AirProperties } from './api';

const catalogUrl = 'https://opendata.euskadi.eus/api-air-quality/?api=air-quality';
const colors: Record<string, string> = {
  'muy buena': '#087d86', 'muy bueno': '#087d86',
  buena: '#328645', bueno: '#328645',
  mejorable: '#a06f09', regular: '#a06f09',
  mala: '#c34742', malo: '#c34742',
  'muy mala': '#89254b', 'muy malo': '#89254b',
};
const pollutantLabels: Record<string, string> = { NO2: 'NO₂', O3: 'O₃', SO2: 'SO₂', PM10: 'PM₁₀', 'PM2,5': 'PM₂,₅' };
const formatReading = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 });

export function airQualityColor({ quality, stale }: AirProperties) {
  return (stale ? undefined : colors[quality.toLowerCase()]) ?? '#657789';
}

interface LayerProps {
  data?: AirData;
  visible: boolean;
  isPending: boolean;
  isError: boolean;
  selectedId?: string;
  onVisibilityChange: (visible: boolean) => void;
  onSelect: (stationId: string) => void;
}

export function AirQualityLayer({ data, visible, isPending, isError, selectedId, onVisibilityChange, onSelect }: LayerProps) {
  const stations = data?.features ?? [];
  const stationCount = stations.length;
  const metadata = data?.metadata;

  return <div className="layer-card air-layer">
    <div className="layer-top">
      <span className="layer-icon"><Wind size={20} /></span>
      <div><strong>Calidad del aire</strong><small>{stationCount ? `${stationCount} ${stationCount === 1 ? 'estación' : 'estaciones'} · ICA horario` : 'Índice por estación'}</small></div>
      <label className="switch"><input type="checkbox" aria-label="Mostrar capa de calidad del aire" checked={visible} onChange={(event) => onVisibilityChange(event.target.checked)} /><span /></label>
    </div>
    {visible && stationCount > 0 && <select className="air-station-select" aria-label="Consultar estación de calidad del aire" value={selectedId ?? ''} onChange={(event) => onSelect(event.target.value)}>
      <option value="">Consultar una estación</option>
      {stations.map(({ properties }) => <option key={properties.station_id} value={properties.station_id}>{properties.name}</option>)}
    </select>}
    {visible && <>
      {isPending && <p className="air-layer-status" role="status">Consultando las estaciones…</p>}
      {isError && <p className="air-layer-status" role="status">No se pudo consultar la calidad del aire.{stationCount > 0 && ' Se muestran las últimas lecturas disponibles.'}</p>}
      {!isError && metadata?.last_error && <p className="air-layer-status" role="status">{metadata.last_error}{stationCount > 0 && ' Se muestran las últimas lecturas disponibles.'}</p>}
      {!isError && metadata?.status === 'empty' && !metadata.last_error && <p className="air-layer-status" role="status">Aún no hay mediciones disponibles.</p>}
      {!!metadata?.stale_stations && <p className="air-layer-status">Estaciones con lecturas antiguas en gris.</p>}
    </>}
    <a className="layer-source air-source" href={metadata?.catalog_url ?? catalogUrl} target="_blank" rel="noreferrer">OPEN DATA EUSKADI <ArrowUpRight size={12} /></a>
  </div>;
}

export function AirQualityDetail({ station, onClose }: { station: AirProperties; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [station.station_id]);

  return <article className="detail-panel" ref={panel}>
    <div className="detail-heading"><span className="eyebrow">ESTACIÓN DE CALIDAD DEL AIRE</span><button aria-label="Cerrar detalle de calidad del aire" onClick={onClose}><X size={18} /></button></div>
    <h3>{station.name}</h3>
    {station.address && <p className="air-address">{station.address}</p>}
    <div className="air-index"><span style={{ backgroundColor: airQualityColor(station) }} /> ICA horario · <strong>{station.quality}</strong></div>
    <dl className="air-readings">
      {station.readings.map((reading) => <div key={reading.name}><dt>{pollutantLabels[reading.name] ?? reading.name}</dt><dd>{formatReading.format(reading.value)} {reading.unit.replace('/m3', '/m³')}</dd></div>)}
    </dl>
    <p className="air-detail-date">Observación del {formatDate(station.observed_at)}</p>
    {station.stale && <p className="old-message">Lectura antigua.</p>}
  </article>;
}
