import { BleManager } from 'react-native-ble-plx';
import { PermissionsAndroid, Platform } from 'react-native';
import base64 from 'react-native-base64';
import AsyncStorage from '@react-native-async-storage/async-storage';

// UUIDs from your Arduino device
const SERVICE_UUID = 'cba77667-81ff-45c8-ab64-ae8599e50373';
const CHARACTERISTIC_UUID = '5d01e477-2544-4eae-ab60-386888dedad6';

class BluetoothService {
  constructor() {
    this.manager = new BleManager();
    this.devices = {};
    this.listeners = [];
    this.buffers = {};
    this.deviceNameMap = new Map(); // deviceId -> customName mapping
    this.currentUserId = null;
  }

  // ============= DEVICE NAME MAPPING SYSTEM =============
  
  /**
   * Load custom device names from AsyncStorage
   * Call this when user logs in
   */
async loadDeviceNameMappings(userId) {
    if (!userId) {
      console.warn('⚠️ Cannot load device name mappings: no userId');
      return;
    }

    try {
      this.currentUserId = userId;
      const mappingKey = `device_name_mappings_${userId}`;
      const data = await AsyncStorage.getItem(mappingKey);
      
      if (data) {
        const mappings = JSON.parse(data);
        this.deviceNameMap = new Map(Object.entries(mappings));
        // ✅ KEEP THIS LOG - Only shows on load
        console.log('✅ Loaded device name mappings:', mappings);
      } else {
        this.deviceNameMap = new Map();
        console.log('ℹ️ No device name mappings found');
      }
    } catch (error) {
      console.error('❌ Failed to load device name mappings:', error);
      this.deviceNameMap = new Map();
    }
}

  async setDeviceBLEName(deviceId, newName) {
  if (!newName || newName.length === 0 || newName.length > 20) {
    throw new Error('Device name must be between 1 and 20 characters');
  }

  try {
    console.log(`📝 Sending SET_DEVICE_NAME command to ${deviceId}: "${newName}"`);
    
    await this.sendCommandToDevice(deviceId, {
      cmd: 'SET_DEVICE_NAME',
      name: newName.trim()
    });
    
    console.log('✅ SET_DEVICE_NAME command sent successfully');
    
    // Note: Device will restart BLE and disconnect briefly
    return true;
  } catch (error) {
    console.error('❌ Error setting device BLE name:', error);
    throw error;
  }
}

/**
 * Sync time with device
 * (Your existing method - keeping for reference)
 */
async syncTimeWithDevice(deviceId = null) {
  const now = new Date();
  const timeData = {
    cmd: 'SYNC_TIME',
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: now.getHours(),
    minute: now.getMinutes(),
    second: now.getSeconds(),
    timestamp: Math.floor(now.getTime() / 1000)
  };

  if (deviceId) {
    await this.sendCommandToDevice(deviceId, timeData);
  } else {
    await this.broadcastCommand(timeData);
  }
}

  /**
   * Save custom device name mapping
   */
async saveDeviceNameMapping(userId, deviceId, customName) {
    if (!userId || !deviceId || !customName) {
      throw new Error('userId, deviceId, and customName are required');
    }

    try {
      this.currentUserId = userId;
      this.deviceNameMap.set(deviceId, customName);
      
      const mappingKey = `device_name_mappings_${userId}`;
      const mappings = Object.fromEntries(this.deviceNameMap);
      await AsyncStorage.setItem(mappingKey, JSON.stringify(mappings));
      
      // ✅ KEEP THIS LOG - Only shows when name is actually saved
      console.log('✅ Saved device name mapping:', deviceId.substring(0, 8), '→', customName);
      
      this.notifyListeners({
        type: 'DEVICE_NAME_UPDATED',
        deviceId: deviceId,
        deviceName: customName,
        timestamp: Date.now()
      });
      
      return true;
    } catch (error) {
      console.error('❌ Failed to save device name mapping:', error);
      return false;
    }
}


