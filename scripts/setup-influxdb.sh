#!/bin/bash

# InfluxDB Setup Script for PARKGATAN
# Creates all required buckets automatically

set -e

INFLUX_URL="${INFLUXDB_URL:-http://localhost:8086}"
INFLUX_TOKEN="${INFLUXDB_TOKEN:-parkgatan-influx-token-2024}"
INFLUX_ORG="${INFLUXDB_ORG:-parkgatan}"

echo "🔧 Setting up InfluxDB buckets for PARKGATAN..."
echo "URL: $INFLUX_URL"
echo "Org: $INFLUX_ORG"

# Required buckets based on devices.yaml
BUCKETS=(
  "iot-data"
  "teknikrum"
  "innetem"
  "weather"
)

# Wait for InfluxDB to be ready
echo "⏳ Waiting for InfluxDB to be ready..."
until curl -s "${INFLUX_URL}/health" | grep -q "pass"; do
  echo "   Waiting for InfluxDB..."
  sleep 2
done
echo "✅ InfluxDB is ready!"

# Create buckets
for bucket in "${BUCKETS[@]}"; do
  echo "📦 Creating bucket: $bucket"

  # Check if bucket exists
  if docker exec parkgatan-influxdb influx bucket list \
    --host "$INFLUX_URL" \
    --token "$INFLUX_TOKEN" \
    --org "$INFLUX_ORG" \
    --name "$bucket" 2>/dev/null | grep -q "$bucket"; then
    echo "   ✓ Bucket '$bucket' already exists"
  else
    # Create bucket with 90-day retention
    docker exec parkgatan-influxdb influx bucket create \
      --host "$INFLUX_URL" \
      --token "$INFLUX_TOKEN" \
      --org "$INFLUX_ORG" \
      --name "$bucket" \
      --retention 2160h
    echo "   ✅ Created bucket '$bucket'"
  fi
done

echo ""
echo "✅ InfluxDB setup complete!"
echo "📊 Buckets created: ${BUCKETS[*]}"
