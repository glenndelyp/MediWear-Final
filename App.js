import 'react-native-gesture-handler';
import { StyleSheet, ActivityIndicator, View, Image } from 'react-native';
console.log('🟡 About to initialize Firebase...');

import './services/firebaseConfig';

console.log('🟢 Firebase imported successfully');


import './services/firebaseConfig';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createDrawerNavigator } from '@react-navigation/drawer';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import Login from './sign-login/login';
import SignUp from './sign-login/signup';
import Home from './screens/home';
import Device from './screens/device';
import AddMedicine from './screens/meds_sched';
import MedicineList from './screens/meds_list';
import AlertSettings from './screens/AlertSettings';
import MedicineDetails from './screens/meds_details';
import Stats from './screens/Stats';
import Profile from './screens/profile';
import HistoryLog from './screens/HistoryLog';
import LogScreen from './screens/LogScreen';
import About from './screens/About';
import ConnectedDevices from './screens/ConnectedStatus';
import DeviceDetails from './screens/DeviceDetails';
import Settings from './screens/Settings';
import NotificationLog from './screens/notificationLog';
import { CustomDrawerContent } from './components/CustomDrawerContent';
import { auth } from './services/firebaseConfig';
import { onAuthStateChanged } from 'firebase/auth';
import { useState, useEffect, useRef } from 'react';
import SplashScreen from './screens/SplashScreen';
import BluetoothService from './services/BluetoothService';
import ScheduleNotifications from './services/NotificationService';
import DailyReminderModal from './components/DailyReminderModal';

const Stack = createNativeStackNavigator();
const Drawer = createDrawerNavigator();
const Tab = createBottomTabNavigator();

function MyTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ focused, color, size }) => {
          let iconSource;

          if (route.name === 'Home') {
            iconSource = require('./assets/home.png');
          } else if (route.name === 'MedList') {
            iconSource = require('./assets/capsule.png');
          } else if (route.name === 'Device') {
            iconSource = require('./assets/device.png');
          } else if (route.name === 'ConnectedDevices') {
            iconSource = require('./assets/stats.png');
          }

          return (
            <Image
              source={iconSource}
              style={{
                width: size,
                height: size,
                tintColor: color,
              }}
              resizeMode="contain"
            />
          );
        },
        tabBarActiveTintColor: '#9D4EDD',
        tabBarInactiveTintColor: 'gray',
        tabBarStyle: {
          paddingBottom: 5,
          paddingTop: 5,
          height: 60,
        },
        tabBarLabelStyle: {
          fontSize: 12,
        },
      })}
    >
      <Tab.Screen name="Home" component={Home} options={{ tabBarLabel: 'Home' }} />
      <Tab.Screen
        name="MedList"
        component={MedicineList}
        options={{ tabBarLabel: 'Medications' }}
      />
      <Tab.Screen
        name="Device"
        component={Device}
        options={{ tabBarLabel: 'Bluetooth' }}
      />
      <Tab.Screen
        name="ConnectedDevices"
        component={ConnectedDevices}
        options={{ tabBarLabel: 'Status' }}
      />
    </Tab.Navigator>
  );
}

function MyDrawer() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Drawer.Screen name="HomeDrawer" component={MyTabs} />
      <Drawer.Screen name="LogScreen" component={LogScreen} />
      <Drawer.Screen name="History" component={HistoryLog} />
      <Drawer.Screen name="About" component={About} />
      <Drawer.Screen name="Profile" component={Profile} />
    </Drawer.Navigator>
  );
}

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState(null);
  const [showSplash, setShowSplash] = useState(true);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const navigationRef = useRef();

