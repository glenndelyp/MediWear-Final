import PushNotification from 'react-native-push-notification';
import { Platform, PermissionsAndroid } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

class ScheduleNotifications {
  constructor() {
    this.initializeNotifications();
  }

  initializeNotifications = () => {
    PushNotification.configure({
      onNotification: this.onNotification,
      permissions: {
        alert: true,
        badge: true,
        sound: true,
      },
      popInitialNotification: true,
      requestPermissions: Platform.OS === 'ios',
    });

    // Create notification channel for Android
    PushNotification.createChannel(
      {
        channelId: 'medication-reminders',
        channelName: 'Medication Reminders',
        channelDescription: 'Daily medication reminders',
        soundName: 'default',
        importance: 4,
        vibrate: true,
      },
      () => {}
    );
  };

  onNotification = notification => {
    console.log('Notification received:', notification);
  };

  // Request permissions
  requestPermissions = async () => {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch (err) {
        console.warn('Permission error:', err);
        return false;
      }
    }
    return true;
  };

  // Schedule notification at specific time (daily)
  scheduleAtTime = async (id, title, message, hour, minute) => {
    const hasPermission = await this.requestPermissions();
    if (!hasPermission) {
      console.warn('Notification permission denied');
      return null;
    }

    const scheduledTime = new Date();
    scheduledTime.setHours(hour, minute, 0, 0);

    // If time has passed today, schedule for tomorrow
    if (scheduledTime <= new Date()) {
      scheduledTime.setDate(scheduledTime.getDate() + 1);
    }

    PushNotification.localNotificationSchedule({
      channelId: 'medication-reminders',
      id: String(id),
      title: title,
      message: message,
      date: scheduledTime,
      repeatType: 'day', // Repeat daily
      soundName: 'default',
      vibrate: true,
      playSound: true,
      userInteraction: false,
      allowWhileIdle: true, // IMPORTANT: Works even if device is idle
    });

    // Save to AsyncStorage for persistence after reboot
    await this.saveNotificationToStorage({
      id,
      title,
      message,
      hour,
      minute,
      enabled: true,
    });

    console.log(`✅ Notification "${title}" scheduled for ${scheduledTime.toLocaleTimeString()}`);
    return scheduledTime;
  };

  // Schedule multiple notifications
  scheduleMultiple = async (notificationsList) => {
    for (const notif of notificationsList) {
      await this.scheduleAtTime(
        notif.id,
        notif.title,
        notif.message,
        notif.hour,
        notif.minute
      );
    }
  };

  // Save notification to AsyncStorage for persistence
  saveNotificationToStorage = async (notification) => {
    try {
      const key = `notification_${notification.id}`;
      await AsyncStorage.setItem(key, JSON.stringify(notification));
      console.log(`✅ Notification saved to storage: ${key}`);
    } catch (error) {
      console.error('Error saving notification:', error);
    }
  };

  // Restore notifications after app restart or device reboot
  restoreNotificationsFromStorage = async () => {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const notificationKeys = allKeys.filter(key => key.startsWith('notification_'));

      console.log(`🔄 Restoring ${notificationKeys.length} notifications...`);

      for (const key of notificationKeys) {
        const notifString = await AsyncStorage.getItem(key);
        const notif = JSON.parse(notifString);

        if (notif.enabled) {
          await this.scheduleAtTime(
            notif.id,
            notif.title,
            notif.message,
            notif.hour,
            notif.minute
          );
        }
      }

      console.log('✅ All notifications restored');
    } catch (error) {
      console.error('Error restoring notifications:', error);
    }
  };

  // Cancel specific notification
  cancel = async (id) => {
    PushNotification.cancelLocalNotifications({ id: String(id) });
    
    // Remove from storage
    try {
      await AsyncStorage.removeItem(`notification_${id}`);
    } catch (error) {
      console.error('Error removing notification:', error);
    }
    
    console.log(`✅ Notification ${id} cancelled`);
  };

  // Cancel all notifications
  cancelAll = async () => {
    PushNotification.cancelAllLocalNotifications();
    
    // Clear all from storage
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const notificationKeys = allKeys.filter(key => key.startsWith('notification_'));
      await AsyncStorage.multiRemove(notificationKeys);
    } catch (error) {
      console.error('Error clearing notifications:', error);
    }
    
    console.log('✅ All notifications cancelled');
  };

  // Get scheduled notifications
  getScheduled = async () => {
    return new Promise((resolve) => {
      PushNotification.getScheduledLocalNotifications(notifications => {
        resolve(notifications);
      });
    });
  };

  // Check if notifications are running
  checkStatus = async () => {
    const scheduled = await this.getScheduled();
    console.log(`📊 Scheduled notifications: ${scheduled.length}`);
    return scheduled;
  };
}

export default new ScheduleNotifications();