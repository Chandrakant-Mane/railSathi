'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { LanguageToggle } from '@/components/nav/LanguageToggle';

interface AppHeaderProps {
  title: string;
  backHref?: string;
  rightSlot?: ReactNode;
}

export function AppHeader({ title, backHref, rightSlot }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 bg-light-surface/90 backdrop-blur-md border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm min-w-0">
        {backHref && (
          <Link
            href={backHref}
            aria-label="Go back"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low shrink-0"
          >
            <span className="material-symbols-outlined text-title-md">arrow_back</span>
          </Link>
        )}

        <Link
          href={APP_ROUTES.HOME}
          className="inline-flex items-center gap-gutter-xs shrink-0"
          aria-label={envConfig.appName}
        >
          <span className="w-8 h-8 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
            <span
              className="material-symbols-outlined text-title-md"
              style={{ fontVariationSettings: "'FILL' 1" }}
              aria-hidden="true"
            >
              train
            </span>
          </span>
          <span className="hidden sm:inline font-headline text-title-md text-light-on-surface">
            {envConfig.appName}
          </span>
        </Link>

        <span className="hidden sm:inline text-light-outline-variant" aria-hidden="true">
          /
        </span>

        <h1 className="font-headline text-headline-md text-light-on-surface truncate">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-gutter-sm shrink-0">
        <LanguageToggle />
        {rightSlot}
      </div>
    </header>
  );
}
