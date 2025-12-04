# IoT-Nätverk - Enkelt upplägg
**Dedikerat IoT-nätverk: 192.168.0.0/24**
**ALLA platser tillgängliga för IoT-enheter**

## 🌐 Enkel struktur

### Fasta adresser (reservera vid behov)
```
192.168.0.1   - TP-Link Router (Gateway)
192.168.0.10  - ttiot-server (denna dator)
```

### DHCP-pool (automatisk tilldelning)
```
192.168.0.2 - 192.168.0.254  (252 tillgängliga adresser)
```

## ⚙️ Router-inställning

### TP-Link AX1500 - DHCP Server:
```
DHCP: Enabled
IP Pool Start: 192.168.0.2
IP Pool End: 192.168.0.254
Lease Time: 1440 (24 timmar)
Default Gateway: 192.168.0.1
Primary DNS: 192.168.0.1
Secondary DNS: 8.8.8.8
```

## 📝 Fördelar:
- ✅ **252 IoT-enheter** kan anslutas
- ✅ **Enkelt** - alla får automatiskt IP
- ✅ **Flexibelt** - reservera IP vid behov
- ✅ **Inget krångel** - plug & play

## 🔧 Reservera IP endast när det behövs:
När du vill ge en enhet fast IP:
1. Gå till: **DHCP → Address Reservation**
2. Lägg till enhet med önskad IP
3. Exempel:
   - Shelly som behöver fast IP
   - Servrar/gateways
   - Enheter du vill komma åt direkt

## 📊 Övervakning:
```bash
# Se alla anslutna enheter
nmap -sn 192.168.0.0/24

# Eller kör scan-scriptet
./network-scan.sh
```

## 💡 Tips:
- Låt de flesta enheter få IP automatiskt
- Reservera endast för kritiska enheter
- Dokumentera reserverade IP:n när du gör dem

**Enkelt och skalbart för 250+ IoT-enheter!**