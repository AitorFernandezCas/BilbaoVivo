import { useEffect, useRef } from 'react';
import { ArrowUpRight, Construction, X } from 'lucide-react';
import { formatDate, type WorkFeature, type WorkProperties, type WorksData } from './api';

export interface WorkLocation {
  id: string;
  coordinates: [number, number];
  works: WorkProperties[];
}

export function groupWorkLocations(features: WorkFeature[] = []) {
  const locations = new Map<string, WorkLocation>();
  for (const { geometry, properties } of features) {
    const [longitude, latitude] = geometry.coordinates;
    const id = `${longitude},${latitude}`;
    const location = locations.get(id);
    if (location) location.works.push(properties);
    else locations.set(id, { id, coordinates: [longitude, latitude], works: [properties] });
  }
  return [...locations.values()];
}

const workDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });
const phaseLabel = { scheduled: 'Programada', in_period: 'En el periodo previsto', undated: 'Fechas incompletas' };

function formatWorkDate(date: string | null) {
  return date ? workDate.format(new Date(`${date}T00:00:00Z`)) : 'Sin fecha publicada';
}

function locationLabel({ works }: WorkLocation) {
  const [first] = works;
  const text = first.description ?? [first.subtype ?? first.kind, first.reference].filter(Boolean).join(' · ');
  const short = text.length > 66 ? `${text.slice(0, 65)}…` : text;
  return works.length > 1 ? `${short} (+${works.length - 1})` : short;
}

interface WorksLayerProps {
  data?: WorksData;
  locations: WorkLocation[];
  visible: boolean;
  isPending: boolean;
  isError: boolean;
  selectedId?: string;
  onVisibilityChange: (visible: boolean) => void;
  onSelect: (id: string) => void;
}

export function WorksLayer({ data, locations, visible, isPending, isError, selectedId, onVisibilityChange, onSelect }: WorksLayerProps) {
  const count = data?.features.length ?? 0;
  const status = isPending ? 'Consultando las obras…'
    : isError ? 'No se pudieron consultar las obras.'
    : data?.metadata.last_error ?? (data?.metadata.stale ? 'La última descarga es antigua.'
      : data?.metadata.status === 'empty' ? 'Aún no se han descargado datos de obras.'
        : !count ? 'La fuente no recoge actuaciones vigentes o programadas.' : null);

  return <div className="layer-card works-layer">
    <div className="layer-top">
      <span className="layer-icon"><Construction size={20} /></span>
      <div><strong>Obras</strong><small>{count ? `${count} ${count === 1 ? 'actuación' : 'actuaciones'} en vía pública` : 'Afecciones al tráfico'}</small></div>
      <label className="switch"><input type="checkbox" aria-label="Mostrar capa de obras" checked={visible} onChange={(event) => onVisibilityChange(event.target.checked)} /><span /></label>
    </div>
    {visible && locations.length > 0 && <select className="works-select" aria-label="Consultar obras por ubicación" value={selectedId ?? ''} onChange={(event) => onSelect(event.target.value)}>
      <option value="">Consultar una ubicación</option>
      {locations.map((location) => <option key={location.id} value={location.id}>{locationLabel(location)}</option>)}
    </select>}
    {visible && status && <p className="works-note" role="status">{status}{count > 0 && (isError || data?.metadata.last_error) && ' Se muestran los datos guardados.'}</p>}
    <div className="layer-source works-source">
      <a href={data?.metadata.catalog_url ?? 'https://www.bilbao.eus/opendata/es/catalogo/dato-obras-trafico'} target="_blank" rel="noreferrer">BILBAO OPEN DATA <ArrowUpRight size={12} /></a>
      <a href="https://creativecommons.org/licenses/by/3.0/es/" target="_blank" rel="noreferrer">CC BY 3.0 ES</a>
    </div>
  </div>;
}

export function WorksDetail({ location, data, onClose }: { location: WorkLocation; data: WorksData; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: 'nearest' }); }, [location.id]);
  const multiple = location.works.length > 1;
  const [first] = location.works;

  return <article className="detail-panel works-detail" ref={panel}>
    <div className="detail-heading"><span className="eyebrow">OBRAS CON AFECCIÓN AL TRÁFICO</span><button aria-label="Cerrar detalle de obras" onClick={onClose}><X size={18} /></button></div>
    <h3>{multiple ? `${location.works.length} actuaciones` : first.subtype ?? first.kind}</h3>
    {location.works.map((work) => <section className="work-entry" key={work.work_id}>
      {multiple && <h4>{work.subtype ?? work.kind}</h4>}
      <p className="works-phase">{work.kind} · {phaseLabel[work.phase]}</p>
      {work.description && <p className="work-description">{work.description}</p>}
      <dl className="work-facts">
        <div><dt>Inicio previsto</dt><dd>{formatWorkDate(work.starts_on)}</dd></div>
        <div><dt>Fin previsto</dt><dd>{formatWorkDate(work.ends_on)}</dd></div>
        {work.importance && <div><dt>Importancia municipal</dt><dd>{work.importance}</dd></div>}
        {work.reference && <div><dt>Expediente</dt><dd>{work.reference}</dd></div>}
      </dl>
      {work.time_restriction && <p className="work-restriction">Restricción horaria indicada por el Ayuntamiento.</p>}
    </section>)}
    <p className="work-download">Descarga del {formatDate(data.metadata.fetched_at)}</p>
    {data.metadata.stale && <p className="old-message">La última descarga es antigua.</p>}
  </article>;
}
