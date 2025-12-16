import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  TouchableOpacity,
  Image,
} from 'react-native';

export default function About({ navigation }) {
  const appVersion = '1.0.0';
  const buildNumber = '100';

  const features = [
    {
      icon: require('../assets/smart-watch.png'),
      title: 'MediWear Watch',
      description: 'Wearable device with 7 compartments that syncs with your phone',
    },
    {
      icon: require('../assets/notify.png'),
      title: 'Real-Time Notifications',
      description: 'Get instant alerts on your watch when it\'s time to take medication',
    },
    {
    icon: require('../assets/phone.png'), 
    title: 'Companion Mobile App',
    description: 'Track adherence, view medication history, and manage schedules from your phone',
    },
    {
      icon: require('../assets/danger.png'),
      title: 'Device Alerts',
      description: 'Watch vibrates and lights up to remind you to take your pills',
    },
    {
      icon: require('../assets/pill.png'),
      title: 'Automatic Tracking',
      description: 'Monitors pill removal and automatically updates your inventory',
    },
      {
        icon: require('../assets/cloud.png'),
        title: 'Bluetooth Sync',
        description: 'Watch and phone connect via Bluetooth to sync medication data instantly',
      },
    {
      icon: require('../assets/group.png'),
      title: 'Multi-User Support',
      description: 'Manage medications for your entire family with separate profiles',
    },
  ];

  const deviceSpecs = [
    { label: 'Device Type', value: 'Wearable Watch' },
    { label: 'Compartments', value: '7 pill slots' },
    { label: 'Battery Life', value: '12-16 hours' },
    { label: 'Connectivity', value: 'Bluetooth 5.0' },
    { label: 'Alerts', value: 'Sound, Vibration, and Visual' },
    { label: 'Materials', value: 'Medical-grade TPU & PETG' },
    { label: 'Weight', value: 'Lightweight & portable' },
  ];

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Image
            source={require('../assets/arrow.png')}
            style={{ width: 20, height: 20 }}
            resizeMode="contain"
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>About MediWear</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Content */}
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
      >
        {/* App Logo & Name */}
        <View style={styles.logoSection}>
          <View style={styles.logoContainer}>
            <Image
              source={require('../assets/logos.png')}
              style={{ width: 180, height: 180 }}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.appName}>MediWear</Text>
          <Text style={styles.tagline}>Watch Device & Companion App for Medication Management</Text>
          <View style={styles.versionBadge}>
            <Text style={styles.versionText}>v{appVersion} (Build {buildNumber})</Text>
          </View>
        </View>

        {/* Main Description */}
        <View style={styles.descriptionSection}>
          <View style={styles.highlightBox}>

            <Text style={styles.highlightTitle}>Wearable IoT Device</Text>
          </View>
          <Text style={styles.descriptionText}>
            MediWear combines a <Text style={styles.boldText}>wearable IoT smartwatch</Text> with a powerful mobile app to revolutionize how you manage medications. Our smartwatch features <Text style={styles.boldText}>7 intelligent compartments</Text> that store your pills and notify you directly on your wrist, ensuring you never miss a dose.
          </Text>
        </View>

        {/* How It Works */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>

            <Text style={styles.sectionTitle}>How It Works</Text>
          </View>
          
          <View style={styles.stepsContainer}>
            {[
              {
                number: '1',
                title: 'Load Your Medications',
                description: 'Fill the 7 compartments in your wearable watch with daily medications'
              },
              {
                number: '2',
                title: 'Set Your Schedule',
                description: 'Configure medication times and reminders in the app and watch'
              },
              {
                number: '3',
                title: 'Get Notified',
                description: 'Receive alerts on your watch when it\'s time for pills'
              },
              {
                number: '4',
                title: 'Track & Monitor',
                description: 'Companion app monitors your adherence and provides insights on your medication habits'
              }
            ].map((step, index) => (
              <View key={index} style={styles.stepCard}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>{step.number}</Text>
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepDescription}>{step.description}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

{/* Companion App Features */}
<View style={styles.section}>
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>Companion App Features</Text>
  </View>
  
  <View style={styles.appFeaturesContainer}>
    <View style={styles.appFeatureItem}>
      <View style={styles.appFeatureBullet} />
      <Text style={styles.appFeatureText}>
        <Text style={styles.boldText}>Bluetooth Connectivity:</Text> Seamlessly connects to your watch via Bluetooth 5.0 for data sync
      </Text>
    </View>

       <View style={styles.appFeatureItem}>
      <View style={styles.appFeatureBullet} />
      <Text style={styles.appFeatureText}>
      <Text style={styles.boldText}>Cloud Database Storage:</Text> Securely stores all medication data in the database for access anytime, anywhere
      </Text>
    </View>
    
    <View style={styles.appFeatureItem}>
      <View style={styles.appFeatureBullet} />
      <Text style={styles.appFeatureText}>
        <Text style={styles.boldText}>Live Sync:</Text> Instantly updates adherence data when watch syncs with your phone via Bluetooth
      </Text>
    </View>
    
    <View style={styles.appFeatureItem}>
      <View style={styles.appFeatureBullet} />
      <Text style={styles.appFeatureText}>
        <Text style={styles.boldText}>Medication History:</Text> View complete timeline of doses taken, missed, or snoozed with timestamps
      </Text>
    </View>
    
    <View style={styles.appFeatureItem}>
      <View style={styles.appFeatureBullet} />
      <Text style={styles.appFeatureText}>
        <Text style={styles.boldText}>Smart Reminders:</Text> Configure medication schedules that sync with your watch wirelessly
      </Text>
    </View>

        <View style={styles.appFeatureItem}>
      <View style={styles.appFeatureBullet} />
      <Text style={styles.appFeatureText}>
        <Text style={styles.boldText}>Pre-Loading System:</Text> Users are instructed to load pills in a specific organizational pattern
      </Text>
    </View>
    
    <View style={styles.appFeatureItem}>
      <View style={styles.appFeatureBullet} />
      <Text style={styles.appFeatureText}>
        <Text style={styles.boldText}>Compliance Reports:</Text> Generate adherence statistics and visual reports over time
      </Text>
    </View>
  </View>
</View>

        {/* Features */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>

            <Text style={styles.sectionTitle}>Key Features</Text>
          </View>
          
          <View style={styles.featuresGrid}>
            {features.map((feature, index) => (
              <View key={index} style={styles.featureCard}>
                <View style={styles.featureIconContainer}>
                  <Image 
                    source={feature.icon} 
                    style={{ width: 32, height: 32 }}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.featureTextContainer}>
                  <Text style={styles.featureTitle}>{feature.title}</Text>
                  <Text style={styles.featureDescription}>{feature.description}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Device Specifications */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>

            <Text style={styles.sectionTitle}>Device Specifications</Text>
          </View>
          
          <View style={styles.specsCard}>
            {deviceSpecs.map((spec, index) => (
              <View key={index}>
                <View style={styles.specRow}>
                  <View style={styles.specLabelContainer}>
                    <View style={styles.specDot} />
                    <Text style={styles.specLabel}>{spec.label}</Text>
                  </View>
                  <Text style={styles.specValue}>{spec.value}</Text>
                </View>
                {index < deviceSpecs.length - 1 && <View style={styles.divider} />}
              </View>
            ))}
          </View>
        </View>

       
        
        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.copyrightText}>© 2024 MediWear. All rights reserved.</Text>
          <Text style={styles.footerSubtext}>Made with care for your health</Text>
        </View>

        <View style={styles.bottomSpacing} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  backButton: {
    padding: 8,
    borderRadius: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
    letterSpacing: -0.3,
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  
  // Logo Section
  logoSection: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
  },
  logoContainer: {
    width: 140,
    height: 140,
    borderRadius: 35,
    backgroundColor: '#F0F4FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#6C63FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  appName: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 16,
    color: '#64748B',
    marginBottom: 20,
    textAlign: 'center',
    fontWeight: '500',
  },
  versionBadge: {
    backgroundColor: '#F0F4FF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E0E7FF',
  },
  versionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6C63FF',
    letterSpacing: 0.5,
  },
  
  // Description Section
  descriptionSection: {
    paddingHorizontal: 20,
    paddingVertical: 32,
    backgroundColor: '#FFFFFF',
    marginTop: 8,
  },
  highlightBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F4FF',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderRadius: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E0E7FF',
  },

  highlightTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#6C63FF',
    flex: 1,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  descriptionText: {
    fontSize: 15,
    lineHeight: 26,
    color: '#475569',
    letterSpacing: 0.1,
  },
  boldText: {
    fontWeight: '700',
    color: '#1E293B',
  },
  
  // Section Styles
  section: {
    paddingHorizontal: 20,
    paddingVertical: 32,
    backgroundColor: '#FFFFFF',
    marginTop: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  sectionIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F0F4FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: -0.5,
  },
  
  // Steps
  stepsContainer: {
    gap: 16,
  },
  stepCard: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
  },
  stepNumber: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#6C63FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#6C63FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  stepNumberText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  stepContent: {
    flex: 1,
    gap: 6,
    justifyContent: 'center',
  },
  stepTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    letterSpacing: -0.2,
  },
  stepDescription: {
    fontSize: 14,
    lineHeight: 21,
    color: '#64748B',
    letterSpacing: 0.1,
  },
  
  //app features

  appFeaturesContainer: {
  backgroundColor: '#F8FAFC',
  borderRadius: 16,
  padding: 20,
  borderWidth: 1,
  borderColor: '#E2E8F0',
  gap: 16,
},
appFeatureItem: {
  flexDirection: 'row',
  gap: 12,
  alignItems: 'flex-start',
},
appFeatureBullet: {
  width: 8,
  height: 8,
  borderRadius: 4,
  backgroundColor: '#6C63FF',
  marginTop: 6,
},
appFeatureText: {
  flex: 1,
  fontSize: 14,
  lineHeight: 21,
  color: '#475569',
  letterSpacing: 0.1,
},


  // Features
  featuresGrid: {
    gap: 14,
  },
  featureCard: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
  },
  featureIconContainer: {
    width: 60,
    height: 60,
    borderRadius: 16,
    backgroundColor: '#F0F4FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E0E7FF',
  },
  featureTextContainer: {
    flex: 1,
    gap: 6,
    justifyContent: 'center',
  },
  featureTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    letterSpacing: -0.2,
  },
  featureDescription: {
    fontSize: 14,
    lineHeight: 21,
    color: '#64748B',
    letterSpacing: 0.1,
  },
  
  // Specifications
  specsCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  specLabelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  specDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#6C63FF',
  },
  specLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  specValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
    letterSpacing: -0.1,
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  
  // Footer
  footer: {
    alignItems: 'center',
    paddingVertical: 32,
    gap: 8,
  },
  copyrightText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '500',
  },
  footerSubtext: {
    fontSize: 12,
    color: '#CBD5E1',
    fontStyle: 'italic',
  },
  bottomSpacing: {
    height: 20,
  },
});