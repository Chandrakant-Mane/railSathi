'use client';

import { useEffect } from 'react';
import { useAuthStore } from '@/services/hooks/useAuthStore';
import { useRailStore } from '@/services/hooks/useRailStore';

export function RailBootstrap({ children }: { children: React.ReactNode }) {
  const hydrateAuth = useAuthStore((s) => s.hydrateAuth);
  const initializeApp = useRailStore((s) => s.initializeApp);

  useEffect(() => {
    hydrateAuth();
    void initializeApp();
  }, [hydrateAuth, initializeApp]);

  return <>{children}</>;
}
