import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BluetoothService from '../services/BluetoothService';
import FirestoreDataService from '../services/FirestoreDataService';
import { auth } from '../services/firebaseConfig';

const STORAGE_KEY = '@medication_logs';
const STORAGE_LOGS_KEY = '@storage_logs';
const SYNC_LOGS_KEY = '@sync_logs';
const TIME_LAG_LOGS_KEY = '@time_lag_logs';
const getLogPushNotificationKey = (uid) => `log_push_notifications_${uid}`;

export default function LogScreen({ navigation }) {
  const [savedLogs, setSavedLogs] = useState([]);
  const [savedStorageLogs, setSavedStorageLogs] = useState([]);
  const [savedSyncLogs, setSavedSyncLogs] = useState([]);
  const [newLogs, setNewLogs] = useState([]);
  const [newStorageLogs, setNewStorageLogs] = useState([]);
  const [newSyncLogs, setNewSyncLogs] = useState([]);
  const [savedTimeLagLogs, setSavedTimeLagLogs] = useState([]);
  const [newTimeLagLogs, setNewTimeLagLogs] = useState([]);
  const [activeTab, setActiveTab] = useState('saved');
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [connectedDevices, setConnectedDevices] = useState([]);
  const [timeLagWarningVisible, setTimeLagWarningVisible] = useState(false);
  const [timeLagWarningData, setTimeLagWarningData] = useState(null);

  useEffect(() => {
    const unsubscribe = BluetoothService.subscribe(handleBluetoothData);
    checkConnection();
    loadSavedLogs();
    loadSavedStorageLogs();
    loadSavedSyncLogs();
    loadSavedTimeLagLogs();

    return () => {
      unsubscribe();
    };
  }, []);

  const saveLogPushNotification = async (deviceIds, allLogs) => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      const LOG_PUSH_KEY = getLogPushNotificationKey(user.uid);
      
      const logsByDevice = {};
      allLogs.forEach(log => {
        const deviceId = log.deviceId || 'unknown';
        if (!logsByDevice[deviceId]) {
          logsByDevice[deviceId] = {
            deviceId: deviceId,
            deviceName: log.deviceName || 'Unknown Device',
            logs: []
          };
        }
        logsByDevice[deviceId].logs.push(log);
      });

      const notifications = Object.values(logsByDevice).map(deviceData => {
        const medications = {
          taken: [],
          dismissed: [],
          snoozed: []
        };
        
        const timeLagEvents = [];
        let hasSignificantTimeLag = false;
        
        deviceData.logs.forEach(log => {
          // Handle time lag logs
          if (log.logType === 'time_lag' || log.time_diff_seconds !== undefined) {
            const timeDiffMinutes = Math.floor(Math.abs(log.time_diff_seconds || 0) / 60);
            const isSignificant = Math.abs(log.time_diff_seconds || 0) > 300;
            
            if (isSignificant) {
              hasSignificantTimeLag = true;
            }
            
            timeLagEvents.push({
              old_time: log.old_time,
              new_time: log.new_time,
              time_diff_seconds: log.time_diff_seconds,
              time_diff_minutes: timeDiffMinutes,
              timestamp: log.timestamp || log.savedAt || Date.now() / 1000,
              isSignificant: isSignificant
            });
            return;
          }
          
          // Handle regular medication logs
          const action = (log.action || '').toLowerCase();
          const medName = log.medication_name || log.medication || 'Unknown Med';
          const actionTimestamp = log.timestamp || log.savedAt || Date.now() / 1000;
          
          if (action === 'taken') {
            medications.taken.push({
              name: medName,
              timestamp: actionTimestamp
            });
          } else if (action === 'dismissed' || action === 'missed') {
            medications.dismissed.push({
              name: medName,
              timestamp: actionTimestamp
            });
          } else if (action === 'snoozed' || action === 'auto-snoozed') {
            medications.snoozed.push({
              name: medName,
              timestamp: actionTimestamp
            });
          }
        });

        const pushTime = new Date().toISOString();
        
        return {
          id: `logpush_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${deviceData.deviceId}`,
          deviceId: deviceData.deviceId,
          deviceName: deviceData.deviceName,
          timestamp: pushTime,
          pushTime: pushTime,
          logCount: deviceData.logs.length,
          taken: medications.taken.length,
          dismissed: medications.dismissed.length,
          snoozed: medications.snoozed.length,
          medications: medications,
          timeLagEvents: timeLagEvents,
          timeLagCount: timeLagEvents.length,
          hasSignificantTimeLag: hasSignificantTimeLag,
          read: false,
          type: 'log_push'
        }; 
      });

      // Save to AsyncStorage
      const existing = await AsyncStorage.getItem(LOG_PUSH_KEY);
      const existingNotifications = existing ? JSON.parse(existing) : [];
      const updatedNotifications = [...notifications, ...existingNotifications];
    
      await AsyncStorage.setItem(LOG_PUSH_KEY, JSON.stringify(updatedNotifications));
      
      // Save to Firestore
      try {
        await FirestoreDataService.saveMultipleNotificationLogs(user.uid, notifications);
        console.log(`✅ Saved ${notifications.length} notification log(s) to Firestore`);
      } catch (firestoreError) {
        console.error('⚠️ Failed to save to Firestore, but local save succeeded:', firestoreError);
      }
      
      console.log(`✅ Saved ${notifications.length} log push notification(s) locally`);
      
      deviceIds.forEach(deviceId => {
        BluetoothService.notifyListeners({
          type: 'LOGS_SAVED',
          deviceId: deviceId,
          timestamp: Date.now()
        });
      });
      
    } catch (error) {
      console.error('Failed to save log push notification:', error);
    }
  };

  const loadSavedTimeLagLogs = async () => {
    try {
      const logsJson = await AsyncStorage.getItem(TIME_LAG_LOGS_KEY);
      if (logsJson) {
        const logs = JSON.parse(logsJson);
        setSavedTimeLagLogs(logs);
      }
    } catch (error) {
      console.error('Error loading saved time lag logs:', error);
    }
  };

  const saveTimeLagLogsToStorage = async (logsToSave) => {
    try {
      const existingLogsJson = await AsyncStorage.getItem(TIME_LAG_LOGS_KEY);
      let existingLogs = existingLogsJson ? JSON.parse(existingLogsJson) : [];
      
      const newLogsWithMeta = logsToSave.map(log => ({
        ...log,
        id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        savedAt: Date.now()
      }));
      
      const updatedLogs = [...newLogsWithMeta, ...existingLogs];
      
      await AsyncStorage.setItem(TIME_LAG_LOGS_KEY, JSON.stringify(updatedLogs));
      setSavedTimeLagLogs(updatedLogs);
      
      return newLogsWithMeta.length;
    } catch (error) {
      console.error('Error saving time lag logs:', error);
      throw error;
    }
  };

  const loadSavedLogs = async () => {
    try {
      const logsJson = await AsyncStorage.getItem(STORAGE_KEY);
      if (logsJson) {
        const logs = JSON.parse(logsJson);
        setSavedLogs(logs);
      }
    } catch (error) {
      console.error('Error loading saved logs:', error);
    }
  };

  const loadSavedStorageLogs = async () => {
    try {
      const logsJson = await AsyncStorage.getItem(STORAGE_LOGS_KEY);
      if (logsJson) {
        const logs = JSON.parse(logsJson);
        setSavedStorageLogs(logs);
      }
    } catch (error) {
      console.error('Error loading saved storage logs:', error);
    }
  };

  const loadSavedSyncLogs = async () => {
    try {
      const logsJson = await AsyncStorage.getItem(SYNC_LOGS_KEY);
      if (logsJson) {
        const logs = JSON.parse(logsJson);
        setSavedSyncLogs(logs);
      }
    } catch (error) {
      console.error('Error loading saved sync logs:', error);
    }
  };

  const saveLogsToStorage = async (logsToSave) => {
    try {
      const existingLogsJson = await AsyncStorage.getItem(STORAGE_KEY);
      let existingLogs = existingLogsJson ? JSON.parse(existingLogsJson) : [];
      
      const newLogsWithMeta = logsToSave.map(log => ({
        ...log,
        id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        savedAt: Date.now()
      }));
      
      const updatedLogs = [...newLogsWithMeta, ...existingLogs];
      
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updatedLogs));
      setSavedLogs(updatedLogs);
      
      return newLogsWithMeta.length;
    } catch (error) {
      console.error('Error saving logs:', error);
      throw error;
    }
  };

  const saveStorageLogsToStorage = async (logsToSave) => {
    try {
      const existingLogsJson = await AsyncStorage.getItem(STORAGE_LOGS_KEY);
      let existingLogs = existingLogsJson ? JSON.parse(existingLogsJson) : [];
      
      const newLogsWithMeta = logsToSave.map(log => ({
        ...log,
        id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        savedAt: Date.now()
      }));
      
      const updatedLogs = [...newLogsWithMeta, ...existingLogs];
      
      await AsyncStorage.setItem(STORAGE_LOGS_KEY, JSON.stringify(updatedLogs));
      setSavedStorageLogs(updatedLogs);
      
      return newLogsWithMeta.length;
    } catch (error) {
      console.error('Error saving storage logs:', error);
      throw error;
    }
  };

  const saveSyncLogsToStorage = async (logsToSave) => {
    try {
      const existingLogsJson = await AsyncStorage.getItem(SYNC_LOGS_KEY);
      let existingLogs = existingLogsJson ? JSON.parse(existingLogsJson) : [];
      
      const newLogsWithMeta = logsToSave.map(log => ({
        ...log,
        id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        savedAt: Date.now()
      }));
      
      const updatedLogs = [...newLogsWithMeta, ...existingLogs];
      
      await AsyncStorage.setItem(SYNC_LOGS_KEY, JSON.stringify(updatedLogs));
      setSavedSyncLogs(updatedLogs);
      
      return newLogsWithMeta.length;
    } catch (error) {
      console.error('Error saving sync logs:', error);
      throw error;
    }
  };

  const saveLogsToFirestore = async (logs, deviceId, logType) => {
    const user = auth.currentUser;
    if (!user) {
      console.warn('No authenticated user, skipping Firestore save');
      return 0;
    }

    try {
      const count = await FirestoreDataService.saveMedicationLogs(
        user.uid,
        deviceId,
        logs,
        logType
      );
      return count;
    } catch (error) {
      console.error('Error saving logs to Firestore:', error);
      return 0;
    }
  };

  const checkConnection = async () => {
    try {
      const status = BluetoothService.getConnectionStatus();
      
      if (status.isConnected && status.devices) {
        setConnectedDevices(status.devices);
      } else {
        setConnectedDevices([]);
      }
    } catch (error) {
      console.error('Error checking connection:', error);
    }
  };

  const getDeviceName = (deviceId) => {
    const device = connectedDevices.find(d => d.id === deviceId);
    return device ? device.name : 'Unknown Device';
  };

 const syncLogsFromDevices = async () => {
  if (connectedDevices.length === 0) {
    Alert.alert('No Devices', 'No connected devices available to sync');
    return;
  }

  setIsSyncing(true);
  setSyncProgress('Initializing sync...');

  try {
    console.log(`🔄 Starting sync with ${connectedDevices.length} device(s)...`);
    
    for (let i = 0; i < connectedDevices.length; i++) {
      const device = connectedDevices[i];
      setSyncProgress(`Syncing ${device.name}... (${i + 1}/${connectedDevices.length})`);
      
      try {
        console.log(`📡 Requesting data from ${device.name}...`);
        
        await BluetoothService.requestAdherence(device.id);
        console.log('  ✓ Adherence request sent');
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        await BluetoothService.requestLogs(device.id);
        console.log('  ✓ Alarm logs request sent');
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        await BluetoothService.requestStorageLogs(device.id);
        console.log('  ✓ Storage logs request sent');
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        await BluetoothService.requestSyncLogs(device.id);
        console.log('  ✓ Sync logs request sent');
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        // ✅ ADD THIS: Request time lag logs
        await BluetoothService.requestTimeLagLogs(device.id);
        console.log('  ✓ Time lag logs request sent');
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        await BluetoothService.requestMedications(device.id);
        console.log('  ✓ Medications request sent');
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        console.log(`✅ All requests sent to ${device.name}`);
      } catch (error) {
        console.error(`⚠️ Error syncing with ${device.name}:`, error);
        setSyncProgress(`Error syncing ${device.name}: ${error.message}`);
      }
      
      if (i < connectedDevices.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    setSyncProgress('Waiting for all data to arrive...');
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    await loadSavedLogs();
    await loadSavedStorageLogs();
    await loadSavedSyncLogs();
    await loadSavedTimeLagLogs();
    
    setSyncProgress('Sync complete!');
    setActiveTab('new');
    
    Alert.alert(
      'Sync Complete', 
      `Successfully synced from ${connectedDevices.length} device(s)`
    );
    
  } catch (error) {
    console.error('❌ Sync error:', error);
    Alert.alert('Sync Failed', error.message || 'An error occurred during sync');
  } finally {
    setIsSyncing(false);
    setSyncProgress('');
  }
};

  const handleBluetoothData = async (data) => {
    console.log('📥 Received BLE data:', data.type, 'from device:', data.deviceId);
    
    switch (data.type) {
      case 'LOGS_DATA':
        const deviceName = data.deviceName || getDeviceName(data.deviceId);
        
        const receivedLogs = data.logs.map((log, index) => ({
          ...log,
          id: `temp_${Date.now()}_${index}`,
          logType: 'alarm',
          deviceId: data.deviceId,
          deviceName: deviceName,
          timestamp: log.timestamp
        }));
        
        setNewLogs(prev => [...receivedLogs, ...prev]);
        console.log(`✓ Received ${receivedLogs.length} logs from ${deviceName}`);
        break;
      
      case 'STORAGE_LOGS_DATA':
        const storageName = data.deviceName || getDeviceName(data.deviceId);
        const receivedStorageLogs = data.logs.map((log, index) => ({
          ...log,
          id: `temp_storage_${Date.now()}_${index}`,
          logType: 'storage',
          deviceId: data.deviceId,
          deviceName: storageName
        }));
        
        setNewStorageLogs(prev => [...receivedStorageLogs, ...prev]);
        console.log(`✓ Received ${receivedStorageLogs.length} storage logs from ${storageName}`);
        break;
      
      case 'SYNC_LOGS_DATA':
        const syncName = data.deviceName || getDeviceName(data.deviceId);
        const receivedSyncLogs = data.logs.map((log, index) => ({
          ...log,
          id: `temp_sync_${Date.now()}_${index}`,
          logType: 'sync',
          deviceId: data.deviceId,
          deviceName: syncName
        }));
        
        setNewSyncLogs(prev => [...receivedSyncLogs, ...prev]);
        console.log(`✓ Received ${receivedSyncLogs.length} sync logs from ${syncName}`);
        break;


case 'TIME_LAG_LOGS_DATA': {
  const timeLagLogs = json.logs || json.data?.logs || [];
  console.log(`⚠️ TIME_LAG_LOGS_DATA received from ${deviceName}, count: ${timeLagLogs.length}`);
  
  // ✅ FIX: Check for EITHER old_time/new_time OR saved_datetime/boot_datetime
  const validTimeLagLogs = timeLagLogs.filter(log => {
    const hasDatetimes = (log.old_time && log.new_time) || 
                        (log.saved_datetime && log.boot_datetime);
    const hasTimeLag = log.time_diff_seconds !== undefined || 
                       log.lag_seconds !== undefined;
    
    if (!hasDatetimes || !hasTimeLag) {
      console.warn('⚠️ Skipping invalid time lag log:', log);
      return false;
    }
    return true;
  });
  
  const hasSignificantLag = validTimeLagLogs.some(log => {
    const timeDiff = Math.abs(log.time_diff_seconds || log.lag_seconds || 0);
    return timeDiff > 300; // > 5 minutes
  });
  
  const maxTimeDiff = validTimeLagLogs.length > 0 
    ? Math.max(...validTimeLagLogs.map(l => 
        Math.abs(l.time_diff_seconds || l.lag_seconds || 0)
      )) 
    : 0;
  
  console.log(`✅ Valid time lag logs: ${validTimeLagLogs.length}, hasSignificantLag: ${hasSignificantLag}`);
  
  this.notifyListeners({
    type: 'TIME_LAG_LOGS_DATA',
    deviceId,
    deviceName: deviceName,
    logs: validTimeLagLogs,
    count: validTimeLagLogs.length,
    rawCount: timeLagLogs.length,
    hasSignificantLag: hasSignificantLag,
    maxTimeDiff: maxTimeDiff
  });
  break;
}

case 'DISCONNECTED':
  console.log('📡 Device', data.deviceId, 'disconnected');
  checkConnection();
  break;
    }
  };

const saveNewLogs = async () => {
  if (newLogs.length === 0 && newStorageLogs.length === 0 && 
      newSyncLogs.length === 0 && newTimeLagLogs.length === 0) {
    Alert.alert('No Logs', 'There are no new logs to save');
    return;
  }

  setIsLoading(true);
  try {
    let totalSaved = 0;
    let totalFirestoreSaved = 0;
    const deviceIds = new Set();
    const allLogsToNotify = [];
    
    // ... existing code for newLogs, newStorageLogs, newSyncLogs ...
    
    // ✅ ADD THIS: Save time lag logs
    if (newTimeLagLogs.length > 0) {
      const count = await saveTimeLagLogsToStorage(newTimeLagLogs);
      totalSaved += count;
      
      const deviceId = newTimeLagLogs[0]?.deviceId || 'unknown';
      const firestoreCount = await saveLogsToFirestore(newTimeLagLogs, deviceId, 'time_lag');
      totalFirestoreSaved += firestoreCount;
      
      newTimeLagLogs.forEach(log => {
        deviceIds.add(log.deviceId);
        allLogsToNotify.push(log);
      });
      setNewTimeLagLogs([]);
    }
    
    await saveLogPushNotification(Array.from(deviceIds), allLogsToNotify);
    
    setActiveTab('saved');
    Alert.alert('Success', `Saved logs complete`);
    
    console.log(`💾 Saved ${totalSaved} logs locally, ${totalFirestoreSaved} to Firestore`);
  } catch (error) {
    Alert.alert('Error', 'Failed to save logs: ' + error.message);
  } finally {
    setIsLoading(false);
  }
};

const discardNewLogs = () => {
  if (newLogs.length === 0 && newStorageLogs.length === 0 && 
      newSyncLogs.length === 0 && newTimeLagLogs.length === 0) return;

  Alert.alert(
    'Discard Logs',
    'Remove all new logs without saving?',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setNewLogs([]);
          setNewStorageLogs([]);
          setNewSyncLogs([]);
          setNewTimeLagLogs([]);  // ✅ ADD THIS
        }
      }
    ]
  );
};

