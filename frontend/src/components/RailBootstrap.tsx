'use client';

import { useEffect } from 'react';
import { SleepGuardianMonitor } from '@/components/nav/SleepGuardianMonitor';
import { TranslationManager } from '@/components/nav/TranslationManager';
import { useAuthStore } from '@/services/hooks/useAuthStore';
import { useLanguageStore } from '@/services/hooks/useLanguageStore';
import { useRailStore } from '@/services/hooks/useRailStore';

export function RailBootstrap({ children }: { children: React.ReactNode }) {
  const hydrateAuth = useAuthStore((s) => s.hydrateAuth);
  const hydrateLang = useLanguageStore((s) => s.hydrateLang);
  const authUserId = useAuthStore((s) => s.user?.userId ?? null);
  const initializeApp = useRailStore((s) => s.initializeApp);

  useEffect(() => {
    hydrateAuth();
    hydrateLang();
  }, [hydrateAuth, hydrateLang]);

  useEffect(() => {
    void initializeApp(true);
  }, [authUserId, initializeApp]);

  return (
    <>
      <TranslationManager />
      <SleepGuardianMonitor />
      {children}
    </>
  );
}
