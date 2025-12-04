import { DeviceDataParser } from '../src/collectors/DeviceDataParser';
import { Device } from '../src/models/Device';

/**
 * Tests for Device Data Parser
 */

describe('DeviceDataParser', () => {
  let parser: DeviceDataParser;

  beforeEach(() => {
    parser = new DeviceDataParser();
  });

  describe('Heat Pump Parsing', () => {
    const mockHeatPumpDevice: Device = {
      id: 'vp1_test',
      name: 'VP1 Test',
      description: 'Test heat pump',
      type: 'heat_pump',
      location: 'Test Room',
      status: 'active',
      influx: {
        bucket: 'test_bucket',
        measurement: 'test_measurement',
        tags: {
          pump: 'vp1_test',
          location: 'test_room',
        },
      },
      components: {
        power_meter: {
          device_id: 'test_power_meter',
          model: 'Pro 3EM',
          type: 'pro3em_120a',
          ip: '192.168.1.100',
          mqtt_enabled: true,
        },
        temp_control: {
          device_id: 'test_temp_control',
          model: 'Plus 1PM',
          type: 'plus1pm',
          ip: '192.168.1.101',
          mqtt_enabled: true,
          sensors: {
            '100': {
              name: 'comp_a',
              description: 'Compressor A',
              unit: 'celsius',
              alarm_threshold: 85,
            },
          },
        },
      },
    };

    it('should parse heat pump with power meter', () => {
      const allDevices = {
        test_power_meter: {
          online: true,
          'em:0': {
            a_act_power: 5000,
            a_voltage: 230,
            a_current: 21.7,
            a_pf: 0.98,
            b_act_power: 4800,
            b_voltage: 229,
            b_current: 20.9,
            b_pf: 0.97,
            c_act_power: 5200,
            c_voltage: 231,
            c_current: 22.5,
            c_pf: 0.99,
            total_act_power: 15000,
            total_current: 65.1,
          },
        },
        test_temp_control: {
          online: true,
          'switch:0': {
            output: true,
            apower: 10,
            temperature: { tC: 45 },
          },
          'temperature:100': { tC: 75 },
        },
      };

      const points = parser.parseHeatPump(mockHeatPumpDevice, allDevices as any);

      expect(points).toHaveLength(2); // Power meter + temp control
      expect(points[0].fields.total_power).toBe(15000);
      expect(points[1].fields.comp_a).toBe(75);
    });

    it('should detect temperature alarm threshold', () => {
      const allDevices = {
        test_temp_control: {
          online: true,
          'switch:0': {
            output: true,
            apower: 10,
            temperature: { tC: 45 },
          },
          'temperature:100': { tC: 90 }, // Above threshold (85)
        },
      };

      const points = parser.parseHeatPump(mockHeatPumpDevice, allDevices as any);

      const tempPoint = points.find((p) => p.tags.component === 'temp_control');
      expect(tempPoint).toBeDefined();
      expect(tempPoint!.fields.comp_a_alarm).toBe(1);
    });

    it('should detect relay alarm state', () => {
      const allDevices = {
        test_temp_control: {
          online: true,
          'switch:0': {
            output: false, // Relay OFF = alarm
            apower: 0,
            temperature: { tC: 45 },
          },
        },
      };

      const mockDeviceWithAlarm = {
        ...mockHeatPumpDevice,
        components: {
          ...mockHeatPumpDevice.components,
          temp_control: {
            ...mockHeatPumpDevice.components.temp_control!,
            relay: {
              function: 'relay_alarm' as const,
              normal_state: 'on' as const,
              alarm_state: 'off' as const,
            },
          },
        },
      };

      const points = parser.parseHeatPump(mockDeviceWithAlarm, allDevices as any);

      const tempPoint = points.find((p) => p.tags.component === 'temp_control');
      expect(tempPoint).toBeDefined();
      expect(tempPoint!.fields.alarm_active).toBe(1);
    });
  });

  describe('Electrical Meter Parsing', () => {
    const mockElectricalMeter: Device = {
      id: 'huvudcentral_test',
      name: 'Huvudcentral Test',
      description: 'Test electrical meter',
      type: 'electrical_meter',
      location: 'Test Room',
      status: 'active',
      influx: {
        bucket: 'test_bucket',
        measurement: 'electrical_data',
        tags: {
          meter: 'huvudcentral',
          location: 'electrical_room',
        },
      },
      components: {
        power_meter: {
          device_id: 'test_meter',
          model: 'Pro 3EM',
          type: 'pro3em_400a',
          ip: '192.168.1.102',
          mqtt_enabled: true,
        },
      },
    };

    it('should parse electrical meter data', () => {
      const allDevices = {
        test_meter: {
          online: true,
          'em:0': {
            a_act_power: 10000,
            a_voltage: 230,
            a_current: 43.5,
            a_pf: 0.98,
            b_act_power: 9500,
            b_voltage: 229,
            b_current: 41.5,
            b_pf: 0.97,
            c_act_power: 10500,
            c_voltage: 231,
            c_current: 45.5,
            c_pf: 0.99,
            total_act_power: 30000,
            total_current: 130.5,
          },
        },
      };

      const points = parser.parseElectricalMeter(mockElectricalMeter, allDevices as any);

      expect(points).toHaveLength(1);
      expect(points[0].measurement).toBe('electrical_data');
      expect(points[0].fields.total_power).toBe(30000);
      expect(points[0].fields.phase_a_voltage).toBe(230);
    });
  });

  describe('Relay Controller Parsing (Pro 4PM)', () => {
    const mockRelayController: Device = {
      id: 'pm4_test',
      name: 'PM4 Test',
      description: 'Test relay controller',
      type: 'relay_controller',
      location: 'Test Room',
      status: 'active',
      influx: {
        bucket: 'test_bucket',
        measurement: 'relay_data',
        tags: {
          system: 'pm4_test',
          location: 'test_room',
        },
      },
      components: {
        relay_controller: {
          device_id: 'test_pro4pm',
          model: 'Pro 4PM',
          type: 'pro4pm',
          ip: '192.168.1.103',
          mqtt_enabled: false,
          channels: {
            '0': {
              name: 'vvc_pump',
              description: 'VVC Pump',
              control_type: 'pump',
              max_current: 16,
            },
            '1': {
              name: 'cooling_pump',
              description: 'Cooling Pump',
              control_type: 'pump',
              max_current: 16,
            },
          },
        },
      },
    };

    it('should parse Pro 4PM channels', () => {
      const allDevices = {
        test_pro4pm: {
          online: true,
          'switch:0': {
            output: true,
            voltage: 230,
            current: 3.2,
            apower: 736,
            aenergy: { total: 12456 },
          },
          'switch:1': {
            output: false,
            voltage: 230,
            current: 0,
            apower: 0,
            aenergy: { total: 8921 },
          },
        },
      };

      const points = parser.parseRelayController(mockRelayController, allDevices as any);

      expect(points).toHaveLength(1);
      expect(points[0].fields.vvc_pump_output).toBe(1);
      expect(points[0].fields.vvc_pump_power).toBe(736);
      expect(points[0].fields.cooling_pump_output).toBe(0);
      expect(points[0].fields.cooling_pump_power).toBe(0);
    });
  });

  describe('Weather Station Parsing (SMHI)', () => {
    const mockWeatherDevice: Device = {
      id: 'smhi_test',
      name: 'SMHI Test Station',
      description: 'Test weather station',
      type: 'weather_station',
      location: 'Test Location',
      status: 'active',
      influx: {
        bucket: 'weather',
        measurement: 'weather_data',
        tags: {
          source: 'smhi',
          location: 'test_location',
          station: 'test_station',
        },
      },
      components: {
        weather_station: {
          station_id: 12345,
          station_name: 'Test Station',
          api_type: 'smhi',
          latitude: 58.61,
          longitude: 12.20,
          parameters: ['temperature', 'humidity', 'wind_speed'],
        },
      },
    };

    it('should parse basic weather data', () => {
      const mockWeatherData = {
        station_id: 12345,
        station_name: 'Test Station',
        timestamp: new Date('2024-10-08T12:00:00Z'),
        temperature: 15.2,
        humidity: 67,
        wind_speed: 3.5,
        air_pressure: 1013.2,
      };

      const points = parser.parseWeatherStation(mockWeatherDevice, mockWeatherData as any);

      expect(points).toHaveLength(1);
      expect(points[0].measurement).toBe('weather_data');
      expect(points[0].fields.temperature).toBe(15.2);
      expect(points[0].fields.humidity).toBe(67);
      expect(points[0].fields.wind_speed).toBe(3.5);
      expect(points[0].fields.air_pressure).toBe(1013.2);
      expect(points[0].tags.station_id).toBe('12345');
      expect(points[0].tags.station_name).toBe('Test Station');
    });

    it('should handle missing optional weather parameters', () => {
      const mockWeatherData = {
        station_id: 12345,
        station_name: 'Test Station',
        timestamp: new Date('2024-10-08T12:00:00Z'),
        temperature: 10.5,
        // humidity missing
        // wind_speed missing
      };

      const points = parser.parseWeatherStation(mockWeatherDevice, mockWeatherData as any);

      expect(points).toHaveLength(1);
      expect(points[0].fields.temperature).toBe(10.5);
      expect(points[0].fields.humidity).toBeUndefined();
      expect(points[0].fields.wind_speed).toBeUndefined();
    });

    it('should not create point without temperature', () => {
      const mockWeatherData = {
        station_id: 12345,
        station_name: 'Test Station',
        timestamp: new Date('2024-10-08T12:00:00Z'),
        // temperature missing!
        humidity: 75,
        wind_speed: 2.1,
      };

      const points = parser.parseWeatherStation(mockWeatherDevice, mockWeatherData as any);

      expect(points).toHaveLength(0);
    });
  });

  describe('Environmental Sensor Parsing (H&T)', () => {
    const mockHTSensor: Device = {
      id: 'ht_sensor_test',
      name: 'H&T Sensor Test',
      description: 'Test H&T sensor',
      type: 'environmental_sensor',
      location: 'Test Room',
      status: 'active',
      influx: {
        bucket: 'climate',
        measurement: 'climate_data',
        tags: {
          device: 'ht_sensor_test',
          location: 'test_room',
          type: 'temperature_humidity',
        },
      },
      components: {
        sensor: {
          device_id: 'ee5db8',
          model: 'Shelly H&T',
          type: 'shelly_ht',
          battery_powered: true,
        },
      },
    };

    it('should parse basic H&T sensor data', () => {
      const allDevices = {
        ee5db8: {
          online: true,
          tmp: { tC: 22.3 },
          hum: { rh: 45 },
          bat: { percent: 87 },
        },
      };

      const points = parser.parseEnvironmentalSensor(mockHTSensor, allDevices as any);

      expect(points).toHaveLength(1);
      expect(points[0].measurement).toBe('climate_data');
      expect(points[0].fields.temperature).toBe(22.3);
      expect(points[0].fields.humidity).toBe(45);
      expect(points[0].fields.battery).toBe(87);
      expect(points[0].fields.online).toBe(1);
    });

    it('should handle sleeping battery device', () => {
      const allDevices = {
        ee5db8: {
          online: false,
          _sleeping: true,
          tmp: { tC: 20.1 },
          hum: { rh: 52 },
          bat: { percent: 72 },
        },
      };

      const points = parser.parseEnvironmentalSensor(mockHTSensor, allDevices as any);

      expect(points).toHaveLength(1);
      expect(points[0].fields.online).toBe(1); // Should be 1 because _sleeping = true
      expect(points[0].fields.temperature).toBe(20.1);
    });

    it('should handle alternative data formats', () => {
      const allDevices = {
        ee5db8: {
          online: true,
          'temperature:0': { tC: 18.7 },
          'humidity:0': { rh: 68 },
          bat: 91, // Direct number instead of object
        },
      };

      const points = parser.parseEnvironmentalSensor(mockHTSensor, allDevices as any);

      expect(points).toHaveLength(1);
      expect(points[0].fields.temperature).toBe(18.7);
      expect(points[0].fields.humidity).toBe(68);
      expect(points[0].fields.battery).toBe(91);
    });

    it('should not create point without temperature data', () => {
      const allDevices = {
        ee5db8: {
          online: true,
          // No temperature data!
          hum: { rh: 55 },
          bat: { percent: 65 },
        },
      };

      const points = parser.parseEnvironmentalSensor(mockHTSensor, allDevices as any);

      expect(points).toHaveLength(0);
    });

    it('should handle missing device data gracefully', () => {
      const allDevices = {}; // Device not found in Shelly Cloud

      const points = parser.parseEnvironmentalSensor(mockHTSensor, allDevices as any);

      expect(points).toHaveLength(0);
    });
  });
});
