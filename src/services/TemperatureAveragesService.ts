import { InfluxDBWriter } from '../storage/InfluxDBWriter';
import { PostgresWriter } from '../storage/PostgresWriter';
import { createLogger } from '../utils/logger';

const logger = createLogger('TemperatureAveragesService');

export class TemperatureAveragesService {
  private influxWriter: InfluxDBWriter;
  private postgresWriter: PostgresWriter;

  constructor(influxWriter: InfluxDBWriter, postgresWriter: PostgresWriter) {
    this.influxWriter = influxWriter;
    this.postgresWriter = postgresWriter;
  }

  /**
   * Calculate and store hourly averages for the last hour
   */
  async calculateHourlyAverages(): Promise<void> {
    try {
      logger.info('Calculating hourly temperature averages...');

      const queryApi = (this.influxWriter as any).client.getQueryApi(
        (this.influxWriter as any).org
      );

      // Get average temperatures for the last complete hour
      const now = new Date();
      const currentHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0);
      const previousHour = new Date(currentHour.getTime() - 60 * 60 * 1000);

      const query = `
        from(bucket: "temp-effekt")
        |> range(start: ${previousHour.toISOString()}, stop: ${currentHour.toISOString()})
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> mean()
        |> group(columns: ["_field"])
      `;

      const rows = await queryApi.collectRows(query);

      for (const row of rows) {
        const r = row as any;
        const sensorName = r._field;
        const avgTemp = Math.round(r._value * 10) / 10;

        await this.postgresWriter.storeHourlyAverage(previousHour, sensorName, avgTemp);
      }

      logger.info(`Stored hourly averages for ${rows.length} sensors`);
    } catch (error) {
      logger.error(`Failed to calculate hourly averages: ${error}`);
    }
  }

  /**
   * Calculate and store daily averages for yesterday
   */
  async calculateDailyAverages(): Promise<void> {
    try {
      logger.info('Calculating daily temperature averages...');

      const queryApi = (this.influxWriter as any).client.getQueryApi(
        (this.influxWriter as any).org
      );

      // Get averages for yesterday
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);

      // Query for mean, min, and max
      const meanQuery = `
        from(bucket: "temp-effekt")
        |> range(start: ${yesterday.toISOString()}, stop: ${today.toISOString()})
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> mean()
        |> group(columns: ["_field"])
      `;

      const minQuery = `
        from(bucket: "temp-effekt")
        |> range(start: ${yesterday.toISOString()}, stop: ${today.toISOString()})
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> min()
        |> group(columns: ["_field"])
      `;

      const maxQuery = `
        from(bucket: "temp-effekt")
        |> range(start: ${yesterday.toISOString()}, stop: ${today.toISOString()})
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> max()
        |> group(columns: ["_field"])
      `;

      const [meanRows, minRows, maxRows] = await Promise.all([
        queryApi.collectRows(meanQuery),
        queryApi.collectRows(minQuery),
        queryApi.collectRows(maxQuery)
      ]);

      // Create maps for min/max values
      const minMap = new Map<string, number>();
      const maxMap = new Map<string, number>();

      for (const row of minRows as any[]) {
        minMap.set(row._field, Math.round(row._value * 10) / 10);
      }

      for (const row of maxRows as any[]) {
        maxMap.set(row._field, Math.round(row._value * 10) / 10);
      }

      // Store daily averages
      for (const row of meanRows) {
        const r = row as any;
        const sensorName = r._field;
        const avgTemp = Math.round(r._value * 10) / 10;
        const minTemp = minMap.get(sensorName);
        const maxTemp = maxMap.get(sensorName);

        await this.postgresWriter.storeDailyAverage(yesterday, sensorName, avgTemp, minTemp, maxTemp);
      }

      logger.info(`Stored daily averages for ${meanRows.length} sensors`);
    } catch (error) {
      logger.error(`Failed to calculate daily averages: ${error}`);
    }
  }

  /**
   * Backfill historical hourly averages
   */
  async backfillHourlyAverages(hours: number = 24): Promise<void> {
    try {
      logger.info(`Backfilling ${hours} hours of hourly averages...`);

      const queryApi = (this.influxWriter as any).client.getQueryApi(
        (this.influxWriter as any).org
      );

      const query = `
        from(bucket: "temp-effekt")
        |> range(start: -${hours}h)
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> aggregateWindow(every: 1h, fn: mean, createEmpty: false)
        |> group(columns: ["_field", "_time"])
      `;

      const rows = await queryApi.collectRows(query);

      for (const row of rows) {
        const r = row as any;
        const hour = new Date(r._time);
        // Round down to the hour
        hour.setMinutes(0, 0, 0);
        const sensorName = r._field;
        const avgTemp = Math.round(r._value * 10) / 10;

        await this.postgresWriter.storeHourlyAverage(hour, sensorName, avgTemp);
      }

      logger.info(`Backfilled hourly averages: ${rows.length} records`);
    } catch (error) {
      logger.error(`Failed to backfill hourly averages: ${error}`);
    }
  }

  /**
   * Backfill historical daily averages
   */
  async backfillDailyAverages(days: number = 7): Promise<void> {
    try {
      logger.info(`Backfilling ${days} days of daily averages with min/max...`);

      const queryApi = (this.influxWriter as any).client.getQueryApi(
        (this.influxWriter as any).org
      );

      // Query for mean
      const meanQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -${days}d)
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> aggregateWindow(every: 1d, fn: mean, createEmpty: false)
        |> group(columns: ["_field", "_time"])
      `;

      // Query for min
      const minQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -${days}d)
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> aggregateWindow(every: 1d, fn: min, createEmpty: false)
        |> group(columns: ["_field", "_time"])
      `;

      // Query for max
      const maxQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -${days}d)
        |> filter(fn: (r) => r._measurement == "temperature" or r._measurement == "climate_data")
        |> filter(fn: (r) => r._field != "humidity" and r._field != "online")
        |> aggregateWindow(every: 1d, fn: max, createEmpty: false)
        |> group(columns: ["_field", "_time"])
      `;

      const [meanRows, minRows, maxRows] = await Promise.all([
        queryApi.collectRows(meanQuery),
        queryApi.collectRows(minQuery),
        queryApi.collectRows(maxQuery)
      ]);

      // Create maps for min/max values keyed by "date|sensor"
      const minMap = new Map<string, number>();
      const maxMap = new Map<string, number>();

      for (const row of minRows as any[]) {
        const date = new Date(row._time);
        date.setHours(0, 0, 0, 0);
        const key = `${date.toISOString()}|${row._field}`;
        minMap.set(key, Math.round(row._value * 10) / 10);
      }

      for (const row of maxRows as any[]) {
        const date = new Date(row._time);
        date.setHours(0, 0, 0, 0);
        const key = `${date.toISOString()}|${row._field}`;
        maxMap.set(key, Math.round(row._value * 10) / 10);
      }

      for (const row of meanRows) {
        const r = row as any;
        const date = new Date(r._time);
        date.setHours(0, 0, 0, 0);
        const sensorName = r._field;
        const avgTemp = Math.round(r._value * 10) / 10;
        const key = `${date.toISOString()}|${sensorName}`;
        const minTemp = minMap.get(key);
        const maxTemp = maxMap.get(key);

        await this.postgresWriter.storeDailyAverage(date, sensorName, avgTemp, minTemp, maxTemp);
      }

      logger.info(`Backfilled daily averages: ${meanRows.length} records with min/max`);
    } catch (error) {
      logger.error(`Failed to backfill daily averages: ${error}`);
    }
  }

  /**
   * Get temperature averages from PostgreSQL
   */
  async getTemperatureAverages(): Promise<{ hourly: any[], daily: any[] }> {
    return this.postgresWriter.getTemperatureAverages();
  }
}
