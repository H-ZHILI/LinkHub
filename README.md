# LinkHub

Run the current API with `uvicorn main:app`. The older `main_last.py` and `test.py` are local examples and are not deployment entry points. Set `JWT_SECRET_KEY` in the API process environment before starting the API. The key must contain at least 32 characters and is never generated or stored by the application. Use `.env.example` as the configuration template, copy it to a local `.env`, and keep that file out of version control. All frontend pages load `frontend/js/config.js` to determine the API address.

The container uses `/app/data/linkhub.db` for both application requests and Alembic. Pass `JWT_SECRET_KEY` to the container environment, mount the persistent volume at `/app/data`, and expose the container's port `8000` to the host port used by Swagger.

## Docker Compose

Copy `.env.example` to `.env` and replace `JWT_SECRET_KEY` with a secret of at least 32 characters. Confirm that the existing `linkhub-data` Docker Volume contains the intended database before starting Compose. If the volume does not exist, create it explicitly with `docker volume create linkhub-data` after making a backup decision. Start the complete system with `docker compose up -d --build`. The backend runs `alembic upgrade head` before Uvicorn, and the frontend waits for the backend health check before starting. Open the frontend at `http://127.0.0.1:${FRONTEND_PORT:-8080}`.

## SQLite migrations

From the project directory, back up the existing database and stop the API before applying `alembic upgrade head`. For an empty database, the full upgrade needs no pre-created account. Validate the resulting schema with `alembic check`.

For a database with bookmarks from before user ownership was introduced, first upgrade to revision `9e714752b85b`. Create or confirm the correct owner in that database, then run `alembic -x legacy_user_id=<id> upgrade head`, substituting the actual owner ID. Review which historical bookmarks should be assigned to the selected account before migrating. The migration stops without assigning owners when the account is missing or invalid.

Use `ALEMBIC_DATABASE_URL` to point Alembic at a disposable copy when testing migrations. Do not direct migration tests at the working database.

## CRUD smoke test

`python test_crud.py` tests bookmarks and owner isolation in an in-memory database. It does not write to `linkhub.db`.


## Automated tests

Install the project and test dependencies with `python -m pip install -r requirements.txt` inside the virtual environment. Run the full suite from the project root with `pytest -v` or `python -m pytest -v`.

API tests override the FastAPI database dependency. Each case gets its own foreign-key-enabled in-memory SQLite database, a test-only JWT key, and temporary accounts created through the API. The legacy scripts are run through the suite in isolation. The old standalone CRUD command also remains available.
