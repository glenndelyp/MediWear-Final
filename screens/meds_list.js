import React, { useState, useEffect } from "react";
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    SafeAreaView,
    ScrollView,
    Platform,
    Image,
} from "react-native";
import { MaterialIcons, Ionicons } from "@expo/vector-icons";
import LoggingService from '../services/LoggingService';
import FirestoreDataService from '../services/FirestoreDataService';
import BluetoothService from '../services/BluetoothService';
import CustomAlert from '../components/CustomAlert'; // Import your custom alert

import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from '../services/firebaseConfig';

import { 
    collection,     
    query, 
    where, 
    onSnapshot, 
    doc, 
    deleteDoc,
} from 'firebase/firestore';

export default function MedicineList({ navigation }) {
    const [medicines, setMedicines] = useState([]);
    const [currentDate, setCurrentDate] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [user, setUser] = useState(null);
    const [syncingMedicines, setSyncingMedicines] = useState({});
    const [connectedDevices, setConnectedDevices] = useState([]);
    const auth = getAuth();

    // ✅ ADD THESE STATE VARIABLES FOR CUSTOM ALERT
    const [alertConfig, setAlertConfig] = useState({
        visible: false,
        type: 'error',
        title: '',
        message: '',
        onConfirm: () => {},
        onCancel: () => {},
        confirmText: 'Confirm',
        cancelText: 'Cancel',
        okText: 'OK',
        loading: false,
        devices: [],
        onSelectDevice: () => {},
    });

    // ✅ HELPER FUNCTION TO SHOW ALERTS
    const showAlert = (config) => {
        setAlertConfig({
            visible: true,
            type: config.type || 'error',
            title: config.title || 'Alert',
            message: config.message || '',
            onConfirm: config.onConfirm || (() => {}),
            onCancel: config.onCancel || closeAlert,
            confirmText: config.confirmText || 'Confirm',
            cancelText: config.cancelText || 'Cancel',
            okText: config.okText || 'OK',
            loading: config.loading || false,
            devices: config.devices || [],
            onSelectDevice: config.onSelectDevice || (() => {}),
        });
    };

    // ✅ HELPER FUNCTION TO CLOSE ALERT
    const closeAlert = () => {
        setAlertConfig(prev => ({ ...prev, visible: false }));
    };

    const getFormattedDate = () => {
        const today = new Date();
        const options = {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        };
        return today.toLocaleDateString('en-US', options);
    };

    const isMedicationActiveToday = (medicine) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0); 
        
        if (medicine.startDate) {
            const startDate = new Date(medicine.startDate);
            startDate.setHours(0, 0, 0, 0);
            
            if (startDate > today) {
                return false;
            }
        }
        
        if (medicine.endDate) {
            const endDate = new Date(medicine.endDate);
            endDate.setHours(0, 0, 0, 0);
            
            if (endDate < today) {
                return false;
            }
        }
        
        return true;
    };

    const cleanupOldData = async () => {
        try {
            if (!user || !user.uid) return;
            
            await FirestoreDataService.cleanupOldDailyProgress(user.uid);
            await FirestoreDataService.clearOldNotifications(user.uid, 30);
            
            console.log('Cleaned up old data');
        } catch (error) {
            console.error('Failed to cleanup old data:', error);
        }
    };
    
    const loadMedicines = (userId) => {
        if (!userId) {
            setMedicines([]);
            setIsLoading(false);
            return () => {};
        }
        
        cleanupOldData();
        
        const medsQuery = query(
            collection(db, "medications"),
            where("userId", "==", userId)
        );

        const unsubscribe = onSnapshot(medsQuery, async (snapshot) => {
            try {
                const fetchedMedicines = snapshot.docs.map(doc => ({
                    id: doc.id,
                    ...doc.data(),
                }));
                
                if (fetchedMedicines.length > 0 && medicines.length === 0) {
                    await LoggingService.addLog(
                        'system',
                        `Loaded ${fetchedMedicines.length} medicines from Firestore`,
                        `User ID: ${userId}`
                    );
                }
                
                setMedicines(fetchedMedicines);
                setCurrentDate(getFormattedDate());
                setIsLoading(false);

            } catch (error) {
                console.error("Error processing Firestore data:", error);
                setIsLoading(false);
            }
        }, (error) => {
            console.error("Firestore subscription failed:", error);
            setIsLoading(false);
        });

        return unsubscribe;
    };

    useEffect(() => {
        const checkDevices = () => {
            const status = BluetoothService.getConnectionStatus();
            if (status.devices && status.devices.length > 0) {
                setConnectedDevices(status.devices);
            } else {
                setConnectedDevices([]);
            }
        };
        
        checkDevices();
        const interval = setInterval(checkDevices, 3000);
        
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        const authUnsubscribe = onAuthStateChanged(auth, firebaseUser => {
            setUser(firebaseUser);
            
            if (firebaseUser) {
                const firestoreUnsubscribe = loadMedicines(firebaseUser.uid);
                return () => {
                    if (firestoreUnsubscribe) firestoreUnsubscribe();
                };
            } else {
                setMedicines([]);
                setIsLoading(false);
            }
        });

        return () => authUnsubscribe();
    }, []); 

    const getNextReminderTime = (medicine) => {
        if (!isMedicationActiveToday(medicine)) {
            if (medicine.startDate) {
                const startDate = new Date(medicine.startDate);
                return `Starts ${startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
            }
            return 'Not yet active';
        }

        if (!medicine.reminderTimes || medicine.reminderTimes.length === 0) {
            return 'No reminders set';
        }

        const now = new Date();
        const currentTime = now.getHours() * 60 + now.getMinutes();

        const reminderMinutes = medicine.reminderTimes.map(timeStr => {
            const [time, meridiem] = timeStr.split(' ');
            if (!time || !meridiem) return null;

            let [hours, minutes] = time.split(':').map(Number);

            if (meridiem.toUpperCase() === 'PM' && hours < 12) {
                hours += 12;
            } else if (meridiem.toUpperCase() === 'AM' && hours === 12) {
                hours = 0;
            }

            return hours * 60 + minutes;
        }).filter(time => time !== null);

        const nextReminder = reminderMinutes
            .filter(time => time > currentTime)
            .sort((a, b) => a - b)[0];

        if (nextReminder) {
            const hours = Math.floor(nextReminder / 60);
            const minutes = nextReminder % 60;
            const displayHours = hours > 12 ? hours - 12 : (hours === 0 ? 12 : hours);
            const meridiem = hours >= 12 ? 'PM' : 'AM';
            return `${displayHours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ${meridiem}`;
        }

        if (reminderMinutes.length > 0) {
            const firstReminder = Math.min(...reminderMinutes);
            const hours = Math.floor(firstReminder / 60);
            const minutes = firstReminder % 60;
            const displayHours = hours > 12 ? hours - 12 : (hours === 0 ? 12 : hours);
            const meridiem = hours >= 12 ? 'PM' : 'AM';
            return `${displayHours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ${meridiem} (Tomorrow)`;
        }

        return 'No valid reminders';
    };

    // ✅ UPDATED: Replace Alert.alert with showAlert
    const handleDelete = async (id) => {
        const medicine = medicines.find(m => m.id === id);
        
        showAlert({
            type: 'confirm',
            title: 'Delete Medicine',
            message: 'Are you sure you want to delete this medicine? This action cannot be undone.',
            confirmText: 'Delete',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    const medRef = doc(db, "medications", id);
                    await deleteDoc(medRef);

                    await LoggingService.addLog(
                        'system',
                        `Medicine deleted: ${medicine?.name || 'Unknown'}`,
                        `Medicine ID: ${id}, Dosage: ${medicine?.dosage || 'N/A'}`
                    );

                    // Show success alert
                    closeAlert();
                    setTimeout(() => {
                        showAlert({
                            type: 'success',
                            title: 'Success',
                            message: 'Medicine deleted successfully',
                            okText: 'OK'
                        });
                    }, 300);
                } catch (error) {
                    console.error('Failed to delete medicine:', error);
                    closeAlert();
                    setTimeout(() => {
                        showAlert({
                            type: 'error',
                            title: 'Error',
                            message: 'Failed to delete medicine. Please check your network connection.',
                            okText: 'OK'
                        });
                    }, 300);
                }
            },
            onCancel: closeAlert
        });
    };

    // ✅ UPDATED: Replace Alert.alert with showAlert
    const handleSyncToDevice = async (medicine) => {
        try {
            const connectionStatus = BluetoothService.getConnectionStatus();
            
            if (!connectionStatus.isConnected || connectedDevices.length === 0) {
                showAlert({
                    type: 'confirm',
                    title: 'No Device Connected',
                    message: 'Please connect to your MediWear device first.',
                    confirmText: 'Connect',
                    cancelText: 'Cancel',
                    onConfirm: () => {
                        closeAlert();
                        navigation.navigate('Device');
                    },
                    onCancel: closeAlert
                });
                return;
            }

            if (connectedDevices.length > 1) {
                // Show device selection
                showAlert({
                    type: 'device-selection',
                    title: 'Select Device',
                    message: `${connectedDevices.length} devices connected. Choose where to sync:`,
                    devices: [
                        ...connectedDevices.map(device => ({
                            id: device.id,
                            name: device.name || device.id.substring(0, 8)
                        })),
                        { id: 'all', name: 'All Devices' }
                    ],
                    cancelText: 'Cancel',
                    onSelectDevice: (device) => {
                        closeAlert();
                        if (device.id === 'all') {
                            syncToAllDevices(medicine);
                        } else {
                            syncToSpecificDevice(medicine, device.id);
                        }
                    }
                });
            } else {
                await syncToSpecificDevice(medicine, connectedDevices[0].id);
            }
        } catch (error) {
            console.error('Sync failed:', error);
            showAlert({
                type: 'error',
                title: 'Error',
                message: 'Failed to initiate sync',
                okText: 'OK'
            });
        }
    };

    const syncToSpecificDevice = async (medicine, deviceId) => {
        try {
            setSyncingMedicines(prev => ({ ...prev, [medicine.id]: true }));

            await LoggingService.addLog(
                'sync',
                `Syncing medication to device: ${medicine.name}`,
                `Device: ${deviceId}, Dosage: ${medicine.dosage}`
            );

            const response = await BluetoothService.syncMedicationToDevice(medicine, deviceId);
            
            setSyncingMedicines(prev => ({ ...prev, [medicine.id]: false }));

            if (response && response.accepted) {
                showAlert({
                    type: 'success',
                    title: 'Sync Successful ',
                    message: `${medicine.name} synced to device.`,
                    okText: 'OK'
                });
                
                await LoggingService.addLog(
                    'sync',
                    `Successfully synced: ${medicine.name}`,
                    `Device ${deviceId} accepted`
                );
            } else {
                showAlert({
                    type: 'error',
                    title: 'Sync Declined',
                    message: 'The device user declined the medication sync.',
                    okText: 'OK'
                });
                
                await LoggingService.addLog(
                    'sync',
                    `Sync declined for: ${medicine.name}`,
                    `Device ${deviceId} rejected`
                );
            }
        } catch (error) {
            setSyncingMedicines(prev => ({ ...prev, [medicine.id]: false }));
            
            console.error('Sync failed:', error);
            showAlert({
                type: 'error',
                title: 'Sync Failed',
                message: `Failed to sync ${medicine.name}: ${error.message}`,
                okText: 'OK'
            });
            
            await LoggingService.addLog(
                'sync',
                `Failed to sync: ${medicine.name}`,
                `Error: ${error.message}`
            );
        }
    };

    const syncToAllDevices = async (medicine) => {
        try {
            setSyncingMedicines(prev => ({ ...prev, [medicine.id]: true }));

            await LoggingService.addLog(
                'sync',
                `Broadcasting medication to all devices: ${medicine.name}`,
                `Total devices: ${connectedDevices.length}`
            );

            const results = await BluetoothService.broadcastCommand({
                cmd: 'SYNC_MED',
                name: medicine.name,
                dosage: medicine.dosage,
                hour: parseInt(medicine.reminderTimes[0]?.split(':')[0]) || 0,
                minute: parseInt(medicine.reminderTimes[0]?.split(':')[1]) || 0,
                frequency: medicine.frequency || 'Daily',
                days: medicine.days || 'Daily',
                pill_quantity: medicine.pill_quantity || 0
            });
            
            setSyncingMedicines(prev => ({ ...prev, [medicine.id]: false }));

            showAlert({
                type: 'success',
                title: 'Broadcast Complete',
                message: `Sent to ${results.successful}/${results.total} devices`,
                okText: 'OK'
            });
            
            await LoggingService.addLog(
                'sync',
                `Broadcast complete: ${medicine.name}`,
                `Success: ${results.successful}/${results.total} devices`
            );
        } catch (error) {
            setSyncingMedicines(prev => ({ ...prev, [medicine.id]: false }));
            console.error('Broadcast failed:', error);
            showAlert({
                type: 'error',
                title: 'Broadcast Failed',
                message: error.message,
                okText: 'OK'
            });
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            <ScrollView
                style={styles.scrollView}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
            >
                <View style={styles.header}>
                    <View style={styles.headerTopRow}>
                        <Text style={styles.headerTitle}>My Medications</Text>
                    </View>

                    <Text style={styles.headerDate}>{currentDate}</Text>

                    <View style={styles.headerBadge}>
                        <Text style={styles.headerBadgeText}>
                            {medicines.length} total medicines
                        </Text>
                    </View>
                </View>

                {isLoading ? (
                    <View style={styles.emptyState}>
                        <MaterialIcons name="hourglass-empty" size={64} color="#9CA3AF" />
                        <Text style={styles.emptyTitle}>Loading...</Text>
                        <Text style={styles.emptySubtitle}>
                            Fetching your medications data
                        </Text>
                    </View>
                ) : !user ? (
                    <View style={styles.emptyState}>
                        <MaterialIcons name="lock-outline" size={64} color="#9CA3AF" />
                        <Text style={styles.emptyTitle}>Please Log In</Text>
                        <Text style={styles.emptySubtitle}>
                            Sign in to view your medications
                        </Text>
                        <TouchableOpacity
                            style={styles.primaryButton}
                            onPress={() => navigation.navigate("Login")}
                        >
                            <Text style={styles.primaryButtonText}>Go to Login</Text>
                        </TouchableOpacity>
                    </View>
                ) : medicines.length === 0 ? (
                    <View style={styles.emptyState}>
                        <MaterialIcons name="medical-services" size={64} color="#9CA3AF" />
                        <Text style={styles.emptyTitle}>No Medications</Text>
                        <Text style={styles.emptySubtitle}>
                            Add your first medication to get started.
                        </Text>
                    </View>
                ) : (
                    <View style={styles.listContainer}>
                        {medicines.map((item) => {
                            const isActive = isMedicationActiveToday(item);
                            const currentQty = item.currentQuantity || 0;
                            const nextReminderText = getNextReminderTime(item);
                            const isLow = currentQty <= (item.refillReminder || 3);
                            const isSyncing = syncingMedicines[item.id] || false;

                            return (
                                <View key={item.id} style={styles.medicineCard}>
                                    <View style={styles.cardHeader}>
                                        <View
                                            style={[
                                                styles.statusChip,
                                                { backgroundColor: isActive ? '#D1FAE5' : '#E0E7FF' }
                                            ]}
                                        >
                                            <Text style={[
                                                styles.statusChipText, 
                                                { color: isActive ? '#10B981' : '#6366F1' }
                                            ]}>
                                                {isActive ? 'Active' : 'Scheduled'}
                                            </Text>
                                        </View>

                                        <View style={styles.syncContainer}>
                                            {connectedDevices.length > 0 && (
                                                <View style={styles.deviceCountBadge}>
                                                    <Text style={styles.deviceCountText}>
                                                        {connectedDevices.length}
                                                    </Text>
                                                </View>
                                            )}
                                            <TouchableOpacity
                                                style={[
                                                    styles.syncButtonTopRight,
                                                    isSyncing && styles.syncButtonDisabled
                                                ]}
                                                onPress={() => handleSyncToDevice(item)}
                                                disabled={isSyncing}
                                            >
                                                 <Image
                                                    source={require('../assets/sync.png')}
                                                    style={{ width: 20, height: 20 }}
                                                    resizeMode="contain"
                                                />
                                            </TouchableOpacity>
                                        </View>
                                    </View>

                                    <Text style={styles.medicineName}>{item.name}</Text>
                                    <Text style={styles.medicineDosage}>{item.dosage}</Text>

                                    <View style={styles.detailsGrid}>
                                        <View style={styles.detailBox}>
                                            <Image
                                                source={require('../assets/clock.png')}
                                                style={{ width: 25, height: 25, tintColor: '#9D4EDD' }}
                                                resizeMode="contain"
                                            />
                                            <Text style={styles.detailLabel}>Next Dose</Text>
                                            <Text style={styles.detailValue}>{nextReminderText}</Text>
                                        </View>

                                        <View style={styles.detailBox}>
                                            <Image
                                                source={require('../assets/pill_bottle.png')}
                                                style={{ width: 30, height: 30, tintColor: '#9D4EDD' }}
                                                resizeMode="contain"
                                            />
                                            <Text style={styles.detailLabel}>Inventory</Text>
                                            <Text style={[styles.detailValue, isLow && { color: '#EF4444' }]}>
                                                {currentQty} pill{currentQty !== 1 ? 's' : ''}
                                            </Text>
                                        </View>
                                    </View>

                                    {item.takeWithFood && (
                                        <View style={styles.foodTag}>
                                            <Ionicons name="restaurant-outline" size={16} color="#F59E0B" />
                                            <Text style={styles.foodText}>Take with food</Text>
                                        </View>
                                    )}

                                    <View style={styles.actionRow}>
                                        <TouchableOpacity
                                            style={[styles.actionButton, styles.detailsButton]}
                                            onPress={() => navigation.navigate('MedicineDetails', { medicine: item })}
                                        >
                                            <Text style={styles.detailsButtonText}>View Details</Text>
                                        </TouchableOpacity>

                                        <TouchableOpacity
                                            style={[styles.actionButton, styles.deleteButton]}
                                            onPress={() => handleDelete(item.id)}
                                        >
                                            <Text style={styles.deleteButtonText}>Delete</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                )}
            </ScrollView>

            {user && (
                <TouchableOpacity
                    style={styles.fab}
                    onPress={() => navigation.navigate("AddMedicine")}
                >
                    <Image
                        source={require('../assets/plus-sign.png')}
                        style={{ width: 28, height: 28, tintColor: '#fff' }}
                        resizeMode="contain"
                    />
                </TouchableOpacity>
            )}

            {/* ✅ ADD THE CUSTOM ALERT COMPONENT */}
            <CustomAlert
                visible={alertConfig.visible}
                type={alertConfig.type}
                title={alertConfig.title}
                message={alertConfig.message}
                onClose={closeAlert}
                onConfirm={alertConfig.onConfirm}
                onCancel={alertConfig.onCancel}
                confirmText={alertConfig.confirmText}
                cancelText={alertConfig.cancelText}
                okText={alertConfig.okText}
                loading={alertConfig.loading}
                devices={alertConfig.devices}
                onSelectDevice={alertConfig.onSelectDevice}
            />
        </SafeAreaView>
    );
}


const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F9FAFB",
  },
  scrollContent: {
    paddingBottom: 100,
  },
  header: {
    backgroundColor: "#fff",
    paddingHorizontal: 20,
    paddingTop: Platform.OS === "ios" ? 50 : 30,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: "#1E293B",
  },
  headerDate: {
    fontSize: 15,
    color: "#6B7280",
    marginTop: 4,
  },
  headerBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    marginTop: 10,
    gap: 6,
    alignSelf: "flex-start",
  },
  headerBadgeText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#2563EB",
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between', 
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 16,          
  },
  buttonContainer: {
    marginLeft: 20, 
    marginRight: 20,
    paddingRight: 25, 
    paddingTop: 12,
    width: 45,
    height: 45,
  },
  inventoryButton: {
    backgroundColor: '#9D4EDD',
    width: 60,
    height: 60,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1.41,
    elevation: 2,
  },
  listContainer: {
    padding: 16,
  },
  medicineCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 4,
  },
  statusChipText: {
    fontSize: 13,
    fontWeight: "600",
  },
  syncContainer: {
    position: 'relative',
  },
  deviceCountBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#10b981',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    borderWidth: 2,
    borderColor: '#fff',
  },
  deviceCountText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  syncButtonTopRight: {
    backgroundColor: "#F3E8FF",
    borderWidth: 1,
    borderColor: "#9D4EDD",
    borderRadius: 10,
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  syncButtonDisabled: {
    opacity: 0.6,
  },
  medicineName: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111827",
  },
  medicineDosage: {
    fontSize: 14,
    color: "#6B7280",
    marginBottom: 12,
  },
  detailsGrid: {
    flexDirection: "row",
    gap: 10,
  },
  detailBox: {
    flex: 1,
    backgroundColor: "#F3F4F6", 
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  detailLabel: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 2,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1E293B",
    marginTop: 2,
  },
  foodTag: {
    flexDirection: "row",
    backgroundColor: "#FFFBEB",
    padding: 8,
    borderRadius: 8,
    alignItems: "center",
    gap: 6,
    marginTop: 10,
  },
  foodText: {
    color: "#D97706",
    fontSize: 13,
    fontWeight: "500",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 10,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    paddingVertical: 10,
    gap: 6,
  },
  detailsButton: {
    backgroundColor: "#F3F4F6",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  detailsButtonText: {
    color: "#2563EB",
    fontSize: 14,
    fontWeight: "600",
  },
  deleteButton: {
    backgroundColor: "#F3F4F6",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  deleteButtonText: {
    color: "#EF4444",
    fontSize: 14,
    fontWeight: "600",
  },
  primaryButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2563EB",
    paddingVertical: 12,
    borderRadius: 10,
    gap: 6,
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
    marginTop: 80,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111827",
    marginTop: 10,
  },
  emptySubtitle: {
    fontSize: 15,
    color: "#6B7280",
    textAlign: "center",
    marginTop: 4,
  },
  fab: {
    position: "absolute",
    bottom: 25,
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 40,
    backgroundColor: "#9D4EDD",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#8c18d4ff",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
  },
});