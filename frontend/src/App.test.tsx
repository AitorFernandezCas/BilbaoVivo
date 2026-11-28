import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import type { TrafficData, TrafficFeature } from './api';

vi.mock('./TrafficMap', () => ({ default: ({ data, visible, showOld, onSelect }: { data?: TrafficData; visible: boolean; showOld: boolean; onSelect: (feature: TrafficFeature) => void }) => <div data-testid="map" data-visible={String(visible)} data-old={String(showOld)}><button onClick={() => data && onSelect(data.features[0])}>Seleccionar tramo</button></div> }));

const fixture: TrafficData = {
  type: 'FeatureCollection', features: [{ type: 'Feature', id: '248', geometry: { type: 'Polygon', coordinates: [[[-2.94, 43.26], [-2.93, 43.26], [-2.93, 43.27], [-2.94, 43.26]]] }, properties: { section_id: '248', occupancy: 6, intensity: 891, speed: 31, observed_at: '2018-05-23T08:10:00Z', stale: true } }],
  metadata: { status: 'ok', fetched_at: '2026-10-07T14:35:00Z', latest_observed_at: '2018-05-23T08:10:00Z', last_attempt_at: '2026-10-07T14:35:00Z', last_error: null, source_url: 'https://example.test', catalog_url: 'https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico', attribution: 'Ayuntamiento de Bilbao · CC BY 3.0 España', update_interval_seconds: 86400, stale_after_seconds: 86400, total_sections: 1, stale_sections: 1 },
};

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><App /></QueryClientProvider>);
  return client;
}

beforeEach(() => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => structuredClone(fixture) })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Observatorio', () => {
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
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ...fixture, features: [], metadata: { ...fixture.metadata, status: 'empty', total_sections: 0, stale_sections: 0, fetched_at: null } }) } as Response);
    setup();
    expect(await screen.findByText('Aún no hay datos de tráfico')).toBeInTheDocument();
    expect(screen.getByText('Esperando datos')).toBeInTheDocument();
  });
  it('mantiene los datos y explica el fallo de la fuente', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ...fixture, metadata: { ...fixture.metadata, status: 'degraded', last_error: 'No se pudo descargar el tráfico.' } }) } as Response);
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
});
