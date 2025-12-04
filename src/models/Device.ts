import { z } from 'zod';

/**
 * Zod schemas for device configuration validation
 * Provides runtime type-safety and TypeScript types
 */

// Temperature sensor schema
export const TemperatureSensorSchema = z.object({
  name: z.string(),
  description: z.string(),
  unit: z.literal('celsius'),
  alarm_threshold: z.number().optional(),
});

// Relay configuration schema
export const RelayConfigSchema = z.object({
  function: z.enum(['summary_alarm', 'relay_alarm', 'control']),
  normal_state: z.enum(['on', 'off']),
  alarm_state: z.enum(['on', 'off']),
  description: z.string().optional(),
});

// Power meter component schema
export const PowerMeterSchema = z.object({
  device_id: z.string(),
  model: z.string(),
  type: z.enum(['pro3em', 'pro3em_120a', 'pro3em_400a']),
  ip: z.string().ip().optional(),
  mqtt_enabled: z.boolean(),
  fields: z.array(z.string()).optional(),
});

// Temperature control component schema
export const TempControlSchema = z.object({
  device_id: z.string(),
  model: z.string(),
  type: z.enum(['plus1pm', 'plus1']),
  ip: z.string().ip(),
  mqtt_enabled: z.boolean(),
  sensors: z.record(z.string(), TemperatureSensorSchema).optional(),
  relay: RelayConfigSchema.optional(),
});

// Pro 4PM channel schema
export const Pro4PMChannelSchema = z.object({
  name: z.string(),
  description: z.string(),
  control_type: z.enum(['pump', 'reserve', 'heating', 'cooling']),
  max_current: z.number(),
});

// Relay controller component schema
export const RelayControllerSchema = z.object({
  device_id: z.string(),
  model: z.string(),
  type: z.enum(['pro4pm']),
  ip: z.string().ip(),
  mqtt_enabled: z.boolean(),
  channels: z.record(z.string(), Pro4PMChannelSchema),
});

// Environmental sensor component schema (H&T)
export const SensorSchema = z.object({
  device_id: z.string(),
  model: z.string(),
  type: z.enum(['shelly_ht', 'shelly_blu_ht']),
  battery_powered: z.boolean(),
  field_name: z.string().optional(),
});

// Weather station component schema (SMHI API)
export const WeatherStationSchema = z.object({
  station_id: z.number(),
  station_name: z.string(),
  api_type: z.literal('smhi'),
  latitude: z.number(),
  longitude: z.number(),
  parameters: z.array(z.enum(['temperature', 'humidity', 'wind_speed', 'wind_direction', 'precipitation', 'air_pressure'])).optional(),
});

// Controller schema for Add-on devices (Shelly Plus with Addon)
export const ControllerSchema = z.object({
  device_id: z.string(),
  device_name: z.string().optional(),
  model: z.string().optional(),
  type: z.string().optional(),
  ip_address: z.string().optional(),
  firmware: z.string().optional(),
  channel: z.number().optional(),
  mqtt_enabled: z.boolean().optional(),
});

// Addon sensor schema for multiple sensors on one device
export const AddonSensorSchema = z.object({
  sensor_id: z.string(),
  name: z.string(),
  type: z.string(),
  unit: z.string().optional(),
  mqtt_topic: z.string().optional(),
});

// Plug component schema (Shelly Plug, Plug S)
export const PlugSchema = z.object({
  device_id: z.string(),
  device_name: z.string().optional(),
  model: z.string().optional(),
  ip_address: z.string().optional(),
  mqtt_enabled: z.boolean().optional(),
});

// Flood sensor component schema (Shelly Flood)
export const FloodSchema = z.object({
  device_id: z.string(),
  device_name: z.string().optional(),
  model: z.string().optional(),
  type: z.enum(['shelly_flood']).optional(),
  battery_powered: z.boolean().optional(),
});

// 3EM meter component schema (Shelly 3EM)
export const MeterSchema = z.object({
  device_id: z.string(),
  device_name: z.string().optional(),
  model: z.string().optional(),
  type: z.enum(['3em', 'em']).optional(),
  mqtt_enabled: z.boolean().optional(),
});

// Simple relay schema (1PM Mini, 2PM, 2.5)
export const RelaySchema = z.object({
  device_id: z.string(),
  device_name: z.string().optional(),
  model: z.string().optional(),
  ip_address: z.string().optional(),
  mqtt_enabled: z.boolean().optional(),
});

// Device components union schema
export const DeviceComponentsSchema = z.object({
  power_meter: PowerMeterSchema.optional(),
  temp_control: TempControlSchema.optional(),
  relay_controller: RelayControllerSchema.optional(),
  relay: RelaySchema.optional(),
  sensor: SensorSchema.optional(),
  weather_station: WeatherStationSchema.optional(),
  controller: ControllerSchema.optional(),
  sensors: z.array(AddonSensorSchema).optional(),
  plug: PlugSchema.optional(),
  flood: FloodSchema.optional(),
  meter: MeterSchema.optional(),
});

