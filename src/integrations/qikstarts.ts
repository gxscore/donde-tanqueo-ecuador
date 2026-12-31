/**
 * QIKSTARTS INTEGRATION SERVICE — Contrato cliente
 *
 * Referencia investigada: https://qikstarts.com/dondetanqueo/
 * Hallazgo: Qikstarts no publica actualmente una API REST abierta o documentación
 * pública para terceros de "Dónde Tanqueo". Para integración autorizada se debe
 * solicitar convenio y credenciales a hola@qikstarts.com.
 */

import type { QikstartsStatusResponse } from '../types';

export const QIKSTARTS_OPERATIONS = [
  'getStations()',
  'getStationDetails()',
  'getFuelPrices()',
  'getFuelAvailability()',
  'getQueueStatus()',
  'getLastUpdate()',
  'synchronizeStations()',
  'synchronizePrices()',
  'synchronizeReports()',
] as const;

export async function fetchQikstartsStatus(): Promise<QikstartsStatusResponse> {
  const res = await fetch('/api/integrations/qikstarts/status');
  if (!res.ok) {
    throw new Error('No se pudo consultar el estado de integración con Qikstarts.');
  }
  return (await res.json()) as QikstartsStatusResponse;
}

export async function triggerQikstartsSync(
  operation: 'all' | 'stations' | 'prices' | 'availability' | 'queues' = 'all'
): Promise<{ ok: boolean; status: string; message: string; recordsAffected: number }> {
  const res = await fetch('/api/integrations/qikstarts/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Error al ejecutar solicitud de sincronización.');
  }
  return data;
}
