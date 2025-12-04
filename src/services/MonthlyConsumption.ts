import { InfluxDBWriter } from '../storage/InfluxDBWriter';
import { logger } from '../utils/logger';

export class MonthlyConsumptionService {
  private influxWriter: InfluxDBWriter;
  private lastCheckedMonth: number;
  private lastCheckedYear: number;

  constructor(influxWriter: InfluxDBWriter) {
    this.influxWriter = influxWriter;
    const now = new Date();
    this.lastCheckedMonth = now.getMonth();
    this.lastCheckedYear = now.getFullYear();
  }

  /**
   * Check if we need to save last month's consumption
   */
  public async checkAndSaveMonthly(): Promise<void> {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // Check if we've moved to a new month
    if (currentMonth !== this.lastCheckedMonth || currentYear !== this.lastCheckedYear) {
      // Calculate last month
      let lastMonth = currentMonth - 1;
      let lastMonthYear = currentYear;

      if (lastMonth < 0) {
        lastMonth = 11;
        lastMonthYear = currentYear - 1;
      }

      // Save last month's consumption
      await this.saveMonthlyConsumption(lastMonth, lastMonthYear);

      // Update tracking
      this.lastCheckedMonth = currentMonth;
      this.lastCheckedYear = currentYear;
    }
  }

  /**
   * Save monthly consumption to database
   */
  private async saveMonthlyConsumption(month: number, year: number): Promise<void> {
    try {
      const monthNames = [
        'Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni',
        'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December'
      ];

      // Calculate consumption for the specific month
      const monthStart = new Date(year, month, 1);
      const monthEnd = new Date(year, month + 1, 0, 23, 59, 59);

      const consumption = await this.influxWriter.calculatePeriodConsumption(
        monthStart.toISOString(),
        monthEnd.toISOString()
      );

      if (consumption > 0) {
        // Write to monthly_stats bucket
        const point = {
          measurement: 'monthly_consumption',
          tags: {
            month: monthNames[month],
            year: year.toString(),
            month_number: (month + 1).toString().padStart(2, '0')
          },
          fields: {
            consumption_kwh: consumption,
            days_in_month: new Date(year, month + 1, 0).getDate(),
            average_daily: consumption / new Date(year, month + 1, 0).getDate()
          },
          timestamp: monthEnd
        };

        await this.influxWriter.writePoints('monthly_stats', [point]);

        logger.info(`Saved monthly consumption for ${monthNames[month]} ${year}: ${consumption.toFixed(1)} kWh`);
      }
    } catch (error) {
      logger.error(`Failed to save monthly consumption: ${error}`);
    }
  }

  /**
   * Get historical monthly consumption
   */
  public async getMonthlyHistory(months: number = 12): Promise<any[]> {
    try {
      const history = await this.influxWriter.queryMonthlyHistory(months);
      return history;
    } catch (error) {
      logger.error(`Failed to get monthly history: ${error}`);
      return [];
    }
  }
}