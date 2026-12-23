# One image for the whole app: Django serves the API and the built React files (README, Deploy).
FROM node:24-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.14-slim
ENV PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
# Compressed once here; WhiteNoise serves the .gz copies.
RUN python -m whitenoise.compress /app/frontend/dist
RUN useradd --create-home app
USER app
# One process with threads: request limits are counted in memory, and the free plan has 512 MB.
CMD python manage.py migrate --noinput && exec gunicorn config.wsgi --bind 0.0.0.0:${PORT:-8000} --workers 1 --threads 8 --timeout 120
