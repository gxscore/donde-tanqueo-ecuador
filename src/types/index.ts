export type DataSourceType =
  | 'SOURCE_QIKSTARTS'
  | 'SOURCE_OFFICIAL'
  | 'SOURCE_STATION_OWNER'
  | 'SOURCE_CITIZEN_REPORT'
  | 'SOURCE_DEMO';

export type FuelType = 'extra' | 'ecopais' | 'super' | 'diesel_premium';

export type AvailabilityStatus = 'available' | 'low' | 'out_of_stock' | 'unknown';

export type QueueLevel = 'none' | 'short' | 'medium' | 'long' | 'unknown';

export type IntegrationStatus =
  | 'CONECTADO'
  | 'PENDIENTE DE CREDENCIALES'
  | 'PENDIENTE DE AUTORIZACIÓN'
  | 'ERROR DE CONEXIÓN'
  | 'SIN DATOS';

export type UserRole = 'citizen' | 'owner' | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  verificationStatus: 'none' | 'pending' | 'verified' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FuelPriceRecord {
  id: string;
  stationId: string;
  stationName: string;
  fuelType: FuelType;
  pricePerGallon: number;
  currency: 'USD';
  source: DataSourceType;
  verified: boolean;
  moderationStatus: 'approved' | 'pending' | 'rejected';
  reportedByUid?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AvailabilityRecord {
  id: string;
  stationId: string;
  stationName: string;
  fuelType: FuelType;
  status: 'available' | 'low' | 'out_of_stock';
  source: DataSourceType;
  verified: boolean;
  moderationStatus: 'approved' | 'pending' | 'rejected';
  note?: string;
  createdAtIso: string;
}

export interface QueueRecord {
  id: string;
  stationId: string;
  stationName: string;
  queueLevel: 'none' | 'short' | 'medium' | 'long';
  waitMinutes: number;
  source: DataSourceType;
  moderationStatus: 'approved' | 'pending' | 'rejected';
  note?: string;
  createdAtIso: string;
}

export interface StationSummary {
  id: string;
  name: string;
  brand: string;
  address: string;
  city: string;
  province: string;
  lat: number;
  lng: number;
  hours?: string;
  photoUrl?: string;
  googlePlaceId?: string;
  ownerUid?: string;
  source: DataSourceType | 'GOOGLE_PLACES';
  verified: boolean;
  verificationStatus?: 'pending' | 'verified' | 'rejected';
  distanceKm?: number;
  prices: Partial<Record<FuelType, FuelPriceRecord>>;
  availability: Partial<Record<FuelType, AvailabilityRecord>>;
  queue?: QueueRecord | null;
  lastUpdatedIso?: string | null;
}

export interface StationBranch {
  id: string;
  stationId: string;
  ownerUid: string;
  name: string;
  address: string;
  managerEmail?: string;
  active: boolean;
  createdAtIso?: string;
}

export interface CitizenReportPayload {
  stationId: string;
  stationName: string;
  city: string;
  reportType: 'available' | 'out_of_stock' | 'price' | 'queue' | 'issue';
  fuelType?: FuelType;
  pricePerGallon?: number;
  queueLevel?: 'none' | 'short' | 'medium' | 'long';
  waitMinutes?: number;
  note?: string;
  photoUrl?: string;
  deviceFingerprint: string;
}

export interface CitizenReportEntry {
  id: string;
  stationId: string;
  stationName: string;
  city: string;
  reportType: 'available' | 'out_of_stock' | 'price' | 'queue' | 'issue';
  fuelType?: FuelType;
  pricePerGallon?: number;
  queueLevel?: 'none' | 'short' | 'medium' | 'long';
  waitMinutes?: number;
  note?: string;
  source: 'SOURCE_CITIZEN_REPORT';
  moderationStatus: 'pending' | 'approved' | 'rejected';
  expiresAtIso: string;
  createdAtIso: string;
  reporterTag: string;
}

export interface QikstartsSyncLog {
  id: string;
  operation: string;
  status: 'success' | 'skipped' | 'error';
  message: string;
  recordsAffected: number;
  createdAtIso: string;
}

export interface QikstartsStatusResponse {
  serviceName: string;
  referenceUrl: string;
  contactEmail: string;
  status: IntegrationStatus;
  authorized: boolean;
  credentialsConfigured: boolean;
  syncEnabled: boolean;
  publicApiDocumented: boolean;
  lastSyncIso: string | null;
  nextSyncIso: string | null;
  stationsSynced: number;
  pricesUpdated: number;
  errorCount: number;
  intervals: {
    pricesMinutes: number;
    availabilityMinutes: number;
    queuesMinutes: number;
    stationsHours: number;
  };
  requiredEnvVars: Array<{
    name: string;
    configured: boolean;
    purpose: string;
  }>;
  operations: string[];
  documentationNote: string;
  recentLogs: QikstartsSyncLog[];
  recentErrors: Array<{
    id: string;
    operation: string;
    errorCode: string;
    detail: string;
    createdAtIso: string;
  }>;
}

export interface ReferencePriceNote {
  fuelType: FuelType;
  label: string;
  pricePerGallon?: number;
  regulated?: boolean;
  periodLabel?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  status: string;
  note: string;
  source: 'SOURCE_OFFICIAL';
}

export interface ReferencePriceResponse {
  updatedAtIso: string | null;
  periodLabel: string;
  sourceLabel: string;
  notice: string;
  citations?: Array<{ url: string; title?: string }>;
  fuels: ReferencePriceNote[];
}

export type AppView = 'explore' | 'assistant';
