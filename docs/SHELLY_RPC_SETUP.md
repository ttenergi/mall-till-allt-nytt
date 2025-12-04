# Shelly RPC Protocol and Data Structures

Based on official Shelly documentation and API specifications for Gen2+ devices.

## Overview

Shelly Gen2+ devices (Pro series, Plus series, Gen3) use RPC (Remote Procedure Call) protocol over:
- **HTTP** - REST API (Cloud and Local)
- **WebSocket** - Real-time bidirectional communication
- **MQTT** - Pub/Sub messaging

## RPC Protocol Structure

### Request Format
```json
{
  "id": 1,                    // Request ID (integer)
  "src": "user_1",            // Source identifier
  "method": "Shelly.GetStatus", // RPC method name
  "params": {}                // Method parameters (optional)
}
```

### Response Format
```json
{
  "id": 1,                    // Matches request ID
  "src": "shellypro3em-abc123",
  "dst": "user_1",
  "result": {                 // Success response
    // ... method-specific data
  }
}
```

### Error Response
```json
{
  "id": 1,
  "error": {
    "code": -32601,
    "message": "Method not found"
  }
}
```

---

## Common RPC Methods

### Device Information

#### `Shelly.GetDeviceInfo`
Get device model, firmware, MAC address, etc.

**Request:**
```json
{
  "id": 1,
  "method": "Shelly.GetDeviceInfo"
}
```

**Response:**
```json
{
  "id": "shellypro3em-abc123",
  "model": "SPEM-003CEBEU120",
  "gen": 2,
  "fw_id": "20231107-164838",
  "ver": "1.0.0",
  "app": "Pro3EM",
  "mac": "A0C9A0ABC123",
  "profile": "triphase"
}
```

#### `Shelly.GetStatus`
Get complete device status (all components).

**Request:**
```json
{
  "id": 1,
  "method": "Shelly.GetStatus"
}
```

**Response:** See component-specific sections below.

---

## Component-Specific RPC Methods

### Pro 3EM (Energy Meter)

#### Component: `em:0`

**Get Status:**
```json
{
  "method": "EM.GetStatus",
  "params": { "id": 0 }
}
```

**Response:**
```json
{
  "id": 0,
  "a_current": 22.8,
  "a_voltage": 230.2,
  "a_act_power": 5234.5,
  "a_aprt_power": 5300.1,
  "a_pf": 0.98,
  "a_freq": 50.0,
  "b_current": 21.7,
  "b_voltage": 229.8,
  "b_act_power": 4987.3,
  "b_aprt_power": 5050.2,
  "b_pf": 0.97,
  "b_freq": 50.0,
  "c_current": 22.3,
  "c_voltage": 230.5,
  "c_act_power": 5123.1,
  "c_aprt_power": 5200.3,
  "c_pf": 0.99,
  "c_freq": 50.0,
  "n_current": 0.5,
  "total_current": 66.8,
  "total_act_power": 15344.9,
  "total_aprt_power": 15550.6,
  "user_calibrated_phase": []
}
```

**Data Fields:**
- `*_current` - Phase current (A)
- `*_voltage` - Phase voltage (V)
- `*_act_power` - Active power (W)
- `*_aprt_power` - Apparent power (VA)
- `*_pf` - Power factor (0-1)
- `*_freq` - Frequency (Hz)
- `n_current` - Neutral current (A)
- `total_*` - Sum of all phases

---

### Pro 4PM (4-Channel Power Monitoring)

#### Component: `switch:0` to `switch:3`

**Get Status:**
```json
{
  "method": "Switch.GetStatus",
  "params": { "id": 0 }
}
```

**Response:**
```json
{
  "id": 0,
  "source": "http",
  "output": true,
  "apower": 736.3,
  "voltage": 230.1,
  "current": 3.2,
  "aenergy": {
    "total": 12456.789,
    "by_minute": [45.2, 46.1, 44.8],
    "minute_ts": 1704110400
  },
  "temperature": {
    "tC": 45.2,
    "tF": 113.4
  }
}
```

