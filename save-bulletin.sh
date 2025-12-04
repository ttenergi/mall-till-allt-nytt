#!/bin/bash
# Save bulletin.json and rebuild container
cat > /home/ttiot/TTIOT/parkgatan.1.1.0/public/bulletin.json
cd /home/ttiot/TTIOT/parkgatan.1.1.0
docker compose build parkgatan-web && docker compose up -d parkgatan-web
echo "OK"