// utils/NotificationLogger.js - Unified notification logging utility
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth } from 'firebase/auth';

class NotificationLogger {
  /**
   * Get user-specific notification key
   * @param {string} userId - User ID
   * @returns {string} User-specific key prefix
   */
  getNotificationLogKey(userId) {
    return `notification_log_${userId}_`;
  }

  /**
   * Log a notification action
   * @param {Object} params - Notification parameters
   * @param {string} params.medicineId - Medicine ID
   * @param {string} params.medicineName - Medicine name
   * @param {string} params.dosage - Medicine dosage
   * @param {string} params.scheduledTime - Scheduled time (optional)
   * @param {string} params.action - Action type: 'triggered', 'taken', 'missed', 'dismissed', 'acknowledged'
   * @param {string} params.type - Notification type: 'reminder', 'manual', 'system', 'auto'
   * @param {boolean} params.read - Read status (default: false)
   */
  async logNotification({
    medicineId,
    medicineName,
    dosage,
    scheduledTime = null,
    action,
    type = 'manual',
    read = false
  }) {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      
      if (!user) {
        console.log('No user logged in, skipping notification log');
        return false;
      }

      const now = new Date();
      const dateKey = now.toISOString().split('T')[0];
      const NOTIFICATION_LOG_KEY = this.getNotificationLogKey(user.uid);
      const storageKey = `${NOTIFICATION_LOG_KEY}${dateKey}`;
      
      const notificationId = `${medicineId}_${dateKey}_${scheduledTime || now.getTime()}`;
      
      const notification = {
        notificationId,
        medicineId,
        medicineName,
        dosage,
        time: now.toISOString(),
        scheduledTime: scheduledTime || 'N/A',
        action,
        type,
        read
      };
      
      const existing = await AsyncStorage.getItem(storageKey);
      const notifications = existing ? JSON.parse(existing) : [];
      
      // Check if this exact notification already exists
      const existingIndex = notifications.findIndex(
        n => n.notificationId === notificationId && n.action === action
      );
      
      if (existingIndex >= 0) {
        // Update existing notification
        notifications[existingIndex] = notification;
      } else {
        // Add new notification
        notifications.push(notification);
      }
      
      await AsyncStorage.setItem(storageKey, JSON.stringify(notifications));
      
      console.log(`Notification logged: ${action} for ${medicineName}`);
      return true;
    } catch (error) {
      console.error('Error logging notification:', error);
      return false;
    }
  }

  /**
   * Log when medication is marked as taken
   */
  async logTaken(medicineId, medicineName, dosage, scheduledTime = null) {
    return await this.logNotification({
      medicineId,
      medicineName,
      dosage,
      scheduledTime,
      action: 'taken',
      type: 'manual',
      read: false
    });
  }

  /**
   * Log when medication is marked as missed
   */
  async logMissed(medicineId, medicineName, dosage, scheduledTime) {
    return await this.logNotification({
      medicineId,
      medicineName,
      dosage,
      scheduledTime,
      action: 'missed',
      type: 'auto',
      read: false
    });
  }

  /**
   * Log when notification is triggered/sent
   */
  async logTriggered(medicineId, medicineName, dosage, scheduledTime) {
    return await this.logNotification({
      medicineId,
      medicineName,
      dosage,
      scheduledTime,
      action: 'triggered',
      type: 'reminder',
      read: false
    });
  }

  /**
   * Log when notification is dismissed
   */
  async logDismissed(medicineId, medicineName, dosage, scheduledTime) {
    return await this.logNotification({
      medicineId,
      medicineName,
      dosage,
      scheduledTime,
      action: 'dismissed',
      type: 'manual',
      read: false
    });
  }

  /**
   * Log when notification is acknowledged
   */
  async logAcknowledged(medicineId, medicineName, dosage, scheduledTime) {
    return await this.logNotification({
      medicineId,
      medicineName,
      dosage,
      scheduledTime,
      action: 'acknowledged',
      type: 'manual',
      read: true
    });
  }

  /**
   * Get all notifications for a specific date
   * @param {Date} date - The date to get notifications for
   * @returns {Array} Array of notifications
   */
  async getNotificationsForDate(date) {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      
      if (!user) {
        console.log('No user logged in');
        return [];
      }

      const dateKey = date.toISOString().split('T')[0];
      const NOTIFICATION_LOG_KEY = this.getNotificationLogKey(user.uid);
      const storageKey = `${NOTIFICATION_LOG_KEY}${dateKey}`;
      const data = await AsyncStorage.getItem(storageKey);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      console.error('Error getting notifications for date:', error);
      return [];
    }
  }

  /**
   * Load all notifications for the current user
   * @returns {Array} Array of all notifications sorted by time (newest first)
   */
  async loadNotifications() {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      
      if (!user) {
        console.log('No user logged in');
        return [];
      }

      return await this.getAllNotifications(user.uid);
    } catch (error) {
      console.error('Error loading notifications:', error);
      return [];
    }
  }

  /**
   * Get all notifications for a user
   * @param {string} userId - User ID (optional, uses current user if not provided)
   * @returns {Array} Array of all notifications sorted by time (newest first)
   */
  async getAllNotifications(userId = null) {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      const targetUserId = userId || (user ? user.uid : null);
      
      if (!targetUserId) {
        console.log('No user specified');
        return [];
      }

      const NOTIFICATION_LOG_KEY = this.getNotificationLogKey(targetUserId);
      const keys = await AsyncStorage.getAllKeys();
      const notificationKeys = keys.filter(key => key.startsWith(NOTIFICATION_LOG_KEY));
      
      const allNotifications = [];
      for (const key of notificationKeys) {
        const data = await AsyncStorage.getItem(key);
        if (data) {
          const parsed = JSON.parse(data);
          allNotifications.push(...parsed);
        }
      }
      
      return allNotifications.sort((a, b) => new Date(b.time) - new Date(a.time));
    } catch (error) {
      console.error('Error getting all notifications:', error);
      return [];
    }
  }

  /**
   * Clear old notifications (older than specified days)
   * @param {number} daysToKeep - Number of days to keep (default: 30)
   * @returns {number} Number of entries cleared
   */
  async clearOldNotifications(daysToKeep = 30) {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      
      if (!user) {
        console.log('No user logged in');
        return 0;
      }

      const NOTIFICATION_LOG_KEY = this.getNotificationLogKey(user.uid);
      const keys = await AsyncStorage.getAllKeys();
      const notificationKeys = keys.filter(key => key.startsWith(NOTIFICATION_LOG_KEY));
      
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
      const cutoffKey = cutoffDate.toISOString().split('T')[0];
      
      const keysToRemove = notificationKeys.filter(key => {
        const dateFromKey = key.replace(NOTIFICATION_LOG_KEY, '');
        return dateFromKey < cutoffKey;
      });
      
      if (keysToRemove.length > 0) {
        await AsyncStorage.multiRemove(keysToRemove);
        console.log(`Cleared ${keysToRemove.length} old notification logs`);
      }
      
      return keysToRemove.length;
    } catch (error) {
      console.error('Error clearing old notifications:', error);
      return 0;
    }
  }

  /**
   * Clear all notifications for the current user
   * @returns {number} Number of entries cleared
   */
  async clearNotifications() {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      
      if (!user) {
        console.log('No user logged in');
        return 0;
      }

      const NOTIFICATION_LOG_KEY = this.getNotificationLogKey(user.uid);
      const allKeys = await AsyncStorage.getAllKeys();
      const notificationKeys = allKeys.filter(key => key.startsWith(NOTIFICATION_LOG_KEY));
      
      if (notificationKeys.length > 0) {
        await AsyncStorage.multiRemove(notificationKeys);
        console.log(`Cleared ${notificationKeys.length} notification entries for user`);
        return notificationKeys.length;
      }
      
      return 0;
    } catch (error) {
      console.error('Failed to clear notifications:', error);
      return 0;
    }
  }

  /**
   * Mark a notification as read
   * @param {string} notificationId - Notification ID
   * @param {string} date - Date string (YYYY-MM-DD format)
   */
  async markAsRead(notificationId, date) {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      
      if (!user) {
        console.log('No user logged in');
        return false;
      }

      const NOTIFICATION_LOG_KEY = this.getNotificationLogKey(user.uid);
      const storageKey = `${NOTIFICATION_LOG_KEY}${date}`;
      
      const existing = await AsyncStorage.getItem(storageKey);
      if (!existing) return false;
      
      const notifications = JSON.parse(existing);
      const index = notifications.findIndex(n => n.notificationId === notificationId);
      
      if (index >= 0) {
        notifications[index].read = true;
        await AsyncStorage.setItem(storageKey, JSON.stringify(notifications));
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('Error marking notification as read:', error);
      return false;
    }
  }
}

// Export as singleton instance
export default new NotificationLogger();