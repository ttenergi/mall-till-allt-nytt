import { ShellyCloudCollector } from '../src/collectors/ShellyCloudCollector';

/**
 * Tests for Shelly Cloud Collector
 * Run with: npm test
 */

describe('ShellyCloudCollector', () => {
  let collector: ShellyCloudCollector;

  beforeAll(() => {
    // Set test environment variables
    process.env.SHELLY_CLOUD_AUTH_KEY = 'test_auth_key';
    process.env.SHELLY_CLOUD_SERVER = 'https://shelly-196-eu.shelly.cloud';
  });

  beforeEach(() => {
    collector = new ShellyCloudCollector();
  });

  describe('initialization', () => {
    it('should initialize with environment variables', () => {
      expect(collector).toBeDefined();
    });

    it('should throw error if auth key missing', () => {
      delete process.env.SHELLY_CLOUD_AUTH_KEY;
      expect(() => new ShellyCloudCollector()).toThrow('SHELLY_CLOUD_AUTH_KEY');
      process.env.SHELLY_CLOUD_AUTH_KEY = 'test_auth_key';
    });
  });

  describe('device status checks', () => {
    it('should detect online device', () => {
      const deviceStatus = { online: true };
      expect(collector.isDeviceOnline(deviceStatus as any)).toBe(true);
    });

    it('should detect offline device', () => {
      const deviceStatus = { online: false };
      expect(collector.isDeviceOnline(deviceStatus as any)).toBe(false);
    });
  });

  describe('temperature sensor extraction', () => {
    it('should extract temperature sensor by ID', () => {
      const deviceStatus = {
        online: true,
        'temperature:100': { tC: 45.5 },
      };

      const sensor = collector.getTemperatureSensor(deviceStatus as any, '100');
      expect(sensor).toEqual({ tC: 45.5 });
    });

    it('should extract all temperature sensors', () => {
      const deviceStatus = {
        online: true,
        'temperature:100': { tC: 45.5 },
        'temperature:101': { tC: 38.2 },
        'temperature:102': { tC: 12.3 },
        'switch:0': { output: true },
      };

      const sensors = collector.getAllTemperatureSensors(deviceStatus as any);
      expect(Object.keys(sensors)).toHaveLength(3);
      expect(sensors['100'].tC).toBe(45.5);
      expect(sensors['101'].tC).toBe(38.2);
      expect(sensors['102'].tC).toBe(12.3);
    });
  });

  describe('component extraction', () => {
    it('should extract Pro 3EM energy meter component', () => {
      const deviceStatus = {
        online: true,
        'em:0': {
          a_act_power: 5234.5,
          a_voltage: 230.2,
          a_current: 22.8,
          total_act_power: 15344.9,
        },
      };

      const em = collector.getDeviceComponent(deviceStatus as any, 'em:0');
      expect(em).toBeDefined();
      expect((em as any).total_act_power).toBe(15344.9);
    });

    it('should extract switch component', () => {
      const deviceStatus = {
        online: true,
        'switch:0': {
          output: true,
          voltage: 230.1,
          current: 3.2,
          apower: 736.3,
        },
      };

      const sw = collector.getDeviceComponent(deviceStatus as any, 'switch:0');
      expect(sw).toBeDefined();
      expect((sw as any).output).toBe(true);
      expect((sw as any).apower).toBe(736.3);
    });
  });
});
