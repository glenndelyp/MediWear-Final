import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, SafeAreaView, Alert, Image, Animated } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { AntDesign, Entypo, FontAwesome5, Ionicons } from "@expo/vector-icons";
import BluetoothService from '../services/BluetoothService';
import FirestoreDataService from '../services/FirestoreDataService';


import { db, auth } from '../services/firebaseConfig';
import { collection, query, where, onSnapshot, getDoc, doc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';

export default function Home({ navigation }) {
  const [userId, setUserId] = useState(null);
  const [todayMedicines, setTodayMedicines] = useState([]);
  
  // Device stats (when connected)
  const [deviceStats, setDeviceStats] = useState({
    totalDoses: 0,
    takenDoses: 0,
    missedDoses: 0,
    snoozedDoses: 0,
    dismissedDoses: 0,
    completionPercentage: 0
  });
  
  const [weeklyProgress, setWeeklyProgress] = useState(0);
  const [streak, setStreak] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [deviceAdherenceData, setDeviceAdherenceData] = useState(null);
  const [hasNotification, setHasNotification] = useState(false);
  const [logPushNotifications, setLogPushNotifications] = useState([]);
  const [connectedDevices, setConnectedDevices] = useState([]);
  const [showBanner, setShowBanner] = useState(true);
  const [bannerAnimation] = useState(new Animated.Value(0));

  // USER-SPECIFIC KEYS
  const getStatusStorageKey = (uid) => `medicine_status_${uid}_`;
  const getDailyStatusKey = (uid) => `daily_status_${uid}_`;
  const getDeviceAdherenceKey = (uid) => `device_adherence_data_${uid}`;
  const getLogPushNotificationKey = (uid) => `log_push_notifications_${uid}`;
  const getBannerDismissedKey = (uid) => `device_banner_dismissed_${uid}`;

  const [userData, setUserData] = useState({
    name: 'User',
    email: 'user@example.com',
  });

useFocusEffect(
  React.useCallback(() => {
    loadUserData();
  }, [])
);


const loadUserData = async () => {
  try {
    // Try loading from Firestore first if user is logged in
    if (userId) {
      try {
        const userDocRef = doc(db, 'users', userId);
        const userDoc = await getDoc(userDocRef);
        
        if (userDoc.exists()) {
          const firestoreData = userDoc.data();
          console.log('✅ Loaded user data from Firestore:', firestoreData.name);
          
          setUserData({
            name: firestoreData.name || 'User',
            email: firestoreData.email || 'user@example.com',
          });
          
          // Sync to AsyncStorage for offline access
          const updatedUserData = {
            name: firestoreData.name,
            email: firestoreData.email,
            age: firestoreData.age,
            phone: firestoreData.phone,
            address: firestoreData.address,
            uid: userId
          };
          await AsyncStorage.setItem('userData', JSON.stringify(updatedUserData));
          
          return; // Exit early if Firestore load successful
        }
      } catch (firestoreError) {
        console.log('⚠️ Firestore load failed, falling back to AsyncStorage');
      }
    }
    
    // Fallback to AsyncStorage
    const storedData = await AsyncStorage.getItem('userData');
    if (storedData) {
      const parsedData = JSON.parse(storedData);
      console.log('📱 Loaded user data from AsyncStorage:', parsedData.name);
      setUserData({
        name: parsedData.name || 'User',
        email: parsedData.email || 'user@example.com',
      });
    }
  } catch (error) {
    console.error('Error loading user data:', error);
  }
};

// And update the useFocusEffect to depend on userId:

useFocusEffect(
  React.useCallback(() => {
    if (userId) {
      loadUserData();
    }
  }, [userId])
);

  const getFirstName = (fullName) => {
    if (!fullName) return 'User';
    const names = fullName.trim().split(' ');
    return names[0];
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserId(user.uid);
      } else {
        setUserId(null);
        setTodayMedicines([]);
        setDeviceStats({ totalDoses: 0, takenDoses: 0, missedDoses: 0, snoozedDoses: 0, dismissedDoses: 0, completionPercentage: 0 });
        setWeeklyProgress(0);
        setStreak(0);
        setLogPushNotifications([]);
        setHasNotification(false);
        setDeviceAdherenceData(null);
      }
      setIsLoading(false);
    });

    return unsubscribe;
  }, []);

  // Load notification status and banner preference
  useEffect(() => {
    if (userId) {
      loadLogPushNotifications(userId);
      loadBannerPreference(userId);
    }
  }, [userId]);

  const loadBannerPreference = async (uid) => {
    try {
      const key = getBannerDismissedKey(uid);
      const dismissed = await AsyncStorage.getItem(key);
      setShowBanner(dismissed !== 'true');
    } catch (error) {
      console.error('Error loading banner preference:', error);
    }
  };

  const dismissBanner = async () => {
    if (!userId) return;
    
    // Animate out
    Animated.timing(bannerAnimation, {
      toValue: -100,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      setShowBanner(false);
    });

    try {
      const key = getBannerDismissedKey(userId);
      await AsyncStorage.setItem(key, 'true');
    } catch (error) {
      console.error('Error saving banner preference:', error);
    }
  };

  // Animate banner in when showing
  useEffect(() => {
    if (showBanner && connectedDevices.length > 0) {
      Animated.spring(bannerAnimation, {
        toValue: 0,
        tension: 50,
        friction: 7,
        useNativeDriver: true,
      }).start();
    }
  }, [showBanner, connectedDevices.length]);

  const loadLogPushNotifications = async (uid) => {
    if (!uid) {
      setLogPushNotifications([]);
      setHasNotification(false);
      return;
    }

    try {
      const LOG_PUSH_KEY = getLogPushNotificationKey(uid);
      const data = await AsyncStorage.getItem(LOG_PUSH_KEY);
      
      if (data) {
        const parsed = JSON.parse(data);
        const sortedNotifications = parsed.sort((a, b) => 
          new Date(b.timestamp) - new Date(a.timestamp)
        );
        setLogPushNotifications(sortedNotifications);
        const hasUnread = sortedNotifications.some(notif => !notif.read);
        setHasNotification(hasUnread);
        console.log(`Loaded ${sortedNotifications.length} log push notifications`);
      } else {
        setLogPushNotifications([]);
        setHasNotification(false);
      }
    } catch (error) {
      console.error('Failed to load log push notifications:', error);
      setLogPushNotifications([]);
      setHasNotification(false);
    }
  };

  const handleBellPress = () => {
    navigation.navigate('NotificationLog');
  };

  useEffect(() => {
    if (userId) {
      loadDeviceAdherenceData(userId);
    }
  }, [userId]);

  const loadDeviceAdherenceData = async (uid) => {
    if (!uid) {
      setDeviceAdherenceData(null);
      return;
    }

    try {
      const DEVICE_ADHERENCE_KEY = getDeviceAdherenceKey(uid);
      const allKeys = await AsyncStorage.getAllKeys();
      const adherenceKeys = allKeys.filter(key => key.startsWith(DEVICE_ADHERENCE_KEY));
      
      const allAdherenceData = {};
      
      for (const key of adherenceKeys) {
        const savedData = await AsyncStorage.getItem(key);
        if (savedData) {
          const parsedData = JSON.parse(savedData);
          
          if (parsedData.deviceId && 
              parsedData.deviceName && 
              parsedData.deviceName !== 'undefined' &&
              typeof parsedData.percentage === 'number') {
            
            if (!allAdherenceData[parsedData.deviceId] || 
                parsedData.lastUpdated > allAdherenceData[parsedData.deviceId].lastUpdated) {
              allAdherenceData[parsedData.deviceId] = parsedData;
            }
          }
        }
      }
      
      if (Object.keys(allAdherenceData).length > 0) {
        setDeviceAdherenceData(allAdherenceData);
        console.log('Loaded device adherence for', Object.keys(allAdherenceData).length, 'devices');
      } else {
        setDeviceAdherenceData(null);
      }
    } catch (error) {
      console.error('Failed to load device adherence data:', error);
      setDeviceAdherenceData(null);
    }
  };

  const saveDeviceAdherenceData = async (data, uid, deviceId) => {
    if (!uid) return;

    try {
      const DEVICE_ADHERENCE_KEY = `${getDeviceAdherenceKey(uid)}_${deviceId}`;
      await AsyncStorage.setItem(DEVICE_ADHERENCE_KEY, JSON.stringify(data));
      console.log(`Saved device adherence data for ${data.deviceName || deviceId}`);
    } catch (error) {
      console.error('Failed to save device adherence data:', error);
    }
  };

  const getCurrentDateKey = () => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  };

  const calculateStreak = async (uid) => {
    if (!uid) {
      setStreak(0);
      return;
    }

    try {
      const DAILY_STATUS_KEY = getDailyStatusKey(uid);
      const allKeys = await AsyncStorage.getAllKeys();
      const dailyStatusKeys = allKeys.filter(key => key.startsWith(DAILY_STATUS_KEY));
     
      if (dailyStatusKeys.length === 0) {
        setStreak(0);
        return;
      }

      const sortedDates = dailyStatusKeys
        .map(key => key.replace(DAILY_STATUS_KEY, ''))
        .sort((a, b) => new Date(b) - new Date(a));

      let currentStreak = 0;
      const today = getCurrentDateKey();

      for (const date of sortedDates) {
        const progressKey = `${DAILY_STATUS_KEY}${date}`;
        const progressData = await AsyncStorage.getItem(progressKey);
       
        if (progressData) {
          const progress = JSON.parse(progressData);
          const statuses = Object.values(progress);
          const takenCount = statuses.filter(item => item.status === 'taken').length;
          const totalCount = statuses.length;
         
          const completionRate = totalCount > 0 ? (takenCount / totalCount) : 0;
         
          if (completionRate >= 0.8) {
            currentStreak++;
          } else {
            break;
          }
        } else if (date === today) {
          continue;
        } else {
          break;
        }
      }

      setStreak(currentStreak);
    } catch (error) {
      console.error('Failed to calculate streak:', error);
      setStreak(0);
    }
  };

  const isMedicineScheduledForToday = (medicine) => {
    const today = new Date();
    const dayOfWeek = today.getDay();

    if (!medicine.days) return true;

    switch (medicine.days) {
      case 'Daily':
        return true;
      case 'Weekdays':
        return dayOfWeek >= 1 && dayOfWeek <= 5;
      case 'Weekends':
        return dayOfWeek === 0 || dayOfWeek === 6;
      case 'Mon-Wed-Fri':
        return dayOfWeek === 1 || dayOfWeek === 3 || dayOfWeek === 5;
      case 'Tue-Thu-Sat':
        return dayOfWeek === 2 || dayOfWeek === 4 || dayOfWeek === 6;
      default:
        return true;
    }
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

  const loadTodayMedicines = async () => {
    if (!userId) {
      setTodayMedicines([]);
      return () => {};
    }

    try {
      const q = query(
        collection(db, "medications"),
        where("userId", "==", userId)
      );
      
      const unsubscribe = onSnapshot(q, async (querySnapshot) => {
        const allMedicines = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        }));
        
        const filteredMedicines = allMedicines.filter(med =>
          med.reminderTimes &&
          med.reminderTimes.length > 0 &&
          med.reminderEnabled !== false &&
          isMedicineScheduledForToday(med) &&
          isMedicationActiveToday(med)
        );
        
        setTodayMedicines(filteredMedicines);
      });

      return unsubscribe;
    } catch (error) {
      console.error('Failed to load medicines:', error);
      setTodayMedicines([]);
      return () => {};
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      if (!userId) return;
     
      let unsubscribe;
     
      const loadData = async () => {
        unsubscribe = await loadTodayMedicines();
        await calculateStreak(userId);
        await loadDeviceAdherenceData(userId);
        await loadLogPushNotifications(userId);
      };
     
      loadData();

      return () => {
        if (unsubscribe && typeof unsubscribe === 'function') {
          unsubscribe();
        }
      };
    }, [userId])
  );

  // Listen to Bluetooth events
  useEffect(() => {
    const unsubscribe = BluetoothService.subscribe((data) => {
      if (!userId) return;

      // Handle adherence data
      if (data.type === 'ADHERENCE_DATA') {
        const deviceId = data.deviceId || 'unknown';
        const deviceName = data.deviceName || `Device ${deviceId.substring(0, 8)}`;
        
        console.log(`Device Adherence received from ${deviceName}:`, data.data);
       
        if (!data.data || typeof data.data.percentage !== 'number') {
          console.warn('Invalid adherence data received, skipping');
          return;
        }

        if (!deviceName || deviceName === 'undefined' || deviceName === 'Device undefined') {
          console.warn('Invalid device name, skipping adherence data');
          return;
        }

        const adherenceDataWithTimestamp = {
          ...data.data,
          deviceId: deviceId,
          deviceName: deviceName,
          lastUpdated: new Date().toISOString()
        };
       
        // Update device adherence state - THIS PERSISTS EVEN AFTER DISCONNECT
        setDeviceAdherenceData(prev => {
          const updated = { ...(prev || {}) };
          
          if (!updated[deviceId] || 
              updated[deviceId].lastUpdated < adherenceDataWithTimestamp.lastUpdated) {
            updated[deviceId] = adherenceDataWithTimestamp;
          }
          
          return updated;
        });
        
        // ✅ FIXED: Use totalMedications as active medication count
        const takenToday = data.data.takenToday ?? data.data.taken ?? 0;
        const missedToday = data.data.missedToday ?? data.data.missed ?? 0;
        const snoozedToday = data.data.snoozedToday ?? data.data.snoozed ?? 0;
        const dismissedToday = data.data.dismissedToday ?? data.data.dismissed ?? 0;
        
        // totalDoses now represents active medications on device
        const totalActiveMeds = data.data.totalMedications || data.data.activeMedications || 
                                (takenToday + missedToday + snoozedToday + dismissedToday);
        
        const completionPercentage = totalActiveMeds > 0 ? Math.round((takenToday / totalActiveMeds) * 100) : 0;

        setDeviceStats({
          totalDoses: totalActiveMeds,  // This is now "active medications"
          takenDoses: takenToday,
          missedDoses: missedToday,
          snoozedDoses: snoozedToday,
          dismissedDoses: dismissedToday,
          completionPercentage
        });

        // Update weekly progress - NO DECIMALS
        const weeklyProgressValue = data.data.weeklyProgress || data.data.weeklyAdherence || 0;
        setWeeklyProgress(Math.round(weeklyProgressValue));
        
        // Save to storage - PERSISTS after disconnect
        saveDeviceAdherenceData(adherenceDataWithTimestamp, userId, deviceId);
      }

      // Handle log push notifications when logs are saved
      if (data.type === 'LOGS_SAVED') {
        console.log('📥 LOGS_SAVED event received from LogScreen');
        // Reload notifications to show the new push event
        setTimeout(() => {
          loadLogPushNotifications(userId);
        }, 500);
      }
    });

    return () => unsubscribe();
  }, [userId]);

  // Monitor connected devices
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

  const getCurrentDate = () => {
    const today = new Date();
    const options = {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    };
    return today.toLocaleDateString('en-US', options);
  };

  const getCurrentTime = () => {
    const now = new Date();
    const hours = now.getHours();
   
    if (hours < 12) return 'Good Morning';
    if (hours < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const formatReminderTimes = (reminderTimes) => {
    if (!reminderTimes || reminderTimes.length === 0) return '';
    if (reminderTimes.length === 1) return reminderTimes[0];
    return `${reminderTimes[0]} (+${reminderTimes.length - 1} more)`;
  };

  const getAdherenceStatus = (percentage) => {
    const roundedPercentage = Math.round(percentage || 0);
    
    if (roundedPercentage >= 90) {
      return { text: 'Excellent Adherence', color: '#28a745', percentage: roundedPercentage };
    } else if (roundedPercentage >= 70) {
      return { text: 'Good Adherence', color: '#ffc107', percentage: roundedPercentage };
    } else if (roundedPercentage >= 50) {
      return { text: 'Needs Improvement', color: '#fd7e14', percentage: roundedPercentage };
    } else {
      return { text: 'Poor Adherence', color: '#dc3545', percentage: roundedPercentage };
    }
  };

  // Calculate network statistics for Device Network section
  const calculateNetworkStats = () => {
    if (!deviceAdherenceData || Object.keys(deviceAdherenceData).length === 0) {
      return {
        totalDevices: 0,
        onlineDevices: 0,
        offlineDevices: 0,
        totalMedications: 0,
        avgAdherence: 0,
        totalTakenToday: 0,
        devices: []
      };
    }

    const devices = Object.entries(deviceAdherenceData);
    const connectedIds = new Set(connectedDevices.map(d => d.id));
    
    let totalMedications = 0;
    let totalAdherence = 0;
    let totalTakenToday = 0;
    let onlineCount = 0;

    const devicesList = devices.map(([deviceId, data]) => {
      const isOnline = connectedIds.has(deviceId);
      if (isOnline) onlineCount++;
      
      totalMedications += data.totalMedications || data.activeMedications || 0;
      totalAdherence += data.percentage || data.adherenceRate || 0;
      totalTakenToday += data.takenToday || data.taken || 0;

      return {
        id: deviceId,
        name: data.deviceName || `Device ${deviceId.substring(0, 8)}`,
        adherence: Math.round(data.percentage || data.adherenceRate || 0),
        isOnline
      };
    });

    return {
      totalDevices: devices.length,
      onlineDevices: onlineCount,
      offlineDevices: devices.length - onlineCount,
      totalMedications,
      avgAdherence: devices.length > 0 ? Math.round(totalAdherence / devices.length) : 0,
      totalTakenToday,
      devices: devicesList.sort((a, b) => {
        // Sort: online first, then by adherence
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return b.adherence - a.adherence;
      })
    };
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!userId) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>🔒</Text>
          <Text style={styles.emptyTitle}>Please Log In</Text>
          <Text style={styles.emptySubtitle}>Your medication schedule is private. Log in to access it.</Text>
          <TouchableOpacity
            style={styles.loginButton}
            onPress={() => navigation.navigate("Login")}
          >
            <Text style={styles.loginButtonText}>Go to Login</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const hasDeviceConnected = connectedDevices.length > 0;
  const networkStats = calculateNetworkStats();

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 50 }}
      >
        <View style={styles.headerCard}>
          <View style={styles.headerContent}>
            <View style={styles.headerTopRow}>
              <View style={styles.menuAndGreeting}>
                <TouchableOpacity
                  style={styles.menuButton}
                  onPress={() => navigation.openDrawer()}
                >
                  <Image
                    source={require('../assets/menu-icon.png')}
                    style={styles.menuIcon}
                    resizeMode="contain"
                  />
                </TouchableOpacity>
               
                <Text style={styles.helloUsername}>
                  <Text style={styles.helloNormal}>  Hello, </Text>
                  <Text style={styles.helloBold}>{getFirstName(userData.name)}!</Text>
                </Text>
              </View>

              <TouchableOpacity
                style={styles.bellButton}
                onPress={handleBellPress}
              >
                <Image
                  source={require('../assets/bell.png')}
                  style={styles.menuIcon}
                  resizeMode="contain"
                />
                {hasNotification && <View style={styles.notificationDot} />}
              </TouchableOpacity>
            </View>
           
            <Text style={styles.greeting}>{getCurrentTime()}</Text>
            <Text style={styles.date}>{getCurrentDate()}</Text>

            <View style={styles.headerRow}>
              <View style={styles.streakContainer}>
                <FontAwesome5
                  name="fire"
                  size={24}
                  color={streak > 0 ? "#ff6b35" : "white"}
                  style={styles.streakIcon}
                />
                <Text style={styles.streakText}>{streak} Days Streak</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Device Connection Banner - Dismissible */}
        {hasDeviceConnected && showBanner && (
          <Animated.View 
            style={[
              styles.deviceBanner,
              { transform: [{ translateY: bannerAnimation }] }
            ]}
          >
            <View style={styles.deviceBannerContent}>
              <View style={styles.deviceBannerMain}>
                <View style={styles.deviceBannerLeft}>
                  <View style={styles.connectedDot} />
                  <View>
                    <Text style={styles.deviceBannerText}>
                      Device Connected
                    </Text>
                    <Text style={styles.deviceBannerSubtext}>
                      {connectedDevices.map(d => d.name).join(', ')}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity 
                  style={styles.dismissButton}
                  onPress={dismissBanner}
                >
                  <AntDesign name="close" size={18} color="#065f46" />
                </TouchableOpacity>
              </View>
            </View>
          </Animated.View>
        )}

        {/* Device Network Section */}
        <View style={styles.deviceNetworkSection}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Device Network</Text>
            {networkStats.totalDevices > 0 && (
              <TouchableOpacity 
                onPress={() => navigation.navigate('ConnectedDevices')}
                style={styles.viewAllButton}
              >
                <Text style={styles.viewAllText}>View All</Text>
                <Ionicons name="chevron-forward" size={16} color="#9D4EDD" />
              </TouchableOpacity>
            )}
          </View>

          {networkStats.totalDevices === 0 ? (
            // Empty State
            <View style={styles.emptyNetworkCard}>
              <Ionicons name="watch-outline" size={48} color="#d1d5db" />
              <Text style={styles.emptyNetworkTitle}>No Devices Connected</Text>
              <Text style={styles.emptyNetworkSubtitle}>
                Connect your MediWear watch to start monitoring
              </Text>
              <TouchableOpacity 
                style={styles.connectButton}
                onPress={() => navigation.navigate('Device')}
              >
                <Ionicons name="add-circle-outline" size={20} color="white" />
                <Text style={styles.connectButtonText}>Connect Device</Text>
              </TouchableOpacity>
            </View>
          ) : (
            // Simplified Device List - Just Show Online/Offline
            <View style={styles.networkCard}>
              <View style={styles.deviceListSection}>
                <Text style={styles.deviceListTitle}>
                  {networkStats.onlineDevices} of {networkStats.totalDevices} device{networkStats.totalDevices !== 1 ? 's' : ''} online
                </Text>
                
                {networkStats.devices.map((device) => (
                 <TouchableOpacity
                  key={device.id}
                  style={styles.simpleDeviceItem}
                  activeOpacity={0.7}
                >
                    <View style={styles.simpleDeviceLeft}>
                      <View style={[
                        styles.simpleDeviceDot,
                        { backgroundColor: device.isOnline ? '#10b981' : '#9ca3af' }
                      ]} />
                      <Ionicons 
                        name="watch" 
                        size={20} 
                        color={device.isOnline ? '#9D4EDD' : '#9ca3af'} 
                        style={{ marginRight: 8 }}
                      />
                      <View>
                        <Text style={[
                          styles.simpleDeviceName,
                          !device.isOnline && { color: '#9ca3af' }
                        ]}>
                          {device.name}
                        </Text>
                        <Text style={styles.simpleDeviceStatus}>
                          {device.isOnline ? 'Online' : 'Offline'}
                        </Text>
                      </View>
                    </View>
                    
                    <Ionicons name="chevron-forward" size={20} color="#d1d5db" />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </View>

        {/* System Adherence Section Here!!! */}
        <View style={styles.adherenceSection}>
          <Text style={styles.sectionTitle}>System Adherence</Text>

          {deviceAdherenceData && typeof deviceAdherenceData === 'object' && Object.keys(deviceAdherenceData).length > 0 ? (
            <View style={styles.circularCardsContainer}>
              {Object.entries(deviceAdherenceData).map(([deviceId, deviceData]) => {
                const deviceStatus = getAdherenceStatus(deviceData.percentage);
                const isConnected = connectedDevices.some(d => d.id === deviceId);
                const deviceName = deviceData.deviceName || `Device ${deviceId.substring(0, 8)}`;
                const percentage = deviceStatus.percentage;
                
                return (
                  <TouchableOpacity 
                    key={deviceId} 
                    style={styles.circularCard}
                    onPress={() => {
                      navigation.navigate('Stats', {
                        deviceId: deviceId,
                        deviceName: deviceName
                      });
                    }}
                    activeOpacity={0.7}
                  >
                    {!isConnected && (
                      <View style={styles.cachedBadgeCircular}>
                        <Text style={styles.cachedTextCircular}>Cached</Text>
                      </View>
                    )}
                    
                    <View style={styles.circularProgressContainer}>
                      <View style={styles.circularProgressBackground} />
                      <View style={styles.circularProgressFill}>
                        <View 
                          style={[
                            styles.circularProgressBar,
                            {
                              borderTopColor: deviceStatus.color,
                              borderRightColor: percentage > 25 ? deviceStatus.color : 'transparent',
                              borderBottomColor: percentage > 50 ? deviceStatus.color : 'transparent',
                              borderLeftColor: percentage > 75 ? deviceStatus.color : 'transparent',
                              transform: [{ rotate: `${-90 + (percentage * 3.6)}deg` }]
                            }
                          ]}
                        />
                        <View style={styles.circularProgressInner} />
                      </View>
                      <Text style={styles.circularPercentageText}>{percentage}%</Text>
                    </View>
                    
                    <Text style={styles.circularDeviceName}>{deviceName}</Text>
                    <Text style={[styles.circularStatusText, { color: deviceStatus.color }]}>
                      {deviceStatus.text}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={styles.noDeviceContainer}>
              <Text style={styles.noDeviceIcon}>📱</Text>
              <Text style={styles.noDeviceText}>No MediWear devices synced</Text>
              <Text style={styles.noDeviceSubtext}>Connect your device to track adherence</Text>
            </View>
          )}
        </View>

        {/* Today's Medications - Without Status Badges */}
        <View style={styles.medicationsSection}>
          <View style={styles.medicationsHeader}>
            <Text style={styles.scheduledTitle}>Scheduled Medication</Text>
          </View>

          {todayMedicines.length > 0 ? (
            <View style={styles.medicationContainer}>
              {todayMedicines.slice(0, 3).map((item, index) => (
                <View key={item.id || index} style={styles.medicationCard}>
                  <View style={styles.medicationHeader}>
                    <View style={styles.medicationInfo}>
                      <Text style={styles.medicationName}>{item.name || 'Unknown Medicine'}</Text>
                      <Text style={styles.medicationDetails}>
                        {item.dosage || 'Unknown dosage'} • {item.frequency || 'Unknown frequency'}
                      </Text>
                      <Text style={styles.medicationTime}>
                        Take at {formatReminderTimes(item.reminderTimes)}
                      </Text>
                    </View>
                  </View>
                
                  {item.takeWithFood && (
                    <View style={styles.foodReminder}>
                      <Text style={styles.foodReminderIcon}>🍽️</Text>
                      <Text style={styles.foodReminderText}>Take with meal</Text>
                    </View>
                  )}
                
                  {item.specialInstructions && (
                    <View style={styles.instructionReminder}>
                      <Text style={styles.instructionIcon}>⚠️</Text>
                      <Text style={styles.instructionText}>{item.specialInstructions}</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>💊</Text>
              <Text style={styles.emptyText}>No medications for today</Text>
              <Text style={styles.emptySubtext}>Tap "Add" to create your schedule</Text>
              <TouchableOpacity
                style={styles.addButton}
                onPress={() => navigation.navigate("AddMedicine")}
              >
                <Text style={styles.addButtonText}>Add Medicine</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  loginButton: {
    backgroundColor: '#007bff',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  loginButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  scrollView: {
    flex: 1,
  },
  headerCard: {
    backgroundColor: '#9D4EDD',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    paddingTop: 15,
    paddingBottom: 30,
    paddingHorizontal: 20,
  },
  headerContent: {
    flex: 1,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  menuButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuIcon: {
    width: 30,
    height: 30,
    tintColor: '#fff',
  },
  bellButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  notificationDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#ff3b30',
    borderWidth: 2,
    borderColor: '#9D4EDD',
  },
  menuAndGreeting: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  helloUsername: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  helloNormal: {
    fontWeight: '400',
    fontSize: 24,
    color: 'white',
  },
  helloBold: {
    fontWeight: '700',
    fontSize: 30,
    color: 'white',
  },
  greeting: {
    paddingTop: 15,
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  date: {
    fontSize: 16,
    color: '#E8D5F2',
    marginBottom: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  streakContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  streakIcon: {
    marginRight: 8,
  },
  streakText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  deviceBanner: {
    backgroundColor: '#d1fae5',
    marginHorizontal: 20,
    marginTop: -15,
    marginBottom: 20,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 3,
  },
  deviceBannerContent: {
    gap: 8,
  },
  deviceBannerMain: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deviceBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  connectedDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10b981',
  },
  deviceBannerText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#065f46',
  },
  deviceBannerSubtext: {
    fontSize: 13,
    color: '#047857',
    marginTop: 2,
  },
  dismissButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(6, 95, 70, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Device Network Section Styles
  deviceNetworkSection: {
    marginHorizontal: 20,
    marginTop: 20,
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1f2937',
  },

  scheduledTitle: {
        fontSize: 20,
    fontWeight: '700',
    color: '#1f2937',
    paddingTop: 30,

  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#9D4EDD',
  },
  
  // Network Card
  networkCard: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  
  deviceListSection: {
    gap: 8,
  },
  deviceListTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  simpleDeviceItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  simpleDeviceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  simpleDeviceDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  simpleDeviceName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 2,
  },
  simpleDeviceStatus: {
    fontSize: 12,
    color: '#6b7280',
  },
  
  // Empty Network State
  emptyNetworkCard: {
  backgroundColor: '#fff',
  borderRadius: 20,
  padding: 28,
  alignItems: 'center',
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 5,
  borderWidth: 1,
  borderColor: '#f3f4f6',
},
emptyNetworkIconContainer: {
  marginBottom: 20,
},
emptyNetworkIconBg: {
  width: 100,
  height: 100,
  borderRadius: 50,
  backgroundColor: '#f3e8ff',
  justifyContent: 'center',
  alignItems: 'center',
},
emptyNetworkTitle: {
  fontSize: 22,
  fontWeight: '700',
  color: '#1f2937',
  marginBottom: 10,
  textAlign: 'center',
},
emptyNetworkSubtitle: {
  fontSize: 14,
  color: '#6b7280',
  textAlign: 'center',
  marginBottom: 24,
  lineHeight: 21,
},

featureList: {
  width: '100%',
  marginBottom: 28,
  gap: 12,
},
featureItem: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 12,
},
featureCheckIcon: {
  width: 24,
  height: 24,
  borderRadius: 12,
  backgroundColor: '#ecfdf5',
  justifyContent: 'center',
  alignItems: 'center',
  flexShrink: 0,
},
featureText: {
  fontSize: 14,
  color: '#374151',
  fontWeight: '500',
  flex: 1,
},

connectButton: {
  width: '100%',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  backgroundColor: '#9D4EDD',
  paddingVertical: 14,
  paddingHorizontal: 24,
  borderRadius: 12,
  marginBottom: 12,
  shadowColor: '#9D4EDD',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.3,
  shadowRadius: 8,
  elevation: 4,
},
connectButtonText: {
  color: '#fff',
  fontSize: 16,
  fontWeight: '600',
},
learnMoreButton: {
  paddingVertical: 10,
},
learnMoreText: {
  color: '#9D4EDD',
  fontSize: 14,
  fontWeight: '600',
  textDecorationLine: 'underline',
},

// EMPTY ADHERENCE STYLES
emptyAdherenceCard: {
  backgroundColor: '#fff',
  borderRadius: 20,
  padding: 28,
  alignItems: 'center',
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 5,
  borderWidth: 1,
  borderColor: '#f3f4f6',
  marginTop: 10,
},
emptyAdherenceIconContainer: {
  marginBottom: 20,
},
emptyAdherenceIconBg: {
  width: 100,
  height: 100,
  borderRadius: 50,
  backgroundColor: '#f3e8ff',
  justifyContent: 'center',
  alignItems: 'center',
},
emptyAdherenceTitle: {
  fontSize: 22,
  fontWeight: '700',
  color: '#1f2937',
  marginBottom: 10,
  textAlign: 'center',
},
emptyAdherenceSubtitle: {
  fontSize: 14,
  color: '#6b7280',
  textAlign: 'center',
  marginBottom: 24,
  lineHeight: 21,
},

statsPreview: {
  width: '100%',
  flexDirection: 'row',
  justifyContent: 'space-around',
  marginBottom: 28,
  paddingBottom: 24,
  borderBottomWidth: 1,
  borderBottomColor: '#f3f4f6',
},
statPreviewItem: {
  alignItems: 'center',
  gap: 8,
},
statPreviewIconBg: {
  width: 48,
  height: 48,
  borderRadius: 24,
  backgroundColor: '#ecfdf5',
  justifyContent: 'center',
  alignItems: 'center',
},
statPreviewLabel: {
  fontSize: 12,
  color: '#6b7280',
  fontWeight: '500',
  textAlign: 'center',
},

placeholderCircles: {
  width: '100%',
  flexDirection: 'row',
  justifyContent: 'center',
  marginBottom: 24,
  gap: 12,
},
placeholderCircle: {
  width: 110,
  height: 110,
  borderRadius: 55,
  backgroundColor: '#f9fafb',
  borderWidth: 2,
  borderColor: '#e5e7eb',
  borderStyle: 'dashed',
  justifyContent: 'center',
  alignItems: 'center',
},
placeholderText: {
  fontSize: 18,
  fontWeight: '600',
  color: '#d1d5db',
},

setupButton: {
  width: '100%',
  backgroundColor: '#9D4EDD',
  paddingVertical: 14,
  paddingHorizontal: 24,
  borderRadius: 12,
  alignItems: 'center',
  shadowColor: '#9D4EDD',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.3,
  shadowRadius: 8,
  elevation: 4,
},
setupButtonText: {
  color: '#fff',
  fontSize: 16,
  fontWeight: '600',
},
  // Adherence Section 
  adherenceSection: {
    paddingTop: 10,
    marginBottom: 12,
    paddingHorizontal: 20,
  },
  circularCardsContainer: {
   paddingTop: 10, 
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'space-between',
  },
  circularCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    width: '48%',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 3.84,
    elevation: 3,
    position: 'relative',
  },
  cachedBadgeCircular: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  cachedTextCircular: {
    fontSize: 10,
    fontWeight: '500',
    color: '#6b7280',
  },
  circularProgressContainer: {
    width: 100,
    height: 100,
    marginBottom: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  circularProgressBackground: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#f0f0f0',
    position: 'absolute',
  },
  circularProgressFill: {
    width: 100,
    height: 100,
    borderRadius: 50,
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  circularProgressBar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 8,
    borderColor: 'transparent',
    position: 'absolute',
  },
  circularProgressInner: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#fff',
    position: 'absolute',
  },
  circularPercentageText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1a1a1a',
    zIndex: 2,
  },
  circularDeviceName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a1a',
    textAlign: 'center',
    marginBottom: 3,
  },
  circularStatusText: {
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  noDeviceContainer: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 3.84,
    elevation: 3,
  },
  noDeviceIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  noDeviceText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  noDeviceSubtext: {
    fontSize: 14,
    color: '#666',
  },

  // Today's Medication Section
  medicationsSection: {
    margin: 20,
    marginTop: 0,
  },
  medicationsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  medicationContainer: {
    gap: 12,
  },
  medicationCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  medicationHeader: {
    marginBottom: 12,
  },
  medicationInfo: {
    flex: 1,
  },
  medicationName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  medicationDetails: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  medicationTime: {
    fontSize: 14,
    color: '#9D4EDD',
  },
  foodReminder: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  foodReminderIcon: {
    marginRight: 8,
  },
  foodReminderText: {
    fontSize: 14,
    color: '#666',
  },
  instructionReminder: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff3cd',
    padding: 8,
    borderRadius: 8,
  },
  instructionIcon: {
    marginRight: 8,
  },
  instructionText: {
    fontSize: 14,
    color: '#856404',
    flex: 1,
  },

  emptyCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#666',
    marginBottom: 20,
  },
  addButton: {
    backgroundColor: '#9D4EDD',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});      