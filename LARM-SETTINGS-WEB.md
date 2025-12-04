# Larm & Notifieringar - PARKGATAN Web UI

## Översikt
Ljud-varningar i web UI för fabriks-datorer när temperaturer/energi går över gränser.

## Typ av larm som behövs:

### 🌡️ Temperatur-larm
```javascript
// Exempel: VP temperaturer
if (vpTemp.framledning > 60) {
  playAlarm('high-temp.mp3');
  showNotification('VARNING: VP framledning för varm!', vpTemp.framledning + '°C');
}

if (solarTemp.tank < 5) {
  playAlarm('low-temp.mp3');
  showNotification('VARNING: Solartank för kall!', solarTemp.tank + '°C');
}
```

### ⚡ Energi-larm
```javascript
// Hög förbrukning
if (energyToday > 50) {
  playAlarm('energy-warning.mp3');
  showNotification('Hög energiförbrukning idag!', energyToday + ' kWh');
}

// Ingen data (sensorfel)
if (lastUpdate > 10 * 60 * 1000) { // 10 min sen
  playAlarm('connection-lost.mp3');
  showNotification('INGEN DATA! Kontrollera sensorer');
}
```

## Teknisk implementation:

### 1. Ljud-filer
```
/public/sounds/
  ├── high-temp.mp3        // Hög temperatur
  ├── low-temp.mp3         // Låg temperatur
  ├── energy-warning.mp3   // Energi-varning
  ├── connection-lost.mp3  // Förlorad anslutning
  └── alarm-stop.mp3       // Larm avbrutet
```

### 2. JavaScript funktioner
```javascript
// Spela larm-ljud
function playAlarm(soundFile) {
  const audio = new Audio(`/sounds/${soundFile}`);
  audio.volume = 0.8; // 80% volym
  audio.play().catch(e => console.log('Ljud blockerat:', e));
}

// Repetera larm tills användare klickar bort
function startRepeatingAlarm(soundFile, interval = 30000) { // 30 sek
  const alarmId = setInterval(() => {
    playAlarm(soundFile);
  }, interval);

  // Spara ID för att kunna stoppa
  window.currentAlarm = alarmId;
}

// Stoppa repetering
function stopAlarm() {
  if (window.currentAlarm) {
    clearInterval(window.currentAlarm);
    playAlarm('alarm-stop.mp3');
  }
}
```

### 3. Visuella notifikationer
```javascript
function showNotification(title, message) {
  // Browser notification (kräver tillstånd)
  if (Notification.permission === 'granted') {
    new Notification(title, {
      body: message,
      icon: '/warning.png',
      tag: 'parkgatan-alarm' // Ersätt gamla notiser
    });
  }

  // + På-skärm popup med röd bakgrund
  showAlarmPopup(title, message);
}
```

### 4. Gränsvärden (konfigurerbara)
```javascript
const alarmLimits = {
  temperature: {
    vpFramledning: { min: 0, max: 60 },
    vpRetur: { min: 0, max: 50 },
    solarTank: { min: 5, max: 95 },
    utomhus: { min: -30, max: 40 }
  },
  energy: {
    dailyMax: 50, // kWh/dag
    monthlyMax: 800, // kWh/månad
    powerMax: 15000 // W momentan
  },
  connection: {
    maxAge: 10 * 60 * 1000 // 10 minuter utan data
  }
};
```

## Användargränssnitt:

### Larm-knapp i webb-UI
```html
<div id="alarm-status">
  <button id="alarm-toggle" onclick="toggleAlarms()">
    🔊 Larm: PÅ
  </button>
  <button id="alarm-stop" onclick="stopAlarm()" style="display:none">
    🛑 STOPPA LARM
  </button>
</div>
```

### Larm-inställningar sida
- Sätt på/av olika typer av larm
- Justera gränsvärden
- Testa ljud-nivåer
- Se larm-historik

## Fabriksanpassning:

### Automatisk volym
- Högre volym på dagen (08-17)
- Lägre volym på natten
- Möjlighet att stänga av helt

### Larm-eskalering
1. **Första varningen**: Mjukt ljud + notis
2. **Efter 5 min**: Högre ljud + popup
3. **Efter 15 min**: Repetera var 30:e sekund

### Mobil-vänlig
- Fungerar på tablet/mobil som hänger på väggen
- Touch-vänliga knappar för att stänga av larm

## Implementation plan:

1. **Steg 1**: Skapa ljud-filer och grundfunktioner
2. **Steg 2**: Lägg till temperatur-övervakning
3. **Steg 3**: Energi- och anslutnings-larm
4. **Steg 4**: Inställningar-sida
5. **Steg 5**: Testa på fabriks-dator

---

**För fabriken perfekt eftersom:**
- Webbläsaren kan spela ljud även minimerad
- Inga extra program behövs
- Fungerar på alla datorer/tablets
- Kan konfigureras per plats