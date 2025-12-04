# 🏭 TP-Link Professionell IoT-Lösning - 10k Budget
**STABILITET FÖRST - Parkgatan Fabriksnätverk**

## 🎯 REKOMMENDATION: TP-Link Omada System

### Varför Omada är perfekt för er:
- ✅ **Samma märke** - Ni känner redan TP-Link
- ✅ **Enterprise-grade** - Designat för företag
- ✅ **Centraliserad kontroll** - Som UniFi fast TP-Link
- ✅ **Mesh + VLAN** - Allt ni behöver
- ✅ **Svenskt lager** - Snabb support

## 📦 OPTIMAL UTRUSTNINGSLISTA

### Huvudsystem:
| Produkt | Pris | Varför |
|---------|------|--------|
| **TP-Link ER7206 Omada Router** | 1,495 kr | Gigabit, VPN, VLAN, stabilt |
| **OC200 Omada Controller** | 995 kr | Centraliserad hantering |
| **EAP670 WiFi 6 AP** (2 st) | 3,990 kr | Inomhus, 200+ enheter/AP |
| **EAP225-Outdoor** (1 st) | 1,495 kr | Väderskyddad utomhus |
| **TL-SG2210MP Switch** | 1,995 kr | 8-port PoE+ för APs |
| **TOTAL GRUND:** | **9,970 kr** | |

### ELLER: Mesh-fokuserad lösning
| Produkt | Pris | Varför |
|---------|------|--------|
| **Deco X50-PoE** (3-pack) | 4,495 kr | WiFi 6 Mesh med PoE |
| **Deco X50-Outdoor** | 1,995 kr | Utomhus mesh |
| **ER605 Omada Router** | 795 kr | VPN & VLAN router |
| **TL-SG1008P PoE Switch** | 895 kr | Budget PoE switch |
| **TOTAL MESH:** | **8,180 kr** | |

## 🏗️ Nätverksdesign

### Omada Enterprise Setup:
```
Internet
    |
[ER7206 Router]
    |
[TL-SG2210MP PoE Switch]
    ├── [EAP670 #1] - Kontor/teknikrum
    ├── [EAP670 #2] - Produktion
    ├── [EAP225-Out] - Lastbrygga/utomhus
    ├── [OC200] - Controller
    └── [ttiot-server] - Parkgatan-app
```

### Deco Mesh Setup:
```
Internet
    |
[ER605 Router]
    |
[Deco X50-PoE #1] ~~~ Mesh ~~~ [Deco X50-PoE #2]
                  \            /
                   Mesh Mesh Mesh
                        |
                  [Deco X50-Outdoor]
```

## ⚙️ Konfiguration för Stabilitet

### VLAN-separation:
```yaml
VLAN 10: IoT-enheter (Shelly)
  - IP-range: 192.168.10.0/24
  - DHCP: 192.168.10.2-254

VLAN 20: Servrar
  - IP-range: 192.168.20.0/24
  - ttiot-server: 192.168.20.10

VLAN 1: Management
  - IP-range: 192.168.0.0/24
  - Admin-access endast
```

### WiFi-nätverk:
```yaml
Parkgatan-IoT: (2.4GHz only)
  - VLAN: 10
  - Kanal: 1, 6, 11 (auto)
  - Optimerat för IoT

Parkgatan-Prod: (2.4/5GHz)
  - VLAN: 20
  - För tablets/datorer
```

## 💪 Stabilitetsfunktioner

### Omada-fördelar:
- **Fast Roaming** - Sömlös växling mellan APs
- **AI-driven optimering** - Automatisk kanalval
- **Band Steering** - Smart band-val
- **Airtime Fairness** - Jämn prestanda
- **Auto-failover** - Vid AP-fel

### Redundans:
- **2 inomhus-APs** - Överlappande täckning
- **PoE-switch** - Centraliserad ström
- **Controller-backup** - Automatisk

## 📊 Jämförelse: Omada vs Deco

| Funktion | Omada | Deco |
|----------|--------|------|
| Max enheter | 500+ | 150+ |
| VLAN | ✅ Full | ⚠️ Begränsad |
| Central kontroll | ✅ OC200 | ✅ App |
| PoE | ✅ | ✅ (X50-PoE) |
| Pris | Higher | Lower |
| Setup | Avancerad | Enkel |

## 🚀 Implementationsplan

### Vecka 1: Beställning
```bash
Från Inet/Dustin/NetOnNet:
- Omada-system eller Deco-system
- Extra Cat6-kablar
- Väggfästen för APs
```

### Vecka 2: Installation
```
Dag 1: Router + Switch
Dag 2: Montera APs
Dag 3: Konfigurera VLANs
Dag 4: Migrera Shelly
Dag 5: Optimering
```

## 💰 Budget-alternativ

### Bästa stabilitet (9,970 kr):
**Omada ER7206 + OC200 + EAP670×2 + EAP225-Outdoor**
- Professionell enterprise-lösning
- 500+ enheter
- Full VLAN-kontroll

### Bästa täckning (8,180 kr):
**Deco X50-PoE 3-pack + X50-Outdoor**
- Enklare setup
- Utmärkt mesh
- WiFi 6 överallt

### Budget över? Lägg till:
- **UPS** (995 kr) - Avbrottsfri kraft
- **Extra EAP670** (1,995 kr) - Mer täckning
- **19" rack** (500 kr) - Snygg montering

## ✅ Min rekommendation:

### **Kör Omada-systemet!**

**Varför:**
1. **TP-Link** - Ni gillar märket
2. **Skalbart** - Väx när ni behöver
3. **Stabilt** - Enterprise-kvalitet
4. **Support** - Svenska återförsäljare
5. **Framtidssäkert** - WiFi 6, VLAN, mesh

### Beställ från:
- **Inet.se** - Bäst pris/support
- **Dustin.se** - Företagsfaktura
- **Komplett.se** - Snabb leverans

**Detta håller i 5-10 år utan problem! Perfekt för Parkgatan!** 🏭