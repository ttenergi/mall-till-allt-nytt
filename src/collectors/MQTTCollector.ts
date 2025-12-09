import mqtt, { MqttClient } from 'mqtt';
import { createLogger } from '../utils/logger';
import { ShellyDeviceStatus } from '../models/Device';

const logger = createLogger('MQTTCollector');

/**
 * MQTT Collector for Shelly devices
 * Subscribes to device status topics and collects real-time data
 */
export class MQTTCollector {
  private client: MqttClient | null = null;
  private readonly brokerUrl: string;
  private readonly username?: string;
  private readonly password?: string;
  private subscriptions: Map<string, (data: any) => void> = new Map();
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 10;

  constructor() {
    this.brokerUrl = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';
    this.username = process.env.MQTT_USERNAME;
    this.password = process.env.MQTT_PASSWORD;

    logger.info(`Initialized MQTT collector for ${this.brokerUrl}`);
  }

  /**
   * Connect to MQTT broker
   */
  public async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const options: mqtt.IClientOptions = {
          clientId: `KUNDNAMN-collector-${Math.random().toString(16).slice(2, 10)}`,
          clean: true,
          reconnectPeriod: 5000,
          connectTimeout: 30000,
        };

        if (this.username && this.password) {
          options.username = this.username;
          options.password = this.password;
        }

        this.client = mqtt.connect(this.brokerUrl, options);

        this.client.on('connect', () => {
          logger.info('✅ Connected to MQTT broker');
          this.reconnectAttempts = 0;
          resolve();
        });

        this.client.on('error', (error) => {
          logger.error(`MQTT error: ${error.message}`);
          if (this.reconnectAttempts === 0) {
            reject(error);
          }
        });

        this.client.on('reconnect', () => {
          this.reconnectAttempts++;
          if (this.reconnectAttempts > this.maxReconnectAttempts) {
            logger.error('Max reconnect attempts reached');
            this.client?.end();
          } else {
            logger.info(`Reconnecting to MQTT broker (attempt ${this.reconnectAttempts})...`);
          }
        });

        this.client.on('offline', () => {
          logger.warn('MQTT client offline');
        });

        this.client.on('close', () => {
          logger.info('MQTT connection closed');
        });

        this.client.on('message', this.handleMessage.bind(this));
      } catch (error) {
        if (error instanceof Error) {
          logger.error(`Failed to connect to MQTT: ${error.message}`);
        }
        reject(error);
      }
    });
  }

  /**
   * Subscribe to Shelly device status topics
   */
  public subscribe(deviceId: string, callback: (data: ShellyDeviceStatus) => void): void {
    if (!this.client) {
      throw new Error('MQTT client not connected');
    }

    // Subscribe to all status topics for this device
    const topics = [
      `shellypro3em-${deviceId}/status/#`,
      `shellypro4pm-${deviceId}/status/#`,
      `shellyplus1pm-${deviceId}/status/#`,
      `shellypro3-${deviceId}/status/#`,
    ];

    topics.forEach((topic) => {
      this.client!.subscribe(topic, { qos: 0 }, (err) => {
        if (err) {
          logger.error(`Failed to subscribe to ${topic}: ${err.message}`);
        } else {
          logger.debug(`Subscribed to ${topic}`);
          this.subscriptions.set(topic, callback);
        }
      });
    });
  }

  /**
   * Subscribe to custom KUNDNAMN_UPPER topics
   */
  public subscribeTopic(topic: string, callback: (data: any) => void): void {
    if (!this.client) {
      throw new Error('MQTT client not connected');
    }

    this.client.subscribe(topic, { qos: 1 }, (err) => {
      if (err) {
        logger.error(`Failed to subscribe to ${topic}: ${err.message}`);
      } else {
        logger.info(`Subscribed to ${topic}`);
        this.subscriptions.set(topic, callback);
      }
    });
  }

  /**
   * Publish message to MQTT topic
   */
  public publish(topic: string, message: any, qos: 0 | 1 | 2 = 0): void {
    if (!this.client) {
      throw new Error('MQTT client not connected');
    }

    const payload = typeof message === 'string' ? message : JSON.stringify(message);

    this.client.publish(topic, payload, { qos, retain: false }, (err) => {
      if (err) {
        logger.error(`Failed to publish to ${topic}: ${err.message}`);
      } else {
        logger.debug(`Published to ${topic}`);
      }
    });
  }

  /**
   * Send RPC command to Shelly device
   */
  public async sendRPCCommand(
    deviceId: string,
    method: string,
    params: any = {}
  ): Promise<void> {
    const rpcTopic = `shellypro3em-${deviceId}/rpc`;
    const requestId = Math.floor(Math.random() * 10000);

    const rpcRequest = {
      id: requestId,
      src: 'KUNDNAMN-collector',
      method,
      params,
    };

    this.publish(rpcTopic, rpcRequest, 1);
    logger.info(`Sent RPC command ${method} to ${deviceId}`);
  }

  /**
   * Handle incoming MQTT messages
   */
  private handleMessage(topic: string, payload: Buffer): void {
    try {
      const message = payload.toString();
      let data: any;

      try {
        data = JSON.parse(message);
      } catch {
        // Not JSON, treat as string
        data = message;
      }

      logger.debug(`Received message on ${topic}`);

      // Find matching subscription callback
      for (const [subscribedTopic, callback] of this.subscriptions.entries()) {
        if (this.topicMatches(subscribedTopic, topic)) {
          callback(data);
          break;
        }
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Error handling MQTT message: ${error.message}`);
      }
    }
  }

  /**
   * Check if topic matches subscription pattern (supports wildcards)
   */
  private topicMatches(pattern: string, topic: string): boolean {
    const patternParts = pattern.split('/');
    const topicParts = topic.split('/');

    if (patternParts.length !== topicParts.length && !pattern.includes('#')) {
      return false;
    }

    for (let i = 0; i < patternParts.length; i++) {
      if (patternParts[i] === '#') {
        return true; // # matches everything after
      }
      if (patternParts[i] === '+') {
        continue; // + matches single level
      }
      if (patternParts[i] !== topicParts[i]) {
        return false;
      }
    }

    return true;
  }

  /**
   * Unsubscribe from topic
   */
  public unsubscribe(topic: string): void {
    if (!this.client) {
      return;
    }

    this.client.unsubscribe(topic, (err) => {
      if (err) {
        logger.error(`Failed to unsubscribe from ${topic}: ${err.message}`);
      } else {
        logger.info(`Unsubscribed from ${topic}`);
        this.subscriptions.delete(topic);
      }
    });
  }

  /**
   * Disconnect from MQTT broker
   */
  public async disconnect(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.client) {
        resolve();
        return;
      }

      this.client.end(false, {}, () => {
        logger.info('Disconnected from MQTT broker');
        this.client = null;
        resolve();
      });
    });
  }

  /**
   * Check if connected
   */
  public isConnected(): boolean {
    return this.client?.connected ?? false;
  }

  /**
   * Health check
   */
  public healthCheck(): boolean {
    return this.isConnected();
  }
}
