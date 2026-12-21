# LinkHub

LinkHub is a personal knowledge management platform for saving, organizing, and finding bookmarks. The project includes a FastAPI backend, a browser frontend, SQLite persistence, Alembic migrations, and Docker Compose deployment.

## Features

- User registration, login, JWT authentication, profile updates, and password changes
- Bookmark creation, editing, deletion, search, filtering, sorting, and pagination
- Folder management with bookmark associations
- Category management with bookmark filtering
- Tag management with multi-tag bookmark associations
- User-scoped data access and ownership validation
- Nginx frontend container with same-origin `/api/` reverse proxying
- Persistent SQLite storage in a Docker Volume
- Automated API, migration, permissions, integrity, and legacy compatibility tests

## Project layout

```text
LinkHub/
├── main.py                 FastAPI routes and request models
├── auth.py                 Current-user authentication dependency
├── security.py             Password hashing and JWT helpers
├── crud.py                 Database operations and ownership checks
├── models.py               SQLAlchemy models
├── orm_db.py               Application database engine and sessions
├── alembic/                Database migration environment and revisions
├── frontend/               HTML, CSS, JavaScript, Dockerfile, and Nginx config
├── tests/                  Automated test suite
├── compose.yaml            Backend and frontend orchestration
├── Dockerfile              Backend image definition
├── requirements.txt        Python dependencies
└── .env.example            Environment configuration template
```

## Local development

Create or activate a Python 3.13 virtual environment, then install the dependencies.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Set a JWT secret with at least 32 characters before starting the API. The application does not provide a default secret.

```powershell
$env:JWT_SECRET_KEY = "replace-with-a-random-secret-of-at-least-32-characters"
$env:LINKHUB_DB_PATH = "D:\Python\LinkHub\linkhub.db"
python -m uvicorn main:app --reload
```

The API is available at `http://127.0.0.1:8000`. Swagger UI is available at `http://127.0.0.1:8000/docs`.

The frontend can be opened from a static file server during development. Its API configuration uses the current page origin when `frontend/js/config.js` contains an empty `API_BASE_URL`.

## Docker Compose deployment

Copy the environment template and replace the JWT placeholder before starting the stack.

```powershell
Copy-Item .env.example .env
notepad .env
```

The Compose file expects an existing external Volume named `linkhub-data`. Confirm the Volume contains the intended database before starting a deployment.

```powershell
docker volume ls
docker compose up -d --build
docker compose ps
```

Compose starts the backend migration before Uvicorn, waits for the backend health check, and then starts the Nginx frontend. The frontend is available at `http://127.0.0.1:8080` unless `FRONTEND_PORT` is changed in `.env`.

Stop the services while preserving the external database Volume.

```powershell
docker compose down
```

The backend listens only on the Compose network. Nginx exposes the browser entry point and forwards `/api/` requests to the backend service.

## Database migrations

Apply migrations against the configured database with the backend stopped.

```powershell
$env:JWT_SECRET_KEY = "replace-with-a-random-secret-of-at-least-32-characters"
python -m alembic upgrade head
python -m alembic check
```

Use `ALEMBIC_DATABASE_URL` for a disposable migration database. Keep migration experiments away from the working `linkhub.db` file.

## Testing

Run the complete suite from the project root.

```powershell
python -m pytest -q
```

The test suite uses isolated in-memory SQLite databases, enables foreign-key checks, overrides the application database dependency, and generates test-only JWT keys. It covers authentication, bookmarks, folders, categories, tags, ownership permissions, database integrity, migrations, environment handling, and legacy scripts.

Run the Compose integration check against a running frontend entry point.

```powershell
.\scripts\verify_compose.ps1 `
  -BaseUrl "http://127.0.0.1:8080" `
  -Username "your-test-user" `
  -Password "your-test-password"
```

## Security and configuration

- Set `JWT_SECRET_KEY` through the process environment or `.env` file
- Keep `.env` out of version control
- Do not commit SQLite databases or database backups
- Use the external `linkhub-data` Volume for persistent business data
- Back up the database before migrations or destructive Docker operations
- The API rejects missing or short JWT secrets during startup
- The frontend and backend images run as non-root users
- Compose drops Linux capabilities and enables `no-new-privileges`
- Compose applies memory, CPU, and process limits to both services

## Git workflow

The repository uses `main` as its primary branch. Check the working tree before committing changes.

```powershell
git status
git add .
git commit -m "Describe the change"
git log --oneline -5
```