  /**
   * Remove device name mapping when device is unpaired
   */
  async removeDeviceNameMapping(userId, deviceId) {
    if (!userId || !deviceId) {
      console.warn('⚠️ Cannot remove device name mapping: missing userId or deviceId');
      return false;
    }

    try {
      this.deviceNameMap.delete(deviceId);
      
      const mappingKey = `device_name_mappings_${userId}`;
      const mappings = Object.fromEntries(this.deviceNameMap);
      await AsyncStorage.setItem(mappingKey, JSON.stringify(mappings));
      
      console.log('✅ Removed device name mapping for:', deviceId);
      return true;
    } catch (error) {
      console.error('❌ Failed to remove device name mapping:', error);
      return false;
    }
  }

  /**
   * Get display name for a device
   * Returns custom name if available, otherwise returns advertised name
   */
getDeviceDisplayName(deviceId, advertisedName) {
    const customName = this.deviceNameMap.get(deviceId);
    const displayName = customName || advertisedName || 'Unknown Device';
    
    // Don't log here - too frequent!
    return displayName;
}

  /**
   * Legacy method - now uses mapping system
   */
  getDeviceName(deviceId) {
    const device = this.devices[deviceId];
    const advertisedName = device?.name;
    return this.getDeviceDisplayName(deviceId, advertisedName);
  }

  // ============= END DEVICE NAME MAPPING SYSTEM =============