const deleteAllSavedLogs = () => {
  Alert.alert(
    'Delete All Logs',
    'Permanently delete all saved logs? This cannot be undone.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete All',
        style: 'destructive',
        onPress: async () => {
          setIsLoading(true);
          try {
            await AsyncStorage.removeItem(STORAGE_KEY);
            await AsyncStorage.removeItem(STORAGE_LOGS_KEY);
            await AsyncStorage.removeItem(SYNC_LOGS_KEY);
            await AsyncStorage.removeItem(TIME_LAG_LOGS_KEY);  // ✅ Already here
            
            setSavedLogs([]);
            setSavedStorageLogs([]);
            setSavedSyncLogs([]);
            setSavedTimeLagLogs([]);  // ✅ Already here
            
            connectedDevices.forEach(device => {
              BluetoothService.notifyListeners({
                type: 'LOGS_SAVED',
                deviceId: device.id,
                timestamp: Date.now()
              });
            });

            Alert.alert('Success', 'All logs deleted');
          } catch (error) {
            Alert.alert('Error', 'Failed to delete logs: ' + error.message);
          } finally {
            setIsLoading(false);
          }
        }
      }
    ]
  );
};

  const onRefresh = async () => {
    setRefreshing(true);
    await checkConnection();
    await loadSavedLogs();
    await loadSavedStorageLogs();
    await loadSavedSyncLogs();
    await loadSavedTimeLagLogs();
    setTimeout(() => setRefreshing(false), 500);
  };

  const formatDateTime = (timestamp) => {
    const ts = timestamp > 10000000000 ? timestamp : timestamp * 1000;
    const date = new Date(ts);
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const getLogIcon = (logType) => {
    switch (logType) {
      case 'alarm': return 'notifications';
      case 'storage': return 'cube';
      case 'sync': return 'sync';
      case 'time_lag': return 'time';
      default: return 'document';
    }
  };

  const getLogColor = (logType) => {
    switch (logType) {
      case 'alarm': return '#3b82f6';
      case 'storage': return '#10b981';
      case 'sync': return '#9D4EDD';
      case 'time_lag': return '#f59e0b';
      default: return '#6b7280';
    }
  };

  const getActionColor = (action) => {
    switch (action?.toLowerCase()) {
      case 'taken': return '#10b981';
      case 'snoozed':
      case 'auto-snoozed': return '#f59e0b';
      case 'dismissed':
      case 'missed': return '#ef4444';
      case 'opened': return '#3b82f6';
      case 'closed': return '#6b7280';
      default: return '#6b7280';
    }
  };

const renderLog = ({ item, index }) => {
  const logColor = getLogColor(item.logType);
  
  if (item.logType === 'time_lag') {
    // ✅ FIX: Handle missing timestamp more gracefully
    const timestamp = item.timestamp || 
                      item.savedAt || 
                      item.saved_timestamp || 
                      item.boot_timestamp ||
                      Math.floor(Date.now() / 1000);
    
    // Calculate time difference
    const timeDiffSeconds = Math.abs(item.time_diff_seconds || 0);
    const timeDiffMinutes = Math.floor(timeDiffSeconds / 60);
    const timeDiffSecsRemainder = Math.round(timeDiffSeconds % 60);
    const isSignificant = timeDiffSeconds > 300; // > 5 minutes
    
    // Direction indicator
    const direction = item.time_diff_seconds >= 0 ? '⏫ AHEAD' : '⏬ BEHIND';
      
    return (
      <View style={[styles.logCard, isSignificant && styles.warningLogCard]}>
        {/* Header */}
        <View style={styles.logHeader}>
          <View style={[styles.logIconCircle, { backgroundColor: logColor + '20' }]}>
            <Ionicons name="time" size={20} color={logColor} />
          </View>
          
          <View style={styles.logHeaderText}>
            <Text style={styles.medicationName}>⏰ Time Sync Event</Text>
            <Text style={styles.dosageText}>Device time was adjusted</Text>
          </View>

          {item.deviceName && (
            <View style={styles.deviceChip}>
              <Text style={styles.deviceChipText}>{item.deviceName}</Text>
            </View>
          )}
        </View>

        {/* Warning Badge */}
        {isSignificant && (
          <View style={[styles.actionBadge, { backgroundColor: '#ef4444' }]}>
            <Text style={styles.actionText}>⚠️ Significant Time Difference</Text>
          </View>
        )}

        {/* Time Lag Details Card */}
        <View style={styles.timeLagDetails}>
          {/* Old Time */}
          <View style={styles.timeLagRow}>
            <Text style={styles.timeLagLabel}>📍 Old Time:</Text>
            <Text style={styles.timeLagValue}>
              {item.old_time || 
               item.saved_datetime ||
               (item.saved_timestamp ? new Date(item.saved_timestamp * 1000).toLocaleString() : 'N/A')}
            </Text>
          </View>

          {/* New Time */}
          <View style={styles.timeLagRow}>
            <Text style={styles.timeLagLabel}>🔄 New Time:</Text>
            <Text style={styles.timeLagValue}>
              {item.new_time || 
               item.boot_datetime ||
               (item.boot_timestamp ? new Date(item.boot_timestamp * 1000).toLocaleString() : 'N/A')}
            </Text>
          </View>

          {/* Time Difference */}
          <View style={styles.timeLagRow}>
            <Text style={styles.timeLagLabel}>📊 Difference:</Text>
            <Text style={[styles.timeLagValue, isSignificant && styles.warningText]}>
              {direction} • {timeDiffMinutes}m {timeDiffSecsRemainder}s
            </Text>
          </View>

          {/* Lag Hours/Minutes if available */}
          {(item.hours > 0 || item.minutes > 0) && (
            <View style={styles.timeLagRow}>
              <Text style={styles.timeLagLabel}>⏱️ Total Lag:</Text>
              <Text style={styles.timeLagValue}>
                {item.hours > 0 ? `${item.hours}h ` : ''}{item.minutes}m
              </Text>
            </View>
          )}

          {/* Status */}
          {item.was_synced !== undefined && (
            <View style={styles.timeLagRow}>
              <Text style={styles.timeLagLabel}>✔️ Status:</Text>
              <Text style={styles.timeLagValue}>
                {item.was_synced ? '✅ Synced' : '⏳ Not Synced'}
              </Text>
            </View>
          )}

          {/* Direction if available */}
          {item.direction && (
            <View style={styles.timeLagRow}>
              <Text style={styles.timeLagLabel}>🧭 Direction:</Text>
              <Text style={styles.timeLagValue}>
                {item.direction === 'ahead' ? '⏫ Device was ahead' : '⏬ Device was behind'}
              </Text>
            </View>
          )}

          {/* Description if available */}
          {item.description && (
            <View style={styles.timeLagRow}>
              <Text style={styles.timeLagLabel}>📝 Details:</Text>
              <Text style={styles.timeLagValue}>{item.description}</Text>
            </View>
          )}

          {/* Synced Time if available */}
          {item.synced_timestamp > 0 && (
            <View style={styles.timeLagRow}>
              <Text style={styles.timeLagLabel}>🔐 Synced At:</Text>
              <Text style={styles.timeLagValue}>
                {new Date(item.synced_timestamp * 1000).toLocaleString()}
              </Text>
            </View>
          )}
        </View>

        {/* Footer - Show when event was recorded/received */}
        <View style={styles.logFooter}>
          <Text style={styles.timestampText}>
            {timestamp > 0 ? formatDateTime(timestamp) : 'Timestamp unavailable'}
          </Text>
          {item.id && (
            <Text style={styles.footerChip}>• ID: {item.id.substring(0, 8)}</Text>
          )}
        </View>
      </View>
    );
  }
    
  // Regular log rendering (alarm, storage, sync) - unchanged
  return (
    <View style={styles.logCard}>
      <View style={styles.logHeader}>
        <View style={[styles.logIconCircle, { backgroundColor: logColor + '20' }]}>
          <Ionicons name={getLogIcon(item.logType)} size={20} color={logColor} />
        </View>
        
        <View style={styles.logHeaderText}>
          <Text style={styles.medicationName}>{item.medication_name || item.medication}</Text>
          <Text style={styles.dosageText}>{item.dosage}</Text>
        </View>

        {item.deviceName && (
          <View style={styles.deviceChip}>
            <Text style={styles.deviceChipText}>{item.deviceName}</Text>
          </View>
        )}
      </View>

      {item.action && item.logType !== 'sync' && (
        <View style={[styles.actionBadge, { backgroundColor: getActionColor(item.action) }]}>
          <Text style={styles.actionText}>{item.action}</Text>
        </View>
      )}

      {item.logType === 'sync' && item.action && (
        <View style={[styles.syncBadge, { backgroundColor: logColor }]}>
          <Text style={styles.syncBadgeText}>{item.action}</Text>
        </View>
      )}

      <View style={styles.logFooter}>
        <Text style={styles.timestampText}>
          {formatDateTime(item.timestamp)}
        </Text>
        
        {item.snooze_count > 0 && (
          <Text style={styles.footerChip}>• Snoozed {item.snooze_count}x</Text>
        )}
        
        {(item.pill_count > 0 || item.pill_quantity > 0) && (
          <Text style={styles.footerChip}>
            • {item.pill_count || item.pill_quantity} pills
          </Text>
        )}
      </View>
    </View>
  );
};

  const currentLogs = activeTab === 'saved'
    ? [...savedLogs, ...savedStorageLogs, ...savedSyncLogs, ...savedTimeLagLogs].sort((a, b) => b.timestamp - a.timestamp)
    : [...newLogs, ...newStorageLogs, ...newSyncLogs, ...newTimeLagLogs].sort((a, b) => b.timestamp - a.timestamp);

  const totalNewLogs = newLogs.length + newStorageLogs.length + newSyncLogs.length + newTimeLagLogs.length;
  const totalSavedLogs = savedLogs.length + savedStorageLogs.length + savedSyncLogs.length + savedTimeLagLogs.length;

  const deviceStats = connectedDevices.length > 0 ? 
    currentLogs.reduce((acc, log) => {
      const deviceId = log.deviceId || 'unknown';
      if (!acc[deviceId]) {
        acc[deviceId] = { name: log.deviceName || 'Unknown', count: 0 };
      }
      acc[deviceId].count++;
      return acc;
    }, {}) : {};

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Medication Logs</Text>
        {connectedDevices.length > 0 && (
          <View style={styles.connectionBadge}>
            <Ionicons name="bluetooth" size={14} color="#10b981" />
            <Text style={styles.connectionText}>{connectedDevices.length}</Text>
          </View>
        )}
      </View>

      {/* Sync Button */}
      {connectedDevices.length > 0 && (
        <View style={styles.syncButtonContainer}>
          <TouchableOpacity
            style={[styles.syncButton, isSyncing && styles.syncButtonDisabled]}
            onPress={syncLogsFromDevices}
            disabled={isSyncing}
          >
            {isSyncing ? (
              <>
                <ActivityIndicator color="white" size="small" />
                <Text style={styles.syncButtonText}>Syncing...</Text>
              </>
            ) : (
              <>
                <Ionicons name="sync" size={18} color="white" />
                <Text style={styles.syncButtonText}>Sync Logs</Text>
              </>
            )}
          </TouchableOpacity>
          
          {syncProgress && (
            <Text style={styles.syncProgressText}>{syncProgress}</Text>
          )}
        </View>
      )}

      {/* Tab Selector */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'saved' && styles.activeTab]}
          onPress={() => setActiveTab('saved')}
        >
          <Text style={[styles.tabText, activeTab === 'saved' && styles.activeTabText]}>
            Saved ({totalSavedLogs})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === 'new' && styles.activeTab]}
          onPress={() => setActiveTab('new')}
        >
          <Text style={[styles.tabText, activeTab === 'new' && styles.activeTabText]}>
            New ({totalNewLogs})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Device Summary */}
      {Object.keys(deviceStats).length > 1 && (
        <View style={styles.deviceSummary}>
          {Object.values(deviceStats).map((device, index) => (
            <View key={index} style={styles.deviceStatItem}>
              <Ionicons name="watch" size={14} color="#6b7280" />
              <Text style={styles.deviceStatText}>{device.name}: {device.count}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Logs List */}
      <FlatList
        data={currentLogs}
        renderItem={renderLog}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#9D4EDD']}
            tintColor="#9D4EDD"
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons
              name={activeTab === 'saved' ? 'folder-open-outline' : 'download-outline'}
              size={60}
              color="#d1d5db"
            />
            <Text style={styles.emptyTitle}>
              {activeTab === 'saved' ? 'No saved logs' : 'No new logs'}
            </Text>
            <Text style={styles.emptySubtext}>
              {activeTab === 'saved'
                ? 'Synced logs will appear here'
                : 'Press "SYNC LOGS" to fetch from device'}
            </Text>
          </View>
        }
      />

      {/* Action Buttons */}
      {activeTab === 'new' && totalNewLogs > 0 && (
        <View style={styles.bottomActions}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.discardBtn]}
            onPress={discardNewLogs}
            disabled={isLoading}
          >
            <Text style={styles.actionBtnText}>Discard</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.saveBtn]}
            onPress={saveNewLogs}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="white" size="small" />
            ) : (
              <Text style={styles.actionBtnText}>Save All</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {activeTab === 'saved' && totalSavedLogs > 0 && (
        <View style={styles.bottomActions}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.deleteBtn]}
            onPress={deleteAllSavedLogs}
            disabled={isLoading}
          >
            <Ionicons name="trash-outline" size={18} color="white" />
            <Text style={styles.actionBtnText}>Delete All</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}



