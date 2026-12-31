import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';

const app = express();
app.use(express.json({ limit: '8mb' }));

const PORT = Number(process.env.PORT || 3000);
const REPORT_SALT = process.env.REPORT_HASH_SALT || 'dte-ecuador-ephemeral-salt';

// Cliente Gemini del servidor (nunca exponer GEMINI_API_KEY al navegador)
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no está configurada en el entorno del servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(error: unknown, fallbackMessage: string): { status: number; message: string } {
  const errObj = (error && typeof error === 'object' ? error : {}) as {
    statusCode?: number;
    status?: number;
    name?: string;
    message?: string;
    error?: { message?: string; code?: number; status?: string };
  };
  const rawStatus = errObj.statusCode ?? errObj.status ?? errObj.error?.code;
  const rawMsg = String(errObj.message || errObj.error?.message || fallbackMessage);
  const isQuota =
    rawStatus === 429 ||
    errObj.name === 'RateLimitError' ||
    rawMsg.includes('429') ||
    rawMsg.includes('RESOURCE_EXHAUSTED') ||
    rawMsg.toLowerCase().includes('quota');
  const isAuth =
    rawStatus === 401 ||
    rawStatus === 403 ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('API_KEY_INVALID');

  if (isQuota) {
    return {
      status: 429,
      message:
        'Se alcanzó el límite de cuota de la clave API gratuita (429). Se mantienen los precios oficiales vigentes verificados (12 dic 2026 – 11 ene 2027, ARCH / EP Petroecuador). Para mayor cuota, configura una clave con facturación en Settings > Secrets.',
    };
  }
  if (isAuth) {
    return {
      status: 403,
      message:
        'La clave de Gemini no tiene permisos válidos. Verifica la configuración en Settings > Secrets.',
    };
  }
  const status = typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  return { status, message: rawMsg || fallbackMessage };
}

// =========================================================================
// QIKSTARTS INTEGRATION SERVICE
// Referencia: https://qikstarts.com/dondetanqueo/
// Hallazgo verificado: No existe API pública documentada ni endpoints abiertos.
// Este conector nunca inventa respuestas ni hace scraping no autorizado.
// =========================================================================

type IntegrationStatus =
  | 'CONECTADO'
  | 'PENDIENTE DE CREDENCIALES'
  | 'PENDIENTE DE AUTORIZACIÓN'
  | 'ERROR DE CONEXIÓN'
  | 'SIN DATOS';

interface SyncLogItem {
  id: string;
  operation: string;
  status: 'success' | 'skipped' | 'error';
  message: string;
  recordsAffected: number;
  createdAtIso: string;
}

interface SyncErrorItem {
  id: string;
  operation: string;
  errorCode: string;
  detail: string;
  createdAtIso: string;
}

class QikstartsIntegrationService {
  private readonly referenceUrl = 'https://qikstarts.com/dondetanqueo/';
  private readonly contactEmail = 'hola@qikstarts.com';
  private lastSyncIso: string | null = null;
  private stationsSynced = 0;
  private pricesUpdated = 0;
  private recentLogs: SyncLogItem[] = [];
  private recentErrors: SyncErrorItem[] = [];

  private get baseUrl(): string {
    return (process.env.QIKSTARTS_API_BASE_URL || '').trim().replace(/\/+$/, '');
  }

  private get apiKey(): string {
    return (process.env.QIKSTARTS_API_KEY || '').trim();
  }

  private get authToken(): string {
    return (process.env.QIKSTARTS_AUTH_TOKEN || '').trim();
  }

  private get partnerId(): string {
    return (process.env.QIKSTARTS_PARTNER_ID || '').trim();
  }

  private get authorized(): boolean {
    return process.env.QIKSTARTS_AUTHORIZED === 'true';
  }

  private get syncEnabled(): boolean {
    return process.env.QIKSTARTS_SYNC_ENABLED === 'true';
  }

  private get credentialsConfigured(): boolean {
    return Boolean(this.baseUrl && (this.apiKey || this.authToken));
  }

