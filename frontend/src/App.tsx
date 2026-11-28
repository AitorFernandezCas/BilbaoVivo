import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowUpRight, CarFront, ChevronRight, Clock3, Database, Layers3, MapPinned, RefreshCw, Wind, CloudSun, X, Radio, Info } from 'lucide-react';
import TrafficMap from './TrafficMap';
import { fetchTraffic, formatDate, occupancyLevel, type TrafficFeature } from './api';

export default function App() {
  const [visible, setVisible] = useState(true);
  const [showOld, setShowOld] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();
  const traffic = useQuery({ queryKey: ['traffic'], queryFn: fetchTraffic, refetchInterval: 60000, refetchIntervalInBackground: false, staleTime: 30000, retry: 2 });
  const data = traffic.data;
  const metadata = data?.metadata;
  const selected = data?.features.find((item) => item.properties.section_id === selectedId);
  const fresh = data?.features.filter((item) => !item.properties.stale) ?? [];
  const occupancyValues = fresh.map((item) => item.properties.occupancy).filter((value): value is number => value !== null);
  const average = occupancyValues.length ? (occupancyValues.reduce((sum, value) => sum + value, 0) / occupancyValues.length).toFixed(1) : '—';
  const hasWarning = traffic.isError || metadata?.status === 'degraded' || !!metadata?.last_error;
  const select = (feature: TrafficFeature) => setSelectedId(feature.properties.section_id);

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Bilbao gemelo digital"><span className="brand-mark"><Layers3 size={24} /></span><span>bilbao<span className="brand-dot">.</span><small>GEMELO DIGITAL</small></span></a>
      <div className="workspace-label"><span className="pulse-dot" /> OBSERVATORIO URBANO <span className="version">01</span></div>
      <h1>La ciudad,<br /><span>en perspectiva.</span></h1>
      <p className="intro">Explora Bilbao a través de sus datos abiertos.</p>
      <div className="section-heading"><span>CAPAS DEL MAPA</span><Layers3 size={15} /></div>
      <div className="layer-card active">
        <div className="layer-top"><span className="layer-icon"><CarFront size={20} /></span><div><strong>Tráfico</strong><small>Estado de los tramos</small></div><label className="switch"><input type="checkbox" aria-label="Mostrar capa de tráfico" checked={visible} onChange={(event) => setVisible(event.target.checked)} /><span /></label></div>
        <div className="layer-source"><span className="pulse-dot" /> BILBAO OPEN DATA <span>GeoJSON</span></div>
      </div>
      <div className="future-layer"><Wind size={20} /><div>Calidad del aire<small>Próximamente</small></div><span className="soon-tag">EN ESTUDIO</span></div>
      <div className="future-layer"><CloudSun size={20} /><div>Meteorología<small>Próximamente</small></div><span className="soon-tag">EN ESTUDIO</span></div>
      <div className="section-heading legend-heading"><span>OCUPACIÓN PUBLICADA</span><Info size={15} /></div>
      <div className="legend"><div><i className="green" /><span>Baja</span><small>&lt; 10</small></div><div><i className="yellow" /><span>Media</span><small>10–29</small></div><div><i className="orange" /><span>Alta</span><small>≥ 30</small></div><div><i className="gray" /><span>Antigua o sin ocupación</span></div></div>
      <p className="legend-note">Escala visual propia sobre el valor de la fuente. No es una clasificación oficial de congestión.</p>
      <label className="old-toggle"><input type="checkbox" checked={showOld} onChange={(event) => setShowOld(event.target.checked)} /> Mostrar mediciones antiguas</label>
      <div className="sidebar-footer"><div><Database size={16} /><span>Datos abiertos. Ciudad abierta.</span></div><a href={metadata?.catalog_url ?? 'https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico'} target="_blank" rel="noreferrer">Ayuntamiento de Bilbao · CC BY 3.0 ES <ArrowUpRight size={12} /></a><small>Entorno local · Sin servicios de pago</small></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb"><MapPinned size={17} /><span>Bilbao</span><ChevronRight size={14} /><strong>Movilidad urbana</strong></div><div className="header-right"><span className={`status-pill ${hasWarning ? 'warning' : ''}`}><span className="pulse-dot" />{traffic.isPending ? 'Conectando' : hasWarning ? 'Revisar actualización' : metadata?.status === 'empty' ? 'Esperando datos' : 'Datos disponibles'}</span><span className="local-badge">MVP LOCAL</span></div></header>
      <section className="map-area" aria-label="Observatorio de tráfico">
        <TrafficMap data={data} visible={visible} showOld={showOld} selectedId={selectedId} onSelect={select} />
        <div className="map-title"><div className="eyebrow">MOVILIDAD / BILBAO</div><h2>Pulso de la ciudad</h2><p>El último estado disponible del tráfico.</p></div>
        <div className="stats-row"><article className="stat-card"><div className="stat-label">TRAMOS REGISTRADOS <Layers3 size={16} /></div><strong>{metadata?.total_sections ?? '—'}<span>tramos</span></strong><small>Red municipal de tráfico</small></article><article className="stat-card"><div className="stat-label">MEDICIONES RECIENTES <Radio size={16} /></div><strong>{data ? fresh.length : '—'}<span>tramos</span></strong><small>Observados en las últimas {metadata ? Math.round(metadata.stale_after_seconds / 3600) : 24} h</small></article><article className="stat-card"><div className="stat-label">OCUPACIÓN MEDIA <Activity size={16} /></div><strong>{average}<span>valor fuente</span></strong><small>Solo mediciones recientes</small></article></div>
        {traffic.isPending && <div className="notice" role="status"><RefreshCw size={18} className="spinning" /><div><strong>Conectando con Bilbao</strong><p>Consultando el último estado guardado.</p></div></div>}
        {hasWarning && <div className="notice warning-notice" role="alert"><Info size={20} /><div><strong>{traffic.isError ? 'Servicio no disponible' : 'Actualización pendiente'}</strong><p>{traffic.isError ? 'No se pudo consultar la API. Comprueba que los servicios estén arrancados.' : metadata?.last_error ?? 'La última descarga supera el intervalo de vigencia.'}{data?.features.length ? ' Se conserva el último estado disponible.' : ''}</p></div></div>}
        {metadata?.status === 'empty' && !hasWarning && <div className="notice" role="status"><Database size={20} /><div><strong>Aún no hay datos de tráfico</strong><p>El actualizador descargará la fuente al arrancar. El mapa se actualizará automáticamente.</p></div></div>}
        {selected && <article className="detail-panel"><div className="detail-heading"><span className="eyebrow">DETALLE DEL TRAMO</span><button aria-label="Cerrar detalle" onClick={() => setSelectedId(undefined)}><X size={18} /></button></div><h3>Sección {selected.properties.section_id}</h3><p className={`detail-status ${selected.properties.stale ? 'old' : ''}`}><span className="pulse-dot" />{occupancyLevel(selected.properties)}</p><div className="detail-metrics"><div><small>Ocupación</small><strong>{selected.properties.occupancy ?? '—'}</strong></div><div><small>Intensidad</small><strong>{selected.properties.intensity ?? '—'}</strong></div><div><small>Velocidad</small><strong>{selected.properties.speed ?? '—'}</strong></div></div><div className="detail-date"><Clock3 size={15} /><div><small>Fecha de observación</small><span>{formatDate(selected.properties.observed_at)}</span></div></div>{selected.properties.stale && <p className="old-message">Esta medición es antigua o no tiene fecha. No representa el estado actual del tramo.</p>}<p className="metric-note">Valores publicados por la fuente. Unidades pendientes de confirmación en su documentación.</p></article>}
        <div className="map-caption"><MapPinned size={14} /><span>BILBAO, BIZKAIA</span><small>43.2630° N / 2.9350° W</small></div>
        <div className="update-card"><span className="update-icon"><Clock3 size={19} /></span><div><strong>Última descarga correcta</strong><span>{formatDate(metadata?.fetched_at ?? null)}</span><small>Última observación: {formatDate(metadata?.latest_observed_at ?? null)}</small><small>Descarga cada {metadata ? (metadata.update_interval_seconds >= 3600 ? `${metadata.update_interval_seconds / 3600} h` : `${metadata.update_interval_seconds} s`) : '24 h'} · Consulta de la API cada 60 s</small></div><button className="refresh-button" aria-label="Consultar de nuevo la API" title="Consulta el estado guardado; no fuerza una descarga de Bilbao" disabled={traffic.isFetching} onClick={() => { void traffic.refetch(); }}><RefreshCw size={17} className={traffic.isFetching ? 'spinning' : ''} /></button></div>
      </section>
    </main>
  </div>;
}
