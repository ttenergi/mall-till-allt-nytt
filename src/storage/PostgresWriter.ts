import { Pool } from 'pg';
import { createLogger } from '../utils/logger';

const logger = createLogger('PostgresWriter');

export class PostgresWriter {
  private pool: Pool;

  constructor() {
    this.pool = new Pool({
      host: process.env.POSTGRES_HOST || 'postgres',
      port: parseInt(process.env.POSTGRES_PORT || '5432'),
      database: process.env.POSTGRES_DB || 'parkgatan',
      user: process.env.POSTGRES_USER || 'parkgatan',
      password: process.env.POSTGRES_PASSWORD || 'parkgatan2024secure',
    });

    logger.info('PostgreSQL connection pool initialized');
  }

  /**
   * Store hourly temperature average
   */
  async storeHourlyAverage(hour: Date, sensorName: string, avgTemp: number): Promise<void> {
    const query = `
      INSERT INTO temperature_hourly_avg (hour, sensor_name, avg_temperature)
      VALUES ($1, $2, $3)
      ON CONFLICT (hour, sensor_name)
      DO UPDATE SET avg_temperature = $3, created_at = CURRENT_TIMESTAMP
    `;

    try {
      await this.pool.query(query, [hour, sensorName, avgTemp]);
      logger.debug(`Stored hourly avg: ${sensorName} = ${avgTemp}°C at ${hour.toISOString()}`);
    } catch (error) {
      logger.error(`Failed to store hourly average: ${error}`);
      throw error;
    }
  }

  /**
   * Store daily temperature average
   */
  async storeDailyAverage(
    date: Date,
    sensorName: string,
    avgTemp: number,
    minTemp?: number,
    maxTemp?: number
  ): Promise<void> {
    const query = `
      INSERT INTO temperature_daily_avg (date, sensor_name, avg_temperature, min_temperature, max_temperature)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (date, sensor_name)
      DO UPDATE SET
        avg_temperature = $3,
        min_temperature = $4,
        max_temperature = $5,
        created_at = CURRENT_TIMESTAMP
    `;

    try {
      await this.pool.query(query, [date, sensorName, avgTemp, minTemp, maxTemp]);
      logger.debug(`Stored daily avg: ${sensorName} = ${avgTemp}°C on ${date.toISOString().slice(0,10)}`);
    } catch (error) {
      logger.error(`Failed to store daily average: ${error}`);
      throw error;
    }
  }

  /**
   * Get hourly averages for the last N hours
   */
  async getHourlyAverages(hours: number = 24): Promise<any[]> {
    const query = `
      SELECT
        hour,
        sensor_name,
        avg_temperature
      FROM temperature_hourly_avg
      WHERE hour >= NOW() - INTERVAL '${hours} hours'
      ORDER BY hour DESC, sensor_name
    `;

    try {
      const result = await this.pool.query(query);
      return result.rows;
    } catch (error) {
      logger.error(`Failed to get hourly averages: ${error}`);
      throw error;
    }
  }

  /**
   * Get daily averages for the last N days
   */
  async getDailyAverages(days: number = 7): Promise<any[]> {
    const query = `
      SELECT
        date,
        sensor_name,
        avg_temperature,
        min_temperature,
        max_temperature
      FROM temperature_daily_avg
      WHERE date >= CURRENT_DATE - INTERVAL '${days} days'
      ORDER BY date DESC, sensor_name
    `;

    try {
      const result = await this.pool.query(query);
      return result.rows;
    } catch (error) {
      logger.error(`Failed to get daily averages: ${error}`);
      throw error;
    }
  }

