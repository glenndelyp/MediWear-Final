import React, { useState, useEffect } from "react";
import { 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  Alert, 
  ScrollView,
  SafeAreaView,
  StyleSheet,
  ActivityIndicator,
  Image,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { db, auth } from '../services/firebaseConfig';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';

export default function Profile({ navigation }) {
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState(null);

  useEffect(() => {
    loadUserProfile();
  }, []);

  const loadUserProfile = async () => {
    try {
      setLoading(true);
      
      const userDataString = await AsyncStorage.getItem("userData");
      
      if (!userDataString) {
        console.error("No user data found");
        Alert.alert("Error", "User not logged in");
        setLoading(false);
        return;
      }
      
      const userData = JSON.parse(userDataString);
      const storedUserId = userData.uid;
      
      if (!storedUserId) {
        console.error("No user ID found in userData");
        Alert.alert("Error", "User ID missing. Please log in again.");
        setLoading(false);
        return;
      }
      
      setUserId(storedUserId);
      
      const userDocRef = doc(db, 'users', storedUserId);
      const userDoc = await getDoc(userDocRef);
      
      if (userDoc.exists()) {
        const firestoreData = userDoc.data();
        console.log("✅ Profile loaded from Firestore");
        setName(firestoreData.name || "");
        setAge(firestoreData.age || "");
        setEmail(firestoreData.email || "");
        setPhone(firestoreData.phone || "");
        setAddress(firestoreData.address || "");
      } else {
        console.log("📦 Loading profile from AsyncStorage...");
        setName(userData.name || "");
        setAge(userData.age || "");
        setEmail(userData.email || "");
        setPhone(userData.phone || "");
        setAddress(userData.address || "");
        
        await saveToFirestore(storedUserId, {
          name: userData.name || "",
          age: userData.age || "",
          email: userData.email || "",
          phone: userData.phone || "",
          address: userData.address || "",
        });
        console.log("✅ Migrated profile to Firestore");
      }
    } catch (error) {
      console.error("Error loading profile:", error);
      Alert.alert("Error", "Failed to load profile data");
    } finally {
      setLoading(false);
    }
  };

  const saveToFirestore = async (uid, profileData) => {
    try {
      const userDocRef = doc(db, 'users', uid);
      
      await setDoc(userDocRef, {
        name: profileData.name,
        age: profileData.age,
        email: profileData.email,
        phone: profileData.phone,
        address: profileData.address,
        updatedAt: serverTimestamp(),
        ...(!(await getDoc(userDocRef)).exists() && { createdAt: serverTimestamp() })
      }, { merge: true });
      
      return true;
    } catch (error) {
      console.error("Error saving to Firestore:", error);
      throw error;
    }
  };

  const saveProfile = async () => {
    try {
      if (!name.trim()) {
        Alert.alert("Error", "Name is required");
        return;
      }
      
      if (!email.trim()) {
        Alert.alert("Error", "Email is required");
        return;
      }
      
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        Alert.alert("Error", "Please enter a valid email address");
        return;
      }

      if (age && (isNaN(age) || parseInt(age) < 1 || parseInt(age) > 120)) {
        Alert.alert("Error", "Please enter a valid age (1-120)");
        return;
      }

      if (!userId) {
        Alert.alert("Error", "User ID not found. Please log in again.");
        return;
      }

      setSaving(true);

      const profileData = {
        name: name.trim(),
        age: age.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        address: address.trim(),
      };
      
      await saveToFirestore(userId, profileData);
      
      const localData = await AsyncStorage.getItem("userData");
      const existingData = localData ? JSON.parse(localData) : {};
      
      const updatedUserData = {
        ...existingData,
        ...profileData,
        uid: userId
      };
      
      await AsyncStorage.setItem("userData", JSON.stringify(updatedUserData));
      
      setIsEditing(false);
      Alert.alert("Success", "Profile updated successfully!");
      console.log("✅ Profile saved to Firestore and AsyncStorage");
      
      // Stay on profile screen - removed navigation.goBack()
    } catch (error) {
      Alert.alert("Error", "Failed to save profile. Please try again.");
      console.error("Error saving profile:", error);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    loadUserProfile();
    setIsEditing(false);
  };

  const getInitials = (fullName) => {
    if (!fullName) return "?";
    const names = fullName.trim().split(' ');
    if (names.length === 1) return names[0].charAt(0).toUpperCase();
    return (names[0].charAt(0) + names[names.length - 1].charAt(0)).toUpperCase();
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#9D4EDD" />
          <Text style={styles.loadingText}>Loading profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Clean Header */}
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton} 
          onPress={() => navigation.goBack()}
        >
          <Image
            source={require('../assets/arrow.png')}
            style={styles.backIcon}
            resizeMode="contain"
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profile</Text>
        <TouchableOpacity 
          style={styles.settingsButton} 
          
        >
        </TouchableOpacity>
      </View>

      <ScrollView 
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Avatar Section */}
        <View style={styles.avatarSection}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(name)}</Text>
          </View>
          <Text style={styles.userName}>{name || "Your Name"}</Text>
          <Text style={styles.userEmail}>{email || "your.email@example.com"}</Text>
        </View>

        {/* Profile Information Card */}
        <View style={styles.infoCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Personal Information</Text>
            {!isEditing && (
              <TouchableOpacity
                onPress={() => setIsEditing(true)}
                style={styles.editButton}
              >

                <Text style={styles.editButtonText}>Edit</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.infoItems}>
            {/* Full Name */}
            <View style={styles.infoItem}>
              <View style={styles.infoIconContainer}>
                <Image
                  source={require('../assets/user.png')}
                  style={styles.infoIcon}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>FULL NAME</Text>
                {isEditing ? (
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    placeholder="Enter your full name"
                    placeholderTextColor="#9ca3af"
                    editable={!saving}
                    style={styles.infoInput}
                  />
                ) : (
                  <Text style={styles.infoValue}>{name || "Not set"}</Text>
                )}
              </View>
            </View>
            <View style={styles.divider} />

            {/* Age */}
            <View style={styles.infoItem}>
              <View style={styles.infoIconContainer}>
                <Image
                  source={require('../assets/clock.png')}
                  style={styles.infoIcon}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>AGE</Text>
                {isEditing ? (
                  <TextInput
                    value={age}
                    onChangeText={setAge}
                    placeholder="Enter your age"
                    placeholderTextColor="#9ca3af"
                    keyboardType="numeric"
                    editable={!saving}
                    style={styles.infoInput}
                  />
                ) : (
                  <Text style={styles.infoValue}>
                    {age ? `${age} years old` : "Not set"}
                  </Text>
                )}
              </View>
            </View>
            <View style={styles.divider} />

            {/* Email */}
            <View style={styles.infoItem}>
              <View style={styles.infoIconContainer}>
                <Image
                  source={require('../assets/email.png')}
                  style={styles.infoIcon}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>EMAIL ADDRESS</Text>
                {isEditing ? (
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="Enter your email"
                    placeholderTextColor="#9ca3af"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    editable={!saving}
                    style={styles.infoInput}
                  />
                ) : (
                  <Text style={styles.infoValue}>{email || "Not set"}</Text>
                )}
              </View>
            </View>
            <View style={styles.divider} />

            {/* Phone Number */}
            <View style={styles.infoItem}>
              <View style={styles.infoIconContainer}>
                <Image
                  source={require('../assets/iphone.png')}
                  style={styles.infoIcon}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>PHONE NUMBER</Text>
                {isEditing ? (
                  <TextInput
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="Enter your phone number"
                    placeholderTextColor="#9ca3af"
                    keyboardType="phone-pad"
                    editable={!saving}
                    style={styles.infoInput}
                  />
                ) : (
                  <Text style={styles.infoValue}>{phone || "Not set"}</Text>
                )}
              </View>
            </View>
            <View style={styles.divider} />

            {/* Address */}
            <View style={styles.infoItem}>
              <View style={styles.infoIconContainer}>
                <Image
                  source={require('../assets/location.png')}
                  style={styles.infoIcon}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>ADDRESS</Text>
                {isEditing ? (
                  <TextInput
                    value={address}
                    onChangeText={setAddress}
                    placeholder="Enter your address"
                    placeholderTextColor="#9ca3af"
                    editable={!saving}
                    style={styles.infoInput}
                  />
                ) : (
                  <Text style={styles.infoValue}>{address || "Not set"}</Text>
                )}
              </View>
            </View>
          </View>

          {/* Action Buttons */}
          {isEditing && (
            <View style={styles.actionButtons}>
              <TouchableOpacity
                onPress={handleCancel}
                style={styles.cancelButton}
                disabled={saving}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveProfile}
                style={[styles.saveButton, saving && styles.saveButtonDisabled]}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveButtonText}>Save Changes</Text>
                )}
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
    marginTop: 16,
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },

  // Clean Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backIcon: {
    width: 24,
    height: 24,
    tintColor: '#1a1a1a',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1a1a1a',
        justifyContent: 'center',
    alignItems: 'center',
  },
  settingsButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsIcon: {
    width: 24,
    height: 24,
    tintColor: '#1a1a1a',
  },

  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },

  // Avatar Section
  avatarSection: {
    alignItems: 'center',
    paddingVertical: 32,
    backgroundColor: '#ffffff',
    marginBottom: 16,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#9D4EDD',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  avatarText: {
    fontSize: 40,
    fontWeight: '700',
    color: '#ffffff',
  },
  userName: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1a1a1a',
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 15,
    color: '#6b7280',
  },

  // Info Card
  infoCard: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1a1a1a',
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#9D4EDD',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  editIcon: {
    width: 14,
    height: 14,
    tintColor: '#fff',
  },
  editButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },

  // Info Items
  infoItems: {
    gap: 0,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 16,
  },
  divider: {
    height: 1,
    backgroundColor: '#f0f0f0',
    marginLeft: 58,
  },
  infoIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#f3e8ff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoIcon: {
    width: 22,
    height: 22,
    tintColor: '#9D4EDD',
  },
  infoContent: {
    flex: 1,
    paddingTop: 4,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6b7280',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1a1a1a',
  },
  infoInput: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1a1a1a',
    padding: 12,
    borderWidth: 2,
    borderColor: '#9D4EDD',
    borderRadius: 10,
    backgroundColor: '#fff',
  },

  // Action Buttons
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 24,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#f3f4f6',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#4b5563',
    fontSize: 16,
    fontWeight: '600',
  },
  saveButton: {
    flex: 1,
    backgroundColor: '#10b981',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});