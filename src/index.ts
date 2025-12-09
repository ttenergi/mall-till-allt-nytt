import express from 'express';
import { configLoader } from './config/ConfigLoader';
import { ShellyCloudCollector } from './collectors/ShellyCloudCollector';
import { SMHICollector } from './collectors/SMHICollector';
import { DeviceDataParser } from './collectors/DeviceDataParser';
import { InfluxDBWriter } from './storage/InfluxDBWriter';
import { PostgresWriter } from './storage/PostgresWriter';
import { logger } from './utils/logger';
import authRouter from './api/auth';
import { DailyEnergyAnalytics } from './services/DailyEnergyAnalytics';
import { TemperatureAveragesService } from './services/TemperatureAveragesService';
import { ElectricityPriceService } from './services/ElectricityPriceService';
import { AnalyticsService } from './services/AnalyticsService';
import { EnergyAveragesService } from './services/EnergyAveragesService';

/**
 * KUNDNAMN_UPPER IoT Platform - Main Entry Point
 * Collects data from Shelly devices and weather data, writes to InfluxDB
 */

// Global state
let isRunning = true;
let collectionInterval: NodeJS.Timeout | null = null;
let weatherCollectionInterval: NodeJS.Timeout | null = null;

// Initialize components
const shellyCollector = new ShellyCloudCollector();
const smhiCollector = new SMHICollector();
const deviceParser = new DeviceDataParser();
let influxWriter: InfluxDBWriter;
let postgresWriter: PostgresWriter;
let dailyAnalytics: DailyEnergyAnalytics;
let temperatureAveragesService: TemperatureAveragesService;
let electricityPriceService: ElectricityPriceService;
let analyticsService: AnalyticsService;
let energyAveragesService: EnergyAveragesService;
let hourlyAveragesInterval: NodeJS.Timeout | null = null;
let electricityPriceInterval: NodeJS.Timeout | null = null;
let analyticsInterval: NodeJS.Timeout | null = null;
let energyAveragesInterval: NodeJS.Timeout | null = null;

/**
 * Main data collection loop (Shelly devices)
 */
async function collectAndStore(): Promise<void> {
  try {
    logger.info('Starting data collection cycle...');

    // Fetch all devices from Shelly Cloud (single API call)
    const allDevices = await shellyCollector.fetchAllDevices();

    // Get active non-weather devices from config
    const devices = configLoader.getActiveDevices().filter(d => d.type !== 'weather_station');

    // Parse all device data into InfluxDB points
    const pointsByBucket = deviceParser.parseAllDevices(devices, allDevices);

    // Write to InfluxDB (batched by bucket)
    for (const [bucket, points] of pointsByBucket.entries()) {
      logger.info(`Writing ${points.length} points to bucket: ${bucket}`);
      await influxWriter.writePoints(bucket, points);
    }

    logger.info(`✅ Collection cycle completed. Total points: ${Array.from(pointsByBucket.values()).reduce((sum, p) => sum + p.length, 0)}`);
  } catch (error) {
    if (error instanceof Error) {
      logger.error(`Collection cycle failed: ${error.message}`);
    }
  }
}

/**
 * Weather data collection loop (SMHI API)
 */
async function collectWeatherData(): Promise<void> {
  try {
    logger.info('Starting weather data collection...');

    // Get weather station devices from config
    const weatherDevices = configLoader.getActiveDevices().filter(d => d.type === 'weather_station');

    for (const device of weatherDevices) {
      if (!device.components.weather_station) {
        logger.warn(`Weather station ${device.name} has no weather_station component`);
        continue;
      }

      const stationId = device.components.weather_station.station_id;
      const weatherData = await smhiCollector.fetchWeatherData(stationId);

      if (weatherData) {
        const points = deviceParser.parseWeatherStation(device, weatherData);
        logger.info(`Weather station ${device.name} generated ${points.length} points`);
        if (points.length > 0) {
          logger.info(`Writing ${points.length} points to bucket: ${device.influx.bucket}`);
          await influxWriter.writePoints(device.influx.bucket, points);
        } else {
          logger.warn(`No weather points generated for ${device.name}`);
        }
      }
    }

    logger.info('✅ Weather data collection completed');
  } catch (error) {
    if (error instanceof Error) {
      logger.error(`Weather data collection failed: ${error.message}`);
    }
  }
}

