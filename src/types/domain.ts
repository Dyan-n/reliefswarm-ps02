export type Role = 'commander' | 'dispatcher' | 'driver' | 'supplier' | 'auditor';
export type OperationalMode = 'live' | 'drill';
export type SurfaceTone = 'mist' | 'twilight';
export type RoadStatus = 'passable' | 'degraded' | 'closed';
export type HazardSourceType = 'gauge' | 'sar' | 'vehicle_telemetry' | 'verified_responder' | 'crowd_sms';

export interface AuthPrincipal {
  sub: string;
  displayName: string;
  role: Role;
  agency: string;
  mode: OperationalMode;
  exp: number;
}

export interface OfflineLeaseRecord {
  leaseToken: string;
  expiresAt: string;
  clientSalt?: string;
  pinDigest?: string;
  principal: AuthPrincipal;
}

export interface ReadinessStatus {
  status: string;
  pwaOfflineCapable: boolean;
  mapCacheRegion: string;
  weatherFeedStatus: string;
  timestamp: string;
}

export interface CommodityBundle {
  waterLiters: number;
  foodKcalUnits: number;
  medicalColdKits: number;
  shelterFuelKits: number;
}

export interface RoadEdge {
  id: string;
  name: string;
  fromNode: string;
  toNode: string;
  coordinates: [number, number][];
  distanceKm: number;
  baseTimeMin: number;
  waterDepthCm: number;
  bayesianPassability: number;
  status: RoadStatus;
  isBridge: boolean;
  isLowElevation: boolean;
  allowedModes: string[];
  signals: Array<{
    id: string;
    source: HazardSourceType;
    reportedDepthCm: number;
    confidence: number;
    timestamp: string;
    note: string;
  }>;
}

export interface Shelter {
  id: string;
  name: string;
  nodeId: string;
  lat: number;
  lng: number;
  population: number;
  sviWeight: number;
  deprivationHours: number;
  unmetDemand: CommodityBundle;
  isolatedByRoad: boolean;
  requiresMultiModal: boolean;
  priorityTier: 'P1' | 'P2' | 'P3';
}

export interface ColdBatch {
  batchId: string;
  commodity: string;
  quantity: number;
  expiryHoursRemaining: number;
  tempC: number;
}

export interface SupplierDepot {
  id: string;
  name: string;
  nodeId: string;
  lat: number;
  lng: number;
  available: CommodityBundle;
  reserved: CommodityBundle;
  coldRoomTempC: number;
  reliabilityScore: number;
  batches: ColdBatch[];
}

export interface Vehicle {
  id: string;
  callsign: string;
  mode: string;
  nodeId: string;
  lat: number;
  lng: number;
  fuelPercent: number;
  maxRangeKm: number;
  maxWaterDepthCm: number;
  capacityScore: number;
  pcmHoldoverMinutesMax: number;
  pcmElapsedMinutes: number;
  pcmTempC: number;
  status: 'ready' | 'en_route' | 'transferring' | 'stalled';
  assignedShelterId: string | null;
  epochId: number;
}

export interface SupplierLease {
  id: string;
  decisionId: string;
  depotId: string;
  depotName: string;
  items: CommodityBundle;
  status: 'soft_reserved' | 'committed' | 'released' | 'expired';
  expiresAt: string;
  ttlSeconds: number;
}

export interface SwarmDecisionCard {
  id: string;
  severity: 'P1' | 'P2' | 'P3';
  plainTitle: string;
  plainSummary: string;
  whyTrigger: string;
  routeSummary: string;
  shelterId: string;
  shelterName: string;
  vehicleId: string;
  vehicleCallsign: string;
  routeEdgeIds: string[];
  routeCoordinates: [number, number][];
  etaMinutes: number;
  timeSavedMinutes: number;
  socialCostDelta: number;
  fuelAfterPercent: number;
  pcmHoldoverPercent: number;
  multiModalLeg: string | null;
  leaseIds: string[];
  status: 'pending' | 'approved' | 'held' | 'overridden';
  locked: boolean;
  technicalDetails: {
    bayesianPassability: number;
    deprivationScoreBefore: number;
    deprivationScoreAfter: number;
    solverTimeMs: number;
    feasibilityVerified: boolean;
    protocolTags: string[];
  };
}

export interface WeatherTelemetry {
  source: 'open_meteo_live' | 'cached_fallback';
  updatedAt: string;
  locationLabel: string;
  precipitationMmHr: number;
  windKmh: number;
  riverDischargeM3s: number;
  floodRiskLevel: 'normal' | 'advisory' | 'warning' | 'severe';
  capAlertHeadline: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: Role;
  mode: OperationalMode;
  standardTag: string;
  summary: string;
}

export interface QuarantinedAlert {
  id: string;
  timestamp: string;
  rawText: string;
  reason: string;
  severity: 'high' | 'medium';
}

export interface AgentPipelineStep {
  agent: string;
  protocol: string;
  status: 'ok' | 'degraded' | 'blocked';
  durationMs: number;
  summary: string;
}

export interface DatabaseStatusInfo {
  primary: 'mongodb_atlas' | 'sqlite_wal';
  status: 'connected' | 'connecting' | 'degraded_offline' | 'sqlite_only';
  dbName: string;
  lastSyncAt: string | null;
  pendingSync: boolean;
  errorMessage?: string;
}

export interface SwarmState {
  mode: OperationalMode;
  theaterName: string;
  lastUpdated: string;
  weather: WeatherTelemetry;
  edges: RoadEdge[];
  shelters: Shelter[];
  depots: SupplierDepot[];
  vehicles: Vehicle[];
  leases: SupplierLease[];
  decisions: SwarmDecisionCard[];
  auditLog: AuditEntry[];
  quarantineLog: QuarantinedAlert[];
  lastPipelineTrace: AgentPipelineStep[];
  appliedOutboxIds: string[];
  floodPolygon: [number, number][];
  isochrone15Min: [number, number][];
  databaseStatus?: DatabaseStatusInfo;
}

export interface OutboxOperation {
  operationId: string;
  type: 'confirm_delivery' | 'report_flood' | 'request_help';
  vehicleId: string;
  epochId: number;
  createdAt: string;
  payload: {
    edgeId?: string;
    reportedDepthCm?: number;
    note?: string;
    pcmTempC?: number;
  };
}
