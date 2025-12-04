# TTIOT Mall - IoT Monitoring Platform

Mall för att skapa nya IoT-övervakningsprojekt med Shelly-enheter.

## Funktioner

- **Shelly Cloud API** - Hämtar data från Shelly-enheter
- **InfluxDB** - Tidsseriedatabas för realtidsdata
- **PostgreSQL** - Aggregerad data och historik
- **Grafana** - Visualisering och dashboards
- **Webb UI** - Responsiv dashboard för övervakning
- **Cloudflare Tunnel** - Säker extern åtkomst

## Snabbstart

### 1. Kopiera mallen

```bash
git clone https://github.com/ttenergi/mall-till-allt-nytt.git mitt-projekt
cd mitt-projekt
```

### 2. Konfigurera miljövariabler

```bash
cp .env.example .env
# Redigera .env med dina värden
```

### 3. Konfigurera enheter

Redigera `config/devices.yaml` och lägg till dina Shelly-enheter.

### 4. Starta systemet

```bash
docker compose up -d
```

## Enhetstyper som stöds

| Komponent | Typ | Beskrivning |
|-----------|-----|-------------|
| `sensor` | environmental_sensor | H&T, H&T BLU (temp/fukt) |
| `plug` | electrical_meter | Shelly Plug, Plug S |
| `meter` | electrical_meter | Shelly 3EM (3-fas) |
| `relay` | relay_controller | 1PM Mini, 2PM, 2.5 |
| `flood` | environmental_sensor | Flood sensor (vattenlarm) |
| `controller` + `sensors` | environmental_sensor | 1PM med Add-on |

## Dataflöde

```
Shelly Cloud API → InfluxDB → PostgreSQL → Webb UI
      ↓                ↓            ↓           ↓
   Rådata         Tidsserier   Aggregerad    Dashboard
   (30 sek)       (realtid)    (timvis)      (live)
```

## Portar (standard)

| Service | Port |
|---------|------|
| App API | 3000 |
| Webb UI | 8080 |
| InfluxDB | 8086 |
| Grafana | 3001 |
| PostgreSQL | 5432 |

## Cloudflare Tunnel (valfritt)

1. Skapa tunnel i Cloudflare Dashboard
2. Kopiera `cloudflare-config.yml.example` till `cloudflare-config.yml`
3. Fyll i tunnel-ID och credentials
4. Avkommentera tunnel-service i `docker-compose.yml`

## Utveckling

```bash
# Starta i dev-läge
npm install
npm run dev
```

## Dokumentation

Se mappen `docs/` för detaljerad dokumentation.

## Arkitektur

```
├── config/           # Enhetskonfiguration (devices.yaml)
├── src/              # TypeScript källkod
│   ├── collectors/   # Datainsamling från Shelly
│   ├── services/     # Business logic
│   ├── storage/      # InfluxDB & PostgreSQL writers
│   └── models/       # Zod schemas
├── public/           # Webb UI (statiska filer)
├── grafana/          # Grafana provisioning
└── docker-compose.yml
```
