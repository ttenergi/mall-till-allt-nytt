# Grafana Queries for Parkgatan Data

## Available Buckets in your InfluxDB:
- `weather` - Weather data from SMHI
- `teknikrum` - Technical room sensors
- `innetem` - Indoor temperature sensors
- `iot-data` - General IoT data (default bucket)

## Sample Flux Queries

### 1. Weather Data (Temperature from SMHI Kroppefjäll-Granan)
```flux
from(bucket: "weather")
  |> range(start: -24h)
  |> filter(fn: (r) => r._measurement == "weather")
  |> filter(fn: (r) => r._field == "temperature")
```

### 2. Technical Room Temperature
```flux
from(bucket: "teknikrum")
  |> range(start: -12h)
  |> filter(fn: (r) => r._field == "temperature")
```

### 3. Indoor Temperature (Innetem)
```flux
from(bucket: "innetem")
  |> range(start: -6h)
  |> filter(fn: (r) => r._field == "temperature")
```

### 4. All Temperature Data from Multiple Buckets
```flux
union(
  tables: [
    from(bucket: "weather") |> range(start: -1h) |> filter(fn: (r) => r._field == "temperature"),
    from(bucket: "teknikrum") |> range(start: -1h) |> filter(fn: (r) => r._field == "temperature"),
    from(bucket: "innetem") |> range(start: -1h) |> filter(fn: (r) => r._field == "temperature")
  ]
)
```

### 5. Humidity Data
```flux
from(bucket: "innetem")
  |> range(start: -3h)
  |> filter(fn: (r) => r._field == "humidity")
```

### 6. Show All Available Measurements
```flux
from(bucket: "weather")
  |> range(start: -1h)
  |> group(columns: ["_measurement", "_field"])
  |> distinct(column: "_measurement")
```

### 7. Latest Values Only
```flux
from(bucket: "innetem")
  |> range(start: -1h)
  |> filter(fn: (r) => r._field == "temperature")
  |> last()
```

## Creating a Dashboard

1. Click "Add to dashboard" after running a query
2. Or go to Dashboards → New Dashboard → Add visualization
3. Use these queries in panels
4. Set refresh interval to 30s to match your collection interval

## Tips
- Your parkgatan app collects data every 30 seconds
- Weather data updates from SMHI
- Shelly devices report to teknikrum and innetem buckets
- Check the _measurement and _field values in your data first