const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 20,
    backgroundColor: 'white',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1a1a1a',
  },
  connectionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#d1fae5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  connectionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#065f46',
  },
  syncButtonContainer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: 'white',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  syncButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#9D4EDD',
    paddingVertical: 12,
    borderRadius: 10,
  },
  syncButtonDisabled: {
    opacity: 0.7,
  },
  syncButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
  syncProgressText: {
    marginTop: 8,
    fontSize: 13,
    color: '#6b7280',
    textAlign: 'center',
    fontStyle: 'italic',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'white',
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 12,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: '#f8f9fa',
  },
  activeTab: {
    backgroundColor: '#9D4EDD',
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#6b7280',
  },
  activeTabText: {
    color: 'white',
  },
  deviceSummary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    backgroundColor: 'white',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  deviceStatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f8f9fa',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  deviceStatText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#6b7280',
  },
  listContent: {
    padding: 20,
  },
  logCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  warningLogCard: {
    borderColor: '#fbbf24',
    borderWidth: 2,
    backgroundColor: '#fffbeb',
  },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  logIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logHeaderText: {
    flex: 1,
  },
  medicationName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 2,
  },
  dosageText: {
    fontSize: 14,
    color: '#6b7280',
  },
  deviceChip: {
    backgroundColor: '#f8f9fa',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  deviceChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6b7280',
  },
  actionBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 12,
  },
  actionText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  syncBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 12,
  },
  syncBadgeText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
  },
  timeLagDetails: {
    backgroundColor: '#fef3c7',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  timeLagRow: {
  marginBottom: 8,
},
  timeLagLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#92400e',
    marginTop: 4,
  },
  timeLagValue: {
    fontSize: 14,
    color: '#78350f',
    marginBottom: 8,
  },
  warningText: {
    color: '#dc2626',
    fontWeight: '700',
  },
  logFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f8f9fa',
  },
  timestampText: {
    fontSize: 12,
    color: '#9ca3af',
  },
  footerChip: {
    fontSize: 12,
    color: '#9ca3af',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6b7280',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#9ca3af',
    textAlign: 'center',
  },
  bottomActions: {
    flexDirection: 'row',
    padding: 20,
    backgroundColor: 'white',
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 10,
    gap: 8,
  },
  saveBtn: {
    backgroundColor: '#10b981',
  },
  discardBtn: {
    backgroundColor: '#6b7280',
  },
  deleteBtn: {
    backgroundColor: '#ef4444',
  },
  actionBtnText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '600',
  },
});