  public computeStatus(): IntegrationStatus {
    if (!this.authorized) return 'PENDIENTE DE AUTORIZACIÓN';
    if (!this.credentialsConfigured) return 'PENDIENTE DE CREDENCIALES';
    if (this.recentErrors.length > 0 && !this.lastSyncIso) return 'ERROR DE CONEXIÓN';
    if (this.lastSyncIso && this.stationsSynced === 0) return 'SIN DATOS';
    return this.lastSyncIso ? 'CONECTADO' : 'SIN DATOS';
  }

  private pushLog(operation: string, status: SyncLogItem['status'], message: string, recordsAffected = 0): void {
    this.recentLogs.unshift({
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      operation,
      status,
      message,
      recordsAffected,
      createdAtIso: new Date().toISOString(),
    });
    if (this.recentLogs.length > 30) this.recentLogs.length = 30;
  }

  private pushError(operation: string, errorCode: string, detail: string): void {
    this.recentErrors.unshift({
      id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      operation,
      errorCode,
      detail,
      createdAtIso: new Date().toISOString(),
    });
    if (this.recentErrors.length > 30) this.recentErrors.length = 30;
  }

  private ensureReady(operation: string): { ok: boolean; status: IntegrationStatus; message: string } {
    if (!this.authorized) {
      const message =
        'Autorización pendiente: Qikstarts no ofrece API pública abierta para Dónde Tanqueo. Contacta a hola@qikstarts.com y activa QIKSTARTS_AUTHORIZED=true tras recibir convenio oficial.';
      this.pushLog(operation, 'skipped', message, 0);
      return { ok: false, status: 'PENDIENTE DE AUTORIZACIÓN', message };
    }
    if (!this.credentialsConfigured) {
      const message =
        'Credenciales pendientes: configura QIKSTARTS_API_BASE_URL y QIKSTARTS_API_KEY / QIKSTARTS_AUTH_TOKEN en Firebase Secret Manager.';
      this.pushLog(operation, 'skipped', message, 0);
      return { ok: false, status: 'PENDIENTE DE CREDENCIALES', message };
    }
    return { ok: true, status: 'CONECTADO', message: 'Conector autorizado y configurado.' };
  }

  // ===== Operaciones oficiales del contrato =====
  public async getStations(): Promise<unknown[]> {
    const ready = this.ensureReady('getStations()');
    if (!ready.ok) throw new Error(ready.message);
    throw new Error('Endpoint oficial QIKSTARTS_ENDPOINT_STATIONS aún no provisto por el proveedor.');
  }

  public async getStationDetails(stationId: string): Promise<unknown | null> {
    const ready = this.ensureReady(`getStationDetails(${stationId})`);
    if (!ready.ok) throw new Error(ready.message);
    throw new Error('Endpoint oficial de detalle de estación aún no provisto por el proveedor.');
  }

  public async getFuelPrices(): Promise<unknown[]> {
    const ready = this.ensureReady('getFuelPrices()');
    if (!ready.ok) throw new Error(ready.message);
    throw new Error('Endpoint oficial QIKSTARTS_ENDPOINT_PRICES aún no provisto por el proveedor.');
  }

  public async getFuelAvailability(): Promise<unknown[]> {
    const ready = this.ensureReady('getFuelAvailability()');
    if (!ready.ok) throw new Error(ready.message);
    throw new Error('Endpoint oficial QIKSTARTS_ENDPOINT_AVAILABILITY aún no provisto por el proveedor.');
  }

  public async getQueueStatus(): Promise<unknown[]> {
    const ready = this.ensureReady('getQueueStatus()');
    if (!ready.ok) throw new Error(ready.message);
    throw new Error('Endpoint oficial QIKSTARTS_ENDPOINT_QUEUES aún no provisto por el proveedor.');
  }

  public getLastUpdate(): string | null {
    return this.lastSyncIso;
  }

  public async synchronizeStations(): Promise<{ ok: boolean; status: string; message: string; recordsAffected: number }> {
    const ready = this.ensureReady('synchronizeStations()');
    if (!ready.ok) return { ok: false, status: ready.status, message: ready.message, recordsAffected: 0 };
    const message = 'Configura QIKSTARTS_ENDPOINT_STATIONS tras recibir la documentación oficial de Qikstarts.';
    this.pushError('synchronizeStations()', 'MISSING_ENDPOINT', message);
    return { ok: false, status: 'SIN DATOS', message, recordsAffected: 0 };
  }

