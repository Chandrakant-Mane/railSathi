'use client';

import { useEffect, useRef } from 'react';
import { z } from 'zod';
import { ApiEndpoints } from '@/http/ApiEndpoints';
import { ApiHttpClient } from '@/http/ApiHttpClient';
import { useLanguageStore, type SupportedLangCode } from '@/services/hooks/useLanguageStore';

const TranslateResSchema = z.object({
  targetLang: z.string(),
  translations: z.array(z.string()),
  provider: z.string(),
});

const CACHE_PREFIX = 'railsathi_tr_v1_';
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);

function loadLocalCache(lang: SupportedLangCode): Record<string, string> {
  if (typeof window === 'undefined' || lang === 'en') return {};
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${lang}`);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveLocalCache(lang: SupportedLangCode, map: Record<string, string>): void {
  if (typeof window === 'undefined' || lang === 'en') return;
  try {
    window.localStorage.setItem(`${CACHE_PREFIX}${lang}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function shouldSkipElement(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.classList.contains('material-symbols-outlined')) return true;
  if (el.closest('[data-no-translate="true"]')) return true;
  return false;
}

function isTranslatableText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return false;
  // Skip pure numbers, punctuation, times, or short codes
  if (/^[\d\s.,:/\-+→↔•·%₹|()]+$/.test(trimmed)) return false;
  if (!/[A-Za-z]/.test(trimmed)) return false;
  return true;
}

export function TranslationManager() {
  const lang = useLanguageStore((s) => s.lang);
  const setTranslating = useLanguageStore((s) => s.setTranslating);
  const originalsRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const cacheRef = useRef<Record<string, Record<string, string>>>({});
  const applyingRef = useRef(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;

    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const collectTextNodes = (): Text[] => {
      const nodes: Text[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let current = walker.nextNode();
      while (current) {
        const textNode = current as Text;
        const parentEl = textNode.parentElement;
        if (!shouldSkipElement(parentEl)) {
          if (!originalsRef.current.has(textNode)) {
            const val = textNode.nodeValue ?? '';
            if (isTranslatableText(val)) {
              originalsRef.current.set(textNode, val);
              nodes.push(textNode);
            }
          } else {
            nodes.push(textNode);
          }
        }
        current = walker.nextNode();
      }
      return nodes;
    };

    const applyLanguage = async () => {
      if (cancelled || applyingRef.current) return;
      applyingRef.current = true;
      try {
        const nodes = collectTextNodes();
        if (lang === 'en') {
          for (const node of nodes) {
            const orig = originalsRef.current.get(node);
            if (orig !== undefined && node.nodeValue !== orig) {
              node.nodeValue = orig;
            }
          }
          return;
        }

        if (!cacheRef.current[lang]) {
          cacheRef.current[lang] = loadLocalCache(lang);
        }
        const langCache = cacheRef.current[lang];

        const missingSet = new Set<string>();
        for (const node of nodes) {
          const orig = originalsRef.current.get(node);
          if (!orig) continue;
          const trimmed = orig.trim();
          if (langCache[trimmed] === undefined) {
            missingSet.add(trimmed);
          }
        }

        const missing = Array.from(missingSet);
        if (missing.length > 0 && ApiHttpClient.isBackendConfigured()) {
          setTranslating(true);
          try {
            for (let i = 0; i < missing.length; i += 100) {
              if (cancelled) break;
              const batch = missing.slice(i, i + 100);
              const res = await ApiHttpClient.request(
                ApiEndpoints.TRANSLATE(),
                TranslateResSchema,
                {
                  method: 'POST',
                  body: { targetLang: lang, texts: batch },
                  timeoutMs: 15000,
                },
              );
              batch.forEach((src, idx) => {
                langCache[src] = res.translations[idx] ?? src;
              });
            }
            saveLocalCache(lang, langCache);
          } catch {
            // Keep existing text if translation request fails
          } finally {
            setTranslating(false);
          }
        }

        if (cancelled) return;
        for (const node of nodes) {
          const orig = originalsRef.current.get(node);
          if (!orig) continue;
          const trimmed = orig.trim();
          const translated = langCache[trimmed];
          if (translated) {
            const leading = orig.match(/^\s*/)?.[0] ?? '';
            const trailing = orig.match(/\s*$/)?.[0] ?? '';
            const nextVal = `${leading}${translated}${trailing}`;
            if (node.nodeValue !== nextVal) {
              node.nodeValue = nextVal;
            }
          }
        }
      } finally {
        applyingRef.current = false;
      }
    };

    void applyLanguage();

    const observer = new MutationObserver(() => {
      if (applyingRef.current || lang === 'en') return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void applyLanguage();
      }, 150);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => {
      cancelled = true;
      observer.disconnect();
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [lang, setTranslating]);

  return null;
}
