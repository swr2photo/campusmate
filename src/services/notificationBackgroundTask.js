import { getTaskManager } from './optionalTaskManager';
import { Platform } from 'react-native';
import { BACKGROUND_NOTIFICATION_TASK } from './notificationConstants';

const TaskManager = getTaskManager();

if (TaskManager && !TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ data, error }) => {
    const { handleBackgroundNotificationTask } = require('./notificationService');
    return await handleBackgroundNotificationTask({ data, error });
  });
}

if ((Platform.OS === 'android' || Platform.OS === 'ios') && TaskManager) {
  try {
    const Notifications = require('expo-notifications');
    if (typeof Notifications.registerTaskAsync === 'function') {
      Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch((error) => {
        console.warn('[NotificationService] Failed to register background notification task:', error);
      });
    }
  } catch (error) {
    console.warn('[NotificationService] expo-notifications unavailable for background task:', error?.message);
  }
}

if (Platform.OS === 'android' && TaskManager) {
  try {
    const notifyKit = require('react-native-notify-kit');
    const notifee = notifyKit.default || notifyKit;
    if (typeof notifee?.onBackgroundEvent === 'function') {
      notifee.onBackgroundEvent(async () => {});
    }
  } catch {
    // NotifyKit is optional in Expo Go / web.
  }
}
