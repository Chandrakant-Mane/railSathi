'use client';

import { useState } from 'react';
import { envConfig } from '@/config/envConfig';
import { PASS_TYPE_OPTIONS } from '@/constant/appConstants';
import type { TravelPass } from '@/schemas/railSchemas';

interface EditPassSheetProps {
  pass: TravelPass;
  onClose: () => void;
  onSave: (updated: TravelPass) => Promise<void>;
  onDelete: (passId: string) => Promise<void>;
}

export function EditPassSheet({ pass, onClose, onSave, onDelete }: EditPassSheetProps) {
  const [fromStation, setFromStation] = useState(pass.fromStation);
  const [toStation, setToStation] = useState(pass.toStation);
  const [passType, setPassType] = useState(pass.passType);
  const [validUntil, setValidUntil] = useState(pass.validUntil);
  const [remindOption, setRemindOption] = useState(pass.remindOption);
  const [saving, setSaving] = useState(false);

  const selectedOptions = remindOption
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const toggleRemindOption = (option: string) => {
    const exists = selectedOptions.includes(option);
    const next = exists
      ? selectedOptions.filter((o) => o !== option)
      : [...selectedOptions, option];
    // Preserve canonical chip order and require at least one active reminder
    const ordered = envConfig.passReminderOptions.filter((opt) => next.includes(opt));
    if (ordered.length > 0) {
      setRemindOption(ordered.join(','));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...pass,
        fromStation,
        toStation,
        passType,
        validUntil,
        remindOption,
        routeLabel: `${fromStation} ↔ ${toStation} • ${passType}`,
        secondaryValue: validUntil,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await onDelete(pass.passId);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 max-w-md mx-auto bg-light-on-surface/40 flex flex-col justify-end">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        className="w-full bg-light-surface-container-lowest rounded-t-xl border-t border-light-outline-variant pt-gutter-md pb-gutter-xl shadow-lg flex flex-col"
      >
        <div
          className="w-10 h-1 rounded-full bg-light-surface-container-high mx-auto mb-gutter-md"
          aria-hidden="true"
        />

        <header className="px-page-margin pb-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <h2 id="sheet-title" className="font-headline text-headline-md text-light-on-surface">
            Pass Details
          </h2>
          <div className="flex items-center gap-gutter-sm shrink-0">
            {pass.autoExtracted && (
              <span
                role="status"
                className="inline-flex items-center px-gutter-md py-gutter-xs rounded-full bg-light-emerald-container text-light-on-emerald-container font-label text-label-sm whitespace-nowrap"
              >
                Scanned
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-outline hover:text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="px-page-margin pt-gutter-lg flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                From Station
              </span>
              <input
                type="text"
                value={fromStation}
                onChange={(e) => setFromStation(e.target.value)}
                required
                className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                To Station
              </span>
              <input
                type="text"
                value={toStation}
                onChange={(e) => setToStation(e.target.value)}
                required
                className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Pass Type
            </span>
            <select
              value={passType}
              onChange={(e) => setPassType(e.target.value)}
              className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
            >
              {PASS_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Valid Until
            </span>
            <input
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              required
              className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
            />
          </label>

          <div className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Remind Me (Select one or more)
            </span>
            <div className="flex flex-wrap items-center gap-gutter-sm" role="group" aria-label="Remind Me">
              {envConfig.passReminderOptions.map((option) => {
                const isActive = selectedOptions.includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => toggleRemindOption(option)}
                    className={`px-gutter-lg py-gutter-xs rounded-full font-label text-label-md transition-colors duration-state-change ease-state-change ${
                      isActive
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-background text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col items-center gap-gutter-md pt-gutter-sm">
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-lg bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 active:scale-95 transition-colors duration-state-change ease-state-change disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Pass'}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="inline-flex items-center justify-center px-gutter-md py-gutter-xs font-label text-label-md text-light-error hover:underline rounded-sm"
            >
              Delete Pass
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