**Set Output:**
```json
{
  "method": "Switch.Set",
  "params": {
    "id": 0,
    "on": true
  }
}
```

**Toggle Output:**
```json
{
  "method": "Switch.Toggle",
  "params": { "id": 0 }
}
```

---

### Plus 1PM (Single Relay + Power Monitoring)

#### Component: `switch:0`

**Get Status:** (Same as Pro 4PM)

**Additional: Temperature Sensors**

#### Component: `temperature:100` to `temperature:104`

**Get Status:**
```json
{
  "method": "Temperature.GetStatus",
  "params": { "id": 100 }
}
```

**Response:**
```json
{
  "id": 100,
  "tC": 45.5,
  "tF": 113.9
}
```

**Get All Temperatures:**
```json
{
  "method": "Shelly.GetStatus"
}
```

Response includes all temperature sensors:
```json
{
  "switch:0": { ... },
  "temperature:100": { "id": 100, "tC": 45.5 },
  "temperature:101": { "id": 101, "tC": 38.2 },
  "temperature:102": { "id": 102, "tC": 12.3 }
}
```

---

### Shelly 1 Mini Gen3 (Compact Relay)

#### Component: `switch:0`

**Simple relay control (no power monitoring)**

```json
{
  "method": "Switch.GetStatus",
  "params": { "id": 0 }
}
```

**Response:**
```json
{
  "id": 0,
  "source": "mqtt",
  "output": false
}
```

---

## MQTT Integration

### Topic Structure (Gen2+)

**Status Updates (Device → Broker):**
```
shellypro3em-{device_id}/status/em:0
shellypro3em-{device_id}/status/switch:0
shellypro4pm-{device_id}/status/switch:0
```

**RPC Requests (Broker → Device):**
```
shellypro3em-{device_id}/rpc
```

**RPC Request Payload:**
```json
{
  "id": 1,
  "src": "mqtt_client",
  "method": "Switch.Set",
  "params": { "id": 0, "on": true }
}
```

**RPC Response Topic:**
```
shellypro3em-{device_id}/rpc/{request_id}/response
```

---

## HTTP REST API

### Cloud API
**Base URL:** `https://shelly-{region}-eu.shelly.cloud`

**Get All Devices Status:**
```bash
curl -X POST https://shelly-196-eu.shelly.cloud/device/all_status \
  -d "auth_key=YOUR_AUTH_KEY"
```

**Response:**
```json
{
  "isok": true,
  "data": {
    "devices_status": {
      "abc123": {
        "online": true,
        "em:0": { ... },
        "switch:0": { ... }
      }
    }
  }
}
```

### Local HTTP API
**Base URL:** `http://{device_ip}/rpc`

**Get Status:**
```bash
curl http://192.168.1.100/rpc/Shelly.GetStatus
```

**Set Switch:**
```bash
curl -X POST http://192.168.1.100/rpc/Switch.Set \
  -H "Content-Type: application/json" \
  -d '{"id": 0, "on": true}'
```

---

## WebSocket API

### Connection
**URL:** `ws://{device_ip}/rpc`

**Send RPC Request:**
```javascript
ws.send(JSON.stringify({
  id: 1,
  method: "Shelly.GetStatus"
}));
```

**Receive Response:**
```javascript
ws.onmessage = (event) => {
  const response = JSON.parse(event.data);
  console.log(response.result);
};
```

---

## Data Update Intervals

### Push Updates (MQTT/WebSocket)
- **Switch state changes:** Immediate
- **Power readings:** Every 1 second
- **Temperature:** Every 60 seconds (configurable)

### Poll Updates (HTTP)
- **Recommended interval:** 30-60 seconds
- **Cloud API rate limit:** 1 request/second per auth key
- **Local API:** No rate limit

---

## Authentication

### Cloud API
```bash
-d "auth_key=YOUR_CLOUD_AUTH_KEY"
```

