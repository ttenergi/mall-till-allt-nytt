#!/bin/bash

# Create InfluxDB buckets for PARKGATAN platform
# Run this after InfluxDB is up

set -e

INFLUX_URL=${INFLUXDB_URL:-http://localhost:8086}
INFLUX_TOKEN=${INFLUXDB_TOKEN:-parkgatan-influx-token-2024}
INFLUX_ORG=${INFLUXDB_ORG:-trestadcenter}
RETENTION_DAYS=${RETENTION_DAYS:-90}

echo "Creating InfluxDB buckets..."
echo "URL: $INFLUX_URL"
echo "Org: $INFLUX_ORG"
echo "Retention: ${RETENTION_DAYS} days"

# Calculate retention in seconds
RETENTION_SECONDS=$((RETENTION_DAYS * 24 * 60 * 60))

# List of buckets from devices.yaml
BUCKETS=(
  "varmepump_1"
  "varmepump_2"
  "huvudcentral"
  "pm4-vvc-kyla"
)

# Function to create bucket
create_bucket() {
  local bucket_name=$1

  echo "Checking bucket: $bucket_name"

  # Check if bucket exists
  response=$(curl -s -X GET "$INFLUX_URL/api/v2/buckets?name=$bucket_name" \
    -H "Authorization: Token $INFLUX_TOKEN" \
    -H "Content-Type: application/json")

  bucket_count=$(echo "$response" | grep -o '"buckets":\[' | wc -l)

  if [ "$bucket_count" -eq 0 ] || echo "$response" | grep -q '"buckets":\[\]'; then
    echo "  Creating bucket: $bucket_name"

    curl -s -X POST "$INFLUX_URL/api/v2/buckets" \
      -H "Authorization: Token $INFLUX_TOKEN" \
      -H "Content-Type: application/json" \
      -d "{
        \"name\": \"$bucket_name\",
        \"orgID\": \"$INFLUX_ORG\",
        \"retentionRules\": [
          {
            \"type\": \"expire\",
            \"everySeconds\": $RETENTION_SECONDS
          }
        ]
      }" > /dev/null

    echo "  ✅ Created: $bucket_name"
  else
    echo "  ⏭️  Already exists: $bucket_name"
  fi
}

# Create all buckets
for bucket in "${BUCKETS[@]}"; do
  create_bucket "$bucket"
done

echo ""
echo "✅ All buckets created/verified!"
echo ""
echo "To verify buckets:"
echo "  curl -X GET \"$INFLUX_URL/api/v2/buckets\" -H \"Authorization: Token $INFLUX_TOKEN\""
