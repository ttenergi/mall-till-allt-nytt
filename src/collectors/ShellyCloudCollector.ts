import axios, { AxiosInstance } from 'axios';
import { createLogger } from '../utils/logger';
import { ShellyDeviceStatus } from '../models/Device';

const logger = createLogger('ShellyCloudCollector');

/**
 * Shelly Cloud API Collector
 * Fetches device data from Shelly Cloud API in a single call
 */
export class ShellyCloudCollector {
  private readonly authKey: string;
  private readonly serverUrl: string;
  private readonly client: AxiosInstance;

  constructor() {
    this.authKey = process.env.SHELLY_CLOUD_AUTH_KEY || '';
    this.serverUrl = process.env.SHELLY_CLOUD_SERVER || 'https://shelly-196-eu.shelly.cloud';

    if (!this.authKey) {
      throw new Error('SHELLY_CLOUD_AUTH_KEY environment variable is required');
    }

    this.client = axios.create({
      baseURL: this.serverUrl,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    logger.info(`Initialized Shelly Cloud collector for ${this.serverUrl}`);
  }

  /**
   * Fetch all device statuses in a single API call
   * This is efficient for polling multiple devices
   */
  public async fetchAllDevices(): Promise<Record<string, ShellyDeviceStatus>> {
    try {
      logger.debug('Fetching all device statuses from Shelly Cloud...');

      // Use URLSearchParams to ensure proper form-urlencoded format
      const params = new URLSearchParams();
      params.append('auth_key', this.authKey);

      const response = await this.client.post('/device/all_status', params.toString());

      if (!response.data.isok) {
        throw new Error(`Shelly API error: ${response.data.error || 'Unknown error'}`);
      }

      const devices = response.data.data?.devices_status || {};
      const deviceCount = Object.keys(devices).length;

      logger.info(`✅ Fetched ${deviceCount} devices from Shelly Cloud`);

      return devices;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        logger.error(`Failed to fetch Shelly devices: ${error.message}`);
        if (error.response) {
          logger.error(`Response status: ${error.response.status}`);
          logger.error(`Response data: ${JSON.stringify(error.response.data)}`);
        }
      } else if (error instanceof Error) {
        logger.error(`Unexpected error: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Fetch single device status by ID
   * Use this for targeted queries or debugging
   */
  public async fetchDevice(deviceId: string): Promise<ShellyDeviceStatus | null> {
    try {
      logger.debug(`Fetching device ${deviceId}...`);

      // Use URLSearchParams to ensure proper form-urlencoded format
      const params = new URLSearchParams();
      params.append('auth_key', this.authKey);
      params.append('id', deviceId);

      const response = await this.client.post('/device/status', params.toString());

      if (!response.data.isok) {
        logger.warn(`Device ${deviceId} not found or error: ${response.data.error}`);
        return null;
      }

      logger.debug(`✅ Fetched device ${deviceId}`);
      return response.data.data;
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Failed to fetch device ${deviceId}: ${error.message}`);
      }
      return null;
    }
  }

  /**
   * Check if device is online
   */
  public isDeviceOnline(deviceStatus: ShellyDeviceStatus): boolean {
    return deviceStatus.online === true;
  }

  /**
   * Extract device component by type
   */
  public getDeviceComponent(
    deviceStatus: ShellyDeviceStatus,
    componentType: 'em:0' | 'switch:0' | 'switch:1' | 'switch:2' | 'switch:3'
  ) {
    return deviceStatus[componentType];
  }

  /**
   * Extract temperature sensor data
   */
  public getTemperatureSensor(deviceStatus: ShellyDeviceStatus, sensorId: string) {
    const key = `temperature:${sensorId}` as keyof ShellyDeviceStatus;
    return deviceStatus[key];
  }

  /**
   * Get all temperature sensors from device
   */
  public getAllTemperatureSensors(deviceStatus: ShellyDeviceStatus): Record<string, { tC: number }> {
    const sensors: Record<string, { tC: number }> = {};

    Object.keys(deviceStatus).forEach((key) => {
      if (key.startsWith('temperature:')) {
        const sensorId = key.replace('temperature:', '');
        const sensorData = deviceStatus[key as keyof ShellyDeviceStatus];
        if (sensorData && typeof sensorData === 'object' && 'tC' in sensorData) {
          sensors[sensorId] = sensorData as { tC: number };
        }
      }
    });

    return sensors;
  }

  /**
   * Health check - ping Shelly Cloud
   */
  public async healthCheck(): Promise<boolean> {
    try {
      const params = new URLSearchParams();
      params.append('auth_key', this.authKey);

      const response = await this.client.post('/device/all_status', params.toString());
      return response.data.isok === true;
    } catch {
      return false;
    }
  }
}