  public async synchronizePrices(): Promise<{ ok: boolean; status: string; message: string; recordsAffected: number }> {
    const ready = this.ensureReady('synchronizePrices()');
    if (!ready.ok) return { ok: false, status: ready.status, message: ready.message, recordsAffected: 0 };
    const message = 'Configura QIKSTARTS_ENDPOINT_PRICES tras recibir la documentación oficial de Qikstarts.';
    this.pushError('synchronizePrices()', 'MISSING_ENDPOINT', message);
    return { ok: false, status: 'SIN DATOS', message, recordsAffected: 0 };
  }

  public async synchronizeReports(): Promise<{ ok: boolean; status: string; message: string; recordsAffected: number }> {
    const ready = this.ensureReady('synchronizeReports()');
    if (!ready.ok) return { ok: false, status: ready.status, message: ready.message, recordsAffected: 0 };
    const message = 'Configura QIKSTARTS_ENDPOINT_AVAILABILITY / QUEUES tras recibir documentación oficial.';
    this.pushError('synchronizeReports()', 'MISSING_ENDPOINT', message);
    return { ok: false, status: 'SIN DATOS', message, recordsAffected: 0 };
  }

  public getStatusPayload() {
    const pricesMin = Number(process.env.QIKSTARTS_PRICES_INTERVAL_MIN || 15);
    const availabilityMin = Number(process.env.QIKSTARTS_AVAILABILITY_INTERVAL_MIN || 5);
    const queuesMin = Number(process.env.QIKSTARTS_QUEUE_INTERVAL_MIN || 5);
    const stationsHours = Number(process.env.QIKSTARTS_STATIONS_INTERVAL_HOURS || 24);
    const nextSyncIso =
      this.authorized && this.credentialsConfigured && this.syncEnabled
        ? new Date(Date.now() + availabilityMin * 60000).toISOString()
        : null;

    return {
      serviceName: 'QIKSTARTS INTEGRATION SERVICE',
      referenceUrl: this.referenceUrl,
      contactEmail: this.contactEmail,
      status: this.computeStatus(),
      authorized: this.authorized,
      credentialsConfigured: this.credentialsConfigured,
      syncEnabled: this.syncEnabled,
      publicApiDocumented: false,
      lastSyncIso: this.lastSyncIso,
      nextSyncIso,
      stationsSynced: this.stationsSynced,
      pricesUpdated: this.pricesUpdated,
      errorCount: this.recentErrors.length,
      intervals: {
        pricesMinutes: pricesMin,
        availabilityMinutes: availabilityMin,
        queuesMinutes: queuesMin,
        stationsHours,
      },
      requiredEnvVars: [
        {
          name: 'QIKSTARTS_API_BASE_URL',
          configured: Boolean(this.baseUrl),
          purpose: 'URL base HTTPS oficial otorgada por Qikstarts',
        },
        {
          name: 'QIKSTARTS_API_KEY',
          configured: Boolean(this.apiKey),
          purpose: 'Llave de API en Firebase Secret Manager',
        },
        {
          name: 'QIKSTARTS_AUTH_TOKEN',
          configured: Boolean(this.authToken),
          purpose: 'Token OAuth / Bearer autorizado',
        },
        {
          name: 'QIKSTARTS_PARTNER_ID',
          configured: Boolean(this.partnerId),
          purpose: 'Identificador de integrador autorizado',
        },
        {
          name: 'QIKSTARTS_AUTHORIZED',
          configured: this.authorized,
          purpose: 'Confirmación expresa de autorización escrita (true/false)',
        },
      ],
      operations: [
        'getStations()',
        'getStationDetails()',
        'getFuelPrices()',
        'getFuelAvailability()',
        'getQueueStatus()',
        'getLastUpdate()',
        'synchronizeStations()',
        'synchronizePrices()',
        'synchronizeReports()',
      ],
      documentationNote:
        'Se verificó públicamente qikstarts.com/dondetanqueo y no existe documentación abierta de API ni endpoints públicos para terceros. El conector permanece desactivado de forma segura hasta contar con autorización escrita y credenciales oficiales en Secret Manager. Nunca se ejecuta scraping ni se inventan respuestas.',
      recentLogs: this.recentLogs,
      recentErrors: this.recentErrors,
    };
  }
}

const qikstartsService = new QikstartsIntegrationService();

