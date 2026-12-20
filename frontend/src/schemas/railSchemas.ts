import { z } from 'zod';

export const RiskLevelSchema = z.enum(['SAFE', 'MODERATE_RISK', 'HIGH_RISK', 'MISSED']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const SignalModeSchema = z.enum(['GPS_STRONG', 'DEAD_RECKONING', 'OUTER_SIGNAL_HOLD']);
export type SignalMode = z.infer<typeof SignalModeSchema>;

export const WalkPaceSchema = z.enum(['SOLO_LIGHT', 'STANDARD', 'FAMILY_HEAVY']);
export type WalkPace = z.infer<typeof WalkPaceSchema>;

export const StationNodeSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  lat: z.number(),
  lon: z.number(),
  role: z.enum(['ORIGIN', 'CURRENT', 'JUNCTION', 'INTERMEDIATE', 'DESTINATION']),
});
export type StationNode = z.infer<typeof StationNodeSchema>;

export const RouteGeometrySchema = z.object({
  trainNo: z.string().min(1),
  completedCoords: z.array(z.tuple([z.number(), z.number()])),
  upcomingCoords: z.array(z.tuple([z.number(), z.number()])),
  onwardCoords: z.array(z.tuple([z.number(), z.number()])).optional(),
  stations: z.array(StationNodeSchema),
  currentPosition: z.tuple([z.number(), z.number()]),
});
export type RouteGeometry = z.infer<typeof RouteGeometrySchema>;

export const TrainLegSchema = z.object({
  legNumber: z.number().int().positive(),
  trainNo: z.string().min(1),
  trainName: z.string().min(1),
  pnr: z.string().optional().default(''),
  platform: z.string().optional().default(''),
  fromStation: z.string().min(1),
  fromCode: z.string().min(1),
  toStation: z.string().min(1),
  toCode: z.string().min(1),
  scheduledDeparture: z.string().min(1),
  scheduledArrival: z.string().min(1),
  estimatedTime: z.string().min(1),
  delayMinutes: z.number().int(),
  statusLabel: z.string().min(1),
  remainingKm: z.number().nonnegative().optional(),
  coachSeat: z.string().optional(),
  onboarded: z.boolean().default(false),
});
export type TrainLeg = z.infer<typeof TrainLegSchema>;

export const JourneySchema = z.object({
  tripId: z.string().min(1),
  title: z.string().min(1),
  corridorSummary: z.string().min(1),
  pnr: z.string().optional().default(''),
  riskLevel: RiskLevelSchema,
  riskLabel: z.string().min(1),
  transferBufferMin: z.number().int(),
  transferStation: z.string().min(1),
  transferStationCode: z.string().min(1),
  walkPace: WalkPaceSchema.default('STANDARD'),
  liveSpeedKmh: z.number().nonnegative(),
  liveDelayMinutes: z.number().int(),
  updatedAgoLabel: z.string().min(1),
  dataSourceLabel: z.string().min(1),
  leg1: TrainLegSchema,
  leg2: TrainLegSchema.optional(),
  additionalLegs: z.array(TrainLegSchema).optional(),
});
export type Journey = z.infer<typeof JourneySchema>;

export const ConnectingLegSchema = z.object({
  trainNo: z.string().optional().default(''),
  trainName: z.string().optional().default(''),
  pnr: z.string().optional().default(''),
  fromStation: z.string().optional().default(''),
  departureTime: z.string().optional().default(''),
  toStation: z.string().optional().default(''),
  arrivalTime: z.string().optional().default(''),
  platform: z.string().optional().default(''),
});
export type ConnectingLeg = z.infer<typeof ConnectingLegSchema>;

