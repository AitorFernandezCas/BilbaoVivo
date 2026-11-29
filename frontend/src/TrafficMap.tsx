import { useEffect, useRef, useState, type RefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import { type GeoJSONSource, type ExpressionSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed } from 'lucide-react';
import { airQualityColor } from './AirQuality';
import { bikeStationColor } from './Bilbaobizi';
import type { WorkLocation } from './RoadWorks';
import type { FloodPeriod, WaterCartography } from './WaterLayers';
import type { AirData, BikeFeature, NoiseData, TrafficData, TrafficFeature, WeatherData } from './api';
import bilbaoBoundary from './bilbao-boundary.json';

const bilbaoRing = bilbaoBoundary.coordinates[0];
const bilbaoBounds = new maplibregl.LngLatBounds();
for (const [lng, lat] of bilbaoRing) bilbaoBounds.extend([lng, lat]);
const withinBilbao: ExpressionSpecification = ['within', { type: 'Polygon', coordinates: [bilbaoRing] }];
const maxZoom = 19;
const exteriorLayer = 'bilbao-exterior';
const airLayer = 'air-stations';
const weatherLayer = 'weather-point';
const weatherLabel = 'weather-temperature';
const bikeLayer = 'bike-stations';
const bikeClusters = 'bike-clusters';
const bikeClusterCount = 'bike-cluster-count';
const worksLayer = 'road-works';
const worksCountLayer = 'road-works-count';
const noiseLayer = 'noise-stations';
const waterSource = 'water-cartography';
const riverLayers = ['bilbao-estuary', 'bilbao-rivers'] as const;
const floodLayers = ['flood-extent', 'flood-outline'] as const;
const geoEuskadiAttribution = '<a href="https://www.geo.euskadi.eus/" target="_blank" rel="noreferrer">Eusko Jaurlaritza / Gobierno Vasco</a>';
const municipalAttribution = '<a href="https://www.bilbao.eus/opendata/es/catalogo" target="_blank" rel="noreferrer">Ayuntamiento de Bilbao</a> · <a href="https://creativecommons.org/licenses/by/3.0/es/" target="_blank" rel="noreferrer">CC BY 3.0 ES</a>';
const noNoiseReading: ExpressionSpecification = ['!', ['boolean', ['get', 'has_reading'], false]];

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
  statsPanel: RefObject<HTMLDivElement | null>;
  airData?: AirData;
  airVisible: boolean;
  selectedAirId?: string;
  onSelectAir: (stationId: string) => void;
  weatherData?: WeatherData;
  weatherVisible: boolean;
  weatherSelected: boolean;
  onSelectWeather: () => void;
  bikeStations: BikeFeature[];
  bikesVisible: boolean;
  selectedBikeId?: string;
  onSelectBike: (stationId: string) => void;
  workLocations: WorkLocation[];
  worksVisible: boolean;
  selectedWorksId?: string;
  onSelectWorks: (locationId: string) => void;
  noiseData?: NoiseData;
  noiseVisible: boolean;
  selectedNoiseId?: string;
  onSelectNoise: (stationId: string) => void;
  waterData?: WaterCartography;
  riversVisible: boolean;
  floodVisible: boolean;
  floodPeriod: FloodPeriod;
}

function overviewPadding(stats: HTMLDivElement | null) {
  return { top: stats ? stats.offsetTop + stats.offsetHeight + 12 : 242, bottom: 105, left: 24, right: 24 };
}

