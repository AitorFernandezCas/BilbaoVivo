import { useEffect, useRef } from 'react';
import { ArrowUpRight, AudioLines, Clock3, X } from 'lucide-react';
import { formatDate, type NoiseData, type NoiseProperties } from './api';

const decibels = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

interface NoiseLayerProps {
  data?: NoiseData;
  visible: boolean;
  isPending: boolean;
  isError: boolean;
  selectedId?: string;
  onVisibilityChange: (visible: boolean) => void;
  onSelect: (id: string) => void;
}

export function NoiseLayer({ data, visible, isPending, isError, selectedId, onVisibilityChange, onSelect }: NoiseLayerProps) {
  const stations = data?.features ?? [];
  const status = isPending ? 'Consultando los sonómetros…'
    : isError ? 'No se pudo consultar el ruido urbano.'
    : data?.metadata.last_error ?? (data?.metadata.status === 'empty' ? 'Aún no se han descargado datos de ruido.'
      : data?.metadata.status === 'degraded' ? 'No hay mediciones recientes.' : null);

  return <div className="layer-card noise-layer">
    <div className="layer-top">
      <span className="layer-icon"><AudioLines size={20} /></span>
      <div><strong>Ruido urbano</strong><small>{stations.length ? `${stations.length} ${stations.length === 1 ? 'sonómetro municipal' : 'sonómetros municipales'}` : 'Red municipal de sonómetros'}</small></div>
      <label className="switch"><input type="checkbox" aria-label="Mostrar capa de ruido urbano" checked={visible} onChange={(event) => onVisibilityChange(event.target.checked)} /><span /></label>
    </div>
    {visible && stations.length > 0 && <>
      <select className="noise-select" aria-label="Consultar un sonómetro" value={selectedId ?? ''} onChange={(event) => onSelect(event.target.value)}>
        <option value="">Consultar un sonómetro</option>
        {stations.map(({ properties }) => <option key={properties.station_id} value={properties.station_id}>
          {properties.address ? `${properties.address} · ${properties.station_id}` : properties.station_id}
        </option>)}
      </select>
      <div className="noise-legend"><span><i />Reciente</span><span><i />Antigua</span><span><i />Sin medición</span></div>
    </>}
    {visible && status && <p className="noise-note" role="status">{status}{stations.length > 0 && (isError || data?.metadata.last_error) && ' Se muestran los datos guardados.'}</p>}
    <div className="layer-source noise-source">
      <a href={data?.metadata.catalog_url ?? 'https://www.bilbao.eus/opendata/es/catalogo/dato-sonometros-mediciones'} target="_blank" rel="noreferrer">BILBAO OPEN DATA <ArrowUpRight size={12} /></a>
      <a href="https://creativecommons.org/licenses/by/3.0/es/" target="_blank" rel="noreferrer">CC BY 3.0 ES</a>
    </div>
  </div>;
}

export function NoiseDetail({ station, data, onClose }: { station: NoiseProperties; data: NoiseData; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: 'nearest' }); }, [station.station_id]);
  const { reading } = station;

  return <article className="detail-panel noise-detail" ref={panel}>
    <div className="detail-heading"><span className="eyebrow">SONÓMETRO MUNICIPAL</span><button aria-label="Cerrar detalle de ruido" onClick={onClose}><X size={18} /></button></div>
    <h3>{station.address ?? station.station_id}</h3>
    {station.address && <p className="noise-station-id">{station.station_id}</p>}
    {reading ? <>
      <div className="detail-metrics"><div><small>Última medición de ruido</small><strong>{decibels.format(reading.decibels)} dB</strong></div></div>
      <div className="detail-date"><Clock3 size={15} /><div><small>Fecha de medición</small><span>{formatDate(reading.observed_at)}</span></div></div>
      {station.stale && <p className="old-message">Medición antigua</p>}
    </> : <p className="old-message">Sin medición disponible para este sonómetro.</p>}
    <p className="noise-download">Descarga del {formatDate(data.metadata.fetched_at)}</p>
  </article>;
}
