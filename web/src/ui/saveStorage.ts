// SaveSystem.cs (file IO half) on top of localStorage. One autosave slot. The storage is injected so tests can use a mock.
// Corrupt / foreign data is never thrown on and never deleted here: it is simply "no save" (SaveSystem.Load returns null).
import { parseSave, serializeSave, type GameSaveData } from "../core";

export const SAVE_KEY = "tower-defense.savegame";

/** The subset of the Web Storage API that is used (localStorage satisfies it). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** window.localStorage, or null when the browser blocks it (the getter itself can throw a SecurityError). */
export function getBrowserStorage(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export class SaveStore {
  constructor(private readonly store: KeyValueStore | null = getBrowserStorage()) {}

  private read(): string | null {
    try {
      return this.store ? this.store.getItem(SAVE_KEY) : null;
    } catch {
      return null;
    }
  }

  /** SaveSystem.HasSave: the key exists and parses as a current-version save. */
  hasSave(): boolean {
    return this.load() !== null;
  }

  /** SaveSystem.Load: null when missing, unreadable, corrupt or of another version. */
  load(): GameSaveData | null {
    const json = this.read();
    return json === null ? null : parseSave(json);
  }

  /** SaveSystem.Save: false when there is nothing to save or the write fails (quota, blocked storage). */
  save(data: GameSaveData | null): boolean {
    if (!data || !this.store) return false;
    try {
      this.store.setItem(SAVE_KEY, serializeSave(data));
      return true;
    } catch {
      return false;
    }
  }

  /** SaveSystem.DeleteSave */
  delete(): void {
    try {
      this.store?.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
  }
}