  async requestPermissions() {
    if (Platform.OS === 'android') {
      if (Platform.Version >= 31) {
        const granted = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ]);

        return Object.values(granted).every(
          status => status === PermissionsAndroid.RESULTS.GRANTED
        );
      } else {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      }
    }
    return true;
  }

  async isBluetoothEnabled() {
    try {
      const state = await this.manager.state();
      return state === 'PoweredOn';
    } catch (error) {
      console.error('Error checking Bluetooth status:', error);
      return false;
    }
  }

  async startScan(onDeviceFound, onError) {
    try {
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) {
        throw new Error('Bluetooth permissions not granted');
      }

      const isEnabled = await this.isBluetoothEnabled();
      if (!isEnabled) {
        throw new Error('Bluetooth is not enabled');
      }

      console.log('🔍 Starting BLE scan...');

      this.manager.startDeviceScan(
        null,
        { allowDuplicates: false },
        (error, device) => {
          if (error) {
            console.error('❌ Scan error:', error);
            onError(error);
            return;
          }

          if (device && device.name) {
            // Use display name (custom or advertised)
            const displayName = this.getDeviceDisplayName(device.id, device.name);
            
            console.log('📡 Found device:', displayName, device.id);
            onDeviceFound({
              id: device.id,
              name: displayName, // Custom name if available
              advertisedName: device.name, // Original advertised name
              rssi: device.rssi,
            });
          }
        }
      );
    } catch (error) {
      console.error('❌ Error starting scan:', error);
      onError(error);
    }
  }

  stopScan() {
    this.manager.stopDeviceScan();
    console.log('⏹ Stopped scanning');
  }

  async isDeviceConnected(deviceId) {
    try {
      const device = this.devices[deviceId];
      if (!device) return false;
      
      const connected = await device.isConnected();
      if (!connected) {
        delete this.devices[deviceId];
        delete this.buffers[deviceId];
      }
      return connected;
    } catch (error) {
      console.error('Error checking device connection:', error);
      return false;
    }
  }

  async connectToDevice(deviceId) {
    try {
      console.log('🔗 Connecting to device:', deviceId);

      const device = await this.manager.connectToDevice(deviceId, {
        requestMTU: 512,
      });

      console.log('✓ Connected, discovering services...');

      await device.discoverAllServicesAndCharacteristics();

      console.log('✓ Services discovered');

      this.devices[deviceId] = device;
      this.buffers[deviceId] = '';

      device.onDisconnected((error, disconnectedDevice) => {
        const displayName = this.getDeviceDisplayName(deviceId, disconnectedDevice?.name);
        console.log('📡 Device disconnected:', displayName);
        delete this.devices[deviceId];
        delete this.buffers[deviceId];
        this.notifyListeners({ 
          type: 'DISCONNECTED',
          deviceId: deviceId,
          deviceName: displayName
        });
      });

      this.startListening(deviceId);

      // Use display name for connection event
      const displayName = this.getDeviceDisplayName(deviceId, device.name);
      console.log('📢 Broadcasting DEVICE_CONNECTED event for:', displayName);
      this.notifyListeners({
        type: 'DEVICE_CONNECTED',
        deviceId: deviceId,
        deviceName: displayName
      });

      await new Promise(resolve => setTimeout(resolve, 1500));
      
      console.log('🔄 Auto-requesting adherence and logs data...');
      
      try {
        await this.requestAdherence(deviceId);
        console.log('✓ Adherence request sent');
        
        await new Promise(resolve => setTimeout(resolve, 800));
        
        await this.requestLogs(deviceId);
        console.log('✓ Logs request sent');
        
        await new Promise(resolve => setTimeout(resolve, 800));
        
        console.log('⏰ Auto-syncing time...');
        await this.syncTimeWithDevice(deviceId);
        console.log('✓ Time sync request sent');
        
        console.log('✅ Auto-request completed for', displayName);
      } catch (error) {
        console.error('⚠️ Error in auto-request (non-fatal):', error);
      }

      return device;
    } catch (error) {
      console.error('❌ Connection error:', error);
      delete this.devices[deviceId];
      delete this.buffers[deviceId];
      throw error;
    }
  }

  startListening(deviceId) {
    const device = this.devices[deviceId];
    if (!device) return;

    console.log(`👂 Setting up monitoring for device: ${deviceId}`);

    device.monitorCharacteristicForService(
      SERVICE_UUID,
      CHARACTERISTIC_UUID,
      (error, characteristic) => {
        if (error) {
          console.error('❌ Monitor error:', error);
          return;
        }

        if (characteristic?.value) {
          try {
            const decoded = base64.decode(characteristic.value);
            this.buffers[deviceId] += decoded;
            const lines = this.buffers[deviceId].split('\n');
            this.buffers[deviceId] = lines.pop() || '';
            
            lines.forEach(line => {
              const trimmed = line.trim();
              if (trimmed) {
                this.processMessage(trimmed, deviceId);
              }
            });
          } catch (error) {
            console.error('❌ Error processing data:', error);
          }
        }
      }
    );
  }

  processMessage(message, deviceId) {
    try {
      const json = JSON.parse(message);
      
      console.log(`📨 Received from device ${deviceId}:`, json.cmd || json.status);
      
      // Always use display name (custom or advertised)
      const deviceName = this.getDeviceName(deviceId);
      
      switch (json.cmd) {
        case 'TIME_SYNCED':
          console.log('✅ Time sync confirmed:', json.datetime);
          this.notifyListeners({
            type: 'TIME_SYNCED',
            deviceId: deviceId,
            deviceName: deviceName,
            timestamp: json.timestamp,
            datetime: json.datetime,
            time_set: json.time_set
          });
          break;

        case 'LOGS_DATA':
          const alarmLogs = json.logs || json.data?.logs || [];
          console.log(`📋 LOGS_DATA received from ${deviceName}, count: ${alarmLogs.length}`);
          
          const validAlarmLogs = alarmLogs.filter(log => {
            const hasRequiredFields = log.medication_name || log.medication;
            if (!hasRequiredFields) {
              console.warn('⚠️ Skipping invalid log entry:', log);
            }
            return hasRequiredFields;
          });
          
          this.notifyListeners({
            type: 'LOGS_DATA',
            deviceId,
            deviceName: deviceName,
            logs: validAlarmLogs,
            count: validAlarmLogs.length,
            rawCount: alarmLogs.length
          });
          break;

          
            case 'TIME_LAG_LOGS_DATA':
              const timeLagLogs = json.logs || json.data?.logs || [];
              console.log(`⚠️ TIME_LAG_LOGS_DATA received from ${deviceName}, count: ${timeLagLogs.length}`);
              
              const validTimeLagLogs = timeLagLogs.filter(log => {
                const hasRequiredFields = log.old_time && log.new_time && log.time_diff_seconds;
                if (!hasRequiredFields) {
                  console.warn('⚠️ Skipping invalid time lag log:', log);
                }
                return hasRequiredFields;
              });
              
              const hasSignificantLag = validTimeLagLogs.some(log => 
                Math.abs(log.time_diff_seconds) > 300
              );
              
              this.notifyListeners({
                type: 'TIME_LAG_LOGS_DATA',
                deviceId,
                deviceName: deviceName,
                logs: validTimeLagLogs,
                count: validTimeLagLogs.length,
                rawCount: timeLagLogs.length,
                hasSignificantLag: hasSignificantLag,
                maxTimeDiff: validTimeLagLogs.length > 0 
                  ? Math.max(...validTimeLagLogs.map(l => Math.abs(l.time_diff_seconds))) 
                  : 0
              });
              break;


        case 'STORAGE_LOGS_DATA':
          const storageLogs = json.logs || json.data?.logs || [];
          console.log(`📦 STORAGE_LOGS_DATA received from ${deviceName}, count: ${storageLogs.length}`);
          
          const validStorageLogs = storageLogs.filter(log => log.medication_name || log.medication);
          
          this.notifyListeners({
            type: 'STORAGE_LOGS_DATA',
            deviceId,
            deviceName: deviceName,
            logs: validStorageLogs,
            count: validStorageLogs.length,
            rawCount: storageLogs.length
          });
          break;

        case 'SYNC_LOGS_DATA':
          const syncLogs = json.logs || json.data?.logs || [];
          console.log(`🔄 SYNC_LOGS_DATA received from ${deviceName}, count: ${syncLogs.length}`);
          
          const validSyncLogs = syncLogs.filter(log => log.medication_name || log.medication || log.action);
          
          this.notifyListeners({
            type: 'SYNC_LOGS_DATA',
            deviceId,
            deviceName: deviceName,
            logs: validSyncLogs,
            count: validSyncLogs.length,
            rawCount: syncLogs.length
          });
          break;

        case 'ADHERENCE_DATA':
          console.log(`📊 Raw adherence data from ${deviceName}:`, json.data);
          
          const rawData = json.data || {};
          
          const adherenceData = {
            type: 'ADHERENCE_DATA',
            deviceId,
            deviceName: deviceName,
            data: {
              percentage: parseFloat(rawData.percentage || rawData.adherenceRate || 0),
              adherenceRate: parseFloat(rawData.percentage || rawData.adherenceRate || 0),
              weeklyProgress: parseFloat(rawData.weeklyProgress || rawData.weeklyAdherence || 0),
              weeklyAdherence: parseFloat(rawData.weeklyProgress || rawData.weeklyAdherence || 0),
              takenToday: parseInt(rawData.takenToday || rawData.taken || 0),
              missedToday: parseInt(rawData.missedToday || rawData.missed || 0),
              snoozedToday: parseInt(rawData.snoozedToday || rawData.snoozed || 0),
              dismissedToday: parseInt(rawData.dismissedToday || rawData.dismissed || 0),
              taken: parseInt(rawData.takenToday || rawData.taken || 0),
              missed: parseInt(rawData.missedToday || rawData.missed || 0),
              snoozed: parseInt(rawData.snoozedToday || rawData.snoozed || 0),
              dismissed: parseInt(rawData.dismissedToday || rawData.dismissed || 0),
              total_alarms: parseInt(rawData.total_alarms || 0),
              perfect_takes: parseInt(rawData.perfect_takes || 0),
              snoozed_takes: parseInt(rawData.snoozed_takes || 0),
              missed_takes: parseInt(rawData.missed_takes || 0),
              status: rawData.status || 'Unknown',
              currentStreak: parseInt(rawData.currentStreak || rawData.streak || 0),
              streak: parseInt(rawData.currentStreak || rawData.streak || 0),
              totalMedications: parseInt(rawData.totalMedications || rawData.activeMedications || 0),
              activeMedications: parseInt(rawData.totalMedications || rawData.activeMedications || 0),
              topMedications: Array.isArray(rawData.topMedications) ? rawData.topMedications : [],
              _raw: rawData,
              _receivedAt: new Date().toISOString()
            }
          };
          
          this.notifyListeners(adherenceData);
          break;

        case 'MEDS_DATA':
          const medications = Array.isArray(json.medications) ? json.medications : [];
          console.log(`💊 MEDS_DATA received from ${deviceName}, count: ${medications.length}`);
          
          this.notifyListeners({
            type: 'MEDS_DATA',
            deviceId,
            deviceName: deviceName,
            medications: medications,
            count: json.count || medications.length
          });
          break;

        case 'SYNC_RESPONSE':
          console.log(`✓ Sync response from ${deviceName}:`, json.accepted ? 'ACCEPTED' : 'DECLINED');
          this.notifyListeners({
            type: 'SYNC_RESPONSE',
            deviceId,
            deviceName: deviceName,
            accepted: json.accepted,
            medication_id: json.medication_id,
            message: json.message
          });
          break;

        case 'SET_DEVICE_NAME':
  console.log(`✅ Device name update response from ${deviceName}:`, json.status);
  
  if (json.status === 'success') {
    // Device confirmed the name change and will restart BLE
    console.log(`🔄 Device confirmed rename to: "${json.new_name}"`);
    console.log(`⚠️ Device will disconnect and reconnect with new name`);
    
    // Update local mapping with the new name
    const userId = this.currentUserId;
    if (userId && json.new_name) {
      this.deviceNameMap.set(deviceId, json.new_name);
      
      // Save to AsyncStorage
      const mappingKey = `device_name_mappings_${userId}`;
      const mappings = Object.fromEntries(this.deviceNameMap);
      AsyncStorage.setItem(mappingKey, JSON.stringify(mappings))
        .then(() => console.log('✅ Updated device name mapping after confirmation'))
        .catch(err => console.warn('⚠️ Could not update mapping:', err));
    }
    
    this.notifyListeners({
      type: 'SET_DEVICE_NAME_RESPONSE',
      deviceId,
      deviceName: json.new_name, // Use the new name from response
      status: 'success',
      new_name: json.new_name,
      message: json.message || 'Device renamed successfully',
      willDisconnect: true // Flag to indicate device will disconnect
    });
  } else {
    // Error response from device
    console.error(`❌ Device rename failed:`, json.message);
    this.notifyListeners({
      type: 'SET_DEVICE_NAME_RESPONSE',
      deviceId,
      deviceName: deviceName,
      status: 'error',
      new_name: json.new_name,
      message: json.message || 'Failed to rename device'
    });
  }
  break;

        default:
          if (json.status === 'success') {
            this.notifyListeners({
              type: 'SUCCESS',
              deviceId,
              deviceName: deviceName,
              command: json.cmd
            });
          } else if (json.status === 'error') {
            this.notifyListeners({
              type: 'ERROR',
              deviceId,
              deviceName: deviceName,
              message: json.message || 'Unknown error',
              error: json.message || 'Unknown error'
            });
          }
      }
    } catch (error) {
      console.error('❌ Error parsing JSON:', error, 'Message:', message);
    }
  }

