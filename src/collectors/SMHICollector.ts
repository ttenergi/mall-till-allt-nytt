import axios from 'axios';
import { createLogger } from '../utils/logger';

const logger = createLogger('SMHICollector');

/**
 * SMHI Open Data API Collector
 * Fetches weather data from Swedish Meteorological and Hydrological Institute
 *
 * API Documentation: https://opendata.smhi.se/apidocs/metobs/
 *
 * Available parameters:
 * - 1: Air temperature (°C)
 * - 6: Relative humidity (%)
 * - 4: Wind speed (m/s)
 * - 3: Wind direction (degrees)
 * - 7: Precipitation intensity (mm/h)
 * - 9: Air pressure (hPa)
 */

export interface SMHIStation {
  key: string;
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  height: number;
}

export interface SMHIDataPoint {
  date: number; // Unix timestamp in milliseconds
  value: number;
  quality: string; // 'G' = good, 'Y' = suspect, 'R' = bad
}

export interface SMHIParameter {
  key: string;
  name: string;
  unit: string;
}

export interface SMHIResponse {
  station: SMHIStation;
  parameter: SMHIParameter;
  period: {
    key: string;
    from: number;
    to: number;
  };
  value: SMHIDataPoint[];
}

export interface WeatherData {
  station_id: number;
  station_name: string;
  latitude: number;
  longitude: number;
  height: number;
  temperature?: number;
  humidity?: number;
  wind_speed?: number;
  wind_direction?: number;
  precipitation?: number;
  air_pressure?: number;
  cloud_cover?: number;  // Total cloud cover in percent
  visibility?: number;    // Visibility in meters
  weather_code?: number;  // Weather condition code
  snow_depth?: number;    // Snow depth in meters
  timestamp: Date;
}

export class SMHICollector {
  private baseUrl = 'https://opendata-download-metobs.smhi.se/api/version/1.0';

  /**
   * SMHI parameter IDs
   */
  private parameters = {
    temperature: 1,
    humidity: 6,
    wind_speed: 4,
    wind_direction: 3,
    precipitation: 7,
    air_pressure: 9,
    cloud_cover: 16,    // Total molnmängd (Total cloud cover) in percent
    visibility: 12,     // Sikt (Visibility) in meters
    weather_code: 13,   // Rådande väder (Current weather) code
    snow_depth: 8,      // Snödjup (Snow depth) in meters
  };

  /**
   * Fetch latest data for a specific parameter from a station
   */
  private async fetchParameter(
    stationId: number,
    parameterId: number
  ): Promise<SMHIResponse | null> {
    try {
      const url = `${this.baseUrl}/parameter/${parameterId}/station/${stationId}/period/latest-hour/data.json`;
      const response = await axios.get<SMHIResponse>(url, {
        timeout: 10000,
      });

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 404) {
          logger.debug(`Parameter ${parameterId} not available for station ${stationId}`);
          return null;
        }
        logger.error(`SMHI API error for parameter ${parameterId}: ${error.message}`);
      }
      return null;
    }
  }

  /**
   * Fetch complete weather data from a station
   * Fetches multiple parameters in parallel
   */
  public async fetchWeatherData(stationId: number): Promise<WeatherData | null> {
    try {
      logger.debug(`Fetching weather data from SMHI station ${stationId}`);

      // Fetch all parameters in parallel
      const results = await Promise.all([
        this.fetchParameter(stationId, this.parameters.temperature),
        this.fetchParameter(stationId, this.parameters.humidity),
        this.fetchParameter(stationId, this.parameters.wind_speed),
        this.fetchParameter(stationId, this.parameters.wind_direction),
        this.fetchParameter(stationId, this.parameters.precipitation),
        this.fetchParameter(stationId, this.parameters.air_pressure),
        this.fetchParameter(stationId, this.parameters.cloud_cover),
        this.fetchParameter(stationId, this.parameters.visibility),
        this.fetchParameter(stationId, this.parameters.weather_code),
        this.fetchParameter(stationId, this.parameters.snow_depth),
      ]);

      const [tempData, humData, windSpeedData, windDirData, precipData, pressureData,
             cloudData, visibilityData, weatherCodeData, snowData] = results;

      // If we don't have at least temperature data, fail
      if (!tempData || tempData.value.length === 0) {
        logger.warn(`No temperature data available from station ${stationId}`);
        return null;
      }

      // Extract latest values (quality 'G' or 'Y' only)
      const getLatestValue = (data: SMHIResponse | null): number | undefined => {
        if (!data || data.value.length === 0) return undefined;
        const validValues = data.value.filter(v => v.quality === 'G' || v.quality === 'Y');
        if (validValues.length === 0) return undefined;
        // Convert string to number
        const val = validValues[0].value;
        return typeof val === 'string' ? parseFloat(val) : val;
      };

      const weatherData: WeatherData = {
        station_id: parseInt(tempData.station.key),
        station_name: tempData.station.name,
        latitude: tempData.station.latitude,
        longitude: tempData.station.longitude,
        height: tempData.station.height,
        temperature: getLatestValue(tempData),
        humidity: getLatestValue(humData),
        wind_speed: getLatestValue(windSpeedData),
        wind_direction: getLatestValue(windDirData),
        precipitation: getLatestValue(precipData),
        air_pressure: getLatestValue(pressureData),
        cloud_cover: getLatestValue(cloudData),
        visibility: getLatestValue(visibilityData),
        weather_code: getLatestValue(weatherCodeData),
        snow_depth: getLatestValue(snowData),
        timestamp: new Date(), // Use current time instead of SMHI timestamp
      };

      logger.info(
        `✅ Fetched weather data from ${weatherData.station_name}: ${weatherData.temperature}°C, ` +
        `Cloud: ${weatherData.cloud_cover ?? 'N/A'}%, Visibility: ${weatherData.visibility ?? 'N/A'}m`
      );

      return weatherData;
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Failed to fetch weather data: ${error.message}`);
      }
      return null;
    }
  }

  /**
   * Find nearest active station to given coordinates
   * Note: This requires fetching the station list, which is heavy.
   * Better to configure station ID directly in devices.yaml
   */
  public async findNearestStation(
    lat: number,
    lon: number
  ): Promise<SMHIStation | null> {
    try {
      const url = `${this.baseUrl}/parameter/1.json`; // Use temperature parameter to get station list
      const response = await axios.get(url, { timeout: 10000 });

      const stations = response.data.station
        .filter((s: any) => s.active)
        .map((s: any) => ({
          id: s.key,
          name: s.name,
          latitude: s.latitude,
          longitude: s.longitude,
          height: s.height,
          distance: Math.sqrt(
            Math.pow(s.latitude - lat, 2) + Math.pow(s.longitude - lon, 2)
          ),
        }))
        .sort((a: any, b: any) => a.distance - b.distance);

      if (stations.length === 0) {
        logger.warn('No active SMHI stations found');
        return null;
      }

      const nearest = stations[0];
      logger.info(
        `Found nearest station: ${nearest.name} (ID: ${nearest.id}) at ${nearest.distance.toFixed(2)}° distance`
      );

      return nearest;
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Failed to find nearest station: ${error.message}`);
      }
      return null;
    }
  }
}
