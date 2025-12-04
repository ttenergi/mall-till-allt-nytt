import { readFileSync } from 'fs';
import { resolve } from 'path';
import YAML from 'yaml';
import { Config, ConfigSchema, Device } from '../models/Device';
import { logger } from '../utils/logger';

/**
 * Configuration loader with validation
 * Loads devices.yaml and validates against Zod schema
 */
export class ConfigLoader {
  private config: Config | null = null;
  private readonly configPath: string;

  constructor(configPath: string = 'config/devices.yaml') {
    this.configPath = resolve(configPath);
  }

  /**
   * Load and validate configuration from YAML file
   */
  public load(): Config {
    try {
      logger.info(`Loading configuration from ${this.configPath}`);

      // Read YAML file
      const fileContent = readFileSync(this.configPath, 'utf-8');
      const rawConfig = YAML.parse(fileContent);

      // Validate with Zod schema
      this.config = ConfigSchema.parse(rawConfig);

      logger.info(`✅ Configuration loaded successfully`);
      logger.info(`   Organization: ${this.config.organization.name}`);
      logger.info(`   Devices: ${this.config.devices.length}`);
      logger.info(`   Alarms: ${this.config.alarms.length}`);

      return this.config;
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Failed to load configuration: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Get all devices
   */
  public getDevices(): Device[] {
    if (!this.config) {
      throw new Error('Configuration not loaded. Call load() first.');
    }
    return this.config.devices;
  }

  /**
   * Get device by ID
   */
  public getDevice(deviceId: string): Device | undefined {
    return this.getDevices().find((d) => d.id === deviceId);
  }

  /**
   * Get devices by type
   */
  public getDevicesByType(type: Device['type']): Device[] {
    return this.getDevices().filter((d) => d.type === type);
  }

  /**
   * Get devices by status
   */
  public getDevicesByStatus(status: Device['status']): Device[] {
    return this.getDevices().filter((d) => d.status === status);
  }

  /**
   * Get all active devices
   */
  public getActiveDevices(): Device[] {
    return this.getDevicesByStatus('active');
  }

  /**
   * Get collection interval for device type
   */
  public getCollectionInterval(deviceType: Device['type']): number {
    if (!this.config) {
      throw new Error('Configuration not loaded');
    }

    const intervals = this.config.collection.intervals;

    switch (deviceType) {
      case 'heat_pump':
        return intervals.heat_pumps;
      case 'electrical_meter':
        return intervals.electrical_meters;
      case 'relay_controller':
        return intervals.relay_controllers;
      case 'environmental_sensor':
        return intervals.environmental;
      default:
        return 60000; // Default 60 seconds
    }
  }

  /**
   * Get batch size for InfluxDB writes
   */
  public getBatchSize(): number {
    if (!this.config) {
      throw new Error('Configuration not loaded');
    }
    return this.config.collection.batch_size;
  }

  /**
   * Get retry configuration
   */
  public getRetryConfig(): { attempts: number; delay: number } {
    if (!this.config) {
      throw new Error('Configuration not loaded');
    }
    return {
      attempts: this.config.collection.retry_attempts,
      delay: this.config.collection.retry_delay,
    };
  }

  /**
   * Get alarm configurations
   */
  public getAlarms() {
    if (!this.config) {
      throw new Error('Configuration not loaded');
    }
    return this.config.alarms;
  }

  /**
   * Get full configuration
   */
  public getConfig(): Config {
    if (!this.config) {
      throw new Error('Configuration not loaded');
    }
    return this.config;
  }

  /**
   * Reload configuration from disk
   */
  public reload(): Config {
    logger.info('Reloading configuration...');
    return this.load();
  }
}

// Singleton instance
export const configLoader = new ConfigLoader();
