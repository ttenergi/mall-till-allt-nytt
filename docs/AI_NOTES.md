# AI & Analytics - Kom ihåg-lapp

## Nuvarande implementation

### AnalyticsService (regelbaserad)
Plats: `src/services/AnalyticsService.ts`

**Vad den gör:**
- Hittar billigaste 4-timmarsperioden för morgondagen
- Jämför dagens vs morgondagens elpriser (%-förändring)
- Analyserar temperaturer mot fördefinierade gränser
- Predikterar elkostnad (snittpris × 50 kWh)

**Schema:**
- Backend: Körs var 4:e timme
- Webb-UI: Hämtar data var 5:e minut

**Begränsningar:**
- Ingen maskininlärning - bara if-satser och SQL
- Statiska tröskelvärden (t.ex. varmvatten < 50°C)
- Antar fast förbrukning (50 kWh/dag)

---

## Framtida AI-möjligheter

### 1. Förbrukningsprediktion
**Vad:** Lär sig husets förbrukningsmönster och förutspår kommande dagar.

**Data som behövs:**
- Historisk elförbrukning (timvis)
- Utomhustemperatur (SMHI)
- Veckodag/helgdag
- Säsong

**Tekniker:**
- Time series forecasting (ARIMA, Prophet, LSTM)
- TensorFlow.js för lokal körning

### 2. Anomalidetektering
**Vad:** Upptäcker onormala mönster automatiskt.

**Exempel:**
- Värmepump som drar mer än vanligt
- Temperaturer som avviker från normalt
- Plötsliga effekttoppar

**Tekniker:**
- Isolation Forest
- Autoencoder neural networks
- Statistiska metoder (z-score, IQR)

### 3. Optimerad styrning
**Vad:** Automatisk styrning baserat på elpriser och behov.

**Exempel:**
- Starta värmepump under billiga timmar
- Ladda elbil när priset är lågt
- Förvärm/förkyl huset innan pristoppar

**Kräver:**
- Shelly-styrning via API
- Prediktionsmodell för inomhustemperatur
- Säkerhetsgränser

### 4. LLM-integration (Claude/OpenAI)
**Vad:** Naturligt språk för att fråga om data och få förklaringar.

**Exempel:**
- "Varför var elkostnaden hög igår?"
- "När bör jag köra tvättmaskinen?"
- "Sammanfatta veckans energiförbrukning"

**Implementation:**
```typescript
// Exempel: Claude API-anrop
const response = await anthropic.messages.create({
  model: "claude-sonnet-4-20250514",
  messages: [{
    role: "user",
    content: `Analysera denna data och ge rekommendationer: ${JSON.stringify(data)}`
  }]
});
```

**Kostnad:** ~$3/1M tokens (Sonnet)

---

## Dataflöde för AI

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Shelly Cloud   │────▶│   InfluxDB      │────▶│  AI/ML Model    │
│  SMHI API       │     │   PostgreSQL    │     │                 │
│  Elpris API     │     │                 │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                                        │
                                                        ▼
                                               ┌─────────────────┐
                                               │  Predictions    │
                                               │  Recommendations│
                                               │  Alerts         │
                                               └─────────────────┘
                                                        │
                                                        ▼
                                               ┌─────────────────┐
                                               │   Webb-UI       │
                                               │   Dashboard     │
                                               └─────────────────┘
```

---

## PostgreSQL-tabeller för AI

### predictions
```sql
CREATE TABLE predictions (
  id SERIAL PRIMARY KEY,
  prediction_type VARCHAR(50),      -- 'energy_cost', 'temperature', etc.
  target_date DATE,
  predicted_value DECIMAL(10,2),
  unit VARCHAR(20),
  confidence DECIMAL(3,2),          -- 0.00 - 1.00
  created_at TIMESTAMP DEFAULT NOW()
);
```

### recommendations
```sql
CREATE TABLE recommendations (
  id SERIAL PRIMARY KEY,
  recommendation_type VARCHAR(50),
  title VARCHAR(200),
  description TEXT,
  start_time TIMESTAMP,
  end_time TIMESTAMP,
  potential_savings_kr DECIMAL(10,2),
  priority INTEGER,                 -- 1=låg, 2=medium, 3=hög
  active BOOLEAN DEFAULT true
);
```

### alerts
```sql
CREATE TABLE alerts (
  id SERIAL PRIMARY KEY,
  alert_type VARCHAR(50),
  sensor_name VARCHAR(100),
  message TEXT,
  severity INTEGER,                 -- 1=info, 2=varning, 3=kritisk
  acknowledged BOOLEAN DEFAULT false
);
```

---

## API-endpoints

| Endpoint | Beskrivning |
|----------|-------------|
| `GET /api/analytics/summary` | Allt i en request |
| `GET /api/analytics/recommendations` | Aktiva rekommendationer |
| `GET /api/analytics/alerts` | Aktiva varningar |
| `GET /api/analytics/predictions` | Prediktioner |
| `POST /api/analytics/run` | Kör analys manuellt |

---

## TODO / Idéer

- [ ] Lägg till väderdata i prediktioner
- [ ] Spara historisk förbrukning för ML-träning
- [ ] Implementera enkel förbrukningsprediktion
- [ ] Lägg till notifieringar (Pushover/Telegram)
- [ ] Dashboard-widget för "bästa tid att köra X"
- [ ] Jämför faktisk vs predikterad kostnad
- [ ] Säsongsbaserade tröskelvärden för temperaturer

---

## Användbara resurser

- [TensorFlow.js](https://www.tensorflow.org/js) - ML i Node.js
- [Prophet](https://facebook.github.io/prophet/) - Tidsserieprediktion
- [Anthropic API](https://docs.anthropic.com/) - Claude integration
- [InfluxDB Flux](https://docs.influxdata.com/flux/) - Avancerade queries

---

*Senast uppdaterad: 2025-11-28*