useEffect(() => {
    const initializeNotifications = async () => {
      try {
        const scheduled = await ScheduleNotifications.getScheduled();
        
        if (scheduled.length === 0) {
          console.log('📅 Scheduling default notifications...');
          await ScheduleNotifications.scheduleMultiple([
            {
              id: 1,
              title: 'Good Morning! ☀️',
              message: 'Please make sure to check the device for pill supply',
              hour: 7,
              minute: 0,
            },
            {
              id: 2,
              title: 'Good Evening! 🌙',
              message: "Don't forget to charge your device every evening.",
              hour: 20,
              minute: 0,
            },
          ]);
        } else {
          await ScheduleNotifications.restoreNotificationsFromStorage();
        }
      } catch (error) {
        console.error('Error initializing notifications:', error);
      }
    };

    initializeNotifications();
  }, []);


  // Handle Bluetooth device mappings
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        await BluetoothService.loadDeviceNameMappings(user.uid);
        console.log('✅ User logged in, device name mappings loaded');
      } else {
        BluetoothService.deviceNameMap.clear();
        console.log('📤 User logged out, cleared device name mappings');
      }
    });

    return unsubscribe;
  }, []);

  // Handle authentication state
  useEffect(() => {
    let mounted = true;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!mounted) return;

      try {
        console.log(
          'Auth state changed:',
          currentUser?.email,
          'Verified:',
          currentUser?.emailVerified
        );

        if (currentUser?.emailVerified) {
          setUser(currentUser);
          // Show reminder modal when user is verified and logged in
          setShowReminderModal(true);
        } else {
          setUser(null);

          // Sign out unverified users
          if (currentUser && !currentUser.emailVerified) {
            console.log('User email not verified, signing out...');
            auth.signOut().catch((err) => console.error('Sign out error:', err));
          }
        }
      } catch (error) {
        console.error('Auth state change error:', error);
        setUser(null);
      } finally {
        if (initializing && mounted) {
          setTimeout(() => {
            if (mounted) {
              setInitializing(false);
            }
          }, 500);
        }
      }
    });

    // Safety timeout
    const timeout = setTimeout(() => {
      if (initializing && mounted) {
        console.log('⏱️ Auth initialization timeout, forcing completion');
        setInitializing(false);
      }
    }, 5000);

    return () => {
      mounted = false;
      clearTimeout(timeout);
      unsubscribe();
    };
  }, [initializing]);

  const handleSplashComplete = () => {
    setShowSplash(false);
  };

  const handleCloseReminderModal = () => {
    setShowReminderModal(false);
  };

  if (showSplash) {
    return <SplashScreen onAnimationComplete={handleSplashComplete} />;
  }

  if (initializing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#9D4EDD" />
      </View>
    );
  }



  return (
    <>
      <NavigationContainer ref={navigationRef}>
        <Stack.Navigator screenOptions={styles.headerOptions}>
          {user ? (
            // User is logged in AND email is verified
            <>
              <Stack.Screen
                name="Home"
                component={MyDrawer}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="MedList"
                component={MedicineList}
                options={{
                  headerShown: true,
                  title: 'My Medications',
                }}
              />
              <Stack.Screen
                name="Device"
                component={Device}
                options={{
                  headerShown: true,
                  title: 'Device Settings',
                }}
              />
              <Stack.Screen
                name="AddMedicine"
                component={AddMedicine}
                options={{
                  headerShown: true,
                  title: 'Add Medicine',
                }}
              />
              <Stack.Screen
                name="AlertSettings"
                component={AlertSettings}
                options={{
                  headerShown: false,
                  title: 'Alert Settings',
                }}
              />
              <Stack.Screen
                name="MedicineDetails"
                component={MedicineDetails}
                options={{
                  headerShown: false,
                  title: 'Details',
                }}
              />
              <Stack.Screen
                name="Stats"
                component={Stats}
                options={{
                  headerShown: true,
                  title: 'Status',
                }}
              />
              <Stack.Screen
                name="Profile"
                component={Profile}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="HistoryLog"
                component={HistoryLog}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="LogScreen"
                component={LogScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="About"
                component={About}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="NotificationLog"
                component={NotificationLog}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="ConnectedDevices"
                component={ConnectedDevices}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="DeviceDetails"
                component={DeviceDetails}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="Settings"
                component={Settings}
                options={{ headerShown: false }}
              />
            </>
          ) : (
            // User is not logged in OR email is not verified
            <>
              <Stack.Screen
                name="Login"
                component={Login}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="SignUp"
                component={SignUp}
                options={{ headerShown: false }}
              />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>

      {/* Daily Reminder Modal */}
      <DailyReminderModal
        visible={showReminderModal}
        onClose={handleCloseReminderModal}
      />
    </>
  );
}

const styles = StyleSheet.create({
  headerOptions: {
    headerStyle: {
      backgroundColor: '#fff',
    },
    headerTintColor: 'black',
    headerTitleStyle: {
      fontWeight: 'bold',
      fontSize: 18,
    },
    headerTitleAlign: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
});