// =========================================================================
// REPORTE CIUDADANO SIN REGISTRO (Validación, Rate Limit y Deduplicación)
// =========================================================================
const DATA_DIR = path.resolve(process.cwd(), '.runtime_data');
const REPORTS_FILE = path.join(DATA_DIR, 'citizen_reports.json');

interface StoredCitizenReport {
  id: string;
  stationId: string;
  stationName: string;
  city: string;
  reportType: 'available' | 'out_of_stock' | 'price' | 'queue' | 'issue';
  fuelType?: 'extra' | 'ecopais' | 'super' | 'diesel_premium';
  pricePerGallon?: number;
  queueLevel?: 'none' | 'short' | 'medium' | 'long';
  waitMinutes?: number;
  note?: string;
  source: 'SOURCE_CITIZEN_REPORT';
  moderationStatus: 'pending' | 'approved' | 'rejected';
  reporterHash: string;
  reporterTag: string;
  expiresAtIso: string;
  createdAtIso: string;
}

function loadReportsFromDisk(): StoredCitizenReport[] {
  try {
    if (!fs.existsSync(REPORTS_FILE)) return [];
    const raw = fs.readFileSync(REPORTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter((r: StoredCitizenReport) => Date.parse(r.expiresAtIso) > now);
  } catch {
    return [];
  }
}

function saveReportsToDisk(items: StoredCitizenReport[]): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(REPORTS_FILE, JSON.stringify(items.slice(0, 500), null, 2));
  } catch {
    // No bloquear operación si el disco es de solo lectura
  }
}

let citizenReports: StoredCitizenReport[] = loadReportsFromDisk();
const rateLimitBuckets: Record<string, number[]> = {};

const citizenReportSchema = z.object({
  stationId: z.string().min(2).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  stationName: z.string().min(2).max(160),
  city: z.string().min(2).max(80),
  reportType: z.enum(['available', 'out_of_stock', 'price', 'queue', 'issue']),
  fuelType: z.enum(['extra', 'ecopais', 'super', 'diesel_premium']).optional(),
  pricePerGallon: z.number().min(0.5).max(15.0).optional(),
  queueLevel: z.enum(['none', 'short', 'medium', 'long']).optional(),
  waitMinutes: z.number().min(0).max(360).optional(),
  note: z.string().max(300).optional(),
  deviceFingerprint: z.string().min(6).max(80),
});

function hashReporter(ip: string, deviceId: string): string {
  return crypto.createHash('sha256').update(`${REPORT_SALT}:${ip}:${deviceId}`).digest('hex').slice(0, 16);
}

// ===== Rutas API =====

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'donde-tanqueo-ecuador', timestamp: new Date().toISOString() });
});

app.get('/api/integrations/qikstarts/status', (_req: Request, res: Response) => {
  res.json(qikstartsService.getStatusPayload());
});

app.post('/api/integrations/qikstarts/sync', async (req: Request, res: Response) => {
  const operation = typeof req.body?.operation === 'string' ? req.body.operation : 'all';
  if (operation === 'stations') {
    res.json(await qikstartsService.synchronizeStations());
    return;
  }
  if (operation === 'prices') {
    res.json(await qikstartsService.synchronizePrices());
    return;
  }
  if (operation === 'availability' || operation === 'queues') {
    res.json(await qikstartsService.synchronizeReports());
    return;
  }
  const result = await qikstartsService.synchronizePrices();
  await qikstartsService.synchronizeStations();
  await qikstartsService.synchronizeReports();
  res.json(result);
});

const REF_PRICES_FILE = path.join(DATA_DIR, 'reference_prices.json');

interface ReferenceFuelItem {
  fuelType: 'extra' | 'ecopais' | 'super' | 'diesel_premium';
  label: string;
  pricePerGallon: number;
  regulated: boolean;
  periodLabel: string;
  sourceLabel: string;
  status: string;
  note: string;
  source: 'SOURCE_OFFICIAL';
}

interface StoredReferencePrices {
  updatedAtIso: string;
  periodLabel: string;
  sourceLabel: string;
  notice: string;
  citations: Array<{ url: string; title?: string }>;
  fuels: ReferenceFuelItem[];
}

