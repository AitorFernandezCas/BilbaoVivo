import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import type { WorkLocation } from './RoadWorks';
import type { FloodPeriod, WaterCartography } from './WaterLayers';
import type { AirData, BikeData, BikeFeature, NoiseData, TrafficData, TrafficFeature, WeatherData, WorksData } from './api';

vi.mock('./TrafficMap', () => ({
  default: ({ data, visible, showOld, onSelect, airVisible, onSelectAir, weatherVisible, onSelectWeather, bikeStations, bikesVisible, onSelectBike, workLocations, worksVisible, onSelectWorks, noiseVisible, onSelectNoise, waterData, riversVisible, floodVisible, floodPeriod }: {
    data?: TrafficData; visible: boolean; showOld: boolean; onSelect: (feature: TrafficFeature) => void;
    airVisible: boolean; onSelectAir: (id: string) => void; weatherVisible: boolean; onSelectWeather: () => void;
    bikeStations: BikeFeature[]; bikesVisible: boolean; onSelectBike: (id: string) => void;
    workLocations: WorkLocation[]; worksVisible: boolean; onSelectWorks: (id: string) => void;
    noiseVisible: boolean; onSelectNoise: (id: string) => void;
    waterData?: WaterCartography; riversVisible: boolean; floodVisible: boolean; floodPeriod: FloodPeriod;
  }) => <div data-testid="map" data-visible={String(visible)} data-old={String(showOld)} data-air-visible={String(airVisible)} data-weather-visible={String(weatherVisible)} data-bikes-visible={String(bikesVisible)} data-bike-ids={bikeStations.map(({ properties }) => properties.station_id).join(',')} data-works-visible={String(worksVisible)} data-work-locations={String(workLocations.length)} data-noise-visible={String(noiseVisible)}
    data-water-count={waterData?.features.length} data-rivers-visible={String(riversVisible)} data-flood-visible={String(floodVisible)} data-flood-period={floodPeriod}>
    <button onClick={() => data && onSelect(data.features[0])}>Seleccionar tramo</button>
    <button onClick={() => onSelectAir('60')}>Seleccionar estación</button>
    <button onClick={onSelectWeather}>Seleccionar meteorología</button>
    <button onClick={() => onSelectBike('1')}>Seleccionar punto Bilbaobizi</button>
    <button onClick={() => workLocations[0] && onSelectWorks(workLocations[0].id)}>Seleccionar obras del mapa</button>
    <button onClick={() => onSelectNoise('BI-RUI-01')}>Seleccionar sonómetro del mapa</button>
  </div>,
}));

const fixture: TrafficData = {
  type: 'FeatureCollection', features: [{ type: 'Feature', id: '248', geometry: { type: 'Polygon', coordinates: [[[-2.94, 43.26], [-2.93, 43.26], [-2.93, 43.27], [-2.94, 43.26]]] }, properties: { section_id: '248', occupancy: 6, intensity: 891, speed: 31, observed_at: '2018-05-23T08:10:00Z', stale: true } }],
  metadata: { status: 'ok', fetched_at: '2026-10-07T14:35:00Z', latest_observed_at: '2018-05-23T08:10:00Z', last_attempt_at: '2026-10-07T14:35:00Z', last_error: null, source_url: 'https://example.test', catalog_url: 'https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico', attribution: 'Ayuntamiento de Bilbao · CC BY 3.0 España', update_interval_seconds: 86400, stale_after_seconds: 86400, total_sections: 1, stale_sections: 1 },
};

