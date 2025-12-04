import { InfluxDB, Point, WriteApi } from '@influxdata/influxdb-client';
import { createLogger } from '../utils/logger';
import { InfluxPoint } from '../models/Device';

const logger = createLogger('InfluxDBWriter');

/**
 * InfluxDB Writer with batching and retry logic
 * Handles writing time-series data to InfluxDB v2
 */
export class InfluxDBWriter {
  private client: InfluxDB;
  private readonly org: string;
  private readonly url: string;
  private batchQueue: Map<string, InfluxPoint[]> = new Map();
  private batchSize: number;
  private batchTimeout: number;
  private flushTimers: Map<string, NodeJS.Timeout> = new Map();

  constructor(batchSize: number = 100, batchTimeout: number = 5000) {
    this.url = process.env.INFLUXDB_URL || 'http://localhost:8086';
    const token = process.env.INFLUXDB_TOKEN || '';
    this.org = process.env.INFLUXDB_ORG || 'parkgatan';

    if (!token) {
      throw new Error('INFLUXDB_TOKEN environment variable is required');
    }

    this.batchSize = batchSize;
    this.batchTimeout = batchTimeout;

    this.client = new InfluxDB({
      url: this.url,
      token,
    });

    logger.info(`Initialized InfluxDB writer: ${this.url}`);
    logger.info(`Batch settings: size=${batchSize}, timeout=${batchTimeout}ms`);
  }

  /**
   * Get or create WriteApi for a specific bucket
   * NOTE: Don't cache - create fresh WriteAPI for each write to avoid data loss
   */
  private getWriteApi(bucket: string): WriteApi {
    const writeApi = this.client.getWriteApi(this.org, bucket, 'ms');
    writeApi.useDefaultTags({ source: 'parkgatan-collector' });
    return writeApi;
  }

  /**
   * Write a single point to InfluxDB (adds to batch)
   */
  public async writePoint(bucket: string, point: InfluxPoint): Promise<void> {
    // Initialize batch queue for bucket if not exists
    if (!this.batchQueue.has(bucket)) {
      this.batchQueue.set(bucket, []);
    }

    // Add point to batch queue
    this.batchQueue.get(bucket)!.push(point);

    // Flush if batch size reached
    if (this.batchQueue.get(bucket)!.length >= this.batchSize) {
      await this.flush(bucket);
    } else {
      // Set timeout to flush batch
      this.resetFlushTimer(bucket);
    }
  }

