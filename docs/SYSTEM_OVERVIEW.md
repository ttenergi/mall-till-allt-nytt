# PARKGATAN IoT Platform - System Overview

**Version:** 1.0.0
**Organization:** PARKGATAN Test
**Last Updated:** 2025-10-01

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    PARKGATAN IoT Platform                       │
│                   (Node.js + TypeScript)                    │
└─────────────────────────────────────────────────────────────┘
                              │
            ┌─────────────────┼─────────────────┐
            ▼                 ▼                 ▼
    ┌───────────────┐  ┌─────────────┐  ┌─────────────┐
    │ Shelly Cloud  │  │   SMHI API  │  │  InfluxDB   │
    │   Collector   │  │  Collector  │  │   Writer    │
    └───────────────┘  └─────────────┘  └─────────────┘
            │                 │                 │
            └─────────────────┴─────────────────┘
                              │
                    ┌─────────┴──────────┐
                    ▼                    ▼
            ┌──────────────┐     ┌──────────────┐
            │   Bucket:    │     │   Bucket:    │
            │  teknikrum   │     │   innetem    │
            └──────────────┘     └──────────────┘
```

---

## Current Devices (3)

### 1. Pro 3EM Energy Meter
- **ID:** 34987a460990
- **Location:** Teknikrum
- **Type:** Electrical meter (single-phase, C-phase active)
- **Bucket:** teknikrum
- **Measurement:** energy_meter
- **Data:** Power, voltage, current, power factor per phase
- **Update interval:** 30 seconds

### 2. H&T Sensor 1
- **ID:** ee5db8
- **Location:** Inne
- **Type:** Battery-powered temp/humidity sensor
- **Bucket:** innetem
- **Measurement:** climate_data
- **Data:** Temperature, humidity, battery level
- **Update interval:** 5 minutes (battery saving)
- **Status:** Sleeping between measurements

### 3. H&T Sensor 2
- **ID:** ed98d1
- **Location:** Inne
- **Type:** Battery-powered temp/humidity sensor
- **Bucket:** innetem
- **Measurement:** climate_data
- **Data:** Temperature, humidity, battery level
- **Update interval:** 5 minutes (battery saving)
- **Status:** Sleeping between measurements

---

## Planned Devices (5)

### 4. SMHI Weather Station
- **Location:** Kroppefjäll
- **Type:** External weather API
- **Bucket:** weather
- **Measurement:** weather_data
- **Data:** Temperature, humidity, wind speed, precipitation, air pressure
- **Update interval:** 60 minutes (SMHI updates hourly)
- **API:** https://opendata-download-metobs.smhi.se/api

### 5. Pro 4PM Relay Controller
- **Type:** 4-channel relay controller
- **Location:** TBD
- **Bucket:** TBD
- **Measurement:** relay_control
- **Data:** 4x relay outputs, power, voltage, current, energy per channel
- **Update interval:** 60 seconds
- **Use cases:** Pump control, heating/cooling, reserve channels

### 6. Plus 1PM with Temperature Addon
- **Type:** Relay + temperature sensors
- **Location:** TBD
- **Bucket:** TBD
- **Measurement:** temp_control
- **Data:** Relay status, power, up to 5x temperature sensors
- **Update interval:** 30 seconds
- **Use cases:** Temperature-based relay control, alarm monitoring

### 7-8. H&T BLU Sensors (2x)
- **Type:** Bluetooth temperature/humidity sensors
- **Location:** TBD
- **Bucket:** innetem
- **Measurement:** climate_data
- **Data:** Temperature, humidity, battery level
- **Update interval:** 5 minutes
- **Connection:** Bluetooth → Gateway → Cloud

---

## Data Storage Strategy

### Buckets

| Bucket Name | Purpose | Devices | Retention |
|-------------|---------|---------|-----------|
| `teknikrum` | Technical room monitoring | Pro 3EM | 90 days |
| `innetem` | Indoor climate monitoring | H&T sensors (4x total) | 90 days |
| `weather` | External weather data | SMHI API | 90 days |
| `control` | Relay and control systems | Pro 4PM, Plus 1PM | 90 days |

### Measurements

| Measurement | Fields | Tags |
|-------------|--------|------|
| `energy_meter` | power, voltage, current, pf (per phase) | device, location, phases |
| `climate_data` | temperature, humidity, battery | device, location, type |
| `weather_data` | temp, humidity, wind_speed, precipitation | station, location |
| `relay_control` | output, power, voltage, current (per channel) | device, channel, control_type |
| `temp_control` | relay_output, temp_X, alarm_X | device, location |

---

## API Integrations

### 1. Shelly Cloud API
- **Base URL:** https://shelly-204-eu.shelly.cloud
- **Authentication:** API key
- **Method:** POST /device/all_status
- **Rate limit:** No official limit, polling every 30s
- **Devices:** Pro 3EM, H&T sensors, Pro 4PM, Plus 1PM, H&T BLU

### 2. SMHI Open Data API
- **Base URL:** https://opendata-download-metobs.smhi.se/api
- **Authentication:** None (public API)
- **Method:** GET /version/latest/parameter/{param}/station/{station}/period/latest-hour/data.json
- **Rate limit:** Reasonable use
- **Update frequency:** Hourly
- **Station:** Kroppefjäll

---

## Collection Intervals

| Device Type | Interval | Reason |
|-------------|----------|--------|
| Pro 3EM | 30s | Real-time power monitoring |
| H&T sensors | 5 min | Battery saving |
| Pro 4PM | 60s | Relay state monitoring |
| Plus 1PM | 30s | Temperature alarm monitoring |
| SMHI weather | 60 min | API updates hourly |

---

## Technology Stack

### Backend
- **Runtime:** Node.js 18+
- **Language:** TypeScript 5.x
- **Framework:** Express.js (health check API)
- **Validation:** Zod (runtime schema validation)
- **Logger:** Pino (structured logging)

### Data Collection
- **HTTP Client:** Axios
- **MQTT Client:** mqtt.js (future use)
- **Scheduling:** setInterval (simple polling)

### Storage
- **Database:** InfluxDB 2.7
- **Client:** @influxdata/influxdb-client
- **Write method:** Batch writes (100 points or 5s timeout)

### Infrastructure
- **Containerization:** Docker + Docker Compose
- **Services:**
  - InfluxDB (port 8086)
  - Mosquitto MQTT (port 1883, future use)
  - PARKGATAN App (runs locally during dev)

---

## Configuration Management

### devices.yaml
- Central configuration for all devices
- Zod schema validation at startup
- Supports device types: heat_pump, electrical_meter, relay_controller, environmental_sensor, weather_station
- Flexible component structure (power_meter, temp_control, relay_controller, sensor, weather_api)

### .env
- Sensitive credentials and API keys
- InfluxDB connection details
- MQTT broker configuration
- Application settings (log level, intervals)

---

## Health Monitoring

### Application Health Check
- **Endpoint:** http://localhost:3000/health
- **Response:** JSON with status, uptime, memory usage

### InfluxDB Health
- **Command:** `docker exec parkgatan-influxdb influx ping`
- **Expected:** Status 200 OK

### Data Collection Status
- Logs show collection cycles every 30s
- Success: "✅ Collection cycle completed. Total points: X"
- Errors: "❌ Collection cycle failed: [error message]"

---

## Future Enhancements

### Phase 2
- [ ] MQTT real-time updates (when devices configured)
- [ ] Alarm engine with Telegram notifications
- [ ] Web dashboard (React/Vue.js)
- [ ] Historical data analysis and trends

### Phase 3
- [ ] Node-RED integration for visual workflows
- [ ] Custom Node-RED nodes for PARKGATAN devices
- [ ] Machine learning for anomaly detection
- [ ] Grafana dashboards (if needed)

---

## Development Workflow

### Local Development
```bash
# Start infrastructure
docker-compose -f docker-compose.dev.yml up -d

# Run app locally with hot-reload
npm run dev

# Build TypeScript
npm run build

# Run tests
npm test
```

### Production Deployment
```bash
# Build and start all services
docker-compose up -d

# View logs
docker-compose logs -f parkgatan-app

# Stop all services
docker-compose down
```

---

## Credentials

### InfluxDB
- **URL:** http://localhost:8086
- **Username:** admin
- **Password:** parkgatan2024secure
- **Organization:** parkgatan
- **Token:** See .env file

### Shelly Cloud
- **Auth Key:** See .env file
- **Server:** shelly-204-eu.shelly.cloud

---

## Contact & Support

**System Administrator:** Tony Carlsson
**Email:** tonytopp@me.com
**Repository:** Private (PARKGATAN project)

---

**Document Version:** 1.0
**Last Updated:** 2025-10-01 17:45
