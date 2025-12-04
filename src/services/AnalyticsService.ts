import { PostgresWriter } from '../storage/PostgresWriter';
import { createLogger } from '../utils/logger';

const logger = createLogger('AnalyticsService');

interface Recommendation {
  type: string;
  title: string;
  description: string;
  startTime?: Date;
  endTime?: Date;
  savingsKr?: number;
  priority: number;
}

interface Alert {
  type: string;
  sensorName?: string;
  message: string;
  severity: number;
}

export class AnalyticsService {
  private postgresWriter: PostgresWriter;

  constructor(postgresWriter: PostgresWriter) {
    this.postgresWriter = postgresWriter;
  }

  /**
   * Kör alla analyser och uppdatera rekommendationer
   */
  async runAnalysis(): Promise<void> {
    logger.info('Running analytics...');

    try {
      // Analysera elpriser och skapa rekommendationer
      await this.analyzeElectricityPrices();

      // Analysera temperaturer och skapa varningar
      await this.analyzeTemperatures();

      // Skapa prediktioner
      await this.createPredictions();

      logger.info('Analytics completed');
    } catch (error) {
      logger.error(`Analytics failed: ${error}`);
    }
  }

  /**
   * Analysera elpriser och hitta billigaste perioder
   */
  private async analyzeElectricityPrices(): Promise<void> {
    const pool = (this.postgresWriter as any).pool;

    // Hitta billigaste 4-timmarsperiod imorgon
    const cheapestPeriodQuery = `
      WITH hourly_avg AS (
        SELECT
          DATE(time_start) as datum,
          EXTRACT(HOUR FROM time_start)::int as timme,
          AVG(price_sek_kwh) as pris
        FROM electricity_prices
        WHERE DATE(time_start) = CURRENT_DATE + 1
        GROUP BY DATE(time_start), EXTRACT(HOUR FROM time_start)
      ),
      periods AS (
        SELECT
          timme as start_hour,
          AVG(pris) OVER (ORDER BY timme ROWS BETWEEN CURRENT ROW AND 3 FOLLOWING) as avg_price,
          COUNT(*) OVER (ORDER BY timme ROWS BETWEEN CURRENT ROW AND 3 FOLLOWING) as hours_count
        FROM hourly_avg
      )
      SELECT start_hour, avg_price
      FROM periods
      WHERE hours_count = 4
      ORDER BY avg_price ASC
      LIMIT 1
    `;

    try {
      const result = await pool.query(cheapestPeriodQuery);

      if (result.rows.length > 0) {
        const startHour = result.rows[0].start_hour;
        const avgPrice = parseFloat(result.rows[0].avg_price);
        const endHour = startHour + 4;

        // Beräkna besparing jämfört med dyraste period
        const savingsQuery = `
          WITH hourly_avg AS (
            SELECT
              EXTRACT(HOUR FROM time_start)::int as timme,
              AVG(price_sek_kwh) as pris
            FROM electricity_prices
            WHERE DATE(time_start) = CURRENT_DATE + 1
            GROUP BY EXTRACT(HOUR FROM time_start)
          )
          SELECT MAX(pris) - MIN(pris) as diff FROM hourly_avg
        `;
        const savingsResult = await pool.query(savingsQuery);
        const priceDiff = savingsResult.rows[0]?.diff || 0;

        // Antag 5 kWh förbrukning under 4 timmar (värmepump/tvätt)
        const potentialSavings = priceDiff * 5;

        await this.saveRecommendation({
          type: 'cheapest_period',
          title: `Billigast imorgon: ${startHour}:00 - ${endHour}:00`,
          description: `Snittpris ${(avgPrice * 100).toFixed(1)} öre/kWh. Kör värmepump, tvätt eller laddning då.`,
          startTime: new Date(new Date().setDate(new Date().getDate() + 1)),
          endTime: new Date(new Date().setDate(new Date().getDate() + 1)),
          savingsKr: potentialSavings,
          priority: 2
        });

        logger.info(`Cheapest period tomorrow: ${startHour}:00-${endHour}:00 at ${(avgPrice * 100).toFixed(1)} öre/kWh`);
      }

      // Jämför dagens snitt med imorgon
      const comparisonQuery = `
        SELECT
          DATE(time_start) as datum,
          AVG(price_sek_kwh) * 100 as avg_ore
        FROM electricity_prices
        WHERE DATE(time_start) IN (CURRENT_DATE, CURRENT_DATE + 1)
        GROUP BY DATE(time_start)
        ORDER BY datum
      `;

      const compResult = await pool.query(comparisonQuery);
      if (compResult.rows.length === 2) {
        const todayAvg = parseFloat(compResult.rows[0].avg_ore);
        const tomorrowAvg = parseFloat(compResult.rows[1].avg_ore);
        const diff = ((tomorrowAvg - todayAvg) / todayAvg) * 100;

        if (Math.abs(diff) > 20) {
          await this.saveRecommendation({
            type: 'price_change',
            title: diff < 0 ? '📉 Elen blir billigare imorgon!' : '📈 Elen blir dyrare imorgon!',
            description: `Imorgon: ${tomorrowAvg.toFixed(1)} öre/kWh (${diff > 0 ? '+' : ''}${diff.toFixed(0)}% jämfört med idag)`,
            priority: diff < -30 ? 3 : 2
          });
        }
      }

    } catch (error) {
      logger.error(`Failed to analyze electricity prices: ${error}`);
    }
  }

