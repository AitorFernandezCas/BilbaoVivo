import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowUpRight, CarFront, ChevronRight, Clock3, Database, Layers3, MapPinned, RefreshCw, X, Radio, Info } from 'lucide-react';
import { AirQualityDetail, AirQualityLayer } from './AirQuality';
import { BikeDetail, BikeLayer, matchesBikeFilter, type BikeFilter } from './Bilbaobizi';
import { groupWorkLocations, WorksDetail, WorksLayer } from './RoadWorks';
import TrafficMap from './TrafficMap';
import { NoiseDetail, NoiseLayer } from './UrbanNoise';
import { fetchWaterCartography, WaterLayers, type FloodPeriod } from './WaterLayers';
import { WeatherDetail, WeatherLayer } from './Weather';
import { fetchAirQuality, fetchBilbaobizi, fetchNoise, fetchTraffic, fetchWeather, fetchWorks, formatDate, occupancyLevel } from './api';

export default function App() {
  const [visible, setVisible] = useState(true);
  const [airVisible, setAirVisible] = useState(true);
  const [weatherVisible, setWeatherVisible] = useState(true);
  const [bikesVisible, setBikesVisible] = useState(true);
  const [worksVisible, setWorksVisible] = useState(true);
  const [noiseVisible, setNoiseVisible] = useState(true);
  const [riversVisible, setRiversVisible] = useState(true);
  const [floodVisible, setFloodVisible] = useState(true);
  const [floodPeriod, setFloodPeriod] = useState<FloodPeriod>(100);
  const [bikeFilter, setBikeFilter] = useState<BikeFilter>('all');
  const [showOld, setShowOld] = useState(true);
  const [selection, setSelection] = useState<{ layer: 'traffic' | 'air' | 'bikes' | 'works' | 'noise'; id: string } | { layer: 'weather' }>();
  const statsPanel = useRef<HTMLDivElement>(null);
  const traffic = useQuery({ queryKey: ['traffic'], queryFn: fetchTraffic, refetchInterval: 60000, refetchIntervalInBackground: false, staleTime: 30000, retry: 2 });
  const air = useQuery({ queryKey: ['air-quality'], queryFn: ({ signal }) => fetchAirQuality(signal), refetchInterval: 60000, staleTime: 30000 });
  const weather = useQuery({ queryKey: ['weather'], queryFn: ({ signal }) => fetchWeather(signal), refetchInterval: 60000, staleTime: 30000 });
  const bikes = useQuery({ queryKey: ['bilbaobizi'], queryFn: ({ signal }) => fetchBilbaobizi(signal), refetchInterval: 60000, staleTime: 30000 });
  const works = useQuery({ queryKey: ['works'], queryFn: ({ signal }) => fetchWorks(signal), refetchInterval: 60000, staleTime: 30000 });
  const noise = useQuery({ queryKey: ['noise'], queryFn: ({ signal }) => fetchNoise(signal), refetchInterval: 60000, staleTime: 30000 });
  const water = useQuery({ queryKey: ['water-cartography'], queryFn: ({ signal }) => fetchWaterCartography(signal), staleTime: Infinity });
  const workLocations = useMemo(() => groupWorkLocations(works.data?.features), [works.data?.features]);
  const bikeStations = useMemo(() => bikes.data?.features.filter((station) => matchesBikeFilter(station.properties, bikeFilter)) ?? [], [bikes.data, bikeFilter]);
  const data = traffic.data;
  const metadata = data?.metadata;
  const selectedId = selection?.layer === 'traffic' ? selection.id : undefined;
  const selectedAirId = selection?.layer === 'air' ? selection.id : undefined;
  const weatherSelected = selection?.layer === 'weather';
  const selected = data?.features.find((item) => item.properties.section_id === selectedId);
  const selectedStation = air.data?.features.find((item) => item.properties.station_id === selectedAirId);
  const selectedBike = selection?.layer === 'bikes' ? bikeStations.find((item) => item.properties.station_id === selection.id) : undefined;
  const selectedWorks = selection?.layer === 'works' ? workLocations.find((item) => item.id === selection.id) : undefined;
  const selectedNoise = selection?.layer === 'noise' ? noise.data?.features.find((item) => item.properties.station_id === selection.id) : undefined;
  const fresh = data?.features.filter((item) => !item.properties.stale) ?? [];
  const occupancyValues = fresh.map((item) => item.properties.occupancy).filter((value): value is number => value !== null);
  const average = occupancyValues.length ? (occupancyValues.reduce((sum, value) => sum + value, 0) / occupancyValues.length).toFixed(1) : '—';
  const hasWarning = traffic.isError || metadata?.status === 'degraded' || !!metadata?.last_error;
  const selectAir = (id: string) => setSelection(id ? { layer: 'air', id } : undefined);
  const selectWeather = () => setSelection({ layer: 'weather' });
  const selectBike = (id: string) => setSelection(id ? { layer: 'bikes', id } : undefined);
  const selectWorks = (id: string) => setSelection(id ? { layer: 'works', id } : undefined);
  const selectNoise = (id: string) => setSelection(id ? { layer: 'noise', id } : undefined);

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Bilbao gemelo digital"><span className="brand-mark"><Layers3 size={24} /></span><span>bilbao<span className="brand-dot">.</span><small>GEMELO DIGITAL</small></span></a>
      <div className="workspace-label"><span className="pulse-dot" /> OBSERVATORIO URBANO <span className="version">01</span></div>
      <h1>La ciudad,<br /><span>en perspectiva.</span></h1>
      <p className="intro">Explora Bilbao a través de sus datos abiertos.</p>
      <div className="section-heading layers-heading"><span>CAPAS DEL MAPA</span><Layers3 size={15} /><a className="map-jump" href="#mapa-bilbao">Ver mapa</a></div>
      <div className="layer-card active">
        <div className="layer-top"><span className="layer-icon"><CarFront size={20} /></span><div><strong>Tráfico</strong><small>Estado de los tramos</small></div><label className="switch"><input type="checkbox" aria-label="Mostrar capa de tráfico" checked={visible} onChange={(event) => setVisible(event.target.checked)} /><span /></label></div>
        <div className="layer-source"><span className="pulse-dot" /> BILBAO OPEN DATA <span>GeoJSON</span></div>
      </div>
      <WorksLayer data={works.data} locations={workLocations} visible={worksVisible} isPending={works.isPending} isError={works.isError} selectedId={selectedWorks?.id} onSelect={selectWorks} onVisibilityChange={(next) => {
        setWorksVisible(next);
        if (!next && selection?.layer === 'works') setSelection(undefined);
      }} />
      <WaterLayers riversVisible={riversVisible} floodVisible={floodVisible} period={floodPeriod} isPending={water.isPending} isError={water.isError}
        onRiversVisibilityChange={setRiversVisible} onFloodVisibilityChange={setFloodVisible} onPeriodChange={setFloodPeriod} />
      <AirQualityLayer data={air.data} visible={airVisible} isPending={air.isPending} isError={air.isError} selectedId={selectedStation?.properties.station_id} onSelect={selectAir} onVisibilityChange={(next) => {
        setAirVisible(next);
        if (!next && selection?.layer === 'air') setSelection(undefined);
      }} />
      <WeatherLayer data={weather.data} visible={weatherVisible} isPending={weather.isPending} isError={weather.isError} onSelect={selectWeather} onVisibilityChange={(next) => {
        setWeatherVisible(next);
        if (!next && weatherSelected) setSelection(undefined);
      }} />
      <BikeLayer data={bikes.data} stations={bikeStations} visible={bikesVisible} isPending={bikes.isPending} isError={bikes.isError} selectedId={selectedBike?.properties.station_id} filter={bikeFilter} onSelect={selectBike} onFilterChange={(next) => {
        setBikeFilter(next);
        if (selection?.layer === 'bikes') setSelection(undefined);
      }} onVisibilityChange={(next) => {
        setBikesVisible(next);
        if (!next && selection?.layer === 'bikes') setSelection(undefined);
      }} />
      <NoiseLayer data={noise.data} visible={noiseVisible} isPending={noise.isPending} isError={noise.isError} selectedId={selectedNoise?.properties.station_id} onSelect={selectNoise} onVisibilityChange={(next) => {
        setNoiseVisible(next);
        if (!next && selection?.layer === 'noise') setSelection(undefined);
      }} />
      <div className="section-heading legend-heading"><span>OCUPACIÓN PUBLICADA</span><Info size={15} /></div>
      <div className="legend"><div><i className="green" /><span>Baja</span><small>&lt; 10</small></div><div><i className="yellow" /><span>Media</span><small>10–29</small></div><div><i className="orange" /><span>Alta</span><small>≥ 30</small></div><div><i className="gray" /><span>Antigua o sin ocupación</span></div></div>
      <p className="legend-note">Escala visual propia sobre el valor de la fuente. No es una clasificación oficial de congestión.</p>
      <label className="old-toggle"><input type="checkbox" checked={showOld} onChange={(event) => setShowOld(event.target.checked)} /> Mostrar mediciones antiguas</label>
      <div className="sidebar-footer"><div><Database size={16} /><span>Datos abiertos. Ciudad abierta.</span></div><a href={metadata?.catalog_url ?? 'https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico'} target="_blank" rel="noreferrer">Ayuntamiento de Bilbao · CC BY 3.0 ES <ArrowUpRight size={12} /></a><small>Entorno local · Sin servicios de pago</small></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb"><MapPinned size={17} /><span>Bilbao</span><ChevronRight size={14} /><strong>Observatorio urbano</strong></div><div className="header-right"><span className={`status-pill ${hasWarning ? 'warning' : ''}`}><span className="pulse-dot" />{traffic.isPending ? 'Conectando' : hasWarning ? 'Revisar actualización' : metadata?.status === 'empty' ? 'Esperando datos' : 'Datos disponibles'}</span><span className="local-badge">MVP LOCAL</span></div></header>
      <section id="mapa-bilbao" className="map-area" aria-label="Mapa del observatorio urbano de Bilbao">
        <TrafficMap
          data={data} visible={visible} showOld={showOld} selectedId={selectedId}
          onSelect={(feature) => setSelection({ layer: 'traffic', id: feature.properties.section_id })} statsPanel={statsPanel}
          airData={air.data} airVisible={airVisible} selectedAirId={selectedAirId} onSelectAir={selectAir}
          weatherData={weather.data} weatherVisible={weatherVisible} weatherSelected={weatherSelected} onSelectWeather={selectWeather}
          bikeStations={bikeStations} bikesVisible={bikesVisible} selectedBikeId={selectedBike?.properties.station_id} onSelectBike={selectBike}
          workLocations={workLocations} worksVisible={worksVisible} selectedWorksId={selectedWorks?.id} onSelectWorks={selectWorks}
          noiseData={noise.data} noiseVisible={noiseVisible} selectedNoiseId={selectedNoise?.properties.station_id} onSelectNoise={selectNoise}
          waterData={water.data} riversVisible={riversVisible} floodVisible={floodVisible} floodPeriod={floodPeriod}
        />
        <div className="map-title"><div className="eyebrow">OBSERVATORIO / BILBAO</div><h2>Pulso de la ciudad</h2><p>Movilidad y medio ambiente en Bilbao.</p></div>
        <div className="stats-row" ref={statsPanel}><article className="stat-card"><div className="stat-label">TRAMOS REGISTRADOS <Layers3 size={16} /></div><strong>{metadata?.total_sections ?? '—'}<span>tramos</span></strong><small>Red municipal de tráfico</small></article><article className="stat-card"><div className="stat-label">MEDICIONES RECIENTES <Radio size={16} /></div><strong>{data ? fresh.length : '—'}<span>tramos</span></strong><small>Observados en las últimas {metadata ? Math.round(metadata.stale_after_seconds / 3600) : 24} h</small></article><article className="stat-card"><div className="stat-label">OCUPACIÓN MEDIA <Activity size={16} /></div><strong>{average}<span>valor fuente</span></strong><small>Solo mediciones recientes</small></article></div>
        {traffic.isPending && <div className="notice" role="status"><RefreshCw size={18} className="spinning" /><div><strong>Conectando con Bilbao</strong><p>Consultando el último estado guardado.</p></div></div>}
        {hasWarning && <div className="notice warning-notice" role="alert"><Info size={20} /><div><strong>{traffic.isError ? 'Servicio no disponible' : 'Actualización pendiente'}</strong><p>{traffic.isError ? 'No se pudo consultar la API. Comprueba que los servicios estén arrancados.' : metadata?.last_error ?? 'La última descarga supera el intervalo de vigencia.'}{data?.features.length ? ' Se conserva el último estado disponible.' : ''}</p></div></div>}
        {metadata?.status === 'empty' && !hasWarning && <div className="notice" role="status"><Database size={20} /><div><strong>Aún no hay datos de tráfico</strong><p>El actualizador descargará la fuente al arrancar. El mapa se actualizará automáticamente.</p></div></div>}
        {selected && <article className="detail-panel"><div className="detail-heading"><span className="eyebrow">DETALLE DEL TRAMO</span><button aria-label="Cerrar detalle" onClick={() => setSelection(undefined)}><X size={18} /></button></div><h3>Sección {selected.properties.section_id}</h3><p className={`detail-status ${selected.properties.stale ? 'old' : ''}`}><span className="pulse-dot" />{occupancyLevel(selected.properties)}</p><div className="detail-metrics"><div><small>Ocupación</small><strong>{selected.properties.occupancy ?? '—'}</strong></div><div><small>Intensidad</small><strong>{selected.properties.intensity ?? '—'}</strong></div><div><small>Velocidad</small><strong>{selected.properties.speed ?? '—'}</strong></div></div><div className="detail-date"><Clock3 size={15} /><div><small>Fecha de observación</small><span>{formatDate(selected.properties.observed_at)}</span></div></div>{selected.properties.stale && <p className="old-message">Esta medición es antigua o no tiene fecha. No representa el estado actual del tramo.</p>}<p className="metric-note">Valores publicados por la fuente. Unidades pendientes de confirmación en su documentación.</p></article>}
        {airVisible && selectedStation && <AirQualityDetail station={selectedStation.properties} onClose={() => setSelection(undefined)} />}
        {weatherVisible && weatherSelected && weather.data?.current && <WeatherDetail data={weather.data} current={weather.data.current} onClose={() => setSelection(undefined)} />}
        {bikesVisible && selectedBike && <BikeDetail station={selectedBike.properties} onClose={() => setSelection(undefined)} />}
        {worksVisible && selectedWorks && works.data && <WorksDetail location={selectedWorks} data={works.data} onClose={() => setSelection(undefined)} />}
        {noiseVisible && selectedNoise && noise.data && <NoiseDetail station={selectedNoise.properties} data={noise.data} onClose={() => setSelection(undefined)} />}
        <div className="map-caption"><MapPinned size={14} /><span>BILBAO, BIZKAIA</span><small>43.2630° N / 2.9350° W</small></div>
        <div className="update-card"><span className="update-icon"><Clock3 size={19} /></span><div><strong>Última descarga de tráfico</strong><span>{formatDate(metadata?.fetched_at ?? null)}</span><small>Última observación: {formatDate(metadata?.latest_observed_at ?? null)}</small><small>Descarga cada {metadata ? (metadata.update_interval_seconds >= 3600 ? `${metadata.update_interval_seconds / 3600} h` : `${metadata.update_interval_seconds} s`) : '24 h'} · Consulta de la API cada 60 s</small></div><button className="refresh-button" aria-label="Consultar de nuevo la API" title="Consulta el estado guardado; no fuerza una descarga de Bilbao" disabled={traffic.isFetching} onClick={() => { void traffic.refetch(); }}><RefreshCw size={17} className={traffic.isFetching ? 'spinning' : ''} /></button></div>
      </section>
    </main>
  </div>;
}
