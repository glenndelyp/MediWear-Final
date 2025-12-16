import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  RefreshControl,
  Alert,
  Animated,
  PanResponder,
  Image,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { AntDesign } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from '../services/firebaseConfig';
import FirestoreDataService from '../services/FirestoreDataService';

const getLogPushNotificationKey = (uid) => `log_push_notifications_${uid}`;

// Swipeable Card Component (keep as is)
const SwipeableCard = ({ notification, onDelete, children }) => {
  const pan = useRef(new Animated.Value(0)).current;
  const [showDelete, setShowDelete] = useState(false);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dx) > 10;
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dx < 0) {
          pan.setValue(gestureState.dx);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx < -80) {
          Animated.spring(pan, {
            toValue: -80,
            useNativeDriver: false,
          }).start();
          setShowDelete(true);
        } else {
          Animated.spring(pan, {
            toValue: 0,
            useNativeDriver: false,
          }).start();
          setShowDelete(false);
        }
      },
    })
  ).current;

  const handleDelete = () => {
    Animated.timing(pan, {
      toValue: -400,
      duration: 200,
      useNativeDriver: false,
    }).start(() => {
      onDelete(notification.id);
    });
  };

  return (
    <View style={styles.swipeContainer}>
      <View style={styles.deleteButtonContainer}>
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={handleDelete}
        >
          <Image
            source={require('../assets/delete.png')}
            style={{ width: 30, height: 30, tintColor: '#780a0aff' }}
            resizeMode="contain"
          />
        </TouchableOpacity>
      </View>
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.swipeableCard,
          {
            transform: [{ translateX: pan }],
          },
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
};

