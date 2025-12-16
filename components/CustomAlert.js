import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TouchableWithoutFeedback,
  ActivityIndicator,
  ScrollView,
} from 'react-native';

export default function CustomAlert({
  visible = false,
  type = 'error', // 'error', 'success', 'confirm', 'device-selection'
  title = 'Alert',
  message = '',
  onClose = () => {},
  onConfirm = () => {},
  onCancel = () => {},
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  okText = 'OK',
  loading = false,
  devices = [], // For device-selection type
  onSelectDevice = () => {},
}) {
  const handleBackdropPress = () => {
    if (type !== 'error' && type !== 'confirm' && type !== 'device-selection') {
      onClose();
    }
  };

  const renderButtons = () => {
    switch (type) {
      case 'confirm':
        return (
          <>
            <TouchableOpacity
              style={[styles.modalButton, styles.modalButtonCancel]}
              onPress={onCancel}
              disabled={loading}
            >
              <Text style={styles.modalButtonTextCancel}>{cancelText}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalButton, styles.modalButtonSend]}
              onPress={onConfirm}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.modalButtonTextSend}>{confirmText}</Text>
              )}
            </TouchableOpacity>
          </>
        );

      case 'device-selection':
        return (
          <TouchableOpacity
            style={[styles.modalButton, styles.modalButtonSend]}
            onPress={onClose}
            disabled={loading}
          >
            <Text style={styles.modalButtonTextSend}>{cancelText}</Text>
          </TouchableOpacity>
        );

      default: // error, success
        return (
          <TouchableOpacity
            style={[styles.modalButton, styles.modalButtonSend]}
            onPress={onClose}
            disabled={loading}
          >
            <Text style={styles.modalButtonTextSend}>{okText}</Text>
          </TouchableOpacity>
        );
    }
  };

  const renderContent = () => {
    if (type === 'device-selection') {
      return (
        <ScrollView style={styles.deviceList} showsVerticalScrollIndicator={false}>
          {devices.map((device) => (
            <TouchableOpacity
              key={device.id}
              style={styles.deviceOption}
              onPress={() => onSelectDevice(device)}
              disabled={loading}
            >
              <Text style={styles.deviceOptionText}>📱 {device.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      );
    }

    return null;
  };

  return (
    <Modal
      animationType="fade"
      transparent={true}
      visible={visible}
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={handleBackdropPress}>
        <View style={styles.modalOverlay}>
          <TouchableWithoutFeedback>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>{title}</Text>
              <Text style={styles.modalSubtitle}>{message}</Text>

              {renderContent()}

              <View style={styles.modalButtons}>
                {renderButtons()}
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1A1A1A',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 24,
    textAlign: 'center',
    lineHeight: 20,
  },
  deviceList: {
    maxHeight: 250,
    marginBottom: 20,
  },
  deviceOption: {
    backgroundColor: '#F8F8F8',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E5E5',
  },
  deviceOptionText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1A1A1A',
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  modalButton: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  modalButtonCancel: {
    backgroundColor: '#F0F0F0',
  },
  modalButtonSend: {
    backgroundColor: '#9D4EDD',
  },
  modalButtonTextCancel: {
    color: '#666',
    fontSize: 16,
    fontWeight: '600',
  },
  modalButtonTextSend: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
});