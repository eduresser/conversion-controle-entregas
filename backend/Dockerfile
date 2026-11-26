FROM docker.io/library/python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /workspace/backend

COPY backend/pyproject.toml /workspace/backend/pyproject.toml
COPY backend/app /workspace/backend/app
COPY backend/alembic.ini /workspace/backend/alembic.ini
COPY backend/alembic /workspace/backend/alembic
COPY sql /workspace/sql
COPY docs /workspace/docs

RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -e .

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && python -m app.etl.cli && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