### Local API (if enabled)
```bash
curl -u username:password http://192.168.1.100/rpc/Shelly.GetStatus
```

Or with digest auth:
```bash
curl --digest -u username:password http://192.168.1.100/rpc/Shelly.GetStatus
```

---

## Error Codes

| Code | Message | Description |
|------|---------|-------------|
| -32700 | Parse error | Invalid JSON |
| -32600 | Invalid request | Request structure invalid |
| -32601 | Method not found | Unknown RPC method |
| -32602 | Invalid params | Wrong parameters |
| -32603 | Internal error | Device error |
| -104 | Unauthorized | Authentication required |

---

## Device Configuration via RPC

### Enable MQTT
```json
{
  "method": "MQTT.SetConfig",
  "params": {
    "enable": true,
    "server": "mqtt.example.com:1883",
    "user": "username",
    "pass": "password"
  }
}
```

### Set WiFi
```json
{
  "method": "Wifi.SetConfig",
  "params": {
    "config": {
      "ssid": "YourSSID",
      "pass": "password"
    }
  }
}
```

### Reboot Device
```json
{
  "method": "Shelly.Reboot"
}
```

---

## Notifications and Events

### Subscribe to Events (WebSocket/MQTT)

**Method:**
```json
{
  "method": "Shelly.SubscribeStatus"
}
```

**Events received:**
```json
{
  "src": "shellypro3em-abc123",
  "method": "NotifyStatus",
  "params": {
    "ts": 1704110400.5,
    "em:0": {
      "a_act_power": 5250.2
    }
  }
}
```

---

## Best Practices

### Data Collection
1. **Use MQTT for real-time** - Subscribe to status topics
2. **Use Cloud API for batch** - Single call for all devices
3. **Use local HTTP for control** - Lowest latency

### Error Handling
1. **Retry on timeout** - 3 attempts with exponential backoff
2. **Cache last-known state** - Continue operating during outages
3. **Log RPC errors** - Track device issues

### Performance
1. **Batch requests** - Use `Shelly.GetStatus` instead of component-specific calls
2. **Filter data** - Only process changed values
3. **Use QoS wisely** - MQTT QoS 0 for frequent updates, QoS 1 for commands

---

## Example: Complete Data Collection Flow

### 1. Cloud API (Current Implementation)
```typescript
// Fetch all devices - ONE API CALL
const response = await fetch('https://shelly-196-eu.shelly.cloud/device/all_status', {
  method: 'POST',
  body: 'auth_key=YOUR_KEY'
});

const { data: { devices_status } } = await response.json();

// Process each device
for (const [deviceId, status] of Object.entries(devices_status)) {
  if (status['em:0']) {
    // Pro 3EM data
    const power = status['em:0'].total_act_power;
  }
  if (status['switch:0']) {
    // Switch/relay data
    const output = status['switch:0'].output;
  }
}
```

### 2. MQTT (Future Implementation)
```typescript
// Subscribe to device topics
mqttClient.subscribe('shellypro3em-abc123/status/#');

// Handle incoming messages
mqttClient.on('message', (topic, payload) => {
  const data = JSON.parse(payload);

  if (topic.endsWith('/status/em:0')) {
    // Energy meter update
    writeToInflux(data);
  }
});

// Send command
mqttClient.publish('shellypro4pm-xyz789/rpc', JSON.stringify({
  id: 1,
  method: 'Switch.Set',
  params: { id: 0, on: true }
}));
```

---

## References

- [Shelly API Documentation](https://shelly-api-docs.shelly.cloud/)
- [RPC Protocol Spec](https://shelly-api-docs.shelly.cloud/rpc-protocol/)
- [Gen2 Device API](https://shelly-api-docs.shelly.cloud/gen2/)
- [MQTT Integration](https://shelly-api-docs.shelly.cloud/mqtt/)

---

**Last Updated:** 2025-01-01
**API Version:** Gen2+ (v1.0)
