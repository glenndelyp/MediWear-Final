import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  Switch,
  Image,
} from 'react-native';
import { AntDesign } from '@expo/vector-icons';
import BluetoothService from '../services/BluetoothService';
import { db, auth } from '../services/firebaseConfig';
import { collection, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import * as Haptics from 'expo-haptics';
import CustomAlert from '../components/CustomAlert';

import phoneIcon from '../assets/iphone.png';
import watchIcon from '../assets/watch.png';
import bothIcon from '../assets/mobile.png';

export default function AlertSettings({ navigation, route }) {
  const medicineData = route?.params?.medicineData;
  const user = auth.currentUser;

  const [alertType, setAlertType] = useState('both');
  const [earlyReminder, setEarlyReminder] = useState(false);
  const [waitOption, setWaitOption] = useState(false);
  const [connectedDevices, setConnectedDevices] = useState([]);
  const [loading, setLoading] = useState(false);

  // Alert state
  const [alertState, setAlertState] = useState({
    visible: false,
    type: 'error',
    title: '',
    message: '',
    onClose: () => {},
    onConfirm: () => {},
    onCancel: () => {},
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    okText: 'OK',
    devices: [],
    onSelectDevice: () => {},
  });

  useEffect(() => {
    checkConnectedDevices();
  }, []);

  const checkConnectedDevices = async () => {
    try {
      const status = BluetoothService.getConnectionStatus();
      if (status.isConnected && status.devices) {
        setConnectedDevices(status.devices);
      } else {
        setConnectedDevices([]);
      }
    } catch (error) {
      console.error('Error checking connected devices:', error);
    }
  };

  const showAlert = (type, title, message, callbacks = {}) => {
    setAlertState(prev => ({
      ...prev,
      visible: true,
      type,
      title,
      message,
      ...callbacks,
    }));
  };

  const closeAlert = () => {
    setAlertState(prev => ({
      ...prev,
      visible: false,
    }));
  };

  const triggerAlertHaptics = async () => {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await new Promise(r => setTimeout(r, 200));
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    await new Promise(r => setTimeout(r, 200));
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  };

  const scheduleAlarmAlerts = useCallback(async (medicationData) => {
    if (!medicationData.reminderEnabled || !medicationData.reminderTimes?.length) return;
    if (!user) return;

    for (let i = 0; i < medicationData.reminderTimes.length; i++) {
      const timeString = medicationData.reminderTimes[i];
      const dateString = medicationData.reminderDates?.[i] || medicationData.startDate;
      try {
        const date = new Date(dateString);
        const [time, meridiem] = timeString.split(' ');
        const [hours, minutes] = time.split(':').map(Number);
        const hour24 =
          meridiem === 'PM' && hours !== 12 ? hours + 12 :
          meridiem === 'AM' && hours === 12 ? 0 : hours;

        date.setHours(hour24, minutes, 0, 0);

        const alertTime = new Date(date);
        if (medicationData.alertSettings?.earlyReminder) alertTime.setMinutes(alertTime.getMinutes() - 5);

        const timeUntil = alertTime - new Date();
        if (timeUntil > 0) {
          setTimeout(async () => {
            await triggerAlertHaptics();
          }, timeUntil);
        }
      } catch (err) {
        console.error('Error scheduling alarm:', err);
      }
    }
  }, [user]);

  const saveToFirestore = async (data) => {
    if (!user) throw new Error('User not logged in');

    const { alertSettings, isEditing, id, ...medData } = data;
    const firestoreData = {
      userId: user.uid,
      ...medData,
      alertSettings,
      reminderEnabled: medData.reminderEnabled,
      updatedAt: serverTimestamp(),
    };

    if (isEditing && id) {
      const medicineRef = doc(db, 'medications', id);
      await updateDoc(medicineRef, firestoreData);
      return id;
    } else {
      const newMedRef = doc(collection(db, 'medications'));
      await setDoc(newMedRef, {
        ...firestoreData,
        createdAt: serverTimestamp(),
        id: newMedRef.id,
      });
      return newMedRef.id;
    }
  };

  const handlePhoneOnly = async (medicationData) => {
    try {
      setLoading(true);
      const finalId = await saveToFirestore(medicationData);
      const medicationWithId = { ...medicationData, id: finalId };
      scheduleAlarmAlerts(medicationWithId);
      setLoading(false);

      showAlert(
        'success',
        'Success!',
        `Medication ${medicineData.isEditing ? 'updated' : 'added'} successfully`,
        {
          onClose: () => {
            closeAlert();
            navigation.navigate('Home');
          },
        }
      );
    } catch (error) {
      console.error('Phone only setup failed:', error);
      setLoading(false);
      showAlert('error', 'Error', 'Failed to save medication.', {
        onClose: closeAlert,
      });
    }
  };

const syncToDevice = async (medicationData, deviceId, isWatchOnly) => {
  try {
    console.log('🔄 Starting sync to device:', deviceId);
    
    setLoading(true);
    
    // Prepare the sync data with proper format
    const syncData = {
      cmd: 'SYNC_MED',
      name: medicationData.name,
      dosage: medicationData.dosage,
      frequency: medicationData.frequency || 'Daily',
      days: medicationData.days || 'Daily',
      pill_quantity: parseInt(medicationData.pill_quantity) || 0,
      hour: medicationData.reminderTimes?.[0] ? 
        parseInt(medicationData.reminderTimes[0].split(':')[0]) : 0,
      minute: medicationData.reminderTimes?.[0] ? 
        parseInt(medicationData.reminderTimes[0].split(':')[1]) : 0,
    };

    console.log('📤 Sending sync data and waiting for response...');
    
    // Wait for device response (with timeout)
    const response = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        unsubscribe();
        reject(new Error('No response from device after 30 seconds'));
      }, 30000);

      const unsubscribe = BluetoothService.subscribe((data) => {
        if (data.type === 'SYNC_RESPONSE' && data.deviceId === deviceId) {
          clearTimeout(timeout);
          unsubscribe();
          console.log('📥 Sync response received:', data.accepted ? 'ACCEPTED' : 'DECLINED');
          resolve(data);
        }
      });

      // Send the command
      BluetoothService.sendCommandToDevice(deviceId, syncData)
        .catch((error) => {
          clearTimeout(timeout);
          unsubscribe();
          reject(error);
        });
    });

    setLoading(false);
    closeAlert();

    if (response.accepted) {
      showAlert('success', 'Sync Complete ✓', 'Device accepted the sync!', {
        onClose: () => {
          closeAlert();
          navigation.navigate('Home');
        },
      });
    } else {
      showAlert('error', 'Sync Declined', 'Device user declined the sync.', {
        onClose: closeAlert,
      });
    }
  } catch (error) {
    console.error('❌ Sync failed with error:', error);
    setLoading(false);
    closeAlert();
    showAlert('error', 'Sync Failed', `Error: ${error.message}`, {
      onClose: closeAlert,
    });
  }
};