const airFixture: AirData = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', id: '60', geometry: { type: 'Point', coordinates: [-2.935, 43.267] }, properties: {
    station_id: '60', name: 'MAZARREDO', address: null, quality: 'Buena', observed_at: '2026-10-07T14:00:00Z', stale: false,
    readings: [{ name: 'PM2,5', value: 9.5, unit: 'µg/m3' }],
  } }],
  metadata: { status: 'ok', fetched_at: '2026-10-07T16:35:00Z', last_attempt_at: '2026-10-07T16:35:00Z', last_error: null, source_url: 'https://api.euskadi.eus/air-quality', catalog_url: 'https://opendata.euskadi.eus/api-air-quality/?api=air-quality', attribution: 'Gobierno Vasco · Open Data Euskadi', update_interval_seconds: 3600, stale_after_seconds: 21600, stale_stations: 0 },
};

const weatherFixture: WeatherData = {
  location: { name: 'Bilbao centro', coordinates: [-2.9245, 43.2598] },
  current: { valid_at: '2026-10-07T14:00:00Z', temperature: 11.5, weather_code: 61, is_day: true, apparent_temperature: 10, humidity: 84, precipitation: 0, interval_seconds: 900, wind_speed: 6.3, wind_direction: 270 },
  hourly: [{ valid_at: '2026-10-07T15:00:00Z', temperature: 12, weather_code: 2, is_day: true, precipitation_probability: 65 }],
  metadata: { status: 'ok', stale: false, fetched_at: '2026-10-07T14:05:00Z', last_attempt_at: '2026-10-07T14:05:00Z', last_error: null, source_url: 'https://api.open-meteo.com/v1/forecast', catalog_url: 'https://open-meteo.com/en/docs', attribution: 'Open-Meteo · CC BY 4.0', update_interval_seconds: 900, stale_after_seconds: 3600 },
};

const bikeAvailability = { bikes_available: 7, docks_available: 5, is_installed: true, is_renting: true, is_returning: true, reported_at: '2026-10-07T14:00:00Z' };
const bikeFixture: BikeData = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature', id: '1', geometry: { type: 'Point', coordinates: [-2.935, 43.267] },
    properties: { station_id: '1', name: 'ARAGOI', address: 'Calle Aragón', stale: false, availability: { ...bikeAvailability, is_renting: false } },
  }, {
    type: 'Feature', id: '2', geometry: { type: 'Point', coordinates: [-2.940, 43.263] },
    properties: { station_id: '2', name: 'INDAUTXU', address: null, stale: false, availability: { ...bikeAvailability, docks_available: 0 } },
  }, {
    type: 'Feature', id: '3', geometry: { type: 'Point', coordinates: [-2.929, 43.254] },
    properties: { station_id: '3', name: 'ZABALA', address: null, stale: true, availability: bikeAvailability },
  }, {
    type: 'Feature', id: '4', geometry: { type: 'Point', coordinates: [-2.920, 43.259] },
    properties: { station_id: '4', name: 'CASCO VIEJO', address: null, stale: false, availability: null },
  }],
  metadata: { status: 'ok', stale_stations: 1, published_at: '2026-10-07T14:00:10Z', fetched_at: '2026-10-07T14:00:11Z', last_attempt_at: '2026-10-07T14:00:11Z', last_error: null, source_url: 'https://example.test', catalog_url: 'https://www.bilbao.eus/apps/bilbaobizi/preguntas_frecuentes_es.htm', attribution: 'Bilbaobizi · GBFS', update_interval_seconds: 60, stale_after_seconds: 300 },
};

const worksFixture: WorksData = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature', id: '1', geometry: { type: 'Point', coordinates: [-2.935, 43.267] },
    properties: { work_id: '1', reference: '2026-001', kind: 'Obra', subtype: 'Canalizaciones', importance: 'Media', description: 'RENOVACIÓN DE TUBERÍAS', starts_on: '2026-10-07', ends_on: '2026-10-19', time_restriction: true, phase: 'in_period' },
  }, {
    type: 'Feature', id: '2', geometry: { type: 'Point', coordinates: [-2.935, 43.267] },
    properties: { work_id: '2', reference: '2026-002', kind: 'Mantenimiento', subtype: 'Vialidad', importance: null, description: 'REPARACIÓN DE ACERAS', starts_on: '2026-10-09', ends_on: null, time_restriction: null, phase: 'scheduled' },
  }],
  metadata: { status: 'ok', stale: false, fetched_at: '2026-10-07T14:00:00Z', last_attempt_at: '2026-10-07T14:00:00Z', last_error: null, source_url: 'https://example.test', catalog_url: 'https://www.bilbao.eus/opendata/es/catalogo/dato-obras-trafico', attribution: 'Ayuntamiento de Bilbao · CC BY 3.0 España', update_interval_seconds: 86400, stale_after_seconds: 172800 },
};

