#!/bin/bash
# Must run from studenthub root

# Start everything concurrently
npx concurrently --kill-others \
  "cd backend && npm run dev" \
  "cd ai-service && .venv/bin/python -m uvicorn app.main:app --port 8000 --reload" \
  "cd frontend && npm run dev"
