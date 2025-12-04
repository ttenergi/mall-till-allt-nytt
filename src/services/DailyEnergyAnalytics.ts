import { InfluxDBWriter } from '../storage/InfluxDBWriter';
import { createLogger } from '../utils/logger';
import { InfluxPoint } from '../models/Device';

const logger = createLogger('DailyEnergyAnalytics');

interface DailyData {
  date: string;
  avgOutdoorTemp: number;
  avgIndoorTemp: number;
  totalConsumption: number;
  peakPower: number;
  avgPower: number;
  heatingHours: number;
}

/**
 * Service for daily energy analytics and simple ML predictions
 * Collects data day by day and builds patterns
 */
export class DailyEnergyAnalytics {
  private influxWriter: InfluxDBWriter;
  private dailyData: DailyData[] = [];

  constructor(influxWriter: InfluxDBWriter) {
    this.influxWriter = influxWriter;
  }

  /**
   * Initialize service and ensure bucket exists
   */
  async initialize(): Promise<void> {
    logger.info('Initializing Daily Energy Analytics...');

    // Create bucket for daily analytics
    await this.influxWriter.ensureBucket('daily_analytics', 365);

    // Load historical daily data
    await this.loadHistoricalData();

    logger.info(`Daily Analytics initialized with ${this.dailyData.length} days of history`);
  }

  /**
   * Collect and save today's data at end of day
   */
  async collectDailyData(): Promise<void> {
    try {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

      // Get today's consumption
      const consumption = await this.influxWriter.calculatePeriodConsumption(
        todayStart.toISOString(),
        todayEnd.toISOString()
      );

      // Get average temperatures for today
      const temps = await this.getAverageTemperatures(todayStart, todayEnd);

      // Get power statistics
      const powerStats = await this.getPowerStatistics(todayStart, todayEnd);

      const dailyData: DailyData = {
        date: todayStart.toISOString().split('T')[0],
        avgOutdoorTemp: temps.outdoor,
        avgIndoorTemp: temps.indoor,
        totalConsumption: consumption,
        peakPower: powerStats.peak,
        avgPower: powerStats.average,
        heatingHours: powerStats.heatingHours
      };

      // Save to InfluxDB
      await this.saveDailyData(dailyData);

      // Add to memory cache
      this.dailyData.push(dailyData);

      logger.info(`Daily data collected for ${dailyData.date}: ${consumption.toFixed(1)} kWh`);
    } catch (error) {
      logger.error(`Failed to collect daily data: ${error}`);
    }
  }

  /**
   * Get average temperatures for a period
   */
  private async getAverageTemperatures(start: Date, end: Date): Promise<{ outdoor: number; indoor: number }> {
    const queryApi = this.influxWriter['client'].getQueryApi(this.influxWriter['org']);

    try {
      // Outdoor temperature
      const outdoorQuery = `
        from(bucket: "weather")
        |> range(start: ${start.toISOString()}, stop: ${end.toISOString()})
        |> filter(fn: (r) => r.device == "shelly_blu_ute")
        |> filter(fn: (r) => r._field == "temperature")
        |> mean()
      `;

      const outdoorRows = await queryApi.collectRows(outdoorQuery);
      const outdoor = outdoorRows.length > 0 ? (outdoorRows[0] as any)._value : 0;

      // Indoor temperature
      const indoorQuery = `
        from(bucket: "innetem")
        |> range(start: ${start.toISOString()}, stop: ${end.toISOString()})
        |> filter(fn: (r) => r.device == "shelly_blu_kontor")
        |> filter(fn: (r) => r._field == "temperature")
        |> mean()
      `;

      const indoorRows = await queryApi.collectRows(indoorQuery);
      const indoor = indoorRows.length > 0 ? (indoorRows[0] as any)._value : 20;

      return { outdoor, indoor };
    } catch (error) {
      logger.error(`Failed to get temperatures: ${error}`);
      return { outdoor: 0, indoor: 20 };
    }
  }

  /**
   * Get power statistics for a period
   */
  private async getPowerStatistics(start: Date, end: Date): Promise<{
    peak: number;
    average: number;
    heatingHours: number;
  }> {
    const queryApi = this.influxWriter['client'].getQueryApi(this.influxWriter['org']);

    try {
      // Peak power
      const peakQuery = `
        from(bucket: "teknikrum")
        |> range(start: ${start.toISOString()}, stop: ${end.toISOString()})
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> filter(fn: (r) => r.phases == "three")
        |> max()
      `;

      const peakRows = await queryApi.collectRows(peakQuery);
      const peak = peakRows.length > 0 ? (peakRows[0] as any)._value : 0;

      // Average power
      const avgQuery = `
        from(bucket: "teknikrum")
        |> range(start: ${start.toISOString()}, stop: ${end.toISOString()})
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> filter(fn: (r) => r.phases == "three")
        |> mean()
      `;

      const avgRows = await queryApi.collectRows(avgQuery);
      const average = avgRows.length > 0 ? (avgRows[0] as any)._value : 0;

      // Hours with heating (power > 50W)
      const heatingQuery = `
        from(bucket: "teknikrum")
        |> range(start: ${start.toISOString()}, stop: ${end.toISOString()})
        |> filter(fn: (r) => r._measurement == "energy_meter")
        |> filter(fn: (r) => r._field == "total_power")
        |> filter(fn: (r) => r.phases == "three")
        |> filter(fn: (r) => r._value > 50)
        |> aggregateWindow(every: 1h, fn: count)
        |> count()
      `;

      const heatingRows = await queryApi.collectRows(heatingQuery);
      const heatingHours = heatingRows.length > 0 ? (heatingRows[0] as any)._value : 0;

      return { peak, average, heatingHours };
    } catch (error) {
      logger.error(`Failed to get power statistics: ${error}`);
      return { peak: 0, average: 0, heatingHours: 0 };
    }
  }

