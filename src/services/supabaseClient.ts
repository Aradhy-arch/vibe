import { createClient, SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { getDatabase } from '../db/database';

const extra = (
  Constants.expoConfig?.extra ||
  (Constants as unknown as { manifest2?: { extra?: { expoClient?: { extra?: Record<string, unknown> } } } })
    .manifest2?.extra?.expoClient?.extra ||
  {}
) as Record<string, unknown>;
const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  (typeof extra.supabaseUrl === 'string' ? extra.supabaseUrl : '');
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  (typeof extra.supabaseAnonKey === 'string' ? extra.supabaseAnonKey : '');

/**
 * Persistent SQLite-backed storage adapter for Supabase Auth sessions.
 * Requires zero extra native dependencies and stays 100% offline/F-Droid safe.
 */
const sqliteAuthStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      const db = await getDatabase();
      const row = await db.getFirstAsync<{ value: string }>(
        'SELECT value FROM settings WHERE key = ?',
        [`sb_auth_${key}`]
      );
      return row ? row.value : null;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      const db = await getDatabase();
      await db.runAsync(
        'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
        [`sb_auth_${key}`, value]
      );
    } catch (e) {
      console.warn('sqliteAuthStorage.setItem failed', e);
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM settings WHERE key = ?', [`sb_auth_${key}`]);
    } catch (e) {
      console.warn('sqliteAuthStorage.removeItem failed', e);
    }
  },
};

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: sqliteAuthStorage,
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;
