import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import BluetoothService from '../services/BluetoothService';
import FirestoreDataService from '../services/FirestoreDataService';
import { auth } from '../services/firebaseConfig';

// Helper function to get current week identifier
const getCurrentWeekKey = () => {
  const now = new Date();
  const currentDay = now.getDay(); // 0 = Sunday
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - currentDay);
  weekStart.setHours(0, 0, 0, 0);
  
  // Return a week identifier (e.g., "2024-W01")
  const year = weekStart.getFullYear();
  const weekNum = Math.ceil((weekStart - new Date(year, 0, 1)) / (7 * 24 * 60 * 60 * 1000));
  return `${year}-W${weekNum}`;
};

export default function Stats({ route, navigation }) {
  const deviceId = route.params?.deviceId;
  const deviceName = route.params?.deviceName || 'Unknown Device';
  const userId = auth.currentUser?.uid;
  
  const [selectedTab, setSelectedTab] = useState('Weekly');
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [stats, setStats] = useState({
    totalMedicines: 0,
    adherenceRate: 0,
    weeklyProgress: 0,
    thisWeekAdherence: [],
    topPerforming: [],
    missed: 0,
    taken: 0,
    snoozed: 0,
    dismissed: 0,
    lastSyncTime: null,
    weeklyData: null, // For persistence
  });

  useEffect(() => {
    if (!deviceId) {
      Alert.alert('Error', 'No device selected', [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
      return;
    }

    if (!userId) {
      Alert.alert('Error', 'User not authenticated', [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
      return;
    }

    const initializeStats = async () => {
      await loadDeviceStats();
      const unsubscribe = BluetoothService.subscribe(handleBluetoothData);
      await checkConnectionAndRequestData();
      return unsubscribe;
    };

    let unsubscribe;
    initializeStats().then(unsub => {
      unsubscribe = unsub;
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [deviceId, userId]);

  useFocusEffect(
    React.useCallback(() => {
      if (deviceId && userId) {
        loadDeviceStats();
      }
    }, [deviceId, userId])
  );

  const checkConnectionAndRequestData = async () => {
    try {
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const connectedDevices = await BluetoothService.getConnectedDevices();
      const isConnected = connectedDevices.some(d => d.id === deviceId);
      
      if (isConnected) {
        console.log('✅ Device is connected, auto-requesting fresh data...');
        await requestDeviceStats();
      } else {
        console.log('ℹ️ Device not connected, showing cached data only');
      }
    } catch (error) {
      console.error('Error checking connection:', error);
    }
  };

  const handleBluetoothData = async (data) => {
    if (data.deviceId !== deviceId) return;

    console.log('📊 Stats screen received data type:', data.type);
    console.log('📊 FULL DATA OBJECT:', JSON.stringify(data, null, 2));

    switch (data.type) {
      case 'DEVICE_CONNECTED':
        console.log('🔗 Device just connected, auto-requesting data...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        await requestDeviceStats();
        break;

      case 'ADHERENCE_DATA':
        console.log('✅ Processing ADHERENCE_DATA');
        await processAdherenceData(data.data);
        break;

      case 'LOGS_DATA':
        console.log('📋 Processing logs data for stats...');
        await processLogsData(data.logs);
        break;

      case 'LOGS_SENT_CONFIRM':
        console.log('📨 ESP confirmed logs will be sent, waiting for data...');
        break;

      case 'ERROR':
        console.log('❌ ESP sent error:', data.message || data.error);
        setIsSyncing(false);
        
        const errorMsg = (data.message || data.error || '').toLowerCase();
        
        if (errorMsg.includes('no logs') || 
            errorMsg.includes('empty') ||
            errorMsg.includes('not found')) {
          console.log('ℹ️ Device has no logs stored yet (this is normal)');
        } 
        break;

      case 'LOGS_SAVED':
        console.log('💾 Logs were saved, refreshing stats...');
        await loadDeviceStats();
        break;

      case 'DISCONNECTED':
        console.log('📡 Device disconnected');
        setIsSyncing(false);
        break;
        
      default:
        console.log('⚠️ Unhandled data type:', data.type);
        break;
    }
  };

  const requestDeviceStats = async () => {
    try {
      setIsSyncing(true);
      console.log('📤 Requesting stats from device:', deviceId);
      
      const connectedDevices = await BluetoothService.getConnectedDevices();
      const isConnected = connectedDevices.some(d => d.id === deviceId);
      
      if (!isConnected) {
        console.log('⚠️ Device not connected, showing cached data only');
        setIsSyncing(false);
        Alert.alert(
          'Device Not Connected',
          'Connect to the device to sync fresh data.',
          [{ text: 'OK' }]
        );
        return;
      }
      
      console.log('📊 Requesting adherence data...');
      await BluetoothService.requestAdherence(deviceId);
      
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      console.log('📋 Requesting logs...');
      await BluetoothService.requestLogs(deviceId);
      
      setTimeout(() => {
        console.log('⏱️ Sync timeout - stopping indicator');
        setIsSyncing(false);
      }, 8000);
      
    } catch (error) {
      console.error('❌ Error requesting stats:', error);
      setIsSyncing(false);
      Alert.alert(
        'Sync Error',
        'Failed to communicate with device.',
        [{ text: 'OK' }]
      );
    }
  };

  const processAdherenceData = async (data) => {
    try {
      console.log('🔍 Processing adherence data from ESP:', data);
      
      const takenToday = data.takenToday ?? data.taken ?? 0;
      const missedToday = data.missedToday ?? data.missed ?? 0;
      const snoozedToday = data.snoozedToday ?? data.snoozed ?? 0;
      const dismissedToday = data.dismissedToday ?? data.dismissed ?? 0;
      
      const adherenceRate = Math.round(data.percentage || data.adherenceRate || 0);
      const totalMeds = data.totalMedications || data.activeMedications || 0;
      
      console.log('📊 Extracted from ESP:', {
        adherenceRate: adherenceRate + '% (overall)',
        totalMeds: totalMeds,
        today: `taken: ${takenToday}, missed: ${missedToday}, snoozed: ${snoozedToday}, dismissed: ${dismissedToday}`
      });
      
      setStats(prevStats => {
        const newStats = {
          ...prevStats,
          adherenceRate,
          totalMedicines: totalMeds,
          taken: takenToday,
          missed: missedToday,
          snoozed: snoozedToday,
          dismissed: dismissedToday,
          topPerforming: data.topMedications || prevStats.topPerforming || [],
          lastSyncTime: Date.now(),
        };

        saveStatsToFirestore(newStats);
        
        return newStats;
      });

      setIsLoading(false);
      
      console.log('📋 Requesting logs for weekly chart...');
      BluetoothService.requestLogs(deviceId).catch(err => 
        console.error('Error requesting logs:', err)
      );
      
    } catch (error) {
      console.error('❌ Error processing adherence data:', error);
    }
  };

  const calculateWeeklyAdherence = (logs, previousWeekData = null) => {
    console.log('📊 Calculating weekly adherence from', logs.length, 'logs');
    
    const currentWeekKey = getCurrentWeekKey();
    
    // Check if we need to reset data (new week started)
    const shouldResetData = previousWeekData?.weekKey && previousWeekData.weekKey !== currentWeekKey;
    
    if (shouldResetData) {
      console.log('🔄 New week detected, resetting data');
    }
    
    // Get current week boundaries (Sunday to Saturday)
    const now = new Date();
    const currentDay = now.getDay(); // 0 = Sunday, 6 = Saturday
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - currentDay);
    weekStart.setHours(0, 0, 0, 0);
    
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);
    weekEnd.setHours(0, 0, 0, 0);

    console.log('📅 Week range:', {
      start: weekStart.toDateString(),
      end: weekEnd.toDateString(),
      currentDay: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][currentDay],
      weekKey: currentWeekKey
    });

    // Initialize daily counters - start from previous data if same week, else empty
    const dailyStats = shouldResetData || !previousWeekData ? {
      'Sun': { taken: 0, total: 0 },
      'Mon': { taken: 0, total: 0 },
      'Tue': { taken: 0, total: 0 },
      'Wed': { taken: 0, total: 0 },
      'Thu': { taken: 0, total: 0 },
      'Fri': { taken: 0, total: 0 },
      'Sat': { taken: 0, total: 0 }
    } : {
      'Sun': previousWeekData.dailyStats?.['Sun'] || { taken: 0, total: 0 },
      'Mon': previousWeekData.dailyStats?.['Mon'] || { taken: 0, total: 0 },
      'Tue': previousWeekData.dailyStats?.['Tue'] || { taken: 0, total: 0 },
      'Wed': previousWeekData.dailyStats?.['Wed'] || { taken: 0, total: 0 },
      'Thu': previousWeekData.dailyStats?.['Thu'] || { taken: 0, total: 0 },
      'Fri': previousWeekData.dailyStats?.['Fri'] || { taken: 0, total: 0 },
      'Sat': previousWeekData.dailyStats?.['Sat'] || { taken: 0, total: 0 }
    };

    let weeklyTaken = 0;
    let weeklyTotal = 0;
    let logsInWeek = 0;

    // Only process NEW logs that aren't already counted
    const lastProcessedTime = previousWeekData?.lastProcessedTime || 0;
    
    logs.forEach((log, logIndex) => {
      // Handle both seconds and milliseconds timestamps
      let timestamp = log.timestamp;
      
      // Convert to milliseconds if in seconds
      if (timestamp < 10000000000) {
        timestamp = timestamp * 1000;
      }
      
      // Skip logs we've already processed
      if (timestamp <= lastProcessedTime) {
        return;
      }
      
      const logDate = new Date(timestamp);
      
      // Debug: Show log details for first 5 NEW logs
      if (logIndex < 5) {
        console.log(`  Log ${logIndex + 1}:`, {
          med: log.medication_name || log.medication,
          action: log.action,
          rawTimestamp: log.timestamp,
          convertedTimestamp: timestamp,
          date: logDate.toLocaleString(),
          inWeek: logDate >= weekStart && logDate < weekEnd,
          isNew: timestamp > lastProcessedTime
        });
      }
      
      // Only count logs from this week
      if (logDate >= weekStart && logDate < weekEnd) {
        logsInWeek++;
        const dayKey = logDate.toLocaleDateString('en-US', { weekday: 'short' });
        const action = (log.action || '').toLowerCase().trim();

        // Count total events (taken, missed, dismissed, snoozed)
        if (['taken', 'missed', 'dismissed', 'snoozed'].includes(action)) {
          dailyStats[dayKey].total++;
          weeklyTotal++;

          // Count successful takes
          if (action === 'taken') {
            dailyStats[dayKey].taken++;
            weeklyTaken++;
          }
        }
      }
    });

    console.log('📊 Logs processed:', {
      totalLogs: logs.length,
      logsInWeek: logsInWeek,
      weeklyTotal: weeklyTotal,
      weeklyTaken: weeklyTaken,
      persistedFromPrevious: !shouldResetData && previousWeekData ? 'Yes' : 'No'
    });

    // Calculate daily percentages - ALWAYS show all days with their data
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const thisWeekAdherence = days.map(day => {
      const dayData = dailyStats[day];
      const percentage = dayData.total > 0 
        ? Math.round((dayData.taken / dayData.total) * 100)
        : 0;

      return {
        day,
        percentage,
        taken: dayData.taken,
        total: dayData.total
      };
    });

    // Recalculate totals from all days (including persisted data)
    weeklyTaken = 0;
    weeklyTotal = 0;
    days.forEach(day => {
      weeklyTaken += dailyStats[day].taken;
      weeklyTotal += dailyStats[day].total;
    });

    // Calculate overall weekly progress
    const weeklyProgress = weeklyTotal > 0 
      ? Math.round((weeklyTaken / weeklyTotal) * 100)
      : 0;

    console.log('✅ Weekly calculation complete:', {
      weeklyProgress: weeklyProgress + '%',
      totalEvents: weeklyTotal,
      takenEvents: weeklyTaken,
      daysWithData: thisWeekAdherence.filter(d => d.total > 0).length,
      weekKey: currentWeekKey
    });

    // Log daily breakdown
    thisWeekAdherence.forEach(day => {
      console.log(`  ${day.day}: ${day.percentage}% (${day.taken}/${day.total})${day.total === 0 ? ' - no data yet' : ''}`);
    });

    // Get the latest timestamp from logs for next time
    const latestTimestamp = logs.length > 0 
      ? Math.max(...logs.map(log => {
          let ts = log.timestamp;
          return ts < 10000000000 ? ts * 1000 : ts;
        }))
      : lastProcessedTime;

    return { 
      thisWeekAdherence, 
      weeklyProgress,
      weekKey: currentWeekKey,
      dailyStats,
      lastProcessedTime: latestTimestamp
    };
  };

  const processLogsData = async (logs) => {
    try {
      console.log('📊 Processing logs for stats, total logs:', logs.length);
      
      if (!logs || logs.length === 0) {
        console.log('ℹ️ No logs received - keeping current stats');
        setIsSyncing(false);
        return;
      }
      
      // Get previous week data from state to persist it
      const previousWeekData = stats.weeklyData || null;
      
      // Calculate weekly adherence with persistence
      const weeklyResult = calculateWeeklyAdherence(logs, previousWeekData);
      const { thisWeekAdherence, weeklyProgress, weekKey, dailyStats, lastProcessedTime } = weeklyResult;

      // Calculate top performing medications
      const medicationCounts = {};

      logs.forEach(log => {
        const medName = log.medication_name || log.medication || 'Unknown';
        const action = (log.action || '').toLowerCase().trim();

        if (!medicationCounts[medName]) {
          medicationCounts[medName] = { taken: 0, total: 0 };
        }

        if (['taken', 'missed', 'dismissed', 'snoozed'].includes(action)) {
          medicationCounts[medName].total++;
          if (action === 'taken') {
            medicationCounts[medName].taken++;
          }
        }
      });

      const topPerforming = Object.entries(medicationCounts)
        .map(([name, counts]) => ({
          name,
          percentage: counts.total > 0 ? Math.round((counts.taken / counts.total) * 100) : 0,
          color: getRandomColor(),
        }))
        .sort((a, b) => b.percentage - a.percentage)
        .slice(0, 3);

      console.log('📊 Generated stats:', {
        weeklyProgress: weeklyProgress + '%',
        topMeds: topPerforming.length,
        chartDays: thisWeekAdherence.filter(d => d.total > 0).length
      });

      // Update stats - preserving adherence data AND weekly persistence data
      setStats(prevStats => {
        const updatedStats = {
          ...prevStats,
          thisWeekAdherence,
          weeklyProgress,
          topPerforming: topPerforming.length > 0 ? topPerforming : prevStats.topPerforming,
          lastSyncTime: Date.now(),
          // Store weekly data for persistence
          weeklyData: {
            weekKey,
            dailyStats,
            lastProcessedTime
          }
        };

        console.log('✅ Stats updated:', {
          adherence: updatedStats.adherenceRate + '% (overall)',
          weekly: updatedStats.weeklyProgress + '% (this week)',
          chartDays: updatedStats.thisWeekAdherence.filter(d => d.total > 0).length + ' days',
          persistedWeekKey: weekKey
        });
        
        saveStatsToFirestore(updatedStats);
        
        return updatedStats;
      });

      setIsLoading(false);
      setIsSyncing(false);
      
    } catch (error) {
      console.error('❌ Error processing logs data:', error);
      setIsSyncing(false);
    }
  };

  const saveStatsToFirestore = async (statsData) => {
    try {
      if (!userId) {
        console.warn('⚠️ No userId available for Firestore save');
        return;
      }
      
      // Normalize stats before saving
      const normalizedStats = {
        totalMedicines: Number(statsData.totalMedicines) || 0,
        adherenceRate: Number(statsData.adherenceRate) || 0,
        weeklyProgress: Number(statsData.weeklyProgress) || 0,
        taken: Number(statsData.taken) || 0,
        missed: Number(statsData.missed) || 0,
        snoozed: Number(statsData.snoozed) || 0,
        dismissed: Number(statsData.dismissed) || 0,
        thisWeekAdherence: Array.isArray(statsData.thisWeekAdherence) 
          ? statsData.thisWeekAdherence.map(d => ({
              day: d.day || '',
              percentage: Number(d.percentage) || 0,
              taken: Number(d.taken) || 0,
              total: Number(d.total) || 0
            }))
          : generateEmptyWeekData(),
        topPerforming: Array.isArray(statsData.topPerforming)
          ? statsData.topPerforming
          : [],
        lastSyncTime: statsData.lastSyncTime || null,
        weeklyData: statsData.weeklyData || null, // Save persistence data
      };
      
      await FirestoreDataService.saveDeviceStats(userId, deviceId, normalizedStats);
      console.log('💾 Normalized stats saved to Firestore');
    } catch (error) {
      console.error('❌ Error saving stats to Firestore:', error);
    }
  };

  const loadDeviceStats = async () => {
    try {
      if (!userId) {
        console.warn('⚠️ No userId available for Firestore load');
        setIsLoading(false);
        return;
      }
      
      console.log('📥 Loading stats from Firestore for device:', deviceId);
      
      const firestoreStats = await FirestoreDataService.getDeviceStats(userId, deviceId);
      
      if (firestoreStats) {
        const loadedStats = {
          totalMedicines: Number(firestoreStats.totalMedicines) || 0,
          adherenceRate: Number(firestoreStats.adherenceRate) || 0,
          weeklyProgress: Number(firestoreStats.weeklyProgress) || 0,
          taken: Number(firestoreStats.taken) || 0,
          missed: Number(firestoreStats.missed) || 0,
          snoozed: Number(firestoreStats.snoozed) || 0,
          dismissed: Number(firestoreStats.dismissed) || 0,
          thisWeekAdherence: Array.isArray(firestoreStats.thisWeekAdherence) && firestoreStats.thisWeekAdherence.length > 0
            ? firestoreStats.thisWeekAdherence 
            : generateEmptyWeekData(),
          topPerforming: Array.isArray(firestoreStats.topPerforming) 
            ? firestoreStats.topPerforming 
            : [],
          lastSyncTime: firestoreStats.lastSyncTime || null,
          weeklyData: firestoreStats.weeklyData || null, // Load persistence data
        };
        
        console.log('📥 Loaded stats from Firestore:', {
          weeklyProgress: loadedStats.weeklyProgress + '%',
          daysWithData: loadedStats.thisWeekAdherence.filter(d => d.total > 0).length,
          adherenceRate: loadedStats.adherenceRate + '%'
        });
        
        setStats(loadedStats);
        setIsLoading(false);
      } else {
        console.log('ℹ️ No stats found in Firestore, using defaults');
        const defaultStats = {
          totalMedicines: 0,
          adherenceRate: 0,
          weeklyProgress: 0,
          taken: 0,
          missed: 0,
          snoozed: 0,
          dismissed: 0,
          thisWeekAdherence: generateEmptyWeekData(),
          topPerforming: [],
          lastSyncTime: null,
          weeklyData: null,
        };
        setStats(defaultStats);
        setIsLoading(false);
      }
    } catch (error) {
      console.error('❌ Error loading device stats:', error);
      setIsLoading(false);
    }
  };

  const generateEmptyWeekData = () => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return days.map(day => ({
      day,
      percentage: 0,
      taken: 0,
      total: 0
    }));
  };

  const getRandomColor = () => {
    const colors = ['#9D4EDD', '#4CAF50', '#FF9800', '#2196F3', '#F44336', '#00BCD4'];
    return colors[Math.floor(Math.random() * colors.length)];
  };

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

  const formatLastSyncTime = () => {
    if (!stats.lastSyncTime) return 'Never synced';
    
    const diff = Date.now() - stats.lastSyncTime;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return new Date(stats.lastSyncTime).toLocaleDateString();
  };

  const renderTabButton = (tab) => (
    <TouchableOpacity
      key={tab}
      style={[
        styles.tabButton,
        selectedTab === tab && styles.activeTabButton
      ]}
      onPress={() => setSelectedTab(tab)}
    >
      <Text style={[
        styles.tabButtonText,
        selectedTab === tab && styles.activeTabButtonText
      ]}>
        {tab}
      </Text>
    </TouchableOpacity>
  );

  const renderWeeklyChart = () => {
    console.log('🎨 Rendering weekly chart with data:', stats.thisWeekAdherence);
    
    const hasData = stats.thisWeekAdherence && stats.thisWeekAdherence.length > 0;
    
    if (!hasData) {
      console.log('⚠️ No weekly adherence array, generating empty week');
      const emptyWeek = generateEmptyWeekData();
      
      return (
        <View style={styles.chartContainer}>
          <View style={styles.chartGrid}>
            {emptyWeek.map((day, index) => {
              const isToday = index === new Date().getDay();
              return (
                <View key={index} style={styles.chartColumn}>
                  <View style={styles.barContainer}>
                    <View 
                      style={[
                        styles.bar,
                        { 
                          height: 4,
                          backgroundColor: '#e5e7eb'
                        }
                      ]} 
                    />
                  </View>
                  <Text style={[
                    styles.dayLabel,
                    isToday && styles.todayLabel
                  ]}>
                    {day.day}
                  </Text>
                  <Text style={[
                    styles.percentageLabel,
                    isToday && styles.todayPercentage
                  ]}>
                    0%
                  </Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.emptyChartHint}>No activity logged yet this week</Text>
        </View>
      );
    }
    
    // ALWAYS render the chart with all days - showing 0% for days with no data
    return (
      <View style={styles.chartContainer}>
        <View style={styles.chartGrid}>
          {stats.thisWeekAdherence.map((day, index) => {
            const isToday = index === new Date().getDay();
            const hasActivity = day.total > 0;
            
            console.log(`  Day ${day.day}: ${day.percentage}%, taken: ${day.taken}, total: ${day.total}${isToday ? ' (TODAY)' : ''}${!hasActivity ? ' (no data)' : ''}`);
            
            return (
              <View key={index} style={styles.chartColumn}>
                <View style={styles.barContainer}>
                  <View 
                    style={[
                      styles.bar,
                      { 
                        // Always show at least a small bar - bigger if there's data
                        height: hasActivity ? Math.max(day.percentage * 0.8, 8) : 4,
                        backgroundColor: !hasActivity ? '#e5e7eb' :
                                        day.percentage > 70 ? '#4CAF50' : 
                                        day.percentage > 40 ? '#FF9800' : '#F44336'
                      }
                    ]} 
                  />
                </View>
                <Text style={[
                  styles.dayLabel,
                  isToday && styles.todayLabel
                ]}>
                  {day.day}
                </Text>
                <Text style={[
                  styles.percentageLabel,
                  isToday && styles.todayPercentage,
                  !hasActivity && styles.noDataPercentage
                ]}>
                  {day.percentage}%
                </Text>
              </View>
            );
          })}
        </View>
        {stats.thisWeekAdherence.every(d => d.total === 0) && (
          <Text style={styles.emptyChartHint}>No activity logged yet this week</Text>
        )}
      </View>
    );
  };

  const getInsightText = () => {
    const { adherenceRate } = stats;
    
    if (adherenceRate >= 90) {
      return "Excellent adherence on this device! Medications are being taken consistently.";
    } else if (adherenceRate >= 70) {
      return "Good progress on this device. Consider reviewing missed medication times.";
    } else if (adherenceRate >= 50) {
      return "Adherence needs improvement on this device. Check if reminders are working properly.";
    } else if (adherenceRate > 0) {
      return "Low adherence detected on this device. Consider speaking with your healthcare provider.";
    } else {
      return "No adherence data available yet. Connect and sync your device to view insights.";
    }
  };

  const getBestTimeText = () => {
    if (stats.adherenceRate === 0) {
      return "Once you start logging medications, we'll provide insights about optimal times.";
    }
    return "Device data shows medications are most consistently taken when scheduled for regular daily routines.";
  };

  const getSuggestionText = () => {
    const { adherenceRate, missed, dismissed, snoozed } = stats;
    const totalMissed = missed + dismissed;
    
    if (adherenceRate === 0) {
      return "Start by connecting your device and syncing medication data.";
    } else if (totalMissed > snoozed) {
      return "High number of missed doses detected. Ensure device alarms are loud enough and reminders are enabled.";
    } else if (snoozed > totalMissed) {
      return "Several medications were snoozed. Consider adjusting reminder times to more convenient moments.";
    } else if (adherenceRate >= 90) {
      return "Keep up the excellent work! The device routine is working well.";
    } else {
      return "Sync the device regularly to track medication adherence patterns.";
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#9D4EDD" />
          <Text style={styles.loadingText}>Loading device statistics...</Text>
          <Text style={styles.loadingSubtext}>Syncing with {deviceName}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView 
        style={styles.scrollView} 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
      >
        <View style={styles.header}>
          <TouchableOpacity 
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
             <Image
            source={require('../assets/watch.png')}
            style={{ width: 20, height: 20 }}
            resizeMode="contain"
            />
          </TouchableOpacity>
          
          <View style={styles.headerContent}>
            <Text style={styles.headerTitle}>{deviceName}</Text>
            <Text style={styles.headerDate}>{getCurrentDate()}</Text>
          </View>

          <TouchableOpacity 
            style={styles.syncButton}
            onPress={requestDeviceStats}
            disabled={isSyncing}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color="#9D4EDD" />
            ) : (
             <Image
              source={require('../assets/sync.png')}
               style={{ width: 20, height: 20 }}
               resizeMode="contain"
             />
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.syncStatus}>
          <View style={styles.syncStatusContent}>
            <Ionicons name="time-outline" size={16} color="#6b7280" />
            <Text style={styles.syncStatusText}>
              Last synced: {formatLastSyncTime()}
            </Text>
          </View>
          {stats.lastSyncTime && Date.now() - stats.lastSyncTime < 5000 && (
            <View style={styles.autoUpdateBadge}>
              <Ionicons name="checkmark-circle" size={14} color="#10b981" />
              <Text style={styles.autoUpdateText}>Auto-updated</Text>
            </View>
          )}
        </View>

        <View style={styles.overviewSection}>
          <View style={styles.overviewRow}>
            <View style={[styles.overviewCard, { backgroundColor: '#fff' }]}>
              <Text style={styles.overviewNumber}>{stats.adherenceRate}%</Text>
              <Text style={styles.overviewLabel}>Overall</Text>
              <Text style={styles.overviewSubLabel}>Adherence</Text>
            </View>
            
            <View style={[styles.overviewCard, { backgroundColor: '#fff' }]}>
              <Text style={[styles.overviewNumber, { color: '#4CAF50' }]}>{stats.taken}</Text>
              <Text style={styles.overviewLabel}>Taken</Text>
              <Text style={styles.overviewSubLabel}>Today</Text>
            </View>
          </View>
          
          <View style={styles.overviewRow}>
            <View style={[styles.overviewCard, { backgroundColor: '#fff' }]}>
              <Text style={[styles.overviewNumber, { color: '#ef4444' }]}>
                {stats.missed + stats.dismissed}
              </Text>
              <Text style={styles.overviewLabel}>Missed</Text>
              <Text style={styles.overviewSubLabel}>Today</Text>
            </View>
            
            <View style={[styles.overviewCard, { backgroundColor: '#fff' }]}>
              <Text style={[styles.overviewNumber, { color: '#f59e0b' }]}>{stats.snoozed}</Text>
              <Text style={styles.overviewLabel}>Snoozed</Text>
              <Text style={styles.overviewSubLabel}>Today</Text>
            </View>
          </View>
        </View>

        <View style={styles.tabsContainer}>
          {['Weekly', 'Trends', 'Insights'].map(renderTabButton)}
        </View>

        {selectedTab === 'Weekly' && (
          <View style={styles.chartSection}>
            <Text style={styles.sectionTitle}>This Week's Adherence</Text>
            {renderWeeklyChart()}
            <View style={styles.chartLegend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#4CAF50' }]} />
                <Text style={styles.legendText}>Good (70%+)</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#FF9800' }]} />
                <Text style={styles.legendText}>Fair (40-70%)</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#F44336' }]} />
                <Text style={styles.legendText}>Poor (&lt;40%)</Text>
              </View>
            </View>
          </View>
        )}

        {selectedTab === 'Trends' && (
          <View style={styles.trendsSection}>
            <Text style={styles.sectionTitle}>Device Statistics</Text>
            <View style={styles.trendCard}>
              <View style={styles.trendItem}>
                <Text style={styles.trendLabel}>This Week</Text>
                <Text style={[styles.trendValue, { color: '#4CAF50' }]}>{stats.weeklyProgress}%</Text>
              </View>
              <View style={styles.trendItem}>
                <Text style={styles.trendLabel}>Overall Rate</Text>
                <Text style={[styles.trendValue, { color: '#9D4EDD' }]}>{stats.adherenceRate}%</Text>
              </View>
              <View style={styles.trendItem}>
                <Text style={styles.trendLabel}>Active Medications</Text>
                <Text style={[styles.trendValue, { color: '#2196F3' }]}>{stats.totalMedicines}</Text>
              </View>
            </View>

            {stats.topPerforming.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>Top Performing Medications</Text>
                {stats.topPerforming.map((med, index) => (
                  <View key={index} style={styles.performanceCard}>
                    <View style={styles.performanceLeft}>
                      <View style={[styles.performanceDot, { backgroundColor: med.color }]} />
                      <Text style={styles.performanceName}>{med.name}</Text>
                    </View>
                    <Text style={styles.performancePercentage}>{med.percentage}%</Text>
                  </View>
                ))}
              </>
            )}
          </View>
        )}

        {selectedTab === 'Insights' && (
          <View style={styles.insightsSection}>
            <Text style={styles.sectionTitle}>Device Insights</Text>
            
            <View style={styles.insightCard}>
              <View style={styles.insightHeader}>
                <MaterialIcons name="trending-up" size={24} color="#4CAF50" />
                <Text style={styles.insightTitle}>Progress Update</Text>
              </View>
              <Text style={styles.insightText}>{getInsightText()}</Text>
            </View>

            <View style={styles.insightCard}>
              <View style={styles.insightHeader}>
                <MaterialIcons name="schedule" size={24} color="#FF9800" />
                <Text style={styles.insightTitle}>Usage Analysis</Text>
              </View>
              <Text style={styles.insightText}>{getBestTimeText()}</Text>
            </View>

            <View style={styles.insightCard}>
              <View style={styles.insightHeader}>
                <MaterialIcons name="lightbulb-outline" size={24} color="#9D4EDD" />
                <Text style={styles.insightTitle}>Suggestion</Text>
              </View>
              <Text style={styles.insightText}>{getSuggestionText()}</Text>
            </View>

            <View style={styles.insightCard}>
              <View style={styles.insightHeader}>
                <Ionicons name="watch" size={24} color="#2196F3" />
                <Text style={styles.insightTitle}>Device Information</Text>
              </View>
              <Text style={styles.insightText}>
                This device has {stats.totalMedicines} active medication{stats.totalMedicines !== 1 ? 's' : ''} configured. 
                {stats.lastSyncTime ? ' Last synced ' + formatLastSyncTime() + '.' : ' Not yet synced.'}
              </Text>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  loadingSubtext: {
    marginTop: 8,
    fontSize: 14,
    color: '#666',
  },
  scrollView: {
    flex: 1,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerContent: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 2,
  },
  headerDate: {
    fontSize: 14,
    color: '#666',
  },
  syncButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncStatus: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  syncStatusContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  syncStatusText: {
    marginLeft: 8,
    fontSize: 13,
    color: '#6b7280',
  },
  autoUpdateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#d1fae5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  autoUpdateText: {
    marginLeft: 4,
    fontSize: 11,
    fontWeight: '600',
    color: '#065f46',
  },
  overviewSection: {
    marginBottom: 20,
  },
  overviewRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  overviewCard: {
    flex: 1,
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    elevation: 2,
  },
  overviewNumber: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#666',
    marginBottom: 4,
  },
  overviewLabel: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
  },
  overviewSubLabel: {
    fontSize: 12,
    color: '#666',
  },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
    elevation: 2,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 8,
  },
  activeTabButton: {
    backgroundColor: '#9D4EDD',
  },
  tabButtonText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  activeTabButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  chartSection: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 16,
  },
  chartContainer: {
    height: 120,
    marginBottom: 16,
  },
  chartGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 80,
    paddingHorizontal: 8,
    marginTop: 35,
  },
  chartColumn: {
    alignItems: 'center',
    flex: 1,
  },
  barContainer: {
    height: 60,
    justifyContent: 'flex-end',
    marginBottom: 8,
  },
  bar: {
    width: 16,
    borderRadius: 8,
    minHeight: 4,
  },
  dayLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 2,
  },
  todayLabel: {
    fontWeight: 'bold',
    color: '#9D4EDD',
  },
  percentageLabel: {
    fontSize: 10,
    color: '#999',
  },
  todayPercentage: {
    fontWeight: 'bold',
    color: '#9D4EDD',
  },
  noDataPercentage: {
    color: '#d1d5db',
  },
  emptyChartHint: {
    textAlign: 'center',
    fontSize: 12,
    color: '#9ca3af',
    marginTop: 12,
    fontStyle: 'italic',
  },
  chartLegend: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  legendText: {
    fontSize: 12,
    color: '#666',
  },
  trendsSection: {
    marginBottom: 20,
  },
  trendCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    elevation: 2,
  },
  trendItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  trendLabel: {
    fontSize: 16,
    color: '#333',
    fontWeight: '500',
  },
  trendValue: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  performanceCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 2,
  },
  performanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  performanceDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 12,
  },
  performanceName: {
    fontSize: 16,
    color: '#333',
    fontWeight: '500',
  },
  performancePercentage: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  insightsSection: {
    marginBottom: 20,
  },
  insightCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    elevation: 2,
  },
  insightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  insightTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginLeft: 8,
  },
  insightText: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
});