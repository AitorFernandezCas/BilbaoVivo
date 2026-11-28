# Bilbao · Gemelo digital

MVP local de un observatorio urbano: mapa 2D con el último estado disponible del tráfico de Bilbao. React/TypeScript, MapLibre, Flask hexagonal y PostgreSQL/PostGIS. Sin histórico ni servicios de pago.

## Arranque en Windows con Docker Desktop

1. Arrancar Docker Desktop con contenedores Linux (WSL 2).
2. Desde esta carpeta ejecutar:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Abrir **http://localhost:8080**. La API se publica en **http://localhost:5050/api/v1/traffic**, y su salud en **http://localhost:5050/api/v1/health**.

Compose espera a PostgreSQL, ejecuta las migraciones y después arranca la API, un único actualizador y el frontend. La primera descarga se hace al arrancar el actualizador. El volumen `postgres_data` mantiene el último estado al reiniciar.

```powershell
docker compose logs -f updater
docker compose ps
docker compose restart updater
docker compose down
```

Reiniciar el actualizador provoca una nueva descarga. `down` conserva los datos; **`down -v` los elimina**, por lo que no se necesita para el uso normal. Los puertos están vinculados únicamente a localhost. Las credenciales de ejemplo son para desarrollo local.

## Configuración

Copiar `.env.example` a `.env`. Compose lee ese archivo; al ejecutar Python directamente, definir las variables en el entorno.

| Variable | Valor inicial | Uso |
|---|---|---|
| `TRAFFIC_SOURCE_URL` | Endpoint municipal GeoJSON | Fuente HTTP |
| `TRAFFIC_UPDATE_INTERVAL_SECONDS` | `86400` | Descarga inicial y después cada 24 horas |
| `TRAFFIC_STALE_AFTER_SECONDS` | `86400` | Vigencia de observaciones y última descarga |
| `HTTP_TIMEOUT_SECONDS` | `30` | Timeout de red |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | `bilbao`, `bilbao`, `bilbao_local` | Base de datos local |
| `POSTGRES_PORT` | `55432` | Puerto de PostgreSQL en tu equipo; evita ocupar el 5432 habitual |
| `API_PORT`, `FRONTEND_PORT` | `5050`, `8080` | Puertos locales de API y frontend |
| `DATABASE_URL` | `postgresql+psycopg://bilbao:bilbao_local@localhost:55432/bilbao` | Python sin Compose; dentro de Compose se configura con host `db` |

Para aplicar cambios: `docker compose up -d`. Se debe mantener **una única réplica de `updater`**. El actualizador registra fallos e intenta de nuevo en la siguiente ejecución; nunca borra el último snapshot por un fallo de red o validación.

## Datos, fechas y representación

- Catálogo: https://www.bilbao.eus/opendata/es/catalogo/dato-estado-trafico
- Endpoint comprobado: https://www.bilbao.eus/aytoonline/srvDatasetTrafico?formato=geojson
- Campos municipales: `CodigoSeccion`, `Ocupacion`, `Intensidad`, `Velocidad`, `FechaHora`. Las geometrías son Polygon/MultiPolygon en longitud/latitud WGS84, con coordenadas próximas a Bilbao.
- La ficha declara actualización diaria aunque el título menciona tiempo real. Una muestra del 7 de octubre de 2026 contenía observaciones del mismo día y otras de años anteriores. No se garantiza una cadencia menor: el intervalo inicial es 24 h, configurable.
- `FechaHora`, que no incluye zona horaria, se interpreta como Europe/Madrid. La API usa fechas UTC y la interfaz muestra hora de Bilbao. Esta interpretación debe confirmarse si el proveedor aclara el contrato.
- `fetched_at` es la fecha de descarga correcta; cada tramo conserva su propio `observed_at`. `latest_observed_at` es el máximo, no la fecha de toda la red.
- Gris: observación de más de 24 h, sin fecha o sin ocupación. Los tramos antiguos pueden ocultarse. Verde: ocupación <10; amarillo: 10 a <30; naranja: ≥30. **Es una escala visual propia, no un indicador oficial de congestión.** Las unidades de los valores no se presuponen mientras la documentación municipal no las confirme.
- Una descarga vacía, duplicada, mal formada o con coordenadas incompatibles se rechaza por completo para conservar el último snapshot. Se admiten anillos cerrados con área; se preservan polígonos municipales que se cruzan a sí mismos, sin repararlos ni inventar geometrías.
- El botón de refresco consulta el estado guardado en la API. No fuerza llamadas a Bilbao. La consulta automática se realiza cada 60 s mientras la página esté visible.

## Arquitectura y contrato HTTP

```text
Bilbao Open Data → actualizador APScheduler → PostgreSQL/PostGIS
                                                   ↓
                                            API Flask → React/MapLibre
OpenFreeMap ────────────────────────────────────────────────→ mapa base
```