export default function TrafficMap({
  data, visible, showOld, selectedId, onSelect, statsPanel, airData, airVisible, selectedAirId, onSelectAir,
  weatherData, weatherVisible, weatherSelected, onSelectWeather,
  bikeStations, bikesVisible, selectedBikeId, onSelectBike,
  workLocations, worksVisible, selectedWorksId, onSelectWorks,
  noiseData, noiseVisible, selectedNoiseId, onSelectNoise,
  waterData, riversVisible, floodVisible, floodPeriod,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const selection = useRef(onSelect);
  const currentData = useRef(data);
  const airSelection = useRef(onSelectAir);
  const weatherSelection = useRef(onSelectWeather);
  const bikeSelection = useRef(onSelectBike);
  const worksSelection = useRef(onSelectWorks);
  const noiseSelection = useRef(onSelectNoise);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  selection.current = onSelect;
  currentData.current = data;
  airSelection.current = onSelectAir;
  weatherSelection.current = onSelectWeather;
  bikeSelection.current = onSelectBike;
  worksSelection.current = onSelectWorks;
  noiseSelection.current = onSelectNoise;

  useEffect(() => {
    if (!container.current) return;
    let instance: maplibregl.Map;
    let minZoom = 0;
    try {
      instance = new maplibregl.Map({
        container: container.current,
        style: 'https://tiles.openfreemap.org/styles/positron',
        center: bilbaoBounds.getCenter(),
        maxZoom,
        maxPitch: 0,
        dragRotate: false,
        transformConstrain: (center, zoom) => ({
          center: new maplibregl.LngLat(
            Math.min(bilbaoBounds.getEast(), Math.max(bilbaoBounds.getWest(), center.lng)),
            Math.min(bilbaoBounds.getNorth(), Math.max(bilbaoBounds.getSouth(), center.lat)),
          ),
          zoom: Math.min(maxZoom, Math.max(minZoom, zoom)),
        }),
        attributionControl: { compact: true },
      });
    } catch {
      setMapError(true);
      return;
    }
    map.current = instance;
    const updateOverview = () => {
      const wasOverview = instance.getZoom() === instance.getMinZoom();
      const overview = instance.cameraForBounds(bilbaoBounds, { padding: overviewPadding(statsPanel.current) });
      if (overview?.zoom === undefined) return;
      minZoom = overview.zoom;
      instance.setMinZoom(minZoom);
      if (wasOverview) instance.jumpTo(overview);
    };
    updateOverview();
    instance.on('resize', updateOverview);
    const statsObserver = new ResizeObserver(updateOverview);
    if (statsPanel.current) statsObserver.observe(statsPanel.current);
    instance.keyboard.disableRotation();
    instance.touchZoomRotate.disableRotation();
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    instance.on('error', () => setMapError(true));
    instance.on('style.load', () => {
      for (const layer of instance.getStyle().layers) {
        if (layer.type === 'symbol' && layer['source-layer'] === 'place') {
          // Positron usa filtros de expresión en las capas de topónimos.
          const placeFilter = layer.filter as ExpressionSpecification | boolean | undefined;
          instance.setFilter(layer.id, ['all', placeFilter ?? true, withinBilbao]);
        }
      }
      instance.addSource(waterSource, {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] },
        attribution: geoEuskadiAttribution,
      });
      instance.addLayer({
        id: floodLayers[0], type: 'fill', source: waterSource,
        paint: { 'fill-color': '#7650ad', 'fill-opacity': 0.28 },
      });
      instance.addLayer({
        id: floodLayers[1], type: 'line', source: waterSource,
        paint: { 'line-color': '#6a459e', 'line-opacity': 0.76, 'line-width': 1.4 },
      });
      instance.addLayer({
        id: riverLayers[0], type: 'fill', source: waterSource, filter: ['==', ['get', 'kind'], 'estuary'],
        paint: { 'fill-color': '#2885ae', 'fill-opacity': 0.74, 'fill-outline-color': '#17698d' },
      });
      instance.addLayer({
        id: riverLayers[1], type: 'line', source: waterSource, filter: ['==', ['get', 'kind'], 'river'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#217fa9', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.8, 17, 3] },
      });
      instance.addSource('traffic', {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] },
        attribution: municipalAttribution,
      });
      instance.addLayer({ id: 'traffic-fill', type: 'fill', source: 'traffic', paint: { 'fill-color': colors, 'fill-opacity': 0.7 } });
      instance.addLayer({ id: 'traffic-line', type: 'line', source: 'traffic', paint: { 'line-color': colors, 'line-width': 2.5, 'line-opacity': 0.95 } });
      instance.addLayer({ id: 'traffic-selected', type: 'line', source: 'traffic', filter: ['==', ['get', 'section_id'], ''], paint: { 'line-color': '#172c3b', 'line-width': 5 } });
      instance.addSource(bikeLayer, {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterMaxZoom: 14, clusterRadius: 30,
        attribution: '<a href="https://www.bilbao.eus/apps/bilbaobizi/preguntas_frecuentes_es.htm" target="_blank" rel="noreferrer">Bilbaobizi</a>',
      });
      instance.addLayer({
        id: bikeClusters, type: 'circle', source: bikeLayer, filter: ['has', 'point_count'],
        paint: { 'circle-radius': 13, 'circle-color': '#7555a2', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
      });
      instance.addLayer({
        id: bikeClusterCount, type: 'symbol', source: bikeLayer, filter: ['has', 'point_count'],
        layout: { 'text-field': ['to-string', ['get', 'point_count']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': '#fff' },
      });
      instance.addLayer({
        id: bikeLayer, type: 'circle', source: bikeLayer, filter: ['all', ['!', ['has', 'point_count']], withinBilbao],
        paint: { 'circle-radius': 6, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
      });
      instance.addSource(worksLayer, {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterMaxZoom: 14, clusterRadius: 34,
        clusterProperties: { work_count: ['+', ['get', 'work_count']] },
        attribution: municipalAttribution,
      });
      const multipleWorks: ExpressionSpecification = ['>', ['number', ['get', 'work_count'], 0], 1];
      instance.addLayer({
        id: worksLayer, type: 'circle', source: worksLayer, filter: ['any', ['has', 'point_count'], withinBilbao],
        paint: { 'circle-radius': ['case', multipleWorks, 13, 7], 'circle-color': '#a25c17', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
      });
      instance.addLayer({
        id: worksCountLayer, type: 'symbol', source: worksLayer, filter: multipleWorks,
        layout: { 'text-field': ['to-string', ['get', 'work_count']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': '#fff' },
      });
      instance.addSource(noiseLayer, {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: municipalAttribution,
      });
      instance.addLayer({
        id: noiseLayer, type: 'circle', source: noiseLayer, filter: withinBilbao,
        paint: {
          'circle-radius': 6,
          'circle-color': ['case', noNoiseReading, '#fff', ['boolean', ['get', 'stale'], false], '#687886', '#aa376d'],
          'circle-stroke-color': ['case', noNoiseReading, '#687886', '#fff'],
          'circle-stroke-width': 1.5,
        },
      });
      instance.addSource(airLayer, {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] },
        attribution: 'Aire: <a href="https://opendata.euskadi.eus/api-air-quality/?api=air-quality" target="_blank" rel="noreferrer">Open Data Euskadi</a>',
      });
      instance.addLayer({
        id: airLayer, type: 'circle', source: airLayer, filter: withinBilbao,
        paint: { 'circle-radius': 8, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
      });
      instance.addSource(weatherLayer, {
        type: 'geojson', data: { type: 'FeatureCollection', features: [] },
        attribution: '<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>',
      });
      instance.addLayer({
        id: weatherLayer, type: 'circle', source: weatherLayer, filter: withinBilbao,
        paint: {
          'circle-radius': 18, 'circle-color': ['case', ['boolean', ['get', 'stale'], false], '#657789', '#375b99'],
          'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
        },
      });
      instance.addLayer({
        id: weatherLabel, type: 'symbol', source: weatherLayer, filter: withinBilbao,
        layout: { 'text-field': ['get', 'temperature'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': '#fff' },
      });
      instance.addSource(exteriorLayer, {
        type: 'geojson',
        data: {
          type: 'Polygon',
          // El perímetro municipal es el hueco por el que se muestra el mapa.
          coordinates: [[[-4, 42], [-2, 42], [-2, 44], [-4, 44], [-4, 42]], bilbaoRing.slice().reverse()],
        },
        attribution: geoEuskadiAttribution,
      });
      instance.addLayer({ id: exteriorLayer, type: 'fill', source: exteriorLayer, paint: { 'fill-color': '#e5ece9' } });
      const isOutsideBilbao = (point: maplibregl.Point) =>
        instance.queryRenderedFeatures(point, { layers: [exteriorLayer] }).length > 0;

      // Query tanto el relleno como el borde: facilita seleccionar tramos estrechos.
      instance.on('click', (event) => {
        const point = event.point;
        if (isOutsideBilbao(point)) return;
        if (instance.queryRenderedFeatures(point, { layers: [weatherLayer] }).length > 0) {
          weatherSelection.current();
          return;
        }
        const stationId = instance.queryRenderedFeatures(point, { layers: [airLayer] })[0]?.properties.station_id;
        if (typeof stationId === 'string') {
          airSelection.current(stationId);
          return;
        }
        const noiseId = instance.queryRenderedFeatures(point, { layers: [noiseLayer] })[0]?.properties.station_id;
        if (typeof noiseId === 'string') {
          noiseSelection.current(noiseId);
          return;
        }
        const marker = instance.queryRenderedFeatures(point, { layers: [worksLayer, bikeLayer, bikeClusters] })[0];
        if (marker?.geometry.type === 'Point') {
          const { cluster_id, location_id, station_id } = marker.properties;
          if (typeof cluster_id === 'number') {
            const [longitude, latitude] = marker.geometry.coordinates;
            void (instance.getSource(marker.source) as GeoJSONSource).getClusterExpansionZoom(cluster_id)
              .then((zoom) => {
                if (map.current === instance && instance.getLayoutProperty(marker.layer.id, 'visibility') !== 'none') {
                  instance.easeTo({ center: [longitude, latitude], zoom });
                }
              })
              .catch(() => { /* El grupo puede cambiar al actualizar la capa. */ });
          } else if (typeof location_id === 'string') {
            worksSelection.current(location_id);
          } else if (typeof station_id === 'string') {
            bikeSelection.current(station_id);
          }
          return;
        }
        const features = instance.queryRenderedFeatures([[point.x - 4, point.y - 4], [point.x + 4, point.y + 4]], { layers: ['traffic-line', 'traffic-fill'] });
        const id = features[0]?.properties.section_id;
        const feature = currentData.current?.features.find((item) => item.properties.section_id === id);
        if (feature) selection.current(feature);
      });
      instance.on('mousemove', ({ point }) => {
        const selectable = instance.queryRenderedFeatures(point, { layers: [weatherLayer, airLayer, noiseLayer, worksLayer, bikeLayer, bikeClusters, 'traffic-line', 'traffic-fill'] }).length > 0;
        instance.getCanvas().style.cursor = selectable && !isOutsideBilbao(point) ? 'pointer' : '';
      });
    });
    instance.on('load', () => {
      setMapError(false);
      setReady(true);
    });
    return () => { statsObserver.disconnect(); instance.remove(); map.current = null; };
  }, [statsPanel]);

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

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const features = airData?.features.map((feature) => ({
      ...feature,
      properties: { station_id: feature.properties.station_id, color: airQualityColor(feature.properties) },
    })) ?? [];
    (instance.getSource(airLayer) as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    instance.setLayoutProperty(airLayer, 'visibility', airVisible ? 'visible' : 'none');
  }, [airData, ready, airVisible]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const selected: ExpressionSpecification = ['==', ['get', 'station_id'], selectedAirId ?? ''];
    map.current.setPaintProperty(airLayer, 'circle-stroke-color', ['case', selected, '#172c3b', '#fff']);
    map.current.setPaintProperty(airLayer, 'circle-radius', ['case', selected, 10, 8]);
  }, [ready, selectedAirId]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    (instance.getSource(weatherLayer) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: weatherData?.current ? [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: weatherData.location.coordinates },
        properties: { temperature: `${Math.round(weatherData.current.temperature)}°`, stale: weatherData.metadata.stale },
      }] : [],
    });
    for (const layer of [weatherLayer, weatherLabel]) instance.setLayoutProperty(layer, 'visibility', weatherVisible ? 'visible' : 'none');
  }, [ready, weatherData, weatherVisible]);

  useEffect(() => {
    if (!ready || !map.current) return;
    map.current.setPaintProperty(weatherLayer, 'circle-stroke-color', weatherSelected ? '#172c3b' : '#fff');
  }, [ready, weatherSelected]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const features = bikeStations.map((station) => ({
      ...station, properties: { station_id: station.properties.station_id, color: bikeStationColor(station.properties) },
    }));
    (instance.getSource(bikeLayer) as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    for (const layer of [bikeLayer, bikeClusters, bikeClusterCount]) instance.setLayoutProperty(layer, 'visibility', bikesVisible ? 'visible' : 'none');
  }, [ready, bikeStations, bikesVisible]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const selected: ExpressionSpecification = ['==', ['get', 'station_id'], selectedBikeId ?? ''];
    map.current.setPaintProperty(bikeLayer, 'circle-stroke-color', ['case', selected, '#172c3b', '#fff']);
    map.current.setPaintProperty(bikeLayer, 'circle-radius', ['case', selected, 8.5, 6]);
  }, [ready, selectedBikeId]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    (instance.getSource(worksLayer) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: workLocations.map(({ id, coordinates, works }) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { location_id: id, work_count: works.length },
      })),
    });
    for (const layer of [worksLayer, worksCountLayer]) instance.setLayoutProperty(layer, 'visibility', worksVisible ? 'visible' : 'none');
  }, [ready, workLocations, worksVisible]);

  useEffect(() => {
    if (!ready || !map.current) return;
    map.current.setPaintProperty(worksLayer, 'circle-stroke-color', ['case', ['==', ['get', 'location_id'], selectedWorksId ?? ''], '#172c3b', '#fff']);
  }, [ready, selectedWorksId]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const instance = map.current;
    (instance.getSource(noiseLayer) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: (noiseData?.features ?? []).map(({ geometry, properties }) => ({
        type: 'Feature', geometry,
        properties: { station_id: properties.station_id, has_reading: properties.reading !== null, stale: properties.stale },
      })),
    });
    instance.setLayoutProperty(noiseLayer, 'visibility', noiseVisible ? 'visible' : 'none');
  }, [ready, noiseData, noiseVisible]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const selected: ExpressionSpecification = ['==', ['get', 'station_id'], selectedNoiseId ?? ''];
    map.current.setPaintProperty(noiseLayer, 'circle-radius', ['case', selected, 9, 6]);
    map.current.setPaintProperty(noiseLayer, 'circle-stroke-color', ['case', selected, '#172c3b', noNoiseReading, '#687886', '#fff']);
  }, [ready, selectedNoiseId]);

  useEffect(() => {
    if (!ready || !map.current) return;
    (map.current.getSource(waterSource) as GeoJSONSource).setData({
      type: 'FeatureCollection', features: waterData?.features ?? [],
    });
  }, [ready, waterData]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const instance = map.current;
    for (const layer of riverLayers) instance.setLayoutProperty(layer, 'visibility', riversVisible ? 'visible' : 'none');
    for (const layer of floodLayers) {
      instance.setFilter(layer, ['all', ['==', ['get', 'kind'], 'flood'], ['==', ['get', 'return_period'], floodPeriod]]);
      instance.setLayoutProperty(layer, 'visibility', floodVisible ? 'visible' : 'none');
    }
  }, [ready, riversVisible, floodVisible, floodPeriod]);

  return <>
    <div className="map-canvas" ref={container} style={{ visibility: ready ? 'visible' : 'hidden' }} aria-label="Mapa interactivo de Bilbao" />
    {mapError && <div className="map-error" role="status">No se ha podido cargar parte del mapa. Comprueba tu conexión a Internet.</div>}
    <button className="map-home" aria-label="Centrar mapa en Bilbao" onClick={() => map.current?.fitBounds(bilbaoBounds, { padding: overviewPadding(statsPanel.current) })}><LocateFixed size={18} /></button>
  </>;
}