const syncToAllDevices = async (medicationData, isWatchOnly) => {
  try {
    setLoading(true);
    
    console.log(`📢 Broadcasting to ${connectedDevices.length} watch(es)...`);
    
    // Prepare sync data with proper format
    const syncData = {
      cmd: 'SYNC_MED',
      name: medicationData.name,
      dosage: medicationData.dosage,
      frequency: medicationData.frequency || 'Daily',
      days: medicationData.days || 'Daily',
      pill_quantity: parseInt(medicationData.pill_quantity) || 0,
      hour: medicationData.reminderTimes?.[0] ? 
        parseInt(medicationData.reminderTimes[0].split(':')[0]) : 0,
      minute: medicationData.reminderTimes?.[0] ? 
        parseInt(medicationData.reminderTimes[0].split(':')[1]) : 0,
    };

    // Wait for responses from all devices
    const responses = await waitForAllDeviceResponses(syncData, connectedDevices);

    setLoading(false);
    closeAlert();
    
    // Count accepted and declined
    const accepted = responses.filter(r => r.accepted).length;
    const declined = responses.filter(r => !r.accepted).length;
    
    if (accepted === connectedDevices.length) {
      // All devices accepted
      showAlert(
        'success',
        'Sync Complete ✓',
        isWatchOnly 
          ? `All ${accepted} watch(es) accepted the sync!`
          : `Medication saved to phone and synced to ${accepted} watch(es)!`,
        {
          onClose: () => {
            closeAlert();
            navigation.navigate('Home');
          },
        }
      );
    } else if (accepted > 0) {
      // Some accepted, some declined
      showAlert(
        'warning',
        'Partially Synced',
        `${accepted} watch(es) accepted, ${declined} declined the sync.`,
        {
          onClose: () => {
            closeAlert();
            navigation.navigate('Home');
          },
        }
      );
    } else {
      // All declined
      showAlert(
        'error',
        'Sync Declined',
        `All ${declined} watch(es) declined the sync.`,
        {
          onClose: closeAlert,
        }
      );
    }
  } catch (error) {
    console.error('❌ Broadcast failed:', error);
    setLoading(false);
    closeAlert();
    showAlert('error', 'Sync Failed', `Error: ${error.message}`, {
      onClose: closeAlert,
    });
  }
};

