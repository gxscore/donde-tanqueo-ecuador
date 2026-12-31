import type {
  CitizenReportEntry,
  CitizenReportPayload,
  FuelType,
  ReferencePriceResponse,
} from '../types';

export async function submitCitizenReport(
  payload: CitizenReportPayload
): Promise<{ ok: boolean; report: CitizenReportEntry; message: string }> {
  const res = await fetch('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'No se pudo registrar el reporte.');
  }
  return data;
}

export async function fetchCitizenReports(stationId?: string): Promise<CitizenReportEntry[]> {
  const qs = stationId ? `?stationId=${encodeURIComponent(stationId)}` : '';
  const res = await fetch(`/api/reports${qs}`);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.reports) ? data.reports : [];
}

export async function fetchReferencePrices(): Promise<ReferencePriceResponse> {
  const res = await fetch('/api/reference-prices');
  if (!res.ok) {
    throw new Error('No se pudo cargar la referencia nacional.');
  }
  return res.json();
}

export async function refreshReferencePrices(): Promise<ReferencePriceResponse> {
  const res = await fetch('/api/reference-prices/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'No se pudieron actualizar los precios oficiales.');
  }
  return data;
}

export async function askGeminiAssistant(params: {
  question: string;
  stations: Array<Record<string, unknown>>;
  reports: Array<Record<string, unknown>>;
}): Promise<string> {
  const res = await fetch('/api/gemini/assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'No se pudo consultar al asistente.');
  }
  return String(data.answer || '');
}

export interface PriceBoardAnalysis {
  isReadablePriceBoard: boolean;
  stationNameVisible?: string;
  prices: Array<{
    fuelType: FuelType;
    pricePerGallon: number;
    confidence: 'alta' | 'media' | 'baja';
  }>;
  observations: string;
}

export async function analyzePriceBoardPhoto(
  imageBase64: string,
  mimeType: string
): Promise<PriceBoardAnalysis> {
  const res = await fetch('/api/gemini/analyze-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'No se pudo analizar la fotografía.');
  }
  return data.result as PriceBoardAnalysis;
}
