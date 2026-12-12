/**
 * Browser `localStorage` adapter implementing `ISaveStorage` (`getItem`, `setItem`).
 */
export const LocalStorageAdapter = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage quota / private mode failures
    }
  },
};
