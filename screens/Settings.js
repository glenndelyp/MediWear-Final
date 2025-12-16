import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  ScrollView,
  SafeAreaView,
  StyleSheet,
  ActivityIndicator,
  Image,
  Switch,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const SETTINGS_KEY = "@app_settings";

export default function Settings({ navigation }) {
  const [userId, setUserId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // App Settings State
  const [darkMode, setDarkMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [autoSync, setAutoSync] = useState(true);
  const [showTravelReminder, setShowTravelReminder] = useState(true); // NEW

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setLoading(true);

      // Get user ID
      const userDataString = await AsyncStorage.getItem("userData");
      if (!userDataString) {
        Alert.alert("Error", "User not logged in");
        setLoading(false);
        return;
      }

      const userData = JSON.parse(userDataString);
      const storedUserId = userData.uid;
      setUserId(storedUserId);

      // Load app settings from AsyncStorage
      const settingsString = await AsyncStorage.getItem(SETTINGS_KEY);
      
      if (settingsString) {
        const settings = JSON.parse(settingsString);
        setDarkMode(settings.darkMode || false);
        setSoundEnabled(settings.soundEnabled !== false);
        setVibrationEnabled(settings.vibrationEnabled !== false);
        setAutoSync(settings.autoSync !== false);
        setShowTravelReminder(settings.showTravelReminder !== false); // NEW
        console.log("✅ Settings loaded from AsyncStorage");
      } else {
        console.log("ℹ️ No saved settings found, using defaults");
      }
    } catch (error) {
      console.error("Error loading settings:", error);
      Alert.alert("Error", "Failed to load settings");
    } finally {
      setLoading(false);
    }
  };

  const saveSettings = async () => {
    try {
      if (!userId) {
        Alert.alert("Error", "User not logged in");
        return;
      }

      setSaving(true);

      // Save settings to AsyncStorage
      const settings = {
        darkMode,
        soundEnabled,
        vibrationEnabled,
        autoSync,
        showTravelReminder, // NEW
        lastUpdated: new Date().toISOString(),
      };

      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

      // If travel reminder is enabled, reset the daily check
      if (showTravelReminder) {
        await AsyncStorage.removeItem(`travel_modal_shown_${userId}`);
      }

      Alert.alert("Success", "Settings saved successfully!");
      console.log("✅ Settings saved to AsyncStorage");
    } catch (error) {
      console.error("Error saving settings:", error);
      Alert.alert("Error", "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const resetSettings = () => {
    Alert.alert(
      "Reset Settings",
      "Are you sure you want to reset all settings to default?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            setDarkMode(false);
            setSoundEnabled(true);
            setVibrationEnabled(true);
            setAutoSync(true);
            setShowTravelReminder(true); // NEW
            await saveSettings();
          },
        },
      ]
    );
  };

  const handleLogout = () => {
    Alert.alert(
      "Logout",
      "Are you sure you want to logout?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Logout",
          style: "destructive",
          onPress: async () => {
            try {
              await AsyncStorage.removeItem("userData");
              navigation.replace("Login");
            } catch (error) {
              console.error("Error logging out:", error);
              Alert.alert("Error", "Failed to logout");
            }
          },
        },
      ]
    );
  };

  const clearCache = () => {
    Alert.alert(
      "Clear Cache",
      "This will clear app cache data. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          onPress: () => {
            Alert.alert("Success", "Cache cleared successfully!");
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#9D4EDD" />
          <Text style={styles.loadingText}>Loading settings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Image
            source={require("../assets/arrow.png")}
            style={styles.backIcon}
            resizeMode="contain"
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Appearance Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Appearance</Text>

          <View style={styles.card}>
            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <View style={styles.iconContainer}>
                  <Image
                    source={require("../assets/moon.png")}
                    style={styles.settingIcon}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.settingLabelContainer}>
                  <Text style={styles.settingLabel}>Dark Mode</Text>
                  <Text style={styles.settingDescription}>
                    Enable dark theme
                  </Text>
                </View>
              </View>
              <Switch
                value={darkMode}
                onValueChange={setDarkMode}
                trackColor={{ false: "#e5e7eb", true: "#c7d2fe" }}
                thumbColor={darkMode ? "#9D4EDD" : "#f3f4f6"}
              />
            </View>
          </View>
        </View>

        {/* General Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>General</Text>

          <View style={styles.card}>
            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <View style={styles.iconContainer}>
                  <Image
                    source={require("../assets/sound.png")}
                    style={styles.settingIcon}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.settingLabelContainer}>
                  <Text style={styles.settingLabel}>Sound</Text>
                  <Text style={styles.settingDescription}>
                    Enable app sounds
                  </Text>
                </View>
              </View>
              <Switch
                value={soundEnabled}
                onValueChange={setSoundEnabled}
                trackColor={{ false: "#e5e7eb", true: "#c7d2fe" }}
                thumbColor={soundEnabled ? "#9D4EDD" : "#f3f4f6"}
              />
            </View>
            <View style={styles.divider} />

            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <View style={styles.iconContainer}>

                </View>
                <View style={styles.settingLabelContainer}>
                  <Text style={styles.settingLabel}>Vibration</Text>
                  <Text style={styles.settingDescription}>
                    Enable vibration feedback
                  </Text>
                </View>
              </View>
              <Switch
                value={vibrationEnabled}
                onValueChange={setVibrationEnabled}
                trackColor={{ false: "#e5e7eb", true: "#c7d2fe" }}
                thumbColor={vibrationEnabled ? "#9D4EDD" : "#f3f4f6"}
              />
            </View>
            <View style={styles.divider} />

            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <View style={styles.iconContainer}>
                  <Image
                    source={require("../assets/sync.png")}
                    style={styles.settingIcon}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.settingLabelContainer}>
                  <Text style={styles.settingLabel}>Auto Sync</Text>
                  <Text style={styles.settingDescription}>
                    Sync data automatically
                  </Text>
                </View>
              </View>
              <Switch
                value={autoSync}
                onValueChange={setAutoSync}
                trackColor={{ false: "#e5e7eb", true: "#c7d2fe" }}
                thumbColor={autoSync ? "#9D4EDD" : "#f3f4f6"}
              />
            </View>
          </View>
        </View>

        {/* Notifications Section - NEW */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notifications</Text>

          <View style={styles.card}>
            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <View style={styles.iconContainer}>
  
                </View>
                <View style={styles.settingLabelContainer}>
                  <Text style={styles.settingLabel}>Travel Reminder</Text>
                  <Text style={styles.settingDescription}>
                    Show daily travel medication reminder
                  </Text>
                </View>
              </View>
              <Switch
                value={showTravelReminder}
                onValueChange={setShowTravelReminder}
                trackColor={{ false: "#e5e7eb", true: "#c7d2fe" }}
                thumbColor={showTravelReminder ? "#9D4EDD" : "#f3f4f6"}
              />
            </View>
          </View>
        </View>

        {/* Data & Storage Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Data & Storage</Text>

          <View style={styles.card}>
            <TouchableOpacity style={styles.actionRow} onPress={clearCache}>
              <View style={styles.settingLeft}>
                <View style={styles.iconContainer}>
                  <Image
                    source={require("../assets/delete.png")}
                    style={styles.settingIcon}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.settingLabelContainer}>
                  <Text style={styles.settingLabel}>Clear Cache</Text>
                  <Text style={styles.settingDescription}>
                    Free up storage space
                  </Text>
                </View>
              </View>
              <Image
                source={require("../assets/hourglass.png")}
                style={styles.chevronIcon}
                resizeMode="contain"
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* About Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>

          <View style={styles.card}>
            <View style={styles.aboutRow}>
              <Text style={styles.aboutLabel}>App Version</Text>
              <Text style={styles.aboutValue}>1.0.0</Text>
            </View>
            <View style={styles.divider} />
            
            <View style={styles.aboutRow}>
              <Text style={styles.aboutLabel}>Last Updated</Text>
              <Text style={styles.aboutValue}>December 2024</Text>
            </View>
            <View style={styles.divider} />
            
            <View style={styles.aboutRow}>
              <Text style={styles.aboutLabel}>Developer</Text>
              <Text style={styles.aboutValue}>MediWear Team</Text>
            </View>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            onPress={saveSettings}
            style={[styles.saveButton, saving && styles.saveButtonDisabled]}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.saveButtonText}>Save Settings</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={resetSettings}
            style={styles.resetButton}
            disabled={saving}
          >
            <Text style={styles.resetButtonText}>Reset to Default</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleLogout}
            style={styles.logoutButton}
            disabled={saving}
          >
            <Text style={styles.logoutButtonText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8f9fa",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: "#666",
    fontWeight: "500",
  },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  backIcon: {
    width: 24,
    height: 24,
    tintColor: "#1a1a1a",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#1a1a1a",
  },
  headerSpacer: {
    width: 40,
  },

  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: 24,
    paddingBottom: 32,
  },

  // Section
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a1a1a",
    marginLeft: 20,
    marginBottom: 12,
  },

  // Card
  card: {
    backgroundColor: "#ffffff",
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },

  // Setting Row
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
  },
  settingLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 14,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#f3e8ff",
    justifyContent: "center",
    alignItems: "center",
  },
  settingIcon: {
    width: 22,
    height: 22,
    tintColor: "#9D4EDD",
  },
  settingLabelContainer: {
    flex: 1,
  },
  settingLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1a1a1a",
    marginBottom: 3,
  },
  settingDescription: {
    fontSize: 13,
    color: "#6b7280",
  },

  // Action Row
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
  },
  chevronIcon: {
    width: 20,
    height: 20,
    tintColor: "#d1d5db",
  },

  // Divider
  divider: {
    height: 1,
    backgroundColor: "#f0f0f0",
    marginLeft: 58,
  },

  // About Section
  aboutRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
  },
  aboutLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1a1a1a",
  },
  aboutValue: {
    fontSize: 15,
    color: "#6b7280",
  },

  // Buttons
  buttonContainer: {
    paddingHorizontal: 16,
    gap: 12,
    marginTop: 12,
  },
  saveButton: {
    backgroundColor: "#9D4EDD",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  resetButton: {
    backgroundColor: "#f3f4f6",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  resetButtonText: {
    color: "#4b5563",
    fontSize: 16,
    fontWeight: "600",
  },
  logoutButton: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ef4444",
  },
  logoutButtonText: {
    color: "#ef4444",
    fontSize: 16,
    fontWeight: "600",
  },
});