async requestTimeLagLogs(deviceId = null) {
  if (deviceId) {
    await this.sendCommandToDevice(deviceId, { cmd: 'GET_TIME_LAG_LOGS' });
  } else {
    await this.broadcastCommand({ cmd: 'GET_TIME_LAG_LOGS' });
  }
}

// Optional: Clear time lag logs from device
async clearTimeLagLogs(deviceId = null) {
  if (deviceId) {
    await this.sendCommandToDevice(deviceId, { cmd: 'CLEAR_TIME_LAG_LOGS' });
  } else {
    await this.broadcastCommand({ cmd: 'CLEAR_TIME_LAG_LOGS' });
  }
}

  async disconnectFromDevice(deviceId) {
    try {
      const device = this.devices[deviceId];
      if (device) {
        console.log(`🔌 Initiating disconnect from ${deviceId}...`);
        
        await device.cancelConnection();
        await new Promise(resolve => setTimeout(resolve, 500));
        
        delete this.devices[deviceId];
        delete this.buffers[deviceId];
        
        console.log(`✓ Disconnected from ${deviceId}`);
      }
    } catch (error) {
      console.error('❌ Disconnect error:', error);
      delete this.devices[deviceId];
      delete this.buffers[deviceId];
      throw error;
    }
  }

  monitorDeviceConnection(deviceId, callback) {
  if (!deviceId || !callback) {
    console.warn('⚠️ Invalid parameters for monitorDeviceConnection');
    return { remove: () => {} };
  }

  const device = this.devices[deviceId];
  
  if (!device) {
    console.warn(`⚠️ Device ${deviceId} not found in connected devices`);
    return { remove: () => {} };
  }

  try {
    // Use onDisconnected from react-native-ble-plx
    // This returns a Subscription object with a remove() method
    const subscription = device.onDisconnected((error, disconnectedDevice) => {
      console.log(`📡 Disconnection monitor triggered for ${deviceId}`, error ? `(Error: ${error})` : '');
      
      // Clean up internal state
      delete this.devices[deviceId];
      delete this.buffers[deviceId];
      
      // Call the provided callback
      if (typeof callback === 'function') {
        try {
          callback(error, disconnectedDevice);
        } catch (callbackError) {
          console.error('❌ Error in disconnect callback:', callbackError);
        }
      }
    });

    // Return object with remove method (Subscription already has this, but ensure it exists)
    return {
      remove: () => {
        try {
          if (subscription && typeof subscription.remove === 'function') {
            subscription.remove();
            console.log(`✓ Removed disconnection monitor for ${deviceId}`);
          }
        } catch (error) {
          console.error('❌ Error removing disconnection monitor:', error);
        }
      }
    };
  } catch (error) {
    console.error('❌ Error setting up disconnection monitor:', error);
    return { 
      remove: () => {
        console.warn('Monitor cleanup failed - no valid subscription');
      }
    };
  }
}

  async getConnectedDevices() {
    try {
      const connectedDevices = [];
      for (const [deviceId, device] of Object.entries(this.devices)) {
        try {
          const isConnected = await device.isConnected();
          if (isConnected) {
            connectedDevices.push(device);
          } else {
            delete this.devices[deviceId];
            delete this.buffers[deviceId];
          }
        } catch (error) {
          console.error(`Error checking connection for ${deviceId}:`, error);
          delete this.devices[deviceId];
          delete this.buffers[deviceId];
        }
      }
      return connectedDevices;
    } catch (error) {
      console.error('❌ Error getting connected devices:', error);
      return [];
    }
  }

  async sendCommandToDevice(deviceId, command) {
    const device = this.devices[deviceId];
    if (!device) {
      throw new Error(`Device ${deviceId} is not connected`);
    }

    try {
      const json = JSON.stringify(command);
      const encoded = base64.encode(json + '\n');
      
      await device.writeCharacteristicWithResponseForService(
        SERVICE_UUID,
        CHARACTERISTIC_UUID,
        encoded
      );
      
      console.log(`📤 Sent to device ${deviceId}:`, command.cmd || command.status);
    } catch (error) {
      console.error(`❌ Error sending command to ${deviceId}:`, error);
      throw error;
    }
  }

  async broadcastCommand(command) {
    const deviceIds = Object.keys(this.devices);
    
    if (deviceIds.length === 0) {
      throw new Error('No devices connected');
    }

    console.log(`📢 Broadcasting to ${deviceIds.length} device(s):`, command.cmd || command.status);

    try {
      const results = await Promise.allSettled(
        deviceIds.map(deviceId => this.sendCommandToDevice(deviceId, command))
      );

      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      console.log(`✓ Broadcast complete: ${successful} succeeded, ${failed} failed`);

      return {
        total: deviceIds.length,
        successful,
        failed,
        results
      };
    } catch (error) {
      console.error('❌ Error broadcasting command:', error);
      throw error;
    }
  }

