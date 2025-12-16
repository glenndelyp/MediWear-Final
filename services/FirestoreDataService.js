import { db } from './firebaseConfig';
import { 
  collection, 
  doc, 
  addDoc,
  setDoc, 
  getDoc, 
  getDocs,
  query, 
  where,
  limit,
  deleteDoc,
  updateDoc,
  writeBatch,
  serverTimestamp 
} from 'firebase/firestore';

class FirestoreDataService {
  
  // ==================== DEVICE MANAGEMENT ====================
  
  async saveDevice(userId, deviceId, deviceData) {
    try {
      const deviceRef = doc(db, 'userDevices', `${userId}_${deviceId}`);
      
      await setDoc(deviceRef, {
        userId,
        deviceId,
        deviceName: deviceData.name || 'Unknown Device',
        lastConnected: serverTimestamp(),
        isConnected: true,
        rssi: deviceData.rssi || null,
        createdAt: deviceData.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });
      
      console.log(`Device saved: ${deviceData.name}`);
      return true;
    } catch (error) {
      console.error('Failed to save device:', error);
      throw error;
    }
  }
  
  async updateDeviceConnectionStatus(userId, deviceId, isConnected, rssi = null) {
    try {
      const deviceRef = doc(db, 'userDevices', `${userId}_${deviceId}`);
      
      const updateData = {
        isConnected,
        updatedAt: serverTimestamp()
      };
      
      if (isConnected) {
        updateData.lastConnected = serverTimestamp();
        if (rssi) updateData.rssi = rssi;
      }
      
      await setDoc(deviceRef, updateData, { merge: true });
      
      console.log(`Device ${deviceId} status: ${isConnected ? 'connected' : 'disconnected'}`);
      return true;
    } catch (error) {
      console.error('Failed to update device status:', error);
      throw error;
    }
  }
  
  async getUserDevices(userId) {
    try {
      const devicesQuery = query(
        collection(db, 'userDevices'),
        where('userId', '==', userId)
      );
      
      const snapshot = await getDocs(devicesQuery);
      const devices = [];
      
      snapshot.forEach(doc => {
        const data = doc.data();
        devices.push({
          id: data.deviceId,
          name: data.deviceName,
          isConnected: data.isConnected || false,
          lastConnected: data.lastConnected,
          rssi: data.rssi,
          createdAt: data.createdAt
        });
      });
      
      // Sort by last connected (most recent first)
      devices.sort((a, b) => {
        const aTime = a.lastConnected?.toMillis() || 0;
        const bTime = b.lastConnected?.toMillis() || 0;
        return bTime - aTime;
      });
      
      return devices;
    } catch (error) {
      console.error('Failed to get user devices:', error);
      return [];
    }
  }
  
  async deleteDevice(userId, deviceId) {
    try {
      const deviceRef = doc(db, 'userDevices', `${userId}_${deviceId}`);
      await deleteDoc(deviceRef);
      
      // Also delete device stats
      await this.deleteDeviceStats(userId, deviceId);
      
      console.log(`Device ${deviceId} deleted`);
      return true;
    } catch (error) {
      console.error('Failed to delete device:', error);
      throw error;
    }
  }
  
  // ==================== DEVICE STATISTICS ====================
  
