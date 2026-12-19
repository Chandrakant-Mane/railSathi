'use client';

import { useEffect, useRef, useState } from 'react';
import {
  SUPPORTED_LANGUAGES,
  useLanguageStore,
} from '@/services/hooks/useLanguageStore';

export function LanguageToggle() {
  const { lang, translating, setLang } = useLanguageStore();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const current = SUPPORTED_LANGUAGES.find((l) => l.code === lang) ?? SUPPORTED_LANGUAGES[0];

  return (
    <div ref={containerRef} className="relative shrink-0" data-no-translate="true">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Select language"
        aria-expanded={open}
        title="Translate UI (Amazon Translate)"
        className="inline-flex items-center gap-1 px-2.5 h-9 rounded-full border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low transition-colors"
      >
        <span
          className={`material-symbols-outlined text-[18px] text-light-primary ${
            translating ? 'animate-pulse' : ''
          }`}
          aria-hidden="true"
        >
          translate
        </span>
        <span className="font-label text-label-sm">{current.shortLabel}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Languages"
          className="absolute right-0 mt-1.5 w-48 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest shadow-lg py-1 z-50"
        >
          {SUPPORTED_LANGUAGES.map((item) => {
            const active = item.code === lang;
            return (
              <button
                key={item.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setLang(item.code);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 font-body text-body-sm transition-colors ${
                  active
                    ? 'bg-light-primary-container/60 text-light-primary font-semibold'
                    : 'text-light-on-surface hover:bg-light-surface-container-low'
                }`}
              >
                <span>{item.nativeLabel}</span>
                {active && (
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    check
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
