// services/AdherenceCalculator.js
// Helper functions to calculate adherence from medication logs

/**
 * Calculate adherence metrics from medication logs
 * @param {Array} logs - Array of medication log objects with timestamp, action, etc.
 * @returns {Object} Adherence metrics including daily, weekly, and overall stats
 */
export const calculateAdherence = (logs) => {
  if (!logs || logs.length === 0) {
    return {
      overall: 0,
      weekly: 0,
      daily: 0,
      today: { taken: 0, missed: 0, snoozed: 0, dismissed: 0 },
      thisWeek: { taken: 0, missed: 0, snoozed: 0, dismissed: 0 },
      allTime: { taken: 0, missed: 0, snoozed: 0, dismissed: 0 },
      streak: 0,
      dailyBreakdown: []
    };
  }

  // Filter only alarm logs (not storage or sync logs)
  const alarmLogs = logs.filter(log => 
    log.logType === 'alarm' || !log.logType
  );

  // Get current date boundaries
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
  const weekStart = getWeekStart(now).getTime() / 1000;

  // Initialize counters
  const today = { taken: 0, missed: 0, snoozed: 0, dismissed: 0 };
  const thisWeek = { taken: 0, missed: 0, snoozed: 0, dismissed: 0 };
  const allTime = { taken: 0, missed: 0, snoozed: 0, dismissed: 0 };

  // Group logs by day for daily breakdown
  const logsByDay = {};

  alarmLogs.forEach(log => {
    // Get timestamp (could be in seconds or milliseconds)
    let timestamp = log.timestamp || log.savedAt;
    
    // Convert to seconds if in milliseconds
    if (timestamp > 10000000000) {
      timestamp = timestamp / 1000;
    }

    const action = (log.action || '').toLowerCase();
    const dayKey = getDayKey(timestamp);

    // Initialize day if not exists
    if (!logsByDay[dayKey]) {
      logsByDay[dayKey] = { taken: 0, missed: 0, snoozed: 0, dismissed: 0, date: timestamp };
    }

    // Count by action type
    if (action === 'taken') {
      allTime.taken++;
      logsByDay[dayKey].taken++;
      if (timestamp >= todayStart) today.taken++;
      if (timestamp >= weekStart) thisWeek.taken++;
    } else if (action === 'dismissed' || action === 'missed') {
      allTime.missed++;
      logsByDay[dayKey].missed++;
      if (timestamp >= todayStart) today.missed++;
      if (timestamp >= weekStart) thisWeek.missed++;
    } else if (action === 'snoozed' || action === 'auto-snoozed') {
      allTime.snoozed++;
      logsByDay[dayKey].snoozed++;
      if (timestamp >= todayStart) today.snoozed++;
      if (timestamp >= weekStart) thisWeek.snoozed++;
    } else if (action === 'dismissed') {
      allTime.dismissed++;
      logsByDay[dayKey].dismissed++;
      if (timestamp >= todayStart) today.dismissed++;
      if (timestamp >= weekStart) thisWeek.dismissed++;
    }
  });

  // Calculate adherence percentages
  const dailyTotal = today.taken + today.missed + today.snoozed + today.dismissed;
  const weeklyTotal = thisWeek.taken + thisWeek.missed + thisWeek.snoozed + thisWeek.dismissed;
  const overallTotal = allTime.taken + allTime.missed + allTime.snoozed + allTime.dismissed;

  const dailyAdherence = dailyTotal > 0 ? Math.round((today.taken / dailyTotal) * 100) : 0;
  const weeklyAdherence = weeklyTotal > 0 ? Math.round((thisWeek.taken / weeklyTotal) * 100) : 0;
  const overallAdherence = overallTotal > 0 ? Math.round((allTime.taken / overallTotal) * 100) : 0;

  // Calculate streak (consecutive days with >0 taken medications)
  const streak = calculateStreak(logsByDay);

  // Convert daily breakdown to array and sort by date
  const dailyBreakdown = Object.entries(logsByDay)
    .map(([dayKey, data]) => ({
      date: dayKey,
      timestamp: data.date,
      ...data,
      adherence: data.taken + data.missed + data.snoozed + data.dismissed > 0
        ? Math.round((data.taken / (data.taken + data.missed + data.snoozed + data.dismissed)) * 100)
        : 0
    }))
    .sort((a, b) => b.timestamp - a.timestamp);

  return {
    overall: overallAdherence,
    weekly: weeklyAdherence,
    daily: dailyAdherence,
    today,
    thisWeek,
    allTime,
    streak,
    dailyBreakdown,
    totalLogs: alarmLogs.length
  };
};

/**
 * Get the start of the current week (Sunday)
 */
const getWeekStart = (date) => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day;
  return new Date(d.setDate(diff));
};

/**
 * Get a unique key for a day (YYYY-MM-DD format)
 */
const getDayKey = (timestamp) => {
  const date = new Date(timestamp * 1000);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Calculate current streak of days with medication taken
 */
const calculateStreak = (logsByDay) => {
  const sortedDays = Object.entries(logsByDay)
    .sort((a, b) => b[1].date - a[1].date);

  let streak = 0;
  const today = getDayKey(Date.now() / 1000);

  for (const [dayKey, data] of sortedDays) {
    if (data.taken > 0) {
      streak++;
    } else if (dayKey !== today) {
      // Only break streak if it's not today (user might still take meds today)
      break;
    }
  }

  return streak;
};

/**
 * Get adherence for a specific date range
 */
export const getAdherenceForRange = (logs, startDate, endDate) => {
  const startTimestamp = startDate.getTime() / 1000;
  const endTimestamp = endDate.getTime() / 1000;

  const filteredLogs = logs.filter(log => {
    let timestamp = log.timestamp || log.savedAt;
    if (timestamp > 10000000000) timestamp = timestamp / 1000;
    return timestamp >= startTimestamp && timestamp <= endTimestamp;
  });

  return calculateAdherence(filteredLogs);
};

/**
 * Get weekly adherence breakdown for the last N weeks
 */
export const getWeeklyBreakdown = (logs, weeksCount = 4) => {
  const weeks = [];
  const now = new Date();

  for (let i = 0; i < weeksCount; i++) {
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - (now.getDay() + (i * 7)));
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const weekData = getAdherenceForRange(logs, weekStart, weekEnd);
    
    weeks.push({
      weekNumber: i + 1,
      startDate: weekStart,
      endDate: weekEnd,
      adherence: weekData.overall,
      ...weekData.allTime
    });
  }

  return weeks.reverse(); // Show oldest to newest
};

export default {
  calculateAdherence,
  getAdherenceForRange,
  getWeeklyBreakdown
};