const VERIFIED_ECUADOR_REFERENCE_PRICES: StoredReferencePrices = {
  updatedAtIso: '2026-12-12T00:00:00-05:00',
  periodLabel: '12 dic 2026 – 11 ene 2027',
  sourceLabel: 'ARCH / EP Petroecuador',
  notice:
    'Precios oficiales vigentes en Ecuador (USD por galón) emitidos por ARCH y EP Petroecuador. Se muestran separados de los precios individuales reportados por conductores o propietarios en cada estación.',
  citations: [
    { url: 'https://www.primicias.ec/', title: 'Primicias — Tarifas oficiales combustibles Ecuador' },
    { url: 'https://www.eppetroecuador.ec/', title: 'EP Petroecuador' },
  ],
  fuels: [
    {
      fuelType: 'extra',
      label: 'Extra',
      pricePerGallon: 3.081,
      regulated: true,
      periodLabel: '12 dic 2026 – 11 ene 2027',
      sourceLabel: 'ARCH / EP Petroecuador',
      status: 'VIGENTE',
      note: 'Precio regulado mediante sistema de bandas en Ecuador.',
      source: 'SOURCE_OFFICIAL',
    },
    {
      fuelType: 'ecopais',
      label: 'Ecopaís',
      pricePerGallon: 3.081,
      regulated: true,
      periodLabel: '12 dic 2026 – 11 ene 2027',
      sourceLabel: 'ARCH / EP Petroecuador',
      status: 'VIGENTE',
      note: 'Precio regulado mediante sistema de bandas en Ecuador.',
      source: 'SOURCE_OFFICIAL',
    },
    {
      fuelType: 'super',
      label: 'Súper',
      pricePerGallon: 4.7,
      regulated: false,
      periodLabel: '12 dic 2026 – 11 ene 2027',
      sourceLabel: 'EP Petroecuador (referencial)',
      status: 'REFERENCIAL',
      note: 'Precio liberado: valor sugerido por Petroecuador; puede variar en cada estación.',
      source: 'SOURCE_OFFICIAL',
    },
    {
      fuelType: 'diesel_premium',
      label: 'Diésel Premium',
      pricePerGallon: 3.019,
      regulated: true,
      periodLabel: '12 dic 2026 – 11 ene 2027',
      sourceLabel: 'ARCH / EP Petroecuador',
      status: 'VIGENTE',
      note: 'Precio regulado automotor vigente a nivel nacional.',
      source: 'SOURCE_OFFICIAL',
    },
  ],
};

function loadReferencePrices(): StoredReferencePrices {
  try {
    if (!fs.existsSync(REF_PRICES_FILE)) return VERIFIED_ECUADOR_REFERENCE_PRICES;
    const raw = JSON.parse(fs.readFileSync(REF_PRICES_FILE, 'utf-8'));
    if (!raw || !Array.isArray(raw.fuels) || raw.fuels.length !== 4) {
      return VERIFIED_ECUADOR_REFERENCE_PRICES;
    }
    return raw as StoredReferencePrices;
  } catch {
    return VERIFIED_ECUADOR_REFERENCE_PRICES;
  }
}

function saveReferencePrices(data: StoredReferencePrices): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(REF_PRICES_FILE, JSON.stringify(data, null, 2));
  } catch {
    // Continuar en memoria si el disco es de solo lectura
  }
}

let currentReferencePrices: StoredReferencePrices = loadReferencePrices();

app.get('/api/reference-prices', (_req: Request, res: Response) => {
  res.json(currentReferencePrices);
});

const refreshedPriceSchema = z.object({
  periodLabel: z.string().min(3).max(80),
  extra: z.number().min(0.5).max(15),
  ecopais: z.number().min(0.5).max(15),
  super: z.number().min(0.5).max(15),
  diesel_premium: z.number().min(0.5).max(15),
});

