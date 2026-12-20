'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { APP_ROUTES } from '@/constant/appConstants';
import { useRailStore } from '@/services/hooks/useRailStore';

export type NavTabKey = 'home' | 'track' | 'camera' | 'availability' | 'notification';

interface BottomTabBarProps {
  activeTab?: NavTabKey;
}

export function BottomTabBar({ activeTab }: BottomTabBarProps) {
  const pathname = usePathname();
  const unreadCount = useRailStore((s) => s.notifications?.unreadCount ?? 0);

  const resolvedTab: NavTabKey =
    activeTab ??
    (pathname.startsWith(APP_ROUTES.TRACK) || pathname.startsWith(APP_ROUTES.CABS)
      ? 'track'
      : pathname.startsWith(APP_ROUTES.SCAN)
        ? 'camera'
        : pathname.startsWith(APP_ROUTES.SEARCH) ||
            pathname.startsWith(APP_ROUTES.NEXT_TRAINS) ||
            pathname.startsWith(APP_ROUTES.PASSES) ||
            pathname.startsWith(APP_ROUTES.COMMUTE)
          ? 'availability'
          : pathname.startsWith(APP_ROUTES.ALERTS)
            ? 'notification'
            : 'home');

  return (
    <nav
      data-component-id="tabs-with-icon"
      data-component-type="tabs"
      data-component-variant="with-icon"
      aria-label="Primary Navigation"
      className="fixed bottom-0 inset-x-0 z-30 max-w-md md:max-w-5xl mx-auto grid grid-cols-5 items-end bg-light-surface-container-lowest/85 backdrop-blur-md border-t md:border-x border-light-outline-variant px-gutter-sm pt-gutter-sm pb-gutter-md shadow-sm"
    >
      <Link
        href={APP_ROUTES.HOME}
        aria-current={resolvedTab === 'home' ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-gutter-xs ${
          resolvedTab === 'home'
            ? 'text-light-primary'
            : 'text-light-outline hover:text-light-on-surface'
        }`}
      >
        <span
          className="material-symbols-outlined text-headline-md"
          style={resolvedTab === 'home' ? { fontVariationSettings: "'FILL' 1" } : undefined}
          aria-hidden="true"
        >
          home
        </span>
        <span className="font-label text-label-sm">Home</span>
      </Link>

      <Link
        href={APP_ROUTES.TRACK}
        aria-current={resolvedTab === 'track' ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-gutter-xs ${
          resolvedTab === 'track'
            ? 'text-light-primary'
            : 'text-light-outline hover:text-light-on-surface'
        }`}
      >
        <span
          className="material-symbols-outlined text-headline-md"
          style={resolvedTab === 'track' ? { fontVariationSettings: "'FILL' 1" } : undefined}
          aria-hidden="true"
        >
          train
        </span>
        <span className="font-label text-label-sm">Track</span>
      </Link>

      <Link
        href={APP_ROUTES.SCAN}
        aria-current={resolvedTab === 'camera' ? 'page' : undefined}
        className="flex flex-col items-center justify-center gap-gutter-xs -mt-gutter-lg"
      >
        <span
          className={`w-12 h-12 rounded-full bg-light-primary text-light-on-primary shadow-md flex items-center justify-center ${
            resolvedTab === 'camera' ? 'ring-4 ring-light-primary-container' : ''
          }`}
        >
          <span
            className="material-symbols-outlined text-headline-md"
            style={resolvedTab === 'camera' ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            photo_camera
          </span>
        </span>
        <span
          className={`font-label text-label-sm ${
            resolvedTab === 'camera' ? 'text-light-primary' : 'text-light-outline'
          }`}
        >
          Camera
        </span>
      </Link>

      <Link
        href={APP_ROUTES.SEARCH}
        aria-current={resolvedTab === 'availability' ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-gutter-xs ${
          resolvedTab === 'availability'
            ? 'text-light-primary'
            : 'text-light-outline hover:text-light-on-surface'
        }`}
      >
        <span
          className="material-symbols-outlined text-headline-md"
          style={resolvedTab === 'availability' ? { fontVariationSettings: "'FILL' 1" } : undefined}
          aria-hidden="true"
        >
          search
        </span>
        <span className="font-label text-label-sm">Search</span>
      </Link>

      <Link
        href={APP_ROUTES.ALERTS}
        aria-current={resolvedTab === 'notification' ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-gutter-xs relative ${
          resolvedTab === 'notification'
            ? 'text-light-primary'
            : 'text-light-outline hover:text-light-on-surface'
        }`}
      >
        <span className="relative inline-flex">
          <span
            className="material-symbols-outlined text-headline-md"
            style={resolvedTab === 'notification' ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            notifications
          </span>
          {unreadCount > 0 && (
            <span className="w-2 h-2 rounded-full bg-light-error absolute top-0 right-0" />
          )}
        </span>
        <span className="font-label text-label-sm">Notification</span>
      </Link>
    </nav>
  );
}
