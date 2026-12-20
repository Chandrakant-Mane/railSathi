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

function buildNotificationsForJourney(
  journey: Journey,
  currentNotif: NotificationTimeline | null,
  clearFeaturedIfSafe = false,
): NotificationTimeline | null {
  const delayMins = Math.max(journey.liveDelayMinutes ?? 0, journey.leg1?.delayMinutes ?? 0);
  const existingEarlier = currentNotif?.earlierUpdates ?? [];

  if (journey.leg2) {
    const isCritical = journey.riskLevel === 'MISSED' || journey.riskLevel === 'HIGH_RISK';
    const isDelayed = delayMins >= 1;
    if (!isCritical && !isDelayed) {
      return clearFeaturedIfSafe && currentNotif
        ? { ...currentNotif, featuredCriticalAlert: null }
        : currentNotif;
    }

    const alertId = `missed-${journey.tripId}-${journey.riskLevel}-${delayMins}`;
    const alreadyHas = existingEarlier.some((a) => a.alertId === alertId);
    const title =
      journey.riskLevel === 'MISSED'
        ? `Missed ${journey.leg2.trainNo} ${journey.leg2.trainName}`
        : journey.riskLevel === 'HIGH_RISK'
          ? `High Risk: ${journey.leg2.trainNo} ${journey.leg2.trainName}`
          : `Delayed (+${delayMins}m): ${journey.leg1.trainNo} ${journey.leg1.trainName}`;
    const badgeLabel =
      journey.riskLevel === 'MISSED'
        ? 'Connection Missed'
        : journey.riskLevel === 'HIGH_RISK'
          ? 'High Risk Connection'
          : `Train Delayed (+${delayMins}m)`;
    const headline = isCritical
      ? `You may miss ${journey.leg2.trainNo} ${journey.leg2.trainName}`
      : `Leg 1 delayed +${delayMins}m before ${journey.leg2.trainNo} ${journey.leg2.trainName}`;

    const nextEarlier = alreadyHas
      ? existingEarlier
      : [
          {
            alertId,
            timeLabel: 'Just now',
            title,
            description: `Leg 1 (${journey.leg1.trainNo}) delayed by ${delayMins}m. Check available trains from ${journey.leg2.fromStation} to ${journey.leg2.toStation}.`,
            tone: (isCritical ? 'error' : 'warning') as 'error' | 'warning',
            read: false,
          },
          ...existingEarlier,
        ];

    return {
      updatedAgoLabel: 'Just now',
      unreadCount: nextEarlier.filter((a) => !a.read).length,
      featuredCriticalAlert: {
        alertId,
        tripId: journey.tripId,
        badgeLabel,
        headline,
        leg1Label: `Leg 1: ${journey.leg1.trainNo} ${journey.leg1.trainName}`,
        leg1Value: delayMins > 0 ? `+${delayMins}m late` : journey.leg1.estimatedTime,
        leg2Label: `Leg 2: ${journey.leg2.fromStation} → ${journey.leg2.toStation}`,
        leg2Value: `Dep ${journey.leg2.scheduledDeparture}`,
        pnr: journey.leg2.pnr || journey.pnr || 'N/A',
        platform: journey.leg2.platform || 'TBD',
      },
      earlierUpdates: nextEarlier,
    };
  }

  if (delayMins >= 1) {
    const alertId = `delay-${journey.tripId}-${delayMins}`;
    const alreadyHas = existingEarlier.some((a) => a.alertId === alertId);
    const nextEarlier = alreadyHas
      ? existingEarlier
      : [
          {
            alertId,
            timeLabel: 'Just now',
            title: `${journey.leg1.trainNo} ${journey.leg1.trainName} delayed +${delayMins}m`,
            description: `Running ${delayMins}m late toward ${journey.leg1.toStation}.`,
            tone: 'warning' as const,
            read: false,
          },
          ...existingEarlier,
        ];

    return {
      updatedAgoLabel: 'Just now',
      unreadCount: nextEarlier.filter((a) => !a.read).length,
      featuredCriticalAlert: currentNotif?.featuredCriticalAlert ?? null,
      earlierUpdates: nextEarlier,
    };
  }

  return clearFeaturedIfSafe && currentNotif
    ? { ...currentNotif, featuredCriticalAlert: null }
    : currentNotif;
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
        const nextNotifications = buildNotificationsForJourney(evaluated, get().notifications);
        set({
          trips: nextTrips,
          ...(nextNotifications ? { notifications: nextNotifications } : {}),
        });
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

    const nextNotifications = buildNotificationsForJourney(updated, get().notifications, true);
    set({
      trips: nextTrips,
      notifications: nextNotifications,
    });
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
