# Bilbao · Gemelo digital

MVP local de un observatorio urbano con un mapa 2D de tráfico, obras, Bilbaobizi, calidad del aire, meteorología, ruido urbano, hidrografía e inundabilidad de Bilbao. React/TypeScript, MapLibre, Flask hexagonal y PostgreSQL/PostGIS. Sin histórico ni servicios de pago.

## Arranque en Windows con Docker Desktop

1. Arrancar Docker Desktop con contenedores Linux (WSL 2).
2. Desde esta carpeta ejecutar:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Abrir **http://localhost:8080**. La API publica el [tráfico](http://localhost:5050/api/v1/traffic), las [obras](http://localhost:5050/api/v1/works), [Bilbaobizi](http://localhost:5050/api/v1/bilbaobizi), la [calidad del aire](http://localhost:5050/api/v1/air-quality), la [meteorología](http://localhost:5050/api/v1/weather), el [ruido urbano](http://localhost:5050/api/v1/noise) y el [estado de la base de datos](http://localhost:5050/api/v1/health).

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
| `AIR_QUALITY_SOURCE_URL` | `https://api.euskadi.eus/air-quality` | API de Open Data Euskadi |
| `AIR_QUALITY_UPDATE_INTERVAL_SECONDS` | `3600` | Descarga inicial y después cada hora |
| `AIR_QUALITY_STALE_AFTER_SECONDS` | `21600` | Vigencia de cada observación de aire |
| `WEATHER_SOURCE_URL` | `https://api.open-meteo.com/v1/forecast` | API de Open-Meteo |
| `WEATHER_UPDATE_INTERVAL_SECONDS` | `900` | Descarga inicial y después cada 15 minutos |
| `WEATHER_STALE_AFTER_SECONDS` | `3600` | Vigencia de las condiciones estimadas |
| `BILBAOBIZI_SOURCE_URL` | `https://bilbao.publicbikesystem.net/customer/gbfs/v3.0` | Fuente pública GBFS de Bilbaobizi |
| `BILBAOBIZI_UPDATE_INTERVAL_SECONDS` | `60` | Descarga inicial y después cada minuto |
| `BILBAOBIZI_STALE_AFTER_SECONDS` | `300` | Vigencia de la publicación y del reporte por estación |
| `WORKS_SOURCE_URL` | `https://www.bilbao.eus/aytoonline/srvDatasetObra?formato=geojson` | Fuente municipal de obras y afecciones |
| `WORKS_UPDATE_INTERVAL_SECONDS` | `86400` | Descarga inicial y después cada 24 horas |
| `WORKS_STALE_AFTER_SECONDS` | `172800` | Vigencia de la última descarga de obras |
| `NOISE_SOURCE_URL` | [JSON municipal de mediciones](https://www.bilbao.eus/aytoonline/jsp/opendata/movilidad/od_sonometro_mediciones.jsp?idioma=c&formato=json) | Lecturas de los últimos 30 días |
| `NOISE_LOCATIONS_URL` | [GeoJSON municipal de sonómetros](https://www.bilbao.eus/aytoonline/jsp/opendata/movilidad/od_sonometro_ubicacion.jsp?idioma=c&formato=geojson) | Identificadores y ubicaciones |
| `NOISE_UPDATE_INTERVAL_SECONDS` | `86400` | Descarga inicial y después cada 24 horas |
| `NOISE_STALE_AFTER_SECONDS` | `172800` | Vigencia de cada medición de ruido |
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

### Calidad del aire

- La Red de Control de la Calidad del Aire del Gobierno Vasco publica las estaciones y las mediciones horarias de Bilbao (`48/020`). La publicación puede retrasarse dos o tres horas. [API de Open Data Euskadi](https://opendata.euskadi.eus/api-air-quality/?api=air-quality) · [Guía de interpretación](https://opendata.euskadi.eus/contenidos/ds_informes_estudios/calidad_aire_2017/es_def/adjuntos/interpretacion-datos-opendata-es.pdf)
- El actualizador consulta una ventana de 48 horas y guarda la última lectura clasificada por estación, con el ICA de la fuente y las concentraciones clasificadas de esa misma hora en sus unidades originales. Cuando falla la descarga o llega una respuesta sin lecturas válidas, se conserva el último estado guardado.
- Cada marcador permite abrir la ficha con las concentraciones y su hora local de observación. El selector de estaciones permite abrir la misma ficha. En gris se muestran las lecturas antiguas según el intervalo configurado, inicialmente de seis horas.

### Meteorología

- Open-Meteo ofrece estimaciones para un punto en el centro de Bilbao. La capa muestra temperatura, sensación térmica, humedad, viento, precipitación acumulada en el intervalo del modelo y la previsión de las próximas seis horas cuando está disponible. [Documentación del modelo](https://open-meteo.com/en/docs)
- La hora de validez del modelo se muestra en hora de Bilbao y la API la distingue de la descarga. El actualizador consulta cada 15 minutos y conserva la última respuesta válida ante un fallo. La indicación de condiciones antiguas aparece tras una hora sin una estimación reciente.

### Bilbaobizi

- El actualizador combina las ubicaciones y la disponibilidad por identificador de estación. Las fichas incluyen los recuentos, si el operador admite alquiler o devolución y la hora del último reporte. Los filtros tienen en cuenta esos permisos. [Fuente pública GBFS de Bilbaobizi](https://bilbao.publicbikesystem.net/customer/gbfs/v3.0/gbfs.json) · [Información municipal del servicio](https://www.bilbao.eus/apps/bilbaobizi/preguntas_frecuentes_es.htm)
- El mapa agrupa estaciones cercanas y permite acercarse pulsando cada grupo. Los recuentos de más de cinco minutos se identifican como antiguos y se excluyen de los filtros de disponibilidad. Se conserva la última descarga válida ante fallos y se distinguen las estaciones sin reporte de aquellas con un recuento de cero.

### Obras

- La capa muestra los puntos de obra y mantenimiento que publica el Ayuntamiento como activos y sin cancelar. El filtro diario en hora de Bilbao incluye el día de cierre publicado y retira los registros tras ese día. Las fechas futuras se identifican como programadas. [Catálogo municipal de obras](https://www.bilbao.eus/opendata/es/catalogo/dato-obras-trafico)
- Cada ficha muestra las fechas previstas, la descripción, la importancia municipal, el expediente y si se indica una restricción horaria. Los puntos coincidentes comparten una ficha y los grupos numéricos del mapa cuentan actuaciones. Las fechas publicadas se muestran como días de calendario.
- La descarga es diaria. Una colección vacía válida se muestra como ausencia de actuaciones publicadas. Los errores de descarga o de formato conservan la última copia válida.

### Ruido urbano

- La capa cruza las ubicaciones con las mediciones por identificador, y guarda la última lectura de cada sonómetro. Los puntos son seleccionables en el mapa y en la barra lateral. La ficha muestra los decibelios publicados y la fecha de medición. [Mediciones municipales](https://www.bilbao.eus/opendata/es/catalogo/dato-sonometros-mediciones) · [Ubicaciones de los sonómetros](https://www.bilbao.eus/opendata/es/catalogo/dato-sonometros-ubicacion)
- Los puntos se distinguen según la disponibilidad y la antigüedad de la lectura. Se aplica un umbral de 48 horas y se interpretan las horas que llegan sin offset en la zona de Bilbao. La descarga es diaria y cualquier fallo conserva la última copia válida. Los datos del Ayuntamiento se atribuyen con licencia CC BY 3.0 España.

### Ría e inundabilidad

- Las capas independientes muestran la ría de Bilbao y los tramos principales del Cadagua y el Ibaizabal, junto con la extensión inundable de los estudios aprobados. Ambas se recortan al término municipal. [Hidrografía de URA](https://www.geo.euskadi.eus/hidrografia-de-las-aguas-superficiales-de-la-capv-masas-de-agua-de-categoria-rio-transicion-costeras-embalses-zonas-humedas-artificiales-lagos/webgeo00-dataset/es/) · [Cartografía de inundabilidad](https://www.geo.euskadi.eus/cartografia-de-inundabilidad-de-la-capv/webgeo00-dataset/es/)
- El selector muestra un escenario de 10, 100 o 500 años de periodo de retorno. Sus probabilidades anuales de igualación o superación son el 10 %, 1 % y 0,2 %, respectivamente. El mapa abre con el escenario de 100 años. Son mapas de peligrosidad hidráulica de estudios.
- La copia local `frontend/public/bilbao-water.geojson` registra la fecha de descarga y la procedencia. Para actualizarla, ejecutar `.\.venv\Scripts\python.exe scripts/update_water_cartography.py` desde la raíz y después `docker compose up -d --build frontend`. El script utiliza el límite del mapa, une los polígonos de cada escenario para evitar solapamientos y conserva la copia anterior si falla la descarga.

## Arquitectura y contrato HTTP

```text
Bilbao Open Data ──┐
Open Data Euskadi ─┤
Open-Meteo ────────┤
Bilbaobizi GBFS ───┴→ actualizador APScheduler → PostgreSQL/PostGIS
                                                        ↓
                                                 API Flask → React/MapLibre
OpenFreeMap ──────────────────────────────────────────────────────→ mapa base
```

- `backend/bilbao/domain.py`: entidades sin dependencias de infraestructura.
- `application.py` y `ports.py`: casos de uso e interfaces de fuente/repositorio.
- `adapters/`: HTTPX/Pydantic, SQLAlchemy/GeoAlchemy2, Flask.
- `updater.py`: proceso separado de Gunicorn, sin programadores por worker.
- Alembic mantiene el esquema y habilita PostGIS. El reemplazo completo es transaccional; un bloqueo sobre los metadatos mantiene consistentes secciones y fechas durante las lecturas concurrentes.

`GET /api/v1/traffic`: GeoJSON FeatureCollection con propiedades normalizadas (`section_id`, `occupancy`, `intensity`, `speed`, `observed_at`, `stale`) y miembro `metadata` con procedencia, fechas, intervalos, recuentos y error público de actualización.

`GET /api/v1/air-quality` devuelve una colección GeoJSON de estaciones, con `quality`, `observed_at`, `stale` y `readings` (nombre, valor y unidad) por estación. `metadata` recoge los datos de la última descarga y el estado de actualización del aire.

`GET /api/v1/weather` devuelve `location`, `current` y `hourly`. Cada periodo indica `valid_at` en UTC. Las unidades usadas son °C, %, km/h, grados y mm. `interval_seconds` indica el periodo al que corresponde la precipitación en `current`. `metadata` informa de la descarga y la vigencia de la estimación.

`GET /api/v1/bilbaobizi` devuelve una colección GeoJSON de estaciones con `availability` (recuentos y estado de alquiler, devolución e instalación) y `stale`. `reported_at`, `published_at` y `fetched_at` distinguen la hora del reporte, de la publicación del operador y de la descarga local.

`GET /api/v1/works` devuelve una colección GeoJSON de actuaciones con `starts_on` y `ends_on` como fechas locales, `phase` como estado del periodo previsto y `time_restriction` como indicación de restricción horaria. `metadata.fetched_at` indica la hora de descarga, independiente de las fechas previstas.

`GET /api/v1/noise` devuelve una colección GeoJSON de sonómetros. Cada uno tiene `reading` (decibelios y hora en UTC) o `null` si el fichero municipal carece de lectura para ese punto. `stale` indica la antigüedad de la lectura y `metadata.fetched_at` recoge la fecha de descarga. El estado se degrada si falló la última descarga o todas las lecturas son antiguas.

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
- El mapa oculta la cartografía exterior al perímetro municipal. El contorno de Bilbao (48020) se incluye en `frontend/src/bilbao-boundary.json` y procede de la capa de municipios de Eusko Jaurlaritza / Gobierno Vasco. [Capa de municipios de geoEuskadi](https://www.geo.euskadi.eus/geoeuskadi/rest/services/U11/AE55J/MapServer/2)
- API, actualizador y BD funcionan en tu equipo: no hay alojamiento contratado, pagos por uso ni pruebas gratuitas temporales. El coste del equipo, electricidad y conexión existente queda fuera de esta afirmación.
- La capa de calidad del aire atribuye las estaciones y mediciones a Open Data Euskadi / Gobierno Vasco. [Condiciones de reutilización](https://opendata.euskadi.eus/general/-/informacion-legal-opendata/)
- La meteorología usa la API gratuita de Open-Meteo para uso no comercial, con datos bajo CC BY 4.0. [Condiciones de Open-Meteo](https://open-meteo.com/en/terms)

El MVP no incluye histórico, autenticación, publicación en Internet, Redis, Celery ni WebSockets.

## Verificación realizada

- 52 pruebas de backend superadas, incluidas las de integración con PostgreSQL/PostGIS en una base desechable.
- 17 pruebas de frontend superadas y compilación TypeScript/Vite correcta.
- Auditoría de dependencias npm: 0 vulnerabilidades tras actualizar MapLibre y las herramientas de pruebas.
- Descarga municipal real: 81 secciones validadas y guardadas por el actualizador. API y PostgreSQL saludables en Compose.
- Descarga real de calidad del aire con lecturas clasificadas de seis estaciones de Bilbao.
- Descarga real de Open-Meteo con condiciones estimadas y seis horas de previsión para Bilbao centro.
- Descarga real de las ubicaciones y los estados de 67 estaciones de Bilbaobizi.
- Descarga municipal real de 65 obras y 16 actuaciones de mantenimiento con afección al tráfico.
- Descarga municipal real de 70 ubicaciones de sonómetros, 67 de ellas con una medición en el fichero de los últimos 30 días.
- Geometrías de la ría, dos ríos y tres escenarios de inundabilidad de URA, validadas y recortadas al límite de Bilbao.
- Revisión del mapa en navegador: representación de tramos, selección, controles, atribuciones y disposición móvil.