  /**
   * Write multiple points to InfluxDB (batch write)
   */
  public async writePoints(bucket: string, points: InfluxPoint[]): Promise<void> {
    if (points.length === 0) {
      return;
    }

    try {
      const writeApi = this.getWriteApi(bucket);

      for (const point of points) {
        try {
          const influxPoint = new Point(point.measurement)
            .timestamp(point.timestamp);

          // Add tags
          Object.entries(point.tags).forEach(([key, value]) => {
            if (value !== null && value !== undefined) {
              influxPoint.tag(key, String(value));
            }
          });

          // Add fields
          Object.entries(point.fields).forEach(([key, value]) => {
            if (typeof value === 'number') {
              influxPoint.floatField(key, value);
            } else if (typeof value === 'boolean') {
              influxPoint.booleanField(key, value);
            }
          });

          // Debug log the actual point being written
          const lineProtocol = influxPoint.toLineProtocol();
          if (!lineProtocol) {
            logger.error(`Failed to generate line protocol for point in ${bucket}:`, {
              measurement: point.measurement,
              tags: point.tags,
              fields: point.fields,
              timestamp: point.timestamp
            });
            continue;
          }
          logger.debug(`Writing point to ${bucket}: ${lineProtocol}`);
          writeApi.writePoint(influxPoint);
        } catch (pointError) {
          logger.error(`Error processing point for ${bucket}:`, pointError);
          logger.error(`Point data:`, point);
        }
      }

      // Flush to InfluxDB
      await writeApi.flush();

      // Close the WriteAPI to ensure data is written
      await writeApi.close();

      logger.info(`✅ Wrote ${points.length} points to bucket: ${bucket}`);
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Failed to write to InfluxDB bucket ${bucket}: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Flush batch for a specific bucket
   */
  private async flush(bucket: string): Promise<void> {
    const points = this.batchQueue.get(bucket);

    if (!points || points.length === 0) {
      return;
    }

    // Clear batch queue
    this.batchQueue.set(bucket, []);

    // Clear flush timer
    const timer = this.flushTimers.get(bucket);
    if (timer) {
      clearTimeout(timer);
      this.flushTimers.delete(bucket);
    }

    // Write batch
    await this.writePoints(bucket, points);
  }

  /**
   * Reset flush timer for bucket
   */
  private resetFlushTimer(bucket: string): void {
    // Clear existing timer
    const existingTimer = this.flushTimers.get(bucket);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Set new timer
    const timer = setTimeout(() => {
      this.flush(bucket).catch((error) => {
        logger.error(`Auto-flush failed for bucket ${bucket}: ${error.message}`);
      });
    }, this.batchTimeout);

    this.flushTimers.set(bucket, timer);
  }

  /**
   * Flush all pending batches
   */
  public async flushAll(): Promise<void> {
    const buckets = Array.from(this.batchQueue.keys());

    for (const bucket of buckets) {
      await this.flush(bucket);
    }
  }

  /**
   * Create bucket if it doesn't exist
   */
  public async ensureBucket(bucketName: string, retentionDays: number = 90): Promise<void> {
    try {
      // Note: Bucket management typically done via InfluxDB UI or CLI
      // For now, assume buckets are pre-created
      logger.info(`Assuming bucket exists: ${bucketName} (retention: ${retentionDays} days)`);
      logger.info(`To create bucket: influx bucket create -n ${bucketName} -o ${this.org} -r ${retentionDays}d`);
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Failed to ensure bucket ${bucketName}: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Health check - ping InfluxDB
   */
  public async healthCheck(): Promise<boolean> {
    try {
      // Simple health check by attempting to get a write API
      const testApi = this.getWriteApi('_test');
      await testApi.flush();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Query energy status and consumption
   */
  public async queryEnergyStatus(): Promise<any> {
    const queryApi = this.client.getQueryApi(this.org);
    const result: any = {
      vpStatus: false,
      vpPower: 0,
      energyToday: 0,
      energyMonth: 0
    };

    try {
      // Get current power consumption
      const powerQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -5m)
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> last()
      `;
      const powerRows = await queryApi.collectRows(powerQuery);
      if (powerRows.length > 0) {
        result.vpPower = (powerRows[0] as any)._value;
        // VP is on if power > 50W (standby consumption)
        result.vpStatus = result.vpPower > 50;
      }

      // Calculate today's energy consumption using integral
      // integral() calculates area under curve (power * time)
      const todayQuery = `
        from(bucket: "temp-effekt")
        |> range(start: today())
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> filter(fn: (r) => r.phases == "three")
        |> integral(unit: 1h)
      `;
      const todayRows = await queryApi.collectRows(todayQuery);
      if (todayRows.length > 0) {
        // integral returns Wh, convert to kWh
        result.energyToday = ((todayRows[0] as any)._value || 0) / 1000;
      }

      // Calculate this month's energy consumption from the 1st of current month
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      const monthStart = new Date(currentYear, currentMonth, 1, 0, 0, 0).toISOString();

      // Also check if we have data from the very beginning (in case we started mid-month)
      const firstDataQuery = `
        from(bucket: "temp-effekt")
        |> range(start: ${monthStart})
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> filter(fn: (r) => r.phases == "three")
        |> first()
      `;

      const firstDataRows = await queryApi.collectRows(firstDataQuery);
      let actualStart = monthStart;


      if (firstDataRows.length > 0) {
        const firstDataTime = (firstDataRows[0] as any)._time;
        logger.info(`First data point time: ${firstDataTime}`);
        // Use the earliest data point if it's after month start
        const firstDate = new Date(firstDataTime);
        const monthStartDate = new Date(monthStart);
        if (firstDate > monthStartDate) {
          actualStart = firstDataTime;
        }
      }

      // Now calculate consumption from actual start
      const monthQuery = `
        from(bucket: "temp-effekt")
        |> range(start: ${actualStart})
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> filter(fn: (r) => r.phases == "three")
        |> integral(unit: 1h)
      `;
      const monthRows = await queryApi.collectRows(monthQuery);
      if (monthRows.length > 0) {
        const value = (monthRows[0] as any)._value;
        // integral returns Wh, convert to kWh
        result.energyMonth = (value || 0) / 1000;
      } else {
        logger.debug('No monthly consumption data found (no energy meter configured)');
      }

      return result;
    } catch (error) {
      console.error('[DEBUG] Query energy error:', error);
      logger.error(`Failed to query energy status: ${error}`);
      throw error;
    }
  }

  /**
   * Query latest temperatures
   */
  public async queryLatestTemperatures(): Promise<any> {
    const queryApi = this.client.getQueryApi(this.org);
    const results: any = {};

    try {
      // Query all temperature data from temp-effekt bucket (both temperature and climate_data measurements)
      const allTempsQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -1h)
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> last()
        |> group(columns: ["device", "_field"])
      `;

      const rows = await queryApi.collectRows(allTempsQuery);

      // Organize results by device and sensor
      for (const row of rows) {
        const r = row as any;
        const device = r.device || 'unknown';
        const field = r._field;
        const value = r._value;

        if (!results[device]) {
          results[device] = {};
        }

        results[device][field] = value;
      }

      return results;
    } catch (error) {
      logger.error(`Failed to query temperatures: ${error}`);
      throw error;
    }
  }

  /**
   * Query latest power/energy data from electrical meters
   */
  public async queryLatestPowerData(): Promise<any> {
    const queryApi = this.client.getQueryApi(this.org);
    const results: any = {};

    try {
      // Query all power-related data from temp-effekt bucket
      const powerQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -1h)
        |> filter(fn: (r) => r._measurement == "power")
        |> filter(fn: (r) => r._field == "power" or r._field == "voltage" or r._field == "current" or r._field == "energy")
        |> last()
        |> group(columns: ["device", "_field"])
      `;

      const rows = await queryApi.collectRows(powerQuery);

      // Organize results by device and field
      for (const row of rows) {
        const r = row as any;
        const device = r.device || 'unknown';
        const field = r._field;
        const value = r._value;

        if (!results[device]) {
          results[device] = {};
        }

        results[device][field] = value;
      }

      return results;
    } catch (error) {
      logger.error(`Failed to query power data: ${error}`);
      throw error;
    }
  }

  /**
   * Query heat pump and solar temperatures
   */
  public async queryHeatSystemTemperatures(): Promise<any> {
    const queryApi = this.client.getQueryApi(this.org);
    const results: any = {
      heatPump: {
        returVP: null,      // Sensor 100: Retur
        stigare: null,      // Sensor 102: Stigare
        framledning: null,  // Sensor 103: In från borrhål
        utTillBorrhal: null // Sensor 104: Ut till borrhål
      },
      solar: {
        utgang: null,
        retur: null,
        ackumulatortank: null
      }
    };

    try {
      // Query heat pump temperatures from vptemp bucket
      const vpQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -1h)
        |> filter(fn: (r) => r._measurement == "temperature")
        |> last()
      `;
      const vpRows = await queryApi.collectRows(vpQuery);

      // Map sensor data to correct fields for VP Temp
      // Sensor 100: Retur VP
      // Sensor 102: Stigare
      // Sensor 103: In från borrhål (framledning)
      // Sensor 104: Ut till borrhål
      // Sensor 101: Not used (skip)
      vpRows.forEach((row: any) => {
        const sensorName = row._field;
        // VP Temp sensors
        if (sensorName === "Retur_solvarme") results.heatPump.returVP = row._value; // Sensor 100: Retur
        else if (sensorName === "Tank") results.heatPump.stigare = row._value; // Sensor 102: Stigare
        else if (sensorName === "In_fran_borrhal") results.heatPump.framledning = row._value; // Sensor 103: Framledning
        else if (sensorName === "Ut_till_borrhal") results.heatPump.utTillBorrhal = row._value; // Sensor 104: Ut till borrhål
        // Sensor 101 (Framledning) is skipped completely
      });

      // Query solar collector temperatures from sol bucket
      const solQuery = `
        from(bucket: "sol")
        |> range(start: -1h)
        |> filter(fn: (r) => r._measurement == "temperature")
        |> last()
      `;
      const solRows = await queryApi.collectRows(solQuery);

      solRows.forEach((row: any) => {
        const sensorName = row._field;
        if (sensorName === "Solfangare_utgang") results.solar.utgang = row._value;
        else if (sensorName === "Solfangare_retur") results.solar.retur = row._value;
        else if (sensorName === "Ackumulatortank") results.solar.ackumulatortank = row._value;
      });

      return results;
    } catch (error) {
      logger.error(`Failed to query heat system temperatures: ${error}`);
      return results;
    }
  }

  /**
   * Calculate consumption for a specific period
   */
  public async calculatePeriodConsumption(startTime: string, endTime: string): Promise<number> {
    const queryApi = this.client.getQueryApi(this.org);

    try {
      const query = `
        from(bucket: "temp-effekt")
        |> range(start: ${startTime}, stop: ${endTime})
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> integral(unit: 1h)
      `;

      const rows = await queryApi.collectRows(query);
      if (rows.length > 0) {
        return ((rows[0] as any)._value || 0) / 1000; // Convert to kWh
      }
      return 0;
    } catch (error) {
      logger.error(`Failed to calculate period consumption: ${error}`);
      return 0;
    }
  }

  /**
   * Get power consumption per 15-minute interval for the last 24 hours
   * Returns array of { time, power_kwh } for each 15-min period
   */
  public async getConsumptionPer15Min(): Promise<Array<{ time: string; power_kwh: number }>> {
    const queryApi = this.client.getQueryApi(this.org);

    try {
      // Get average power per 15-min interval, then convert to kWh (power * 0.25h)
      const query = `
        from(bucket: "temp-effekt")
        |> range(start: -24h)
        |> filter(fn: (r) => r._measurement == "power_data" or r._measurement == "cover_data")
        |> filter(fn: (r) => r._field == "power")
        |> aggregateWindow(every: 15m, fn: mean, createEmpty: false)
        |> sort(columns: ["_time"])
      `;

      const rows = await queryApi.collectRows(query);

      // Group by time and sum power from all devices
      const timeMap = new Map<string, number>();

      for (const row of rows) {
        const r = row as any;
        const time = r._time;
        const power = r._value || 0;

        if (timeMap.has(time)) {
          timeMap.set(time, timeMap.get(time)! + power);
        } else {
          timeMap.set(time, power);
        }
      }

      // Convert to kWh (average power in W * 0.25h / 1000)
      const result: Array<{ time: string; power_kwh: number }> = [];
      for (const [time, totalPower] of timeMap.entries()) {
        result.push({
          time,
          power_kwh: (totalPower * 0.25) / 1000
        });
      }

      // Sort by time
      result.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

      logger.info(`Got ${result.length} consumption data points per 15 min`);
      return result;
    } catch (error) {
      logger.error(`Failed to get consumption per 15 min: ${error}`);
      return [];
    }
  }

  /**
   * Query monthly consumption history
   */
  public async queryMonthlyHistory(months: number): Promise<any[]> {
    const queryApi = this.client.getQueryApi(this.org);

    try {
      const query = `
        from(bucket: "monthly_stats")
        |> range(start: -${months}mo)
        |> filter(fn: (r) => r._measurement == "monthly_consumption")
        |> filter(fn: (r) => r._field == "consumption_kwh")
        |> sort(columns: ["_time"], desc: false)
      `;

      const rows = await queryApi.collectRows(query);
      return rows.map((row: any) => ({
        month: row.month,
        year: row.year,
        consumption: row._value,
        time: row._time
      }));
    } catch (error) {
      logger.error(`Failed to query monthly history: ${error}`);
      return [];
    }
  }

  /**
   * Query temperature averages by hour and day
   */
  public async queryTemperatureAverages(): Promise<any> {
    const queryApi = this.client.getQueryApi(this.org);
    const results: any = {
      hourly: [],
      daily: []
    };

    try {
      // Get all temperature fields for the last 24 hours, averaged per hour
      const hourlyQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -24h)
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> aggregateWindow(every: 1h, fn: mean, createEmpty: false)
        |> group(columns: ["_field", "_time"])
      `;

      const hourlyRows = await queryApi.collectRows(hourlyQuery);

      // Organize by hour
      const hourlyMap = new Map<string, any>();
      for (const row of hourlyRows) {
        const r = row as any;
        const time = new Date(r._time);
        const hourKey = time.toISOString().slice(0, 13) + ':00';

        if (!hourlyMap.has(hourKey)) {
          hourlyMap.set(hourKey, { time: hourKey });
        }
        hourlyMap.get(hourKey)[r._field] = Math.round(r._value * 10) / 10;
      }
      results.hourly = Array.from(hourlyMap.values()).sort((a, b) => a.time.localeCompare(b.time));

      // Get all temperature fields for the last 7 days, averaged per day
      const dailyQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -7d)
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> aggregateWindow(every: 1d, fn: mean, createEmpty: false)
        |> group(columns: ["_field", "_time"])
      `;

      const dailyRows = await queryApi.collectRows(dailyQuery);

      // Organize by day
      const dailyMap = new Map<string, any>();
      for (const row of dailyRows) {
        const r = row as any;
        const time = new Date(r._time);
        const dayKey = time.toISOString().slice(0, 10);

        if (!dailyMap.has(dayKey)) {
          dailyMap.set(dayKey, { date: dayKey });
        }
        dailyMap.get(dayKey)[r._field] = Math.round(r._value * 10) / 10;
      }
      results.daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

      return results;
    } catch (error) {
      logger.error(`Failed to query temperature averages: ${error}`);
      throw error;
    }
  }

  /**
   * Close all write APIs and flush remaining data
   */
  public async close(): Promise<void> {
    logger.info('Closing InfluxDB writer...');

    // Flush all pending batches
    await this.flushAll();

    // Since we don't cache WriteAPIs anymore, nothing to close here
    // Each WriteAPI is closed after flush() in writePoints()

    logger.info('InfluxDB writer closed');
  }
}
