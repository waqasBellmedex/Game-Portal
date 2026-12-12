import { createDefaultSaveData, normalizeSaveData } from "./SaveData.mjs";

/**
 * Pure SaveService using injected ISaveStorage ({ getItem, setItem }).
 */
export class SaveService {
  constructor(storage, balance) {
    this.storage = storage;
    this.balance = balance;
    this.saveKey = balance?.saveKey ?? "ABS_SAVE_V1";
    this.backupKey = balance?.saveBackupKey ?? "ABS_SAVE_CORRUPT_BACKUP";
    this.data = createDefaultSaveData(balance);
  }

  load() {
    let rawStr = null;
    try {
      rawStr = this.storage.getItem(this.saveKey);
    } catch {
      this.data = createDefaultSaveData(this.balance);
      return this.data;
    }

    if (!rawStr) {
      this.data = createDefaultSaveData(this.balance);
      return this.data;
    }

    try {
      const parsed = JSON.parse(rawStr);
      this.data = normalizeSaveData(parsed, this.balance);
    } catch {
      try {
        this.storage.setItem(this.backupKey, String(rawStr));
      } catch {
        // Ignore storage quota issues while recovering safely
      }
      this.data = createDefaultSaveData(this.balance);
      this.save();
    }
    return this.data;
  }

  save() {
    try {
      this.storage.setItem(this.saveKey, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  reset() {
    this.data = createDefaultSaveData(this.balance);
    this.save();
    return this.data;
  }
}

export class MemoryStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
}
