import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';

const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
const hasPushConfig = Platform.OS === 'ios' || (Platform.OS === 'android' && !!Constants.expoConfig?.android?.googleServicesFile);
export const canPush = !!projectId && !isRunningInExpoGo() && hasPushConfig;
const key = 'move-together.push-device';

export async function unregisterAlerts() {
  const token = await AsyncStorage.getItem(key);
  if (!token || !supabase) return;
  const { error } = await supabase.from('friend_devices').delete().eq('token', token);
  if (error) throw error;
  await AsyncStorage.removeItem(key);
}

export async function registerAlerts(request: boolean) {
  if (!canPush || !supabase) return false;
  const notifications = await import('expo-notifications');
  if (Platform.OS === 'android') {
    await notifications.setNotificationChannelAsync('friends', {
      name: 'Friend requests', importance: notifications.AndroidImportance.HIGH,
    });
  }
  let permission = await notifications.getPermissionsAsync();
  if (!permission.granted && request && permission.canAskAgain) {
    permission = await notifications.requestPermissionsAsync();
  }
  if (!permission.granted) {
    await unregisterAlerts();
    if (request) throw new Error('Allow Move Together notifications in phone settings.');
    return false;
  }
  const { data: token } = await notifications.getExpoPushTokenAsync({ projectId });
  const old = await AsyncStorage.getItem(key);
  if (old && old !== token) await unregisterAlerts();
  const { error } = await supabase.from('friend_devices').insert({ token });
  if (error && error.code !== '23505') throw error;
  if (error) {
    const check = await supabase.from('friend_devices').select('token').eq('token', token).single();
    if (!check.data) throw new Error('This phone is registered to another account.');
  }
  await AsyncStorage.setItem(key, token);
  return true;
}
