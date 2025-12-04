import { InfluxDBWriter } from '../storage/InfluxDBWriter';
import { PostgresWriter } from '../storage/PostgresWriter';
import { createLogger } from '../utils/logger';

const logger = createLogger('EnergyAveragesService');

export class EnergyAveragesService {
  private influxWriter: InfluxDBWriter;
  private postgresWriter: PostgresWriter;

  constructor(influxWriter: InfluxDBWriter, postgresWriter: PostgresWriter) {
    this.influxWriter = influxWriter;
    this.postgresWriter = postgresWriter;
  }

  /**
   * Calculate and store hourly energy averages for the last hour
   * Pulls from InfluxDB and writes to PostgreSQL
   */
  async calculateHourlyEnergyAverages(): Promise<void> {
    try {
      logger.info('Calculating hourly energy averages...');

      const queryApi = (this.influxWriter as any).client.getQueryApi(
        (this.influxWriter as any).org
      );

      // Get averages for the last complete hour
      const now = new Date();
      const currentHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0);
      const previousHour = new Date(currentHour.getTime() - 60 * 60 * 1000);

      // Query for energy meters (3EM, Plug etc) - average power
      const powerQuery = `
        from(bucket: "temp-effekt")
        |> range(start: ${previousHour.toISOString()}, stop: ${currentHour.toISOString()})
        |> filter(fn: (r) => r._measurement == "energy_meter" or r._measurement == "power_data")
        |> filter(fn: (r) => r._field == "total_power" or r._field == "power")
        |> mean()
        |> group(columns: ["device"])
      `;

      const rows = await queryApi.collectRows(powerQuery);
      const pool = (this.postgresWriter as any).pool;

      for (const row of rows) {
        const r = row as any;
        const deviceName = r.device || 'unknown';
        const avgPower = Math.round(r._value * 100) / 100;

        // Upsert to PostgreSQL
        await pool.query(`
          INSERT INTO energy_hourly_avg (hour, device_name, avg_power)
          VALUES ($1, $2, $3)
          ON CONFLICT (hour, device_name)
          DO UPDATE SET avg_power = $3, created_at = CURRENT_TIMESTAMP
        `, [previousHour, deviceName, avgPower]);
      }

      logger.info(`Stored hourly energy averages for ${rows.length} devices`);
    } catch (error) {
      logger.error(`Failed to calculate hourly energy averages: ${error}`);
    }
  }

  /**
   * Update flood sensor status in PostgreSQL
   */
  async updateFloodStatus(): Promise<void> {
    try {
      logger.info('Updating flood sensor status...');

      const queryApi = (this.influxWriter as any).client.getQueryApi(
        (this.influxWriter as any).org
      );

      // Get latest flood sensor data
      const floodQuery = `
        from(bucket: "temp-effekt")
        |> range(start: -1h)
        |> filter(fn: (r) => r._measurement == "flood_data")
        |> filter(fn: (r) => r._field == "flood_alarm" or r._field == "battery")
        |> last()
        |> group(columns: ["device"])
      `;

      const rows = await queryApi.collectRows(floodQuery);
      const pool = (this.postgresWriter as any).pool;

      // Group by device
      const deviceData: Record<string, { alarm?: boolean; battery?: number }> = {};

      for (const row of rows) {
        const r = row as any;
        const deviceName = r.device || 'unknown';

        if (!deviceData[deviceName]) {
          deviceData[deviceName] = {};
        }

        if (r._field === 'flood_alarm') {
          deviceData[deviceName].alarm = r._value === 1;
        } else if (r._field === 'battery') {
          deviceData[deviceName].battery = r._value;
        }
      }

      // Insert to PostgreSQL
      for (const [deviceName, data] of Object.entries(deviceData)) {
        if (data.alarm !== undefined) {
          await pool.query(`
            INSERT INTO flood_status (timestamp, device_name, alarm_status, battery_percent)
            VALUES ($1, $2, $3, $4)
          `, [new Date(), deviceName, data.alarm, data.battery || null]);
        }
      }

      logger.info(`Updated flood status for ${Object.keys(deviceData).length} devices`);
    } catch (error) {
      logger.error(`Failed to update flood status: ${error}`);
    }
  }

  /**
   * Get energy averages from PostgreSQL for API
   */
  async getEnergyAverages(hours: number = 24): Promise<any> {
    try {
      const pool = (this.postgresWriter as any).pool;

      const result = await pool.query(`
        SELECT hour, device_name, avg_power, total_energy
        FROM energy_hourly_avg
        WHERE hour >= NOW() - INTERVAL '${hours} hours'
        ORDER BY hour DESC, device_name
      `);

      return {
        hourly: result.rows,
        count: result.rows.length
      };
    } catch (error) {
      logger.error(`Failed to get energy averages: ${error}`);
      return { hourly: [], count: 0 };
    }
  }

  /**
   * Get flood status history from PostgreSQL
   */
  async getFloodHistory(hours: number = 24): Promise<any> {
    try {
      const pool = (this.postgresWriter as any).pool;

      const result = await pool.query(`
        SELECT timestamp, device_name, alarm_status, battery_percent
        FROM flood_status
        WHERE timestamp >= NOW() - INTERVAL '${hours} hours'
        ORDER BY timestamp DESC
      `);

      // Get current status (latest per device)
      const currentResult = await pool.query(`
        SELECT DISTINCT ON (device_name)
          device_name, alarm_status, battery_percent, timestamp
        FROM flood_status
        ORDER BY device_name, timestamp DESC
      `);

      return {
        history: result.rows,
        current: currentResult.rows,
        count: result.rows.length
      };
    } catch (error) {
      logger.error(`Failed to get flood history: ${error}`);
      return { history: [], current: [], count: 0 };
    }
  }

  /**
   * Backfill energy averages from InfluxDB
   */
  async backfillEnergyAverages(hours: number = 24): Promise<void> {
    try {
      logger.info(`Backfilling energy averages for last ${hours} hours...`);

      const queryApi = (this.influxWriter as any).client.getQueryApi(
        (this.influxWriter as any).org
      );

      const pool = (this.postgresWriter as any).pool;

      // Query hourly averages for all energy devices
      const query = `
        from(bucket: "temp-effekt")
        |> range(start: -${hours}h)
        |> filter(fn: (r) => r._measurement == "energy_meter" or r._measurement == "power_data")
        |> filter(fn: (r) => r._field == "total_power" or r._field == "power")
        |> aggregateWindow(every: 1h, fn: mean, createEmpty: false)
        |> group(columns: ["device", "_start"])
      `;

      const rows = await queryApi.collectRows(query);
      let inserted = 0;

      for (const row of rows) {
        const r = row as any;
        const deviceName = r.device || 'unknown';
        const hour = new Date(r._time);
        const avgPower = Math.round(r._value * 100) / 100;

        try {
          await pool.query(`
            INSERT INTO energy_hourly_avg (hour, device_name, avg_power)
            VALUES ($1, $2, $3)
            ON CONFLICT (hour, device_name) DO NOTHING
          `, [hour, deviceName, avgPower]);
          inserted++;
        } catch (e) {
          // Ignore duplicates
        }
      }

      logger.info(`Backfilled ${inserted} energy average records`);
    } catch (error) {
      logger.error(`Failed to backfill energy averages: ${error}`);
    }
  }
}
