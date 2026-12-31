import type { DataSourceType, FuelType, QueueLevel } from '../types';

export const FUEL_LABELS: Record<FuelType, string> = {
  extra: 'Extra',
  ecopais: 'Ecopaís',
  super: 'Súper',
  diesel_premium: 'Diésel Premium',
};

export const FUEL_ORDER: FuelType[] = ['extra', 'ecopais', 'super', 'diesel_premium'];

export const SOURCE_META: Record<
  DataSourceType | 'GOOGLE_PLACES',
  { label: string; shortLabel: string; verifiedHint: string }
> = {
  SOURCE_QIKSTARTS: {
    label: 'Qikstarts (autorizado)',
    shortLabel: 'Qikstarts',
    verifiedHint: 'Sincronizado vía API autorizada de Dónde Tanqueo',
  },
  SOURCE_OFFICIAL: {
    label: 'Fuente oficial',
    shortLabel: 'Oficial',
    verifiedHint: 'Registro oficial verificado',
  },
  SOURCE_STATION_OWNER: {
    label: 'Propietario de estación',
    shortLabel: 'Propietario',
    verifiedHint: 'Publicado por el operador registrado de la estación',
  },
  SOURCE_CITIZEN_REPORT: {
    label: 'Reporte ciudadano',
    shortLabel: 'Ciudadano',
    verifiedHint: 'Reporte comunitario sujeto a moderación',
  },
  SOURCE_DEMO: {
    label: 'Demostración (separado)',
    shortLabel: 'Demo',
    verifiedHint: 'Dato de prueba no mezclado con producción',
  },
  GOOGLE_PLACES: {
    label: 'Google Maps Places',
    shortLabel: 'Google Maps',
    verifiedHint: 'Ubicación real verificada por Google Maps Platform',
  },
};

export const AVAILABILITY_LABELS = {
  available: 'Disponible',
  low: 'Stock bajo',
  out_of_stock: 'Agotado',
  unknown: 'Sin información reciente',
} as const;

export const QUEUE_LABELS: Record<QueueLevel, string> = {
  none: 'Sin fila',
  short: 'Fila corta',
  medium: 'Fila media',
  long: 'Fila larga',
  unknown: 'Sin reportes de fila',
};

export interface EcuadorCityPreset {
  name: string;
  province: string;
  lat: number;
  lng: number;
  zoom: number;
}

export const ECUADOR_CITIES: EcuadorCityPreset[] = [
  { name: 'Quito', province: 'Pichincha', lat: -0.1807, lng: -78.4678, zoom: 13 },
  { name: 'Guayaquil', province: 'Guayas', lat: -2.1709, lng: -79.9224, zoom: 13 },
  { name: 'Cuenca', province: 'Azuay', lat: -2.9001, lng: -79.0059, zoom: 13 },
  { name: 'Manta', province: 'Manabí', lat: -0.9677, lng: -80.7089, zoom: 13 },
  { name: 'Ambato', province: 'Tungurahua', lat: -1.2543, lng: -78.6229, zoom: 13 },
  { name: 'Santo Domingo', province: 'Santo Domingo de los Tsáchilas', lat: -0.253, lng: -79.1754, zoom: 13 },
  { name: 'Machala', province: 'El Oro', lat: -3.2581, lng: -79.9554, zoom: 13 },
  { name: 'Loja', province: 'Loja', lat: -3.9931, lng: -79.2042, zoom: 13 },
  { name: 'Portoviejo', province: 'Manabí', lat: -1.0546, lng: -80.4544, zoom: 13 },
  { name: 'Riobamba', province: 'Chimborazo', lat: -1.6635, lng: -78.6546, zoom: 13 },
  { name: 'Ibarra', province: 'Imbabura', lat: 0.3517, lng: -78.1223, zoom: 13 },
  { name: 'Esmeraldas', province: 'Esmeraldas', lat: 0.9682, lng: -79.6517, zoom: 13 },
];

export const ECUADOR_CENTER = { lat: -1.25, lng: -78.65 };

export function formatUSD(amount: number): string {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  }).format(amount);
}

export function formatDateTimeEC(isoString?: string | null): string {
  if (!isoString) return 'Sin actualización registrada';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-EC', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Guayaquil',
  }).format(date);
}

export function formatRelativeTime(isoString?: string | null): string {
  if (!isoString) return 'Sin información reciente';
  const ms = Date.now() - Date.parse(isoString);
  if (Number.isNaN(ms)) return 'Sin información reciente';
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'Hace instantes';
  if (min < 60) return `Hace ${min} min`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `Hace ${days} d`;
}

export function isFreshRecord(isoString?: string | null, maxAgeHours = 24): boolean {
  if (!isoString) return false;
  const ageMs = Date.now() - Date.parse(isoString);
  if (Number.isNaN(ageMs) || ageMs < 0) return false;
  return ageMs <= maxAgeHours * 3600 * 1000;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function detectBrandFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('petroecuador')) return 'Petroecuador';
  if (lower.includes('primax')) return 'Primax';
  if (lower.includes('terpel')) return 'Terpel';
  if (lower.includes('masgas') || lower.includes('másgas')) return 'MásGas';
  if (lower.includes('petrolrios') || lower.includes('petrolríos')) return 'Petrolríos';
  if (lower.includes('corpetrolsa')) return 'Corpetrolsa';
  if (lower.includes('pdvsa') || lower.includes('pdv')) return 'PDVSA';
  if (lower.includes('energy') || lower.includes('energas')) return 'Energas';
  return 'Estación independiente';
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').replace(/_+/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function getOrCreateAnonymousDeviceId(): string {
  const key = 'dte_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_\-]{8,64}$/.test(existing)) return existing;
    const generated = `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
    localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `dev_${Date.now()}`;
  }
}

export const STATION_FALLBACK_PHOTOS = [
  '/src/assets/images/hero_ecuador_station_1798744330215.jpg',
  '/src/assets/images/station_city_night_1798744331105.jpg',
  '/src/assets/images/station_highway_day_1798744330519.jpg',
];

export function pickStationPhoto(stationId: string, provided?: string): string {
  if (provided && provided.startsWith('http')) return provided;
  if (provided && provided.startsWith('/src/assets/')) return provided;
  let hash = 0;
  for (let i = 0; i < stationId.length; i++) {
    hash = (hash * 31 + stationId.charCodeAt(i)) >>> 0;
  }
  return STATION_FALLBACK_PHOTOS[hash % STATION_FALLBACK_PHOTOS.length];
}
