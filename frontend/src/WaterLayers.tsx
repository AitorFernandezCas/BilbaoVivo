import { ArrowUpRight, Waves } from 'lucide-react';
import type { FeatureCollection, MultiLineString, MultiPolygon } from 'geojson';

export type FloodPeriod = 10 | 100 | 500;

const scenarios: { period: FloodPeriod; probability: string }[] = [
  { period: 10, probability: '10 %' },
  { period: 100, probability: '1 %' },
  { period: 500, probability: '0,2 %' },
];

type WaterProperties =
  | { kind: 'estuary' | 'river'; name: string }
  | { kind: 'flood'; return_period: FloodPeriod };

export interface WaterCartography extends FeatureCollection<MultiPolygon | MultiLineString, WaterProperties> {
  metadata: { fetched_on: string; source: string; attribution: string };
}

const hydrographyCatalog = 'https://www.geo.euskadi.eus/hidrografia-de-las-aguas-superficiales-de-la-capv-masas-de-agua-de-categoria-rio-transicion-costeras-embalses-zonas-humedas-artificiales-lagos/webgeo00-dataset/es/';
const floodCatalog = 'https://www.geo.euskadi.eus/cartografia-de-inundabilidad-de-la-capv/webgeo00-dataset/es/';

export async function fetchWaterCartography(signal?: AbortSignal): Promise<WaterCartography> {
  const response = await fetch('/bilbao-water.geojson', { signal });
  if (!response.ok) throw new Error('No se pudo cargar la cartografía de URA.');
  return response.json();
}

interface Props {
  riversVisible: boolean;
  floodVisible: boolean;
  period: FloodPeriod;
  isPending: boolean;
  isError: boolean;
  onRiversVisibilityChange: (visible: boolean) => void;
  onFloodVisibilityChange: (visible: boolean) => void;
  onPeriodChange: (period: FloodPeriod) => void;
}

export function WaterLayers({
  riversVisible, floodVisible, period, isPending, isError,
  onRiversVisibilityChange, onFloodVisibilityChange, onPeriodChange,
}: Props) {
  return <div className="layer-card water-layer">
    <div className="layer-top">
      <span className="layer-icon"><Waves size={20} /></span>
      <div><strong>Ría e inundabilidad</strong><small>Cartografía de URA</small></div>
    </div>
    <label className="water-toggle">
      <span><i className="water-swatch river-swatch" />Ría y ríos principales</span>
      <span className="switch"><input type="checkbox" checked={riversVisible} onChange={(event) => onRiversVisibilityChange(event.target.checked)} /><span /></span>
    </label>
    <label className="water-toggle">
      <span><i className="water-swatch flood-swatch" />Zonas inundables</span>
      <span className="switch"><input type="checkbox" checked={floodVisible} onChange={(event) => onFloodVisibilityChange(event.target.checked)} /><span /></span>
    </label>
    {floodVisible && <div className="flood-scenario">
      <label htmlFor="flood-period">Periodo de retorno</label>
      <select id="flood-period" value={period} onChange={(event) => {
        const scenario = scenarios.find(({ period }) => String(period) === event.target.value);
        if (scenario) onPeriodChange(scenario.period);
      }}>
        {scenarios.map(({ period, probability }) => <option key={period} value={period}>{period} años · {probability} anual</option>)}
      </select>
      <p>Probabilidad anual de igualar o superar el escenario. Cartografía de estudios aprobados.</p>
    </div>}
    {isPending && <p className="water-note" role="status">Cargando cartografía…</p>}
    {isError && <p className="water-note" role="status">No se pudo cargar la cartografía de URA.</p>}
    <div className="layer-source water-source">
      <span>EUSKO JAURLARITZA / GOBIERNO VASCO</span>
      <div>
        <a href={hydrographyCatalog} target="_blank" rel="noreferrer">Hidrografía <ArrowUpRight size={12} /></a>
        <a href={floodCatalog} target="_blank" rel="noreferrer">Inundabilidad <ArrowUpRight size={12} /></a>
      </div>
    </div>
  </div>;
}
