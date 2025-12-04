# Development Mode - PARKGATAN

## Viktigt!

**Docker = Produktion**
- Web UI: http://localhost:8090 (parkgatan-web)
- API: http://localhost:3000 (parkgatan-app)
- InfluxDB: http://localhost:8086
- Grafana: http://localhost:3002

## När du kodar:

### ✅ Säkert sätt:
```bash
# 1. Editera filer på disk
# 2. Restart Docker för att se ändringar
docker-compose restart parkgatan-app

# För större ändringar, rebuild:
docker-compose build parkgatan-app
docker-compose up -d parkgatan-app
```

### ❌ ALDRIG göra:
```bash
npm start  # Skapar konflikter med Docker!
```

## Vad som synkas automatiskt:
- `./config/devices.yaml` → Live sync ✅
- `./public/` → Live sync ✅
- `./src/` → Live sync ✅ (efter restart)

## Test att rätt version körs:
```bash
curl http://localhost:3000/health
# Ska svara från Docker, inte npm
```

## Loggar:
```bash
# Docker app logs
docker logs parkgatan-app -f

# Alla services
docker-compose logs -f
```