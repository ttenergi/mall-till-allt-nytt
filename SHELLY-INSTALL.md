# Guide för att lägga till nya Shelly-enheter i PARKGATAN

## Översikt
Denna guide beskriver hur du lägger till nya Shelly-enheter med eller utan Add-on sensorer till PARKGATAN-systemet.

## Steg 1: Förbered enheten i Shelly Cloud

1. Koppla in enheten och konfigurera den i Shelly Cloud
2. Notera enhetens ID (t.ex. `cc7b5c83bffc`)
3. Om enheten har Add-on sensorer, notera sensor-ID:n (100-199 för DS18B20)

## Steg 2: Lägg till i devices.yaml

### För enkel Shelly-enhet (t.ex. Pro 3EM):
```yaml
  - id: "pro3em_ny_enhet"
    name: "Pro 3EM Ny Enhet"
    description: "Beskrivning av enheten"
    type: "electrical_meter"  # eller environmental_sensor, relay_controller
    location: "Plats"
    status: "active"

    influx:
      bucket: "mittbucket"
      measurement: "energy_meter"
      tags:
        device: "pro3em"
        location: "plats"
        type: "energy_meter"

    components:
      power_meter:
        device_id: "ENHETENS_ID_FRÅN_SHELLY"
        model: "Pro 3EM"
        type: "pro3em"
        mqtt_enabled: false
```

### För Shelly med Add-on sensorer (t.ex. Plus 1PM med temperaturgivare):
```yaml
  - id: "shelly_plus1pm_sensorer"
    name: "Namn på enheten"
    description: "Beskrivning"
    type: "environmental_sensor"
    location: "Plats"
    status: "active"

    influx:
      bucket: "databucket"  # Skapa denna i InfluxDB först!
      measurement: "temperature"
      tags:
        device: "shelly_plus1pm_addon"
        location: "plats"
        type: "sensor_type"

    components:
      controller:
        device_id: "ENHETENS_ID"  # t.ex. cc7b5c83bffc
        device_name: "Shelly Plus 1PM med Add-on"
        model: "SNSW-001P16EU"
        ip_address: "192.168.68.XX"
        firmware: "version"
        channel: 0
        mqtt_enabled: true

      sensors:
        - sensor_id: "100"
          name: "Sensor 1 namn"
          type: "temperature"
          unit: "°C"
          mqtt_topic: "shellies/shellyplus1pm-ID/status/temperature:100"

        - sensor_id: "101"
          name: "Sensor 2 namn"
          type: "temperature"
          unit: "°C"
          mqtt_topic: "shellies/shellyplus1pm-ID/status/temperature:101"

        # Lägg till fler sensorer efter behov (102, 103, etc)
```

## Steg 3: Kontrollera Zod-schemat

Säkerställ att `src/models/Device.ts` har stöd för din enhetstyp:

### För nya komponenter behöver du:
1. Schema för komponenten (om den inte finns)
2. Lägga till i `DeviceComponentsSchema`

Exempel för Add-on enheter (redan fixat):
```typescript
export const ControllerSchema = z.object({
  device_id: z.string(),
  device_name: z.string().optional(),
  model: z.string().optional(),
  ip_address: z.string().optional(),
  firmware: z.string().optional(),
  channel: z.number().optional(),
  mqtt_enabled: z.boolean().optional(),
});

export const AddonSensorSchema = z.object({
  sensor_id: z.string(),
  name: z.string(),
  type: z.string(),
  unit: z.string().optional(),
  mqtt_topic: z.string().optional(),
});
```

## Steg 4: Uppdatera DeviceDataParser.ts

Kontrollera att parsern kan hantera din enhetstyp i `parseDevice()`:

```typescript
case 'environmental_sensor':
  logger.info(`  🌡️ Processing environmental_sensor: ${device.name}`);
  return this.parseEnvironmentalSensor(device, allDevices);
```

## Steg 5: Skapa bucket i InfluxDB

```bash
docker exec parkgatan-influxdb influx bucket create \
  -n BUCKET_NAMN \
  -o parkgatan \
  -r 90d \
  -t parkgatan-influx-token-2024
```

