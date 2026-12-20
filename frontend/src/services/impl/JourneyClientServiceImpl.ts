import { z } from 'zod';
import { envConfig } from '@/config/envConfig';
import { ApiClientError } from '@/exception/ApiClientError';
import { ApiEndpoints } from '@/http/ApiEndpoints';
import { ApiHttpClient } from '@/http/ApiHttpClient';
import { offlineStoreRepo } from '@/repository/impl/IndexedDbStoreRepositoryImpl';
import {
  CabPrefillSchema,
  DemoSeedBundleSchema,
  JourneySchema,
  NextTrainsListSchema,
  NotificationTimelineSchema,
  ParsedPassSchema,
  ParsedTicketSchema,
  ProfileSummarySchema,
  RouteGeometrySchema,
  SleepSessionSchema,
  TdrPacketSchema,
  TravelPassSchema,
  type CabPrefill,
  type DemoSeedBundle,
  type Journey,
  type NextTrainsList,
  type NotificationTimeline,
  type ParsedPass,
  type ParsedTicket,
  type ProfileSummary,
  type RiskLevel,
  type RouteGeometry,
  type SleepSession,
  type TdrPacket,
  type TravelPass,
  type WalkPace,
} from '@/schemas/railSchemas';
import type { JourneyClientService } from '@/services/interfaces/JourneyClientService';
import { buildCabDeepLink } from '@/util/timeFormatUtil';

export class JourneyClientServiceImpl implements JourneyClientService {
  private cachedSeed: DemoSeedBundle | null = null;

  private async fetchDemoSeed(): Promise<DemoSeedBundle | null> {
    if (this.cachedSeed) return this.cachedSeed;
    if (!envConfig.demoModeDefault) return null;

    const res = await fetch(envConfig.demoSeedUrl, { cache: 'no-store' });
    if (!res.ok) {
      throw new ApiClientError('Unable to load demo seed manifest', res.status, 'SEED_LOAD_ERROR');
    }
    const json = await res.json();
    const parsed = DemoSeedBundleSchema.parse(json);
    this.cachedSeed = parsed;
    return parsed;
  }

  public async bootstrapInitialData(): Promise<DemoSeedBundle | null> {
    if (typeof window === 'undefined') return null;

    const alreadySeeded = await offlineStoreRepo.isSeeded();
    if (!alreadySeeded) {
      const seed = await this.fetchDemoSeed();
      if (seed) {
        await offlineStoreRepo.saveProfile(seed.profile);
        await offlineStoreRepo.savePasses(seed.passes);
        await offlineStoreRepo.saveTrips(seed.trips);
        for (const geom of Object.values(seed.geometries)) {
          await offlineStoreRepo.saveGeometry(geom);
        }
        await offlineStoreRepo.saveSleepSession(seed.sleepSession);
        await offlineStoreRepo.saveNotifications(seed.notifications);
        await offlineStoreRepo.saveTdrPacket(seed.tdrPacket);
        await offlineStoreRepo.markSeeded();
        return seed;
      }
    }
    return this.fetchDemoSeed();
  }

