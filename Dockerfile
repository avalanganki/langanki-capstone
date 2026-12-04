# Patterns: one image for both patterns-journal and patterns-demo on Render (#30).
# Stage 1 builds the web app; stage 2 runs the API, which also serves the built pages.
# No secret is baked in: every setting comes from the service's environment at runtime.

FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.9-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY api ./api
COPY data ./data
COPY --from=web /web/dist ./web/dist
RUN useradd --create-home patterns && chown -R patterns /app
USER patterns
EXPOSE 8000
# No request log: CLAUDE.md says logs hold errors and timestamps only.
CMD ["sh", "-c", "uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*' --no-access-log"]
