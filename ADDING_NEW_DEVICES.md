# Lägga till nya Shelly-enheter i Parkgatan

## Dataflöde

```
Shelly Cloud API → InfluxDB → PostgreSQL → Webb UI
      ↓                ↓            ↓           ↓
   Rådata         Tidsserier   Aggregerad    Dashboard
   (30 sek)       (realtid)    (timvis)      (live)
```

### Databaser
| Databas | Innehåll |
|---------|----------|
| **InfluxDB** | All rådata - temperatur, effekt, energi, on/off |
| **PostgreSQL** | Aggregerad data - timmedelvärden, elpriser, larm |

### PostgreSQL-tabeller för nya enheter
- `energy_hourly_avg` - Timmedelvärden för effekt (W)
- `flood_status` - Larmstatus för vattensensorer

## Steg-för-steg guide

### 1. Hitta enheten i Shelly Cloud
```bash
curl -s "https://shelly-196-eu.shelly.cloud/device/all_status" \
  -d "auth_key=<AUTH_KEY>" | python3 -m json.tool
```

### 2. Lägg till device ID i `.env`
```env
# Exempel:
SHELLY_VARMEPUMP_KWH_ID=e4b063f2e930
```

### 3. Lägg till enheten i `config/devices.yaml`

#### För Plug S (effektmätning):
```yaml
  - id: "avfuktare1_kallare"
    name: "Avfuktare#1 Källare"
    description: "Plug S - Avfuktare med effektmätning"
    type: "electrical_meter"
    location: "Källare"
    status: "active"

    influx:
      bucket: "temp-effekt"
      measurement: "power_data"
      tags:
        device: "avfuktare1_kallare"
        location: "kallare"
        type: "plug"

    components:
      plug:
        device_id: "e4b3232d9bb4"
        device_name: "Avfuktare#1 Källare"
        mqtt_enabled: false
```

#### För 3EM (3-fas energimätare):
```yaml
  - id: "varmepump_kwh"
    name: "Värmepump KWH"
    description: "3EM - 3-fas energimätare"
    type: "electrical_meter"
    location: "Värmepump"
    status: "active"

    influx:
      bucket: "temp-effekt"
      measurement: "energy_meter"
      tags:
        device: "varmepump_kwh"
        location: "varmepump"
        type: "3em"

    components:
      meter:
        device_id: "e4b063f2e930"
        device_name: "Värmepump KWH"
        mqtt_enabled: false
```

#### För Flood sensor (vattenlarm):
```yaml
  - id: "larm_fukt"
    name: "Larm Fukt"
    description: "Flood sensor - Fuktlarm"
    type: "environmental_sensor"
    location: "Källare"
    status: "active"

    influx:
      bucket: "temp-effekt"
      measurement: "flood_data"
      tags:
        device: "larm_fukt"
        location: "kallare"
        type: "flood"

    components:
      flood:
        device_id: "7c2c677252c4"
        device_name: "Larm Fukt"
        battery_powered: true
```

### 4. Lägg till i `src/index.ts` deviceNames mapping (för Live API)
```typescript
// I /api/devices/live endpoint, lägg till i deviceNames:
'e4b063f2e930': { name: 'Värmepump KWH', location: 'Värmepump', icon: '⚡', type: '3em' },
'e4b3232d9bb4': { name: 'Avfuktare#1 Källare', location: 'Källare', icon: '💧', type: 'plug' },
'7c2c677252c4': { name: 'Larm Fukt', location: 'Källare', icon: '🚨', type: 'flood' },
```

### 5. VIKTIGT: Bygg om Docker-containrarna!
```bash
# Bygg om BÅDE web och app:
docker compose build parkgatan-web parkgatan-app

# Starta om:
docker compose up -d parkgatan-web parkgatan-app
```

## Enhetstyper som stöds

| Komponent | Typ | Beskrivning |
|-----------|-----|-------------|
| `plug` | electrical_meter | Shelly Plug, Plug S |
| `meter` | electrical_meter | Shelly 3EM (3-fas) |
| `sensor` | environmental_sensor | H&T, H&T BLU (temp/fukt) |
| `flood` | environmental_sensor | Flood sensor (vattenlarm) |
| `relay` | relay_controller | 1PM Mini, 2PM, 2.5 |
| `controller` + `sensors` | environmental_sensor | Plus 1PM med Add-on |

## Verifiera att data skrivs till InfluxDB
```bash
# Kolla loggarna:
docker logs parkgatan-app --tail 50 | grep -E "Writing.*points|3EM|Flood|Plug"

# Testa API:
curl -s http://localhost:3010/api/devices/live | python3 -m json.tool
```

## Felsökning

### Enheten syns inte i UI
- Kontrollera att device_id är korrekt
- Kolla att `status: "active"` är satt
- Bygg om Docker: `docker compose build && docker compose up -d`

### Ingen data i InfluxDB
- Kolla loggarna: `docker logs parkgatan-app --tail 100`
- Verifiera att komponenten är rätt typ (plug/meter/flood etc)
- Kontrollera att bucket finns i InfluxDB