// InfluxDB configuration schema
export const InfluxConfigSchema = z.object({
  bucket: z.string(),
  measurement: z.string(),
  tags: z.record(z.string(), z.string()),
});

// Main device schema
export const DeviceSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  type: z.enum(['heat_pump', 'electrical_meter', 'relay_controller', 'environmental_sensor', 'weather_station']),
  location: z.string(),
  status: z.enum(['active', 'inactive', 'maintenance', 'offline']),
  influx: InfluxConfigSchema,
  components: DeviceComponentsSchema,
});

// Collection settings schema
export const CollectionSettingsSchema = z.object({
  intervals: z.object({
    heat_pumps: z.number(),
    electrical_meters: z.number(),
    relay_controllers: z.number(),
    environmental: z.number(),
    weather: z.number(),
  }),
  batch_size: z.number(),
  batch_timeout: z.number(),
  retry_attempts: z.number(),
  retry_delay: z.number(),
});

// Alarm configuration schema
export const AlarmConfigSchema = z.object({
  name: z.string(),
  type: z.enum(['threshold', 'state', 'anomaly']),
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  condition: z.string(),
  sensors: z.array(z.string()).optional(),
  devices: z.array(z.string()).optional(),
  action: z.enum(['telegram_alert', 'log_and_notify', 'log_only']),
});

// Root configuration schema
export const ConfigSchema = z.object({
  organization: z.object({
    name: z.string(),
    location: z.string(),
    influx_org: z.string(),
    timezone: z.string(),
  }),
  devices: z.array(DeviceSchema),
  collection: CollectionSettingsSchema,
  alarms: z.array(AlarmConfigSchema),
});

// TypeScript types derived from Zod schemas
export type TemperatureSensor = z.infer<typeof TemperatureSensorSchema>;
export type RelayConfig = z.infer<typeof RelayConfigSchema>;
export type PowerMeter = z.infer<typeof PowerMeterSchema>;
export type TempControl = z.infer<typeof TempControlSchema>;
export type Pro4PMChannel = z.infer<typeof Pro4PMChannelSchema>;
export type RelayController = z.infer<typeof RelayControllerSchema>;
export type Sensor = z.infer<typeof SensorSchema>;
export type WeatherStation = z.infer<typeof WeatherStationSchema>;
export type DeviceComponents = z.infer<typeof DeviceComponentsSchema>;
export type InfluxConfig = z.infer<typeof InfluxConfigSchema>;
export type Device = z.infer<typeof DeviceSchema>;
export type CollectionSettings = z.infer<typeof CollectionSettingsSchema>;
export type AlarmConfig = z.infer<typeof AlarmConfigSchema>;
export type Config = z.infer<typeof ConfigSchema>;

/**
 * Device data interfaces for runtime data
 */

// Shelly Pro 3EM energy meter data
export interface Pro3EMData {
  a_act_power: number;
  a_voltage: number;
  a_current: number;
  a_pf: number;
  b_act_power: number;
  b_voltage: number;
  b_current: number;
  b_pf: number;
  c_act_power: number;
  c_voltage: number;
  c_current: number;
  c_pf: number;
  total_act_power: number;
  total_current: number;
}

// Shelly Plus 1PM data
export interface Plus1PMData {
  output: boolean;
  voltage: number;
  current: number;
  apower: number;
  aenergy?: {
    total: number;
  };
  temperature: {
    tC: number;
  };
}

// Temperature sensor data
export interface TemperatureData {
  tC: number;
}

// Shelly Pro 4PM channel data
export interface Pro4PMChannelData {
  output: boolean;
  voltage: number;
  current: number;
  apower: number;
  aenergy: {
    total: number;
  };
}

// Shelly H&T sensor data
export interface HTSensorData {
  tC?: number;
  value?: number;
  rh?: number;
  percent?: number;
  voltage?: number;
}

// Cover data (2PM)
export interface CoverData {
  state: 'open' | 'closed' | 'stopped' | 'opening' | 'closing';
  current_pos?: number;
  apower?: number;
  temperature?: { tC: number };
}

// Roller data (2.5)
export interface RollerData {
  state: 'open' | 'close' | 'stop';
  current_pos?: number;
  power?: number;
}

// Shelly device status response
export interface ShellyDeviceStatus {
  online: boolean;
  _sleeping?: boolean;
  'em:0'?: Pro3EMData;
  'switch:0'?: Plus1PMData;
  'switch:1'?: Pro4PMChannelData;
  'switch:2'?: Pro4PMChannelData;
  'switch:3'?: Pro4PMChannelData;
  'cover:0'?: CoverData;
  'roller:0'?: RollerData;
  rollers?: RollerData[];
  'temperature:0'?: TemperatureData;
  'humidity:0'?: { rh: number };
  tmp?: HTSensorData;
  hum?: HTSensorData;
  bat?: HTSensorData | number;
  sys?: { temperature?: number };
  [key: `temperature:${string}`]: TemperatureData | undefined;
}

// InfluxDB point data
export interface InfluxPoint {
  measurement: string;
  tags: Record<string, string>;
  fields: Record<string, number | boolean>;
  timestamp: Date;
}
