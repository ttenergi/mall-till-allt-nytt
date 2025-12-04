import { Device, InfluxPoint, ShellyDeviceStatus } from '../models/Device';
import { createLogger } from '../utils/logger';
import { WeatherData } from './SMHICollector';

const logger = createLogger('DeviceDataParser');

/**
 * Parse device data from Shelly API into InfluxDB points
 * Handles different device types: heat pumps, electrical meters, relay controllers
 */
export class DeviceDataParser {
  /**
   * Parse heat pump data (Plus 1PM with Add-on sensors)
   */
  public parseHeatPump(
    device: Device,
    allDevices: Record<string, ShellyDeviceStatus>
  ): InfluxPoint[] {
    const points: InfluxPoint[] = [];
    const timestamp = new Date();

    try {
      // Parse power meter (Pro 3EM)
      if (device.components.power_meter) {
        const powerMeter = device.components.power_meter;
        const deviceStatus = allDevices[powerMeter.device_id];

        if (deviceStatus && deviceStatus['em:0']) {
          const em = deviceStatus['em:0'];

          points.push({
            measurement: device.influx.measurement,
            tags: {
              ...device.influx.tags,
              component: 'power_meter',
            },
            fields: {
              online: deviceStatus.online ? 1 : 0,
              phase_a_power: em.a_act_power || 0,
              phase_a_voltage: em.a_voltage || 0,
              phase_a_current: em.a_current || 0,
              phase_a_pf: em.a_pf || 0,
              phase_b_power: em.b_act_power || 0,
              phase_b_voltage: em.b_voltage || 0,
              phase_b_current: em.b_current || 0,
              phase_b_pf: em.b_pf || 0,
              phase_c_power: em.c_act_power || 0,
              phase_c_voltage: em.c_voltage || 0,
              phase_c_current: em.c_current || 0,
              phase_c_pf: em.c_pf || 0,
              total_power: em.total_act_power || 0,
              total_current: em.total_current || 0,
            },
            timestamp,
          });

          logger.debug(
            `${device.name} power: ${(em.total_act_power || 0).toFixed(1)}W`
          );
        }
      }

      // Parse temperature control (Plus 1PM with sensors)
      // Support both temp_control and controller+sensors structure
      const deviceConfig = device as any;
      if (device.components.temp_control || deviceConfig.components.controller) {
        const controllerConfig = device.components.temp_control || deviceConfig.components.controller;
        const deviceId = controllerConfig.device_id;
        const deviceStatus = allDevices[deviceId];

        if (deviceStatus) {
          const fields: Record<string, number | boolean> = {
            online: deviceStatus.online ? 1 : 0,
          };

          // Relay status
          if (deviceStatus['switch:0']) {
            const sw = deviceStatus['switch:0'];
            fields.relay_output = sw.output ? 1 : 0;
            fields.relay_power = sw.apower || 0;
            fields.relay_temp_c = sw.temperature?.tC || 0;

            // TODO: Alarm functionality not implemented yet
            // Alarm state (relay OFF = alarm)
            // if (controllerConfig.relay) {
            //   fields.alarm_active =
            //     controllerConfig.relay.alarm_state === 'off' && !sw.output ? 1 : 0;
            // }
          }

          // Temperature sensors
          const sensors = controllerConfig.sensors || deviceConfig.components.sensors;
          if (sensors) {
            // Support both object and array format
            const sensorList = Array.isArray(sensors) ? sensors : Object.values(sensors);
            sensorList.forEach((sensorConfig: any) => {
              const sensorId = sensorConfig.sensor_id || sensorConfig.id;
              const tempKey = `temperature:${sensorId}` as keyof ShellyDeviceStatus;
              const tempData = deviceStatus[tempKey];

              if (tempData && typeof tempData === 'object' && 'tC' in tempData && tempData.tC !== undefined) {
                // Use sensor name directly as field name (removes spaces and special chars)
                const fieldName = sensorConfig.name.replace(/\s+/g, '_').replace(/[åäöÅÄÖ]/g, (match: string) => {
                  const replacements: Record<string, string> = {'å':'a', 'ä':'a', 'ö':'o', 'Å':'A', 'Ä':'A', 'Ö':'O'};
                  return replacements[match] || match;
                });
                fields[fieldName] = tempData.tC;

                // TODO: Alarm functionality not implemented yet
                // Check alarm threshold
                // if (sensorConfig.alarm_threshold && tempData.tC > sensorConfig.alarm_threshold) {
                //   logger.warn(
                //     `⚠️  ${device.name} ${sensorConfig.name}: ${tempData.tC}°C (threshold: ${sensorConfig.alarm_threshold}°C)`
                //   );
                //   fields[`${fieldName}_alarm`] = 1;
                // } else {
                //   fields[`${fieldName}_alarm`] = 0;
                // }
              }
            });
          }

          points.push({
            measurement: device.influx.measurement,
            tags: {
              ...device.influx.tags,
              component: 'temp_control',
            },
            fields,
            timestamp,
          });
        }
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Error parsing heat pump ${device.name}: ${error.message}`);
      }
    }

    return points;
  }

  /**
   * Parse electrical meter data (Pro 3EM)
   * Handles single-phase and three-phase configurations
   */
  public parseElectricalMeter(
    device: Device,
    allDevices: Record<string, ShellyDeviceStatus>
  ): InfluxPoint[] {
    const points: InfluxPoint[] = [];
    const timestamp = new Date();

    try {
      // Handle Shelly Plug devices
      if (device.components.plug) {
        const plug = device.components.plug;
        logger.info(`    Looking for Plug device_id: ${plug.device_id}`);
        const deviceStatus = allDevices[plug.device_id];
        logger.info(`    Found: ${!!deviceStatus}, has switch:0: ${!!deviceStatus?.['switch:0']}, has relays: ${!!(deviceStatus as any)?.relays}`);

        // Gen2+ devices have switch:0
        if (deviceStatus && deviceStatus['switch:0']) {
          const switchData = deviceStatus['switch:0'];

          points.push({
            measurement: device.influx.measurement,
            tags: device.influx.tags,
            fields: {
              online: deviceStatus.online ? 1 : 0,
              power: switchData.apower || 0,
              voltage: switchData.voltage || 0,
              current: switchData.current || 0,
              energy: (switchData.aenergy?.total || 0),
              output: switchData.output ? 1 : 0,
            },
            timestamp,
          });

          logger.info(
            `  🔌 Shelly Plug ${device.name}: ${(switchData.apower || 0).toFixed(1)}W, ${(switchData.voltage || 0).toFixed(1)}V, ${(switchData.current || 0).toFixed(3)}A`
          );
        }
        // Gen1 devices have relays array
        else if (deviceStatus && (deviceStatus as any).relays) {
          const gen1 = deviceStatus as any;
          const relay = gen1.relays?.[0] || {};
          const meter = gen1.meters?.[0] || {};

          points.push({
            measurement: device.influx.measurement,
            tags: device.influx.tags,
            fields: {
              online: deviceStatus.online ? 1 : 0,
              power: meter.power || 0,
              energy: (meter.total || 0) / 60, // Convert Wh-minutes to Wh
              output: relay.ison ? 1 : 0,
              device_temp: gen1.temperature || 0,
            },
            timestamp,
          });

          logger.info(
            `  🔌 Shelly Plug Gen1 ${device.name}: ${(meter.power || 0).toFixed(1)}W, output=${relay.ison ? 'ON' : 'OFF'}`
          );
        } else {
          logger.warn(`  ⚠️ Shelly Plug ${device.name}: Device not found or offline`);
        }
      }
      // Handle 3EM energy meters (meter component)
      else if ((device.components as any).meter) {
        const meter = (device.components as any).meter;
        logger.info(`    Looking for 3EM meter device_id: ${meter.device_id}`);
        const deviceStatus = allDevices[meter.device_id];

        if (deviceStatus && deviceStatus['em:0']) {
          const em = deviceStatus['em:0'] as any;
          const emdata = (deviceStatus as any)['emdata:0'];

          points.push({
            measurement: device.influx.measurement,
            tags: {
              ...device.influx.tags,
              phases: 'three',
            },
            fields: {
              online: deviceStatus.online ? 1 : 0,
              phase_a_power: em.a_act_power || 0,
              phase_a_voltage: em.a_voltage || 0,
              phase_a_current: em.a_current || 0,
              phase_a_pf: em.a_pf || 0,
              phase_b_power: em.b_act_power || 0,
              phase_b_voltage: em.b_voltage || 0,
              phase_b_current: em.b_current || 0,
              phase_b_pf: em.b_pf || 0,
              phase_c_power: em.c_act_power || 0,
              phase_c_voltage: em.c_voltage || 0,
              phase_c_current: em.c_current || 0,
              phase_c_pf: em.c_pf || 0,
              total_power: em.total_act_power || 0,
              total_current: em.total_current || 0,
              total_energy: emdata?.total_act || 0,
            },
            timestamp,
          });

          logger.info(
            `  ⚡ 3EM ${device.name}: ${(em.total_act_power || 0).toFixed(1)}W (L1: ${(em.a_act_power || 0).toFixed(0)}W, L2: ${(em.b_act_power || 0).toFixed(0)}W, L3: ${(em.c_act_power || 0).toFixed(0)}W)`
          );
        } else {
          logger.warn(`  ⚠️ 3EM ${device.name}: Device not found or no em:0 data`);
        }
      }
      // Handle Pro 3EM energy meters (power_meter component - legacy)
      else if (device.components.power_meter) {
        const powerMeter = device.components.power_meter;
        const deviceStatus = allDevices[powerMeter.device_id];

        if (deviceStatus && deviceStatus['em:0']) {
          const em = deviceStatus['em:0'];

          // Detect single-phase vs three-phase
          const phaseAActive = (em.a_voltage || 0) > 100;
          const phaseBActive = (em.b_voltage || 0) > 100;
          const phaseCActive = (em.c_voltage || 0) > 100;
          const activePhases = [phaseAActive, phaseBActive, phaseCActive].filter(Boolean).length;

          points.push({
            measurement: device.influx.measurement,
            tags: {
              ...device.influx.tags,
              phases: activePhases === 1 ? 'single' : 'three',
            },
            fields: {
              online: deviceStatus.online ? 1 : 0,
              phase_a_power: em.a_act_power || 0,
              phase_a_voltage: em.a_voltage || 0,
              phase_a_current: em.a_current || 0,
              phase_a_pf: em.a_pf || 0,
              phase_b_power: em.b_act_power || 0,
              phase_b_voltage: em.b_voltage || 0,
              phase_b_current: em.b_current || 0,
              phase_b_pf: em.b_pf || 0,
              phase_c_power: em.c_act_power || 0,
              phase_c_voltage: em.c_voltage || 0,
              phase_c_current: em.c_current || 0,
              phase_c_pf: em.c_pf || 0,
              total_power: em.total_act_power || 0,
              total_current: em.total_current || 0,
              active_phases: activePhases,
            },
            timestamp,
          });

          logger.debug(
            `${device.name}: ${activePhases} phase(s) active, total: ${(em.total_act_power || 0).toFixed(1)}W`
          );
        }
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Error parsing electrical meter ${device.name}: ${error.message}`);
      }
    }

