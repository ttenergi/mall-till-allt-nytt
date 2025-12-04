# Parkgatan IoT - Dataflöde

## Översikt

```
┌─────────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│  Shelly Cloud   │───▶│  InfluxDB   │───▶│ PostgreSQL  │───▶│  Webb UI    │
│     API         │    │ (tidsserier)│    │ (aggregerat)│    │ (dashboard) │
└─────────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
      30 sek              Rådata            Timvis            Live-visning
```

## 1. Shelly Cloud → InfluxDB

**Frekvens:** Var 30:e sekund

**Fil:** `src/collectors/DeviceDataParser.ts`

**Data som samlas:**
- Temperatur (°C)
- Effekt (W)
- Energi (Wh/kWh)
- Spänning (V)
- Ström (A)
- On/Off status
- Flood-larm
- Batterinivå

**InfluxDB buckets:**
- `temp-effekt` - Huvudbucket för all data

## 2. InfluxDB → PostgreSQL

**Frekvens:** Varje timme (vid :05 och :10 över)

**Services:**

### TemperatureAveragesService
- **Fil:** `src/services/TemperatureAveragesService.ts`
- **Tabell:** `temperature_hourly_avg`, `temperature_daily_avg`
- **Data:** Timmedelvärden för temperatursensorer

### EnergyAveragesService
- **Fil:** `src/services/EnergyAveragesService.ts`
- **Tabeller:** `energy_hourly_avg`, `flood_status`
- **Data:** Timmedelvärden för effekt, flood-larmstatus

### ElectricityPriceService
- **Fil:** `src/services/ElectricityPriceService.ts`
- **Tabell:** `electricity_prices`
- **Data:** Elpriser från Elpriset API (SE3)

## 3. PostgreSQL → Webb UI

**API endpoints:**

| Endpoint | PostgreSQL-tabell | Beskrivning |
|----------|-------------------|-------------|
| `/api/temperature-averages` | `temperature_hourly_avg` | Timmedelvärden temp |
| `/api/electricity-prices` | `electricity_prices` | Elpriser |
| `/api/analytics/alerts` | `alerts` | Aktiva larm |

## PostgreSQL-tabeller

```sql
-- Temperaturmedelvärden
temperature_hourly_avg (hour, sensor_name, avg_temperature)
temperature_daily_avg (date, sensor_name, avg_temp, min_temp, max_temp)

-- Energimedelvärden
energy_hourly_avg (hour, device_name, avg_power, total_energy)

-- Flood-status
flood_status (timestamp, device_name, alarm_status, battery_percent)

-- Elpriser
electricity_prices (time_start, time_end, price_sek_kwh, price_area)

-- Analytics
alerts (type, severity, message, device_name, created_at)
predictions (type, predicted_value, confidence, created_at)
recommendations (type, priority, message, created_at)
```

## Services och schemaläggning

| Service | Körs | Beskrivning |
|---------|------|-------------|
| `collectAndStore()` | Var 30 sek | Shelly → InfluxDB |
| `scheduleHourlyAverages()` | :05 varje timme | InfluxDB temp → PostgreSQL |
| `scheduleEnergyAverages()` | :10 varje timme | InfluxDB energi → PostgreSQL |
| `scheduleElectricityPrices()` | Varje timme | Elpriset API → PostgreSQL |
| `scheduleAnalytics()` | Var 4:e timme | Beräkna predictions/alerts |
| `scheduleDailyAnalytics()` | Midnatt | Daglig sammanställning |

## Viktigt att komma ihåg

### När du lägger till nya enheter:

1. **Shelly → InfluxDB** sköts automatiskt om du:
   - Lägger till i `config/devices.yaml`
   - Använder rätt komponenttyp (`plug`, `meter`, `flood`, etc.)

2. **InfluxDB → PostgreSQL** sköts automatiskt av:
   - `EnergyAveragesService` för effekt/energi-enheter
   - `TemperatureAveragesService` för temperatursensorer

3. **Bygg alltid om Docker efter ändringar:**
   ```bash
   docker compose build parkgatan-app parkgatan-web
   docker compose up -d parkgatan-app parkgatan-web
   ```

## Felsökning

### Kolla att data kommer till InfluxDB:
```bash
docker logs parkgatan-app --tail 50 | grep "Writing.*points"
```

### Kolla att data finns i PostgreSQL:
```bash
docker exec parkgatan-postgres psql -U parkgatan -d parkgatan -c "
  SELECT device_name, COUNT(*) FROM energy_hourly_avg GROUP BY device_name;
"
```

### Kolla flood-status:
```bash
docker exec parkgatan-postgres psql -U parkgatan -d parkgatan -c "
  SELECT * FROM flood_status ORDER BY timestamp DESC LIMIT 5;
"
```
