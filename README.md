# Project Management System

A full-stack project and task management application with JWT authentication, project membership, role-aware authorization, dashboards, and Docker-based deployment.

## Project overview

The application allows registered users to:

- Register and log in with access and refresh tokens.
- Create and manage projects.
- Add or remove project members.
- Create, assign, search, filter, update, and complete tasks.
- View project and dashboard summaries.
- Use project-owner and project-member authorization policies.

## Architecture overview

```text
Browser
  |
  | HTTP
  v
React + Vite frontend
  |
  | /api requests through Nginx or direct development server
  v
FastAPI backend
  |
  | SQLAlchemy
  v
PostgreSQL
```

### Components

- `frontend/`: React 19, TypeScript, Vite, TanStack Query, Axios, and Tailwind CSS.
- `backend/`: FastAPI, SQLAlchemy, Pydantic Settings, JWT authentication, and Alembic migrations.
- `db`: PostgreSQL 18 persistent database.
- `docker-compose.yml`: Local container orchestration for all three services.
- `.github/workflows/ci-cd.yml`: GitHub Actions CI/CD pipeline.

The Docker frontend Nginx configuration proxies `/api/` requests to the backend container.

## Technology choices

| Area | Technology | Reason |
|---|---|---|
| Frontend | React + TypeScript + Vite | Component-based UI, strong typing, and fast builds |
| UI styling | Tailwind CSS | Utility-first styling |
| Backend | FastAPI | Fast Python API framework with OpenAPI support |
| Database access | SQLAlchemy | Typed, maintainable relational persistence |
| Database migrations | Alembic | Versioned PostgreSQL schema management |
| Database | PostgreSQL | Relational data and constraints |
| Authentication | JWT access and refresh tokens | Stateless API authentication |
| Containers | Docker Compose | Reproducible local multi-service setup |
| CI/CD | GitHub Actions + GHCR | Automated validation and container publishing |

## Setup instructions

### Prerequisites

- Git
- Docker Desktop or Docker Engine with Compose v2
- Node.js 22+ and npm for frontend-only development
- Python 3.12+ for backend-only development

### Environment variables

Copy the example file:

```bash
cp .env.example .env
```

For Docker Compose, use:

```dotenv
DATABASE_URL=postgresql+psycopg://postgres:postgres@db:5432/project_management
SECRET_KEY=replace-with-a-long-random-secret
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
LOG_LEVEL=INFO
```

For backend development outside Docker, PostgreSQL is exposed on host port `5433`, so use:

```dotenv
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5433/project_management
SECRET_KEY=replace-with-a-long-random-secret
```

Generate a secure secret with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Do not commit `.env` or real secrets.

### Run with Docker

Create `.env`, then start PostgreSQL and run the first-time database migration:

```bash
docker compose up -d db
docker compose run --rm backend alembic upgrade head
docker compose up --build
```

Application URLs:

- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc
- PostgreSQL: `localhost:5433`

Stop the stack:

```bash
docker compose down
```

Remove database data as well:

```bash
docker compose down -v
```

### Run locally

#### Backend

Start PostgreSQL with Docker:

```bash
docker compose up -d db
```

Create and activate a virtual environment:

```bash
cd backend
python -m venv .venv
```

Windows PowerShell:

```powershell
.venv\Scripts\Activate.ps1
```

Linux/macOS:

```bash
source .venv/bin/activate
```

Install dependencies and migrate the database:

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

#### Frontend

In a second terminal:

```bash
cd frontend
npm ci
```

Set the API base URL in a local environment file:

```dotenv
VITE_API_BASE_URL=http://localhost:8000
```

Start Vite:

```bash
npm run dev
```

The frontend development server is available at http://localhost:5173.

## Docker instructions

Build both application images:

```bash
docker compose build
```

Start the complete stack:

```bash
docker compose up
```

Check the Compose configuration:

```bash
docker compose config --quiet
```

Run a backend command inside the container:

```bash
docker compose run --rm backend pytest -v
docker compose run --rm backend alembic upgrade head
```

The Docker setup persists PostgreSQL data in the `postgres_data` volume.

## Environment variables

### Backend

