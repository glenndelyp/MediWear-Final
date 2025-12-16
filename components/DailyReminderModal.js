import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SETTINGS_KEY = "@app_settings";

const TravelReminderModals = ({ userId, visible = null, onClose = null }) => {
  const [showTravelModal, setShowTravelModal] = useState(false);
  const [showMedsModal, setShowMedsModal] = useState(false);

  // Auto-show logic (only if not manually controlled)
  useEffect(() => {
    if (visible === null && userId) {
      checkTravelModalStatus();
    }
  }, [userId, visible]);

  // Manual control override
  useEffect(() => {
    if (visible !== null) {
      setShowTravelModal(visible);
    }
  }, [visible]);

  const checkTravelModalStatus = async () => {
    try {
      // Check if travel reminder is enabled in settings
      const settingsString = await AsyncStorage.getItem(SETTINGS_KEY);
      if (settingsString) {
        const settings = JSON.parse(settingsString);
        if (settings.showTravelReminder === false) {
          console.log('Travel reminder is disabled in settings');
          return;
        }
      }

      const today = new Date().toISOString().split('T')[0];
      const lastShown = await AsyncStorage.getItem(`travel_modal_shown_${userId}`);
      
      // Show modal if not shown today
      if (lastShown !== today) {
        setShowTravelModal(true);
      }
    } catch (error) {
      console.error('Error checking travel modal status:', error);
    }
  };

  const handleTravelYes = async () => {
    setShowTravelModal(false);
    setShowMedsModal(true);
    
    // Save that modal was shown today
    try {
      const today = new Date().toISOString().split('T')[0];
      await AsyncStorage.setItem(`travel_modal_shown_${userId}`, today);
    } catch (error) {
      console.error('Error saving travel modal status:', error);
    }
    
    // Call external onClose if provided (manual mode)
    if (onClose) {
      onClose();
    }
  };

  const handleTravelNo = async () => {
    setShowTravelModal(false);
    
    // Save that modal was shown today
    try {
      const today = new Date().toISOString().split('T')[0];
      await AsyncStorage.setItem(`travel_modal_shown_${userId}`, today);
    } catch (error) {
      console.error('Error saving travel modal status:', error);
    }
    
    // Call external onClose if provided (manual mode)
    if (onClose) {
      onClose();
    }
  };

  const handleMedsClose = () => {
    setShowMedsModal(false);
  };

  return (
    <>
      {/* Travel Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={showTravelModal}
        onRequestClose={handleTravelNo}
      >
        <View style={styles.overlay}>
          <View style={styles.modalContainer}>
            {/* Icon */}
            <Image
              source={require("../assets/passenger.png")}
              style={styles.travelIcon}
              resizeMode="contain"
            />

            {/* Title */}
            <Text style={styles.title}>Are You Travelling?</Text>

            {/* Subtitle */}
            <Text style={styles.subtitle}>
              Let us help you prepare for your trip with important medication reminders.
            </Text>

            {/* Buttons */}
            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={[styles.button, styles.noButton]}
                onPress={handleTravelNo}
                activeOpacity={0.7}
              >
                <Text style={styles.noButtonText}>No</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.button, styles.yesButton]}
                onPress={handleTravelYes}
                activeOpacity={0.7}
              >
                <Text style={styles.yesButtonText}>Yes, I am</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Medication Checklist Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={showMedsModal}
        onRequestClose={handleMedsClose}
      >
        <View style={styles.overlay}>
          <View style={styles.modalContainer}>
            {/* Close button */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={handleMedsClose}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={24} color="#999" />
            </TouchableOpacity>

            {/* Icon */}
            <View style={[styles.iconContainer, styles.orangeIcon]}>
              <Image
                source={require("../assets/meds.png")}
                style={styles.travelIcon}
                resizeMode="contain"
              />
            </View>

            {/* Title */}
            <Text style={styles.title}>Don't Forget Your Meds!</Text>

            {/* Checklist */}
            <View style={styles.checklistContainer}>
              <View style={styles.checklistHeader}>
                <Image
                  source={require("../assets/checklist.png")}
                  style={styles.checklistIcon}
                  resizeMode="contain"
                />
                <Text style={styles.checklistTitle}>Travel Checklist</Text>
              </View>

              <View style={styles.checklistItem}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.checklistText}>
                  Pack <Text style={styles.bold}>extra medication</Text> for your entire trip plus a few extra days
                </Text>
              </View>

              <View style={styles.checklistItem}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.checklistText}>
                  Keep medications in their <Text style={styles.bold}>original containers</Text>
                </Text>
              </View>

              <View style={styles.checklistItem}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.checklistText}>
                  Carry them in your <Text style={styles.bold}>carry-on bag</Text>
                </Text>
              </View>

              <View style={styles.checklistHeader}>
                <Image
                  source={require("../assets/checklist.png")}
                  style={styles.checklistIcon}
                  resizeMode="contain"
                />
              <Text style={styles.checklistTitle}>Device Reminder</Text>
            </View>
              <View style={styles.checklistItem}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.checklistText}>
                  Check your <Text style={styles.bold}>watch device storage</Text> each morning
                </Text>
              </View>

              <View style={styles.checklistItem}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.checklistText}>
                  Remember to <Text style={styles.bold}>charge your watch</Text> every evening
                </Text>
              </View>
            </View>

            {/* Button */}
            <TouchableOpacity
              style={styles.gotItButton}
              onPress={handleMedsClose}
              activeOpacity={0.7}
            >
              <Text style={styles.gotItButtonText}>Got It, Thanks!</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(41, 33, 64, 0.37)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContainer: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 32,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 10,
    },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  travelIcon: {
    width: 80,
    height: 80,
    marginBottom: 1,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#9D4EDD',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  orangeIcon: {
    backgroundColor: '#F97316',
  },
  checklistIcon: {
    width: 24,
    height: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 24,
    paddingHorizontal: 8,
  },
  buttonRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
  },
  button: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  noButton: {
    backgroundColor: '#F3F4F6',
  },
  noButtonText: {
    color: '#4B5563',
    fontSize: 16,
    fontWeight: '600',
  },
  yesButton: {
    backgroundColor: '#9D4EDD',
  },
  yesButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  checklistContainer: {
    width: '100%',
    backgroundColor: '#FFF7ED',
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    borderLeftWidth: 4,
    borderLeftColor: '#F97316',
  },
  checklistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  checklistTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#EA580C',
    marginLeft: 8,
  },
  checklistItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  bullet: {
    fontSize: 20,
    color: '#F97316',
    marginRight: 8,
    marginTop: -2,
  },
  checklistText: {
    flex: 1,
    fontSize: 15,
    color: '#374151',
    lineHeight: 22,
  },
  bold: {
    fontWeight: '700',
    color: '#1F2937',
  },
  gotItButton: {
    width: '100%',
    backgroundColor: '#9D4EDD',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  gotItButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
});

export default TravelReminderModals;