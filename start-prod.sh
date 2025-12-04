#!/bin/bash

echo "🚀 Starting PARKGATAN Production Environment"
echo "========================================="

# Stop any development server
pkill -f "npm run dev" 2>/dev/null
pkill -f "nodemon" 2>/dev/null

# Build latest changes
echo "📦 Building TypeScript..."
npm run build

# Build and start Docker containers
echo "🐳 Starting Docker containers..."
docker compose build parkgatan-app
docker compose up -d

# Show status
echo ""
echo "✅ Production environment started!"
echo "🌐 Web UI: https://parkgatan.ttiot.se"
echo "📊 Grafana: https://grafana-parkgatan.ttiot.se"
echo "💾 InfluxDB: https://influx-parkgatan.ttiot.se"
echo ""
docker compose ps