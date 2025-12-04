import { EnergyPredictionModel } from '../ml/EnergyPredictionModel';
import { InfluxDBWriter } from '../storage/InfluxDBWriter';
import { createLogger } from '../utils/logger';
import { InfluxPoint } from '../models/Device';

const logger = createLogger('EnergyPredictionService');

/**
 * Service that manages ML predictions and stores them in InfluxDB
 */
export class EnergyPredictionService {
  private model: EnergyPredictionModel;
  private influxWriter: InfluxDBWriter;
  private predictionInterval: NodeJS.Timeout | null = null;
  private retrainInterval: NodeJS.Timeout | null = null;

  constructor(influxWriter: InfluxDBWriter) {
    this.influxWriter = influxWriter;
    this.model = new EnergyPredictionModel();
  }

  /**
   * Initialize the service and start prediction cycles
   */
  async initialize(): Promise<void> {
    try {
      logger.info('Initializing Energy Prediction Service...');

      // Ensure ML predictions bucket exists
      await this.influxWriter.ensureBucket('ml_predictions', 365);

      // Initial training (if no model exists)
      await this.trainModelIfNeeded();

      // Start hourly predictions
      this.startPredictionCycle();

      // Schedule daily retraining at 2 AM
      this.scheduleRetraining();

      logger.info('Energy Prediction Service initialized successfully');
    } catch (error) {
      logger.error(`Failed to initialize prediction service: ${error}`);
    }
  }

  /**
   * Train model if it doesn't exist or is outdated
   */
  private async trainModelIfNeeded(): Promise<void> {
    try {
      // Always retrain on startup to get fresh model
      await this.model.retrain();
    } catch (error) {
      logger.error(`Initial training failed: ${error}`);
    }
  }

  /**
   * Start hourly prediction cycle
   */
  private startPredictionCycle(): void {
    // Run predictions every hour
    const runPredictions = async () => {
      try {
        await this.generateAndStorePredictions();
      } catch (error) {
        logger.error(`Prediction cycle failed: ${error}`);
      }
    };

    // Initial prediction
    runPredictions();

    // Schedule hourly predictions
    this.predictionInterval = setInterval(runPredictions, 60 * 60 * 1000); // Every hour
  }

  /**
   * Generate predictions and store them in InfluxDB
   */
  private async generateAndStorePredictions(): Promise<void> {
    try {
      // Get current temperatures
      const temps = await this.influxWriter.queryLatestTemperatures();

      if (!temps.ute || !temps.kontor) {
        logger.warn('Missing temperature data for predictions');
        return;
      }

      // Generate 24-hour predictions
      const predictions = await this.model.predictNext24Hours(temps.ute, temps.kontor);

      // Get current actual power for comparison
      const currentEnergy = await this.influxWriter.queryEnergyStatus();

      // Store predictions in InfluxDB
      const points: InfluxPoint[] = [];
      const now = new Date();

      // Store current prediction vs actual
      points.push({
        measurement: 'energy_prediction',
        tags: {
          type: 'current',
          model_version: '1.0'
        },
        fields: {
          predicted_power: this.model.predict({
            outdoorTemp: temps.ute,
            indoorTemp: temps.kontor,
            hour: now.getHours(),
            dayOfWeek: now.getDay(),
            month: now.getMonth() + 1
          }),
          actual_power: currentEnergy.vpPower,
          outdoor_temp: temps.ute,
          indoor_temp: temps.kontor,
          temp_diff: temps.kontor - temps.ute
        },
        timestamp: now
      });

      // Store 24-hour forecast
      predictions.forEach((pred, index) => {
        const futureTime = new Date(now.getTime() + (index + 1) * 60 * 60 * 1000);
        points.push({
          measurement: 'energy_forecast',
          tags: {
            type: '24h_forecast',
            hours_ahead: (index + 1).toString()
          },
          fields: {
            predicted_power: pred.predicted,
            outdoor_temp: temps.ute, // Simplified - in reality would need weather forecast
            indoor_temp: temps.kontor
          },
          timestamp: futureTime
        });
      });

      // Calculate and store model accuracy
      const accuracy = await this.model.calculateAccuracy();
      points.push({
        measurement: 'model_performance',
        tags: {
          model_version: '1.0'
        },
        fields: {
          mae: accuracy.mae,
          mape: accuracy.mape,
          training_samples: 0 // Will be updated during retrain
        },
        timestamp: now
      });

      // Write all points to InfluxDB
      await this.influxWriter.writePoints('ml_predictions', points);

      logger.info(`Stored ${points.length} prediction points`);

      // Calculate daily predicted consumption
      const dailyPredicted = predictions.reduce((sum, p) => sum + p.predicted, 0) / 1000; // Convert to kWh
      logger.info(`Predicted consumption for next 24h: ${dailyPredicted.toFixed(1)} kWh`);

    } catch (error) {
      logger.error(`Failed to generate predictions: ${error}`);
    }
  }

  /**
   * Schedule daily model retraining
   */
  private scheduleRetraining(): void {
    const retrainModel = async () => {
      try {
        logger.info('Starting scheduled model retraining...');
        await this.model.retrain();
        logger.info('Model retraining completed');
      } catch (error) {
        logger.error(`Retraining failed: ${error}`);
      }
    };

    // Calculate time until 2 AM
    const now = new Date();
    const nextRetrain = new Date();
    nextRetrain.setHours(2, 0, 0, 0);

    if (nextRetrain <= now) {
      nextRetrain.setDate(nextRetrain.getDate() + 1);
    }

    const timeUntilRetrain = nextRetrain.getTime() - now.getTime();

    // Schedule first retrain
    setTimeout(() => {
      retrainModel();

      // Then retrain daily
      this.retrainInterval = setInterval(retrainModel, 24 * 60 * 60 * 1000);
    }, timeUntilRetrain);

    logger.info(`Next model retraining scheduled at ${nextRetrain.toLocaleString()}`);
  }

  /**
   * Get latest predictions for API
   */
  async getLatestPredictions(): Promise<any> {
    try {
      // Get current temps
      const temps = await this.influxWriter.queryLatestTemperatures();

      if (!temps.ute || !temps.kontor) {
        return { error: 'Missing temperature data' };
      }

      // Generate predictions
      const next24h = await this.model.predictNext24Hours(temps.ute, temps.kontor);

      // Get model accuracy
      const accuracy = await this.model.calculateAccuracy();

      // Calculate current prediction
      const now = new Date();
      const currentPrediction = this.model.predict({
        outdoorTemp: temps.ute,
        indoorTemp: temps.kontor,
        hour: now.getHours(),
        dayOfWeek: now.getDay(),
        month: now.getMonth() + 1
      });

      return {
        current: {
          predicted: Math.round(currentPrediction),
          outdoor_temp: temps.ute,
          indoor_temp: temps.kontor,
          timestamp: now.toISOString()
        },
        next24h,
        model: {
          accuracy: {
            mae: accuracy.mae.toFixed(1),
            mape: accuracy.mape.toFixed(1)
          },
          lastTraining: new Date().toISOString()
        }
      };
    } catch (error) {
      logger.error(`Failed to get predictions: ${error}`);
      return { error: 'Failed to generate predictions' };
    }
  }

  /**
   * Clean up intervals on shutdown
   */
  async shutdown(): Promise<void> {
    if (this.predictionInterval) {
      clearInterval(this.predictionInterval);
    }
    if (this.retrainInterval) {
      clearInterval(this.retrainInterval);
    }
    logger.info('Energy Prediction Service shut down');
  }
}