const waitForAllDeviceResponses = async (syncData, devices) => {
  return new Promise((resolve, reject) => {
    const responses = {};
    const deviceIds = devices.map(d => d.id);
    let receivedCount = 0;
    
    // 30 second timeout for all devices
    const timeout = setTimeout(() => {
      unsubscribe();
      const timedOut = deviceIds.filter(id => !responses[id]);
      console.warn(`⚠️ Timeout waiting for ${timedOut.length} device(s)`);
      
      // Return partial results
      resolve(Object.values(responses));
    }, 30000);

    // Subscribe to sync responses
    const unsubscribe = BluetoothService.subscribe((data) => {
      if (data.type === 'SYNC_RESPONSE') {
        console.log(`📥 Response from ${data.deviceName}:`, data.accepted ? 'ACCEPTED' : 'DECLINED');
        
        responses[data.deviceId] = {
          deviceId: data.deviceId,
          deviceName: data.deviceName,
          accepted: data.accepted,
          message: data.message
        };
        
        receivedCount++;
        
        // If we got all responses, resolve immediately
        if (receivedCount === deviceIds.length) {
          clearTimeout(timeout);
          unsubscribe();
          console.log(`✅ Received all ${receivedCount} responses`);
          resolve(Object.values(responses));
        }
      }
    });

    // Send broadcast command to all devices
    BluetoothService.broadcastCommand(syncData)
      .then(() => {
        console.log(`📤 Broadcast sent to ${deviceIds.length} device(s), waiting for responses...`);
      })
      .catch((error) => {
        clearTimeout(timeout);
        unsubscribe();
        reject(error);
      });
  });
};

  const showDeviceSelectionAlert = (medicationData, mode) => {
    showAlert('device-selection', 'Select Device', `Choose which device to sync ${medicationData.name} to:`, {
      devices: [
        ...connectedDevices,
        { id: 'all', name: 'Sync to All Devices' }
      ],
      onSelectDevice: (device) => {
        closeAlert();
        if (device.id === 'all') {
          syncToAllDevices(medicationData, mode === 'watch');
        } else {
          syncToDevice(medicationData, device.id, mode === 'watch');
        }
      },
      cancelText: 'Cancel',
      onClose: closeAlert,
    });
  };

 const handleWatchOnly = async (medicationData) => {
  try {
    if (connectedDevices.length === 0) {
      showAlert('error', 'No Watch Connected', 'Connect to your MediWear watch first.', {
        onClose: closeAlert,
      });
      return;
    }

    console.log(`🔄 Syncing to ${connectedDevices.length} watch(es) only (no phone save)...`);
    
    // Sync to ALL connected watches
    await syncToAllDevices(medicationData, true);
    
  } catch (error) {
    console.error('❌ Watch-only sync failed:', error);
    showAlert('error', 'Sync Failed', `Error: ${error.message}`, {
      onClose: closeAlert,
    });
  }
};