/**
 * Setup collection interval based on device types
 */
function startCollectionLoop(): void {
  // Use shortest interval from config (most devices use 30s)
  const interval = parseInt(process.env.COLLECTION_INTERVAL || '30000', 10);

  logger.info(`Starting collection loop with ${interval}ms interval`);

  // Initial collection
  collectAndStore();

  // Schedule recurring collection
  collectionInterval = setInterval(() => {
    if (isRunning) {
      collectAndStore();
    }
  }, interval);
}

/**
 * Setup weather data collection interval (hourly)
 */
function startWeatherLoop(): void {
  const config = configLoader.getConfig();
  const weatherInterval = config.collection.intervals.weather;

  logger.info(`Starting weather collection loop with ${weatherInterval}ms interval`);

  // Delay initial collection by 10 seconds to avoid collision with device data
  setTimeout(() => {
    collectWeatherData();

    // Schedule recurring collection (hourly)
    weatherCollectionInterval = setInterval(() => {
      if (isRunning) {
        collectWeatherData();
      }
    }, weatherInterval);
  }, 10000);
}

/**
 * Schedule daily analytics collection at midnight
 */
function scheduleDailyAnalytics(): void {
  const runDailyCollection = async () => {
    try {
      await dailyAnalytics.collectDailyData();
      logger.info('Daily analytics collection completed');
    } catch (error) {
      logger.error(`Daily analytics collection failed: ${error}`);
    }
  };

  // Calculate time until midnight
  const now = new Date();
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);

  const timeUntilMidnight = midnight.getTime() - now.getTime();

  // Schedule first collection at midnight
  setTimeout(() => {
    runDailyCollection();

    // Then run daily at midnight
    setInterval(runDailyCollection, 24 * 60 * 60 * 1000);
  }, timeUntilMidnight);

  logger.info(`Daily analytics scheduled for midnight (in ${Math.round(timeUntilMidnight / 1000 / 60)} minutes)`);
}

/**
 * Schedule hourly temperature averages calculation
 */
function scheduleHourlyAverages(): void {
  const runHourlyCalculation = async () => {
    try {
      await temperatureAveragesService.calculateHourlyAverages();
      logger.info('Hourly temperature averages calculated');
    } catch (error) {
      logger.error(`Hourly averages calculation failed: ${error}`);
    }
  };

  // Kör direkt vid uppstart för att ha aktuell data
  runHourlyCalculation();

  // Calculate time until next full hour
  const now = new Date();
  const nextHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1, 5, 0);
  const timeUntilNextHour = nextHour.getTime() - now.getTime();

  // Schedule next calculation at 5 minutes past the next hour
  setTimeout(() => {
    runHourlyCalculation();

    // Then run every hour
    hourlyAveragesInterval = setInterval(runHourlyCalculation, 60 * 60 * 1000);
  }, timeUntilNextHour);

  logger.info(`Hourly averages scheduled (in ${Math.round(timeUntilNextHour / 1000 / 60)} minutes)`);
}

/**
 * Schedule hourly energy averages calculation (InfluxDB -> PostgreSQL)
 */
function scheduleEnergyAverages(): void {
  const runEnergyCalculation = async () => {
    try {
      await energyAveragesService.calculateHourlyEnergyAverages();
      await energyAveragesService.updateFloodStatus();
      logger.info('Hourly energy averages and flood status updated');
    } catch (error) {
      logger.error(`Energy averages calculation failed: ${error}`);
    }
  };

  // Run immediately on startup
  runEnergyCalculation();

  // Calculate time until next full hour + 10 min (after temp averages)
  const now = new Date();
  const nextHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1, 10, 0);
  const timeUntilNextHour = nextHour.getTime() - now.getTime();

  // Schedule next calculation
  setTimeout(() => {
    runEnergyCalculation();

    // Then run every hour
    energyAveragesInterval = setInterval(runEnergyCalculation, 60 * 60 * 1000);
  }, timeUntilNextHour);

  logger.info(`Energy averages scheduled (in ${Math.round(timeUntilNextHour / 1000 / 60)} minutes)`);
}