    return points;
  }

  /**
   * Parse relay controller data (1PM Mini, 2PM, 2.5, Pro 4PM)
   * Handles single relays, covers, rollers
   */
  public parseRelayController(
    device: Device,
    allDevices: Record<string, ShellyDeviceStatus>
  ): InfluxPoint[] {
    const points: InfluxPoint[] = [];
    const timestamp = new Date();

    try {
      const deviceConfig = device as any;

      logger.info(`    Relay device ${device.name}: has relay=${!!deviceConfig.components?.relay}, has relay_controller=${!!deviceConfig.components?.relay_controller}`);

      // Handle simple relay devices (1PM Mini, etc)
      if (deviceConfig.components?.relay) {
        const relay = deviceConfig.components.relay;
        logger.info(`    Looking for device_id: ${relay.device_id}`);
        const deviceStatus = allDevices[relay.device_id];

        if (deviceStatus) {
          const fields: Record<string, number | boolean> = {
            online: deviceStatus.online ? 1 : 0,
          };

          // Switch data
          if (deviceStatus['switch:0']) {
            const sw = deviceStatus['switch:0'];
            fields.output = sw.output ? 1 : 0;
            if (sw.apower !== undefined) fields.power = sw.apower;
            if (sw.voltage !== undefined) fields.voltage = sw.voltage;
            if (sw.current !== undefined) fields.current = sw.current;
            if (sw.aenergy?.total !== undefined) fields.energy = sw.aenergy.total;
            if (sw.temperature?.tC !== undefined) fields.device_temp = sw.temperature.tC;
          }

          // Cover data (2PM in cover mode)
          if (deviceStatus['cover:0']) {
            const cover = deviceStatus['cover:0'];
            fields.state = cover.state === 'open' ? 1 : cover.state === 'closed' ? 0 : 2; // 2 = stopped
            if (cover.current_pos !== undefined) fields.position = cover.current_pos;
            if (cover.apower !== undefined) fields.power = cover.apower;
            if (cover.temperature?.tC !== undefined) fields.device_temp = cover.temperature.tC;
          }

          // Roller data (2.5)
          if (deviceStatus['roller:0'] || deviceStatus.rollers?.[0]) {
            const roller = deviceStatus['roller:0'] || deviceStatus.rollers?.[0];
            if (roller) {
              const stateMap: Record<string, number> = { 'open': 1, 'close': 0, 'stop': 2 };
              fields.state = stateMap[roller.state] ?? 2;
              if (roller.current_pos !== undefined) fields.position = roller.current_pos;
              if (roller.power !== undefined) fields.power = roller.power;
            }
          }

          // Device temperature from sys
          if (deviceStatus.sys?.temperature !== undefined) {
            fields.device_temp = deviceStatus.sys.temperature;
          }

          points.push({
            measurement: device.influx.measurement,
            tags: device.influx.tags,
            fields,
            timestamp,
          });

          logger.info(`  📟 ${device.name}: output=${fields.output}, power=${fields.power || 0}W`);
        } else {
          logger.warn(`  ⚠️ ${device.name}: Device ${relay.device_id} not found`);
        }
        return points;
      }

      // Handle Pro 4PM with multiple channels
      if (device.components.relay_controller) {
        const controller = device.components.relay_controller;
        const deviceStatus = allDevices[controller.device_id];

        if (deviceStatus) {
          const fields: Record<string, number | boolean> = {
            online: deviceStatus.online ? 1 : 0,
          };

          // Parse each channel
          Object.entries(controller.channels).forEach(([channelNum, channelConfig]) => {
            const switchKey = `switch:${channelNum}` as keyof ShellyDeviceStatus;
            const switchData = deviceStatus[switchKey];

            if (switchData && typeof switchData === 'object') {
              const prefix = channelConfig.name;

              if ('output' in switchData) {
                fields[`${prefix}_output`] = switchData.output ? 1 : 0;
              }
              if ('voltage' in switchData) {
                fields[`${prefix}_voltage`] = switchData.voltage || 0;
              }
              if ('current' in switchData) {
                fields[`${prefix}_current`] = switchData.current || 0;
              }
              if ('apower' in switchData) {
                fields[`${prefix}_power`] = switchData.apower || 0;
              }
              if ('aenergy' in switchData && switchData.aenergy) {
                fields[`${prefix}_energy`] = switchData.aenergy.total || 0;
              }
            }
          });

          points.push({
            measurement: device.influx.measurement,
            tags: device.influx.tags,
            fields,
            timestamp,
          });

          logger.debug(`${device.name} channels parsed: ${Object.keys(controller.channels).length}`);
        }
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Error parsing relay controller ${device.name}: ${error.message}`);
      }
    }

    return points;
  }

  /**
   * Parse environmental sensor data (H&T sensors and Add-on sensors)
   * These are battery-powered and may be sleeping
   */
  public parseEnvironmentalSensor(
    device: Device,
    allDevices: Record<string, ShellyDeviceStatus>
  ): InfluxPoint[] {
    const points: InfluxPoint[] = [];
    const timestamp = new Date();

    try {
      // Handle devices with controller + sensors (Add-on devices)
      const deviceConfig = device as any;

      // Debug logging for VP temp device
      if (device.id === 'shelly_plus1pm_vp') {
        logger.info(`  🔍 VP Temp in parseEnvironmentalSensor`);
        logger.info(`    Has components: ${!!deviceConfig.components}`);
        logger.info(`    Has controller: ${!!deviceConfig.components?.controller}`);
        logger.info(`    Controller device_id: ${deviceConfig.components?.controller?.device_id}`);
        logger.info(`    All devices keys: ${Object.keys(allDevices).slice(0, 5).join(', ')}...`);
      }

      if (deviceConfig.components && deviceConfig.components.controller) {
        const controllerConfig = deviceConfig.components.controller;
        const deviceId = controllerConfig.device_id;
        const deviceStatus = allDevices[deviceId];

        // Enhanced logging for VP temp device
        if (deviceId === 'cc7b5c83bffc') {
          logger.info(`  🔍 VP Temp device detected! Parsing: ${device.name}`);
          logger.info(`    Device ID: ${deviceId}`);
          logger.info(`    Found in Shelly Cloud: ${!!deviceStatus}`);
          if (deviceStatus) {
            const tempKeys = Object.keys(deviceStatus).filter(k => k.startsWith('temperature:'));
            logger.info(`    Temperature sensors found: ${tempKeys.join(', ')}`);
          }
        }

        logger.info(`  Parsing Add-on device: ${device.name}, device_id: ${deviceId}, found: ${!!deviceStatus}`);

        if (deviceStatus) {
          const fields: Record<string, number | boolean> = {
            online: deviceStatus.online ? 1 : 0,
          };

          // Process all temperature sensors
          if (deviceConfig.components.sensors) {
            if (deviceId === 'cc7b5c83bffc') {
              logger.info(`    Processing ${deviceConfig.components.sensors.length} sensors`);
            }
            const sensorList = Array.isArray(deviceConfig.components.sensors)
              ? deviceConfig.components.sensors
              : Object.values(deviceConfig.components.sensors);

            sensorList.forEach((sensorConfig: any) => {
              const sensorId = sensorConfig.sensor_id || sensorConfig.id;

              // Try Gen2+ format first (temperature:X)
              const tempKey = `temperature:${sensorId}` as keyof ShellyDeviceStatus;
              let tempData = deviceStatus[tempKey];

              // Try Gen1 format - ext_temperature object with numeric keys
              if (!tempData) {
                const gen1 = deviceStatus as any;
                // Gen1 has ext_temperature: { "0": {tC: ...}, "1": {tC: ...} }
                if (gen1.ext_temperature && gen1.ext_temperature[sensorId]) {
                  const extTemp = gen1.ext_temperature[sensorId];
                  if (extTemp && extTemp.tC !== undefined) {
                    tempData = extTemp;
                  }
                }
              }

              logger.debug(`    Sensor ${sensorId} (${sensorConfig.name}): ${JSON.stringify(tempData)}`);

              if (tempData && typeof tempData === 'object' && 'tC' in tempData && tempData.tC !== undefined) {
                // Use sensor name directly as field name
                const fieldName = sensorConfig.name.replace(/\s+/g, '_').replace(/[åäöÅÄÖ]/g, (match: string) => {
                  const replacements: Record<string, string> = {'å':'a', 'ä':'a', 'ö':'o', 'Å':'A', 'Ä':'A', 'Ö':'O'};
                  return replacements[match] || match;
                });
                fields[fieldName] = tempData.tC;
                logger.info(`    ✅ ${sensorConfig.name}: ${tempData.tC}°C`);
              }
            });
          }

          // Only write if we have temperature data
          if (Object.keys(fields).length > 1) {  // More than just 'online' field
            points.push({
              measurement: device.influx.measurement,
              tags: device.influx.tags,
              fields,
              timestamp,
            });
            logger.info(`  Generated ${points.length} points for ${device.name}`);
          }
        }
        return points;
      }

      // Handle Flood sensors
      if ((device.components as any).flood) {
        const flood = (device.components as any).flood;
        logger.info(`    Looking for Flood sensor device_id: ${flood.device_id}`);
        const deviceStatus = allDevices[flood.device_id];

        if (deviceStatus) {
          const fields: Record<string, number | boolean> = {
            online: deviceStatus.online ? 1 : 0,
          };

          // Gen2+ Flood sensor
          if ((deviceStatus as any)['flood:0']) {
            const floodData = (deviceStatus as any)['flood:0'];
            fields.flood_alarm = floodData.alarm ? 1 : 0;
          }
          // Gen1 Flood sensor
          else if ((deviceStatus as any).flood !== undefined) {
            fields.flood_alarm = (deviceStatus as any).flood ? 1 : 0;
          }

          // Temperature (flood sensors often have temp)
          if (deviceStatus['temperature:0']?.tC !== undefined) {
            fields.temperature = deviceStatus['temperature:0'].tC;
          }
          if ((deviceStatus as any).tmp?.tC !== undefined) {
            fields.temperature = (deviceStatus as any).tmp.tC;
          }

          // Battery
          if ((deviceStatus as any).bat?.percent !== undefined) {
            fields.battery = (deviceStatus as any).bat.percent;
          }
          if ((deviceStatus as any).battery?.percent !== undefined) {
            fields.battery = (deviceStatus as any).battery.percent;
          }

          points.push({
            measurement: device.influx.measurement,
            tags: device.influx.tags,
            fields,
            timestamp,
          });

          logger.info(
            `  🚨 Flood ${device.name}: alarm=${fields.flood_alarm ? 'AKTIV' : 'OK'}, temp=${fields.temperature || 'N/A'}°C`
          );
        } else {
          logger.warn(`  ⚠️ Flood ${device.name}: Device not found`);
        }
        return points;
      }

      // Original H&T sensor handling
      if (device.components.sensor) {
        const sensor = device.components.sensor;
        const deviceStatus = allDevices[sensor.device_id];

        if (deviceStatus) {
          const fields: Record<string, number | boolean> = {};

          // Battery devices show as offline when sleeping but still have data
          const isOnline = deviceStatus.online || deviceStatus._sleeping;
          fields.online = isOnline ? 1 : 0;

          // Use custom field name if configured, otherwise use default "temperature"
          const tempFieldName = (sensor as any).field_name || 'temperature';

          // Temperature from different possible fields
          if (deviceStatus['tmp']) {
            const temp = deviceStatus['tmp'].value || deviceStatus['tmp'].tC;
            if (temp !== undefined) {
              fields[tempFieldName] = temp;
            }
          } else if (deviceStatus['temperature:0']) {
            fields[tempFieldName] = deviceStatus['temperature:0'].tC;
          }

          // Check for Add-on sensors (multiple temperature sensors)
          // These are stored in the device config directly, not in components
          const deviceConfig = device as any;
          if (deviceConfig.components && deviceConfig.components.sensors) {
            // This is an Add-on device with multiple sensors
            deviceConfig.components.sensors.forEach((sensorConfig: any) => {
              const tempKey = `temperature:${sensorConfig.sensor_id}` as keyof ShellyDeviceStatus;
              const tempData = deviceStatus[tempKey];

              if (tempData && typeof tempData === 'object' && 'tC' in tempData && tempData.tC !== undefined) {
                // Use sensor name as field name
                fields[sensorConfig.name] = tempData.tC;
              }
            });
          }

          // Humidity
          if (deviceStatus['hum']) {
            const humidity = deviceStatus['hum'].value || deviceStatus['hum'].rh;
            if (humidity !== undefined) {
              fields.humidity = humidity;
            }
          } else if (deviceStatus['humidity:0']) {
            fields.humidity = deviceStatus['humidity:0'].rh;
          }

          // Battery status
          if (deviceStatus['bat']) {
            const battery = typeof deviceStatus['bat'] === 'object'
              ? deviceStatus['bat'].percent || deviceStatus['bat'].value
              : deviceStatus['bat'];
            if (battery !== undefined) {
              fields.battery = battery;
            }

            if (typeof deviceStatus['bat'] === 'object' && deviceStatus['bat'].voltage) {
              fields.battery_voltage = deviceStatus['bat'].voltage;
            }
          }

          // Only write point if we have temperature data
          if (fields[tempFieldName] !== undefined) {
            points.push({
              measurement: device.influx.measurement,
              tags: device.influx.tags,
              fields,
              timestamp,
            });

            logger.debug(
              `${device.name}: ${fields[tempFieldName]}°C, ${fields.humidity || 'N/A'}%, Battery: ${fields.battery || 'N/A'}%`
            );
          } else {
            logger.debug(`${device.name}: No temperature data available (sleeping)`);
          }
        }
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Error parsing environmental sensor ${device.name}: ${error.message}`);
      }
    }

    return points;
  }

  /**
   * Parse weather station data (SMHI API)
   */
  public parseWeatherStation(
    device: Device,
    weatherData: WeatherData
  ): InfluxPoint[] {
    const points: InfluxPoint[] = [];
    const timestamp = weatherData.timestamp;

    try {
      const fields: Record<string, number | boolean> = {};

      // Add all available weather parameters
      if (weatherData.temperature !== undefined) {
        fields.temperature = weatherData.temperature;
      }
      if (weatherData.humidity !== undefined) {
        fields.humidity = weatherData.humidity;
      }
      if (weatherData.wind_speed !== undefined) {
        fields.wind_speed = weatherData.wind_speed;
      }
      if (weatherData.wind_direction !== undefined) {
        fields.wind_direction = weatherData.wind_direction;
      }
      if (weatherData.precipitation !== undefined) {
        fields.precipitation = weatherData.precipitation;
      }
      if (weatherData.air_pressure !== undefined) {
        fields.air_pressure = weatherData.air_pressure;
      }
      if (weatherData.cloud_cover !== undefined) {
        fields.cloud_cover = weatherData.cloud_cover;
      }
      if (weatherData.visibility !== undefined) {
        fields.visibility = weatherData.visibility;
      }
      if (weatherData.weather_code !== undefined) {
        fields.weather_code = weatherData.weather_code;
      }
      if (weatherData.snow_depth !== undefined) {
        fields.snow_depth = weatherData.snow_depth;
      }

      // Only write point if we have at least temperature
      if (fields.temperature !== undefined) {
        points.push({
          measurement: device.influx.measurement,
          tags: {
            ...device.influx.tags,
            station_id: weatherData.station_id.toString(),
            station_name: weatherData.station_name,
          },
          fields,
          timestamp,
        });

        logger.debug(
          `${device.name}: ${fields.temperature}°C, ${fields.humidity || 'N/A'}%, ${fields.wind_speed || 'N/A'} m/s`
        );
      } else {
        logger.warn(`${device.name}: No temperature data available`);
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.error(`Error parsing weather station ${device.name}: ${error.message}`);
      }
    }

    return points;
  }

  /**
   * Parse any device based on its type
   */
  public parseDevice(
    device: Device,
    allDevices: Record<string, ShellyDeviceStatus>
  ): InfluxPoint[] {
    logger.debug(`📊 Parsing device: ${device.name} (type: ${device.type}, id: ${device.id})`);
    switch (device.type) {
      case 'heat_pump':
        return this.parseHeatPump(device, allDevices);
      case 'electrical_meter':
        logger.info(`  🔌 Processing electrical_meter: ${device.name}`);
        return this.parseElectricalMeter(device, allDevices);
      case 'relay_controller':
        logger.info(`  📟 Processing relay_controller: ${device.name}`);
        return this.parseRelayController(device, allDevices);
      case 'environmental_sensor':
        logger.info(`  🌡️ Processing environmental_sensor: ${device.name}`);
        return this.parseEnvironmentalSensor(device, allDevices);
      case 'weather_station':
        // Weather station data is handled separately
        logger.debug(`Skipping weather_station in parseDevice - handle separately`);
        return [];
      default:
        logger.warn(`Unknown device type: ${device.type}`);
        return [];
    }
  }

  /**
   * Parse all devices
   */
  public parseAllDevices(
    devices: Device[],
    allDevices: Record<string, ShellyDeviceStatus>
  ): Map<string, InfluxPoint[]> {
    const pointsByBucket = new Map<string, InfluxPoint[]>();

    logger.info(`parseAllDevices: Processing ${devices.length} devices`);

    devices.forEach((device) => {
      // Special logging for VP temp device
      if (device.id === 'shelly_plus1pm_vp') {
        logger.info(`🎯 VP Temp device found in device list!`);
        logger.info(`  Name: ${device.name}`);
        logger.info(`  Type: ${device.type}`);
        logger.info(`  Status: ${device.status}`);
        logger.info(`  Bucket: ${device.influx?.bucket}`);
      }

      if (device.status !== 'active') {
        logger.debug(`Skipping inactive device: ${device.name}`);
        return;
      }

      const points = this.parseDevice(device, allDevices);

      // Debug logging for VP temp device
      if (device.id === 'shelly_plus1pm_vp') {
        logger.info(`  VP Temp parsing result: ${points.length} points generated`);
        if (points.length === 0) {
          logger.warn(`  ⚠️ No points generated for VP Temp device!`);
        }
      }

      if (points.length > 0) {
        const bucket = device.influx.bucket;

        if (!pointsByBucket.has(bucket)) {
          pointsByBucket.set(bucket, []);
        }

        pointsByBucket.get(bucket)!.push(...points);
      }
    });

    return pointsByBucket;
  }
}