export const ParsedTicketSchema = z.object({
  documentId: z.string().optional(),
  sourceType: z.string().optional().default('IRCTC e-Ticket'),
  confidence: z.number().min(0).max(1),
  autoExtracted: z.boolean(),
  trainNo: z.string().optional().default(''),
  trainName: z.string().optional().default(''),
  pnr: z.string().optional().default(''),
  platform: z.string().optional().default(''),
  fromStation: z.string().optional().default(''),
  departureTime: z.string().optional().default(''),
  toStation: z.string().optional().default(''),
  arrivalTime: z.string().optional().default(''),
  hasConnectingLeg: z.boolean().optional().default(false),
  leg2TrainNo: z.string().optional().default(''),
  leg2TrainName: z.string().optional().default(''),
  leg2FromStation: z.string().optional().default(''),
  leg2DepartureTime: z.string().optional().default(''),
  leg2ToStation: z.string().optional().default(''),
  leg2ArrivalTime: z.string().optional().default(''),
  leg2Platform: z.string().optional().default(''),
  additionalLegs: z.array(ConnectingLegSchema).optional(),
});
export type ParsedTicket = z.infer<typeof ParsedTicketSchema>;

export const ParsedPassSchema = z.object({
  documentId: z.string().optional(),
  sourceType: z.string().optional().default('Monthly UTS Season'),
  confidence: z.number().min(0).max(1),
  autoExtracted: z.boolean(),
  fromStation: z.string().optional().default(''),
  toStation: z.string().optional().default(''),
  expiryDate: z.string().nullable().optional(),
  passType: z.string().nullable().optional(),
});
export type ParsedPass = z.infer<typeof ParsedPassSchema>;

export const SleepSessionSchema = z.object({
  tripId: z.string().min(1),
  trainTitle: z.string().min(1),
  coachLabel: z.string().min(1),
  targetStationName: z.string().min(1),
  targetStationCode: z.string().min(1),
  targetLat: z.number(),
  targetLon: z.number(),
  arrivingInMin: z.number().int().nonnegative(),
  wakeLeadMin: z.number().int().positive(),
  signalMode: SignalModeSchema,
  signalModeLabel: z.string().min(1),
  uncertaintyKm: z.number().nonnegative(),
  escalationSecondsLeft: z.number().int().nonnegative(),
  acknowledged: z.boolean(),
});
export type SleepSession = z.infer<typeof SleepSessionSchema>;

export const CabProviderOptionSchema = z.object({
  id: z.enum(['uber', 'ola', 'rapido']),
  name: z.string().min(1),
  subtitle: z.string().min(1),
  deepLink: z.string().url(),
});
export type CabProviderOption = z.infer<typeof CabProviderOptionSchema>;

export const CabPrefillSchema = z.object({
  tripId: z.string().min(1),
  pickupStationName: z.string().min(1),
  pickupLat: z.number(),
  pickupLon: z.number(),
  dropoffAddress: z.string(),
  exitGate: z.string().min(1),
  gate1Passed: z.boolean(),
  gate2Passed: z.boolean(),
  providers: z.array(CabProviderOptionSchema),
});
export type CabPrefill = z.infer<typeof CabPrefillSchema>;

export const ProfileSummarySchema = z.object({
  userId: z.string().min(1),
  fullName: z.string().min(1),
  initials: z.string().min(1),
  commuterSubtitle: z.string().min(1),
  maskedPhone: z.string().min(1),
  walletStatus: z.string().min(1),
  irctcLinked: z.boolean(),
  avatarUrl: z.string().nullable().optional(),
  emergencyBuddy: z.string().nullable().optional(),
});
export type ProfileSummary = z.infer<typeof ProfileSummarySchema>;

export const TravelPassSchema = z.object({
  passId: z.string().min(1),
  title: z.string().min(1),
  routeLabel: z.string().min(1),
  fromStation: z.string().min(1),
  toStation: z.string().min(1),
  passType: z.string().min(1),
  passCodeLabel: z.string().min(1),
  passCodeValue: z.string().min(1),
  secondaryLabel: z.string().min(1),
  secondaryValue: z.string().min(1),
  validUntil: z.string().min(1),
  statusLabel: z.string().min(1),
  statusTone: z.enum(['success', 'warning', 'error']),
  footerHint: z.string().min(1),
  actionType: z.enum(['QR', 'LIVE_STATUS']),
  qrPayload: z.string().nullable().optional(),
  remindOption: z.string().default('3 days'),
  autoExtracted: z.boolean().default(true),
  linkedTripId: z.string().nullable().optional(),
});
export type TravelPass = z.infer<typeof TravelPassSchema>;

