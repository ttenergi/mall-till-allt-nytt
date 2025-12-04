# Produktionsstabilitet för PARKGATAN - Det som verkligen spelar roll

## 🎯 Vad kunderna bryr sig om:
1. **Att det fungerar 24/7** - Ingen downtime
2. **Att data inte försvinner** - Backup är kritiskt
3. **Att det är snabbt** - Ingen vill vänta på temperaturer

## ✅ Vad du redan har rätt:
- Docker containers (automatisk restart)
- InfluxDB (klarar miljoner datapunkter)
- Cloudflare Tunnel (DDoS-skydd, alltid upp)

## 🔴 KRITISKT ATT FIXA FÖR PRODUKTION:

### 1. Automatisk restart vid krasch
```yaml
# docker-compose.yml - ALLA services ska ha:
restart: unless-stopped  # ✅ Du har redan detta!
```

### 2. Healthchecks som fungerar
```yaml
healthcheck:
  test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
  interval: 30s
  timeout: 10s
  retries: 3
```

### 3. Backup av InfluxDB (VIKTIGAST!)
```bash
# Skapa backup-script: backup-influx.sh
#!/bin/bash
DATE=$(date +%Y%m%d)
docker exec parkgatan-influxdb influx backup /backup/influx-$DATE
# Kör via cron varje natt
```

### 4. Monitoring som faktiskt varnar dig
```bash
# enkel-monitor.sh - Kör var 5:e minut
#!/bin/bash
if ! curl -f http://localhost:8090 > /dev/null 2>&1; then
  echo "PARKGATAN ÄR NERE!" | mail -s "ALERT: PARKGATAN DOWN" din@email.se
fi
```

### 5. Loggrotation (förhindra full disk)
```bash
# Lägg i docker-compose.yml
logging:
  driver: "json-file"
  options:
    max-size: "10m"
    max-file: "3"
```

## 🛡️ Säkerhet SOM SPELAR ROLL för produktion:

### Read-only användare för kunder
```sql
-- I InfluxDB, skapa read-only token för varje kund
influx auth create \
  --org parkgatan \
  --read-bucket teknikrum \
  --description "Kund X read-only"
```

### Rate limiting PÅ RÄTT STÄLLE
```nginx
# nginx config för Cloudflare
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
```

### Separera kunddata
```yaml
# Egen bucket per kund i InfluxDB
buckets:
  - kund1_data  # Endast kund 1 kan läsa
  - kund2_data  # Endast kund 2 kan läsa
```

## 📊 Vad du ska övervaka:

### Dashboard för dig själv (Grafana)
- CPU/Memory usage
- Disk space
- API response times
- Failed requests
- Data points per minut

### Larm som spelar roll
```javascript
// Lägg till i din app
if (failedDevices.length > 3) {
  sendAlert("Flera enheter offline!");
}

if (diskUsage > 80) {
  sendAlert("Disk space låg!");
}
```

## 🚀 Deployment utan downtime

### Blue-Green deployment
```bash
# 1. Bygg ny version
docker compose build parkgatan-app-new

# 2. Starta ny bredvid gammal
docker compose up -d parkgatan-app-new

# 3. Testa att ny fungerar
curl http://localhost:3001/health

# 4. Byt traffic
# Update nginx/cloudflare to point to :3001

# 5. Ta bort gammal
docker compose down parkgatan-app-old
```

## ⚡ Performance-optimeringar

### 1. Index i InfluxDB
```sql
-- Redan optimerat med tags!
-- Men kontrollera att du querying på tags, inte fields
```

### 2. Cache statisk data
```javascript
// Använd Redis som redan körs!
const cachedTemp = await redis.get('temp:kontor');
if (!cachedTemp) {
  const fresh = await fetchTemp();
  await redis.setex('temp:kontor', 30, fresh);
}
```

### 3. Batch API-anrop
```javascript
// Istället för 11 separata anrop
const allDevices = await shellyCloud.getMultipleDevices(deviceIds);
```

## 📝 SLA för kunder

### Vad du kan lova:
- 99.5% uptime (43 min downtime/månad)
- Data retention: 90 dagar
- Update frequency: 30 sekunder

### Vad du INTE ska lova:
- Realtidsdata (det är 30 sek delay)
- 100% uptime (omöjligt)
- Styrning av enheter (än)

## Checklista för stabil produktion:

☐ Backup körs automatiskt varje natt
☐ Monitoring varnar vid problem
☐ Loggrotation aktiverad
☐ Healthchecks på alla containers
☐ Read-only access för kunder
☐ Dokumenterad disaster recovery plan
☐ Test-miljö separerad från produktion

## Nästa steg när du lägger till STYRNING:

1. **Audit log** - Vem gjorde vad när
2. **Rollback** - Ångra-funktion
3. **Tvåfaktor** - För kritiska kommandon
4. **Rate limiting** - Max 1 kommando/sekund
5. **Validation** - Kontrollera vettiga värden

---

**Kom ihåg:** Kunder betalar för STABILITET, inte fancy säkerhet!