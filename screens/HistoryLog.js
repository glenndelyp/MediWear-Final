import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Platform,
  TouchableOpacity,
  Animated,
  PanResponder,
  Alert,
  Image,
} from "react-native";
import { AntDesign, MaterialIcons } from "@expo/vector-icons";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from '../services/firebaseConfig';
import { 
  collection, 
  query, 
  where, 
  onSnapshot,
  orderBy,
  deleteDoc,
  doc 
} from 'firebase/firestore';

export default function HistoryLog() {
  const [history, setHistory] = useState([]);
  const [userId, setUserId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedCards, setExpandedCards] = useState({});
  const auth = getAuth();

  // Swipeable Card Component
  const SwipeableCard = ({ scheduleId, onDelete, children }) => {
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
        onDelete(scheduleId);
      });
    };

    return (
      <View style={styles.swipeContainer}>
        <View style={styles.deleteButtonContainer}>
          <TouchableOpacity
            style={styles.deleteButton}
            onPress={handleDelete}
          >
            <MaterialIcons name="delete" size={24} color="#FFFFFF" />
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

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserId(user.uid);
      } else {
        setUserId(null);
        setHistory([]);
      }
      setIsLoading(false);
    });

    return unsubscribe;
  }, []);

  const getFormattedDate = (timestamp) => {
    const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    const options = {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    };
    return date.toLocaleDateString('en-US', options);
  };

  const getFormattedTime = (timestamp) => {
    const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    const options = {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    };
    return date.toLocaleTimeString('en-US', options);
  };

  const getRelativeDate = (timestamp) => {
    const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    today.setHours(0, 0, 0, 0);
    yesterday.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    
    if (date.getTime() === today.getTime()) return 'Today';
    if (date.getTime() === yesterday.getTime()) return 'Yesterday';
    
    const daysAgo = Math.floor((today - date) / (1000 * 60 * 60 * 24));
    if (daysAgo < 7) return `${daysAgo} days ago`;
    if (daysAgo < 30) return `${Math.floor(daysAgo / 7)} weeks ago`;
    return `${Math.floor(daysAgo / 30)} months ago`;
  };

  const getAlertTypeIcon = (alertType) => {
    switch (alertType) {
      case 'phone':
        return { name: 'smartphone', color: '#3B82F6' };
      case 'watch':
        return { name: 'watch', color: '#8B5CF6' };
      case 'both':
        return { name: 'devices', color: '#10B981' };
      default:
        return { name: 'notifications', color: '#6B7280' };
    }
  };

  const loadHistory = (uid) => {
    if (!uid) {
      setHistory([]);
      setIsLoading(false);
      return () => {};
    }

    try {
      const historyQuery = query(
        collection(db, "medications"),
        where("userId", "==", uid),
        orderBy("createdAt", "desc")
      );

      const unsubscribe = onSnapshot(historyQuery, (snapshot) => {
        const fetchedHistory = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        }));
        
        setHistory(fetchedHistory);
        setIsLoading(false);
      }, (error) => {
        console.error("Failed to load history:", error);
        setIsLoading(false);
      });

      return unsubscribe;
    } catch (error) {
      console.error('Failed to load history:', error);
      setIsLoading(false);
      return () => {};
    }
  };

  useEffect(() => {
    if (userId) {
      const unsubscribe = loadHistory(userId);
      return () => {
        if (unsubscribe) unsubscribe();
      };
    }
  }, [userId]);

  const toggleCard = (id) => {
    setExpandedCards(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const groupHistoryByDate = (historyData) => {
    const groups = {
      today: [],
      yesterday: [],
      thisWeek: [],
      thisMonth: [],
      older: []
    };

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);
    
    const monthAgo = new Date(today);
    monthAgo.setMonth(monthAgo.getMonth() - 1);

    historyData.forEach(item => {
      const itemDate = item.createdAt?.toDate ? item.createdAt.toDate() : new Date(item.createdAt);
      itemDate.setHours(0, 0, 0, 0);
      
      if (itemDate.getTime() === today.getTime()) {
        groups.today.push(item);
      } else if (itemDate.getTime() === yesterday.getTime()) {
        groups.yesterday.push(item);
      } else if (itemDate >= weekAgo) {
        groups.thisWeek.push(item);
      } else if (itemDate >= monthAgo) {
        groups.thisMonth.push(item);
      } else {
        groups.older.push(item);
      }
    });

    return groups;
  };


  const handleDeleteAll = async () => {
  const user = auth.currentUser;
  if (!user) return;

  Alert.alert(
    "Delete All",
    "Delete all medication schedules?",
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const historyQuery = query(
              collection(db, "medications"),
              where("userId", "==", user.uid)
            );

            // delete all documents
            onSnapshot(historyQuery, (snapshot) => {
              snapshot.docs.forEach(async (docItem) => {
                await deleteDoc(doc(db, "medications", docItem.id));
              });
            });

            Alert.alert("Success", "All history deleted!");
          } catch (error) {
            console.error(error);
            Alert.alert("Error", "Failed to delete history");
          }
        }
      }
    ]
  );
};


