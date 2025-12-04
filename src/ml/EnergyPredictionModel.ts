import { InfluxDB } from '@influxdata/influxdb-client';
import { createLogger } from '../utils/logger';
import * as fs from 'fs';
import * as path from 'path';

const logger = createLogger('EnergyPredictionModel');

interface TrainingData {
  timestamp: Date;
  outdoorTemp: number;
  indoorTemp: number;
  powerConsumption: number;
  hour: number;
  dayOfWeek: number;
  month: number;
}

interface PredictionInput {
  outdoorTemp: number;
  indoorTemp: number;
  hour: number;
  dayOfWeek: number;
  month: number;
}

/**
 * Simple ML model for energy consumption prediction
 * Uses linear regression with multiple features
 */
export class EnergyPredictionModel {
  private client: InfluxDB;
  private org: string;
  private modelWeights: {
    outdoorTemp: number;
    indoorTemp: number;
    tempDiff: number;
    hour: number;
    dayOfWeek: number;
    month: number;
    intercept: number;
  } | null = null;
  private modelPath: string;
  private trainingData: TrainingData[] = [];

  constructor() {
    const url = process.env.INFLUXDB_URL || 'http://localhost:8086';
    const token = process.env.INFLUXDB_TOKEN || '';
    this.org = process.env.INFLUXDB_ORG || 'parkgatan';

    this.client = new InfluxDB({ url, token });
    this.modelPath = path.join(__dirname, '../../models/energy_prediction.json');

    // Create models directory if not exists
    const modelsDir = path.dirname(this.modelPath);
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true });
    }

    // Load existing model if available
    this.loadModel();
  }

  /**
   * Fetch training data from InfluxDB
   */
  async fetchTrainingData(days: number = 30): Promise<void> {
    const queryApi = this.client.getQueryApi(this.org);

    try {
      // Query for combined data - power, outdoor temp, indoor temp
      const query = `
        import "date"

        powerData = from(bucket: "teknikrum")
          |> range(start: -${days}d)
          |> filter(fn: (r) => r._measurement == "energy_meter")
          |> filter(fn: (r) => r._field == "total_power")
          |> filter(fn: (r) => r.phases == "three")
          |> aggregateWindow(every: 1h, fn: mean, createEmpty: false)
          |> map(fn: (r) => ({
              _time: r._time,
              power: r._value,
              hour: date.hour(t: r._time),
              dayOfWeek: date.weekDay(t: r._time),
              month: date.month(t: r._time)
          }))

        outdoorTemp = from(bucket: "weather")
          |> range(start: -${days}d)
          |> filter(fn: (r) => r.device == "shelly_blu_ute")
          |> filter(fn: (r) => r._field == "temperature")
          |> aggregateWindow(every: 1h, fn: mean, createEmpty: false)
          |> map(fn: (r) => ({_time: r._time, outdoorTemp: r._value}))

        indoorTemp = from(bucket: "innetem")
          |> range(start: -${days}d)
          |> filter(fn: (r) => r.device == "shelly_blu_kontor")
          |> filter(fn: (r) => r._field == "temperature")
          |> aggregateWindow(every: 1h, fn: mean, createEmpty: false)
          |> map(fn: (r) => ({_time: r._time, indoorTemp: r._value}))

        join(
          tables: {power: powerData, outdoor: outdoorTemp, indoor: indoorTemp},
          on: ["_time"]
        )
        |> keep(columns: ["_time", "power", "outdoorTemp", "indoorTemp", "hour", "dayOfWeek", "month"])
      `;

      const rows = await queryApi.collectRows(query);

      this.trainingData = rows.map((row: any) => ({
        timestamp: new Date(row._time),
        outdoorTemp: row.outdoorTemp,
        indoorTemp: row.indoorTemp,
        powerConsumption: row.power,
        hour: row.hour,
        dayOfWeek: row.dayOfWeek,
        month: row.month
      }));

      logger.info(`Fetched ${this.trainingData.length} training samples from last ${days} days`);
    } catch (error) {
      logger.error(`Failed to fetch training data: ${error}`);
      throw error;
    }
  }

  /**
   * Train the model using simple linear regression
   */
  async train(): Promise<void> {
    if (this.trainingData.length < 100) {
      logger.warn(`Insufficient training data: ${this.trainingData.length} samples. Need at least 100.`);
      return;
    }

    logger.info(`Training model with ${this.trainingData.length} samples...`);

    // Calculate feature averages for normalization
    const avgPower = this.average(this.trainingData.map(d => d.powerConsumption));

    // Simple gradient descent
    let weights = {
      outdoorTemp: -50,  // Initial guess: lower outdoor temp = more power
      indoorTemp: -10,   // Initial guess: lower indoor temp = more power
      tempDiff: 100,     // Temperature difference effect
      hour: 5,           // Hour of day effect
      dayOfWeek: 2,      // Day of week effect
      month: 10,         // Seasonal effect
      intercept: avgPower
    };

    const learningRate = 0.0001;
    const iterations = 1000;

    for (let iter = 0; iter < iterations; iter++) {
      let totalError = 0;
      const gradients = {
        outdoorTemp: 0,
        indoorTemp: 0,
        tempDiff: 0,
        hour: 0,
        dayOfWeek: 0,
        month: 0,
        intercept: 0
      };

      // Calculate gradients
      for (const data of this.trainingData) {
        const tempDiff = data.indoorTemp - data.outdoorTemp;
        const prediction = this.predictWithWeights(data, weights);
        const error = prediction - data.powerConsumption;
        totalError += error * error;

        // Update gradients
        gradients.outdoorTemp += error * data.outdoorTemp;
        gradients.indoorTemp += error * data.indoorTemp;
        gradients.tempDiff += error * tempDiff;
        gradients.hour += error * data.hour;
        gradients.dayOfWeek += error * data.dayOfWeek;
        gradients.month += error * data.month;
        gradients.intercept += error;
      }

      // Update weights
      const n = this.trainingData.length;
      weights.outdoorTemp -= learningRate * (gradients.outdoorTemp / n);
      weights.indoorTemp -= learningRate * (gradients.indoorTemp / n);
      weights.tempDiff -= learningRate * (gradients.tempDiff / n);
      weights.hour -= learningRate * (gradients.hour / n);
      weights.dayOfWeek -= learningRate * (gradients.dayOfWeek / n);
      weights.month -= learningRate * (gradients.month / n);
      weights.intercept -= learningRate * (gradients.intercept / n);

      if (iter % 100 === 0) {
        const avgError = Math.sqrt(totalError / n);
        logger.info(`Iteration ${iter}: Average error = ${avgError.toFixed(2)} W`);
      }
    }

    this.modelWeights = weights;
    this.saveModel();

    logger.info('Model training completed');
    logger.info(`Model weights: ${JSON.stringify(weights, null, 2)}`);
  }

  /**
   * Make a prediction with specific weights
   */
  private predictWithWeights(input: PredictionInput, weights: typeof this.modelWeights): number {
    if (!weights) return 0;

    const tempDiff = input.indoorTemp - input.outdoorTemp;

    let prediction = weights.intercept +
      weights.outdoorTemp * input.outdoorTemp +
      weights.indoorTemp * input.indoorTemp +
      weights.tempDiff * tempDiff +
      weights.hour * input.hour +
      weights.dayOfWeek * input.dayOfWeek +
      weights.month * input.month;

    // Ensure non-negative prediction
    return Math.max(0, prediction);
  }

  /**
   * Predict energy consumption
   */
  predict(input: PredictionInput): number {
    if (!this.modelWeights) {
      logger.warn('Model not trained yet');
      return 0;
    }

    return this.predictWithWeights(input, this.modelWeights);
  }

  /**
   * Predict next 24 hours of consumption
   */
  async predictNext24Hours(currentOutdoorTemp: number, currentIndoorTemp: number): Promise<Array<{
    hour: string;
    predicted: number;
  }>> {
    if (!this.modelWeights) {
      logger.warn('Model not trained yet');
      return [];
    }

    const predictions = [];
    const now = new Date();

    for (let h = 0; h < 24; h++) {
      const futureTime = new Date(now.getTime() + h * 60 * 60 * 1000);

      // Simple temperature prediction (assumes gradual change)
      const tempDecay = 0.95; // Temperature changes slowly
      const outdoorTemp = currentOutdoorTemp * Math.pow(tempDecay, h / 24);
      const indoorTemp = currentIndoorTemp * Math.pow(tempDecay, h / 24);

      const prediction = this.predict({
        outdoorTemp,
        indoorTemp,
        hour: futureTime.getHours(),
        dayOfWeek: futureTime.getDay(),
        month: futureTime.getMonth() + 1
      });

      predictions.push({
        hour: `${futureTime.getHours().toString().padStart(2, '0')}:00`,
        predicted: Math.round(prediction)
      });
    }

    return predictions;
  }

  /**
   * Calculate model accuracy on recent data
   */
  async calculateAccuracy(): Promise<{ mae: number; mape: number }> {
    if (!this.modelWeights || this.trainingData.length === 0) {
      return { mae: 0, mape: 0 };
    }

    let totalAbsError = 0;
    let totalPercError = 0;
    let count = 0;

    // Use last 20% of data for validation
    const validationStart = Math.floor(this.trainingData.length * 0.8);
    const validationData = this.trainingData.slice(validationStart);

    for (const data of validationData) {
      const predicted = this.predict({
        outdoorTemp: data.outdoorTemp,
        indoorTemp: data.indoorTemp,
        hour: data.hour,
        dayOfWeek: data.dayOfWeek,
        month: data.month
      });

      const error = Math.abs(predicted - data.powerConsumption);
      totalAbsError += error;

      if (data.powerConsumption > 0) {
        totalPercError += (error / data.powerConsumption) * 100;
        count++;
      }
    }

    return {
      mae: totalAbsError / validationData.length,  // Mean Absolute Error
      mape: count > 0 ? totalPercError / count : 0  // Mean Absolute Percentage Error
    };
  }

  /**
   * Save model to file
   */
  private saveModel(): void {
    if (!this.modelWeights) return;

    try {
      const modelData = {
        weights: this.modelWeights,
        trainedAt: new Date().toISOString(),
        samplesCount: this.trainingData.length
      };

      fs.writeFileSync(this.modelPath, JSON.stringify(modelData, null, 2));
      logger.info(`Model saved to ${this.modelPath}`);
    } catch (error) {
      logger.error(`Failed to save model: ${error}`);
    }
  }

  /**
   * Load model from file
   */
  private loadModel(): void {
    try {
      if (fs.existsSync(this.modelPath)) {
        const modelData = JSON.parse(fs.readFileSync(this.modelPath, 'utf-8'));
        this.modelWeights = modelData.weights;
        logger.info(`Model loaded from ${this.modelPath}`);
        logger.info(`Trained at: ${modelData.trainedAt}, Samples: ${modelData.samplesCount}`);
      }
    } catch (error) {
      logger.error(`Failed to load model: ${error}`);
    }
  }

  /**
   * Helper function to calculate average
   */
  private average(numbers: number[]): number {
    return numbers.reduce((a, b) => a + b, 0) / numbers.length;
  }

  /**
   * Retrain model with fresh data
   */
  async retrain(): Promise<void> {
    logger.info('Starting model retraining...');
    await this.fetchTrainingData(30);
    await this.train();
    const accuracy = await this.calculateAccuracy();
    logger.info(`Model accuracy - MAE: ${accuracy.mae.toFixed(2)}W, MAPE: ${accuracy.mape.toFixed(2)}%`);
  }
}