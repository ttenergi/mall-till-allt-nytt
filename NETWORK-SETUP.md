# Nätverksdokumentation - Parkgatan System
**Datum:** 2025-10-03
**Plats:** Parkgatan anläggning

## 🌐 Nätverksöversikt

### Huvudrouter
- **Modell:** TP-Link AX1500 (WiFi 6)
- **IP-adress:** 192.168.0.1 (standard)
- **Nätverksnavn:** ttiot
- **IP-range:** 192.168.0.1 - 192.168.0.254
- **Subnet:** 255.255.255.0 (/24)

### Mesh/Extender
- **Modell:** TP-Link Deco Outdoor
- **Typ:** Mesh-nod för utomhustäckning
- **Anslutning:** Mesh med huvudrouter

## 📱 Enhetsanslutningar

### Server (denna dator)
- **Hostname:** ttiot-IdeaCentre-3-07IMB05
- **IP-adress:** 192.168.0.97 (DHCP)
- **MAC-adress:** [kör: ip link show wlp3s0]
- **Anslutning:** WiFi (wlp3s0)
- **Tjänster:**
  - Parkgatan app: Port 3000
  - Grafana: Port 3002
  - InfluxDB: Port 8086
  - Mosquitto MQTT: Port 1884 (när aktivt)

### IoT-enheter (Shelly)
```
Enhet 1: [Namn] - IP: 192.168.0.xxx - Plats: Teknikrum
Enhet 2: [Namn] - IP: 192.168.0.xxx - Plats: Innetemperatur
Enhet 3: [Namn] - IP: 192.168.0.xxx - Plats: [Plats]
```

## 🔧 Router-inställningar

### TP-Link AX1500 Setup

1. **Admin-panel:** http://192.168.0.1 eller http://tplinkwifi.net
2. **Standard login:** admin/admin (ändra detta!)

### Rekommenderade inställningar:

#### WiFi-inställningar
- **2.4GHz band:**
  - SSID: ttiot
  - Kanal: Auto eller 1, 6, 11
  - Bandbredd: 20/40 MHz
  - Säkerhet: WPA2/WPA3-PSK

- **5GHz band:**
  - SSID: ttiot_5G
  - Kanal: Auto eller 36-48, 149-165
  - Bandbredd: 80 MHz
  - Säkerhet: WPA2/WPA3-PSK

#### DHCP-reservationer
Lägg till statiska IP för viktiga enheter:
```
ttiot-server:     192.168.0.10 (reservera för denna dator)
shelly-teknik-1:  192.168.0.21
shelly-inne-1:    192.168.0.22
shelly-inne-2:    192.168.0.23
[lägg till fler när du installerar]
```

#### Port Forwarding (om extern åtkomst behövs)
```
Grafana:    Extern 3002 -> 192.168.0.10:3002
InfluxDB:   Extern 8086 -> 192.168.0.10:8086
MQTT:       Extern 1884 -> 192.168.0.10:1884
```
**OBS:** Använd Cloudflare tunnel istället för port forwarding för säkerhet!

## 🛡️ Säkerhetsinställningar

1. **Ändra standard admin-lösenord** på routern
2. **Aktivera WPA3** om alla enheter stödjer det
3. **Inaktivera WPS** för ökad säkerhet
4. **Skapa gäst-nätverk** för besökare:
   - SSID: ttiot-guest
   - Isolera från huvudnätverk
   - Begränsa bandbredd

5. **Firmware-uppdateringar:**
   - Kontrollera månadsvis
   - Auto-update nattetid om möjligt

## 📡 Deco Outdoor Setup

### Mesh-konfiguration
1. Ladda ner TP-Link Deco app
2. Följ app-instruktioner för att lägga till outdoor-enhet
3. Placering: Optimera för täckning av utomhussensorer

### Optimal placering
- Max 30-50m från huvudrouter (genom väggar)
- Montera 2-3m höjd för bästa täckning
- Undvik metallhinder

## 🔌 Nätverksschema

```
Internet
    |
[TP-Link AX1500] --- WiFi --- [Deco Outdoor]
    |                              |
    +-- [ttiot-server]             +-- [Utomhus IoT]
    |   192.168.0.97
    |
    +-- [Shelly enheter]
    |   192.168.0.21-30
    |
    +-- [Framtida enheter]
        192.168.0.31-50
```

## 📋 Felsökning

### Problem: Kan inte nå enheter
```bash
# Pinga router
ping 192.168.0.1

# Kontrollera anslutning
ip route show

# Skanna nätverk för enheter
nmap -sn 192.168.0.0/24
```

### Problem: WiFi tappar anslutning
- Kontrollera kanalkonflikter
- Minska störningar (mikrovågsugn, bluetooth)
- Uppdatera drivrutiner

## 📝 Att göra

- [ ] Ändra router admin-lösenord
- [ ] Konfigurera DHCP-reservationer
- [ ] Installera alla Shelly-enheter
- [ ] Dokumentera alla MAC-adresser
- [ ] Testa mesh-täckning utomhus
- [ ] Sätta upp monitoring för nätverket

## 🆘 Support

- TP-Link support: https://www.tp-link.com/support/
- Shelly wiki: https://shelly-api-docs.shelly.cloud/
- Cloudflare tunnel: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/