- `backend/bilbao/domain.py`: entidades sin dependencias de infraestructura.
- `application.py` y `ports.py`: casos de uso e interfaces de fuente/repositorio.
- `adapters/`: HTTPX/Pydantic, SQLAlchemy/GeoAlchemy2, Flask.
- `updater.py`: proceso separado de Gunicorn, sin programadores por worker.
- Alembic mantiene el esquema y habilita PostGIS. El reemplazo completo es transaccional; un bloqueo sobre los metadatos mantiene consistentes secciones y fechas durante las lecturas concurrentes.

`GET /api/v1/traffic`: GeoJSON FeatureCollection con propiedades normalizadas (`section_id`, `occupancy`, `intensity`, `speed`, `observed_at`, `stale`) y miembro `metadata` con procedencia, fechas, intervalos, recuentos y error público de actualización.

Estados: `empty` (todavía sin snapshot), `ok` (descarga vigente sin fallos), `degraded` (descarga antigua o último intento fallido). Un estado `ok` puede contener sensores antiguos: consultar `stale` por tramo. Sin snapshot la respuesta es 200 con lista vacía; si la BD no está disponible se devuelve 503. `GET /api/v1/health` devuelve 200 cuando la BD responde y 503 en caso contrario; no certifica la frescura de los sensores.

Los datos se usan solo tras descargarlos y validarlos; la API no consulta al Ayuntamiento por cada usuario.

## Desarrollo y pruebas

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e './backend[test]'
cd backend
..\.venv\Scripts\python.exe -m pytest
```

En otra terminal, para el frontend:

```powershell
cd frontend
npm ci
npm test
npm run build
npm run dev
```

Vite usa http://localhost:5173 y redirige `/api` al puerto 5050. Si se personaliza `API_PORT`, ajustar ese destino en `frontend/vite.config.ts`. Se puede usar el backend de Compose o levantarlo directamente, tras arrancar la BD y migrarla:

```powershell
# Desde la raíz; con Docker Desktop arrancado
docker compose up -d db
cd backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m flask --app bilbao.adapters.web:create_app run --port 5050
# En otra terminal, desde backend
..\.venv\Scripts\python.exe -m bilbao.updater
```

Flask en este comando es el servidor de desarrollo local. Compose utiliza Gunicorn en Linux.

Las pruebas unitarias usan respuestas HTTP simuladas y un repositorio en memoria. Para comprobar persistencia real, reemplazo y rollback, crear una **BD dedicada y desechable**, definir `DATABASE_URL`, ejecutar Alembic y usar la misma URL como `TEST_DATABASE_URL`:

```powershell
docker compose exec -T db psql -U bilbao -d postgres -c "CREATE DATABASE bilbao_test;"
$env:DATABASE_URL='postgresql+psycopg://bilbao:bilbao_local@localhost:55432/bilbao_test'
..\.venv\Scripts\python.exe -m alembic upgrade head
$env:TEST_DATABASE_URL=$env:DATABASE_URL
..\.venv\Scripts\python.exe -m pytest
```

Nunca apuntar las pruebas de integración a la BD de uso normal: sustituyen su tráfico. Sin `TEST_DATABASE_URL`, esa prueba se omite explícitamente.

## Gratuidad y atribuciones

- El software de la aplicación es gratuito. Docker Desktop Personal permite uso personal gratuito: https://docs.docker.com/desktop/setup/install/windows-install/
- El mapa base usa la instancia pública de OpenFreeMap, actualmente gratuita, sin cuenta ni API key. Necesita Internet y no ofrece SLA: https://openfreemap.org/
- Se conservan las atribuciones de OpenFreeMap/OpenMapTiles/OpenStreetMap y del Ayuntamiento de Bilbao. Tráfico: CC BY 3.0 España, https://creativecommons.org/licenses/by/3.0/es/
- API, actualizador y BD funcionan en tu equipo: no hay alojamiento contratado, pagos por uso ni pruebas gratuitas temporales. El coste del equipo, electricidad y conexión existente queda fuera de esta afirmación.
- Aire y meteorología aparecen como capas futuras, sin botones que aparenten datos disponibles. Su incorporación requiere verificar primero fuente, licencia, acceso gratuito y frecuencia.

El MVP no incluye histórico, autenticación, publicación en Internet, Redis, Celery ni WebSockets.

## Verificación realizada

- 20 pruebas de backend superadas, incluida integración con PostgreSQL/PostGIS en `bilbao_test`: persistencia, reemplazo y rollback.
- 4 pruebas de frontend superadas y compilación TypeScript/Vite correcta.
- Auditoría de dependencias npm: 0 vulnerabilidades tras actualizar MapLibre y las herramientas de pruebas.
- Descarga municipal real: 81 secciones validadas y guardadas por el actualizador. API y PostgreSQL saludables en Compose.
- Revisión del mapa en navegador: representación de tramos, selección, controles, atribuciones y disposición móvil.