  async saveDeviceStats(userId, deviceId, statsData) {
    try {
      const statsRef = doc(db, 'deviceStats', `${userId}_${deviceId}`);
      
      // Ensure thisWeekAdherence is a valid array
      const weeklyData = Array.isArray(statsData.thisWeekAdherence) 
        ? statsData.thisWeekAdherence 
        : [];
      
      const topPerforming = Array.isArray(statsData.topPerforming)
        ? statsData.topPerforming
        : [];
      
      const dataToSave = {
        userId,
        deviceId,
        adherenceRate: statsData.adherenceRate || 0,
        weeklyProgress: statsData.weeklyProgress || 0,
        totalMedications: statsData.totalMedications || 0,
        taken: statsData.taken || 0,
        missed: statsData.missed || 0,
        snoozed: statsData.snoozed || 0,
        dismissed: statsData.dismissed || 0,
        streak: statsData.streak || 0,
        thisWeekAdherence: weeklyData,
        topPerforming: topPerforming,
        lastSyncTime: statsData.lastSyncTime || Date.now(),
        updatedAt: serverTimestamp()
      };
      
      console.log(`💾 Saving stats to Firestore:`, {
        deviceId,
        adherenceRate: dataToSave.adherenceRate,
        weeklyProgress: dataToSave.weeklyProgress,
        weeklyDataLength: dataToSave.thisWeekAdherence.length,
        hasWeeklyData: dataToSave.thisWeekAdherence.some(d => d.total > 0)
      });
      
      await setDoc(statsRef, dataToSave, { merge: true });
      
      console.log(`✅ Device stats saved successfully for ${deviceId}`);
      return true;
    } catch (error) {
      console.error('Failed to save device stats:', error);
      throw error;
    }
  }
  
  async getDeviceStats(userId, deviceId) {
    try {
      const statsRef = doc(db, 'deviceStats', `${userId}_${deviceId}`);
      const docSnap = await getDoc(statsRef);
      
      if (docSnap.exists()) {
        return docSnap.data();
      }
      return null;
    } catch (error) {
      console.error('Failed to get device stats:', error);
      return null;
    }
  }
  
  async deleteDeviceStats(userId, deviceId) {
    try {
      const statsRef = doc(db, 'deviceStats', `${userId}_${deviceId}`);
      await deleteDoc(statsRef);
      return true;
    } catch (error) {
      console.error('Failed to delete device stats:', error);
      return false;
    }
  }
  
  // ==================== DAILY PROGRESS ====================
  