## Steg 6: Om du vill visa data på webben

### 6.1 Uppdatera InfluxDBWriter.ts för att hämta data:
- Lägg till query-funktion om det behövs
- Kontrollera att fältnamnen matchar det som skrivs till databasen

### 6.2 Uppdatera API endpoint i src/index.ts:
```typescript
app.get('/api/my-new-data', async (_req, res) => {
  try {
    const data = await influxWriter.queryMyNewData();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch data' });
  }
});
```

### 6.3 Uppdatera public/index.html:
- Lägg till HTML-element för att visa data
- Lägg till JavaScript för att hämta och visa data

## Steg 7: Bygga om och starta

```bash
# Bygg TypeScript
npm run build

# Bygg om Docker-containers
docker compose build parkgatan-app parkgatan-web

# Starta om
docker compose up -d
```

## Vanliga problem och lösningar

### Problem: Enheten hittas inte
- Kontrollera att device_id är korrekt (utan bindestreck för vissa enheter)
- Verifiera att enheten är online i Shelly Cloud
- Kontrollera .env-filen för rätt API-nycklar

### Problem: Data skrivs inte till InfluxDB
- Kontrollera att bucket finns
- Verifiera att measurement och tags är korrekta
- Kolla Docker-loggar: `docker logs parkgatan-app --tail 50`

### Problem: Data visas inte på webben
- Kontrollera att API returnerar data: `curl http://localhost:3000/api/endpoint`
- Verifiera att HTML element-ID:n matchar JavaScript-koden
- Rensa webbläsarens cache eller använd inkognito-läge
- Kontrollera konsolen för JavaScript-fel (F12)

### Problem: Fältnamn matchar inte
- InfluxDB använder ofta understreck: `Solfangare_utgang`
- JavaScript/HTML använder camelCase eller bindestreck
- Kontrollera exakt vad som sparas:
  ```bash
  docker exec parkgatan-influxdb influx query -o parkgatan -t parkgatan-influx-token-2024 \
    'from(bucket: "BUCKET") |> range(start: -5m) |> limit(n: 10)'
  ```

## Tips för felsökning

1. **Börja alltid med att verifiera att data samlas in:**
   ```bash
   docker logs parkgatan-app --tail 20 | grep "Wrote.*points"
   ```

2. **Kontrollera att enheten svarar:**
   ```bash
   curl -H "X-Auth-key: DIN_SHELLY_AUTH_KEY" \
     "https://shelly-204-eu.shelly.cloud/device/status?id=DEVICE_ID"
   ```

3. **Vid problem med Add-on sensorer:**
   - Sensor-ID:n är alltid 100-199 för DS18B20
   - Kontrollera att rätt antal sensorer är konfigurerade
   - Verifiera sensor-namnen i Shelly Cloud

4. **Håll koll på två versioner:**
   - Undvik att ha flera versioner av appen igång samtidigt
   - Använd alltid parkgatan.1.1.0 versionen

## Exempel: Lägga till ny värmepump med 3 sensorer

```yaml
  - id: "vp2_temp"
    name: "Värmepump 2 Temperaturer"
    description: "VP2 med 3 temperaturgivare"
    type: "environmental_sensor"
    location: "Pannrum"
    status: "active"

    influx:
      bucket: "vp2temp"
      measurement: "temperature"
      tags:
        device: "shelly_plus1pm_vp2"
        location: "pannrum"
        type: "heat_pump"

    components:
      controller:
        device_id: "ny_enhet_id_här"
        device_name: "Shelly Plus 1PM VP2"
        model: "SNSW-001P16EU"
        ip_address: "192.168.68.XX"
        mqtt_enabled: true

      sensors:
        - sensor_id: "100"
          name: "Framledning VP2"
          type: "temperature"
          unit: "°C"

        - sensor_id: "101"
          name: "Retur VP2"
          type: "temperature"
          unit: "°C"

        - sensor_id: "102"
          name: "Varmvatten VP2"
          type: "temperature"
          unit: "°C"
```

Lycka till med nya installationer!