app.post('/api/reference-prices/refresh', async (_req: Request, res: Response) => {
  try {
    const ai = getGeminiClient();
    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Busca en la web los precios oficiales VIGENTES hoy de combustibles en Ecuador (USD por galón) publicados por ARCH y EP Petroecuador: Extra, Ecopaís, Súper y Diésel Premium. Responde ÚNICAMENTE con un bloque JSON válido con las claves exactas: {"periodLabel":"...","extra":0.0,"ecopais":0.0,"super":0.0,"diesel_premium":0.0}. Si no encuentras un dato exacto, no lo inventes.',
        input:
          'Consulta los precios oficiales vigentes de gasolina Extra, Ecopaís, Súper y Diésel Premium en Ecuador (USD por galón) publicados por ARCH o EP Petroecuador.',
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'low' },
        store: false,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Tiempo de espera agotado al consultar fuentes web.')), 15000)
      ),
    ]);

    const text = interaction.output_text || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      res.status(502).json({ error: 'No se pudieron extraer precios oficiales actualizados desde la web.' });
      return;
    }

    const parsed = refreshedPriceSchema.safeParse(JSON.parse(jsonMatch[0]));
    if (!parsed.success) {
      res.status(502).json({ error: 'Los valores recibidos no superaron la validación numérica.' });
      return;
    }

    const citations: Array<{ url: string; title?: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !citations.some((c) => c.url === ann.url)) {
                citations.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    const d = parsed.data;
    const nowIso = new Date().toISOString();
    currentReferencePrices = {
      updatedAtIso: nowIso,
      periodLabel: d.periodLabel,
      sourceLabel: 'ARCH / EP Petroecuador (actualizado desde la web)',
      notice:
        'Precios oficiales vigentes en Ecuador (USD por galón) verificados desde la web con fuentes citadas. Los reportes enviados por conductores o propietarios en cada estación se mantienen separados.',
      citations: citations.slice(0, 6),
      fuels: [
        {
          fuelType: 'extra',
          label: 'Extra',
          pricePerGallon: d.extra,
          regulated: true,
          periodLabel: d.periodLabel,
          sourceLabel: 'ARCH / EP Petroecuador',
          status: 'VIGENTE',
          note: 'Precio regulado mediante sistema de bandas en Ecuador.',
          source: 'SOURCE_OFFICIAL',
        },
        {
          fuelType: 'ecopais',
          label: 'Ecopaís',
          pricePerGallon: d.ecopais,
          regulated: true,
          periodLabel: d.periodLabel,
          sourceLabel: 'ARCH / EP Petroecuador',
          status: 'VIGENTE',
          note: 'Precio regulado mediante sistema de bandas en Ecuador.',
          source: 'SOURCE_OFFICIAL',
        },
        {
          fuelType: 'super',
          label: 'Súper',
          pricePerGallon: d.super,
          regulated: false,
          periodLabel: d.periodLabel,
          sourceLabel: 'EP Petroecuador (referencial)',
          status: 'REFERENCIAL',
          note: 'Precio liberado: valor referencial sugerido; puede variar en cada estación.',
          source: 'SOURCE_OFFICIAL',
        },
        {
          fuelType: 'diesel_premium',
          label: 'Diésel Premium',
          pricePerGallon: d.diesel_premium,
          regulated: true,
          periodLabel: d.periodLabel,
          sourceLabel: 'ARCH / EP Petroecuador',
          status: 'VIGENTE',
          note: 'Precio regulado automotor vigente a nivel nacional.',
          source: 'SOURCE_OFFICIAL',
        },
      ],
    };
    saveReferencePrices(currentReferencePrices);
    res.json(currentReferencePrices);
  } catch (error) {
    const formatted = formatGeminiError(error, 'No se pudieron actualizar los precios desde la web.');
    console.warn(`[reference-prices/refresh] (${formatted.status}) ${formatted.message}`);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.get('/api/reports', (req: Request, res: Response) => {
  const stationId = typeof req.query.stationId === 'string' ? req.query.stationId : '';
  const now = Date.now();
  citizenReports = citizenReports.filter((r) => Date.parse(r.expiresAtIso) > now);
  const items = stationId
    ? citizenReports.filter((r) => r.stationId === stationId)
    : citizenReports;

  res.json({
    reports: items.slice(0, 100).map(({ reporterHash: _hash, ...pub }) => pub),
  });
});

app.post('/api/reports', (req: Request, res: Response) => {
  const parsed = citizenReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Datos de reporte inválidos.',
      issues: parsed.error.issues.map((i) => i.message),
    });
    return;
  }

  const data = parsed.data;
  if (data.reportType === 'price' && (!data.fuelType || typeof data.pricePerGallon !== 'number')) {
    res.status(400).json({ error: 'Para reportar precio debes indicar combustible y precio en USD/galón.' });
    return;
  }
  if ((data.reportType === 'available' || data.reportType === 'out_of_stock') && !data.fuelType) {
    res.status(400).json({ error: 'Indica el tipo de combustible para reportar disponibilidad.' });
    return;
  }
  if (data.reportType === 'queue' && !data.queueLevel) {
    res.status(400).json({ error: 'Indica el nivel de fila observado.' });
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const reporterHash = hashReporter(ip, data.deviceFingerprint);
  const now = Date.now();

  // Rate limit: máximo 5 reportes cada 10 minutos por identificador anónimo
  const windowStart = now - 10 * 60 * 1000;
  const bucket = (rateLimitBuckets[reporterHash] || []).filter((ts) => ts >= windowStart);
  if (bucket.length >= 5) {
    res.status(429).json({ error: 'Límite de frecuencia alcanzado. Intenta nuevamente en unos minutos.' });
    return;
  }

  // Deduplicación: evitar reportes idénticos del mismo dispositivo/estación en 10 min
  const duplicate = citizenReports.find(
    (r) =>
      r.reporterHash === reporterHash &&
      r.stationId === data.stationId &&
      r.reportType === data.reportType &&
      r.fuelType === data.fuelType &&
      Date.parse(r.createdAtIso) >= windowStart
  );
  if (duplicate) {
    res.status(409).json({ error: 'Ya enviaste un reporte similar para esta estación recientemente.' });
    return;
  }

  const entry: StoredCitizenReport = {
    id: `rep_${now}_${crypto.randomBytes(3).toString('hex')}`,
    stationId: data.stationId,
    stationName: data.stationName.trim(),
    city: data.city.trim(),
    reportType: data.reportType,
    fuelType: data.fuelType,
    pricePerGallon: data.pricePerGallon,
    queueLevel: data.queueLevel,
    waitMinutes: data.waitMinutes,
    note: data.note?.trim(),
    source: 'SOURCE_CITIZEN_REPORT',
    moderationStatus: 'approved',
    reporterHash,
    reporterTag: `Conductor #${reporterHash.slice(0, 6).toUpperCase()}`,
    expiresAtIso: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    createdAtIso: new Date(now).toISOString(),
  };

  bucket.push(now);
  rateLimitBuckets[reporterHash] = bucket;
  citizenReports.unshift(entry);
  if (citizenReports.length > 500) citizenReports.length = 500;
  saveReportsToDisk(citizenReports);

  const { reporterHash: _hidden, ...publicReport } = entry;
  res.status(201).json({
    ok: true,
    report: publicReport,
    message: '¡Publicado al instante! Tu reporte ya aparece actualizado en el mapa y en la ficha de esta estación.',
  });
});