export default function NotificationLog({ navigation, route }) {
  const deviceInfo = route.params?.deviceInfo || null;
  const [notifications, setNotifications] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // ✅ Auto-load on screen focus
  useFocusEffect(
    React.useCallback(() => {
      loadNotifications();
    }, [])
  );

  // ✅ UPDATED: Load from BOTH AsyncStorage AND Firestore automatically
  const loadNotifications = async () => {
    const user = auth.currentUser;
    if (!user) {
      setNotifications([]);
      setIsLoading(false);
      return;
    }

    try {
      const LOG_PUSH_KEY = getLogPushNotificationKey(user.uid);
      
      // Load from AsyncStorage (local)
      const localData = await AsyncStorage.getItem(LOG_PUSH_KEY);
      const localNotifications = localData ? JSON.parse(localData) : [];
      
      // Load from Firestore (cloud) silently in background
      let firestoreNotifications = [];
      try {
        firestoreNotifications = await FirestoreDataService.getNotificationLogs(user.uid, 500);
        console.log(`📥 Loaded ${firestoreNotifications.length} notifications from Firestore`);
      } catch (firestoreError) {
        console.warn('⚠️ Could not load from Firestore, using local only:', firestoreError);
      }
      
      // ✅ Merge local and cloud data (remove duplicates)
      const notificationMap = new Map();
      
      // Add Firestore notifications first (cloud is source of truth)
      firestoreNotifications.forEach(notif => {
        notificationMap.set(notif.id, notif);
      });
      
      // Add local notifications (won't overwrite cloud ones)
      localNotifications.forEach(notif => {
        if (!notificationMap.has(notif.id)) {
          notificationMap.set(notif.id, notif);
        }
      });
      
      // Convert back to array and sort by timestamp
      const mergedNotifications = Array.from(notificationMap.values()).sort((a, b) => 
        new Date(b.timestamp) - new Date(a.timestamp)
      );
      
      // ✅ Save merged data back to AsyncStorage (keep local in sync)
      if (mergedNotifications.length > 0) {
        await AsyncStorage.setItem(LOG_PUSH_KEY, JSON.stringify(mergedNotifications));
      }
      
      setNotifications(mergedNotifications);
      
    } catch (error) {
      console.error('Failed to load notifications:', error);
      setNotifications([]);
    } finally {
      setIsLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadNotifications();
    setRefreshing(false);
  };

  // ✅ UPDATED: Delete from BOTH AsyncStorage AND Firestore
  const deleteNotification = async (cardId) => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      const LOG_PUSH_KEY = getLogPushNotificationKey(user.uid);
      const data = await AsyncStorage.getItem(LOG_PUSH_KEY);
      
      if (data) {
        const parsed = JSON.parse(data);
        
        const parts = cardId.split('_');
        const action = parts[parts.length - 3];
        const medIndex = parseInt(parts[parts.length - 1]);
        const notificationId = parts.slice(0, parts.length - 3).join('_');
        
        const updated = parsed.map(notif => {
          if (notif.id === notificationId && notif.medications && notif.medications[action]) {
            const updatedMeds = [...notif.medications[action]];
            updatedMeds.splice(medIndex, 1);
            
            const updatedNotif = {
              ...notif,
              medications: {
                ...notif.medications,
                [action]: updatedMeds
              }
            };
            
            if (action === 'taken') updatedNotif.taken = updatedMeds.length;
            else if (action === 'dismissed') updatedNotif.dismissed = updatedMeds.length;
            else if (action === 'snoozed') updatedNotif.snoozed = updatedMeds.length;
            
            updatedNotif.logCount = 
              (updatedNotif.medications.taken?.length || 0) +
              (updatedNotif.medications.dismissed?.length || 0) +
              (updatedNotif.medications.snoozed?.length || 0);
            
            return updatedNotif;
          }
          return notif;
        }).filter(notif => notif.logCount > 0);
        
        // Save to AsyncStorage
        await AsyncStorage.setItem(LOG_PUSH_KEY, JSON.stringify(updated));
        
        // ✅ Update Firestore silently in background
        try {
          const notifToUpdate = updated.find(n => n.id === notificationId);
          if (notifToUpdate && notifToUpdate.logCount > 0) {
            await FirestoreDataService.saveNotificationLog(user.uid, notifToUpdate);
          } else {
            // If no logs left, delete from Firestore
            await FirestoreDataService.deleteNotificationLog(user.uid, notificationId);
          }
        } catch (firestoreError) {
          console.warn('⚠️ Firestore update failed, local delete succeeded:', firestoreError);
        }
        
        setNotifications(updated.sort((a, b) => 
          new Date(b.timestamp) - new Date(a.timestamp)
        ));
      }
    } catch (error) {
      console.error('Failed to delete notification:', error);
    }
  };

  // ✅ UPDATED: Delete all from BOTH AsyncStorage AND Firestore
  const handleDeleteAll = async () => {
    const user = auth.currentUser;
    if (!user) return;

    Alert.alert(
      'Delete All',
      `Delete all ${selectedCategory === 'all' ? '' : selectedCategory + ' '}notifications?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const LOG_PUSH_KEY = getLogPushNotificationKey(user.uid);
              
              if (selectedCategory === 'all') {
                // Delete all from AsyncStorage
                await AsyncStorage.removeItem(LOG_PUSH_KEY);
                setNotifications([]);
                
                // ✅ Delete all from Firestore silently
                try {
                  await FirestoreDataService.deleteAllNotificationLogs(user.uid);
                  console.log('✅ Deleted all notifications from Firestore');
                } catch (firestoreError) {
                  console.warn('⚠️ Firestore delete failed:', firestoreError);
                }
              } else {
                const flattenedAll = flattenNotifications(notifications);
                const toDelete = new Set();
                
                flattenedAll.forEach(flat => {
                  if (
                    (selectedCategory === 'taken' && flat.action === 'taken') ||
                    (selectedCategory === 'dismissed' && flat.action === 'dismissed') ||
                    (selectedCategory === 'snoozed' && flat.action === 'snoozed') ||
                    (selectedCategory === 'latest' && !flat.read) ||
                    (selectedCategory === 'read' && flat.read)
                  ) {
                    toDelete.add(flat.notificationId);
                  }
                });
                
                const updated = notifications.filter(n => !toDelete.has(n.id));
                await AsyncStorage.setItem(LOG_PUSH_KEY, JSON.stringify(updated));
                setNotifications(updated);
                
                // ✅ Delete from Firestore by category silently
                try {
                  await FirestoreDataService.deleteNotificationsByCategory(user.uid, selectedCategory);
                  console.log(`✅ Deleted ${selectedCategory} notifications from Firestore`);
                } catch (firestoreError) {
                  console.warn('⚠️ Firestore category delete failed:', firestoreError);
                }
              }
              
              Alert.alert('Success', 'Notifications deleted');
            } catch (error) {
              console.error('Failed to delete notifications:', error);
              Alert.alert('Error', 'Failed to delete notifications');
            }
          }
        }
      ]
    );
  };

  const formatTime = (timestamp) => {
    const ts = typeof timestamp === 'string' ? 
                new Date(timestamp).getTime() : 
                timestamp > 10000000000 ? timestamp : timestamp * 1000;
    
    const date = new Date(ts);
    const now = new Date();
    const diffInMinutes = Math.floor((now - date) / (1000 * 60));

    if (diffInMinutes < 1) return 'Just now';
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours}h ago`;

    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays === 1) return 'Yesterday';
    if (diffInDays < 7) return `${diffInDays}d ago`;

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const getFullPushNotificationDate = (timestamp) => {
    const ts = typeof timestamp === 'string' ? new Date(timestamp).getTime() : 
                timestamp > 10000000000 ? timestamp : timestamp * 1000;
    const date = new Date(ts);
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  const flattenNotifications = (notifications) => {
    const flattened = [];
    
    notifications.forEach(notification => {
      if (notification.medications?.taken) {
        notification.medications.taken.forEach((med, index) => {
          const medName = typeof med === 'object' ? med.name : med;
          
          flattened.push({
            id: `${notification.id}_taken_${medName}_${index}`,
            deviceName: notification.deviceName,
            deviceId: notification.deviceId,
            medicationName: medName,
            action: 'taken',
            pushNotificationDate: notification.timestamp,
            read: notification.read,
            notificationId: notification.id
          });
        });
      }
      
      if (notification.medications?.dismissed) {
        notification.medications.dismissed.forEach((med, index) => {
          const medName = typeof med === 'object' ? med.name : med;
          
          flattened.push({
            id: `${notification.id}_dismissed_${medName}_${index}`,
            deviceName: notification.deviceName,
            deviceId: notification.deviceId,
            medicationName: medName,
            action: 'dismissed',
            pushNotificationDate: notification.timestamp,
            read: notification.read,
            notificationId: notification.id
          });
        });
      }
      
      if (notification.medications?.snoozed) {
        notification.medications.snoozed.forEach((med, index) => {
          const medName = typeof med === 'object' ? med.name : med;
          
          flattened.push({
            id: `${notification.id}_snoozed_${medName}_${index}`,
            deviceName: notification.deviceName,
            deviceId: notification.deviceId,
            medicationName: medName,
            action: 'snoozed',
            pushNotificationDate: notification.timestamp,
            read: notification.read,
            notificationId: notification.id
          });
        });
      }
    });
    
    return flattened;
  };

  const categorizeNotifications = (flattenedNotifications) => {
    const now = new Date();
    const categories = {
      latest: [],
      taken: [],
      dismissed: [],
      snoozed: [],
      read: [],
    };

    flattenedNotifications.forEach(notification => {
      const ts = typeof notification.pushNotificationDate === 'string' ? 
                  new Date(notification.pushNotificationDate).getTime() : 
                  notification.pushNotificationDate > 10000000000 ? notification.pushNotificationDate : notification.pushNotificationDate * 1000;
      const notifDate = new Date(ts);
      const hoursDiff = (now - notifDate) / (1000 * 60 * 60);
      const isRecent = hoursDiff < 24;

      if (notification.read) {
        categories.read.push(notification);
      } else if (isRecent) {
        categories.latest.push(notification);
      } else {
        categories.read.push(notification);
      }

      if (notification.action === 'taken') categories.taken.push(notification);
      if (notification.action === 'dismissed') categories.dismissed.push(notification);
      if (notification.action === 'snoozed') categories.snoozed.push(notification);
    });

    return categories;
  };

  const flattenedNotifications = flattenNotifications(notifications);
  const categorizedNotifications = categorizeNotifications(flattenedNotifications);
  
  const displayNotifications =
    selectedCategory === 'all'
      ? flattenedNotifications
      : selectedCategory === 'latest'
      ? categorizedNotifications.latest
      : selectedCategory === 'taken'
      ? categorizedNotifications.taken
      : selectedCategory === 'dismissed'
      ? categorizedNotifications.dismissed
      : selectedCategory === 'snoozed'
      ? categorizedNotifications.snoozed
      : categorizedNotifications.read;

  const latestCount = categorizedNotifications.latest.length;
  const takenCount = categorizedNotifications.taken.length;
  const dismissedCount = categorizedNotifications.dismissed.length;
  const snoozedCount = categorizedNotifications.snoozed.length;
  const readCount = categorizedNotifications.read.length;

  const getActionColor = (action) => {
    switch (action) {
      case 'taken': return '#10B981';
      case 'dismissed': return '#EF4444';
      case 'snoozed': return '#F59E0B';
      default: return '#6B7280';
    }
  };

  const getActionIcon = (action) => {
    switch (action) {
      case 'taken': return '✓';
      case 'dismissed': return '✕';
      case 'snoozed': return '⏰';
      default: return '•';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Image
            source={require('../assets/arrow.png')}
            style={{ width: 20, height: 20 }}
            resizeMode="contain"
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        {displayNotifications.length > 0 && (
          <TouchableOpacity 
            style={styles.deleteAllButton} 
            onPress={handleDeleteAll}
          >
            <Image
              source={require('../assets/delete.png')}
              style={{ width: 30, height: 30 }}
              resizeMode="contain"
            />
          </TouchableOpacity>
        )}
        {displayNotifications.length === 0 && <View style={styles.backButton} />}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoryContainer}
        contentContainerStyle={styles.categoryContent}
      >
        {[
          { key: 'all', label: `All (${flattenedNotifications.length})` },
          { key: 'latest', label: `Latest (${latestCount})` },
          { key: 'taken', label: `Taken (${takenCount})` },
          { key: 'dismissed', label: `Dismissed (${dismissedCount})` },
          { key: 'snoozed', label: `Snoozed (${snoozedCount})` },
          { key: 'read', label: `Read (${readCount})` },
        ].map(tab => (
          <TouchableOpacity
            key={tab.key}
            style={[
              styles.categoryTab,
              selectedCategory === tab.key && styles.categoryTabActive,
            ]}
            onPress={() => setSelectedCategory(tab.key)}
          >
            <Text
              style={[
                styles.categoryText,
                selectedCategory === tab.key && styles.categoryTextActive,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {isLoading ? (
          <View style={styles.emptyContainer}>
            <AntDesign name="loading1" size={56} color="#E5E7EB" />
            <Text style={styles.emptyTitle}>Loading...</Text>
          </View>
        ) : displayNotifications.length > 0 ? (
          displayNotifications.map((notification, index) => {
            const isUnread = !notification.read;
            const actionColor = getActionColor(notification.action);
            
            return (
              <SwipeableCard
                key={notification.id || index}
                notification={notification}
                onDelete={deleteNotification}
              >
                <View
                  style={[
                    styles.notificationCard,
                    isUnread && styles.unreadCard
                  ]}
                >
                  <View style={styles.cardLeft}>
                    <View style={[styles.iconCircle, { backgroundColor: actionColor + '20' }]}>
                      <Text style={styles.actionIcon}>{getActionIcon(notification.action)}</Text>
                    </View>
                  </View>
                  <View style={styles.cardCenter}>
                    <Text style={styles.medicineName}>
                      {notification.medicationName}
                    </Text>
                    <Text style={styles.dosageText}>
                      {notification.deviceName || 'Unknown Device'}
                    </Text>
                    
                    <View style={[styles.actionBadge, { backgroundColor: actionColor }]}>
                      <Text style={styles.actionText}>
                        {notification.action}
                      </Text>
                    </View>
                    
                    <Text style={styles.timestampText}>
                      {getFullPushNotificationDate(notification.pushNotificationDate)}
                    </Text>
                  </View>
                  <View style={styles.cardRight}>
                    <Text style={styles.timeAgo}>{formatTime(notification.pushNotificationDate)}</Text>
                    {isUnread && (
                      <View style={styles.unreadDot} />
                    )}
                  </View>
                </View>
              </SwipeableCard>
            );
          })
        ) : (
          <View style={styles.emptyContainer}>
            <AntDesign name="inbox" size={56} color="#E5E7EB" />
            <Text style={styles.emptyTitle}>No notifications</Text>
            <Text style={styles.emptySubtitle}>
              {selectedCategory === 'all'
                ? 'Device log push notifications will appear here'
                : `No ${selectedCategory} notifications yet`}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  backButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1F2937',
    letterSpacing: -0.3,
  },
  deleteAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  categoryContainer: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
    maxHeight: 55,
  },
  categoryContent: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  categoryTab: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginRight: 8,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
  },
  categoryTabActive: {
    backgroundColor: '#9D4EDD',
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#6B7280',
  },
  categoryTextActive: {
    color: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: 8,
  },
  swipeContainer: {
    position: 'relative',
    marginBottom: 0,
  },
  deleteButtonContainer: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 80,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f83232ff',
  },
  deleteButton: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  swipeableCard: {
    backgroundColor: '#FFFFFF',
  },
  notificationCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    alignItems: 'flex-start',
  },
  unreadCard: {
    backgroundColor: '#F0F9FF',
  },
  cardLeft: {
    marginRight: 10,
    paddingTop: 2,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionIcon: {
    fontSize: 18,
  },
  cardCenter: {
    flex: 1,
  },
  medicineName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  dosageText: {
    fontSize: 13,
    color: '#6B7280',
    marginBottom: 8,
  },
  actionBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginBottom: 6,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  timestampText: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  cardRight: {
    alignItems: 'flex-end',
    paddingTop: 2,
  },
  timeAgo: {
    fontSize: 11,
    color: '#9CA3AF',
    marginBottom: 4,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#9D4EDD',
    marginTop: 4,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 120,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
});