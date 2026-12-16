export type ThemePreference = 'system' | 'dark' | 'light';
export interface Preferences {
  theme: ThemePreference;
}

export function defaultPreferences(): Preferences {
  return { theme: 'system' };
}

export function normalizePreferences(stored: unknown): Preferences {
  const theme = (stored as Partial<Preferences> | null)?.theme;
  return { theme: theme === 'dark' || theme === 'light' ? theme : 'system' };
}