  /**
   * Get formatted temperature averages for API response
   */
  async getTemperatureAverages(): Promise<{ hourly: any[], daily: any[] }> {
    const [hourlyRows, dailyRows] = await Promise.all([
      this.getHourlyAverages(24),
      this.getDailyAverages(7)
    ]);

    // Transform hourly data: group by hour
    const hourlyMap = new Map<string, any>();
    for (const row of hourlyRows) {
      const hourKey = new Date(row.hour).toISOString().slice(0, 13) + ':00';
      if (!hourlyMap.has(hourKey)) {
        hourlyMap.set(hourKey, { time: hourKey });
      }
      hourlyMap.get(hourKey)[row.sensor_name] = parseFloat(row.avg_temperature);
    }

    // Transform daily data: group by date
    const dailyMap = new Map<string, any>();
    for (const row of dailyRows) {
      const dateKey = new Date(row.date).toISOString().slice(0, 10);
      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, { date: dateKey });
      }
      dailyMap.get(dateKey)[row.sensor_name] = parseFloat(row.avg_temperature);
    }

    return {
      hourly: Array.from(hourlyMap.values()).sort((a, b) => a.time.localeCompare(b.time)),
      daily: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date))
    };
  }

  /**
   * Initialize electricity prices table
   */
  async initElectricityPricesTable(): Promise<void> {
    const query = `
      CREATE TABLE IF NOT EXISTS electricity_prices (
        id SERIAL PRIMARY KEY,
        time_start TIMESTAMP NOT NULL,
        time_end TIMESTAMP NOT NULL,
        price_sek_kwh DECIMAL(10,5) NOT NULL,
        price_eur_kwh DECIMAL(10,5),
        exr DECIMAL(10,6),
        region VARCHAR(10) DEFAULT 'SE3',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(time_start, region)
      );
      CREATE INDEX IF NOT EXISTS idx_electricity_prices_time ON electricity_prices(time_start);
      CREATE INDEX IF NOT EXISTS idx_electricity_prices_region ON electricity_prices(region);
    `;

    try {
      await this.pool.query(query);
      logger.info('Electricity prices table initialized');
    } catch (error) {
      logger.error(`Failed to initialize electricity prices table: ${error}`);
      throw error;
    }
  }

  /**
   * Store electricity prices (batch insert)
   */
  async storeElectricityPrices(prices: Array<{
    time_start: string;
    time_end: string;
    SEK_per_kWh: number;
    EUR_per_kWh: number;
    EXR: number;
  }>, region: string = 'SE3'): Promise<number> {
    let insertedCount = 0;

    for (const price of prices) {
      const query = `
        INSERT INTO electricity_prices (time_start, time_end, price_sek_kwh, price_eur_kwh, exr, region)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (time_start, region)
        DO UPDATE SET
          price_sek_kwh = $3,
          price_eur_kwh = $4,
          exr = $5,
          created_at = CURRENT_TIMESTAMP
      `;

      try {
        await this.pool.query(query, [
          price.time_start,
          price.time_end,
          price.SEK_per_kWh,
          price.EUR_per_kWh,
          price.EXR,
          region
        ]);
        insertedCount++;
      } catch (error) {
        logger.error(`Failed to store electricity price: ${error}`);
      }
    }

    logger.info(`Stored ${insertedCount} electricity prices for region ${region}`);
    return insertedCount;
  }

  /**
   * Get electricity prices for today
   */
  async getTodaysPrices(region: string = 'SE3'): Promise<any[]> {
    const query = `
      SELECT
        time_start,
        time_end,
        price_sek_kwh,
        price_eur_kwh,
        exr
      FROM electricity_prices
      WHERE DATE(time_start) = CURRENT_DATE
        AND region = $1
      ORDER BY time_start ASC
    `;

    try {
      const result = await this.pool.query(query, [region]);
      return result.rows;
    } catch (error) {
      logger.error(`Failed to get today's prices: ${error}`);
      throw error;
    }
  }

  /**
   * Get current electricity price
   */
  async getCurrentPrice(region: string = 'SE3'): Promise<any | null> {
    const query = `
      SELECT
        time_start,
        time_end,
        price_sek_kwh,
        price_eur_kwh
      FROM electricity_prices
      WHERE time_start <= NOW()
        AND time_end > NOW()
        AND region = $1
      ORDER BY time_start DESC
      LIMIT 1
    `;

    try {
      const result = await this.pool.query(query, [region]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error(`Failed to get current price: ${error}`);
      throw error;
    }
  }

  /**
   * Get electricity prices for a date range
   */
  async getPricesForDateRange(startDate: string, endDate: string, region: string = 'SE3'): Promise<any[]> {
    const query = `
      SELECT
        time_start,
        time_end,
        price_sek_kwh,
        price_eur_kwh
      FROM electricity_prices
      WHERE DATE(time_start) >= $1
        AND DATE(time_start) <= $2
        AND region = $3
      ORDER BY time_start ASC
    `;

    try {
      const result = await this.pool.query(query, [startDate, endDate, region]);
      return result.rows;
    } catch (error) {
      logger.error(`Failed to get prices for date range: ${error}`);
      throw error;
    }
  }

  /**
   * Get price statistics for today
   */
  async getTodaysPriceStats(region: string = 'SE3'): Promise<{
    current: number | null;
    min: number | null;
    max: number | null;
    avg: number | null;
    minTime: string | null;
    maxTime: string | null;
  }> {
    const statsQuery = `
      SELECT
        MIN(price_sek_kwh) as min_price,
        MAX(price_sek_kwh) as max_price,
        AVG(price_sek_kwh) as avg_price
      FROM electricity_prices
      WHERE DATE(time_start) = CURRENT_DATE
        AND region = $1
    `;

    const minTimeQuery = `
      SELECT time_start FROM electricity_prices
      WHERE DATE(time_start) = CURRENT_DATE AND region = $1
      ORDER BY price_sek_kwh ASC LIMIT 1
    `;

    const maxTimeQuery = `
      SELECT time_start FROM electricity_prices
      WHERE DATE(time_start) = CURRENT_DATE AND region = $1
      ORDER BY price_sek_kwh DESC LIMIT 1
    `;

    try {
      const [statsResult, minTimeResult, maxTimeResult, currentPrice] = await Promise.all([
        this.pool.query(statsQuery, [region]),
        this.pool.query(minTimeQuery, [region]),
        this.pool.query(maxTimeQuery, [region]),
        this.getCurrentPrice(region)
      ]);

      const stats = statsResult.rows[0];
      return {
        current: currentPrice ? parseFloat(currentPrice.price_sek_kwh) : null,
        min: stats.min_price ? parseFloat(stats.min_price) : null,
        max: stats.max_price ? parseFloat(stats.max_price) : null,
        avg: stats.avg_price ? parseFloat(stats.avg_price) : null,
        minTime: minTimeResult.rows[0]?.time_start || null,
        maxTime: maxTimeResult.rows[0]?.time_start || null
      };
    } catch (error) {
      logger.error(`Failed to get today's price stats: ${error}`);
      throw error;
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Close connection pool
   */
  async close(): Promise<void> {
    await this.pool.end();
    logger.info('PostgreSQL connection pool closed');
  }
}