/**
 * Schedule electricity price fetching
 */
function scheduleElectricityPrices(): void {
  const fetchPrices = async () => {
    try {
      const result = await electricityPriceService.fetchAndStoreAllAvailablePrices();
      logger.info(`Electricity prices fetched: today=${result.today}, tomorrow=${result.tomorrow}`);
    } catch (error) {
      logger.error(`Electricity price fetch failed: ${error}`);
    }
  };

  // Fetch prices immediately on startup
  fetchPrices();

  // Then fetch every hour (tomorrow's prices become available around 13:00)
  electricityPriceInterval = setInterval(fetchPrices, 60 * 60 * 1000);

  logger.info('Electricity price fetching scheduled (every hour)');
}

/**
 * Schedule analytics/predictions to run periodically
 */
function scheduleAnalytics(): void {
  const runAnalytics = async () => {
    try {
      await analyticsService.runAnalysis();
      logger.info('Analytics run completed');
    } catch (error) {
      logger.error(`Analytics run failed: ${error}`);
    }
  };

  // Run analytics immediately on startup
  runAnalytics();

  // Then run every 4 hours
  analyticsInterval = setInterval(runAnalytics, 4 * 60 * 60 * 1000);

  logger.info('Analytics scheduled (every 4 hours)');
}

/**
 * Graceful shutdown
 */
async function shutdown(): Promise<void> {
  logger.info('Shutting down gracefully...');
  isRunning = false;

  if (collectionInterval) {
    clearInterval(collectionInterval);
  }

  if (weatherCollectionInterval) {
    clearInterval(weatherCollectionInterval);
  }

  if (hourlyAveragesInterval) {
    clearInterval(hourlyAveragesInterval);
  }

  if (electricityPriceInterval) {
    clearInterval(electricityPriceInterval);
  }

  if (analyticsInterval) {
    clearInterval(analyticsInterval);
  }

  if (energyAveragesInterval) {
    clearInterval(energyAveragesInterval);
  }

  // Flush remaining data
  if (influxWriter) {
    await influxWriter.close();
  }

  // Close PostgreSQL connection
  if (postgresWriter) {
    await postgresWriter.close();
  }

  logger.info('Shutdown complete');
  process.exit(0);
}

/**
 * Health check HTTP server
 */
