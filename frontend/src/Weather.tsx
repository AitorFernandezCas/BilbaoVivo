import { useEffect, useRef } from 'react';
import { ArrowUpRight, ChevronRight, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun, X } from 'lucide-react';
import { formatDate, type WeatherCurrent, type WeatherData } from './api';

const formatNumber = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const formatHour = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

function condition(code: number, isDay: boolean) {
  if (code === 0) return { label: 'Despejado', Icon: isDay ? Sun : Moon };
  if (code === 1 || code === 2) return { label: code === 1 ? 'Poco nuboso' : 'Parcialmente nuboso', Icon: isDay ? CloudSun : CloudMoon };
  if (code === 3) return { label: 'Cubierto', Icon: Cloud };
  if (code === 45 || code === 48) return { label: 'Niebla', Icon: CloudFog };
  if ([51, 53, 55].includes(code)) return { label: 'Llovizna', Icon: CloudDrizzle };
  if ([56, 57].includes(code)) return { label: 'Llovizna engelante', Icon: CloudDrizzle };
  if ([61, 63, 65].includes(code)) return { label: 'Lluvia', Icon: CloudRain };
  if ([66, 67].includes(code)) return { label: 'Lluvia engelante', Icon: CloudRain };
  if ([71, 73, 75, 77].includes(code)) return { label: 'Nieve', Icon: CloudSnow };
  if ([80, 81, 82].includes(code)) return { label: 'Chubascos', Icon: CloudRain };
  if ([85, 86].includes(code)) return { label: 'Chubascos de nieve', Icon: CloudSnow };
  if ([95, 96, 97, 99].includes(code)) return { label: [96, 99].includes(code) ? 'Tormenta con granizo' : 'Tormenta', Icon: CloudLightning };
  return { label: 'Estado sin clasificar', Icon: CloudSun };
}

function measure(value: number | null, unit: string) {
  return value === null ? '—' : `${formatNumber.format(value)} ${unit}`;
}

interface WeatherLayerProps {
  data?: WeatherData;
  visible: boolean;
  isPending: boolean;
  isError: boolean;
  onVisibilityChange: (visible: boolean) => void;
  onSelect: () => void;
}

export function WeatherLayer({ data, visible, isPending, isError, onVisibilityChange, onSelect }: WeatherLayerProps) {
  const current = data?.current;
  const { label, Icon } = current ? condition(current.weather_code, current.is_day) : { label: '', Icon: CloudSun };
  const status = isPending ? 'Consultando la meteorología…'
    : isError ? 'No se pudo consultar la meteorología.'
    : data?.metadata.last_error ?? (data?.metadata.stale ? 'Estimación antigua.' : !current ? 'Aún no hay datos meteorológicos.' : null);

  return <div className="layer-card weather-layer">
    <div className="layer-top">
      <span className="layer-icon"><Icon size={20} /></span>
      <div><strong>Meteorología</strong><small>{current ? `${measure(current.temperature, '°C')} · ${label}` : 'Bilbao centro'}</small></div>
      <label className="switch"><input type="checkbox" aria-label="Mostrar capa de meteorología" checked={visible} onChange={(event) => onVisibilityChange(event.target.checked)} /><span /></label>
    </div>
    {visible && current && <button type="button" className="weather-open" onClick={onSelect}>Ver previsión <ChevronRight size={14} /></button>}
    {visible && status && <p className="weather-layer-status" role="status">{status}{current && (isError || data?.metadata.last_error) && ' Se conservan los últimos datos.'}</p>}
    <div className="layer-source weather-source">
      <a href={data?.metadata.catalog_url ?? 'https://open-meteo.com/en/docs'} target="_blank" rel="noreferrer">OPEN-METEO <ArrowUpRight size={12} /></a>
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
    </div>
  </div>;
}

export function WeatherDetail({ data, current, onClose }: { data: WeatherData; current: WeatherCurrent; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: 'nearest' }); }, []);

  const { label, Icon } = condition(current.weather_code, current.is_day);
  const windDirection = current.wind_direction === null ? '' : ` ${compass[Math.round(current.wind_direction / 45) % compass.length]}`;
  const precipitationPeriod = formatNumber.format(current.interval_seconds / 60);

  return <article className="detail-panel weather-detail" ref={panel}>
    <div className="detail-heading"><span className="eyebrow">METEOROLOGÍA</span><button aria-label="Cerrar detalle de meteorología" onClick={onClose}><X size={18} /></button></div>
    <h3>{data.location.name}</h3>
    <div className="weather-current"><Icon size={24} /><strong>{measure(current.temperature, '°C')}</strong><span>{label}</span></div>
    <p className="weather-date">Estimación válida el {formatDate(current.valid_at)}</p>
    {data.metadata.stale && <p className="old-message">Estimación antigua.</p>}
    <dl className="weather-readings">
      <div><dt>Sensación térmica</dt><dd>{measure(current.apparent_temperature, '°C')}</dd></div>
      <div><dt>Humedad</dt><dd>{measure(current.humidity, '%')}</dd></div>
      <div><dt>Viento</dt><dd>{measure(current.wind_speed, 'km/h')}{current.wind_speed !== null && windDirection}</dd></div>
      <div><dt>Precipitación · últimos {precipitationPeriod} min</dt><dd>{measure(current.precipitation, 'mm')}</dd></div>
    </dl>
    {data.hourly.length > 0 && <>
      <h4>Previsión por horas</h4>
      <ul className="weather-hours">
        {data.hourly.map((hour) => {
          const { label: forecastLabel, Icon: ForecastIcon } = condition(hour.weather_code, hour.is_day);
          return <li key={hour.valid_at}>
            <time dateTime={hour.valid_at} title={formatDate(hour.valid_at)}>{formatHour.format(new Date(hour.valid_at))}</time>
            <ForecastIcon size={16} role="img" aria-label={forecastLabel} />
            <strong>{measure(hour.temperature, '°')}</strong>
            <span aria-label={`Probabilidad de precipitación ${measure(hour.precipitation_probability, '%')}`}>{measure(hour.precipitation_probability, '%')}</span>
          </li>;
        })}
      </ul>
      <p className="weather-date">Probabilidad de precipitación (%)</p>
    </>}
  </article>;
}
