import type {
  CabPrefill,
  DemoSeedBundle,
  Journey,
  NextTrainsList,
  NotificationTimeline,
  ParsedPass,
  ParsedTicket,
  ProfileSummary,
  RouteGeometry,
  SleepSession,
  TdrPacket,
  TravelPass,
  WalkPace,
} from '@/schemas/railSchemas';

export interface JourneyClientService {
  bootstrapInitialData(): Promise<DemoSeedBundle | null>;
  getTrips(): Promise<Journey[]>;
  getTripById(tripId: string): Promise<Journey | null>;
  getRouteGeometry(trainNo: string): Promise<RouteGeometry | null>;
  scanTicketFile(file: File): Promise<ParsedTicket>;
  scanPassFile(file: File): Promise<ParsedPass>;
  getSampleTicket(): Promise<ParsedTicket>;
  saveParsedTicketAsJourney(ticket: ParsedTicket, walkPace?: WalkPace): Promise<Journey>;
  deleteTrip(tripId: string): Promise<Journey[]>;
  deleteTripLeg(tripId: string, legNumber: number): Promise<Journey[]>;
  applyDemoDelay(tripId: string, simulatedDelayMin: number): Promise<Journey>;
  evaluateTripLive(trip: Journey): Promise<Journey>;

  getSleepSession(tripId: string): Promise<SleepSession | null>;
  setDestinationAlarm(
    tripId: string,
    wakeLeadMin: number,
    alarmMode?: 'TIME' | 'STATION',
    wakeStopsBefore?: number,
  ): Promise<SleepSession | null>;
  acknowledgeWakeAlarm(tripId: string): Promise<SleepSession | null>;
  decrementEscalationTimer(tripId: string): Promise<SleepSession | null>;

  getCabPrefill(tripId: string, dropoffAddress?: string, exitGate?: string): Promise<CabPrefill | null>;

  getProfile(): Promise<ProfileSummary | null>;
  getPasses(): Promise<TravelPass[]>;
  upsertPass(pass: TravelPass): Promise<TravelPass[]>;
  deletePass(passId: string): Promise<TravelPass[]>;

  getNotifications(): Promise<NotificationTimeline | null>;
  markAlertRead(alertId: string): Promise<NotificationTimeline | null>;

  getNextTrains(fromStation?: string, toStation?: string, filter?: 'ALL' | 'DIRECT' | 'ONTIME'): Promise<NextTrainsList | null>;
  getTdrPacket(tripId?: string): Promise<TdrPacket | null>;
}
