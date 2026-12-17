import type {
  Journey,
  NotificationTimeline,
  ProfileSummary,
  QueuedGpsPing,
  RouteGeometry,
  SleepSession,
  TdrPacket,
  TravelPass,
} from '@/schemas/railSchemas';

export interface OfflineStoreRepository {
  getTrips(): Promise<Journey[]>;
  saveTrips(trips: Journey[]): Promise<void>;
  saveTrip(trip: Journey): Promise<void>;

  getGeometry(trainNo: string): Promise<RouteGeometry | null>;
  saveGeometry(geometry: RouteGeometry): Promise<void>;

  getSleepSession(tripId: string): Promise<SleepSession | null>;
  saveSleepSession(session: SleepSession): Promise<void>;

  getPasses(): Promise<TravelPass[]>;
  savePasses(passes: TravelPass[]): Promise<void>;
  upsertPass(pass: TravelPass): Promise<void>;
  deletePass(passId: string): Promise<void>;

  getProfile(): Promise<ProfileSummary | null>;
  saveProfile(profile: ProfileSummary): Promise<void>;

  getNotifications(): Promise<NotificationTimeline | null>;
  saveNotifications(timeline: NotificationTimeline): Promise<void>;

  getTdrPacket(tripId: string): Promise<TdrPacket | null>;
  saveTdrPacket(packet: TdrPacket): Promise<void>;

  enqueueGpsPing(ping: QueuedGpsPing): Promise<void>;
  getQueuedGpsPings(): Promise<QueuedGpsPing[]>;
  clearQueuedGpsPings(): Promise<void>;

  isSeeded(): Promise<boolean>;
  markSeeded(): Promise<void>;
}
