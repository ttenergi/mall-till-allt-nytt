# Shelly Device Specifications

This document covers Shelly Gen2, Gen3, and Gen4 devices used in the PARKGATAN IoT platform.

## Gen 2 Devices

### Shelly Pro 3EM (120A / 400A)
**Model:** SPEM-003CEBEU120 / SPEM-003CEBEU400
**Use Case:** 3-phase energy monitoring for heat pumps and electrical panels

**Specifications:**
- 3-phase energy meter with contactor control
- Current measurement: 120A or 400A per phase
- WiFi + Ethernet connectivity
- MQTT support
- REST API
- Measurement interval: 1 second

**API Response Structure:**
```json
{
  "em:0": {
    "a_act_power": 5234.5,      // Phase A active power (W)
    "a_voltage": 230.2,          // Phase A voltage (V)
    "a_current": 22.8,           // Phase A current (A)
    "a_pf": 0.98,                // Phase A power factor
    "b_act_power": 4987.3,       // Phase B active power (W)
    "b_voltage": 229.8,          // Phase B voltage (V)
    "b_current": 21.7,           // Phase B current (A)
    "b_pf": 0.97,                // Phase B power factor
    "c_act_power": 5123.1,       // Phase C active power (W)
    "c_voltage": 230.5,          // Phase C voltage (V)
    "c_current": 22.3,           // Phase C current (A)
    "c_pf": 0.99,                // Phase C power factor
    "total_act_power": 15344.9,  // Total power (W)
    "total_current": 66.8        // Total current (A)
  }
}
```

**MQTT Topics:**
- `shellypro3em-{deviceid}/status/em:0` - Energy data
- `shellypro3em-{deviceid}/online` - Device online status

**Devices in System:**
- VP1 Master (34987a46f18c) - 120A
- VP2 Slave (fcb46703da4c) - 120A
- VP3 Slave (34987a470660) - 120A (OFFLINE)
- Huvudcentral (3ce90e6f5bd0) - 400A
- Undercentral (3ce90e6f661c) - 400A

---

### Shelly Pro 4PM
**Model:** SPSW-104PE16EU
**Use Case:** 4-channel relay control with power monitoring

**Specifications:**
- 4 independent relay channels (16A each)
- Power monitoring per channel
- WiFi + Ethernet
- MQTT support
- Scripting support (JavaScript)

**API Response Structure:**
```json
{
  "switch:0": {
    "output": true,              // Relay state (ON/OFF)
    "voltage": 230.1,            // Voltage (V)
    "current": 3.2,              // Current (A)
    "apower": 736.3,             // Active power (W)
    "aenergy": {
      "total": 12456.7           // Total energy (Wh)
    }
  },
  "switch:1": {...},
  "switch:2": {...},
  "switch:3": {...}
}
```

**MQTT Topics:**
- `shellypro4pm-{deviceid}/status/switch:0` - Channel 0 status
- `shellypro4pm-{deviceid}/status/switch:1` - Channel 1 status
- `shellypro4pm-{deviceid}/status/switch:2` - Channel 2 status
- `shellypro4pm-{deviceid}/status/switch:3` - Channel 3 status

**Devices in System:**
- PM4 VVC Kyla (34987aa73740)
  - Channel 0: VVC Pump
  - Channel 1: Soprum Kylpump
  - Channel 2: Primärpump Kyla
  - Channel 3: Reserv VV Sänkning

---

### Shelly Plus 1PM
**Model:** SNPL-00112EU
**Use Case:** Single relay with power monitoring + temperature sensors

**Specifications:**
- 1 relay output (16A)
- Power monitoring
- Support for up to 5 DS18B20 temperature sensors
- WiFi only
- MQTT support
- Scripting support

**API Response Structure:**
```json
{
  "switch:0": {
    "output": true,
    "voltage": 230.2,
    "current": 1.2,
    "apower": 276.2,
    "temperature": {
      "tC": 45.2                 // Internal relay temperature
    }
  },
  "temperature:100": {
    "tC": 75.3                   // External sensor 1
  },
  "temperature:101": {
    "tC": 68.9                   // External sensor 2
  },
  "temperature:102": {
    "tC": 12.4                   // External sensor 3
  }
}
```

**Temperature Sensor IDs:**
- 100-104: External DS18B20 sensors

**MQTT Topics:**
- `shellyplus1pm-{deviceid}/status/switch:0` - Relay status
- `shellyplus1pm-{deviceid}/status/temperature:100` - Sensor 1
- `shellyplus1pm-{deviceid}/status/temperature:101` - Sensor 2

**Devices in System:**
- VP1 Temp Control (e465b8f10c58) - 5 temp sensors
- VP2 Temp Control (10061ccc91f8) - 5 temp sensors
- VP3 Temp Control (cc7b5c0b1498) - 5 temp sensors

---

### Shelly Plus 1
**Model:** SNPL-00110EU
**Use Case:** Simple relay control with temperature sensors (no power monitoring)

**Specifications:**
- 1 relay output (16A)
- NO power monitoring
- Support for up to 5 DS18B20 temperature sensors
- WiFi only
- Lower cost than Plus 1PM

**API Response Structure:**
```json
{
  "switch:0": {
    "output": true               // Relay state only
  },
  "temperature:100": {
    "tC": 22.5
  }
}
```

