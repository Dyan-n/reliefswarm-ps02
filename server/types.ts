export type Role = 'commander' | 'dispatcher' | 'driver' | 'supplier' | 'auditor';
export type OperationalMode = 'live' | 'drill';
export type CommodityClass = 'water' | 'medical_cold' | 'food' | 'shelter_fuel';
export type VehicleMode = 'heavy_truck' | 'utility_4x4' | 'rescue_boat' | 'uav_drone';
export type RoadStatus = 'passable' | 'degraded' | 'closed';
export type HazardSourceType = 'gauge' | 'sar' | 'vehicle_telemetry' | 'verified_responder' | 'crowd_sms';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface EvidenceSignal {
  id: string;
  source: HazardSourceType;
  reportedDepthCm: number;
  confidence: number;
  timestamp: string;
  note: string;
}

export interface RoadEdge {
  id: string;
  name: string;
  fromNode: string;
  toNode: string;
  coordinates: [number, number][]; // [lng, lat] GeoJSON order
  distanceKm: number;
  baseTimeMin: number;
  waterDepthCm: number;
  bayesianPassability: number; // 0..1
  status: RoadStatus;
  isBridge: boolean;
  isLowElevation: boolean;
  allowedModes: VehicleMode[];
  signals: EvidenceSignal[];
}

export interface CommodityBundle {
  waterLiters: number;
  foodKcalUnits: number; // 2100 kcal daily rations
  medicalColdKits: number; // 2–8°C insulin/vaccine kits
  shelterFuelKits: number;
}

export interface Shelter {
  id: string;
  name: string;
  nodeId: string;
  lat: number;
  lng: number;
  population: number;
  sviWeight: number; // 1.0 - 2.0 vulnerability multiplier
  deprivationHours: number;
  unmetDemand: CommodityBundle;
  isolatedByRoad: boolean;
  requiresMultiModal: boolean;
  priorityTier: 'P1' | 'P2' | 'P3';
}

export interface ColdBatch {
  batchId: string;
  commodity: CommodityClass;
  quantity: number;
  expiryHoursRemaining: number; // FEFO sorting key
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
  mode: VehicleMode;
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
  epochId: number; // Monotonic fencing token for offline conflict prevention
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
  standardTag: 'CAP-v1.2' | 'EDXL-RM' | 'A2A' | 'MCP' | 'WHO-VAR' | 'CRDT' | 'SECURITY';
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
