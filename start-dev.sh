#!/bin/bash

echo "🔧 Starting PARKGATAN Development Environment"
echo "========================================="

# Stop production containers (except infrastructure)
echo "📦 Stopping production app..."
docker compose stop parkgatan-app

# Ensure infrastructure is running
echo "🗄️ Ensuring infrastructure services are running..."
docker compose up -d influxdb parkgatan-web grafana

echo ""
echo "📝 Building TypeScript..."
npm run build

echo ""
echo "🔄 Starting development server with auto-reload..."
echo "========================================="
echo "✏️  Edit files in src/ and run 'npm run build'"
echo "🔄 Server will auto-restart when dist/ changes"
echo ""
echo "🌐 Web UI: http://localhost:8090"
echo "🔧 API: http://localhost:3000"
echo "📊 Grafana: http://localhost:3002"
echo ""
echo "⚠️  Note: parkgatan.ttiot.se will NOT work in dev mode"
echo "    (Cloudflare tunnel points to Docker port 8090)"
echo ""
echo "Press Ctrl+C to stop"
echo ""

# Start with environment variables
source .env
npm run dev