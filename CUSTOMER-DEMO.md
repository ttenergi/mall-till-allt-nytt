# Guide: Demo hos kund

## Förberedelser innan du åker:

### 1. Testa att allt fungerar
```bash
# Kolla att tunnel är igång
curl https://parkgatan.ttiot.se

# Kolla senaste data
curl https://parkgatan.ttiot.se/api/energy-status
```

### 2. Förbered backup-demo
- Spara skärmdumpar som backup
- Ha offline-version på laptop
- Exportera lite data som CSV

## Hos kunden:

### Proffsig demo-URL:
```
https://parkgatan.ttiot.se
```
Öppna i kundens webbläsare - funkar direkt!

### Om Cloudflare är nere (backup):
```bash
# Från din laptop, SSH-tunnel
ssh -L 8090:localhost:8090 ttiot@hemma.ip.adress

# Visa på http://localhost:8090
```

### Demo-flöde:

1. **Start med överblick**
   - Visa huvuddashboard
   - "Här ser ni realtidsdata från era 11 enheter"

2. **Energiförbrukning**
   - Dagens: XX.X kWh
   - Månadens: XXX kWh
   - "Ni kan följa förbrukningen i realtid"

3. **Temperaturer**
   - Visa alla zoner
   - "Varje sensor uppdateras var 30:e sekund"

4. **Värmepumpstatus**
   - VP på/av
   - Kompressor status
   - "Systemet övervakar automatiskt"

5. **Historisk data** (om de frågar)
   - Öppna Grafana: https://grafana-parkgatan.ttiot.se
   - Visa trender över tid

## Smart tricks:

### Skapa test-konto för kunden
```bash
# Låt kunden testa själv
Användare: demo
Lösenord: parkgatan2024

# De kan inte ändra något, bara titta
```

### Visa på kundens TV
- Chromecast från laptop
- Eller HDMI-kabel
- Full-screen mode (F11)

### Om internet är dåligt hos kund:
```javascript
// Ha en lokal cache-version
localStorage.setItem('demo-data', JSON.stringify({
  energyToday: 23.7,
  energyMonth: 66,
  vpStatus: true,
  // ... mer demo-data
}));
```

## Vanliga kundfrågor:

**"Kan vi se detta från kontoret?"**
→ Ja, från vilken dator/mobil som helst via parkgatan.ttiot.se

**"Är datan säker?"**
→ Ja, Cloudflare Enterprise-säkerhet, SSL-krypterat

**"Vad händer om servern går ner?"**
→ Docker auto-restart, Cloudflare cache, 99.5% uptime SLA

**"Kan vi exportera data?"**
→ Ja, CSV-export, API-access, månadsvisa rapporter

**"Kan vi styra värmepumpen?"**
→ Kommer i nästa version (Q1 2025)

## Efter demon:

### Skicka följande till kunden:
```
Tack för mötet!

Era IoT-system finns på:
https://parkgatan.ttiot.se

Login: [deras-konto]
Lösenord: [säkert-lösenord]

Support: support@ttiot.se
Dokumentation: https://parkgatan.ttiot.se/help

Mvh,
TTIOT Team
```

## Tips:
- Ha alltid mobil hotspot som backup
- Testa demon innan du åker
- Ta med HDMI-kabel
- Ha offline-backup
- Öppna i inkognito för ren demo