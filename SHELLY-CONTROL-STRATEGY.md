# Styrningsstrategi för PARKGATAN - Lokal intelligens först

## 🎯 Arkitektur-principer

### Nivå 1: Kritisk säkerhet (I Shelly-enheten)
**VAR:** Direkt i Shelly Scripts
**VARFÖR:** Fungerar även om allt annat är nere

```javascript
// Exempel Shelly Script för Pro 4PM (VP-styrning)
let CRITICAL_LOW_TEMP = 18.0;
let SENSOR_ID = 100; // Innetemperatur

Shelly.addEventHandler(function(event) {
  if (event.component === "temperature:" + SENSOR_ID) {
    if (event.info.tC < CRITICAL_LOW_TEMP) {
      // OVERRIDE - Slå på värmepump oavsett allt annat
      Shelly.call("Switch.Set", {
        id: 0,  // VP kanal 1
        on: true
      });
      Shelly.call("HTTP.POST", {
        url: "http://192.168.68.90:1883/alert",
        body: JSON.stringify({
          alert: "CRITICAL: Temp under 18°C - VP force ON",
          temp: event.info.tC
        })
      });
    }
  }
});
```

### Nivå 2: Normal styrlogik (MQTT)
**VAR:** Node-RED eller PARKGATAN-app
**VARFÖR:** Mer komplex logik, flera sensorer

```javascript
// MQTT-baserad styrning i PARKGATAN
mqtt.subscribe('shellies/+/status/temperature:+');

mqtt.on('message', (topic, message) => {
  const temp = JSON.parse(message);

  // Normal styrlogik
  if (temp.tC < 20 && !isNightTime()) {
    mqtt.publish('shellies/shellypro4pm-VP/relay/0/command', 'on');
  }

  // Men Shelly har alltid sista ordet med sin failsafe!
});
```

### Nivå 3: Optimering (Cloud)
**VAR:** PARKGATAN Cloud-logik
**VARFÖR:** ML, väderprognos, elpriser

```javascript
// Avancerad optimering som ALDRIG override:ar säkerhet
async function optimizeHeating() {
  const forecast = await getWeatherForecast();
  const prices = await getElectricityPrices();

  // Föreslå optimal körning
  // MEN lokala Shelly-scripts har alltid veto!
}
```

## 🔧 Praktisk implementation

### Steg 1: Konfigurera Shelly Pro 4PM (VP-styrning)
```javascript
// Shelly Script - Failsafe värme
let CONFIG = {
  MIN_INDOOR_TEMP: 18.0,
  MAX_INDOOR_TEMP: 25.0,
  TEMP_SENSOR_IP: "192.168.68.52",  // Shelly med tempsensor
  VP_CHANNEL: 0,
  KOMPRESSOR_CHANNEL: 1
};

// Hämta temperatur var 60:e sekund
Timer.set(60000, true, function() {
  Shelly.call("HTTP.GET", {
    url: "http://" + CONFIG.TEMP_SENSOR_IP + "/rpc/Temperature.GetStatus?id=100"
  }, function(response, error) {
    if (error) return;

    let data = JSON.parse(response.body);
    let temp = data.tC;

    // KRITISK LOGIK - ALLTID FÖRST
    if (temp < CONFIG.MIN_INDOOR_TEMP) {
      // Force ON - ignorera ALLT annat
      Shelly.call("Switch.Set", {id: CONFIG.VP_CHANNEL, on: true});
      Shelly.call("Switch.Set", {id: CONFIG.KOMPRESSOR_CHANNEL, on: true});
      return; // Stoppa här!
    }

    // Normal styrning endast om inte kritiskt
    // Lyssna på MQTT för optimering
  });
});
```

### Steg 2: MQTT-struktur för styrning
```
# Kommando-topics (PARKGATAN → Shelly)
parkgatan/control/vp/set          {"on": true, "reason": "schedule"}
parkgatan/control/vp/override      {"force": true, "duration": 3600}

# Status-topics (Shelly → PARKGATAN)
shellies/pro4pm-vp/relay/0    {"ison": true, "source": "local"}
shellies/pro4pm-vp/script/status {"mode": "failsafe", "temp": 17.5}

# Alert-topics (Kritiska händelser)
parkgatan/alerts/critical          {"type": "temp_low", "action": "vp_forced"}
```

### Steg 3: Hierarki för styrkommandon

```
PRIORITET (högst till lägst):
1. 🔴 Shelly Script Failsafe (temp < 18°)
2. 🟠 Manuell override via fysisk knapp
3. 🟡 MQTT Emergency command
4. 🟢 Normal MQTT scheduling
5. 🔵 Cloud optimization
```

## 📊 Exempel: Komplett failsafe-kedja

### Scenario: Internetavbrott + Server nere
```mermaid
Inne temp → 17.5°C
    ↓
Shelly Script (lokal)
    ↓
"Temp < 18° → VP ON!"
    ↓
✅ Värmen går igång
    ↓
Logga lokalt i Shelly
    ↓
När nätverk återkommer → Synka till PARKGATAN
```

### Implementation i din Pro 4PM:
```bash
# 1. Aktivera scripting
http://192.168.68.56/script/1/edit

# 2. Klistra in failsafe-script

# 3. Aktivera och testa
http://192.168.68.56/script/1/enable
```

## 🚨 Säkerhetsregler för styrning

### ALLTID:
- ✅ Lokal failsafe i varje kritisk Shelly
- ✅ Temperatur-override vid < 18°C
- ✅ Max-tid för alla kommandon (timeout)
- ✅ Logga ALLA styrkommandon

### ALDRIG:
- ❌ Förlita sig endast på cloud
- ❌ Styra utan feedback-loop
- ❌ Ignorera manuella knappar
- ❌ Köra kompressor för ofta (min 5 min mellan start/stopp)

## 💡 Smart MQTT-integration

### PARKGATAN som övervakare (inte diktator):
```javascript
// PARKGATAN ser och loggar men respekterar lokal intelligens
class HeatController {
  async requestHeatOn() {
    // Skicka önskemål via MQTT
    mqtt.publish('parkgatan/control/vp/request', {
      action: 'on',
      reason: 'schedule',
      duration: 3600
    });

    // MEN Shelly bestämmer själv om den lyssnar!
    // Om temp < 18 kör den redan
    // Om temp > 24 kanske den ignorerar
  }

  async emergency() {
    // Endast för verkliga nödsituationer
    mqtt.publish('parkgatan/control/override/emergency', {
      force_all_on: true,
      reason: 'pipe_freeze_risk'
    });
  }
}
```

## 📱 UI för styrning

### Visa alltid status:
```html
<div class="control-panel">
  <div class="status">
    Mode: <span id="mode">AUTO</span>
    <!-- AUTO / MANUAL / FAILSAFE / EMERGENCY -->
  </div>

  <button onclick="requestVPOn()" class="btn-request">
    Begär värme (1h)
  </button>
  <!-- "Begär" inte "Slå på" - Shelly bestämmer! -->

  <div class="override" style="display:none">
    ⚠️ Lokal säkerhet aktiv - Temp under 18°C
  </div>
</div>
```

## Sammanfattning:

**Rätt approach:** Shelly Scripts för kritisk logik, MQTT för optimering
**Failsafe:** Alltid lokal temperatur-override vid < 18°C
**PARKGATAN:s roll:** Övervaka, logga, optimera - men aldrig override:a säkerhet

Detta ger dig ett robust system som fungerar även om internet/server är nere!