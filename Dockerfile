# Etap 1: Budowanie produkcyjnego frontendu Vite (gui/dist)
FROM node:22-alpine AS frontend
WORKDIR /app/gui
COPY gui/package.json gui/package-lock.json ./
RUN npm ci
COPY gui/ ./
RUN npm run build

# Etap 2: Lekki obraz Python z kompilatorem ANTLR i serwerem GUI
FROM python:3.12-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY compiler.py run_gui.py ./
COPY src/ ./src/
COPY examples/ ./examples/
COPY --from=frontend /app/gui/dist ./gui/dist

EXPOSE 10000
CMD ["python", "run_gui.py", "--no-browser"]
