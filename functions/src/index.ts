/**
 * DÓNDE TANQUEO ECUADOR — Firebase Cloud Functions
 *
 * Sincronización automática con Qikstarts (https://qikstarts.com/dondetanqueo/).
 * IMPORTANTE:
 * - No contiene endpoints inventados ni scraping no autorizado.
 * - Solo se activa cuando QIKSTARTS_AUTHORIZED === "true", QIKSTARTS_SYNC_ENABLED === "true"
 *   y existen las credenciales oficiales almacenadas en Firebase Secret Manager.
 *
 * Secretos requeridos en Firebase Secret Manager:
 * - QIKSTARTS_API_BASE_URL
 * - QIKSTARTS_API_KEY
 * - QIKSTARTS_AUTH_TOKEN
 * - QIKSTARTS_PARTNER_ID
 */

import * as admin from 'firebase-admin';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const qikstartsBaseUrl = defineSecret('QIKSTARTS_API_BASE_URL');
const qikstartsApiKey = defineSecret('QIKSTARTS_API_KEY');
const qikstartsAuthToken = defineSecret('QIKSTARTS_AUTH_TOKEN');
const qikstartsPartnerId = defineSecret('QIKSTARTS_PARTNER_ID');

const SECRETS = [qikstartsBaseUrl, qikstartsApiKey, qikstartsAuthToken, qikstartsPartnerId];

interface SyncGuardResult {
  allowed: boolean;
  reason?: string;
}

function checkSyncGuard(): SyncGuardResult {
  const authorized = process.env.QIKSTARTS_AUTHORIZED === 'true';
  const enabled = process.env.QIKSTARTS_SYNC_ENABLED === 'true';
  const baseUrl = qikstartsBaseUrl.value().trim();
  const apiKey = qikstartsApiKey.value().trim();

  if (!authorized) {
    return { allowed: false, reason: 'PENDIENTE DE AUTORIZACIÓN formal escrita por Qikstarts (hola@qikstarts.com).' };
  }
  if (!baseUrl || !apiKey) {
    return { allowed: false, reason: 'PENDIENTE DE CREDENCIALES en Firebase Secret Manager.' };
  }
  if (!enabled) {
    return { allowed: false, reason: 'Sincronización automática desactivada por configuración (QIKSTARTS_SYNC_ENABLED=false).' };
  }
  return { allowed: true };
}

async function logSyncEvent(
  operation: string,
  status: 'success' | 'skipped' | 'error',
  message: string,
  recordsAffected = 0
): Promise<void> {
  await db.collection('sync_logs').add({
    sourceId: 'qikstarts',
    operation,
    status,
    message: message.slice(0, 300),
    recordsAffected,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

async function logSyncError(operation: string, errorCode: string, detail: string): Promise<void> {
  await db.collection('sync_errors').add({
    sourceId: 'qikstarts',
    operation,
    errorCode: errorCode.slice(0, 80),
    detail: detail.slice(0, 400),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

async function runAuthorizedSync(operation: 'prices' | 'availability' | 'queues' | 'stations'): Promise<void> {
  const guard = checkSyncGuard();
  if (!guard.allowed) {
    await logSyncEvent(`sync_${operation}`, 'skipped', guard.reason ?? 'Guardia de seguridad bloqueó ejecución', 0);
    return;
  }

  // Protección: no asumir rutas no documentadas. Exigir QIKSTARTS_ENDPOINT_<OP> una vez Qikstarts entregue documentación oficial.
  const endpointPath = process.env[`QIKSTARTS_ENDPOINT_${operation.toUpperCase()}`]?.trim();
  if (!endpointPath) {
    await logSyncError(
      `sync_${operation}`,
      'MISSING_DOCUMENTED_ENDPOINT',
      `No se definió QIKSTARTS_ENDPOINT_${operation.toUpperCase()}. Configure el endpoint oficial autorizado por Qikstarts.`
    );
    return;
  }

  const baseUrl = qikstartsBaseUrl.value().replace(/\/+$/, '');
  const targetUrl = `${baseUrl}${endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${qikstartsAuthToken.value() || qikstartsApiKey.value()}`,
        'X-API-Key': qikstartsApiKey.value(),
        'X-Partner-Id': qikstartsPartnerId.value(),
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (response.status === 429) {
      await logSyncError(`sync_${operation}`, 'RATE_LIMIT_429', 'Proveedor aplicó límite de tasa. Se pospone al siguiente ciclo.');
      return;
    }

    if (!response.ok) {
      await logSyncError(`sync_${operation}`, `HTTP_${response.status}`, `Respuesta no exitosa del proveedor autorizado.`);
      return;
    }

    const payload = (await response.json()) as { items?: Array<Record<string, unknown>> };
    const items = Array.isArray(payload?.items) ? payload.items : [];
    let updatedCount = 0;

    // Sincronización incremental con protección contra datos antiguos
    for (const item of items) {
      const id = typeof item.id === 'string' ? item.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) : '';
      const updatedAtRaw = typeof item.updatedAt === 'string' ? Date.parse(item.updatedAt) : NaN;
      if (!id || Number.isNaN(updatedAtRaw)) continue;

      const targetCollection =
        operation === 'stations'
          ? 'stations'
          : operation === 'prices'
            ? 'fuel_prices'
            : operation === 'availability'
              ? 'availability_reports'
              : 'queue_reports';

      const docRef = db.collection(targetCollection).doc(`qs_${id}`);
      const existingSnap = await docRef.get();
      if (existingSnap.exists) {
        const existingTs = existingSnap.get('externalUpdatedAtMs');
        if (typeof existingTs === 'number' && existingTs >= updatedAtRaw) {
          continue; // Nunca sobrescribir un dato reciente con otro anterior
        }
      }

      await docRef.set(
        {
          ...item,
          id: `qs_${id}`,
          source: 'SOURCE_QIKSTARTS',
          externalUpdatedAtMs: updatedAtRaw,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      updatedCount += 1;
    }

    await logSyncEvent(`sync_${operation}`, 'success', `Sincronización completada (${updatedCount} registros nuevos/actualizados).`, updatedCount);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    await logSyncError(`sync_${operation}`, 'NETWORK_OR_PARSE_ERROR', detail);
  } finally {
    clearTimeout(timeout);
  }
}

export const syncQikstartsPrices = onSchedule({ schedule: 'every 15 minutes', secrets: SECRETS, region: 'us-central1' }, async () => {
  await runAuthorizedSync('prices');
});

export const syncQikstartsAvailability = onSchedule({ schedule: 'every 5 minutes', secrets: SECRETS, region: 'us-central1' }, async () => {
  await runAuthorizedSync('availability');
});

export const syncQikstartsQueues = onSchedule({ schedule: 'every 5 minutes', secrets: SECRETS, region: 'us-central1' }, async () => {
  await runAuthorizedSync('queues');
});

export const syncQikstartsStations = onSchedule({ schedule: 'every 24 hours', secrets: SECRETS, region: 'us-central1' }, async () => {
  await runAuthorizedSync('stations');
});
