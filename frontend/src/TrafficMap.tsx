import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { type GeoJSONSource, type ExpressionSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed } from 'lucide-react';
import type { TrafficData, TrafficFeature } from './api';

const CENTER: [number, number] = [-2.935, 43.263];
maplibregl.setWorkerUrl(workerUrl);
const colors: ExpressionSpecification = [
  'case', ['boolean', ['get', 'stale'], true], '#94a3b8',
  ['==', ['get', 'occupancy'], null], '#94a3b8',
  ['<', ['get', 'occupancy'], 10], '#2bc79c',
  ['<', ['get', 'occupancy'], 30], '#f2b84a', '#ee765d',
];

interface Props {
  data?: TrafficData;
  visible: boolean;
  showOld: boolean;
  selectedId?: string;
  onSelect: (feature: TrafficFeature) => void;
}

export default function TrafficMap({ data, visible, showOld, selectedId, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const selection = useRef(onSelect);
  const currentData = useRef(data);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  selection.current = onSelect;
  currentData.current = data;

  useEffect(() => {
    if (!container.current) return;
    let instance: maplibregl.Map;
    try {
      instance = new maplibregl.Map({
        container: container.current,
        style: 'https://tiles.openfreemap.org/styles/positron',
        center: CENTER, zoom: 13.3, minZoom: 10, maxZoom: 19,
        maxBounds: [[-3.22, 43.05], [-2.65, 43.48]],
        attributionControl: { compact: true },
      });
    } catch {
      setMapError(true);
      return;
    }
    map.current = instance;
    const resizeObserver = new ResizeObserver(() => instance.resize());
    resizeObserver.observe(container.current);
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    instance.on('error', () => setMapError(true));
    instance.on('load', () => {
      setMapError(false);
      instance.addSource('traffic', {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] },
        attribution: 'Tráfico: <a href="https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico" target="_blank" rel="noreferrer">Ayuntamiento de Bilbao</a> · <a href="https://creativecommons.org/licenses/by/3.0/es/" target="_blank" rel="noreferrer">CC BY 3.0 ES</a>',
      });
      instance.addLayer({ id: 'traffic-fill', type: 'fill', source: 'traffic', paint: { 'fill-color': colors, 'fill-opacity': 0.7 } });
      instance.addLayer({ id: 'traffic-line', type: 'line', source: 'traffic', paint: { 'line-color': colors, 'line-width': 2.5, 'line-opacity': 0.95 } });
      instance.addLayer({ id: 'traffic-selected', type: 'line', source: 'traffic', filter: ['==', ['get', 'section_id'], ''], paint: { 'line-color': '#172c3b', 'line-width': 5 } });
      // Query tanto el relleno como el borde: facilita seleccionar tramos estrechos.
      instance.on('click', (event) => {
        const point = event.point;
        const features = instance.queryRenderedFeatures([[point.x - 4, point.y - 4], [point.x + 4, point.y + 4]], { layers: ['traffic-line', 'traffic-fill'] });
        const id = features[0]?.properties.section_id;
        const feature = currentData.current?.features.find((item) => item.properties.section_id === id);
        if (feature) selection.current(feature);
      });
      instance.on('mouseenter', 'traffic-fill', () => { instance.getCanvas().style.cursor = 'pointer'; });
      instance.on('mouseleave', 'traffic-fill', () => { instance.getCanvas().style.cursor = ''; });
      setReady(true);
    });
    return () => { resizeObserver.disconnect(); instance.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    const instance = map.current;
    (instance.getSource('traffic') as GeoJSONSource).setData({ type: 'FeatureCollection', features: data?.features ?? [] });
    const filter = showOld ? null : ['==', ['get', 'stale'], false] as maplibregl.FilterSpecification;
    for (const layer of ['traffic-fill', 'traffic-line']) {
      instance.setLayoutProperty(layer, 'visibility', visible ? 'visible' : 'none');
      instance.setFilter(layer, filter);
    }
    instance.setLayoutProperty('traffic-selected', 'visibility', visible ? 'visible' : 'none');
    const selectedFilter: maplibregl.FilterSpecification = showOld
      ? ['==', ['get', 'section_id'], selectedId ?? '']
      : ['all', ['==', ['get', 'section_id'], selectedId ?? ''], ['==', ['get', 'stale'], false]];
    instance.setFilter('traffic-selected', selectedFilter);
  }, [data, ready, visible, showOld, selectedId]);

  return <>
    <div className="map-canvas" ref={container} aria-label="Mapa interactivo de Bilbao" />
    {mapError && <div className="map-error" role="status">No se ha podido cargar parte del mapa. Comprueba tu conexión a Internet.</div>}
    <button className="map-home" aria-label="Centrar mapa en Bilbao" onClick={() => map.current?.flyTo({ center: CENTER, zoom: 13.3 })}><LocateFixed size={18} /></button>
  </>;
}