const handleDeleteSchedule = async (scheduleId) => {
  try {
    await deleteDoc(doc(db, "medications", scheduleId));
    setHistory((prev) => prev.filter((item) => item.id !== scheduleId));
  } catch (error) {
    console.error("Error deleting schedule:", error);
    Alert.alert("Error", "Failed to delete schedule.");
  }
};


  const renderHistoryItem = (item) => {
    const isExpanded = expandedCards[item.id];
    const alertIcon = getAlertTypeIcon(item.alertSettings?.alertType);
    const isEdited = item.updatedAt && item.createdAt && 
                     item.updatedAt.toDate().getTime() !== item.createdAt.toDate().getTime();

    return (
      <SwipeableCard
        key={item.id}
        scheduleId={item.id}
        onDelete={handleDeleteSchedule}
      >
        <TouchableOpacity 
          style={styles.historyCard}
          onPress={() => toggleCard(item.id)}
          activeOpacity={0.7}
        >
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLeft}>
              <MaterialIcons name="medical-services" size={24} color="#9D4EDD" />
              <View style={styles.headerTextContainer}>
                <Text style={styles.medicineName}>{item.name}</Text>
                <Text style={styles.timestamp}>
                  {getRelativeDate(item.createdAt)}
                </Text>
              </View>
            </View>
            <AntDesign 
              name={isExpanded ? "up" : "down"} 
              size={20} 
              color="#6B7280" 
            />
          </View>

          <View style={styles.quickInfo}>
            <View style={styles.quickInfoItem}>
              <Text style={styles.quickInfoLabel}>Dosage</Text>
              <Text style={styles.quickInfoValue}>{item.dosage}</Text>
            </View>
            <View style={styles.quickInfoItem}>
              <Text style={styles.quickInfoLabel}>Frequency</Text>
              <Text style={styles.quickInfoValue}>{item.frequency}</Text>
            </View>
          </View>

          {isExpanded && (
            <View style={styles.expandedContent}>
              <View style={styles.divider} />
              
              {/* Full Timestamp */}
              <View style={styles.detailRow}>
                <MaterialIcons name="access-time" size={18} color="#6B7280" />
                <Text style={styles.detailLabel}>Added on:</Text>
                <Text style={styles.detailValue}>
                  {getFormattedDate(item.createdAt)} at {getFormattedTime(item.createdAt)}
                </Text>
              </View>

              {isEdited && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="edit" size={18} color="#6B7280" />
                  <Text style={styles.detailLabel}>Last updated:</Text>
                  <Text style={styles.detailValue}>
                    {getFormattedDate(item.updatedAt)} at {getFormattedTime(item.updatedAt)}
                  </Text>
                </View>
              )}

              {/* Alert Settings */}
              <View style={styles.detailRow}>
                <MaterialIcons name={alertIcon.name} size={18} color={alertIcon.color} />
                <Text style={styles.detailLabel}>Alert Type:</Text>
                <View style={[styles.alertTypeBadge, { backgroundColor: `${alertIcon.color}20` }]}>
                  <Text style={[styles.alertTypeText, { color: alertIcon.color }]}>
                    {item.alertSettings?.alertType === 'phone' ? 'Phone Only' :
                     item.alertSettings?.alertType === 'watch' ? 'Watch Only' :
                     item.alertSettings?.alertType === 'both' ? 'Both Devices' :
                     'Not Set'}
                  </Text>
                </View>
              </View>

              {/* Reminder Times */}
              {item.reminderTimes && item.reminderTimes.length > 0 && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="alarm" size={18} color="#6B7280" />
                  <Text style={styles.detailLabel}>Reminders:</Text>
                  <View style={styles.reminderTimesContainer}>
                    {item.reminderTimes.map((time, index) => (
                      <View key={index} style={styles.reminderTimeBadge}>
                        <Text style={styles.reminderTimeText}>{time}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Additional Settings */}
              {item.alertSettings?.earlyReminder && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="notifications-active" size={18} color="#F59E0B" />
                  <Text style={styles.detailLabel}>Early Reminder:</Text>
                  <Text style={styles.detailValue}>5 minutes before</Text>
                </View>
              )}

              {item.alertSettings?.waitOption && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="snooze" size={18} color="#8B5CF6" />
                  <Text style={styles.detailLabel}>Wait Option:</Text>
                  <Text style={styles.detailValue}>Enabled (10 min)</Text>
                </View>
              )}

              {/* Days of Week */}
              {item.days && item.days !== 'Daily' && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="event" size={18} color="#6B7280" />
                  <Text style={styles.detailLabel}>Days:</Text>
                  <Text style={styles.detailValue}>{item.days}</Text>
                </View>
              )}

              {/* Inventory */}
              {item.currentQuantity !== undefined && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="inventory" size={18} color="#6B7280" />
                  <Text style={styles.detailLabel}>Inventory:</Text>
                  <Text style={[
                    styles.detailValue,
                    item.currentQuantity <= (item.refillReminder || 3) && styles.lowInventory
                  ]}>
                    {item.currentQuantity} pills
                  </Text>
                </View>
              )}

              {/* Take with food */}
              {item.takeWithFood && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="restaurant" size={18} color="#10B981" />
                  <Text style={styles.detailLabel}>Note:</Text>
                  <Text style={styles.detailValue}>Take with food</Text>
                </View>
              )}

              {/* Date Range */}
              {(item.startDate || item.endDate) && (
                <View style={styles.detailRow}>
                  <MaterialIcons name="date-range" size={18} color="#6B7280" />
                  <Text style={styles.detailLabel}>Duration:</Text>
                  <Text style={styles.detailValue}>
                    {item.startDate && `From ${new Date(item.startDate).toLocaleDateString()}`}
                    {item.endDate && ` to ${new Date(item.endDate).toLocaleDateString()}`}
                  </Text>
                </View>
              )}
            </View>
          )}
        </TouchableOpacity>
      </SwipeableCard>
    );
  };




  const renderSection = (title, items) => {
    if (items.length === 0) return null;

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {items.map(item => renderHistoryItem(item))}
      </View>
    );
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <MaterialIcons name="hourglass-empty" size={48} color="#9D4EDD" />
          <Text style={styles.loadingText}>Loading history...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!userId) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Medication History</Text>
          <Text style={styles.headerSubtitle}>
            Complete log of your medication schedules
          </Text>
        </View>
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Text style={styles.emptyIconText}>🔒</Text>
          </View>
          <Text style={styles.emptyTitle}>Please log in</Text>
          <Text style={styles.emptySubtitle}>
            Log in to view your medication history.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const groupedHistory = groupHistoryByDate(history);

            return (
              <SafeAreaView style={styles.container}>
          <View style={styles.header}>
  <Text style={styles.headerTitle}>Medication History</Text>

  <TouchableOpacity
    style={styles.deleteAllButton}
    onPress={handleDeleteAll}
  >
    <MaterialIcons name="delete" size={20} color="#fff" />
    <Text style={styles.deleteAllText}>Delete All</Text>
  </TouchableOpacity>
</View>



      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {history.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Text style={styles.emptyIconText}>📋</Text>
            </View>
            <Text style={styles.emptyTitle}>No history yet</Text>
            <Text style={styles.emptySubtitle}>
              Add your first medication to see it appear here.
            </Text>
          </View>
        ) : (
          <>
            {renderSection("Today", groupedHistory.today)}
            {renderSection("Yesterday", groupedHistory.yesterday)}
            {renderSection("This Week", groupedHistory.thisWeek)}
            {renderSection("This Month", groupedHistory.thisMonth)}
            {renderSection("Older", groupedHistory.older)}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
    color: '#6B7280',
    marginTop: 12,
  },
header: {
  width: "100%",
  paddingHorizontal: 20,
  paddingTop: 10,
  paddingBottom: 15,
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  backgroundColor: "#fff",
},

deleteAllButton: {
  flexDirection: "row",
  alignItems: "center",
  backgroundColor: "#EF4444",
  paddingHorizontal: 12,
  paddingVertical: 6,
  borderRadius: 8,
},

deleteAllText: {
  color: "#fff",
  fontSize: 14,
  marginLeft: 5,
  fontWeight: "600",
},


headerTitle: {
  fontSize: 26,
  fontWeight: '900',
  color: '#000',
},

deleteAllButton: {
  backgroundColor: '#EF4444',
  paddingVertical: 6,
  paddingHorizontal: 12,
  borderRadius: 8,
},

deleteAllText: {
  fontSize: 14,
  fontWeight: '700',
  color: '#fff',
},

  headerSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
  },
  statsContainer: {
    flexDirection: 'row',
    marginTop: 16,
    gap: 12,
  },
  statItem: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#9D4EDD',
  },
  statLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  deleteAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 12,
    gap: 6,
    alignSelf: 'flex-start',
  },
  deleteAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#EF4444',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 100,
  },
  section: {
    marginTop: 20,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 12,
    paddingLeft: 4,
  },
  swipeContainer: {
    position: 'relative',
    marginBottom: 12,
  },
  deleteButtonContainer: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 80,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#EF4444',
    borderRadius: 16,
  },
  deleteButton: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  swipeableCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
  },
  historyCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerTextContainer: {
    marginLeft: 12,
    flex: 1,
  },
  medicineName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
  },
  timestamp: {
    fontSize: 13,
    color: '#9D4EDD',
    marginTop: 2,
    fontWeight: '500',
  },
  quickInfo: {
    flexDirection: 'row',
    gap: 12,
  },
  quickInfoItem: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    padding: 12,
    borderRadius: 10,
  },
  quickInfoLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 4,
  },
  quickInfoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  expandedContent: {
    marginTop: 12,
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
    gap: 8,
  },
  detailLabel: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '500',
    minWidth: 100,
  },
  detailValue: {
    fontSize: 14,
    color: '#1E293B',
    flex: 1,
  },
  lowInventory: {
    color: '#EF4444',
    fontWeight: '600',
  },
  alertTypeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  alertTypeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  reminderTimesContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  reminderTimeBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  reminderTimeText: {
    fontSize: 13,
    color: '#4F46E5',
    fontWeight: '500',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    marginTop: 80,
  },
  emptyIcon: {
    marginBottom: 16,
  },
  emptyIconText: {
    fontSize: 64,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
  },
});