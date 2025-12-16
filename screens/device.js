import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
  Animated,
  Image,
} from 'react-native';
import BluetoothService from '../services/BluetoothService';
import FirestoreDataService from '../services/FirestoreDataService';
import { auth } from '../services/firebaseConfig';

export default function Device({ navigation }) {
  const [isScanning, setIsScanning] = useState(false);
  const [devices, setDevices] = useState([]);
  const [connectedDevices, setConnectedDevices] = useState([]);
  const [connectingDeviceId, setConnectingDeviceId] = useState(null);
  const [bluetoothEnabled, setBluetoothEnabled] = useState(false);
  const [permissionsGranted, setPermissionsGranted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const scanTimeoutRef = useRef(null);
  const connectionMonitorsRef = useRef({});

  // Animation refs for scanning circles
  const scanAnim1 = useRef(new Animated.Value(0)).current;
  const scanAnim2 = useRef(new Animated.Value(0)).current;
  const scanAnim3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    initializeBluetooth();
    loadCustomNamesAndSync();

    // Subscribe to BluetoothService events for name updates
    const unsubscribe = BluetoothService.subscribe((event) => {
      if (event.type === 'DEVICE_NAME_UPDATED') {
        // Update connected devices when name changes
        setConnectedDevices(prev =>
          prev.map(device =>
            device.id === event.deviceId
              ? { ...device, name: event.deviceName }
              : device
          )
        );
      }
    });

    return () => {
      cleanup();
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (isScanning) {
      startScanAnimation();
    } else {
      stopScanAnimation();
    }
  }, [isScanning]);

  const loadCustomNamesAndSync = async () => {
    const userId = auth.currentUser?.uid;
    if (!userId) {
      console.warn('⚠️ No user logged in, skipping name mappings');
      return;
    }

    try {
      // CRITICAL: Load mappings into BluetoothService FIRST
      await BluetoothService.loadDeviceNameMappings(userId);
      console.log('✅ BluetoothService name mappings loaded');
    } catch (error) {
      console.error('❌ Error loading name mappings:', error);
    }
  };

  const startScanAnimation = () => {
    Animated.sequence([
      Animated.timing(scanAnim1, {
        toValue: 1,
        duration: 1500,
        useNativeDriver: false,
      }),
      Animated.timing(scanAnim1, {
        toValue: 0,
        duration: 0,
        useNativeDriver: false,
      }),
    ]).start(() => startScanAnimation());

    Animated.sequence([
      Animated.delay(500),
      Animated.sequence([
        Animated.timing(scanAnim2, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: false,
        }),
        Animated.timing(scanAnim2, {
          toValue: 0,
          duration: 0,
          useNativeDriver: false,
        }),
      ]),
    ]).start(() => {});

    Animated.sequence([
      Animated.delay(1000),
      Animated.sequence([
        Animated.timing(scanAnim3, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: false,
        }),
        Animated.timing(scanAnim3, {
          toValue: 0,
          duration: 0,
          useNativeDriver: false,
        }),
      ]),
    ]).start(() => {});
  };

  const stopScanAnimation = () => {
    scanAnim1.setValue(0);
    scanAnim2.setValue(0);
    scanAnim3.setValue(0);
  };

  const cleanup = () => {
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
    }
    Object.values(connectionMonitorsRef.current).forEach(monitor => {
      if (monitor) monitor.remove();
    });
    connectionMonitorsRef.current = {};
    BluetoothService.stopScan();
  };

  const initializeBluetooth = async () => {
    try {
      const granted = await BluetoothService.requestPermissions();
      setPermissionsGranted(granted);

      if (!granted) {
        Alert.alert(
          'Permissions Required',
          'Bluetooth permissions are required to scan for devices.'
        );
        return;
      }

      const enabled = await BluetoothService.isBluetoothEnabled();
      setBluetoothEnabled(enabled);

      if (!enabled) {
        Alert.alert(
          'Bluetooth Disabled',
          'Please enable Bluetooth to scan for devices.'
        );
      }
    } catch (error) {
      console.error('Initialization error:', error);
      Alert.alert('Error', 'Failed to initialize Bluetooth');
    }
  };

  const startScan = async () => {
    if (!permissionsGranted || !bluetoothEnabled) {
      Alert.alert('Error', 'Please enable Bluetooth and grant permissions');
      return;
    }

    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
    }

    setIsScanning(true);
    setDevices([]);

    try {
      await BluetoothService.startScan(
        (device) => {
          setDevices((prevDevices) => {
            const existingIndex = prevDevices.findIndex(d => d.id === device.id);

            // Device name already comes with custom name applied from BluetoothService
            if (existingIndex !== -1) {
              const updated = [...prevDevices];
              updated[existingIndex] = device;
              return updated;
            }
            return [...prevDevices, device];
          });
        },
        (error) => {
          console.error('Scan error:', error);
          setIsScanning(false);
          Alert.alert('Scan Error', error.message || 'Failed to scan for devices');
        }
      );

      scanTimeoutRef.current = setTimeout(() => stopScan(), 15000);
    } catch (error) {
      console.error('Failed to start scan:', error);
      setIsScanning(false);
      Alert.alert('Error', 'Failed to start scanning');
    }
  };

  const stopScan = () => {
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
    }
    BluetoothService.stopScan();
    setIsScanning(false);
  };

  const connectToDevice = async (device) => {
    if (connectingDeviceId) {
      console.log('⚠️ Already connecting to a device');
      return;
    }

    const alreadyConnected = connectedDevices.some(d => d.id === device.id);
    if (alreadyConnected) {
      Alert.alert('Already Connected', 'This device is already connected');
      return;
    }

    setConnectingDeviceId(device.id);
    console.log('🔄 Starting connection to:', device.name);

    try {
      const connectedDev = await BluetoothService.connectToDevice(device.id);
      console.log('✅ Connected successfully to:', connectedDev.name);

      // Get the display name (custom or advertised)
      const displayName = BluetoothService.getDeviceDisplayName(device.id, connectedDev.name);

      const deviceWithName = {
        ...connectedDev,
        name: displayName,
      };

      setConnectedDevices(prev => [...prev, deviceWithName]);
      setConnectingDeviceId(null);
      stopScan();

      // Clean up old monitor if exists
      if (connectionMonitorsRef.current[device.id]) {
        connectionMonitorsRef.current[device.id].remove();
      }

      // Monitor disconnection - FIXED
      connectionMonitorsRef.current[device.id] = BluetoothService.monitorDeviceConnection(
        device.id,
        (error, disconnectedDevice) => {
          console.log(
            '📡 Device disconnected (monitor triggered):',
            displayName,
            error ? `Error: ${error}` : ''
          );

          // Check if device is still in state before trying to remove it
          // This prevents issues when device is already unpaired
          setConnectedDevices(prev => {
            const stillConnected = prev.filter(d => d.id !== device.id);

            // Only show alert if device was actually in the connected list
            if (stillConnected.length < prev.length) {
              // Device was removed, show disconnection alert
              Alert.alert('Disconnected', `${displayName} has been disconnected`);
            }

            return stillConnected;
          });

          // Clean up monitor reference
          if (connectionMonitorsRef.current[device.id]) {
            delete connectionMonitorsRef.current[device.id];
          }
        }
      );

      Alert.alert('Success', `Connected to ${displayName}`);
    } catch (error) {
      console.error('❌ Connection error:', error);
      setConnectingDeviceId(null);

      let errorMessage = 'Failed to connect to device';
      if (error.message?.includes('timeout')) {
        errorMessage = 'Connection timeout. Device may be out of range.';
      } else if (error.message?.includes('disconnected')) {
        errorMessage = 'Device disconnected during connection.';
      } else if (error.message) {
        errorMessage = error.message;
      }

      Alert.alert('Connection Failed', errorMessage);
    }
  };

  const showDeviceOptions = (deviceId) => {
    const device = connectedDevices.find(d => d.id === deviceId);
    if (!device) return;

    // Navigate to DeviceDetails screen with callback
    navigation.navigate('DeviceDetails', {
      deviceId: device.id,
      deviceName: device.name || 'Unknown Device',
      onDeviceUpdated: handleDeviceUpdated,
    });
  };

  const handleDeviceUpdated = async (deviceId, newName, wasDeleted = false) => {
    if (wasDeleted) {
      // Device was unpaired - remove from connected devices
      setConnectedDevices(prev => prev.filter(d => d.id !== deviceId));
    } else if (newName) {
      // Device was renamed - update the name
      setConnectedDevices(prev =>
        prev.map(device =>
          device.id === deviceId ? { ...device, name: newName } : device
        )
      );
    }
  };

  const unpairAllDevices = async () => {
    if (connectedDevices.length === 0) return;

    Alert.alert(
      'Unpair All',
      `Unpair all ${connectedDevices.length} device(s)?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unpair All',
          style: 'destructive',
          onPress: async () => {
            try {
              const userId = auth.currentUser?.uid;

              // Remove monitors
              Object.values(connectionMonitorsRef.current).forEach(monitor => {
                if (monitor) monitor.remove();
              });
              connectionMonitorsRef.current = {};

              // Disconnect all devices
              await Promise.all(
                connectedDevices.map(device =>
                  BluetoothService.disconnectFromDevice(device.id)
                )
              );

              // Delete all from Firestore
              if (userId) {
                await Promise.all(
                  connectedDevices.map(device =>
                    FirestoreDataService.deleteDevice(userId, device.id)
                  )
                );
              }

              setConnectedDevices([]);
              Alert.alert('Success', 'All devices unpaired');
            } catch (error) {
              console.error('Unpair all error:', error);
              Alert.alert('Error', 'Failed to unpair some devices');
            }
          },
        },
      ]
    );
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await initializeBluetooth();
    await loadCustomNamesAndSync();
    setRefreshing(false);
  }, []);

  const getSignalStrength = (rssi) => {
    if (!rssi) return { text: 'Unknown', color: '#9ca3af' };
    if (rssi > -50) return { text: 'Excellent', color: '#10b981' };
    if (rssi > -60) return { text: 'Good', color: '#3b82f6' };
    if (rssi > -70) return { text: 'Fair', color: '#f59e0b' };
    return { text: 'Weak', color: '#ef4444' };
  };

  const AnimatedCircle = ({ animValue }) => {
    const scale = animValue.interpolate({
      inputRange: [0, 1],
      outputRange: [0.8, 1.4],
    });

    const opacity = animValue.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0],
    });

    return (
      <Animated.View
        style={[
          styles.scanCircle,
          {
            transform: [{ scale }],
            opacity,
          },
        ]}
      />
    );
  };

  // If scanning, show full-screen scanning view
  if (isScanning) {
    return (
      <View style={styles.container}>
        <ScrollView style={styles.scanningFullScreen}>
          <View style={styles.scanningContent}>
            <Text style={styles.scanningTitle}>Scan Devices</Text>

            <View style={styles.animationWrapper}>
              <AnimatedCircle animValue={scanAnim1} />
              <AnimatedCircle animValue={scanAnim2} />
              <AnimatedCircle animValue={scanAnim3} />

              <View style={styles.bluetoothCenter}>
                <Image
                  source={require('../assets/bluetooth.png')}
                  style={{ width: 56, height: 56 }}
                  resizeMode="contain"
                />
              </View>
            </View>

            <Text style={styles.scanningText}>Scanning....</Text>

            {/* Devices Found During Scanning */}
            {devices.length > 0 && (
              <View style={styles.foundDevicesContainer}>
                <Text style={styles.foundDevicesTitle}>
                  Found Devices ({devices.length})
                </Text>
                <View style={styles.foundDevicesList}>
                  {devices.map((device) => {
                    const isConnecting = connectingDeviceId === device.id;
                    const isAlreadyConnected = connectedDevices.some(
                      d => d.id === device.id
                    );

                    return (
                      <TouchableOpacity
                        key={device.id}
                        onPress={() => connectToDevice(device)}
                        disabled={isConnecting || isAlreadyConnected}
                        style={[
                          styles.foundDeviceCard,
                          isAlreadyConnected && styles.foundDeviceCardConnected,
                        ]}
                      >
                        <View style={styles.foundDeviceInfo}>
                          <Image
                            source={require('../assets/bluetooth.png')}
                            style={{ width: 24, height: 24 }}
                            resizeMode="contain"
                          />
                          <View style={styles.foundDeviceDetails}>
                            <Text style={styles.foundDeviceName}>
                              {device.name || 'Unknown'}
                            </Text>
                            <Text style={styles.foundDeviceSignal}>
                              {isAlreadyConnected ? 'Connected' : `${device.rssi} dBm`}
                            </Text>
                          </View>
                        </View>

                        {isConnecting ? (
                          <ActivityIndicator size="small" color="#8b5cf6" />
                        ) : isAlreadyConnected ? (
                          <Text style={styles.connectedBadgeText}>✓</Text>
                        ) : (
                          <Image
                            source={require('../assets/next-button.png')}
                            style={{ width: 20, height: 20 }}
                            resizeMode="contain"
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <TouchableOpacity onPress={stopScan} style={styles.stopScanBtn}>
              <Text style={styles.stopScanBtnText}>Stop Scanning</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  // Normal view - not scanning
  return (
    <View style={styles.container}>
      {/* Alert Banners */}
      {(!permissionsGranted || !bluetoothEnabled) && (
        <View style={styles.alertBanner}>
          <Text style={styles.alertText}>
            {!permissionsGranted ? 'Permissions needed' : 'Bluetooth is off'}
          </Text>
          <TouchableOpacity onPress={initializeBluetooth} style={styles.alertBtn}>
            <Text style={styles.alertBtnText}>Fix</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        style={styles.scrollContainer}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Scan Button */}
        <View style={styles.scanSection}>
          <TouchableOpacity
            onPress={startScan}
            disabled={!bluetoothEnabled || !permissionsGranted}
            style={[
              styles.scanBtn,
              (!bluetoothEnabled || !permissionsGranted) && styles.scanBtnDisabled,
            ]}
          >
            <Image
              source={require('../assets/sync.png')}
              style={{ width: 20, height: 20 }}
              resizeMode="contain"
            />
            <Text style={styles.scanBtnText}>Scan for Devices</Text>
          </TouchableOpacity>
        </View>

        {/* Connected Devices Section */}
        {connectedDevices.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Connected ({connectedDevices.length})
              </Text>
              {connectedDevices.length > 1 && (
                <TouchableOpacity onPress={unpairAllDevices}>
                  <Text style={styles.linkText}>Unpair All</Text>
                </TouchableOpacity>
              )}
            </View>

            {connectedDevices.map((device) => (
              <View key={device.id} style={styles.deviceCardConnected}>
                <View style={styles.deviceInfo}>
                  <View style={styles.deviceIconConnected}>
                    <Image
                      source={require('../assets/bluetooth.png')}
                      style={{ width: 20, height: 20, tintColor: '#8b5cf6' }}
                      resizeMode="contain"
                    />
                  </View>
                  <View style={styles.deviceDetails}>
                    <Text style={styles.deviceName}>{device.name || 'Unknown'}</Text>
                    <Text style={styles.deviceMeta}>
                      {getSignalStrength(device.rssi).text} • {device.rssi} dBm
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => showDeviceOptions(device.id)}
                  style={styles.optionsBtn}
                >
                  <Image
                    source={require('../assets/next-button.png')}
                    style={{ width: 25, height: 25 }}
                    resizeMode="contain"
                  />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Empty state when no connected devices */}
        {connectedDevices.length === 0 && (
          <View style={styles.emptyStateMain}>
            <Image
              source={require('../assets/bluetooth.png')}
              style={{ width: 64, height: 64, opacity: 0.5, tintColor: '#9ca3af' }}
              resizeMode="contain"
            />
            <Text style={styles.emptyText}>No connected devices</Text>
            <Text style={styles.emptySubtext}>
              Tap "Scan for Devices" to find nearby devices
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  alertBanner: {
    backgroundColor: '#fee2e2',
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  alertText: {
    flex: 1,
    color: '#991b1b',
    fontSize: 13,
    fontWeight: '500',
  },
  alertBtn: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 6,
  },
  alertBtnText: {
    color: 'white',
    fontSize: 13,
    fontWeight: '600',
  },
  scrollContainer: {
    flex: 1,
  },
  scanningFullScreen: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  scanningContent: {
    flex: 1,
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  scanningTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 32,
  },
  animationWrapper: {
    width: 200,
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 32,
  },
  scanCircle: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 100,
    borderWidth: 2,
    borderColor: '#d4a5ff',
  },
  bluetoothCenter: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#a78bfa',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  scanningText: {
    fontSize: 16,
    color: '#6b7280',
    marginBottom: 32,
  },
  foundDevicesContainer: {
    width: '100%',
    marginBottom: 32,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  foundDevicesTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 16,
  },
  foundDevicesList: {
    gap: 12,
  },
  foundDeviceCard: {
    backgroundColor: 'white',
    padding: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  foundDeviceCardConnected: {
    backgroundColor: '#f0fdf4',
    borderColor: '#86efac',
  },
  foundDeviceInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  foundDeviceDetails: {
    flex: 1,
  },
  foundDeviceName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1f2937',
  },
  foundDeviceSignal: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  stopScanBtn: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 10,
    alignSelf: 'center',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  stopScanBtnText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '700',
  },
  section: {
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 16,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ef4444',
  },
  scanSection: {
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  scanBtn: {
    backgroundColor: '#8b5cf6',
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#8b5cf6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  scanBtnDisabled: {
    backgroundColor: '#cbd5e1',
    shadowOpacity: 0,
  },
  scanBtnText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '700',
  },
  deviceCardConnected: {
    backgroundColor: '#f0fdf4',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 2,
    borderColor: '#86efac',
  },
  deviceInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  deviceIconConnected: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#d1fae5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceDetails: {
    flex: 1,
  },
  deviceName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 4,
  },
  deviceMeta: {
    fontSize: 12,
    color: '#6b7280',
  },
  optionsBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f3f4f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectedBadgeText: {
    color: '#10b981',
    fontSize: 20,
    fontWeight: '700',
  },
  emptyStateMain: {
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 40,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#6b7280',
    marginTop: 16,
    marginBottom: 6,
  },
  emptySubtext: {
    fontSize: 13,
    color: '#9ca3af',
    textAlign: 'center',
  },
});