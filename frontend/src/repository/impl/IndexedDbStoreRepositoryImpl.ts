import { openDB, type IDBPDatabase } from 'idb';
import { IDB_CONFIG } from '@/constant/appConstants';
import type { OfflineStoreRepository } from '@/repository/interfaces/OfflineStoreRepository';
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

export class IndexedDbStoreRepositoryImpl implements OfflineStoreRepository {
  private dbPromise: Promise<IDBPDatabase> | null = null;

  private getDb(): Promise<IDBPDatabase> {
    if (typeof window === 'undefined') {
      return Promise.reject(new Error('IndexedDB is only available in browser context'));
    }
    if (!this.dbPromise) {
      this.dbPromise = openDB(IDB_CONFIG.DB_NAME, IDB_CONFIG.DB_VERSION, {
        upgrade(db) {
          const stores = Object.values(IDB_CONFIG.STORES);
          for (const storeName of stores) {
            if (!db.objectStoreNames.contains(storeName)) {
              const keyPath =
                storeName === IDB_CONFIG.STORES.TRIPS
                  ? 'tripId'
                  : storeName === IDB_CONFIG.STORES.GEOMETRIES
                    ? 'trainNo'
                    : storeName === IDB_CONFIG.STORES.SLEEP_SESSIONS
                      ? 'tripId'
                      : storeName === IDB_CONFIG.STORES.PASSES
                        ? 'passId'
                        : storeName === IDB_CONFIG.STORES.TDR_PACKETS
                          ? 'tripId'
                          : storeName === IDB_CONFIG.STORES.GPS_QUEUE
                            ? 'id'
                            : undefined;
              db.createObjectStore(storeName, keyPath ? { keyPath } : undefined);
            }
          }
        },
      });
    }
    return this.dbPromise;
  }

  public async getTrips(): Promise<Journey[]> {
    const db = await this.getDb();
    return db.getAll(IDB_CONFIG.STORES.TRIPS);
  }

  public async saveTrips(trips: Journey[]): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(IDB_CONFIG.STORES.TRIPS, 'readwrite');
    await tx.store.clear();
    for (const trip of trips) {
      await tx.store.put(trip);
    }
    await tx.done;
  }

  public async saveTrip(trip: Journey): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.TRIPS, trip);
  }

  public async getGeometry(trainNo: string): Promise<RouteGeometry | null> {
    const db = await this.getDb();
    return (await db.get(IDB_CONFIG.STORES.GEOMETRIES, trainNo)) ?? null;
  }

  public async saveGeometry(geometry: RouteGeometry): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.GEOMETRIES, geometry);
  }

  public async getSleepSession(tripId: string): Promise<SleepSession | null> {
    const db = await this.getDb();
    return (await db.get(IDB_CONFIG.STORES.SLEEP_SESSIONS, tripId)) ?? null;
  }

  public async saveSleepSession(session: SleepSession): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.SLEEP_SESSIONS, session);
  }

  public async getPasses(): Promise<TravelPass[]> {
    const db = await this.getDb();
    return db.getAll(IDB_CONFIG.STORES.PASSES);
  }

  public async savePasses(passes: TravelPass[]): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(IDB_CONFIG.STORES.PASSES, 'readwrite');
    await tx.store.clear();
    for (const pass of passes) {
      await tx.store.put(pass);
    }
    await tx.done;
  }

  public async upsertPass(pass: TravelPass): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.PASSES, pass);
  }

  public async deletePass(passId: string): Promise<void> {
    const db = await this.getDb();
    await db.delete(IDB_CONFIG.STORES.PASSES, passId);
  }

  public async getProfile(): Promise<ProfileSummary | null> {
    const db = await this.getDb();
    return (await db.get(IDB_CONFIG.STORES.PROFILE, 'me')) ?? null;
  }

  public async saveProfile(profile: ProfileSummary): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.PROFILE, profile, 'me');
  }

  public async getNotifications(): Promise<NotificationTimeline | null> {
    const db = await this.getDb();
    return (await db.get(IDB_CONFIG.STORES.ALERTS, 'timeline')) ?? null;
  }

  public async saveNotifications(timeline: NotificationTimeline): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.ALERTS, timeline, 'timeline');
  }

  public async getTdrPacket(tripId: string): Promise<TdrPacket | null> {
    const db = await this.getDb();
    return (await db.get(IDB_CONFIG.STORES.TDR_PACKETS, tripId)) ?? null;
  }

  public async saveTdrPacket(packet: TdrPacket): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.TDR_PACKETS, packet);
  }

  public async enqueueGpsPing(ping: QueuedGpsPing): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.GPS_QUEUE, ping);
  }

  public async getQueuedGpsPings(): Promise<QueuedGpsPing[]> {
    const db = await this.getDb();
    return db.getAll(IDB_CONFIG.STORES.GPS_QUEUE);
  }

  public async clearQueuedGpsPings(): Promise<void> {
    const db = await this.getDb();
    await db.clear(IDB_CONFIG.STORES.GPS_QUEUE);
  }

  public async isSeeded(): Promise<boolean> {
    const db = await this.getDb();
    const val = await db.get(IDB_CONFIG.STORES.META, 'seeded');
    return val === true;
  }

  public async markSeeded(): Promise<void> {
    const db = await this.getDb();
    await db.put(IDB_CONFIG.STORES.META, true, 'seeded');
  }
}

export const offlineStoreRepo = new IndexedDbStoreRepositoryImpl();