app.patch('/api/reports/:reportId/moderate', (req: Request, res: Response) => {
  const { reportId } = req.params;
  const status = req.body?.status;
  if (status !== 'approved' && status !== 'rejected' && status !== 'pending') {
    res.status(400).json({ error: 'Estado de moderación inválido.' });
    return;
  }
  const found = citizenReports.find((r) => r.id === reportId);
  if (!found) {
    res.status(404).json({ error: 'Reporte no encontrado.' });
    return;
  }
  found.moderationStatus = status;
  saveReportsToDisk(citizenReports);
  const { reporterHash: _hidden, ...publicReport } = found;
  res.json({ ok: true, report: publicReport });
});

// ===== Gemini AI: Asistente Dónde Tanqueo (server-side) =====
app.post('/api/gemini/assist', async (req: Request, res: Response) => {
  try {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 1200) : '';
    const stationsContext = Array.isArray(req.body?.stations) ? req.body.stations.slice(0, 25) : [];
    const reportsContext = Array.isArray(req.body?.reports) ? req.body.reports.slice(0, 25) : [];

    if (!question) {
      res.status(400).json({ error: 'Escribe una consulta para el asistente.' });
      return;
    }

    const ai = getGeminiClient();
    const systemInstruction = `Eres ASISTENTE DÓNDE TANQUEO, el asistente oficial de la plataforma DÓNDE TANQUEO ECUADOR.
REGLAS ESTRICTAS (PROHIBIDO INCUMPLIR):
1. Responde únicamente en español claro, conciso y útil para conductores en Ecuador (moneda USD, unidad galones).
2. Basa tus respuestas EXCLUSIVAMENTE en los datos reales de estaciones, precios y reportes que recibes en el contexto JSON.
3. Si una estación NO tiene precio o disponibilidad reciente en el contexto, dilo explícitamente como "SIN INFORMACIÓN RECIENTE".
4. NUNCA inventes precios, disponibilidad, filas, horarios ni ubicaciones.
5. Distingue siempre la fuente (SOURCE_QIKSTARTS, SOURCE_OFFICIAL, SOURCE_STATION_OWNER, SOURCE_CITIZEN_REPORT, GOOGLE_PLACES).
6. Si te preguntan por inconsistencias, compara solo valores reales presentes en el contexto y señala diferencias sospechosas o reportes caducados.`;

    const contextText = JSON.stringify(
      {
        estacionesRealesCargadas: stationsContext,
        reportesRecientes: reportsContext,
        estadoIntegracionQikstarts: qikstartsService.computeStatus(),
      },
      null,
      2
    );

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Contexto real de la base de datos en este momento:\n${contextText}\n\nPregunta del usuario:\n${question}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'El asistente no devolvió una respuesta válida.' });
      return;
    }
    res.json({ ok: true, answer });
  } catch (error) {
    const formatted = formatGeminiError(error, 'Error al consultar el asistente IA.');
    console.warn(`[gemini/assist] (${formatted.status}) ${formatted.message}`);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ===== Gemini AI: Lectura multimodal de carteles de precios =====
app.post('/api/gemini/analyze-photo', async (req: Request, res: Response) => {
  try {
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';

    if (!imageBase64 || imageBase64.length < 30) {
      res.status(400).json({ error: 'Adjunta una fotografía válida del cartel de precios.' });
      return;
    }

    const allowedMime = ['image/jpeg', 'image/png', 'image/webp'];
    const safeMime = allowedMime.includes(mimeType) ? mimeType : 'image/jpeg';
    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Analiza fotografías de carteles de gasolineras en Ecuador. Extrae SOLO precios y nombres de combustible claramente legibles en USD por galón. Si no puedes leer un precio con certeza, omítelo. Nunca inventes números.',
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: 'Extrae los precios visibles de Extra, Ecopaís, Súper y Diésel Premium en USD por galón, indica si la imagen parece un cartel real de estación y reporta cualquier inconsistencia o baja legibilidad.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            isReadablePriceBoard: { type: 'boolean' },
            stationNameVisible: { type: 'string' },
            prices: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  fuelType: {
                    type: 'string',
                    enum: ['extra', 'ecopais', 'super', 'diesel_premium'],
                  },
                  pricePerGallon: { type: 'number' },
                  confidence: { type: 'string', enum: ['alta', 'media', 'baja'] },
                },
                required: ['fuelType', 'pricePerGallon', 'confidence'],
              },
            },
            observations: { type: 'string' },
          },
          required: ['isReadablePriceBoard', 'prices', 'observations'],
        },
      },
      store: false,
    });

    const jsonText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(jsonText);
    res.json({ ok: true, result: parsed });
  } catch (error) {
    const formatted = formatGeminiError(error, 'No se pudo analizar la fotografía.');
    console.warn(`[gemini/analyze-photo] (${formatted.status}) ${formatted.message}`);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ===== Arranque con Vite middleware en dev o dist/ en producción =====
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // En modo middleware con HMR desactivado, Vite 8 igualmente inyecta /@vite/client
    // e intenta abrir un WebSocket hacia el puerto 24678. Desactivamos únicamente la
    // conexión WS del cliente conservando updateStyle, removeStyle, createHotContext e injectQuery.
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl || '/@vite/client');
        if (!result?.code) {
          return next();
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in middleware mode */'
          )
          .replace(
            'console.debug("[vite] connecting...");',
            '/* HMR disabled */'
          )
          .replace(
            'await wsTransport.connect(handlers);',
            'return;'
          )
          .replace(
            'await wsTransport.disconnect();',
            'return;'
          )
          .replace(
            'wsTransport.send(data);',
            'return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          )
          .replace(
            'this.transport.send(payload).catch((err) => {',
            'Promise.resolve().then(() => {}).catch((err) => {'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dónde Tanqueo Ecuador server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
