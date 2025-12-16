// services/firebaseConfig.js
import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAuth, getReactNativePersistence, getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import ReactNativeAsyncStorage from '@react-native-async-storage/async-storage';

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDPzihnBV-UXXh9ep59FRw7d_5k0v5fPMI",
  authDomain: "mediwear-b72a1.firebaseapp.com",
  projectId: "mediwear-b72a1",
  storageBucket: "mediwear-b72a1.firebasestorage.app",
  messagingSenderId: "621173284064",
  appId: "1:621173284064:web:1de54a7c211d23ab6c8485"
};

// Initialize Firebase IMMEDIATELY
let app;
let auth;
let db;

try {
  if (getApps().length === 0) {
    console.log('🔥 Initializing Firebase...');
    app = initializeApp(firebaseConfig);
    
    auth = initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage)
    });
    
    db = getFirestore(app);
    
    console.log('✅ Firebase initialized successfully');
  } else {
    console.log('♻️ Using existing Firebase instance');
    app = getApp();
    auth = getAuth(app);
    db = getFirestore(app);
  }
} catch (error) {
  console.error('❌ CRITICAL: Firebase initialization failed:', error);
  // Try to recover
  if (getApps().length > 0) {
    app = getApp();
    auth = getAuth(app);
    db = getFirestore(app);
    console.log('✅ Recovered using existing Firebase instance');
  } else {
    throw error;
  }
}

export { auth, db, app };
export default app;