---

## Gen 3 Devices

### Shelly 1 Mini Gen3
**Model:** S3SW-001X16EU
**Use Case:** Compact relay for alarm monitoring

**Specifications:**
- Ultra-compact (41x36x17mm)
- 1 relay output (8A)
- WiFi 2.4GHz
- Bluetooth support
- MQTT support
- Low power consumption

**API Response Structure:**
```json
{
  "switch:0": {
    "output": false              // Relay OFF = ALARM ACTIVE
  }
}
```

**Alarm Logic:**
- Relay ON = Normal operation
- Relay OFF = Alarm triggered

**Devices in System:**
- VP1 Larm (84fce63dc658)
- VP2 Larm (84fce636b850)
- VP3 Larm (84fce63c0d60)

---

### Shelly Plus Add-On
**Model:** SNSN-0024X
**Use Case:** Temperature sensor expansion for Plus devices

**Specifications:**
- Add-on module for Shelly Plus devices
- Supports 5x DS18B20 sensors
- Powered by host device
- Extends Plus 1/1PM with temperature monitoring

---

## Gen 4 Devices

**Note:** Gen 4 devices not yet in production use. This section will be updated when Gen 4 devices are deployed.

---

## Environment Sensors

### Shelly H&T (Gen1 - Battery Powered)
**Model:** SHHT-1
**Use Case:** Temperature and humidity monitoring

**Specifications:**
- Battery powered (2x AAA)
- WiFi with sleep mode
- Temperature range: -40°C to 125°C
- Humidity range: 0-100% RH
- Battery life: 1-2 years

**API Response Structure:**
```json
{
  "tmp": {
    "value": 22.5,               // Temperature (°C)
    "tC": 22.5
  },
  "hum": {
    "value": 45                  // Humidity (%)
  },
  "bat": {
    "percent": 87,               // Battery level (%)
    "V": 2.8                     // Battery voltage (V)
  },
  "_sleeping": true              // Sleep mode active
}
```

**Devices in System:**
- Funplays H&T (18bbf3)

---

## Bluetooth (BLU) Devices

### Shelly BLU H&T
**Use Case:** Bluetooth temperature/humidity sensors via gateway

**Specifications:**
- Bluetooth Low Energy
- Requires Shelly gateway (Plus 1PM, Pro, etc.)
- Ultra-low power consumption
- Battery life: 2+ years

**Gateway Integration:**
Bluetooth sensors report through a gateway device (Plus 1PM):

```json
{
  "blugw": {
    "devices": {
      "{sensor_mac}": {
        "temperature": 23.4,
        "humidity": 52,
        "battery": 95,
        "online": true
      }
    }
  }
}
```

---

## API Integration

### Shelly Cloud API
**Base URL:** `https://shelly-{region}-eu.shelly.cloud`
**Regions:** 196, 197, etc.

**Authentication:**
```bash
POST /device/all_status
{
  "auth_key": "your_auth_key"
}
```

**Response:**
```json
{
  "isok": true,
  "data": {
    "devices_status": {
      "{device_id}": {
        "online": true,
        "switch:0": {...},
        "em:0": {...}
      }
    }
  }
}
```

### Local MQTT (Future)
**Broker:** HiveMQ Cloud
**Topic Structure:**
- `parkgatan/{location}/{device_type}/{device_id}/status`
- `parkgatan/{location}/{device_type}/{device_id}/command`

---

## Common Fields Across Devices

All devices provide:
- `online` - Device connectivity status (boolean)
- `wifi_sta` - WiFi connection info
- `cloud` - Cloud connection status
- `mqtt` - MQTT connection status (if enabled)
- `uptime` - Device uptime in seconds
- `ram_free` - Free RAM (bytes)
- `fs_free` - Free filesystem space (bytes)

---

## Data Collection Strategy

### Polling Intervals
- **Critical devices** (Heat pumps): 30 seconds
- **Standard devices** (Electrical panels): 60 seconds
- **Environmental sensors**: 5 minutes
- **Battery devices**: On wake (varies)

### Batch Writing to InfluxDB
Collect data from all devices in one API call, then write to InfluxDB in batches for performance.

---

## Device Configuration Best Practices

1. **Enable MQTT** on all devices for real-time updates
2. **Static IP addresses** for critical devices
3. **Firmware updates** schedule during low-usage periods
4. **Temperature sensors** calibration every 6 months
5. **Battery devices** check battery level monthly

---

## Troubleshooting

### Device Offline
1. Check WiFi signal strength
2. Verify power supply
3. Check DHCP/static IP conflicts
4. Reboot device via cloud API

### Incorrect Readings
1. Verify sensor connections (DS18B20)
2. Check for electromagnetic interference
3. Calibrate sensors if drift detected
4. Replace faulty sensors

### MQTT Connection Issues
1. Verify MQTT broker accessibility
2. Check credentials
3. Confirm topic subscriptions
4. Review firewall rules

---

## References

- [Shelly API Documentation](https://shelly-api-docs.shelly.cloud/)
- [Shelly Cloud API](https://shelly-api-docs.shelly.cloud/cloud-control-api/)
- [Shelly MQTT](https://shelly-api-docs.shelly.cloud/mqtt/)
- [Device Catalog](https://www.shelly.com/en/products)
