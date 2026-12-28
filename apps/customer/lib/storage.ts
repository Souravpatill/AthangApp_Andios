import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const SECURE_STORE_BYTE_LIMIT = 2000;

function getUtf8ByteLength(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return unescape(encodeURIComponent(value)).length;
}

function getWebStorage(): Storage | null {
  if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
    return window.localStorage;
  }
  return null;
}

export const webSafeStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      return getWebStorage()?.getItem(key) ?? null;
    }

    try {
      const secureVal = await SecureStore.getItemAsync(key);
      if (secureVal !== null) {
        return secureVal;
      }
    } catch {
      // Fall through to AsyncStorage if SecureStore is unavailable.
    }

    return AsyncStorage.getItem(key);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      getWebStorage()?.setItem(key, value);
      return;
    }

    if (getUtf8ByteLength(value) <= SECURE_STORE_BYTE_LIMIT) {
      try {
        await SecureStore.setItemAsync(key, value);
        await AsyncStorage.removeItem(key).catch(() => {});
        return;
      } catch {
        // Fall back to AsyncStorage if SecureStore write fails.
      }
    }

    await AsyncStorage.setItem(key, value);
    await SecureStore.deleteItemAsync(key).catch(() => {});
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      getWebStorage()?.removeItem(key);
      return;
    }

    await Promise.all([
      SecureStore.deleteItemAsync(key).catch(() => {}),
      AsyncStorage.removeItem(key).catch(() => {}),
    ]);
  },
};