function startHealthServer(): void {
  const app = express();
  const port = process.env.PORT || 3000;

  // Middleware för JSON body parsing
  app.use(express.json());

  // Auth API routes
  app.use('/api/auth', authRouter);

  app.get('/health', async (_req, res) => {
    try {
      const shellyHealthy = await shellyCollector.healthCheck();
      const influxHealthy = await influxWriter.healthCheck();

      if (shellyHealthy && influxHealthy) {
        res.status(200).json({
          status: 'healthy',
          shelly: 'ok',
          influxdb: 'ok',
          uptime: process.uptime(),
        });
      } else {
        res.status(503).json({
          status: 'unhealthy',
          shelly: shellyHealthy ? 'ok' : 'error',
          influxdb: influxHealthy ? 'ok' : 'error',
        });
      }
    } catch (error) {
      res.status(503).json({
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  app.get('/status', (_req, res) => {
    const config = configLoader.getConfig();
    const devices = configLoader.getActiveDevices();

    res.json({
      organization: config.organization.name,
      total_devices: config.devices.length,
      active_devices: devices.length,
      collection_interval: process.env.COLLECTION_INTERVAL || '30000',
      uptime_seconds: process.uptime(),
    });
  });

  // Temperature data endpoint
  app.get('/api/temperatures', async (_req, res) => {
    try {
      const temps = await influxWriter.queryLatestTemperatures();
      res.json(temps);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch temperatures' });
    }
  });

  // Power/Energy data endpoint for electrical meters (Shelly Plug, etc)
  app.get('/api/power', async (_req, res) => {
    try {
      const powerData = await influxWriter.queryLatestPowerData();
      res.json(powerData);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch power data' });
    }
  });

  // Heat system temperatures endpoint (heat pump & solar)
  app.get('/api/heat-systems', async (_req, res) => {
    try {
      const heatData = await influxWriter.queryHeatSystemTemperatures();
      res.json(heatData);
    } catch (error) {
      logger.error('Heat system error:', error);
      res.status(500).json({ error: 'Failed to fetch heat system data' });
    }
  });

  // Energy status endpoint
  app.get('/api/energy-status', async (_req, res) => {
    try {
      const status = await influxWriter.queryEnergyStatus();
      res.json(status);
    } catch (error) {
      logger.error('Energy status error:', error);
      res.status(500).json({ error: 'Failed to fetch energy status' });
    }
  });

  // Monthly history endpoint
  app.get('/api/monthly-history', async (_req, res) => {
    try {
      const history = await influxWriter.queryMonthlyHistory(12);
      res.json(history);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch monthly history' });
    }
  });

  // Daily analytics endpoint
  app.get('/api/daily-analytics', async (_req, res) => {
    try {
      const analytics = await dailyAnalytics.getAnalyticsSummary();
      res.json(analytics);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch daily analytics' });
    }
  });

  // Temperature averages (hourly and daily) from PostgreSQL
  app.get('/api/temperature-averages', async (_req, res) => {
    try {
      const averages = await temperatureAveragesService.getTemperatureAverages();
      res.json(averages);
    } catch (error) {
      logger.error('Temperature averages error:', error);
      res.status(500).json({ error: 'Failed to fetch temperature averages' });
    }
  });

  // Trigger backfill of temperature averages (admin endpoint)
  app.post('/api/temperature-averages/backfill', async (_req, res) => {
    try {
      await temperatureAveragesService.backfillHourlyAverages(24);
      await temperatureAveragesService.backfillDailyAverages(7);
      res.json({ success: true, message: 'Backfill completed' });
    } catch (error) {
      res.status(500).json({ error: 'Failed to backfill temperature averages' });
    }
  });

  // Hämta all historisk temperaturdata
  app.get('/api/temperature-history', async (req, res) => {
    try {
      const days = parseInt(req.query.days as string) || 7;
      const sensor = req.query.sensor as string || null;

      const pool = (postgresWriter as any).pool;

      let query = `
        SELECT hour, sensor_name, avg_temperature
        FROM temperature_hourly_avg
        WHERE hour >= NOW() - INTERVAL '${days} days'
      `;

      if (sensor) {
        query += ` AND sensor_name = $1`;
      }

      query += ` ORDER BY hour DESC, sensor_name`;

      const result = sensor
        ? await pool.query(query, [sensor])
        : await pool.query(query);

      // Hämta också lista på alla sensorer
      const sensorsResult = await pool.query(
        'SELECT DISTINCT sensor_name FROM temperature_hourly_avg ORDER BY sensor_name'
      );

      res.json({
        data: result.rows,
        sensors: sensorsResult.rows.map((r: any) => r.sensor_name),
        count: result.rows.length,
        days: days
      });
    } catch (error) {
      logger.error('Temperature history error:', error);
      res.status(500).json({ error: 'Failed to fetch temperature history' });
    }
  });

  // Electricity prices endpoint - get today's prices with stats
  app.get('/api/electricity-prices', async (_req, res) => {
    try {
      const prices = await electricityPriceService.getFormattedPrices();
      res.json(prices);
    } catch (error) {
      logger.error('Electricity prices error:', error);
      res.status(500).json({ error: 'Failed to fetch electricity prices' });
    }
  });

  // Get current electricity price
  app.get('/api/electricity-prices/current', async (_req, res) => {
    try {
      const current = await electricityPriceService.getCurrentPrice();
      if (!current) {
        res.status(404).json({ error: 'No current price available' });
        return;
      }
      res.json({
        price_sek: parseFloat(current.price_sek_kwh),
        price_ore: parseFloat(current.price_sek_kwh) * 100,
        time_start: current.time_start,
        time_end: current.time_end
      });
    } catch (error) {
      logger.error('Current price error:', error);
      res.status(500).json({ error: 'Failed to fetch current price' });
    }
  });

  // Manually refresh electricity prices
  app.post('/api/electricity-prices/refresh', async (_req, res) => {
    try {
      const result = await electricityPriceService.fetchAndStoreAllAvailablePrices();
      res.json({
        success: true,
        today: result.today,
        tomorrow: result.tomorrow
      });
    } catch (error) {
      logger.error('Price refresh error:', error);
      res.status(500).json({ error: 'Failed to refresh electricity prices' });
    }
  });

  // Electricity cost per 15 min (price x consumption = kr)
  app.get('/api/electricity-cost', async (_req, res) => {
    try {
      // Get electricity prices
      const prices = await electricityPriceService.getFormattedPrices();

      // Get consumption per 15 min from InfluxDB
      const consumption = await influxWriter.getConsumptionPer15Min();

      // Create a map of prices by time (round to 15-min intervals)
      const priceMap = new Map<string, number>();
      for (const p of prices.hourly) {
        priceMap.set(p.time, p.price_sek);
      }

      // Combine prices with consumption to calculate cost
      const costData: Array<{
        time: string;
        price_ore: number;
        consumption_kwh: number;
        cost_kr: number;
      }> = [];

      let totalCost = 0;
      let totalConsumption = 0;

      for (const c of consumption) {
        // Find matching price (same 15-min slot)
        const consumptionTime = new Date(c.time);

        // Find the price slot that matches this consumption time
        let matchedPrice = 0;
        for (const [priceTime, priceSek] of priceMap.entries()) {
          const priceStart = new Date(priceTime);
          const priceEnd = new Date(priceStart.getTime() + 15 * 60 * 1000);

          if (consumptionTime >= priceStart && consumptionTime < priceEnd) {
            matchedPrice = priceSek;
            break;
          }
        }

        const cost = c.power_kwh * matchedPrice;
        totalCost += cost;
        totalConsumption += c.power_kwh;

        costData.push({
          time: c.time,
          price_ore: matchedPrice * 100,
          consumption_kwh: c.power_kwh,
          cost_kr: cost
        });
      }

      res.json({
        intervals: costData,
        summary: {
          total_cost_kr: totalCost,
          total_consumption_kwh: totalConsumption,
          avg_price_ore: totalConsumption > 0 ? (totalCost / totalConsumption) * 100 : 0,
          period_hours: costData.length * 0.25
        }
      });
    } catch (error) {
      logger.error('Electricity cost error:', error);
      res.status(500).json({ error: 'Failed to calculate electricity cost' });
    }
  });

  // Analytics dashboard summary (recommendations, alerts, predictions)
  app.get('/api/analytics/summary', async (_req, res) => {
    try {
      const summary = await analyticsService.getDashboardSummary();
      res.json(summary);
    } catch (error) {
      logger.error('Analytics summary error:', error);
      res.status(500).json({ error: 'Failed to fetch analytics summary' });
    }
  });

  // Get active recommendations
  app.get('/api/analytics/recommendations', async (_req, res) => {
    try {
      const recommendations = await analyticsService.getRecommendations();
      res.json(recommendations);
    } catch (error) {
      logger.error('Recommendations error:', error);
      res.status(500).json({ error: 'Failed to fetch recommendations' });
    }
  });

  // Get active alerts
  app.get('/api/analytics/alerts', async (_req, res) => {
    try {
      const alerts = await analyticsService.getAlerts();
      res.json(alerts);
    } catch (error) {
      logger.error('Alerts error:', error);
      res.status(500).json({ error: 'Failed to fetch alerts' });
    }
  });

  // Get predictions
  app.get('/api/analytics/predictions', async (_req, res) => {
    try {
      const predictions = await analyticsService.getPredictions();
      res.json(predictions);
    } catch (error) {
      logger.error('Predictions error:', error);
      res.status(500).json({ error: 'Failed to fetch predictions' });
    }
  });

  // Manually trigger analytics run
  app.post('/api/analytics/run', async (_req, res) => {
    try {
      await analyticsService.runAnalysis();
      res.json({ success: true, message: 'Analytics run completed' });
    } catch (error) {
      logger.error('Analytics run error:', error);
      res.status(500).json({ error: 'Failed to run analytics' });
    }
  });

  // Live device status from Shelly Cloud (all devices with real-time data)
  app.get('/api/devices/live', async (_req, res) => {
    try {
      const allDevices = await shellyCollector.fetchAllDevices();

      // Device name mapping
      const deviceNames: Record<string, { name: string; location: string; icon: string; type: string }> = {
        '08b61fcd4e6c': { name: 'KUNDNAMN_TITLE Sval', location: 'Svalkyla', icon: '🌡️', type: 'ht' },
        'XB137192904574478': { name: 'Sval BLU', location: 'Svalkyla', icon: '🔵', type: 'blu_ht' },
        'XB137192909722213': { name: 'Ute Temp', location: 'Utomhus', icon: '🌤️', type: 'blu_ht' },
        '4855199a52cc': { name: 'Spott-tankar Park', location: 'Spott/Tankar', icon: '📟', type: 'addon' },
        '34945472bdb8': { name: 'Tankar Viessman', location: 'Värmepump', icon: '🔥', type: 'addon_1pm' },
        '441793a9cc94': { name: 'Disk', location: 'Kök', icon: '🍽️', type: 'switch' },
        '84fce63ca784': { name: 'Pump Kyla', location: 'Kylsystem', icon: '❄️', type: 'switch_pm' },
        'ecda3bc5ce98': { name: 'Fläkt Källare', location: 'Källare', icon: '💨', type: 'switch_pm' },
        'c82e180c8b38': { name: 'Avst Kyla', location: 'Kylsystem', icon: '🔧', type: 'cover' },
        'c049ef86e094': { name: 'Tankar Ventil', location: 'Tankar', icon: '🔧', type: 'cover' },
        '4c75253417ad': { name: 'Växelventil Spott', location: 'Spott System', icon: '⚙️', type: 'roller' },
        '80646f81a0f5': { name: 'Diskmaskin Plug', location: 'Kök', icon: '🔌', type: 'plug' },
        'e465b8b64a94': { name: 'Avfuktare', location: 'Källare', icon: '💧', type: 'plug' },
        '78ee4cd05d68': { name: 'VP Temp', location: 'Värmepump', icon: '🌡️', type: 'switch' },
        'e4b063f2e930': { name: 'Värmepump KWH', location: 'Värmepump', icon: '⚡', type: '3em' },
        'e4b3232d9bb4': { name: 'Avfuktare#1 Källare', location: 'Källare', icon: '💧', type: 'plug' },
        '7c2c677252c4': { name: 'Larm Fukt', location: 'Källare', icon: '🚨', type: 'flood' }
      };

      const result: any[] = [];

      for (const [deviceId, status] of Object.entries(allDevices)) {
        const deviceInfo = deviceNames[deviceId] || { name: deviceId, location: 'Okänd', icon: '❓', type: 'unknown' };
        const ds = (status as any).device_status || status;

        const device: any = {
          id: deviceId,
          name: deviceInfo.name,
          location: deviceInfo.location,
          icon: deviceInfo.icon,
          type: deviceInfo.type,
          online: (status as any).online !== false,
          values: {}
        };

        // Extract values based on device type
        if (ds['switch:0']) {
          device.values.output = ds['switch:0'].output;
          if (ds['switch:0'].apower !== undefined) device.values.power = ds['switch:0'].apower;
        }

        if (ds['cover:0']) {
          device.values.state = ds['cover:0'].state;
          if (ds['cover:0'].current_pos !== undefined) device.values.position = ds['cover:0'].current_pos;
          if (ds['cover:0'].apower !== undefined) device.values.power = ds['cover:0'].apower;
        }

        if (ds.rollers && ds.rollers[0]) {
          device.values.state = ds.rollers[0].state;
          device.values.position = ds.rollers[0].current_pos;
          if (ds.rollers[0].power !== undefined) device.values.power = ds.rollers[0].power;
        }

        if (ds.relays && ds.relays[0]) {
          device.values.output = ds.relays[0].ison;
        }
        if (ds.meters && ds.meters[0]) {
          device.values.power = ds.meters[0].power;
        }

        // H&T sensors
        if (ds['temperature:0']?.tC !== undefined) {
          device.values.temperature = ds['temperature:0'].tC;
        }
        if (ds['humidity:0']?.rh !== undefined) {
          device.values.humidity = ds['humidity:0'].rh;
        }
        if (ds.battery?.percent !== undefined) {
          device.values.battery = ds.battery.percent;
        }

        // Add-on temperature sensors (Gen2+)
        for (let i = 100; i <= 104; i++) {
          const key = `temperature:${i}`;
          if (ds[key]?.tC !== undefined) {
            device.values[`temp_${i}`] = ds[key].tC;
          }
        }

        // Gen1 external temperatures
        if (ds.ext_temperature) {
          for (let i = 0; i <= 2; i++) {
            if (ds.ext_temperature[i]?.tC !== undefined) {
              device.values[`ext_temp_${i}`] = ds.ext_temperature[i].tC;
            }
          }
        }

        // Flood sensor (water leak detection)
        if (ds.flood !== undefined) {
          device.values.flood = ds.flood;
        }
        if (ds['flood:0']?.alarm !== undefined) {
          device.values.flood = ds['flood:0'].alarm;
        }

        // 3EM (3-phase energy meter)
        if (ds.emeters && Array.isArray(ds.emeters)) {
          let totalPower = 0;
          for (let i = 0; i < ds.emeters.length; i++) {
            if (ds.emeters[i]?.power !== undefined) {
              device.values[`power_phase_${i}`] = ds.emeters[i].power;
              totalPower += ds.emeters[i].power;
            }
            if (ds.emeters[i]?.total !== undefined) {
              device.values[`energy_phase_${i}`] = ds.emeters[i].total;
            }
          }
          device.values.total_power = totalPower;
        }
        // Gen2+ EM components (3EM)
        if (ds['em:0']) {
          device.values.total_power = ds['em:0'].total_act_power;
          // Phase power
          if (ds['em:0'].a_act_power !== undefined) device.values.power_phase_0 = ds['em:0'].a_act_power;
          if (ds['em:0'].b_act_power !== undefined) device.values.power_phase_1 = ds['em:0'].b_act_power;
          if (ds['em:0'].c_act_power !== undefined) device.values.power_phase_2 = ds['em:0'].c_act_power;
          // Phase voltage
          if (ds['em:0'].a_voltage !== undefined) device.values.voltage_phase_0 = ds['em:0'].a_voltage;
          if (ds['em:0'].b_voltage !== undefined) device.values.voltage_phase_1 = ds['em:0'].b_voltage;
          if (ds['em:0'].c_voltage !== undefined) device.values.voltage_phase_2 = ds['em:0'].c_voltage;
          // Total current
          if (ds['em:0'].total_current !== undefined) device.values.total_current = ds['em:0'].total_current;
        }
        // EM data (energy totals)
        if (ds['emdata:0']) {
          device.values.total_energy = ds['emdata:0'].total_act;
        }

        // WiFi info
        if (ds.wifi?.sta_ip) {
          device.ip = ds.wifi.sta_ip;
        } else if (ds.wifi_sta?.ip) {
          device.ip = ds.wifi_sta.ip;
        }

        result.push(device);
      }

      res.json(result);
    } catch (error) {
      logger.error('Live devices error:', error);
      res.status(500).json({ error: 'Failed to fetch live device data' });
    }
  });

  // Test monthly consumption
  app.get('/api/test-month', async (_req, res) => {
    try {
      const queryApi = influxWriter['client'].getQueryApi(influxWriter['org']);
      const query = `
        from(bucket: "teknikrum")
        |> range(start: 2025-10-01T00:00:00Z)
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> filter(fn: (r) => r.phases == "three")
        |> integral(unit: 1h)
      `;
      const rows = await queryApi.collectRows(query);
      res.json({
        rows: rows.length,
        value: rows.length > 0 ? (rows[0] as any)._value : 0,
        kWh: rows.length > 0 ? (rows[0] as any)._value / 1000 : 0
      });
    } catch (error) {
      logger.error('Test month error:', error);
      res.status(500).json({ error: String(error) });
    }
  });

  app.listen(port, () => {
    logger.info(`Health check server running on port ${port}`);
  });
}

/**
 * Ensure all buckets exist
 */
async function ensureBuckets(): Promise<void> {
  const devices = configLoader.getDevices();
  const buckets = new Set(devices.map((d) => d.influx.bucket));

  logger.info(`Ensuring ${buckets.size} buckets exist...`);

  for (const bucket of buckets) {
    await influxWriter.ensureBucket(bucket);
  }
}

/**
 * Main startup function
 */
async function main(): Promise<void> {
  try {
    logger.info('=== KUNDNAMN_UPPER IoT Platform Starting ===');

    // Load configuration
    logger.info('Loading configuration...');
    configLoader.load();

    // Initialize InfluxDB writer
    const batchSize = configLoader.getBatchSize();
    const batchTimeout = configLoader.getConfig().collection.batch_timeout;
    influxWriter = new InfluxDBWriter(batchSize, batchTimeout);

    // Initialize PostgreSQL writer
    postgresWriter = new PostgresWriter();

    // Initialize daily analytics
    dailyAnalytics = new DailyEnergyAnalytics(influxWriter);
    await dailyAnalytics.initialize();

    // Initialize temperature averages service
    temperatureAveragesService = new TemperatureAveragesService(influxWriter, postgresWriter);

    // Initialize electricity price service
    electricityPriceService = new ElectricityPriceService(postgresWriter, 'SE3');
    await electricityPriceService.initialize();

    // Initialize analytics service
    analyticsService = new AnalyticsService(postgresWriter);

    // Initialize energy averages service (InfluxDB -> PostgreSQL)
    energyAveragesService = new EnergyAveragesService(influxWriter, postgresWriter);

    // Backfill historical data on startup
    logger.info('Backfilling temperature averages...');
    await temperatureAveragesService.backfillHourlyAverages(24);
    await temperatureAveragesService.backfillDailyAverages(7);

    // Backfill energy averages
    logger.info('Backfilling energy averages...');
    await energyAveragesService.backfillEnergyAverages(24);

    // Ensure buckets exist
    await ensureBuckets();

    // Start health check server
    startHealthServer();

    // Start data collection loop
    startCollectionLoop();

    // Start weather data collection loop
    startWeatherLoop();

    // Schedule daily analytics collection at midnight
    scheduleDailyAnalytics();

    // Schedule hourly temperature averages calculation
    scheduleHourlyAverages();

    // Schedule hourly energy averages calculation (InfluxDB -> PostgreSQL)
    scheduleEnergyAverages();

    // Schedule electricity price fetching
    scheduleElectricityPrices();

    // Schedule analytics/predictions
    scheduleAnalytics();

    logger.info('=== KUNDNAMN_UPPER IoT Platform Started Successfully ===');
  } catch (error) {
    if (error instanceof Error) {
      logger.error(`Failed to start: ${error.message}`);
      logger.error(error.stack);
    }
    process.exit(1);
  }
}

// Handle shutdown signals
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  logger.error(`Uncaught exception: ${error.message}`);
  logger.error(error.stack);
  shutdown();
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error(`Unhandled rejection at ${promise}: ${reason}`);
  shutdown();
});

// Start the application
main();
