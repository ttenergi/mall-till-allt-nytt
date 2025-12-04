import { PostgresWriter } from '../storage/PostgresWriter';
import { createLogger } from '../utils/logger';

const logger = createLogger('ElectricityPriceService');

interface ElectricityPrice {
  SEK_per_kWh: number;
  EUR_per_kWh: number;
  EXR: number;
  time_start: string;
  time_end: string;
}

export class ElectricityPriceService {
  private postgresWriter: PostgresWriter;
  private region: string;
  private baseUrl: string;

  constructor(postgresWriter: PostgresWriter, region: string = 'SE3') {
    this.postgresWriter = postgresWriter;
    this.region = region;
    this.baseUrl = 'https://www.elprisetjustnu.se/api/v1/prices';
  }

  /**
   * Initialize the service (create table if not exists)
   */
  async initialize(): Promise<void> {
    await this.postgresWriter.initElectricityPricesTable();
    logger.info('ElectricityPriceService initialized');
  }

  /**
   * Fetch prices from API for a specific date
   */
  async fetchPricesForDate(date: Date): Promise<ElectricityPrice[]> {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    const url = `${this.baseUrl}/${year}/${month}-${day}_${this.region}.json`;

    try {
      logger.info(`Fetching electricity prices from: ${url}`);

      const response = await fetch(url);

      if (!response.ok) {
        if (response.status === 404) {
          logger.warn(`No prices available for ${year}-${month}-${day} (404)`);
          return [];
        }
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const prices = await response.json() as ElectricityPrice[];
      logger.info(`Fetched ${prices.length} price entries for ${year}-${month}-${day}`);

      return prices;
    } catch (error) {
      logger.error(`Failed to fetch prices for ${year}-${month}-${day}: ${error}`);
      return [];
    }
  }

  /**
   * Fetch and store today's prices
   */
  async fetchAndStoreTodaysPrices(): Promise<number> {
    const today = new Date();
    const prices = await this.fetchPricesForDate(today);

    if (prices.length === 0) {
      logger.warn('No prices fetched for today');
      return 0;
    }

    return await this.postgresWriter.storeElectricityPrices(prices, this.region);
  }

  /**
   * Fetch and store tomorrow's prices (available after ~13:00)
   */
  async fetchAndStoreTomorrowsPrices(): Promise<number> {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const prices = await this.fetchPricesForDate(tomorrow);

    if (prices.length === 0) {
      logger.info('Tomorrow\'s prices not yet available');
      return 0;
    }

    return await this.postgresWriter.storeElectricityPrices(prices, this.region);
  }

  /**
   * Fetch and store prices for today and tomorrow
   */
  async fetchAndStoreAllAvailablePrices(): Promise<{ today: number; tomorrow: number }> {
    const [today, tomorrow] = await Promise.all([
      this.fetchAndStoreTodaysPrices(),
      this.fetchAndStoreTomorrowsPrices()
    ]);

    return { today, tomorrow };
  }

  /**
   * Get today's prices from database
   */
  async getTodaysPrices(): Promise<any[]> {
    return await this.postgresWriter.getTodaysPrices(this.region);
  }

  /**
   * Get current price
   */
  async getCurrentPrice(): Promise<any | null> {
    return await this.postgresWriter.getCurrentPrice(this.region);
  }

  /**
   * Get price statistics for today
   */
  async getTodaysPriceStats(): Promise<{
    current: number | null;
    min: number | null;
    max: number | null;
    avg: number | null;
    minTime: string | null;
    maxTime: string | null;
  }> {
    return await this.postgresWriter.getTodaysPriceStats(this.region);
  }

  /**
   * Get prices for date range
   */
  async getPricesForDateRange(startDate: string, endDate: string): Promise<any[]> {
    return await this.postgresWriter.getPricesForDateRange(startDate, endDate, this.region);
  }

  /**
   * Get formatted prices for API response
   */
  async getFormattedPrices(): Promise<{
    current: {
      price_sek: number | null;
      price_ore: number | null;
      time_start: string | null;
      time_end: string | null;
    };
    stats: {
      min_sek: number | null;
      max_sek: number | null;
      avg_sek: number | null;
      min_time: string | null;
      max_time: string | null;
    };
    hourly: Array<{
      time: string;
      price_sek: number;
      price_ore: number;
    }>;
  }> {
    const [currentPrice, stats, todaysPrices] = await Promise.all([
      this.getCurrentPrice(),
      this.getTodaysPriceStats(),
      this.getTodaysPrices()
    ]);

    return {
      current: {
        price_sek: currentPrice ? parseFloat(currentPrice.price_sek_kwh) : null,
        price_ore: currentPrice ? parseFloat(currentPrice.price_sek_kwh) * 100 : null,
        time_start: currentPrice?.time_start || null,
        time_end: currentPrice?.time_end || null
      },
      stats: {
        min_sek: stats.min,
        max_sek: stats.max,
        avg_sek: stats.avg,
        min_time: stats.minTime,
        max_time: stats.maxTime
      },
      hourly: todaysPrices.map(p => ({
        time: p.time_start,
        price_sek: parseFloat(p.price_sek_kwh),
        price_ore: parseFloat(p.price_sek_kwh) * 100
      }))
    };
  }
}