| Variable | Required | Default | Description |
|---|---:|---|---|
| `DATABASE_URL` | Yes | None | SQLAlchemy PostgreSQL connection URL |
| `SECRET_KEY` | Yes | None | Signing secret for access and refresh JWTs |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `30` | Access-token lifetime |
| `REFRESH_TOKEN_EXPIRE_DAYS` | No | `7` | Refresh-token lifetime |
| `CORS_ORIGINS` | No | Localhost frontend URLs | Comma-separated allowed origins |
| `LOG_LEVEL` | No | `INFO` | Application log level |

### Frontend

| Variable | Required | Default | Description |
|---|---:|---|---|
| `VITE_API_BASE_URL` | Docker: no | `/` in the Dockerfile build | API origin or `/`-relative API base |

## API documentation

Interactive API documentation is generated by FastAPI:

- Swagger UI: `/docs`
- OpenAPI JSON: `/openapi.json`
- ReDoc: `/redoc`

Protected endpoints require:

```http
Authorization: Bearer <access-token>
```

### Main endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/register` | Register a user |
| `POST` | `/api/auth/login` | Log in and receive tokens |
| `POST` | `/api/auth/refresh` | Refresh an access token |
| `POST` | `/api/auth/logout` | Log out the authenticated user |
| `GET` | `/api/auth/me` | Get the current user |
| `GET` | `/api/dashboard` | Get dashboard summaries |
| `POST` | `/api/projects` | Create a project |
| `GET` | `/api/projects` | List accessible projects |
| `GET` | `/api/projects/{project_id}` | Get project details |
| `PUT` | `/api/projects/{project_id}` | Update a project |
| `DELETE` | `/api/projects/{project_id}` | Delete a project |
| `POST` | `/api/projects/{project_id}/members` | Add a member |
| `GET` | `/api/projects/{project_id}/members` | List members |
| `GET` | `/api/projects/{project_id}/assignees` | List assignee options |
| `DELETE` | `/api/projects/{project_id}/members/{user_id}` | Remove a member |
| `POST` | `/api/projects/{project_id}/tasks` | Create a task |
| `GET` | `/api/projects/{project_id}/tasks` | List project tasks |
| `GET` | `/api/tasks` | List tasks across projects |
| `GET` | `/api/tasks/{task_id}` | Get a task |
| `PUT` | `/api/tasks/{task_id}` | Replace task fields |
| `PATCH` | `/api/tasks/{task_id}` | Apply a partial task update |
| `DELETE` | `/api/tasks/{task_id}` | Delete a task |

API responses use a consistent envelope:

```json
{
  "success": true,
  "message": "Description",
  "data": {}
}
```

## Testing

Run backend tests:

```bash
cd backend
pytest -v
```

Run frontend validation:

```bash
cd frontend
npm run lint
npm run build
```

## CI/CD

GitHub Actions runs on pull requests and pushes to `main` or `master`.

The pipeline:

1. Runs backend tests with Python 3.12.
2. Runs frontend lint and production build with Node.js 22.
3. Validates `docker-compose.yml`.
4. Builds backend and frontend Docker images.
5. Publishes commit-tagged images to GitHub Container Registry for branch pushes.

Published image names:

- `ghcr.io/<owner>/project-management-backend:<commit-sha>`
- `ghcr.io/<owner>/project-management-frontend:<commit-sha>`

Images are built but not published for pull requests. Repository package visibility and GitHub Actions permissions may require GHCR configuration.

## Assumptions

- PostgreSQL is available and reachable through `DATABASE_URL`.
- The database schema is initialized with Alembic before normal application use.
- Development and Docker Compose use the database credentials and ports documented above.
- The frontend and backend run behind the same origin in Docker, allowing `/api` proxying.
- JWT secrets are environment-specific and not shared between environments.
- The pipeline publishes artifacts but does not deploy to a remote server because no hosting platform or SSH credentials are configured.

## Trade-offs considered

- **JWTs versus server-side sessions:** JWTs simplify horizontal scaling but require secure secret management and shortened access-token lifetimes.
- **Docker Compose versus Kubernetes:** Compose is simpler for local development and small deployments; Kubernetes would provide stronger orchestration, scaling, and rollout features for larger operations.
- **Monolithic backend versus microservices:** A modular FastAPI backend keeps this application easier to develop and deploy; service boundaries would add operational complexity for the current size.
- **GHCR publishing versus deployment:** Publishing images enables a deployment stage later, while avoiding unsafe assumptions about an unspecified hosting environment.
- **SQLite tests versus PostgreSQL integration:** Tests use isolated SQLite fixtures for speed and portability, while the application itself is designed for PostgreSQL.