const handleBothDevices = async (medicationData) => {
  try {
    console.log('💾 Step 1: Saving to phone (Firestore)...');
    const finalId = await saveToFirestore(medicationData);
    const medicationWithId = { ...medicationData, id: finalId };
    
    console.log('⏰ Step 2: Scheduling phone alarms...');
    scheduleAlarmAlerts(medicationWithId);
    
    console.log('✅ Phone setup complete!');

    // Now sync to ALL connected watches
    if (connectedDevices.length === 0) {
      console.log('ℹ️ No watches connected - phone only');
      showAlert('success', 'Saved to Phone ✓', 'Medication saved on phone. Connect your watch later to sync.', {
        onClose: () => {
          closeAlert();
          navigation.navigate('Home');
        },
      });
      return;
    }

    console.log(`📱 Found ${connectedDevices.length} connected watch(es)`);

    // Sync to ALL connected watches automatically
    console.log('🔄 Step 3: Syncing to all connected watches...');
    await syncToAllDevices(medicationWithId, false);

  } catch (error) {
    console.error('❌ Both devices setup failed:', error);
    console.error('Error stack:', error.stack);
    setLoading(false);
    showAlert('error', 'Error', `Failed to save or sync medication: ${error.message}`, {
      onClose: closeAlert,
    });
  }
};


  const handleCompleteSetup = async () => {
    if (!medicineData) {
      showAlert('error', 'Error', 'Medicine data missing.', {
        onClose: closeAlert,
      });
      return;
    }
    if (!user) {
      showAlert('error', 'Authentication Error', 'You must be logged in', {
        onClose: () => {
          closeAlert();
          navigation.navigate('Login');
        },
      });
      return;
    }

    const finalMedicineData = {
      ...medicineData,
      alertSettings: { alertType, earlyReminder, waitOption },
    };

    switch (alertType) {
      case 'phone':
        await handlePhoneOnly(finalMedicineData);
        break;
      case 'watch':
        await handleWatchOnly(finalMedicineData);
        break;
      case 'both':
        await handleBothDevices(finalMedicineData);
        break;
      default:
        showAlert('error', 'Error', 'Invalid alert type', {
          onClose: closeAlert,
        });
    }
  };

  const handleBack = () => {
    navigation.navigate('AddMedicine', {
      medicine: medicineData,
      fromAlertSettings: true,
    });
  };

  const alertTypeOptions = [
    { id: 'phone', icon: phoneIcon, title: '  Phone Only ', subtitle: '  Alerts on your phone' },
    { id: 'watch', icon: watchIcon, title: '  Watch Only ', subtitle: '  Alerts on your smart watch' },
    {
      id: 'both',
      icon: bothIcon,
      title: '  Both Devices',
      subtitle: '  Alerts on phone and watch',
      recommended: true,
    },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack}>
          <AntDesign name="arrowleft" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Alert Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={styles.medicineCard}>
          <View style={styles.medicineIcon}><Text style={styles.medicineIconText}>💊</Text></View>
          <Text style={styles.medicineName}>{medicineData?.name || 'Medicine Name'}</Text>
          <Text style={styles.medicineDosage}>Take: {medicineData?.dosage || 'dosage'}</Text>
          <Text style={styles.medicineFrequency}>{medicineData?.frequency || 'frequency'}</Text>
          {medicineData?.reminderTimes?.length > 0 && (
            <View style={styles.timeContainer}>
              <Text style={styles.timeIcon}>🕘</Text>
              <Text style={styles.timeText}>{medicineData.reminderTimes.join(', ')}</Text>
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>How would you like to be reminded?</Text>
          {alertTypeOptions.map(option => (
            <TouchableOpacity
              key={option.id}
              style={[styles.optionCard, alertType === option.id && styles.optionCardSelected]}
              onPress={() => setAlertType(option.id)}
            >
              <View style={styles.optionLeft}>
                <Image source={option.icon} style={{ width: 28, height: 28, resizeMode: 'contain' }} />
                <View style={styles.optionContent}>
                  <Text style={styles.optionTitle}>{option.title}</Text>
                  <Text style={styles.optionSubtitle}>{option.subtitle}</Text>
                  {option.recommended && <View style={styles.recommendedBadge}><Text style={styles.recommendedText}>Recommended</Text></View>}
                </View>
              </View>
              {alertType === option.id && <View style={styles.checkmark}><Text style={styles.checkmarkText}>✓</Text></View>}
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Additional Options</Text>

          <TouchableOpacity
            style={[styles.toggleOptionCard, earlyReminder && styles.toggleOptionCardActive]}
            onPress={() => setEarlyReminder(!earlyReminder)}
          >
            <View style={styles.optionLeft}>
              <Text style={styles.optionIcon}>🔔</Text>
              <View style={styles.optionContent}>
                <Text style={styles.optionTitle}>  Early Reminder</Text>
                <Text style={styles.optionSubtitle}>  Get a gentle alert 5 minutes early</Text>
              </View>
            </View>
            <Switch
              value={earlyReminder}
              onValueChange={setEarlyReminder}
              thumbColor={earlyReminder ? '#9D4EDD' : '#f4f3f4'}
              trackColor={{ false: '#767577', true: '#E8D5F2' }}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.toggleOptionCard, waitOption && styles.toggleOptionCardActive]}
            onPress={() => setWaitOption(!waitOption)}
          >
            <View style={styles.optionLeft}>
              <Text style={styles.optionIcon}>⏰</Text>
              <View style={styles.optionContent}>
                <Text style={styles.optionTitle}>  Allow "Wait 10 Minutes"</Text>
                <Text style={styles.optionSubtitle}>  Option to delay if you're busy</Text>
              </View>
            </View>
            <Switch
              value={waitOption}
              onValueChange={setWaitOption}
              thumbColor={waitOption ? '#9D4EDD' : '#f4f3f4'}
              trackColor={{ false: '#767577', true: '#E8D5F2' }}
            />
          </TouchableOpacity>
        </View>

        <View style={styles.bottomSpacing} />
      </ScrollView>

      <View style={styles.bottomContainer}>
        <TouchableOpacity style={styles.backBottomButton} onPress={handleBack}>
          <Text style={styles.backBottomButtonText}>Back</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.completeButton} onPress={handleCompleteSetup} disabled={loading}>
          <Text style={styles.completeButtonText}>
            {medicineData?.isEditing ? 'Update Meds' : 'Add Meds'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Custom Alert Component */}
      <CustomAlert
        visible={alertState.visible}
        type={alertState.type}
        title={alertState.title}
        message={alertState.message}
        onClose={alertState.onClose}
        onConfirm={alertState.onConfirm}
        onCancel={alertState.onCancel}
        confirmText={alertState.confirmText}
        cancelText={alertState.cancelText}
        okText={alertState.okText}
        loading={loading}
        devices={alertState.devices}
        onSelectDevice={alertState.onSelectDevice}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5E5',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  headerSpacer: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  medicineCard: {
    backgroundColor: '#fff',
    margin: 16,
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  medicineIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  medicineIconText: {
    fontSize: 30,
  },
  medicineName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
    marginBottom: 4,
  },
  medicineDosage: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  medicineFrequency: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  timeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
  },
  timeIcon: {
    fontSize: 16,
    marginRight: 6,
  },
  timeText: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  optionCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 2,
    borderColor: '#E5E5E5',
  },
  optionCardSelected: {
    borderColor: '#9D4EDD',
    backgroundColor: '#F9F5FF',
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  optionIcon: {
    fontSize: 24,
  },
  optionContent: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  optionSubtitle: {
    fontSize: 13,
    color: '#666',
  },
  recommendedBadge: {
    backgroundColor: '#9D4EDD',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  recommendedText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  checkmark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#9D4EDD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmarkText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  toggleOptionCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E5E5E5',
  },
  toggleOptionCardActive: {
    borderColor: '#9D4EDD',
    backgroundColor: '#F9F5FF',
  },
  bottomSpacing: {
    height: 20,
  },
  bottomContainer: {
    flexDirection: 'row',
    padding: 16,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
    gap: 12,
  },
  backBottomButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#F8F9FA',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E5E5',
  },
  backBottomButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  completeButton: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#9D4EDD',
    alignItems: 'center',
  },
  completeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
});