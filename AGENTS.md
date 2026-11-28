# Repository Guidelines

## Project Structure & Module Organization

- `backend/bilbao/`: Flask backend. `domain.py` defines entities; `application.py` and `ports.py` define use cases and interfaces; `adapters/` implements HTTP, persistence, and source ingestion. Keep domain code independent of infrastructure.
- `backend/migrations/`: Alembic revisions. `backend/tests/`: pytest fixtures and tests.
- `frontend/src/`: React components, API types, styles, and colocated tests. `TrafficMap.tsx` renders MapLibre; `styles.css` contains application styling. Base-map assets come from OpenFreeMap.
- `compose.yaml`: database, migrations, API, updater, and frontend. Read `README.md` for detailed setup and data semantics.

## Build, Test, and Development Commands

Run from the repository root unless indicated:

- `docker compose up --build -d`: build and start the stack; frontend at `http://localhost:8080`, API at port `5050`.
- `docker compose logs -f updater`: inspect municipal downloads and failures.
- `python -m venv .venv`, then `.\.venv\Scripts\python.exe -m pip install -e './backend[test]'`: prepare Python development dependencies.
- `.\.venv\Scripts\python.exe -m pytest backend/tests`: run backend tests.
- In `frontend/`, run `npm ci`, then `npm run dev`, `npm test`, or `npm run build`: install locked dependencies, start Vite, run tests, or type-check and build.
- In `backend/`, run `..\.venv\Scripts\python.exe -m alembic upgrade head`: apply migrations.

## Coding Style & Naming Conventions

Use four-space indentation and `snake_case` for Python functions/modules; `PascalCase` for classes. Use two-space indentation, single quotes, and semicolons in TypeScript; `PascalCase` component filenames and `camelCase` functions. Preserve strict TypeScript checks. No formatter or linter is configured; follow nearby code.

## Testing Guidelines

Use pytest with `test_*.py` files and `test_*` functions. Frontend tests use Vitest, React Testing Library, and jsdom in `*.test.tsx`. No numeric coverage threshold is configured. Cover ingestion failures, stale observations, empty states, and changed UI behavior using deterministic fixtures.

PostGIS integration requires a migrated, disposable database through `TEST_DATABASE_URL`; otherwise it skips. These tests replace stored traffic: never target the application database.

## Commit & Pull Request Guidelines

Prefer scoped, imperative commit messages, such as `fix: preserve traffic after download failure`. PRs should explain behavior, link relevant issues, report checks and skipped tests, document migrations/configuration changes, and include screenshots for UI changes.

## Data & Configuration

Create `.env` from `.env.example` if absent; keep secrets and generated artifacts uncommitted. Maintain free services, localhost bindings, one updater instance, atomic snapshot replacement, and last-valid-data preservation. Distinguish observation/download timestamps and retain municipal and map attributions.