  /**
   * Analysera temperaturer och skapa varningar
   */
  private async analyzeTemperatures(): Promise<void> {
    const pool = (this.postgresWriter as any).pool;

    const query = `
      SELECT
        sensor_name,
        avg_temperature as temp
      FROM temperature_hourly_avg
      WHERE hour = (SELECT MAX(hour) FROM temperature_hourly_avg)
    `;

    try {
      const result = await pool.query(query);

      for (const row of result.rows) {
        const sensor = row.sensor_name;
        const temp = parseFloat(row.temp);

        // Lägg till varningar här
        // Exempel:
        // if (sensor === 'SensorNamn' && temp > 25) {
        //   await this.saveAlert({
        //     type: 'temperature',
        //     sensorName: sensor,
        //     message: `${sensor}: ${temp}°C - Varningsmeddelande`,
        //     severity: 2
        //   });
        // }

        // Behåll variablerna för framtida användning
        void sensor;
        void temp;
      }

      logger.info('Temperature analysis completed');
    } catch (error) {
      logger.error(`Failed to analyze temperatures: ${error}`);
    }
  }

  /**
   * Skapa prediktioner för morgondagens kostnad
   */
  private async createPredictions(): Promise<void> {
    const pool = (this.postgresWriter as any).pool;

    // Prediktion: Uppskattad elkostnad imorgon
    // Antar 50 kWh daglig förbrukning (typiskt för fastighet)
    const query = `
      SELECT
        DATE(time_start) as datum,
        AVG(price_sek_kwh) as avg_price
      FROM electricity_prices
      WHERE DATE(time_start) = CURRENT_DATE + 1
      GROUP BY DATE(time_start)
    `;

    try {
      const result = await pool.query(query);

      if (result.rows.length > 0) {
        const avgPrice = parseFloat(result.rows[0].avg_price);
        const estimatedConsumption = 50; // kWh
        const estimatedCost = avgPrice * estimatedConsumption;

        const insertQuery = `
          INSERT INTO predictions (prediction_type, target_date, predicted_value, unit, confidence)
          VALUES ('energy_cost', CURRENT_DATE + 1, $1, 'SEK', 0.75)
          ON CONFLICT (prediction_type, target_date)
          DO UPDATE SET predicted_value = $1, confidence = 0.75, created_at = CURRENT_TIMESTAMP
        `;

        await pool.query(insertQuery, [estimatedCost]);
        logger.info(`Predicted energy cost tomorrow: ${estimatedCost.toFixed(2)} SEK`);
      }
    } catch (error) {
      logger.error(`Failed to create predictions: ${error}`);
    }
  }

