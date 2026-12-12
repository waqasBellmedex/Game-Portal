import { createDefaultSaveData, normalizeSaveData } from "./SaveData.mjs";

export class SaveService {
  constructor(storage, balance) {
    this.storage = storage;
    this.balance = balance;
    this.saveKey = balance?.saveKey ?? "LG_SAVE_V1";
    this.backupKey = balance?.saveBackupKey ?? "LG_SAVE_CORRUPT_BACKUP";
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
        // Ignore storage failure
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
