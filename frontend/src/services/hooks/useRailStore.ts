'use client';

import { create } from 'zustand';
import type {
  Journey,
  NotificationTimeline,
  ParsedTicket,
  ProfileSummary,
  RouteGeometry,
  SleepSession,
  TravelPass,
} from '@/schemas/railSchemas';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

interface RailState {
  loading: boolean;
  initialized: boolean;
  trips: Journey[];
  activeTripId: string | null;
  activeGeometry: RouteGeometry | null;
  draftTicket: ParsedTicket | null;
  profile: ProfileSummary | null;
  passes: TravelPass[];
  notifications: NotificationTimeline | null;
  sleepSession: SleepSession | null;
  errorMessage: string | null;

  initializeApp: (force?: boolean) => Promise<void>;
  setActiveTripId: (tripId: string) => Promise<void>;
  setDraftTicket: (ticket: ParsedTicket | null) => void;
  saveDraftTicket: (ticket: ParsedTicket) => Promise<Journey>;
  deleteTrip: (tripId: string) => Promise<void>;
  deleteTripLeg: (tripId: string, legNumber: number) => Promise<void>;
  applyDemoDelay: (tripId: string, delayMin: number) => Promise<Journey>;
  setDestinationAlarm: (
    tripId: string,
    wakeLeadMin: number,
    alarmMode?: 'TIME' | 'STATION',
    wakeStopsBefore?: number,
  ) => Promise<SleepSession | null>;
  acknowledgeSleepAlarm: (tripId: string) => Promise<void>;
  tickSleepEscalation: (tripId: string) => Promise<void>;
  upsertPass: (pass: TravelPass) => Promise<void>;
  deletePass: (passId: string) => Promise<void>;
  markAlertRead: (alertId: string) => Promise<void>;
}

