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

  initializeApp: () => Promise<void>;
  setActiveTripId: (tripId: string) => Promise<void>;
  setDraftTicket: (ticket: ParsedTicket | null) => void;
  saveDraftTicket: (ticket: ParsedTicket, wakeLeadMin?: number) => Promise<Journey>;
  updateWakeLeadMin: (tripId: string, wakeLeadMin: number) => Promise<void>;
  deleteTrip: (tripId: string) => Promise<void>;
  deleteTripLeg: (tripId: string, legNumber: number) => Promise<void>;
  applyDemoDelay: (tripId: string, delayMin: number) => Promise<Journey>;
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

  initializeApp: async () => {
    if (get().initialized || get().loading) return;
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

  saveDraftTicket: async (ticket, wakeLeadMin) => {
    const saved = await journeyClientService.saveParsedTicketAsJourney(
      ticket,
      'STANDARD',
      wakeLeadMin,
    );
    const [trips, geom, sleepSession] = await Promise.all([
      journeyClientService.getTrips(),
      journeyClientService.getRouteGeometry(saved.leg1.trainNo),
      journeyClientService.getSleepSession(saved.tripId),
    ]);
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('railsathi_draft_ticket');
    }
    set({
      trips,
      activeTripId: saved.tripId,
      activeGeometry: geom,
      sleepSession: sleepSession ?? get().sleepSession,
      draftTicket: null,
    });
    return saved;
  },

  updateWakeLeadMin: async (tripId, wakeLeadMin) => {
    const current = get().sleepSession;
    if (current) {
      set({ sleepSession: { ...current, wakeLeadMin } });
    }
    const updated = await journeyClientService.updateWakeLeadMin(tripId, wakeLeadMin);
    if (updated) {
      set({ sleepSession: updated });
    }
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
    const trips = await journeyClientService.getTrips();
    set({ trips });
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
    if (get().sleepSession?.acknowledged) return;
    const updated = await journeyClientService.decrementEscalationTimer(tripId);
    if (updated && !get().sleepSession?.acknowledged) {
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
