# Architecture Diagram

This document describes the current Project Management System based on its source code and Docker configuration. It includes the deployed application layers and the main component interactions.

![Project Management System architecture](./architecture-diagram.png)

## Application Architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph Client["Client"]
        Browser["Web browser"]
    end
    subgraph Frontend["Frontend container"]
        Nginx["Nginx static host and API proxy"]
        SPA["React and TypeScript app"]
        Axios["Axios API client"]
    end
    subgraph Backend["Backend container"]
        FastAPI["FastAPI REST API"]
        Auth["JWT authentication"]
        PBAC["PBAC authorization"]
        ORM["SQLAlchemy ORM"]
    end
    subgraph Storage["Data storage"]
        Postgres[("PostgreSQL 18")]
    end

    Browser -->|"HTTP traffic"| Nginx
    Nginx -->|"serves app assets"| SPA
    SPA -->|"uses"| Axios
    Axios -->|"JSON API requests"| Nginx
    Nginx -->|"proxies /api"| FastAPI
    FastAPI -->|"validates bearer tokens"| Auth
    FastAPI -->|"checks resource rules"| PBAC
    FastAPI -->|"opens database sessions"| ORM
    ORM -->|"SQL queries"| Postgres
```

### Technology Stack Summary

| Layer | Technology | Version | Purpose |
|---|---|---|---|
| Frontend | React, React Router, TypeScript | 19.x, 7.x, 6.x | Single-page UI and client-side routes |
| Frontend build | Vite | 8.x | Type-checking and production asset build |
| Frontend build runtime | Node.js | 22 | Builds the frontend container |
| Frontend HTTP | Axios | 1.x | JSON requests to the backend API |
| Frontend hosting | Nginx | Alpine image | Serves the built app and proxies `/api` |
| Backend runtime | Python | 3.12 | Runs the API container |
| Backend API | FastAPI, Starlette, Uvicorn | 0.165.0, 1.10.0, 0.55.0 | REST endpoints, middleware, and ASGI server |
| Backend data and validation | SQLAlchemy, Pydantic | 2.1.9, 2.14.4 | ORM sessions, persistence models, and request/response validation |
| Backend authentication | python-jose, pwdlib | 3.5.0, 0.4.2 | JWT access and refresh tokens, password hashing |
| Database | PostgreSQL | 18 | Relational persistent storage |
| Deployment | Docker Compose | Compose configuration | Runs frontend, backend, and database containers |

### Data Storage & External Services

PostgreSQL is the application's only persistent data store. SQLAlchemy sessions connect the FastAPI routers to the user, project, membership, and task models; Docker Compose mounts a persistent database volume. No cache, message broker, or external API integration was found in the inspected configuration and application code. In the Compose setup, the frontend is exposed on port 3000, the API on port 8000, and PostgreSQL on host port 5433.

### Key Architectural Decisions

- The React app is built by Vite and served by Nginx; Nginx forwards `/api` requests to FastAPI.
- FastAPI routers use a request-scoped SQLAlchemy session and Pydantic schemas. No separate service or repository layer was identified.
- JWT authentication and centralized PBAC policies protect API operations; PostgreSQL stores application records.

## Component Relationships

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph Presentation["Presentation"]
        cApp["React Router app"]
        cSession["Auth provider and session"]
        cPages["Dashboard projects tasks and team"]
        cAxios["Axios client"]
    end
    subgraph Infrastructure["Infrastructure"]
        cNginx["Nginx static host and proxy"]
        cCrossCut["CORS and error handlers"]
    end
    subgraph ApiLayer["API and authorization"]
        cAuthRouter["Authentication router"]
        cDashboardRouter["Dashboard router"]
        cProjectRouter["Project router"]
        cTaskRouter["Task router"]
        cAuthDependency["JWT user dependency"]
        cPolicies["PBAC policies"]
        cSchemas["Pydantic schemas"]
    end
    subgraph DataAccess["Data access"]
        cDbDependency["SQLAlchemy session dependency"]
        cModels["User project member and task models"]
        cPostgres[("PostgreSQL 18")]
    end

    cApp -->|"routes to"| cPages
    cApp -->|"guards private routes"| cSession
    cPages -->|"requests data"| cAxios
    cSession -->|"provides session"| cPages
    cAxios -->|"HTTP JSON and bearer token"| cNginx
    cNginx -->|"proxies API calls"| cAuthRouter
    cNginx -->|"proxies API calls"| cDashboardRouter
    cNginx -->|"proxies API calls"| cProjectRouter
    cNginx -->|"proxies API calls"| cTaskRouter
    cAuthRouter -->|"uses"| cAuthDependency
    cDashboardRouter -->|"requires user"| cAuthDependency
    cProjectRouter -->|"requires user"| cAuthDependency
    cTaskRouter -->|"requires user"| cAuthDependency
    cProjectRouter -->|"checks permissions"| cPolicies
    cTaskRouter -->|"checks permissions"| cPolicies
    cAuthRouter -->|"validates and serializes"| cSchemas
    cDashboardRouter -->|"validates and serializes"| cSchemas
    cProjectRouter -->|"validates and serializes"| cSchemas
    cTaskRouter -->|"validates and serializes"| cSchemas
    cAuthRouter -->|"uses database session"| cDbDependency
    cDashboardRouter -->|"uses database session"| cDbDependency
    cProjectRouter -->|"uses database session"| cDbDependency
    cTaskRouter -->|"uses database session"| cDbDependency
    cDbDependency -->|"queries and updates"| cModels
    cModels -->|"SQLAlchemy mappings"| cPostgres
    cCrossCut -.->|"wraps API requests"| cAuthRouter
    cCrossCut -.->|"wraps API requests"| cDashboardRouter
    cCrossCut -.->|"wraps API requests"| cProjectRouter
    cCrossCut -.->|"wraps API requests"| cTaskRouter
```

### Component Inventory

| Component | Layer | Type | Responsibility |
|---|---|---|---|
| React Router app | Presentation | Application shell | Declares routes and guards authenticated pages |
| Auth provider and session | Presentation | React context | Holds the signed-in user and token session in client state |
| Dashboard, projects, tasks, team | Presentation | React pages | Display and manage the application workflows |
| Axios client | Presentation | HTTP client | Sends JSON requests; pages attach bearer tokens |
| Nginx | Infrastructure | Web server and reverse proxy | Serves static assets and forwards `/api` requests |
| Authentication router | API | FastAPI router | Registration, login, refresh, logout, and current-user endpoints |
| Dashboard router | API | FastAPI router | Project and task summaries for the signed-in user |
| Project router | API | FastAPI router | Project and membership operations |
| Task router | API | FastAPI router | Task creation, listing, updates, status changes, and deletion |
| JWT user dependency and security module | API | Authentication | Validates access tokens and resolves the current user |
| PBAC policies | API | Authorization | Enforces project membership, ownership, and task permissions |
| Pydantic schemas | API | Request and response models | Validates input and shapes API responses |
| CORS and error handlers | Infrastructure | Middleware and handlers | Applies cross-origin rules and consistent API error responses |
| SQLAlchemy session dependency | Data access | Database dependency | Provides and closes a session for each request |
| ORM models | Data access | Persistence models | Map users, projects, project members, and tasks |
| PostgreSQL | Data access | Relational database | Persists application records |
