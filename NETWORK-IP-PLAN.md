# IP-Adressplan för IoT-Nätverk
**Nätverk:** 192.168.0.0/24 (254 adresser)
**Endast IoT-enheter på detta nätverk**

## 📋 IP-Adressfördelning

### 🔧 Nätverksinfrastruktur (192.168.0.1-10)
```
192.168.0.1   - TP-Link AX1500 Router (Huvud-gateway)
192.168.0.2   - TP-Link Deco Outdoor (Mesh AP)
192.168.0.3   - Reserverad för extra mesh/AP
192.168.0.4   - Reserverad för extra mesh/AP
192.168.0.5   - Reserverad för framtida router/switch
192.168.0.6-9 - Reserverade för nätverksutrustning
192.168.0.10  - ttiot-server (denna dator) ⭐
```

### 🖥️ Servrar & Gateways (192.168.0.11-20)
```
192.168.0.11  - Backup server
192.168.0.12  - Node-RED server
192.168.0.13  - Home Assistant (om du lägger till)
192.168.0.14  - MQTT Broker (dedikerad)
192.168.0.15  - VPN server
192.168.0.16-20 - Reserverade för andra servrar
```

### 🏠 Shelly-enheter (192.168.0.21-50)
```
192.168.0.21  - Shelly Teknikrum 1
192.168.0.22  - Shelly Teknikrum 2
192.168.0.23  - Shelly Innetemperatur 1
192.168.0.24  - Shelly Innetemperatur 2
192.168.0.25  - Shelly Innetemperatur 3
192.168.0.26  - Shelly Garage
192.168.0.27  - Shelly Förråd
192.168.0.28  - Shelly Utomhus 1
192.168.0.29  - Shelly Utomhus 2
192.168.0.30  - Shelly Växthus
192.168.0.31-40 - Shelly sensorer (expansion)
192.168.0.41-50 - Shelly reläer/switchar
```

### 🌡️ Zigbee-enheter via gateway (192.168.0.51-80)
```
192.168.0.51  - Zigbee Gateway/Coordinator
192.168.0.52-60 - Temperatursensorer
192.168.0.61-70 - Rörelsesensorer
192.168.0.71-80 - Övriga Zigbee-enheter
```

### 📹 Kameror & Säkerhet (192.168.0.81-100)
```
192.168.0.81-90 - IP-kameror
192.168.0.91-95 - Larm/säkerhetssystem
192.168.0.96-100 - Dörrlås/access
```

### 🔌 ESP32/ESP8266 DIY-enheter (192.168.0.101-130)
```
192.168.0.101-110 - ESP32 sensorer
192.168.0.111-120 - ESP8266 enheter
192.168.0.121-130 - Arduino/Raspberry Pi
```

### 🏭 Industriell utrustning (192.168.0.131-150)
```
192.168.0.131-140 - Modbus gateways
192.168.0.141-150 - PLC/industriella styrenheter
```

### 📱 Smarta enheter övrigt (192.168.0.151-180)
```
192.168.0.151-160 - Smarta lampor
192.168.0.161-170 - Smarta uttag
192.168.0.171-180 - Övriga IoT-enheter
```

### 🔄 DHCP-pool för nya enheter (192.168.0.181-250)
```
192.168.0.181-250 - DHCP automatisk tilldelning
(Nya enheter får temporär adress här innan de får fast IP)
```

### 🚫 Reserverat (192.168.0.251-254)
```
192.168.0.251-254 - Reserverat för speciella ändamål
```

## ⚙️ Router-konfiguration (TP-Link AX1500)

### DHCP-inställningar:
1. Logga in på: http://192.168.0.1
2. Gå till: **Advanced → Network → DHCP Server**
3. Konfigurera:
   ```
   DHCP: Enabled
   IP Pool Start: 192.168.0.181
   IP Pool End: 192.168.0.250
   Lease Time: 1440 (24 timmar)
   Default Gateway: 192.168.0.1
   Primary DNS: 192.168.0.1
   Secondary DNS: 8.8.8.8
   ```

### Address Reservation (statiska IP):
1. Gå till: **Advanced → Network → DHCP Server → Address Reservation**
2. Lägg till:
   - Klicka "Add"
   - Välj enhet från listan eller ange MAC-adress
   - Tilldela IP enligt planen ovan
   - Beskrivning: T.ex. "Shelly Teknikrum 1"

## 📊 Fördelar med detta upplägg:

✅ **Logisk gruppering** - Lätt att veta vad som är vad
✅ **Skalbart** - Plats för 250+ enheter
✅ **Säkert** - Separata zoner för olika enhetstyper
✅ **Flexibelt** - Stor DHCP-pool för test/temporära enheter
✅ **Framtidssäkert** - Rum för expansion

## 🛠️ Implementering:

### Steg 1: Konfigurera DHCP-range
```bash
# I routern, sätt DHCP: 192.168.0.181-250
```

### Steg 2: Reservera server-IP
```bash
# Reservera 192.168.0.10 för denna dator
# MAC-adress för wlp3s0:
ip link show wlp3s0 | grep ether
```

### Steg 3: Dokumentera alla enheter
```bash
# Skapa enhetslista
cat > /home/ttiot/TTIOT/parkgatan.1.1.0/device-inventory.csv << EOF
IP,MAC,Namn,Typ,Plats,Status
192.168.0.10,XX:XX:XX:XX:XX:XX,ttiot-server,Server,Teknikrum,Aktiv
192.168.0.21,XX:XX:XX:XX:XX:XX,shelly-tek-1,Sensor,Teknikrum,Planerad
EOF
```

## 🔍 Övervakning:

### Script för att övervaka alla IP-ranges:
```bash
#!/bin/bash
echo "Skannar IoT-nätverk..."
echo "Infrastruktur (1-10):"
nmap -sn 192.168.0.1-10 2>/dev/null | grep report

echo "Servrar (11-20):"
nmap -sn 192.168.0.11-20 2>/dev/null | grep report

echo "Shelly (21-50):"
nmap -sn 192.168.0.21-50 2>/dev/null | grep report

echo "Zigbee (51-80):"
nmap -sn 192.168.0.51-80 2>/dev/null | grep report
```

## 📝 Nästa steg:

1. **Konfigurera DHCP-range** i routern (181-250)
2. **Reservera fasta IP** för viktiga enheter
3. **Dokumentera MAC-adresser** när du installerar enheter
4. **Skapa VLAN** om routern stödjer det (för extra säkerhet)
5. **Aktivera "Access Control"** för att endast tillåta kända MAC-adresser