export const FeaturedCriticalAlertSchema = z.object({
  alertId: z.string().min(1),
  badgeLabel: z.string().min(1),
  headline: z.string().min(1),
  leg1Label: z.string().min(1),
  leg1Value: z.string().min(1),
  leg2Label: z.string().min(1),
  leg2Value: z.string().min(1),
  pnr: z.string().min(1),
  platform: z.string().min(1),
  tripId: z.string().min(1),
});
export type FeaturedCriticalAlert = z.infer<typeof FeaturedCriticalAlertSchema>;

export const AlertTimelineItemSchema = z.object({
  alertId: z.string().min(1),
  timeLabel: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  tone: z.enum(['warning', 'success', 'error']),
  read: z.boolean().default(false),
});
export type AlertTimelineItem = z.infer<typeof AlertTimelineItemSchema>;

export const NotificationTimelineSchema = z.object({
  updatedAgoLabel: z.string().min(1),
  unreadCount: z.number().int().nonnegative(),
  featuredCriticalAlert: FeaturedCriticalAlertSchema.nullable(),
  earlierUpdates: z.array(AlertTimelineItemSchema),
});
export type NotificationTimeline = z.infer<typeof NotificationTimelineSchema>;

export const AlternateTrainSchema = z.object({
  trainNo: z.string().min(1),
  trainName: z.string().min(1),
  departsTime: z.string().min(1),
  platform: z.string().min(1),
  arrivesTime: z.string().min(1),
  durationLabel: z.string().min(1),
  statusLabel: z.string().min(1),
  isOnTime: z.boolean(),
  isDirect: z.boolean(),
  highlighted: z.boolean().optional().default(false),
});
export type AlternateTrain = z.infer<typeof AlternateTrainSchema>;

export const NextTrainsListSchema = z.object({
  fromStation: z.string().min(1),
  toStation: z.string().min(1),
  afterTimeLabel: z.string().min(1),
  trains: z.array(AlternateTrainSchema),
});
export type NextTrainsList = z.infer<typeof NextTrainsListSchema>;

export const TdrPacketSchema = z.object({
  tripId: z.string().min(1),
  pnr: z.string().min(1),
  reason: z.string().min(1),
  delayProof: z.string().min(1),
  deadlineTimeLabel: z.string().min(1),
  remainingMinutes: z.number().int().nonnegative(),
  portalUrl: z.string().url(),
});
export type TdrPacket = z.infer<typeof TdrPacketSchema>;

export const DemoSeedBundleSchema = z.object({
  profile: ProfileSummarySchema,
  passes: z.array(TravelPassSchema),
  trips: z.array(JourneySchema),
  geometries: z.record(z.string(), RouteGeometrySchema),
  sampleTicket: ParsedTicketSchema,
  sleepSession: SleepSessionSchema,
  cabPrefill: CabPrefillSchema,
  notifications: NotificationTimelineSchema,
  nextTrains: NextTrainsListSchema,
  tdrPacket: TdrPacketSchema,
});
export type DemoSeedBundle = z.infer<typeof DemoSeedBundleSchema>;

export const QueuedGpsPingSchema = z.object({
  id: z.string().min(1),
  tripId: z.string().min(1),
  lat: z.number(),
  lon: z.number(),
  speedKmh: z.number(),
  accuracyMeters: z.number(),
  capturedAtEpoch: z.number(),
});
export type QueuedGpsPing = z.infer<typeof QueuedGpsPingSchema>;