const noiseFixture: NoiseData = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature', id: 'BI-RUI-01', geometry: { type: 'Point', coordinates: [-2.935, 43.267] },
    properties: { station_id: 'BI-RUI-01', address: 'PLAZA UNAMUNO', reading: { decibels: 64.4, observed_at: '2026-10-01T14:00:00Z' }, stale: true },
  }, {
    type: 'Feature', id: 'BI-RUI-02', geometry: { type: 'Point', coordinates: [-2.939, 43.266] },
    properties: { station_id: 'BI-RUI-02', address: null, reading: null, stale: false },
  }],
  metadata: { status: 'degraded', fetched_at: '2026-10-07T14:00:00Z', last_attempt_at: '2026-10-07T14:00:00Z', last_error: null, source_url: 'https://example.test', catalog_url: 'https://www.bilbao.eus/opendata/es/catalogo/dato-sonometros-mediciones', attribution: 'Ayuntamiento de Bilbao · CC BY 3.0 España', update_interval_seconds: 86400, stale_after_seconds: 172800 },
};

const waterFixture: WaterCartography = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature', geometry: { type: 'MultiLineString', coordinates: [[[-2.935, 43.267], [-2.939, 43.266]]] },
    properties: { kind: 'river', name: 'Ibaizabal' },
  }],
  metadata: { fetched_on: '2026-11-29', source: 'https://example.test', attribution: 'Eusko Jaurlaritza / Gobierno Vasco' },
};