  /**
   * Spara rekommendation till databasen
   */
  private async saveRecommendation(rec: Recommendation): Promise<void> {
    const pool = (this.postgresWriter as any).pool;

    // Ta bort gamla av samma typ först
    await pool.query(
      'DELETE FROM recommendations WHERE recommendation_type = $1',
      [rec.type]
    );

    const query = `
      INSERT INTO recommendations (recommendation_type, title, description, start_time, end_time, potential_savings_kr, priority)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `;

    await pool.query(query, [
      rec.type,
      rec.title,
      rec.description,
      rec.startTime || null,
      rec.endTime || null,
      rec.savingsKr || null,
      rec.priority
    ]);
  }

  /**
   * Spara varning till databasen
   * Används av analyzeTemperatures() när varningar läggs till
   */
  // @ts-ignore - Metoden används när varningar läggs till i analyzeTemperatures()
  private async saveAlert(alert: Alert): Promise<void> {
    const pool = (this.postgresWriter as any).pool;

    // Kolla om samma varning redan finns (ej acknowledged)
    const existing = await pool.query(
      'SELECT id FROM alerts WHERE alert_type = $1 AND sensor_name = $2 AND acknowledged = false',
      [alert.type, alert.sensorName]
    );

    if (existing.rows.length === 0) {
      const query = `
        INSERT INTO alerts (alert_type, sensor_name, message, severity)
        VALUES ($1, $2, $3, $4)
      `;
      await pool.query(query, [alert.type, alert.sensorName, alert.message, alert.severity]);
    }
  }

  /**
   * Hämta aktiva rekommendationer
   */
  async getRecommendations(): Promise<any[]> {
    const pool = (this.postgresWriter as any).pool;
    const result = await pool.query(
      'SELECT * FROM recommendations WHERE active = true ORDER BY priority DESC, created_at DESC'
    );
    return result.rows;
  }

  /**
   * Hämta aktiva varningar
   */
  async getAlerts(): Promise<any[]> {
    const pool = (this.postgresWriter as any).pool;
    const result = await pool.query(
      'SELECT * FROM alerts WHERE acknowledged = false ORDER BY severity DESC, created_at DESC'
    );
    return result.rows;
  }

  /**
   * Hämta prediktioner
   */
  async getPredictions(): Promise<any[]> {
    const pool = (this.postgresWriter as any).pool;
    const result = await pool.query(
      'SELECT * FROM predictions WHERE target_date >= CURRENT_DATE ORDER BY target_date ASC'
    );
    return result.rows;
  }

  /**
   * Hämta sammanfattning för dashboard
   */
  async getDashboardSummary(): Promise<{
    recommendations: any[];
    alerts: any[];
    predictions: any[];
    priceComparison: {
      today: number;
      tomorrow: number;
      change: number;
    } | null;
  }> {
    const pool = (this.postgresWriter as any).pool;

    const [recommendations, alerts, predictions] = await Promise.all([
      this.getRecommendations(),
      this.getAlerts(),
      this.getPredictions()
    ]);

    // Prisjämförelse
    let priceComparison = null;
    try {
      const priceQuery = `
        SELECT
          DATE(time_start) as datum,
          AVG(price_sek_kwh) * 100 as avg_ore
        FROM electricity_prices
        WHERE DATE(time_start) IN (CURRENT_DATE, CURRENT_DATE + 1)
        GROUP BY DATE(time_start)
        ORDER BY datum
      `;
      const priceResult = await pool.query(priceQuery);

      if (priceResult.rows.length === 2) {
        const today = parseFloat(priceResult.rows[0].avg_ore);
        const tomorrow = parseFloat(priceResult.rows[1].avg_ore);
        priceComparison = {
          today: Math.round(today * 10) / 10,
          tomorrow: Math.round(tomorrow * 10) / 10,
          change: Math.round(((tomorrow - today) / today) * 100)
        };
      }
    } catch (error) {
      logger.error(`Failed to get price comparison: ${error}`);
    }

    return {
      recommendations,
      alerts,
      predictions,
      priceComparison
    };
  }
}