async syncMedicationToDevice(medicine, deviceId) {
  if (!medicine || !deviceId) {
    throw new Error('Medicine and deviceId are required');
  }

  try {
    // Extract first reminder time
    const firstReminder = medicine.reminderTimes?.[0] || '12:00 PM';
    const [time, meridiem] = firstReminder.split(' ');
    let [hours, minutes] = time.split(':').map(Number);

    // Convert to 24-hour format
    if (meridiem?.toUpperCase() === 'PM' && hours < 12) {
      hours += 12;
    } else if (meridiem?.toUpperCase() === 'AM' && hours === 12) {
      hours = 0;
    }

    const syncCommand = {
      cmd: 'SYNC_MED',
      medication_id: medicine.id,
      name: medicine.name,
      dosage: medicine.dosage,
      hour: hours,
      minute: minutes,
      frequency: medicine.frequency || 'Daily',
      days: medicine.days || 'Daily',
      pill_quantity: medicine.currentQuantity || medicine.pill_quantity || 0,
      take_with_food: medicine.takeWithFood || false,
      start_date: medicine.startDate || null,
      end_date: medicine.endDate || null
    };

    console.log(`📤 Syncing medication to device ${deviceId}:`, syncCommand);

    // ✅ FIX: Subscribe FIRST, then send command (just like AlertSettings.js)
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        unsubscribe();
        reject(new Error('Sync timeout - no response from device'));
      }, 10000); // 10 second timeout

      // Subscribe to response BEFORE sending command
      const unsubscribe = this.subscribe((data) => {
        // Only check type and deviceId (not medication_id)
        if (data.type === 'SYNC_RESPONSE' && data.deviceId === deviceId) {
          clearTimeout(timeout);
          unsubscribe();
          
          console.log(`✅ Sync response received from ${deviceId}:`, 
            data.accepted ? 'ACCEPTED' : 'DECLINED');
          
          resolve(data);
        }
      });

      // NOW send the command (after subscription is active)
      this.sendCommandToDevice(deviceId, syncCommand)
        .catch((error) => {
          clearTimeout(timeout);
          unsubscribe();
          reject(error);
        });
    });
  } catch (error) {
    console.error('❌ Error in syncMedicationToDevice:', error);
    throw error;
  }
}

  async requestAdherence(deviceId = null) {
    if (deviceId) {
      await this.sendCommandToDevice(deviceId, { cmd: 'GET_ADHERENCE' });
    } else {
      await this.broadcastCommand({ cmd: 'GET_ADHERENCE' });
    }
  }

  async requestLogs(deviceId = null) {
    if (deviceId) {
      await this.sendCommandToDevice(deviceId, { cmd: 'GET_LOGS' });
    } else {
      await this.broadcastCommand({ cmd: 'GET_LOGS' });
    }
  }

  async requestStorageLogs(deviceId = null) {
    if (deviceId) {
      await this.sendCommandToDevice(deviceId, { cmd: 'GET_STORAGE_LOGS' });
    } else {
      await this.broadcastCommand({ cmd: 'GET_STORAGE_LOGS' });
    }
  }

  async requestSyncLogs(deviceId = null) {
    if (deviceId) {
      await this.sendCommandToDevice(deviceId, { cmd: 'GET_SYNC_LOGS' });
    } else {
      await this.broadcastCommand({ cmd: 'GET_SYNC_LOGS' });
    }
  }

  async requestMedications(deviceId = null) {
    if (deviceId) {
      await this.sendCommandToDevice(deviceId, { cmd: 'GET_MEDS' });
    } else {
      await this.broadcastCommand({ cmd: 'GET_MEDS' });
    }
  }

  subscribe(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  notifyListeners(data) {
    this.listeners.forEach(callback => {
      try {
        callback(data);
      } catch (error) {
        console.error('❌ Error in listener callback:', error);
      }
    });
  }

  getConnectionStatus() {
    const connectedDeviceIds = Object.keys(this.devices);
    return {
      isConnected: connectedDeviceIds.length > 0,
      deviceCount: connectedDeviceIds.length,
      devices: connectedDeviceIds.map(id => ({
        name: this.getDeviceName(id), // Uses custom name if available
        id: id
      }))
    };
  }

  destroy() {
    Object.values(this.devices).forEach(device => {
      device.cancelConnection().catch(console.error);
    });
    this.manager.destroy();
    this.devices = {};
    this.buffers = {};
    this.listeners = [];
    this.deviceNameMap.clear();
    console.log('✓ BluetoothService destroyed');
  }
}

export default new BluetoothService();