  public async getTrips(): Promise<Journey[]> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const trips = await ApiHttpClient.request(
          ApiEndpoints.TRIPS(),
          z.array(JourneySchema),
        );
        await offlineStoreRepo.saveTrips(trips);
        return trips;
      } catch {
        // Fallback cleanly to offline IndexedDB cache
      }
    }
    await this.bootstrapInitialData();
    return offlineStoreRepo.getTrips();
  }

  public async getTripById(tripId: string): Promise<Journey | null> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const trip = await ApiHttpClient.request(
          ApiEndpoints.TRIP_DETAIL(tripId),
          JourneySchema,
        );
        await offlineStoreRepo.saveTrip(trip);
        return trip;
      } catch {
        // Fallback cleanly to offline cache
      }
    }
    const trips = await this.getTrips();
    return trips.find((t) => t.tripId === tripId) ?? trips[0] ?? null;
  }

  public async getRouteGeometry(trainNo: string): Promise<RouteGeometry | null> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const geom = await ApiHttpClient.request(
          ApiEndpoints.TRAIN_GEOMETRY(trainNo),
          RouteGeometrySchema,
        );
        await offlineStoreRepo.saveGeometry(geom);
        return geom;
      } catch {
        // Fallback cleanly to IndexedDB geometry cache
      }
    }
    await this.bootstrapInitialData();
    const cached = await offlineStoreRepo.getGeometry(trainNo);
    if (cached) return cached;
    const seed = await this.fetchDemoSeed();
    if (!seed) return null;
    const firstKey = Object.keys(seed.geometries)[0];
    return firstKey ? seed.geometries[firstKey] : null;
  }

  private async uploadDocumentForPresign(
    file: File,
  ): Promise<{ documentId: string; s3Key: string }> {
    if (!envConfig.docAllowedMimeTypes.includes(file.type)) {
      throw new ApiClientError(
        `Unsupported file type (${file.type}). Allowed: ${envConfig.docAllowedMimeTypes.join(', ')}`,
        400,
        'UNSUPPORTED_MIME',
      );
    }
    if (file.size > envConfig.docMaxFileBytes) {
      throw new ApiClientError(
        `File exceeds maximum size limit of ${Math.round(envConfig.docMaxFileBytes / (1024 * 1024))} MB`,
        400,
        'FILE_TOO_LARGE',
      );
    }

    const PresignSchema = z.object({
      uploadUrl: z.string().url(),
      documentId: z.string().min(1),
      s3Key: z.string().min(1),
    });
    const presign = await ApiHttpClient.request(
      ApiEndpoints.PRESIGNED_UPLOAD(),
      PresignSchema,
      {
        method: 'POST',
        body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
      },
    );
    const putRes = await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    if (!putRes.ok) {
      throw new ApiClientError('Failed to upload document binary', putRes.status, 'UPLOAD_FAILED');
    }
    return { documentId: presign.documentId, s3Key: presign.s3Key };
  }

  public async scanTicketFile(file: File): Promise<ParsedTicket> {
    if (ApiHttpClient.isBackendConfigured()) {
      const presign = await this.uploadDocumentForPresign(file);
      return ApiHttpClient.request(ApiEndpoints.SCAN_TICKET(), ParsedTicketSchema, {
        method: 'POST',
        body: { documentId: presign.documentId, s3Key: presign.s3Key },
        timeoutMs: 30000,
      });
    }

    const seed = await this.fetchDemoSeed();
    if (!seed) {
      throw new ApiClientError('Backend API URL is not configured', 503, 'API_UNCONFIGURED');
    }
    return { ...seed.sampleTicket };
  }

  public async scanPassFile(file: File): Promise<ParsedPass> {
    if (ApiHttpClient.isBackendConfigured()) {
      const presign = await this.uploadDocumentForPresign(file);
      return ApiHttpClient.request(ApiEndpoints.SCAN_PASS(), ParsedPassSchema, {
        method: 'POST',
        body: { documentId: presign.documentId, s3Key: presign.s3Key },
        timeoutMs: 30000,
      });
    }

    const seed = await this.fetchDemoSeed();
    if (!seed) {
      throw new ApiClientError('Backend API URL is not configured', 503, 'API_UNCONFIGURED');
    }
    const samplePass = seed.passes[0];
    return {
      sourceType: 'Monthly UTS Season',
      confidence: 0.95,
      autoExtracted: true,
      fromStation: samplePass?.fromStation ?? 'THANE',
      toStation: samplePass?.toStation ?? 'CSMT',
      expiryDate: samplePass?.validUntil ?? new Date().toISOString().slice(0, 10),
      passType: 'MONTHLY_UTS_SEASON',
    };
  }

  public async getSampleTicket(): Promise<ParsedTicket> {
    const seed = await this.fetchDemoSeed();
    if (!seed) {
      throw new ApiClientError('Demo mode is disabled', 404, 'DEMO_DISABLED');
    }
    return { ...seed.sampleTicket };
  }

  private computeRiskFromBuffer(bufferMin: number): { riskLevel: RiskLevel; riskLabel: string } {
    if (bufferMin < 0) {
      return { riskLevel: 'MISSED', riskLabel: 'Missed' };
    }
    if (bufferMin <= envConfig.criticalMarginMin) {
      return { riskLevel: 'HIGH_RISK', riskLabel: 'High Risk' };
    }
    if (bufferMin <= envConfig.safeMarginMin + 10) {
      return { riskLevel: 'MODERATE_RISK', riskLabel: 'Moderate Risk' };
    }
    return { riskLevel: 'SAFE', riskLabel: 'Safe' };
  }

  private getWalkBuffer(pace: WalkPace): number {
    if (pace === 'SOLO_LIGHT') return envConfig.walkBufferSoloMin;
    if (pace === 'FAMILY_HEAVY') return envConfig.walkBufferFamilyMin;
    return envConfig.walkBufferStandardMin;
  }

  public async saveParsedTicketAsJourney(
    ticket: ParsedTicket,
    walkPace: WalkPace = 'STANDARD',
  ): Promise<Journey> {
    if (ApiHttpClient.isBackendConfigured()) {
      const created = await ApiHttpClient.request(ApiEndpoints.TRIPS(), JourneySchema, {
        method: 'POST',
        body: { ticket, walkPace },
      });
      await offlineStoreRepo.saveTrip(created);
      return created;
    }

    const tripId = `trip-${ticket.trainNo}-${ticket.pnr.slice(-4)}`;
    const hasLeg2 = Boolean(ticket.hasConnectingLeg && ticket.leg2TrainNo);
    const bufferMin = hasLeg2 ? 35 - this.getWalkBuffer(walkPace) : 40;
    const { riskLevel, riskLabel } = this.computeRiskFromBuffer(bufferMin);

    const newTrip: Journey = {
      tripId,
      title: hasLeg2
        ? `${ticket.trainNo} ${ticket.trainName} → ${ticket.leg2TrainNo} ${ticket.leg2TrainName}`
        : `${ticket.trainNo} ${ticket.trainName}`,
      corridorSummary: hasLeg2
        ? `${ticket.fromStation} → ${ticket.leg2ToStation} • Via ${ticket.toStation}`
        : `${ticket.fromStation} → ${ticket.toStation}`,
      pnr: ticket.pnr,
      riskLevel,
      riskLabel,
      transferBufferMin: bufferMin,
      transferStation: ticket.toStation,
      transferStationCode: ticket.toStation.slice(0, 4).toUpperCase(),
      walkPace,
      liveSpeedKmh: 68,
      liveDelayMinutes: 0,
      updatedAgoLabel: 'Updated just now',
      dataSourceLabel: 'Live Rail API • Updated just now',
      leg1: {
        legNumber: 1,
        trainNo: ticket.trainNo,
        trainName: ticket.trainName,
        pnr: ticket.pnr,
        platform: ticket.platform ?? '',
        fromStation: ticket.fromStation,
        fromCode: ticket.fromStation.slice(0, 4).toUpperCase(),
        toStation: ticket.toStation,
        toCode: ticket.toStation.slice(0, 4).toUpperCase(),
        scheduledDeparture: ticket.departureTime,
        scheduledArrival: ticket.arrivalTime,
        estimatedTime: ticket.arrivalTime,
        delayMinutes: 0,
        statusLabel: 'On time',
        remainingKm: 24,
        onboarded: true,
      },
      ...(hasLeg2
        ? {
          leg2: {
            legNumber: 2,
            trainNo: ticket.leg2TrainNo ?? '',
            trainName: ticket.leg2TrainName ?? '',
            pnr: ticket.pnr,
            platform: ticket.leg2Platform ?? '',
            fromStation: ticket.leg2FromStation || ticket.toStation,
            fromCode: (ticket.leg2FromStation || ticket.toStation).slice(0, 4).toUpperCase(),
            toStation: ticket.leg2ToStation ?? '',
            toCode: (ticket.leg2ToStation ?? '').slice(0, 4).toUpperCase(),
            scheduledDeparture: ticket.leg2DepartureTime ?? '',
            scheduledArrival: ticket.leg2ArrivalTime ?? '',
            estimatedTime: ticket.leg2DepartureTime ?? '',
            delayMinutes: 0,
            statusLabel: 'On time',
            onboarded: false,
          },
        }
        : {}),
    };

    await offlineStoreRepo.saveTrip(newTrip);
    return newTrip;
  }

  public async deleteTrip(tripId: string): Promise<Journey[]> {
    if (ApiHttpClient.isBackendConfigured()) {
      await ApiHttpClient.request(
        ApiEndpoints.TRIP_DETAIL(tripId),
        z.unknown(),
        { method: 'DELETE' },
      );
      const trips = await this.getTrips();
      return trips;
    }
    const existing = await offlineStoreRepo.getTrips();
    const filtered = existing.filter((t) => t.tripId !== tripId);
    await offlineStoreRepo.saveTrips(filtered);
    return filtered;
  }

  public async deleteTripLeg(tripId: string, legNumber: number): Promise<Journey[]> {
    if (ApiHttpClient.isBackendConfigured()) {
      await ApiHttpClient.request(
        `${ApiEndpoints.TRIP_DETAIL(tripId)}/legs/${legNumber}`,
        z.unknown(),
        { method: 'DELETE' },
      );
      return this.getTrips();
    }
    return this.deleteTrip(tripId);
  }

  public async applyDemoDelay(tripId: string, simulatedDelayMin: number): Promise<Journey> {
    const existing = await this.getTripById(tripId);

    if (ApiHttpClient.isBackendConfigured() && existing) {
      await ApiHttpClient.request(ApiEndpoints.DEMO_OVERRIDES(), z.unknown(), {
        method: 'POST',
        body: { tripId, trainNo: existing.leg1.trainNo, delayMinutes: simulatedDelayMin },
      });
      const evaluated = await ApiHttpClient.request(
        ApiEndpoints.TRIP_EVALUATE(tripId),
        JourneySchema,
        {
          method: 'POST',
          body: {
            pnr: existing.pnr,
            walkPace: existing.walkPace,
            leg1DelayOverrideMin: simulatedDelayMin,
            leg1: {
              trainNo: existing.leg1.trainNo,
              trainName: existing.leg1.trainName,
              pnr: existing.leg1.pnr,
              platform: existing.leg1.platform,
              fromStation: existing.leg1.fromStation,
              fromCode: existing.leg1.fromCode,
              toStation: existing.leg1.toStation,
              toCode: existing.leg1.toCode,
              scheduledDeparture: existing.leg1.scheduledDeparture,
              scheduledArrival: existing.leg1.scheduledArrival,
              delayMinutes: simulatedDelayMin,
              onboarded: existing.leg1.onboarded,
            },
            leg2: existing.leg2
              ? {
                  trainNo: existing.leg2.trainNo,
                  trainName: existing.leg2.trainName,
                  pnr: existing.leg2.pnr,
                  platform: existing.leg2.platform,
                  fromStation: existing.leg2.fromStation,
                  fromCode: existing.leg2.fromCode,
                  toStation: existing.leg2.toStation,
                  toCode: existing.leg2.toCode,
                  scheduledDeparture: existing.leg2.scheduledDeparture,
                  scheduledArrival: existing.leg2.scheduledArrival,
                  delayMinutes: existing.leg2.delayMinutes,
                  onboarded: existing.leg2.onboarded,
                }
              : undefined,
          },
        },
      );
      await offlineStoreRepo.saveTrip(evaluated);
      return evaluated;
    }

    if (!existing) {
      throw new ApiClientError('Journey not found', 404, 'TRIP_NOT_FOUND');
    }

    const baseBuffer = 45 - this.getWalkBuffer(existing.walkPace);
    const updatedBuffer = baseBuffer - simulatedDelayMin;
    const { riskLevel, riskLabel } = this.computeRiskFromBuffer(updatedBuffer);

    const updated: Journey = {
      ...existing,
      liveDelayMinutes: simulatedDelayMin,
      transferBufferMin: Math.max(0, updatedBuffer),
      riskLevel,
      riskLabel,
      updatedAgoLabel: 'Updated just now',
      dataSourceLabel: 'Demo Delay Simulator • Updated just now',
      leg1: {
        ...existing.leg1,
        delayMinutes: simulatedDelayMin,
        statusLabel: simulatedDelayMin > 0 ? `+${simulatedDelayMin}m late` : 'On time',
      },
    };
    await offlineStoreRepo.saveTrip(updated);
    return updated;
  }

  public async evaluateTripLive(trip: Journey): Promise<Journey> {
    if (!ApiHttpClient.isBackendConfigured()) {
      return trip;
    }
    const evaluated = await ApiHttpClient.request(
      ApiEndpoints.TRIP_EVALUATE(trip.tripId),
      JourneySchema,
      {
        method: 'POST',
        body: {
          pnr: trip.pnr,
          walkPace: trip.walkPace,
          leg1: {
            trainNo: trip.leg1.trainNo,
            trainName: trip.leg1.trainName,
            pnr: trip.leg1.pnr,
            platform: trip.leg1.platform,
            fromStation: trip.leg1.fromStation,
            fromCode: trip.leg1.fromCode,
            toStation: trip.leg1.toStation,
            toCode: trip.leg1.toCode,
            scheduledDeparture: trip.leg1.scheduledDeparture,
            scheduledArrival: trip.leg1.scheduledArrival,
            delayMinutes: trip.leg1.delayMinutes,
            onboarded: trip.leg1.onboarded,
          },
          leg2: trip.leg2
            ? {
                trainNo: trip.leg2.trainNo,
                trainName: trip.leg2.trainName,
                pnr: trip.leg2.pnr,
                platform: trip.leg2.platform,
                fromStation: trip.leg2.fromStation,
                fromCode: trip.leg2.fromCode,
                toStation: trip.leg2.toStation,
                toCode: trip.leg2.toCode,
                scheduledDeparture: trip.leg2.scheduledDeparture,
                scheduledArrival: trip.leg2.scheduledArrival,
                delayMinutes: trip.leg2.delayMinutes,
                onboarded: trip.leg2.onboarded,
              }
            : undefined,
        },
      },
    );
    await offlineStoreRepo.saveTrip(evaluated);
    return evaluated;
  }

  public async getSleepSession(tripId: string): Promise<SleepSession | null> {
    await this.bootstrapInitialData();
    const cached = await offlineStoreRepo.getSleepSession(tripId);
    if (cached) return cached;
    const seed = await this.fetchDemoSeed();
    return seed?.sleepSession ?? null;
  }

  public async setDestinationAlarm(
    tripId: string,
    wakeLeadMin: number,
    alarmMode: 'TIME' | 'STATION' = 'TIME',
    wakeStopsBefore = 2,
  ): Promise<SleepSession | null> {
    const clamped = Math.min(60, Math.max(5, Math.round(wakeLeadMin)));
    const clampedStops = Math.min(3, Math.max(1, Math.round(wakeStopsBefore)));
    let destStation: string | undefined;
    let targetLat: number | undefined;
    let targetLon: number | undefined;

    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const alarmResSchema = z.object({
          tripId: z.string(),
          destStation: z.string().optional(),
          destLat: z.number().optional(),
          destLng: z.number().optional(),
          wakeLeadMin: z.number().optional(),
          alarmMode: z.enum(['TIME', 'STATION']).optional(),
          wakeStopsBefore: z.number().optional(),
          isAwake: z.boolean().optional(),
        });
        const res = await ApiHttpClient.request(
          ApiEndpoints.TRIP_ALARM(tripId),
          alarmResSchema,
          {
            method: 'PATCH',
            body: {
              wakeLeadMin: clamped,
              alarmMode,
              wakeStopsBefore: clampedStops,
            },
          },
        );
        destStation = res.destStation;
        targetLat = res.destLat;
        targetLon = res.destLng;
      } catch {
        // Persist locally offline if backend unreachable
      }
    }

    const current = await this.getSleepSession(tripId);
    if (!current) return null;
    const updated: SleepSession = {
      ...current,
      tripId,
      wakeLeadMin: clamped,
      acknowledged: false,
      ...(destStation ? { targetStationName: destStation } : {}),
      ...(targetLat !== undefined ? { targetLat } : {}),
      ...(targetLon !== undefined ? { targetLon } : {}),
    };
    await offlineStoreRepo.saveSleepSession(updated);
    return updated;
  }

  public async acknowledgeWakeAlarm(tripId: string): Promise<SleepSession | null> {
    const current = await this.getSleepSession(tripId);
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const ackSchema = z.object({
          tripId: z.string().optional(),
          isAwake: z.boolean().optional(),
          acknowledged: z.boolean().optional(),
          escalationSecondsLeft: z.number().int().nonnegative().optional(),
        });
        const res = await ApiHttpClient.request(
          ApiEndpoints.TRACKING_ACK(tripId),
          SleepSessionSchema.or(ackSchema),
          { method: 'POST', body: { acknowledged: true } },
        );
        if ('trainTitle' in res) {
          await offlineStoreRepo.saveSleepSession(res);
          return res;
        }
        if (current) {
          const merged: SleepSession = {
            ...current,
            acknowledged: res.acknowledged ?? res.isAwake ?? true,
            escalationSecondsLeft: res.escalationSecondsLeft ?? 0,
          };
          await offlineStoreRepo.saveSleepSession(merged);
          return merged;
        }
      } catch {
        // Persist locally offline
      }
    }

    if (!current) return null;
    const updated: SleepSession = { ...current, acknowledged: true };
    await offlineStoreRepo.saveSleepSession(updated);
    return updated;
  }

  public async decrementEscalationTimer(tripId: string): Promise<SleepSession | null> {
    const current = await this.getSleepSession(tripId);
    if (!current || current.acknowledged) return current;
    const updated: SleepSession = {
      ...current,
      escalationSecondsLeft: Math.max(0, current.escalationSecondsLeft - 1),
    };
    await offlineStoreRepo.saveSleepSession(updated);
    return updated;
  }

  public async getCabPrefill(
    tripId: string,
    dropoffAddress?: string,
    exitGate?: string,
  ): Promise<CabPrefill | null> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        return await ApiHttpClient.request(ApiEndpoints.CAB_PREFILLS(), CabPrefillSchema, {
          method: 'POST',
          body: { tripId, dropoffAddress, exitGate },
        });
      } catch {
        // Fallback to local template builder
      }
    }

    const seed = await this.fetchDemoSeed();
    const trips = await offlineStoreRepo.getTrips();
    const activeTrip = trips.find((t) => t.tripId === tripId) ?? trips[0];
    const finalLeg = activeTrip
      ? activeTrip.additionalLegs?.[activeTrip.additionalLegs.length - 1] ??
      activeTrip.leg2 ??
      activeTrip.leg1
      : null;

    const pickupStationName =
      finalLeg?.toStation ?? seed?.cabPrefill.pickupStationName ?? 'Arrival Railway Station';
    const pickupLat = seed?.cabPrefill.pickupLat ?? 18.5289;
    const pickupLon = seed?.cabPrefill.pickupLon ?? 73.8744;
    const resolvedDropoff =
      dropoffAddress?.trim() || seed?.cabPrefill.dropoffAddress || 'City Center';
    const resolvedGate = exitGate?.trim() || seed?.cabPrefill.exitGate || 'Main Exit';
    const pickupLabel = `${pickupStationName} (${resolvedGate})`;

    const linkParams = {
      pickupLat,
      pickupLon,
      pickupName: pickupLabel,
      dropoffName: resolvedDropoff,
    };

    const templateMap: Record<'uber' | 'ola' | 'rapido', string> = {
      uber: envConfig.cabUberDeeplinkTpl,
      ola: envConfig.cabOlaDeeplinkTpl,
      rapido: envConfig.cabRapidoDeeplinkTpl,
    };

    const defaultProviders: CabPrefill['providers'] = [
      {
        id: 'uber',
        name: 'Uber',
        subtitle: `Pickup: ${pickupStationName} → ${resolvedDropoff}`,
        deepLink: buildCabDeepLink(templateMap.uber, linkParams),
      },
      {
        id: 'ola',
        name: 'Ola Cabs',
        subtitle: `Pickup: ${pickupStationName} → ${resolvedDropoff}`,
        deepLink: buildCabDeepLink(templateMap.ola, linkParams),
      },
      {
        id: 'rapido',
        name: 'Rapido',
        subtitle: `Quick Auto & Bike from ${pickupStationName}`,
        deepLink: buildCabDeepLink(templateMap.rapido, linkParams),
      },
    ];

    return {
      tripId: activeTrip?.tripId ?? tripId,
      pickupStationName,
      pickupLat,
      pickupLon,
      dropoffAddress: resolvedDropoff,
      exitGate: resolvedGate,
      gate1Passed: true,
      gate2Passed: true,
      providers: seed
        ? seed.cabPrefill.providers.map((p) => ({
          ...p,
          deepLink: buildCabDeepLink(templateMap[p.id], linkParams),
        }))
        : defaultProviders,
    };
  }

  public async getProfile(): Promise<ProfileSummary | null> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const profile = await ApiHttpClient.request(
          ApiEndpoints.USER_PROFILE(),
          ProfileSummarySchema,
        );
        await offlineStoreRepo.saveProfile(profile);
        return profile;
      } catch {
        // Offline cache fallback
      }
    }
    await this.bootstrapInitialData();
    return offlineStoreRepo.getProfile();
  }

  public async getPasses(): Promise<TravelPass[]> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const passes = await ApiHttpClient.request(
          ApiEndpoints.USER_PASSES(),
          z.array(TravelPassSchema),
        );
        await offlineStoreRepo.savePasses(passes);
        return passes;
      } catch {
        // Offline cache fallback
      }
    }
    await this.bootstrapInitialData();
    return offlineStoreRepo.getPasses();
  }

  public async upsertPass(pass: TravelPass): Promise<TravelPass[]> {
    if (ApiHttpClient.isBackendConfigured()) {
      await ApiHttpClient.request(
        ApiEndpoints.USER_PASS_BY_ID(pass.passId),
        TravelPassSchema,
        { method: 'PUT', body: pass },
      );
    }
    await offlineStoreRepo.upsertPass(pass);
    return offlineStoreRepo.getPasses();
  }

  public async deletePass(passId: string): Promise<TravelPass[]> {
    if (ApiHttpClient.isBackendConfigured()) {
      await ApiHttpClient.request(
        ApiEndpoints.USER_PASS_BY_ID(passId),
        z.unknown(),
        { method: 'DELETE' },
      );
    }
    await offlineStoreRepo.deletePass(passId);
    return offlineStoreRepo.getPasses();
  }

  public async getNotifications(): Promise<NotificationTimeline | null> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        const timeline = await ApiHttpClient.request(
          ApiEndpoints.NOTIFICATIONS(),
          NotificationTimelineSchema,
        );
        await offlineStoreRepo.saveNotifications(timeline);
        return timeline;
      } catch {
        // Offline fallback
      }
    }
    await this.bootstrapInitialData();
    return offlineStoreRepo.getNotifications();
  }

  public async markAlertRead(alertId: string): Promise<NotificationTimeline | null> {
    if (ApiHttpClient.isBackendConfigured()) {
      try {
        await ApiHttpClient.request(ApiEndpoints.NOTIFICATIONS_READ(), z.unknown(), {
          method: 'PATCH',
          body: { alertIds: [alertId] },
        });
      } catch {
        // Update locally
      }
    }
    const current = await this.getNotifications();
    if (!current) return null;
    const updatedList = current.earlierUpdates.map((item) =>
      item.alertId === alertId ? { ...item, read: true } : item,
    );
    const updated: NotificationTimeline = {
      ...current,
      unreadCount: updatedList.filter((i) => !i.read).length,
      earlierUpdates: updatedList,
    };
    await offlineStoreRepo.saveNotifications(updated);
    return updated;
  }

  public async getNextTrains(
    fromStation?: string,
    toStation?: string,
    filter: 'ALL' | 'DIRECT' | 'ONTIME' = 'ALL',
  ): Promise<NextTrainsList | null> {
    if (ApiHttpClient.isBackendConfigured() && fromStation && toStation) {
      try {
        return await ApiHttpClient.request(
          ApiEndpoints.TRAINS_BETWEEN(fromStation, toStation, Date.now(), filter),
          NextTrainsListSchema,
        );
      } catch {
        // Fallback to seed
      }
    }
    const seed = await this.fetchDemoSeed();
    if (!seed) return null;
    return {
      ...seed.nextTrains,
      fromStation: fromStation || seed.nextTrains.fromStation,
      toStation: toStation || seed.nextTrains.toStation,
    };
  }

  public async getTdrPacket(tripId?: string): Promise<TdrPacket | null> {
    if (ApiHttpClient.isBackendConfigured() && tripId) {
      try {
        const packet = await ApiHttpClient.request(
          ApiEndpoints.TRIP_TDR(tripId),
          TdrPacketSchema,
        );
        await offlineStoreRepo.saveTdrPacket(packet);
        return packet;
      } catch {
        // Offline fallback
      }
    }
    await this.bootstrapInitialData();
    if (tripId) {
      const cached = await offlineStoreRepo.getTdrPacket(tripId);
      if (cached) return cached;
    }
    const seed = await this.fetchDemoSeed();
    if (!seed) return null;
    return {
      ...seed.tdrPacket,
      portalUrl: envConfig.irctcTdrPortalUrl,
    };
  }
}

export const journeyClientService: JourneyClientService = new JourneyClientServiceImpl();
