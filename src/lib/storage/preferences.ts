export type Language = 'en' | 'ru';
export type ThemePreference = 'system' | 'dark' | 'light';
export interface Preferences {
  theme: ThemePreference;
  language: Language;
}

export function defaultPreferences(): Preferences {
  return {
    theme: 'system',
    language: typeof navigator !== 'undefined' && navigator.language.startsWith('ru') ? 'ru' : 'en',
  };
}

export function normalizePreferences(stored: unknown): Preferences {
  const { theme, language } = (stored as Partial<Preferences> | null) ?? {};
  return {
    theme: theme === 'dark' || theme === 'light' ? theme : 'system',
    language: language === 'en' || language === 'ru' ? language : defaultPreferences().language,
  };
}
