'use client';

import { useEffect } from 'react';
import { useRailStore } from '@/services/hooks/useRailStore';

export function RailBootstrap({ children }: { children: React.ReactNode }) {
  const initializeApp = useRailStore((s) => s.initializeApp);

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  return <>{children}</>;
}
