# One image for both backend processes: API (uvicorn) and worker (celery).
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# ffprobe measures uploaded recordings; Liberation supplies the transcript fonts for PDF export.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-liberation && rm -rf /var/lib/apt/lists/*
COPY backend/pyproject.toml .
RUN pip install --no-cache-dir ".[ai]"
COPY backend/ .
# API container applies pending Alembic migrations before serving; the worker overrides CMD.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]