export const useRailStore = create<RailState>((set, get) => ({
  loading: false,
  initialized: false,
  trips: [],
  activeTripId: null,
  activeGeometry: null,
  draftTicket: null,
  profile: null,
  passes: [],
  notifications: null,
  sleepSession: null,
  errorMessage: null,

  initializeApp: async (force = false) => {
    if (!force && (get().initialized || get().loading)) return;
    set({ loading: true, errorMessage: null });
    try {
      await journeyClientService.bootstrapInitialData();
      const [trips, profile, passes, notifications] = await Promise.all([
        journeyClientService.getTrips(),
        journeyClientService.getProfile(),
        journeyClientService.getPasses(),
        journeyClientService.getNotifications(),
      ]);

      const activeTrip = trips[0] ?? null;
      const [activeGeometry, sleepSession] = await Promise.all([
        activeTrip ? journeyClientService.getRouteGeometry(activeTrip.leg1.trainNo) : Promise.resolve(null),
        activeTrip ? journeyClientService.getSleepSession(activeTrip.tripId) : Promise.resolve(null),
      ]);

      set({
        loading: false,
        initialized: true,
        trips,
        activeTripId: activeTrip?.tripId ?? null,
        activeGeometry,
        profile,
        passes,
        notifications,
        sleepSession,
      });
    } catch (err) {
      set({
        loading: false,
        errorMessage: err instanceof Error ? err.message : 'Failed to initialize RailSaathi',
      });
    }
  },

  setActiveTripId: async (tripId: string) => {
    const trip = get().trips.find((t) => t.tripId === tripId) ?? (await journeyClientService.getTripById(tripId));
    if (!trip) return;
    const geom = await journeyClientService.getRouteGeometry(trip.leg1.trainNo);
    set({ activeTripId: trip.tripId, activeGeometry: geom });
    if (trip.leg2) {
      try {
        const evaluated = await journeyClientService.evaluateTripLive(trip);
        const currentTrips = get().trips;
        const nextTrips = currentTrips.some((t) => t.tripId === trip.tripId)
          ? currentTrips.map((t) => (t.tripId === trip.tripId ? evaluated : t))
          : [evaluated, ...currentTrips];
        const currentNotif = get().notifications;
        if (
          evaluated.leg2 &&
          (evaluated.riskLevel === 'MISSED' || evaluated.riskLevel === 'HIGH_RISK')
        ) {
          const alertId = `missed-${evaluated.tripId}-${evaluated.liveDelayMinutes}`;
          const existingEarlier = currentNotif?.earlierUpdates ?? [];
          const alreadyHas = existingEarlier.some((a) => a.alertId === alertId);
          const nextEarlier = alreadyHas
            ? existingEarlier
            : [
                {
                  alertId,
                  timeLabel: 'Just now',
                  title:
                    evaluated.riskLevel === 'MISSED'
                      ? `Missed ${evaluated.leg2.trainNo} ${evaluated.leg2.trainName}`
                      : `High Risk: ${evaluated.leg2.trainNo} ${evaluated.leg2.trainName}`,
                  description: `Leg 1 (${evaluated.leg1.trainNo}) delayed by ${evaluated.liveDelayMinutes}m. Check available trains from ${evaluated.leg2.fromStation} to ${evaluated.leg2.toStation}.`,
                  tone: 'error' as const,
                  read: false,
                },
                ...existingEarlier,
              ];
          set({
            trips: nextTrips,
            notifications: {
              updatedAgoLabel: 'Live',
              unreadCount: nextEarlier.filter((a) => !a.read).length,
              featuredCriticalAlert: {
                alertId,
                tripId: evaluated.tripId,
                badgeLabel:
                  evaluated.riskLevel === 'MISSED' ? 'Connection Missed' : 'High Risk Connection',
                headline: `You may miss ${evaluated.leg2.trainNo} ${evaluated.leg2.trainName}`,
                leg1Label: `Leg 1: ${evaluated.leg1.trainNo} ${evaluated.leg1.trainName}`,
                leg1Value: `+${evaluated.liveDelayMinutes}m late`,
                leg2Label: `Leg 2: ${evaluated.leg2.fromStation} → ${evaluated.leg2.toStation}`,
                leg2Value: `Dep ${evaluated.leg2.scheduledDeparture}`,
                pnr: evaluated.leg2.pnr || evaluated.pnr || 'N/A',
                platform: evaluated.leg2.platform || 'TBD',
              },
              earlierUpdates: nextEarlier,
            },
          });
        } else {
          set({ trips: nextTrips });
        }
      } catch {
        // Keep saved trip data if live evaluation fails
      }
    }
  },

  setDraftTicket: (ticket) => {
    if (typeof window !== 'undefined') {
      if (ticket) {
        window.sessionStorage.setItem('railsathi_draft_ticket', JSON.stringify(ticket));
      } else {
        window.sessionStorage.removeItem('railsathi_draft_ticket');
      }
    }
    set({ draftTicket: ticket });
  },

  saveDraftTicket: async (ticket) => {
    const saved = await journeyClientService.saveParsedTicketAsJourney(ticket);
    const trips = await journeyClientService.getTrips();
    const geom = await journeyClientService.getRouteGeometry(saved.leg1.trainNo);
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('railsathi_draft_ticket');
    }
    set({ trips, activeTripId: saved.tripId, activeGeometry: geom, draftTicket: null });
    return saved;
  },

  deleteTrip: async (tripId) => {
    const trips = await journeyClientService.deleteTrip(tripId);
    set({ trips });
  },

  deleteTripLeg: async (tripId, legNumber) => {
    const trips = await journeyClientService.deleteTripLeg(tripId, legNumber);
    set({ trips });
  },

  applyDemoDelay: async (tripId, delayMin) => {
    const updated = await journeyClientService.applyDemoDelay(tripId, delayMin);
    const currentTrips = get().trips;
    const nextTrips = currentTrips.some((t) => t.tripId === tripId)
      ? currentTrips.map((t) => (t.tripId === tripId ? updated : t))
      : [updated, ...currentTrips];

    const currentNotif = get().notifications;
    if (
      updated.leg2 &&
      (updated.riskLevel === 'MISSED' || updated.riskLevel === 'HIGH_RISK')
    ) {
      const alertId = `missed-${updated.tripId}-${updated.liveDelayMinutes}`;
      const existingEarlier = currentNotif?.earlierUpdates ?? [];
      const alreadyHas = existingEarlier.some((a) => a.alertId === alertId);
      const nextEarlier = alreadyHas
        ? existingEarlier
        : [
            {
              alertId,
              timeLabel: 'Just now',
              title:
                updated.riskLevel === 'MISSED'
                  ? `Missed ${updated.leg2.trainNo} ${updated.leg2.trainName}`
                  : `High Risk: ${updated.leg2.trainNo} ${updated.leg2.trainName}`,
              description: `Leg 1 (${updated.leg1.trainNo}) delayed by ${updated.liveDelayMinutes}m. Check available trains from ${updated.leg2.fromStation} to ${updated.leg2.toStation}.`,
              tone: 'error' as const,
              read: false,
            },
            ...existingEarlier,
          ];
      set({
        trips: nextTrips,
        notifications: {
          updatedAgoLabel: 'Just now',
          unreadCount: nextEarlier.filter((a) => !a.read).length,
          featuredCriticalAlert: {
            alertId,
            tripId: updated.tripId,
            badgeLabel:
              updated.riskLevel === 'MISSED' ? 'Connection Missed' : 'High Risk Connection',
            headline: `You may miss ${updated.leg2.trainNo} ${updated.leg2.trainName}`,
            leg1Label: `Leg 1: ${updated.leg1.trainNo} ${updated.leg1.trainName}`,
            leg1Value: `+${updated.liveDelayMinutes}m late`,
            leg2Label: `Leg 2: ${updated.leg2.fromStation} → ${updated.leg2.toStation}`,
            leg2Value: `Dep ${updated.leg2.scheduledDeparture}`,
            pnr: updated.leg2.pnr || updated.pnr || 'N/A',
            platform: updated.leg2.platform || 'TBD',
          },
          earlierUpdates: nextEarlier,
        },
      });
    } else {
      set({
        trips: nextTrips,
        notifications: currentNotif
          ? { ...currentNotif, featuredCriticalAlert: null }
          : currentNotif,
      });
    }
    return updated;
  },

  setDestinationAlarm: async (tripId, wakeLeadMin, alarmMode = 'TIME', wakeStopsBefore = 2) => {
    const updated = await journeyClientService.setDestinationAlarm(
      tripId,
      wakeLeadMin,
      alarmMode,
      wakeStopsBefore,
    );
    if (updated) {
      set({ sleepSession: updated });
    }
    return updated;
  },

  acknowledgeSleepAlarm: async (tripId) => {
    const current = get().sleepSession;
    if (current) {
      set({
        sleepSession: { ...current, acknowledged: true, escalationSecondsLeft: 0 },
      });
    }
    const updated = await journeyClientService.acknowledgeWakeAlarm(tripId);
    if (updated) {
      set({ sleepSession: updated });
    }
  },

  tickSleepEscalation: async (tripId) => {
    const updated = await journeyClientService.decrementEscalationTimer(tripId);
    if (updated) {
      set({ sleepSession: updated });
    }
  },

  upsertPass: async (pass) => {
    const passes = await journeyClientService.upsertPass(pass);
    const notifications = await journeyClientService.getNotifications();
    set({ passes, notifications });
  },

  deletePass: async (passId) => {
    const passes = await journeyClientService.deletePass(passId);
    const notifications = await journeyClientService.getNotifications();
    set({ passes, notifications });
  },

  markAlertRead: async (alertId) => {
    const notifications = await journeyClientService.markAlertRead(alertId);
    set({ notifications });
  },
}));
