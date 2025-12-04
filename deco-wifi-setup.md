# Deco WiFi Extender Setup - Archer AX12

## ⚠️ Viktigt att veta:
- **Archer AX12** stödjer INTE OneMesh (endast AX20 och uppåt)
- **Deco Outdoor** kan INTE vara mesh-nod till Archer
- **Lösning:** Kör Deco i AP-mode med WiFi-backhaul

## 📡 Setup: Deco som WiFi Extender/AP

### Option A: Ethernet Backhaul (Bäst prestanda)
```
[Archer AX12] ---[Ethernet-kabel]---> [Deco Outdoor]
     |                                      |
   WiFi TTiot                          WiFi TTiot
```

### Option B: WiFi Bridge Mode (Ingen kabel)
```
[Archer AX12] ~~~[WiFi 5GHz backhaul]~~~> [Deco Outdoor]
     |                                          |
   WiFi TTiot                              WiFi TTiot-EXT
```

## 🛠️ Konfigurera WiFi Bridge/Extender:

### På Archer AX12:
1. **Logga in:** http://192.168.0.1
2. **Advanced → System → WDS Bridging**
3. **Aktivera WDS** på 5GHz bandet
4. **Notera MAC-adress** för 5GHz

### På Deco (via app):
1. **Skapa nätverk** som vanligt
2. **Operation Mode → Access Point**
3. **Placera Deco** inom räckhåll för 5GHz
4. **Ethernet-kabel INTE krävs** efter initial setup

## 🎯 Alternativ lösning: Powerline + Deco

Om WiFi-backhaul inte fungerar bra:
1. Köp **TP-Link Powerline adaptrar** (AV1000 eller högre)
2. Anslut:
```
[Archer AX12]--[Powerline]~~[Elnät]~~[Powerline]--[Deco]
```

## 💡 Enklaste lösningen för dig:

### Konfigurera Deco som separat AP:
1. **Deco skapar eget nätverk:** "TTiot-Outdoor"
2. **Samma lösenord** som huvudnätet
3. **Enheter kan växla** manuellt mellan nätverk
4. **Shelly utomhus** → TTiot-Outdoor → Internet → Shelly Cloud

### Fördelar:
- ✅ Ingen komplicerad bridging
- ✅ Fungerar garanterat
- ✅ Lätt att felsöka
- ✅ Shelly Cloud fungerar ändå

### Nackdelar:
- ❌ Två separata WiFi-namn
- ❌ Manuell växling mellan nätverk

## 📱 Rekommendation för din setup:

**Kör Deco som separat AP med eget SSID!**
- Huvudnät: **TTiot** (Archer AX12)
- Utomhusnät: **TTiot-Outdoor** (Deco)
- Båda har internet → Shelly Cloud fungerar
- Ingen krånglig konfiguration

## 🔍 Test-kommando efter setup:
```bash
# Se båda nätverken
nmcli dev wifi list

# Anslut till olika nät
nmcli dev wifi connect TTiot password "ditt-lösenord"
nmcli dev wifi connect TTiot-Outdoor password "ditt-lösenord"
```

## ⚡ Quick Setup:
1. Reset Deco
2. Skapa nytt nätverk "TTiot-Outdoor"
3. Placera där du har WiFi-täckning från Archer
4. Klart! Shelly kan ansluta till båda