function mockFeeds(trafficData: TrafficData = fixture, airData: AirData = airFixture, weatherData: WeatherData = weatherFixture, bikeData: BikeData = bikeFixture, worksData: WorksData = worksFixture, noiseData: NoiseData = noiseFixture) {
  const feeds = { '/api/v1/traffic': trafficData, '/api/v1/air-quality': airData, '/api/v1/weather': weatherData, '/api/v1/bilbaobizi': bikeData, '/api/v1/works': worksData, '/api/v1/noise': noiseData, '/bilbao-water.geojson': waterFixture };
  vi.mocked(fetch).mockImplementation(async (url) => ({
    ok: true, json: async () => structuredClone(feeds[url as keyof typeof feeds]),
  } as Response));
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><App /></QueryClientProvider>);
  return client;
}

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); mockFeeds(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Observatorio', () => {
  it('permite alternar la ría y la inundabilidad de forma independiente y cambiar de escenario', async () => {
    setup();
    const map = screen.getByTestId('map');
    await waitFor(() => expect(map).toHaveAttribute('data-water-count', '1'));
    const period = screen.getByRole('combobox', { name: 'Periodo de retorno' });
    expect(period).toHaveValue('100');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(
      expect.arrayContaining(['10 años · 10 % anual', '100 años · 1 % anual', '500 años · 0,2 % anual']),
    );
    fireEvent.change(period, { target: { value: '500' } });
    expect(map).toHaveAttribute('data-flood-period', '500');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ría y ríos principales' }));
    expect(map).toHaveAttribute('data-rivers-visible', 'false');
    expect(map).toHaveAttribute('data-flood-visible', 'true');
    const flood = screen.getByRole('checkbox', { name: 'Zonas inundables' });
    fireEvent.click(flood);
    expect(map).toHaveAttribute('data-flood-visible', 'false');
    expect(screen.queryByRole('combobox', { name: 'Periodo de retorno' })).not.toBeInTheDocument();
    fireEvent.click(flood);
    expect(screen.getByRole('combobox', { name: 'Periodo de retorno' })).toHaveValue('500');
    expect(map).toHaveAttribute('data-visible', 'true');
  });

  it('muestra un error si falta la cartografía y deja disponible el tráfico', async () => {
    const fetchFeeds = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((url, options) => url === '/bilbao-water.geojson'
      ? Promise.resolve({ ok: false } as Response) : fetchFeeds(url, options));
    setup();
    expect(await screen.findByText('No se pudo cargar la cartografía de URA.')).toBeInTheDocument();
    expect(await screen.findByText('Datos disponibles')).toBeInTheDocument();
  });

  it('consulta el ruido en el mapa y distingue lecturas antiguas y ausentes', async () => {
    setup();
    expect(await screen.findByText('2 sonómetros municipales')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar sonómetro del mapa' }));
    expect(screen.getByRole('heading', { name: 'PLAZA UNAMUNO' })).toBeInTheDocument();
    expect(screen.getByText('64,4 dB')).toBeInTheDocument();
    expect(screen.getByText('Medición antigua')).toBeInTheDocument();
    expect(screen.getByText('Fecha de medición')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Consultar un sonómetro'), { target: { value: 'BI-RUI-02' } });
    expect(screen.getByText('Sin medición disponible para este sonómetro.')).toBeInTheDocument();
    expect(screen.queryByText('64,4 dB')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Mostrar capa de ruido urbano'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-noise-visible', 'false');
    expect(screen.queryByRole('heading', { name: 'BI-RUI-02' })).not.toBeInTheDocument();
  });

  it('muestra el estado vacío de ruido hasta la primera descarga', async () => {
    mockFeeds(fixture, airFixture, weatherFixture, bikeFixture, worksFixture, {
      ...noiseFixture, features: [], metadata: { ...noiseFixture.metadata, status: 'empty', fetched_at: null },
    });
    setup();
    expect(await screen.findByText('Aún no se han descargado datos de ruido.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Consultar un sonómetro')).not.toBeInTheDocument();
  });

  it('muestra la capa, controles, detalle y atribución', async () => {
    setup();
    await screen.findByText('Datos disponibles');
    expect(screen.getByText(/Ayuntamiento de Bilbao · CC BY/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Mostrar capa de tráfico'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-visible', 'false');
    fireEvent.click(screen.getByLabelText('Mostrar mediciones antiguas'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-old', 'false');
    fireEvent.click(screen.getByText('Seleccionar tramo'));
    expect(screen.getByText('Sección 248')).toBeInTheDocument();
    expect(screen.getByText(/No representa el estado actual/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cerrar detalle'));
    expect(screen.queryByText('Sección 248')).not.toBeInTheDocument();
  });
  it('muestra el estado vacío sin fabricar datos', async () => {
    mockFeeds({ ...fixture, features: [], metadata: { ...fixture.metadata, status: 'empty', total_sections: 0, stale_sections: 0, fetched_at: null } });
    setup();
    expect(await screen.findByText('Aún no hay datos de tráfico')).toBeInTheDocument();
    expect(screen.getByText('Esperando datos')).toBeInTheDocument();
  });
  it('mantiene los datos y explica el fallo de la fuente', async () => {
    mockFeeds({ ...fixture, metadata: { ...fixture.metadata, status: 'degraded', last_error: 'No se pudo descargar el tráfico.' } });
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Se conserva el último estado disponible.');
    fireEvent.click(screen.getByText('Seleccionar tramo'));
    expect(screen.getByText('Sección 248')).toBeInTheDocument();
  });
  it('muestra el fallo de API y permite consultar de nuevo', async () => {
    // App configura dos reintentos: se eliminan para este caso mediante caché.
    const client = setup();
    await screen.findByText('Datos disponibles');
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    client.setQueryDefaults(['traffic'], { retry: false });
    await client.refetchQueries({ queryKey: ['traffic'] });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Servicio no disponible'));
    expect(screen.getByLabelText('Consultar de nuevo la API')).toBeInTheDocument();
  });

  it('permite consultar la estación en el mapa y desde el selector', async () => {
    setup();
    const stationSelector = await screen.findByLabelText('Consultar estación de calidad del aire');
    fireEvent.click(screen.getByText('Seleccionar estación'));
    expect(screen.getByRole('heading', { name: 'MAZARREDO' })).toBeInTheDocument();
    expect(screen.getByText('Buena')).toBeInTheDocument();
    expect(screen.getByText('9,5 µg/m³')).toBeInTheDocument();
    expect(screen.getByText(/Observación del/)).toBeInTheDocument();
    expect(stationSelector).toHaveValue('60');
    fireEvent.click(screen.getByLabelText('Cerrar detalle de calidad del aire'));
    fireEvent.change(stationSelector, { target: { value: '60' } });
    expect(screen.getByRole('heading', { name: 'MAZARREDO' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Mostrar capa de calidad del aire'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-air-visible', 'false');
    expect(screen.getByTestId('map')).toHaveAttribute('data-visible', 'true');
    expect(screen.queryByRole('heading', { name: 'MAZARREDO' })).not.toBeInTheDocument();
  });

  it('avisa si la calidad del aire no se pudo actualizar y conserva su ficha', async () => {
    mockFeeds(fixture, { ...airFixture, metadata: { ...airFixture.metadata, status: 'degraded', last_error: 'Falló la descarga del aire.' } });
    setup();
    expect(await screen.findByText(/Se muestran las últimas lecturas disponibles/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Seleccionar estación'));
    expect(screen.getByText('9,5 µg/m³')).toBeInTheDocument();
    expect(await screen.findByText('Datos disponibles')).toBeInTheDocument();
  });

  it('muestra las condiciones meteorológicas y permite abrir la previsión desde el mapa y la capa', async () => {
    setup();
    const open = await screen.findByRole('button', { name: 'Ver previsión' });
    fireEvent.click(screen.getByText('Seleccionar meteorología'));
    expect(screen.getByRole('heading', { name: 'Bilbao centro' })).toBeInTheDocument();
    expect(screen.getByText('11,5 °C')).toBeInTheDocument();
    expect(screen.getByText('0 mm')).toBeInTheDocument();
    expect(screen.getByText('6,3 km/h O')).toBeInTheDocument();
    expect(screen.getByText('65 %')).toBeInTheDocument();
    expect(screen.getByText(/Estimación válida/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cerrar detalle de meteorología'));
    fireEvent.click(open);
    expect(screen.getByRole('heading', { name: 'Previsión por horas' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Mostrar capa de meteorología'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-weather-visible', 'false');
    expect(screen.getByTestId('map')).toHaveAttribute('data-air-visible', 'true');
    expect(screen.getByTestId('map')).toHaveAttribute('data-visible', 'true');
    expect(screen.queryByRole('heading', { name: 'Bilbao centro' })).not.toBeInTheDocument();
  });

  it('indica la falta de datos meteorológicos antes de la primera descarga', async () => {
    mockFeeds(fixture, airFixture, { ...weatherFixture, current: null, hourly: [], metadata: { ...weatherFixture.metadata, status: 'empty', fetched_at: null } });
    setup();
    expect(await screen.findByText('Aún no hay datos meteorológicos.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver previsión' })).not.toBeInTheDocument();
  });

  it('conserva la previsión y marca una estimación antigua si falla la descarga', async () => {
    mockFeeds(fixture, airFixture, { ...weatherFixture, metadata: { ...weatherFixture.metadata, status: 'degraded', stale: true, last_error: 'Falló la descarga de meteorología.' } });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver previsión' }));
    expect(screen.getByText('Estimación antigua.')).toBeInTheDocument();
    expect(screen.getByText(/Se conservan los últimos datos/)).toBeInTheDocument();
    expect(screen.getByText('65 %')).toBeInTheDocument();
  });

  it('filtra Bilbaobizi según los permisos de alquiler y devolución y la vigencia de los datos', async () => {
    setup();
    const filter = await screen.findByRole('combobox', { name: 'Filtrar estaciones de Bilbaobizi' });
    fireEvent.change(filter, { target: { value: 'rental' } });
    expect(screen.getByTestId('map')).toHaveAttribute('data-bike-ids', '2');
    fireEvent.change(filter, { target: { value: 'return' } });
    expect(screen.getByTestId('map')).toHaveAttribute('data-bike-ids', '1');
    fireEvent.click(screen.getByText('Seleccionar punto Bilbaobizi'));
    expect(screen.getByRole('heading', { name: 'ARAGOI' })).toBeInTheDocument();
    expect(screen.getByText('No disponible')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText(/Último reporte del/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar capa de Bilbaobizi' }));
    expect(screen.queryByRole('heading', { name: 'ARAGOI' })).not.toBeInTheDocument();
    expect(screen.getByTestId('map')).toHaveAttribute('data-bikes-visible', 'false');
    expect(screen.getByTestId('map')).toHaveAttribute('data-weather-visible', 'true');
  });

  it('distingue datos antiguos y estaciones sin información en la ficha de Bilbaobizi', async () => {
    setup();
    const stations = await screen.findByRole('combobox', { name: 'Consultar estación de Bilbaobizi' });
    fireEvent.change(stations, { target: { value: '3' } });
    expect(screen.getByText('Bicicletas registradas')).toBeInTheDocument();
    expect(screen.getByText(/La disponibilidad puede haber cambiado/)).toBeInTheDocument();
    fireEvent.change(stations, { target: { value: '4' } });
    expect(screen.getByText('Sin información de disponibilidad.')).toBeInTheDocument();
  });

  it('permite consultar las obras y el mantenimiento que comparten coordenadas', async () => {
    setup();
    const selector = await screen.findByRole('combobox', { name: 'Consultar obras por ubicación' });
    expect(screen.getByTestId('map')).toHaveAttribute('data-work-locations', '1');
    fireEvent.click(screen.getByText('Seleccionar obras del mapa'));
    expect(screen.getByRole('heading', { name: '2 actuaciones' })).toBeInTheDocument();
    expect(screen.getByText('RENOVACIÓN DE TUBERÍAS')).toBeInTheDocument();
    expect(screen.getByText('REPARACIÓN DE ACERAS')).toBeInTheDocument();
    expect(screen.getByText(/Restricción horaria indicada/)).toBeInTheDocument();
    expect(screen.getByText(/Mantenimiento · Programada/)).toBeInTheDocument();
    expect(screen.getByText('Sin fecha publicada')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cerrar detalle de obras'));
    fireEvent.change(selector, { target: { value: '-2.935,43.267' } });
    expect(screen.getByRole('heading', { name: '2 actuaciones' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Mostrar capa de obras'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-works-visible', 'false');
    expect(screen.getByTestId('map')).toHaveAttribute('data-visible', 'true');
    expect(screen.getByTestId('map')).toHaveAttribute('data-bikes-visible', 'true');
    expect(screen.queryByRole('heading', { name: '2 actuaciones' })).not.toBeInTheDocument();
  });

  it('distingue una descarga válida sin obras vigentes', async () => {
    mockFeeds(fixture, airFixture, weatherFixture, bikeFixture, { ...worksFixture, features: [] });
    setup();
    expect(await screen.findByText('La fuente no recoge actuaciones vigentes o programadas.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Consultar obras por ubicación' })).not.toBeInTheDocument();
  });
});
