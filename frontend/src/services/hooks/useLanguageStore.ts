'use client';

import { create } from 'zustand';

export type SupportedLangCode = 'en' | 'hi' | 'mr' | 'gu' | 'ta' | 'te' | 'kn' | 'bn';

export interface LanguageOption {
  code: SupportedLangCode;
  shortLabel: string;
  nativeLabel: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', shortLabel: 'EN', nativeLabel: 'English' },
  { code: 'hi', shortLabel: 'हिं', nativeLabel: 'हिंदी (Hindi)' },
  { code: 'mr', shortLabel: 'म', nativeLabel: 'मराठी (Marathi)' },
  { code: 'gu', shortLabel: 'ગુ', nativeLabel: 'ગુજરાતી (Gujarati)' },
  { code: 'ta', shortLabel: 'த', nativeLabel: 'தமிழ் (Tamil)' },
  { code: 'te', shortLabel: 'తె', nativeLabel: 'తెలుగు (Telugu)' },
  { code: 'kn', shortLabel: 'ಕ', nativeLabel: 'ಕನ್ನಡ (Kannada)' },
  { code: 'bn', shortLabel: 'বা', nativeLabel: 'বাংলা (Bengali)' },
];

const LANG_STORAGE_KEY = 'railsathi_ui_lang';

interface LanguageState {
  lang: SupportedLangCode;
  translating: boolean;
  hydrateLang: () => void;
  setLang: (lang: SupportedLangCode) => void;
  setTranslating: (busy: boolean) => void;
}

export const useLanguageStore = create<LanguageState>((set) => ({
  lang: 'en',
  translating: false,

  hydrateLang: () => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY) as SupportedLangCode | null;
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      set({ lang: saved });
    }
  },

  setLang: (lang) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    }
    set({ lang });
  },

  setTranslating: (translating) => set({ translating }),
}));