  async saveDailyProgress(userId, medicineId, status, medicineName, date = null) {
    try {
      const dateKey = date || this.getCurrentDateKey();
      const progressRef = doc(
        db, 
        'dailyProgress', 
        `${userId}_${medicineId}_${dateKey}`
      );
      
      await setDoc(progressRef, {
        userId,
        medicineId,
        medicineName,
        status,
        date: dateKey,
        timestamp: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      
      console.log(`Daily progress saved: ${medicineName} - ${status}`);
      return true;
    } catch (error) {
      console.error('Failed to save daily progress:', error);
      throw error;
    }
  }
  
  async getDailyProgress(userId, date = null) {
    try {
      const dateKey = date || this.getCurrentDateKey();
      const progressQuery = query(
        collection(db, 'dailyProgress'),
        where('userId', '==', userId),
        where('date', '==', dateKey)
      );
      
      const snapshot = await getDocs(progressQuery);
      const progress = {};
      
      snapshot.forEach(doc => {
        const data = doc.data();
        progress[data.medicineId] = {
          status: data.status,
          timestamp: data.timestamp,
          medicineName: data.medicineName
        };
      });
      
      return progress;
    } catch (error) {
      console.error('Failed to get daily progress:', error);
      return {};
    }
  }
  
  async getProgressForDateRange(userId, days = 7) {
    try {
      const dates = [];
      for (let i = 0; i < days; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        dates.push(date.toISOString().split('T')[0]);
      }
      
      const progressData = {};
      
      for (const date of dates) {
        const dailyProgress = await this.getDailyProgress(userId, date);
        progressData[date] = dailyProgress;
      }
      
      return progressData;
    } catch (error) {
      console.error('Failed to get progress for date range:', error);
      return {};
    }
  }
  
  // ==================== WEEKLY ARCHIVES ====================
  
  async archiveWeekData(userId, weekNumber, weekData) {
    try {
      const archiveRef = doc(db, 'weeklyArchives', `${userId}_${weekNumber}`);
      
      await setDoc(archiveRef, {
        userId,
        weekNumber,
        data: weekData,
        archivedAt: serverTimestamp()
      });
      
      console.log(`Week ${weekNumber} archived successfully`);
      return true;
    } catch (error) {
      console.error('Failed to archive week data:', error);
      throw error;
    }
  }
  
  async getArchivedWeek(userId, weekNumber) {
    try {
      const archiveRef = doc(db, 'weeklyArchives', `${userId}_${weekNumber}`);
      const docSnap = await getDoc(archiveRef);
      
      if (docSnap.exists()) {
        return docSnap.data().data;
      }
      return null;
    } catch (error) {
      console.error('Failed to get archived week:', error);
      return null;
    }
  }
  
  async getAllArchivedWeeks(userId) {
    try {
      const archiveQuery = query(
        collection(db, 'weeklyArchives'),
        where('userId', '==', userId)
      );
      
      const snapshot = await getDocs(archiveQuery);
      
      // Sort manually in JavaScript
      const sortedDocs = snapshot.docs.sort((a, b) => {
        const aTime = a.data().archivedAt?.toMillis() || 0;
        const bTime = b.data().archivedAt?.toMillis() || 0;
        return bTime - aTime; // descending order
      });
      
      const archives = {};
      sortedDocs.forEach(doc => {
        const data = doc.data();
        archives[data.weekNumber] = data.data;
      });
      
      return archives;
    } catch (error) {
      console.error('Failed to get all archived weeks:', error);
      return {};
    }
  }
  
  // ==================== NOTIFICATION HISTORY ====================
  
  async logNotification(userId, medicineId, medicineName, dosage, action, scheduledTime = null) {
    try {
      const notificationRef = doc(collection(db, 'notificationHistory'));
      
      await setDoc(notificationRef, {
        userId,
        medicineId,
        medicineName,
        dosage,
        action,
        scheduledTime,
        timestamp: serverTimestamp(),
        notificationId: `${medicineId}_${this.getCurrentDateKey()}_${scheduledTime || 'manual'}`
      });
      
      console.log(`Notification logged: ${medicineName} - ${action}`);
      return true;
    } catch (error) {
      console.error('Failed to log notification:', error);
      throw error;
    }
  }
  
  async getNotificationHistory(userId, limitCount = 100) {
    try {
      const notificationQuery = query(
        collection(db, 'notificationHistory'),
        where('userId', '==', userId),
        limit(limitCount)
      );
      
      const snapshot = await getDocs(notificationQuery);
      const notifications = [];
      
      snapshot.forEach(doc => {
        notifications.push({
          id: doc.id,
          ...doc.data()
        });
      });
      
      // Sort manually by timestamp (newest first)
      notifications.sort((a, b) => {
        const aTime = a.timestamp?.toMillis() || 0;
        const bTime = b.timestamp?.toMillis() || 0;
        return bTime - aTime;
      });
      
      return notifications.slice(0, limitCount);
    } catch (error) {
      console.error('Failed to get notification history:', error);
      return [];
    }
  }
  
  async clearOldNotifications(userId, daysToKeep = 30) {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
      
      const notificationQuery = query(
        collection(db, 'notificationHistory'),
        where('userId', '==', userId)
      );
      
      const snapshot = await getDocs(notificationQuery);
      const batch = writeBatch(db);
      let deleteCount = 0;
      
      snapshot.forEach(doc => {
        const data = doc.data();
        const timestamp = data.timestamp?.toDate();
        if (timestamp && timestamp < cutoffDate) {
          batch.delete(doc.ref);
          deleteCount++;
        }
      });
      
      await batch.commit();
      console.log(`Cleared ${deleteCount} old notifications`);
      return deleteCount;
    } catch (error) {
      console.error('Failed to clear old notifications:', error);
      return 0;
    }
  }

  // ==================== Rename Devices ====================
  async updateDeviceName(userId, deviceId, newName) {
    try {
      const deviceRef = doc(db, 'userDevices', `${userId}_${deviceId}`);
      
      await updateDoc(deviceRef, {
        deviceName: newName,
        updatedAt: serverTimestamp()
      });
      
      console.log(`✅ Device name updated in Firestore: ${newName}`);
      return true;
    } catch (error) {
      console.error('❌ Error updating device name:', error);
      throw error;
    }
  }

  // ==================== DEVICE ADHERENCE DATA (FROM HOME SCREEN) ====================

  async saveDeviceAdherenceData(userId, deviceId, adherenceData) {
    try {
      const adherenceRef = doc(
        db, 
        'deviceAdherence', 
        `${userId}_${deviceId}`
      );

      const dataToSave = {
        userId,
        deviceId,
        deviceName: adherenceData.deviceName || 'Unknown Device',
        percentage: adherenceData.percentage || 0,
        takenToday: adherenceData.takenToday || 0,
        missedToday: adherenceData.missedToday || 0,
        snoozedToday: adherenceData.snoozedToday || 0,
        dismissedToday: adherenceData.dismissedToday || 0,
        totalMedications: adherenceData.totalMedications || 0,
        weeklyProgress: adherenceData.weeklyProgress || 0,
        lastUpdated: new Date().toISOString(),
        updatedAt: serverTimestamp()
      };

      await setDoc(adherenceRef, dataToSave, { merge: true });
      
      console.log(`✅ Saved device adherence for ${adherenceData.deviceName}`);
      return true;
    } catch (error) {
      console.error('Failed to save device adherence data:', error);
      throw error;
    }
  }

  async getDeviceAdherenceData(userId, deviceId) {
    try {
      const adherenceRef = doc(
        db, 
        'deviceAdherence', 
        `${userId}_${deviceId}`
      );

      const docSnap = await getDoc(adherenceRef);
      
      if (docSnap.exists()) {
        return docSnap.data();
      }
      return null;
    } catch (error) {
      console.error('Failed to get device adherence data:', error);
      return null;
    }
  }

  async getAllDeviceAdherenceData(userId) {
    try {
      const adherenceQuery = query(
        collection(db, 'deviceAdherence'),
        where('userId', '==', userId)
      );

      const snapshot = await getDocs(adherenceQuery);
      const adherenceData = {};

      snapshot.forEach(doc => {
        const data = doc.data();
        adherenceData[data.deviceId] = data;
      });

      console.log(`Loaded adherence for ${Object.keys(adherenceData).length} devices`);
      return adherenceData;
    } catch (error) {
      console.error('Failed to get all device adherence data:', error);
      return {};
    }
  }

  async deleteDeviceAdherenceData(userId, deviceId) {
    try {
      const adherenceRef = doc(
        db, 
        'deviceAdherence', 
        `${userId}_${deviceId}`
      );

      await deleteDoc(adherenceRef);
      
      console.log(`✅ Deleted adherence data for ${deviceId}`);
      return true;
    } catch (error) {
      console.error('Failed to delete device adherence data:', error);
      return false;
    }
  }
  
  // ==================== STATISTICS ====================
  
  async calculateOverallAdherence(userId) {
    try {
      const progressQuery = query(
        collection(db, 'dailyProgress'),
        where('userId', '==', userId)
      );
      
      const snapshot = await getDocs(progressQuery);
      let totalExpected = 0;
      let totalTaken = 0;
      
      snapshot.forEach(doc => {
        const data = doc.data();
        totalExpected++;
        if (data.status === 'taken') {
          totalTaken++;
        }
      });
      
      // Also include archived weeks
      const archives = await this.getAllArchivedWeeks(userId);
      Object.values(archives).forEach(weekData => {
        Object.values(weekData).forEach(dayData => {
          Object.values(dayData).forEach(medData => {
            totalExpected++;
            if (medData.status === 'taken') {
              totalTaken++;
            }
          });
        });
      });
      
      return totalExpected > 0 ? Math.round((totalTaken / totalExpected) * 100) : 0;
    } catch (error) {
      console.error('Failed to calculate overall adherence:', error);
      return 0;
    }
  }
  
  async calculateStreak(userId) {
    try {
      const progressQuery = query(
        collection(db, 'dailyProgress'),
        where('userId', '==', userId)
      );
      
      const snapshot = await getDocs(progressQuery);
      
      // Group by date
      const dateProgress = {};
      snapshot.forEach(doc => {
        const data = doc.data();
        if (!dateProgress[data.date]) {
          dateProgress[data.date] = { taken: 0, total: 0 };
        }
        dateProgress[data.date].total++;
        if (data.status === 'taken') {
          dateProgress[data.date].taken++;
        }
      });
      
      // Sort dates manually (descending)
      const sortedDates = Object.keys(dateProgress).sort().reverse();
      
      // Calculate streak
      let streak = 0;
      for (const date of sortedDates) {
        const dayData = dateProgress[date];
        const completionRate = dayData.total > 0 ? (dayData.taken / dayData.total) : 0;
        
        if (completionRate >= 0.8) {
          streak++;
        } else {
          break;
        }
      }
      
      return streak;
    } catch (error) {
      console.error('Failed to calculate streak:', error);
      return 0;
    }
  }


  // ==================== MEDICATION LOGS ====================

  async saveMedicationLogs(userId, deviceId, logs, logType = 'alarm') {
    try {
      const batch = writeBatch(db);
      let savedCount = 0;

      logs.forEach(log => {
        // Create unique ID for each log
        const logId = `${userId}_${deviceId}_${log.timestamp}_${Math.random().toString(36).substr(2, 9)}`;
        const logRef = doc(db, 'medicationLogs', logId);

        batch.set(logRef, {
          userId,
          deviceId,
          deviceName: log.deviceName || 'Unknown Device',
          logType, // 'alarm', 'storage', or 'sync'
          medicationName: log.medication_name || log.medication || 'Unknown',
          dosage: log.dosage || '',
          action: log.action || '',
          timestamp: log.timestamp || Date.now() / 1000,
          snoozeCount: log.snooze_count || 0,
          pillCount: log.pill_count || log.pill_quantity || 0,
          savedAt: serverTimestamp(),
          createdAt: serverTimestamp()
        });

        savedCount++;
      });

      await batch.commit();
      console.log(`✅ Saved ${savedCount} ${logType} logs to Firestore`);
      return savedCount;
    } catch (error) {
      console.error('Failed to save medication logs:', error);
      throw error;
    }
  }

  async getMedicationLogs(userId, deviceId = null, logType = null, limitCount = 100) {
    try {
      let logsQuery = query(
        collection(db, 'medicationLogs'),
        where('userId', '==', userId)
      );

      // Add optional filters
      if (deviceId) {
        logsQuery = query(logsQuery, where('deviceId', '==', deviceId));
      }
      if (logType) {
        logsQuery = query(logsQuery, where('logType', '==', logType));
      }

      logsQuery = query(logsQuery, limit(limitCount));

      const snapshot = await getDocs(logsQuery);
      const logs = [];

      snapshot.forEach(doc => {
        logs.push({
          id: doc.id,
          ...doc.data()
        });
      });

      // Sort by timestamp (newest first)
      logs.sort((a, b) => b.timestamp - a.timestamp);

      console.log(`📥 Retrieved ${logs.length} logs from Firestore`);
      return logs;
    } catch (error) {
      console.error('Failed to get medication logs:', error);
      return [];
    }
  }

  async getAllMedicationLogsByDevice(userId) {
    try {
      const logsQuery = query(
        collection(db, 'medicationLogs'),
        where('userId', '==', userId)
      );

      const snapshot = await getDocs(logsQuery);
      const logsByDevice = {};

      snapshot.forEach(doc => {
        const data = doc.data();
        const deviceId = data.deviceId || 'unknown';

        if (!logsByDevice[deviceId]) {
          logsByDevice[deviceId] = {
            deviceId,
            deviceName: data.deviceName,
            logs: []
          };
        }

        logsByDevice[deviceId].logs.push({
          id: doc.id,
          ...data
        });
      });

      // Sort logs within each device by timestamp
      Object.values(logsByDevice).forEach(device => {
        device.logs.sort((a, b) => b.timestamp - a.timestamp);
      });

      return logsByDevice;
    } catch (error) {
      console.error('Failed to get logs by device:', error);
      return {};
    }
  }

  async deleteMedicationLog(userId, logId) {
    try {
      const logRef = doc(db, 'medicationLogs', logId);
      const logDoc = await getDoc(logRef);

      // Verify ownership
      if (logDoc.exists() && logDoc.data().userId === userId) {
        await deleteDoc(logRef);
        console.log(`✅ Deleted log: ${logId}`);
        return true;
      }

      console.warn('Log not found or unauthorized');
      return false;
    } catch (error) {
      console.error('Failed to delete medication log:', error);
      throw error;
    }
  }

  async deleteAllMedicationLogs(userId, deviceId = null) {
    try {
      let logsQuery = query(
        collection(db, 'medicationLogs'),
        where('userId', '==', userId)
      );

      if (deviceId) {
        logsQuery = query(logsQuery, where('deviceId', '==', deviceId));
      }

      const snapshot = await getDocs(logsQuery);
      const batch = writeBatch(db);
      let deleteCount = 0;

      snapshot.forEach(doc => {
        batch.delete(doc.ref);
        deleteCount++;
      });

      await batch.commit();
      console.log(`🗑️ Deleted ${deleteCount} logs from Firestore`);
      return deleteCount;
    } catch (error) {
      console.error('Failed to delete all medication logs:', error);
      throw error;
    }
  }

  async getLogStatistics(userId, deviceId = null, days = 7) {
    try {
      const cutoffTime = (Date.now() / 1000) - (days * 24 * 60 * 60);

      let logsQuery = query(
        collection(db, 'medicationLogs'),
        where('userId', '==', userId),
        where('timestamp', '>=', cutoffTime)
      );

      if (deviceId) {
        logsQuery = query(logsQuery, where('deviceId', '==', deviceId));
      }

      const snapshot = await getDocs(logsQuery);
      
      const stats = {
        total: 0,
        byType: { alarm: 0, storage: 0, sync: 0 },
        byAction: { taken: 0, missed: 0, snoozed: 0, dismissed: 0 },
        byDevice: {}
      };

      snapshot.forEach(doc => {
        const data = doc.data();
        stats.total++;

        // Count by log type
        if (data.logType) {
          stats.byType[data.logType] = (stats.byType[data.logType] || 0) + 1;
        }

        // Count by action
        const action = (data.action || '').toLowerCase();
        if (action === 'taken') stats.byAction.taken++;
        else if (action === 'dismissed' || action === 'missed') stats.byAction.missed++;
        else if (action === 'snoozed' || action === 'auto-snoozed') stats.byAction.snoozed++;

        // Count by device
        const deviceKey = data.deviceId || 'unknown';
        if (!stats.byDevice[deviceKey]) {
          stats.byDevice[deviceKey] = {
            deviceName: data.deviceName,
            count: 0
          };
        }
        stats.byDevice[deviceKey].count++;
      });

      return stats;
    } catch (error) {
      console.error('Failed to get log statistics:', error);
      return null;
    }
  }

  async cleanupOldMedicationLogs(userId, daysToKeep = 90) {
    try {
      const cutoffTime = (Date.now() / 1000) - (daysToKeep * 24 * 60 * 60);

      const logsQuery = query(
        collection(db, 'medicationLogs'),
        where('userId', '==', userId),
        where('timestamp', '<', cutoffTime)
      );

      const snapshot = await getDocs(logsQuery);
      const batch = writeBatch(db);
      let deleteCount = 0;

      snapshot.forEach(doc => {
        batch.delete(doc.ref);
        deleteCount++;
      });

      await batch.commit();
      console.log(`🧹 Cleaned up ${deleteCount} old medication logs`);
      return deleteCount;
    } catch (error) {
      console.error('Failed to cleanup old medication logs:', error);
      return 0;
    }
  }



  // ==================== NOTIFICATION LOG (PUSH NOTIFICATIONS) ====================

async saveNotificationLog(userId, notificationData) {
  try {
    const notifRef = doc(
      db, 
      'notificationLogs', 
      notificationData.id
    );

    const dataToSave = {
      userId,
      notificationId: notificationData.id,
      deviceId: notificationData.deviceId,
      deviceName: notificationData.deviceName || 'Unknown Device',
      timestamp: notificationData.timestamp,
      pushTime: notificationData.pushTime,
      logCount: notificationData.logCount || 0,
      taken: notificationData.taken || 0,
      dismissed: notificationData.dismissed || 0,
      snoozed: notificationData.snoozed || 0,
      medications: notificationData.medications || { taken: [], dismissed: [], snoozed: [] },
      read: notificationData.read || false,
      type: notificationData.type || 'log_push',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    await setDoc(notifRef, dataToSave, { merge: true });
    
    console.log(`✅ Saved notification log: ${notificationData.id}`);
    return true;
  } catch (error) {
    console.error('Failed to save notification log:', error);
    throw error;
  }
}

async saveMultipleNotificationLogs(userId, notifications) {
  try {
    const batch = writeBatch(db);
    let savedCount = 0;

    notifications.forEach(notification => {
      const notifRef = doc(db, 'notificationLogs', notification.id);

      batch.set(notifRef, {
        userId,
        notificationId: notification.id,
        deviceId: notification.deviceId,
        deviceName: notification.deviceName || 'Unknown Device',
        timestamp: notification.timestamp,
        pushTime: notification.pushTime,
        logCount: notification.logCount || 0,
        taken: notification.taken || 0,
        dismissed: notification.dismissed || 0,
        snoozed: notification.snoozed || 0,
        medications: notification.medications || { taken: [], dismissed: [], snoozed: [] },
        read: notification.read || false,
        type: notification.type || 'log_push',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });

      savedCount++;
    });

    await batch.commit();
    console.log(`✅ Saved ${savedCount} notification logs to Firestore`);
    return savedCount;
  } catch (error) {
    console.error('Failed to save multiple notification logs:', error);
    throw error;
  }
}

async getNotificationLogs(userId, limitCount = 100) {
  try {
    const logsQuery = query(
      collection(db, 'notificationLogs'),
      where('userId', '==', userId),
      limit(limitCount)
    );

    const snapshot = await getDocs(logsQuery);
    const notifications = [];

    snapshot.forEach(doc => {
      notifications.push({
        id: doc.id,
        ...doc.data()
      });
    });

    // Sort by timestamp (newest first)
    notifications.sort((a, b) => {
      const aTime = new Date(a.timestamp).getTime();
      const bTime = new Date(b.timestamp).getTime();
      return bTime - aTime;
    });

    console.log(`📥 Retrieved ${notifications.length} notification logs from Firestore`);
    return notifications;
  } catch (error) {
    console.error('Failed to get notification logs:', error);
    return [];
  }
}

async updateNotificationReadStatus(userId, notificationId, read = true) {
  try {
    const notifRef = doc(db, 'notificationLogs', notificationId);
    const notifDoc = await getDoc(notifRef);

    // Verify ownership
    if (notifDoc.exists() && notifDoc.data().userId === userId) {
      await updateDoc(notifRef, {
        read: read,
        updatedAt: serverTimestamp()
      });
      
      console.log(`✅ Updated notification read status: ${notificationId}`);
      return true;
    }

    return false;
  } catch (error) {
    console.error('Failed to update notification read status:', error);
    throw error;
  }
}

async deleteNotificationLog(userId, notificationId) {
  try {
    const notifRef = doc(db, 'notificationLogs', notificationId);
    const notifDoc = await getDoc(notifRef);

    // Verify ownership
    if (notifDoc.exists() && notifDoc.data().userId === userId) {
      await deleteDoc(notifRef);
      console.log(`✅ Deleted notification log: ${notificationId}`);
      return true;
    }

    console.warn('Notification not found or unauthorized');
    return false;
  } catch (error) {
    console.error('Failed to delete notification log:', error);
    throw error;
  }
}

async deleteAllNotificationLogs(userId) {
  try {
    const logsQuery = query(
      collection(db, 'notificationLogs'),
      where('userId', '==', userId)
    );

    const snapshot = await getDocs(logsQuery);
    const batch = writeBatch(db);
    let deleteCount = 0;

    snapshot.forEach(doc => {
      batch.delete(doc.ref);
      deleteCount++;
    });

    await batch.commit();
    console.log(`🗑️ Deleted ${deleteCount} notification logs from Firestore`);
    return deleteCount;
  } catch (error) {
    console.error('Failed to delete all notification logs:', error);
    throw error;
  }
}

async deleteNotificationsByCategory(userId, category) {
  try {
    const allLogs = await this.getNotificationLogs(userId, 1000);
    const batch = writeBatch(db);
    let deleteCount = 0;

    allLogs.forEach(notification => {
      let shouldDelete = false;

      switch (category) {
        case 'taken':
          shouldDelete = notification.taken > 0;
          break;
        case 'dismissed':
          shouldDelete = notification.dismissed > 0;
          break;
        case 'snoozed':
          shouldDelete = notification.snoozed > 0;
          break;
        case 'read':
          shouldDelete = notification.read === true;
          break;
        case 'latest':
          shouldDelete = notification.read === false;
          break;
      }

      if (shouldDelete) {
        const notifRef = doc(db, 'notificationLogs', notification.id);
        batch.delete(notifRef);
        deleteCount++;
      }
    });

    if (deleteCount > 0) {
      await batch.commit();
    }

    console.log(`🗑️ Deleted ${deleteCount} ${category} notifications from Firestore`);
    return deleteCount;
  } catch (error) {
    console.error('Failed to delete notifications by category:', error);
    throw error;
  }
}

async cleanupOldNotificationLogs(userId, daysToKeep = 30) {
  try {
    const cutoffTime = new Date();
    cutoffTime.setDate(cutoffTime.getDate() - daysToKeep);
    const cutoffTimestamp = cutoffTime.toISOString();

    const logsQuery = query(
      collection(db, 'notificationLogs'),
      where('userId', '==', userId)
    );

    const snapshot = await getDocs(logsQuery);
    const batch = writeBatch(db);
    let deleteCount = 0;

    snapshot.forEach(doc => {
      const data = doc.data();
      if (data.timestamp < cutoffTimestamp) {
        batch.delete(doc.ref);
        deleteCount++;
      }
    });

    if (deleteCount > 0) {
      await batch.commit();
    }

    console.log(`🧹 Cleaned up ${deleteCount} old notification logs`);
    return deleteCount;
  } catch (error) {
    console.error('Failed to cleanup old notification logs:', error);
    return 0;
  }
}


  // ==================== UTILITY FUNCTIONS ====================
  
  getCurrentDateKey() {
    const today = new Date();
    return today.toISOString().split('T')[0];
  }
  
  getWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${weekNo}`;
  }
  
  async cleanupOldDailyProgress(userId) {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - 30);
      const cutoffDateKey = cutoffDate.toISOString().split('T')[0];
      
      const progressQuery = query(
        collection(db, 'dailyProgress'),
        where('userId', '==', userId)
      );
      
      const snapshot = await getDocs(progressQuery);
      const batch = writeBatch(db);
      let deleteCount = 0;
      
      snapshot.forEach(doc => {
        const data = doc.data();
        if (data.date < cutoffDateKey) {
          batch.delete(doc.ref);
          deleteCount++;
        }
      });
      
      await batch.commit();
      console.log(`Cleaned up ${deleteCount} old progress entries`);
      return deleteCount;
    } catch (error) {
      console.error('Failed to cleanup old progress:', error);
      return 0;
    }
  }
}

export default new FirestoreDataService();