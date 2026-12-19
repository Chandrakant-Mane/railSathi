'use client';

import { useState } from 'react';
import Link from 'next/link';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { EditPassSheet } from '@/components/sheets/EditPassSheet';
import type { TravelPass } from '@/schemas/railSchemas';
import { useAuthStore } from '@/services/hooks/useAuthStore';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

function mapPassTypeLabel(rawType?: string | null, sourceType?: string | null): string {
  if (rawType === 'IRCTC_ETICKET') return 'IRCTC Reserved E-Ticket';
  if (sourceType && sourceType.toLowerCase().includes('quarterly')) {
    return 'Quarterly UTS Season';
  }
  return 'Monthly UTS Season';
}

export default function PassesProfilePage() {
  const { user: authUser, logout } = useAuthStore();
  const { profile, passes, upsertPass, deletePass } = useRailStore();
  const [editingPass, setEditingPass] = useState<TravelPass | null>(null);
  const [qrModalPass, setQrModalPass] = useState<TravelPass | null>(null);
  const [scanningPass, setScanningPass] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const handlePassUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningPass(true);
    setScanError(null);
    try {
      const parsed = await journeyClientService.scanPassFile(file);
      const passTypeLabel = mapPassTypeLabel(parsed.passType, parsed.sourceType);
      const validUntil = parsed.expiryDate ?? '';
      const passId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `pass_${crypto.randomUUID().slice(0, 8)}`
          : `pass_${Date.now()}`;

      setEditingPass({
        passId,
        title: parsed.sourceType || passTypeLabel,
        routeLabel: `${parsed.fromStation} ↔ ${parsed.toStation} • ${passTypeLabel}`,
        fromStation: parsed.fromStation,
        toStation: parsed.toStation,
        passType: passTypeLabel,
        passCodeLabel: 'Pass Type',
        passCodeValue: passTypeLabel,
        secondaryLabel: 'Valid Until',
        secondaryValue: validUntil,
        validUntil,
        statusLabel: 'Pending Save',
        statusTone: 'warning',
        footerHint: 'Scanned pass',
        actionType: 'QR',
        remindOption: envConfig.passReminderOptions.join(',') || '3 days,1 day,Morning-of',
        autoExtracted: parsed.autoExtracted,
      });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not scan pass');
    } finally {
      setScanningPass(false);
    }
  };

  return (
    <>
      <AppHeader
        title="Passes & Profile"
        rightSlot={
          profile?.irctcLinked ? (
            <span
              role="status"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-emerald-container text-light-on-emerald-container font-label text-label-sm shrink-0"
            >
              <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                verified
              </span>
              <span>IRCTC Linked</span>
            </span>
          ) : undefined
        }
      />

      <AuthGuard>
      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-xl">
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0">
            <div className="w-12 h-12 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0 font-headline text-title-md">
              {authUser?.initials ?? profile?.initials ?? 'RS'}
            </div>
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <h2 className="font-title text-title-md text-light-on-surface">
                {authUser?.fullName ?? profile?.fullName ?? 'Traveler'}
              </h2>
              <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {authUser ? `${authUser.phone || authUser.email}` : profile ? `${profile.maskedPhone} • ${profile.walletStatus}` : 'Loading profile…'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="px-gutter-md py-1.5 rounded-md border border-light-outline-variant font-label text-label-sm text-light-error hover:bg-light-error-container/40 shrink-0"
          >
            Sign Out
          </button>
        </section>

        <section className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Rail Passes
            </h2>
            <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
              {passes.length} saved
            </span>
          </div>

          {passes.length === 0 && (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No saved passes yet. Scan a season pass to track its expiry date.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {passes.map((pass) => {
            const statusStyle =
              pass.statusTone === 'success'
                ? 'bg-light-emerald-container text-light-on-emerald-container'
                : pass.statusTone === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-light-amber-container text-light-on-amber-container';

            return (
              <article
                key={pass.passId}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
              >
                <header className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex flex-col gap-gutter-xs">
                    <button
                      type="button"
                      onClick={() => setEditingPass(pass)}
                      className="text-left font-title text-title-md text-light-on-surface hover:text-light-primary transition-colors"
                    >
                      {pass.title}
                    </button>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {pass.routeLabel}
                    </p>
                  </div>
                  <span
                    role="status"
                    className={`inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-sm shrink-0 ${statusStyle}`}
                  >
                    {pass.statusLabel}
                  </span>
                </header>

                <div className="grid grid-cols-2 gap-gutter-sm bg-light-surface-container-low rounded-md p-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {pass.passCodeLabel}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                      {pass.passCodeValue}
                    </span>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {pass.secondaryLabel}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                      {pass.secondaryValue}
                    </span>
                  </div>
                </div>

                <footer className="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => setEditingPass(pass)}
                    className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary text-left"
                  >
                    {pass.footerHint} • Edit
                  </button>

                  {pass.actionType === 'QR' ? (
                    <button
                      type="button"
                      onClick={() => setQrModalPass(pass)}
                      className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-md bg-light-primary-container text-light-on-primary-container font-label text-label-md hover:opacity-90 shrink-0"
                    >
                      <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                        qr_code_2
                      </span>
                      <span>View QR</span>
                    </button>
                  ) : (
                    <Link
                      href={
                        pass.linkedTripId
                          ? APP_ROUTES.TRACK_DETAIL(pass.linkedTripId)
                          : APP_ROUTES.TRACK
                      }
                      className="inline-flex items-center gap-gutter-xs font-label text-label-md text-light-primary hover:underline shrink-0"
                    >
                      <span>Live Status →</span>
                    </Link>
                  )}
                </footer>
              </article>
            );
          })}
          </div>
        </section>

        <section className="flex flex-col gap-gutter-sm">
          <label className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 transition-colors duration-state-change ease-state-change cursor-pointer">
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              document_scanner
            </span>
            <span>{scanningPass ? 'Reading pass…' : 'Scan Season Pass'}</span>
            <input
              type="file"
              accept={envConfig.docAllowedMimeTypes.join(',')}
              onChange={handlePassUpload}
              disabled={scanningPass}
              className="sr-only"
            />
          </label>
          {scanError && (
            <p role="alert" className="font-body text-body-sm text-light-error text-center">
              {scanError}
            </p>
          )}
          <Link
            href={APP_ROUTES.SCAN}
            className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span>Add Train Ticket</span>
          </Link>
        </section>
      </main>
      </AuthGuard>

      {editingPass && (
        <EditPassSheet
          pass={editingPass}
          onClose={() => setEditingPass(null)}
          onSave={upsertPass}
          onDelete={deletePass}
        />
      )}

      {qrModalPass && (
        <div className="fixed inset-0 z-40 max-w-md mx-auto bg-light-on-surface/50 flex items-center justify-center p-gutter-lg">
          <div className="w-full bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-xl shadow-lg flex flex-col items-center gap-gutter-md text-center">
            <div className="w-full flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                UTS Pass QR
              </h2>
              <button
                type="button"
                onClick={() => setQrModalPass(null)}
                className="w-8 h-8 rounded-full bg-light-surface-container-low flex items-center justify-center text-light-on-surface"
              >
                <span className="material-symbols-outlined text-title-md">close</span>
              </button>
            </div>
            <div className="w-44 h-44 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center">
              <span className="material-symbols-outlined text-[96px] text-light-on-surface">
                qr_code_2
              </span>
            </div>
            <p className="font-mono text-mono-sm text-light-on-surface-variant break-all">
              {qrModalPass.qrPayload ?? qrModalPass.passCodeValue}
            </p>
          </div>
        </div>
      )}

      <BottomTabBar activeTab="availability" />
    </>
  );
}
