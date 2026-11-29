import { useEffect, useRef } from 'react';
import { ArrowUpRight, Bike, X } from 'lucide-react';
import { formatDate, type BikeData, type BikeFeature, type BikeProperties } from './api';

export type BikeFilter = 'all' | 'rental' | 'return';

function hasBikes({ availability, stale }: BikeProperties) {
  return !stale && !!availability?.is_installed && availability.is_renting && availability.bikes_available > 0;
}

function hasDocks({ availability, stale }: BikeProperties) {
  return !stale && !!availability?.is_installed && availability.is_returning && (availability.docks_available ?? 0) > 0;
}

export function matchesBikeFilter(station: BikeProperties, filter: BikeFilter) {
  return filter === 'all' || (filter === 'rental' ? hasBikes(station) : hasDocks(station));
}

export function bikeStationColor(station: BikeProperties) {
  if (hasBikes(station)) return '#7555a2';
  if (hasDocks(station)) return '#9879bd';
  return '#657789';
}

interface BikeLayerProps {
  data?: BikeData;
  stations: BikeFeature[];
  visible: boolean;
  isPending: boolean;
  isError: boolean;
  filter: BikeFilter;
  selectedId?: string;
  onFilterChange: (filter: BikeFilter) => void;
  onVisibilityChange: (visible: boolean) => void;
  onSelect: (id: string) => void;
}

export function BikeLayer({ data, stations, visible, isPending, isError, filter, selectedId, onFilterChange, onVisibilityChange, onSelect }: BikeLayerProps) {
  const total = data?.features.length ?? 0;
  const status = isPending ? 'Consultando Bilbaobizi…'
    : isError ? 'No se pudo consultar Bilbaobizi.'
    : data?.metadata.last_error ?? (!total ? 'Aún no hay datos de estaciones.' : null);

  return <div className="layer-card bike-layer">
    <div className="layer-top">
      <span className="layer-icon"><Bike size={20} /></span>
      <div><strong>Bilbaobizi</strong><small>{total ? `${total} ${total === 1 ? 'estación' : 'estaciones'}` : 'Bicicleta pública'}</small></div>
      <label className="switch"><input type="checkbox" aria-label="Mostrar capa de Bilbaobizi" checked={visible} onChange={(event) => onVisibilityChange(event.target.checked)} /><span /></label>
    </div>
    {visible && <>
      {total > 0 && <select className="bike-select" aria-label="Filtrar estaciones de Bilbaobizi" value={filter} onChange={(event) => onFilterChange(event.target.value as BikeFilter)}>
        <option value="all">Todas las estaciones</option>
        <option value="rental">Con bicicletas para alquilar</option>
        <option value="return">Con anclajes para devolver</option>
      </select>}
      {stations.length > 0 && <select className="bike-select" aria-label="Consultar estación de Bilbaobizi" value={selectedId ?? ''} onChange={(event) => onSelect(event.target.value)}>
        <option value="">Consultar una estación</option>
        {stations.map(({ properties }) => <option key={properties.station_id} value={properties.station_id}>{properties.name}</option>)}
      </select>}
      {total > 0 && stations.length === 0 && <p className="bike-status" role="status">Ninguna estación con esa disponibilidad.</p>}
      {status && <p className="bike-status" role="status">{status}{total > 0 && (isError || data?.metadata.last_error) && ' Se conserva el último estado disponible.'}</p>}
      {!!data?.metadata.stale_stations && <p className="bike-status">Algunas lecturas son antiguas.</p>}
    </>}
    <a className="layer-source bike-source" href={data?.metadata.catalog_url ?? 'https://www.bilbao.eus/apps/bilbaobizi/preguntas_frecuentes_es.htm'} target="_blank" rel="noreferrer">BILBAOBIZI <ArrowUpRight size={12} /></a>
  </div>;
}

export function BikeDetail({ station, onClose }: { station: BikeProperties; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: 'nearest' }); }, [station.station_id]);
  const { availability, stale } = station;

  return <article className="detail-panel bike-detail" ref={panel}>
    <div className="detail-heading"><span className="eyebrow">ESTACIÓN DE BILBAOBIZI</span><button aria-label="Cerrar detalle de Bilbaobizi" onClick={onClose}><X size={18} /></button></div>
    <h3>{station.name}</h3>
    {station.address && <p className="bike-address">{station.address}</p>}
    {!availability ? <p className="bike-note">Sin información de disponibilidad.</p> : <>
      {availability.is_installed ? <dl className="bike-readings">
        <div><dt>{stale ? 'Bicicletas registradas' : 'Bicicletas para alquilar'}</dt><dd>{stale || availability.is_renting ? availability.bikes_available : 'No disponible'}</dd></div>
        <div><dt>{stale ? 'Anclajes registrados' : 'Anclajes para devolver'}</dt><dd>{stale || availability.is_returning ? availability.docks_available ?? 'Sin datos' : 'No disponible'}</dd></div>
      </dl> : <p className="bike-note">{stale ? 'La estación figuraba fuera de servicio.' : 'Estación fuera de servicio.'}</p>}
      <p className="bike-note">Último reporte del {formatDate(availability.reported_at)}</p>
      {stale && <p className="old-message">Datos antiguos. La disponibilidad puede haber cambiado.</p>}
    </>}
  </article>;
}
