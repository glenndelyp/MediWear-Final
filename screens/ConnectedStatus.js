import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  SafeAreaView,
  Alert,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BluetoothService from '../services/BluetoothService';
import FirestoreDataService from '../services/FirestoreDataService';
import { auth } from '../services/firebaseConfig';

export default function ConnectedDevices({ navigation }) {
  const [devices, setDevices] = useState([]);
  const [deviceStats, setDeviceStats] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const userId = auth.currentUser?.uid;

  useEffect(() => {
    if (userId) {
      loadDevices();
      
      const unsubscribe = BluetoothService.subscribe(handleBluetoothData);
      
      return () => unsubscribe();
    }
  }, [userId]);

// Updated handleBluetoothData in ConnectedDevices.js

const handleBluetoothData = async (data) => {
  if (!userId) return;

  console.log('📡 ConnectedDevices received event:', data.type, 'for device:', data.deviceId);

  // Handle device connection
  if (data.type === 'DEVICE_CONNECTED' && data.deviceId) {
    console.log('🔗 Device connected event received');
    
    // Save device to Firestore
    await FirestoreDataService.saveDevice(userId, data.deviceId, {
      name: data.deviceName || 'Unknown Device',
      rssi: null
    });
    
    // Update connection status
    await FirestoreDataService.updateDeviceConnectionStatus(userId, data.deviceId, true);
    
    // Reload devices to show updated connection status
    await loadDevices();
  }
  
  // ✅ NEW: Handle device name updates
  if (data.type === 'DEVICE_NAME_UPDATED' && data.deviceId) {
    console.log('📝 Device name updated:', data.deviceId, '→', data.deviceName);
    
    // Update local state immediately
    setDevices(prev => prev.map(device => 
      device.id === data.deviceId 
        ? { ...device, name: data.deviceName }
        : device
    ));
    
    // Update Firestore in background
    try {
      await FirestoreDataService.updateDeviceName(userId, data.deviceId, data.deviceName);
      console.log('✅ Firestore updated with new device name');
    } catch (error) {
      console.warn('⚠️ Could not update Firestore:', error.message);
    }
  }
  
  // Handle adherence data - UPDATE without clearing
  if (data.type === 'ADHERENCE_DATA' && data.deviceId) {
    console.log('📊 Adherence data received for:', data.deviceId);
    
    const newStats = {
      adherenceRate: Math.round(data.data?.percentage || data.data?.adherenceRate || 0),
      medicationsActive: data.data?.totalMedications || data.data?.activeMedications || 0,
    };
    
    // ✅ CRITICAL: Merge new stats with existing ones (don't replace entire object)
    setDeviceStats(prev => ({
      ...prev, // Keep all existing device stats
      [data.deviceId]: newStats // Update only this device
    }));
    
    console.log('✅ Updated stats for device:', data.deviceId, newStats);
    
    // Save stats to Firestore
    await FirestoreDataService.saveDeviceStats(userId, data.deviceId, {
      adherenceRate: newStats.adherenceRate,
      totalMedicines: newStats.medicationsActive,
      lastSyncTime: Date.now()
    });
  }
  
  // Handle disconnection
  if (data.type === 'DISCONNECTED' && data.deviceId) {
    console.log('📡 Device disconnected:', data.deviceId);
    
    // Update connection status in Firestore
    await FirestoreDataService.updateDeviceConnectionStatus(userId, data.deviceId, false);
    
    // ✅ Update local state - keep device in list, just mark as disconnected
    setDevices(prev => prev.map(device => 
      device.id === data.deviceId 
        ? { ...device, isConnected: false, lastConnected: Date.now() }
        : device
    ));
    
    // ✅ DON'T clear stats on disconnect - keep them visible
    console.log('ℹ️ Device disconnected but preserved in list with stats');
  }
};

 const loadDevices = async () => {
  try {
    if (!userId) return;
    
    console.log('📥 Loading devices from Firestore...');
    
    // Get devices from Firestore
    const firestoreDevices = await FirestoreDataService.getUserDevices(userId);
    
    // Get currently connected Bluetooth devices
    const connectedBleDevices = await BluetoothService.getConnectedDevices();
    const connectedIds = new Set(connectedBleDevices.map(d => d.id));
    
    // Merge Firestore data with current connection status
    const mergedDevices = firestoreDevices.map(device => ({
      ...device,
      isConnected: connectedIds.has(device.id),
      // Update rssi if connected
      rssi: connectedIds.has(device.id) 
        ? connectedBleDevices.find(d => d.id === device.id)?.rssi 
        : device.rssi
    }));
    
    console.log(`✅ Loaded ${mergedDevices.length} devices`);
    setDevices(mergedDevices);
    
    // ✅ CRITICAL FIX: Load and SET stats FIRST, then request fresh data in background
    const statsMap = {};
    for (const device of mergedDevices) {
      const stats = await FirestoreDataService.getDeviceStats(userId, device.id);
      if (stats) {
        statsMap[device.id] = {
          adherenceRate: stats.adherenceRate || 0,
          medicationsActive: stats.totalMedicines || 0,
        };
      } else {
        // Default stats if none exist
        statsMap[device.id] = {
          adherenceRate: 0,
          medicationsActive: 0,
        };
      }
    }
    
    // ✅ Set all stats at once
    console.log('📊 Setting stats for devices:', Object.keys(statsMap));
    setDeviceStats(statsMap);
    
    setIsLoading(false);
    
    // ✅ NOW request fresh data in background (non-blocking)
    // This will update stats when data arrives via handleBluetoothData
    for (const device of mergedDevices) {
      if (device.isConnected) {
        console.log('🔄 Requesting fresh adherence for:', device.id);
        BluetoothService.requestAdherence(device.id).catch(err => 
          console.error('Error requesting adherence:', err)
        );
      }
    }
    
  } catch (error) {
    console.error('❌ Error loading devices:', error);
    setIsLoading(false);
  }
};
  const onRefresh = async () => {
    setRefreshing(true);
    await loadDevices();
    setRefreshing(false);
  };

  const handleDevicePress = (device) => {
    navigation.navigate('Stats', { 
      deviceId: device.id, 
      deviceName: device.name || 'Unknown Device'
    });
  };

  const handleDeviceLongPress = (device) => {
    Alert.alert(
      'Device Options',
      `${device.name || 'Unknown Device'}`,
      [
        {
          text: 'Delete Device',
          style: 'destructive',
          onPress: () => confirmDeleteDevice(device)
        },
        {
          text: 'Cancel',
          style: 'cancel'
        }
      ]
    );
  };

  const confirmDeleteDevice = (device) => {
    Alert.alert(
      'Delete Device',
      `Are you sure you want to delete "${device.name}"? This will remove all associated data.`,
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteDevice(device)
        }
      ]
    );
  };

  const deleteDevice = async (device) => {
    try {
      if (!userId) return;
      
      // Delete from Firestore
      await FirestoreDataService.deleteDevice(userId, device.id);
      
      // Remove from local state
      setDevices(prev => prev.filter(d => d.id !== device.id));
      setDeviceStats(prev => {
        const newStats = { ...prev };
        delete newStats[device.id];
        return newStats;
      });
      
      Alert.alert('Success', 'Device deleted successfully');
    } catch (error) {
      console.error('Error deleting device:', error);
      Alert.alert('Error', 'Failed to delete device');
    }
  };

  const navigateToDeviceScanner = () => {
    navigation.navigate('Device');
  };

  const getSignalColor = (rssi) => {
    if (!rssi) return '#9ca3af';
    if (rssi > -50) return '#10b981';
    if (rssi > -60) return '#3b82f6';
    if (rssi > -70) return '#f59e0b';
    return '#ef4444';
  };

  const getSignalStrength = (rssi) => {
    if (!rssi) return 'Unknown';
    if (rssi > -50) return 'Excellent';
    if (rssi > -60) return 'Good';
    if (rssi > -70) return 'Fair';
    return 'Weak';
  };

  const getDeviceColor = (index) => {
    const colors = ['#9D4EDD', '#4CAF50', '#2196F3', '#FF9800', '#F44336'];
    return colors[index % colors.length];
  };

  const formatLastConnected = (timestamp) => {
    if (!timestamp) return 'Never';
    
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString();
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#9D4EDD" />
        <Text style={styles.loadingText}>Loading devices...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>My Devices</Text>
          <Text style={styles.headerSubtitle}>
            {devices.filter(d => d.isConnected).length} connected • {devices.length} total
          </Text>
        </View>
      </View>

      <ScrollView 
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#9D4EDD']}
            tintColor="#9D4EDD"
          />
        }
      >
        {devices.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="watch-outline" size={80} color="#d1d5db" />
            <Text style={styles.emptyTitle}>No Devices Yet</Text>
            <Text style={styles.emptySubtitle}>
              Connect your smart watch to get started
            </Text>
            <TouchableOpacity 
              style={styles.connectButton}
              onPress={navigateToDeviceScanner}
            >
              <Ionicons name="add-circle-outline" size={20} color="white" />
              <Text style={styles.connectButtonText}>Connect Device</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Device Cards */}
            {devices.map((device, index) => {
              const stats = deviceStats[device.id] || {};
              const deviceColor = getDeviceColor(index);
              
              return (
                <TouchableOpacity
                  key={device.id}
                  style={styles.deviceCard}
                  onPress={() => handleDevicePress(device)}
                  onLongPress={() => handleDeviceLongPress(device)}
                  activeOpacity={0.7}
                >
                  {/* Device Header */}
                  <View style={styles.deviceHeader}>
                    <View style={[styles.deviceIcon, { backgroundColor: deviceColor + '20' }]}>
                    <Image
                    source={require('../assets/watch.png')}
                    style={{ width: 20, height: 20 }}
                    resizeMode="contain"
                    />
                    </View>
                    
                    <View style={styles.deviceInfo}>
                      <Text style={styles.deviceName}>
                        {device.name || 'Unknown Device'}
                      </Text>
                      <Text style={styles.deviceId}>
                        ID: {device.id.substring(0, 8)}...
                      </Text>
                    </View>

                    <View style={[
                      styles.statusBadge,
                      { backgroundColor: device.isConnected ? '#d1fae5' : '#fee2e2' }
                    ]}>
                      <View style={[
                        styles.statusDot,
                        { backgroundColor: device.isConnected ? '#10b981' : '#ef4444' }
                      ]} />
                      <Text style={[
                        styles.statusText,
                        { color: device.isConnected ? '#065f46' : '#991b1b' }
                      ]}>
                        {device.isConnected ? 'Connected' : 'Offline'}
                      </Text>
                    </View>
                  </View>

                  {/* Device Stats */}
                  <View style={styles.statsContainer}>
                    <View style={styles.statItem}>
                      
                      <View>
                        <Text style={styles.statValue}>
                          {stats.adherenceRate || '--'}%
                        </Text>
                        <Text style={styles.statLabel}>Adherence</Text>
                      </View>
                    </View>

                    <View style={styles.statDivider} />

                    <View style={styles.statItem}>
      
                      <View>
                        <Text style={styles.statValue}>
                          {stats.medicationsActive || '--'}
                        </Text>
                        <Text style={styles.statLabel}>Active Meds</Text>
                      </View>
                    </View>

                    <View style={styles.statDivider} />

                    <View style={styles.statItem}>
                      <View>
                        <Text style={styles.statValue}>
                          {device.isConnected ? (device.rssi || '--') : formatLastConnected(device.lastConnected)}
                        </Text>
                        <Text style={styles.statLabel}>
                          {device.isConnected ? 'dBm' : 'Last Seen'}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Device Footer */}
                  {device.isConnected && (
                    <View style={styles.deviceFooter}>
                      <View style={styles.footerItem}>
                        <Ionicons 
                          name="cellular" 
                          size={14} 
                          color={getSignalColor(device.rssi)} 
                        />
                        <Text style={styles.footerText}>
                          Signal: {getSignalStrength(device.rssi)}
                        </Text>
                      </View>
                    </View>
                  )}

                  {/* View Stats Button */}
                  <View style={styles.viewStatsContainer}>
                    <Text style={styles.viewStatsText}>
                      {device.isConnected ? 'Tap to view live stats' : 'Tap to view saved stats'}
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
                  </View>
                </TouchableOpacity>
              );
            })}
          </>
        )}
      </ScrollView>
      
      <View style={styles.bottomContainer}>
        <TouchableOpacity 
          style={styles.addDeviceCard}
          onPress={navigateToDeviceScanner}
        >
          <Text style={styles.addDeviceTitle}>Add New Device</Text>
          <Text style={styles.addDeviceSubtitle}>Connect another watch</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#6b7280',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 20,
    backgroundColor: 'white',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#6b7280',
  },
  scanButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#9D4EDD',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#9D4EDD',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 140,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 100,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1f2937',
    marginTop: 24,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    marginBottom: 32,
  },
  connectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#9D4EDD',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
  },
  connectButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  deviceCard: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  deviceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  deviceIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  deviceId: {
    fontSize: 12,
    color: '#9ca3af',
    fontFamily: 'monospace',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statsContainer: {
    flexDirection: 'row',
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  statItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2937',
  },
  statLabel: {
    fontSize: 11,
    color: '#6b7280',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: '100%',
    backgroundColor: '#e5e7eb',
    marginHorizontal: 8,
  },
  deviceFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    marginBottom: 12,
  },
  footerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerText: {
    fontSize: 13,
    color: '#6b7280',
  },
  viewStatsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  viewStatsText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#9D4EDD',
  },
  addDeviceCard: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 10,
    paddingTop: 0.5,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#e5e7eb',
    borderStyle: 'dashed',
  },
  addDeviceIcon: {
    marginBottom: 16,
  },
  addDeviceTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
    paddingTop: 20,
    marginBottom: 6,
  },
  addDeviceSubtitle: {
    fontSize: 14,
    color: '#6b7280',
  },
  bottomContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: '#fff',
  },
});