#!/bin/bash

echo "🚀 Starting PARKGATAN Development Environment"
echo "========================================="
echo ""

# Check if InfluxDB is running
if docker ps | grep -q parkgatan-influxdb; then
    echo "✅ InfluxDB is running"
else
    echo "⚠️  Starting InfluxDB..."
    docker compose up -d influxdb
    sleep 5
fi

# Check if web server is running
if docker ps | grep -q parkgatan-web; then
    echo "✅ Nginx web server is running"
else
    echo "⚠️  Starting web server..."
    docker compose up -d parkgatan-web
fi

echo ""
echo "📦 Building TypeScript..."
npm run build

echo ""
echo "🔄 Starting development server with auto-reload..."
echo "========================================="
echo "📝 Edit files in src/ and they will auto-compile and restart"
echo "🌐 Web UI: http://localhost"
echo "🔧 API: http://localhost:3000"
echo ""
echo "Press Ctrl+C to stop"
echo ""

# Start both TypeScript watch and nodemon
npm run dev:full