  /**
   * Save daily data to InfluxDB
   */
  private async saveDailyData(data: DailyData): Promise<void> {
    const point: InfluxPoint = {
      measurement: 'daily_energy',
      tags: {
        date: data.date,
        weekday: new Date(data.date).toLocaleDateString('sv-SE', { weekday: 'long' })
      },
      fields: {
        avg_outdoor_temp: data.avgOutdoorTemp,
        avg_indoor_temp: data.avgIndoorTemp,
        total_consumption_kwh: data.totalConsumption,
        peak_power_w: data.peakPower,
        avg_power_w: data.avgPower,
        heating_hours: data.heatingHours,
        temp_diff: data.avgIndoorTemp - data.avgOutdoorTemp
      },
      timestamp: new Date(data.date + 'T23:59:59')
    };

    await this.influxWriter.writePoints('daily_analytics', [point]);
  }

  /**
   * Load historical daily data
   */
  private async loadHistoricalData(): Promise<void> {
    const queryApi = this.influxWriter['client'].getQueryApi(this.influxWriter['org']);

    try {
      const query = `
        from(bucket: "daily_analytics")
        |> range(start: -30d)
        |> filter(fn: (r) => r._measurement == "daily_energy")
        |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")
      `;

      const rows = await queryApi.collectRows(query);

      this.dailyData = rows.map((row: any) => ({
        date: row.date || new Date(row._time).toISOString().split('T')[0],
        avgOutdoorTemp: row.avg_outdoor_temp || 0,
        avgIndoorTemp: row.avg_indoor_temp || 20,
        totalConsumption: row.total_consumption_kwh || 0,
        peakPower: row.peak_power_w || 0,
        avgPower: row.avg_power_w || 0,
        heatingHours: row.heating_hours || 0
      }));

      logger.info(`Loaded ${this.dailyData.length} days of historical data`);
    } catch (error) {
      logger.error(`Failed to load historical data: ${error}`);
    }
  }

  /**
   * Simple prediction based on similar days
   */
  predictTomorrow(currentOutdoorTemp: number): number {
    if (this.dailyData.length < 7) {
      logger.warn('Not enough historical data for prediction');
      return 0;
    }

    // Find similar days (within 2°C outdoor temp)
    const similarDays = this.dailyData.filter(day =>
      Math.abs(day.avgOutdoorTemp - currentOutdoorTemp) < 2
    );

    if (similarDays.length === 0) {
      // No similar days, use average of all days
      const avgConsumption = this.dailyData.reduce((sum, d) => sum + d.totalConsumption, 0) / this.dailyData.length;
      return avgConsumption;
    }

    // Average consumption of similar days
    const prediction = similarDays.reduce((sum, d) => sum + d.totalConsumption, 0) / similarDays.length;

    logger.info(`Prediction based on ${similarDays.length} similar days: ${prediction.toFixed(1)} kWh`);
    return prediction;
  }

  /**
   * Get analytics summary for API
   */
  async getAnalyticsSummary(): Promise<any> {
    const temps = await this.influxWriter.queryLatestTemperatures();
    const prediction = this.predictTomorrow(temps.ute || 0);

    // Calculate weekly average
    const lastWeek = this.dailyData.slice(-7);
    const weeklyAvg = lastWeek.length > 0
      ? lastWeek.reduce((sum, d) => sum + d.totalConsumption, 0) / lastWeek.length
      : 0;

    // Find best and worst days
    const sortedDays = [...this.dailyData].sort((a, b) => a.totalConsumption - b.totalConsumption);
    const bestDay = sortedDays[0];
    const worstDay = sortedDays[sortedDays.length - 1];

    return {
      prediction: {
        tomorrow: prediction.toFixed(1),
        basedOnDays: this.dailyData.length
      },
      statistics: {
        weeklyAverage: weeklyAvg.toFixed(1),
        bestDay: bestDay ? {
          date: bestDay.date,
          consumption: bestDay.totalConsumption.toFixed(1),
          outdoorTemp: bestDay.avgOutdoorTemp.toFixed(1)
        } : null,
        worstDay: worstDay ? {
          date: worstDay.date,
          consumption: worstDay.totalConsumption.toFixed(1),
          outdoorTemp: worstDay.avgOutdoorTemp.toFixed(1)
        } : null
      },
      recentDays: this.dailyData.slice(-7).map(d => ({
        date: d.date,
        consumption: d.totalConsumption.toFixed(1),
        outdoorTemp: d.avgOutdoorTemp.toFixed(1),
        indoorTemp: d.avgIndoorTemp.toFixed(1)
      }))
    };
  }
}