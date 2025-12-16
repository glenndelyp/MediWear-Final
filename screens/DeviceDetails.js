import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  TextInput,
  ScrollView,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BluetoothService from '../services/BluetoothService';
import FirestoreDataService from '../services/FirestoreDataService';
import { auth } from '../services/firebaseConfig';

export default function DeviceDetails({ route, navigation }) {
  const { deviceId, deviceName, onDeviceUpdated } = route.params;
  const [isEditingName, setIsEditingName] = useState(false);
  const [newName, setNewName] = useState(deviceName || '');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setNewName(deviceName || '');
  }, [deviceName]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (onDeviceUpdated && deviceName !== newName.trim() && newName.trim()) {
        onDeviceUpdated(deviceId, newName.trim());
      }
    });

    return unsubscribe;
  }, [navigation, deviceId, newName, deviceName, onDeviceUpdated]);

  const handleSaveName = async () => {
    if (!newName.trim()) {
      Alert.alert('Error', 'Device name cannot be empty');
      return;
    }

    if (newName.trim().length > 20) {
      Alert.alert('Error', 'Device name must be 20 characters or less');
      return;
    }

    if (newName.trim() === deviceName) {
      setIsEditingName(false);
      return;
    }

    setIsSaving(true);

    try {
      const userId = auth.currentUser?.uid;
      if (!userId) {
        throw new Error('User not authenticated');
      }

      const trimmedName = newName.trim();
      const isConnected = await BluetoothService.isDeviceConnected(deviceId);

      if (isConnected) {
        console.log('📡 Device is connected, sending SET_DEVICE_NAME to Arduino...');

        Alert.alert(
          'Renaming Device',
          'Sending rename command to device. The device will restart its Bluetooth briefly.',
          [{ text: 'OK' }]
        );

        try {
          await BluetoothService.setDeviceBLEName(deviceId, trimmedName);
          console.log('✅ Rename command sent to Arduino');
          await new Promise(resolve => setTimeout(resolve, 3000));
        } catch (error) {
          console.warn('⚠️ Could not send rename command to device:', error.message);
          Alert.alert(
            'Warning',
            'Could not rename the device hardware. The name will be changed locally only.',
            [{ text: 'Continue', onPress: () => {} }]
          );
        }
      } else {
        console.log('⚠️ Device is not connected, updating local name only');
        Alert.alert(
          'Device Not Connected',
          'The device is not currently connected. The name will be updated locally and will sync when you reconnect.',
          [{ text: 'OK' }]
        );
      }

      await BluetoothService.saveDeviceNameMapping(userId, deviceId, trimmedName);
      console.log('✅ Updated device name mapping in BluetoothService');

      try {
        await FirestoreDataService.updateDeviceName(userId, deviceId, trimmedName);
        console.log('✅ Updated device name in Firestore');
      } catch (error) {
        console.warn('⚠️ Could not update Firestore:', error.message);
      }

      try {
        const DEVICE_ADHERENCE_KEY = `device_adherence_data_${userId}_${deviceId}`;
        const cachedData = await AsyncStorage.getItem(DEVICE_ADHERENCE_KEY);

        if (cachedData) {
          const parsedData = JSON.parse(cachedData);
          parsedData.deviceName = trimmedName;
          await AsyncStorage.setItem(DEVICE_ADHERENCE_KEY, JSON.stringify(parsedData));
          console.log('✅ Updated cached adherence data');
        }
      } catch (error) {
        console.warn('⚠️ Could not update cached adherence:', error.message);
      }

      try {
        const LOG_PUSH_KEY = `log_push_notifications_${userId}`;
        const notifData = await AsyncStorage.getItem(LOG_PUSH_KEY);

        if (notifData) {
          const notifications = JSON.parse(notifData);
          const updatedNotifications = notifications.map(notif =>
            notif.deviceId === deviceId
              ? { ...notif, deviceName: trimmedName }
              : notif
          );
          await AsyncStorage.setItem(LOG_PUSH_KEY, JSON.stringify(updatedNotifications));
          console.log('✅ Updated log push notifications');
        }
      } catch (error) {
        console.warn('⚠️ Could not update notifications:', error.message);
      }

      const logKeys = ['@medication_logs', '@storage_logs', '@sync_logs'];

      for (const key of logKeys) {
        try {
          const data = await AsyncStorage.getItem(key);
          if (data) {
            const logs = JSON.parse(data);
            const updated = logs.map(log =>
              log.deviceId === deviceId
                ? { ...log, deviceName: trimmedName }
                : log
            );
            await AsyncStorage.setItem(key, JSON.stringify(updated));
            console.log(`✅ Updated ${key}`);
          }
        } catch (error) {
          console.warn(`⚠️ Could not update ${key}:`, error.message);
        }
      }

      BluetoothService.notifyListeners({
        type: 'DEVICE_NAME_UPDATED',
        deviceId: deviceId,
        deviceName: trimmedName,
        timestamp: Date.now(),
      });
      console.log('✅ Notified listeners');

      setIsEditingName(false);

      if (onDeviceUpdated) {
        onDeviceUpdated(deviceId, trimmedName);
      }

      Alert.alert(
        'Success',
        isConnected
          ? 'Device renamed successfully! The new name is now stored on the device.'
          : 'Device name updated locally. It will sync to the device when you reconnect.',
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Error updating device name:', error);
      Alert.alert('Error', 'Failed to update device name: ' + error.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnpair = () => {
    Alert.alert(
      'Unpair Device',
      `Are you sure you want to unpair ${newName || 'this device'}? Your custom name will be preserved for when you reconnect.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unpair',
          style: 'destructive',
          onPress: async () => {
            try {
              const userId = auth.currentUser?.uid;
              const isConnected = await BluetoothService.isDeviceConnected(deviceId);

              if (isConnected) {
                console.log('📡 Device is connected, disconnecting first...');

                try {
                  await BluetoothService.disconnectFromDevice(deviceId);
                  console.log('✅ Device disconnected successfully');
                  await new Promise(resolve => setTimeout(resolve, 1000));
                } catch (disconnectError) {
                  console.warn('⚠️ Error during disconnect:', disconnectError);
                }
              } else {
                console.log('ℹ️ Device is already disconnected');
              }

              if (userId) {
                console.log('📝 Removing device from Firestore...');
                await FirestoreDataService.deleteDevice(userId, deviceId);
                console.log('✅ Device removed from Firestore');
              }

              Alert.alert(
                'Success',
                'Device unpaired successfully. Your custom name will be remembered when you reconnect.',
                [
                  {
                    text: 'OK',
                    onPress: () => {
                      navigation.goBack();
                      if (onDeviceUpdated) {
                        onDeviceUpdated(deviceId, null, true);
                      }
                    },
                  },
                ]
              );
            } catch (error) {
              console.error('Unpair error:', error);
              Alert.alert('Error', 'Failed to unpair device: ' + error.message);
            }
          },
        },
      ]
    );
  };

  const getConnectionStatusColor = () => {
    switch (connectionStatus) {
      case 'connected':
        return '#10b981';
      case 'disconnected':
        return '#ef4444';
      default:
        return '#6b7280';
    }
  };

  const getConnectionStatusText = () => {
    switch (connectionStatus) {
      case 'connected':
        return 'Connected';
      case 'disconnected':
        return 'Disconnected';
      default:
        return 'Checking...';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                    <Image
                      source={require('../assets/arrow.png')}
                      style={{ width: 20, height: 20 }}
                      resizeMode="contain"
                    />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Device Settings</Text>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Device Info Card */}
        <View style={styles.deviceCard}>
          <View style={styles.deviceIconWrapper}>
            <Image
              source={require('../assets/bluetooth.png')}
              style={{ width: 32, height: 32, tintColor: '#8b5cf6' }}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.deviceCardName}>{newName || 'Unknown Device'}</Text>
          <Text style={styles.deviceCardSubtitle}>Bluetooth Device</Text>
        </View>

        {/* Settings Section */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>SETTINGS</Text>
          
          <View style={styles.settingsCard}>
            {/* Rename Option */}
            <TouchableOpacity
              style={styles.settingOption}
              onPress={() => setIsEditingName(!isEditingName)}
              activeOpacity={0.7}
              disabled={isSaving}
            >
              <View style={styles.settingContent}>
                <Text style={styles.settingTitle}>Rename Device</Text>
                {!isEditingName && (
                  <Text style={styles.settingSubtitle}>{newName || 'Unknown Device'}</Text>
                )}
              </View>
              {!isEditingName && (
                <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
              )}
            </TouchableOpacity>

            {/* Edit Name Input */}
            {isEditingName && (
              <View style={styles.editContainer}>
                <TextInput
                  style={styles.input}
                  value={newName}
                  onChangeText={setNewName}
                  placeholder="Enter device name"
                  placeholderTextColor="#9ca3af"
                  autoFocus
                  maxLength={20}
                  editable={!isSaving}
                />
                <Text style={styles.charCount}>{newName.length}/20</Text>
                
                <View style={styles.editButtons}>
                  <TouchableOpacity
                    onPress={() => {
                      setNewName(deviceName || '');
                      setIsEditingName(false);
                    }}
                    style={[styles.button, styles.cancelButton]}
                    disabled={isSaving}
                  >
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleSaveName}
                    style={[styles.button, styles.saveButton]}
                    disabled={isSaving}
                  >
                    <Text style={styles.saveButtonText}>
                      {isSaving ? 'Saving...' : 'Save'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Divider */}
            <View style={styles.divider} />

            {/* Unpair Option */}
            <TouchableOpacity
              style={styles.settingOption}
              onPress={handleUnpair}
              activeOpacity={0.7}
            >
              <View style={styles.settingContent}>
                <Text style={styles.dangerTitle}>Unpair Device</Text>
                <Text style={styles.dangerSubtitle}>Remove from your account</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#ef4444" />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f7',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e5ea',
  },
  backButton: {
    marginRight: 16,
    padding: 4,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1f2937',
  },
  content: {
    flex: 1,
    paddingTop: 20,
  },
  deviceCard: {
    backgroundColor: '#ffffff',
    marginHorizontal: 16,
    marginBottom: 24,
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  deviceIconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#ede9fe',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  deviceCardName: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 4,
  },
  deviceCardSubtitle: {
    fontSize: 14,
    color: '#9ca3af',
  },
  section: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9ca3af',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginHorizontal: 16,
  },
  settingsCard: {
    backgroundColor: '#ffffff',
    marginHorizontal: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  settingOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  settingContent: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1f2937',
    marginBottom: 2,
  },
  settingSubtitle: {
    fontSize: 14,
    color: '#9ca3af',
  },
  editContainer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  input: {
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    color: '#1f2937',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginBottom: 8,
  },
  charCount: {
    fontSize: 12,
    color: '#9ca3af',
    textAlign: 'right',
    marginBottom: 12,
  },
  editButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: '#f3f4f6',
  },
  cancelButtonText: {
    color: '#4b5563',
    fontSize: 15,
    fontWeight: '600',
  },
  saveButton: {
    backgroundColor: '#8b5cf6',
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    backgroundColor: '#f3f4f6',
    marginHorizontal: 16,
  },
  dangerTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: '#ef4444',
    marginBottom: 2,
  },
  dangerSubtitle: {
    fontSize: 14,
    color: '#9ca3af',
  },
});