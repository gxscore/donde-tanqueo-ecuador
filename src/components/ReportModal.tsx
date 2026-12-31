import React, { useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import type { CitizenReportEntry, FuelType, StationSummary } from '../types';
import { submitCitizenReport } from '../services/apiClient';
import { FUEL_LABELS, FUEL_ORDER, getOrCreateAnonymousDeviceId } from '../utils/format';

interface ReportModalProps {
  station: StationSummary | null;
  initialType: 'available' | 'out_of_stock' | 'queue';
  initialFuelType?: FuelType;
  onClose: () => void;
  onSubmitted: (report: CitizenReportEntry) => void;
}

export function ReportModal({
  station,
  initialType,
  initialFuelType = 'extra',
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [reportType, setReportType] = useState<'available' | 'out_of_stock' | 'queue' | 'issue'>(initialType);
  const [fuelType, setFuelType] = useState<FuelType>(initialFuelType);
  const [queueLevel, setQueueLevel] = useState<'none' | 'short' | 'medium' | 'long'>('short');
  const [waitMinutes, setWaitMinutes] = useState('10');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!station) return null;

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await submitCitizenReport({
        stationId: station.id,
        stationName: station.name,
        city: station.city,
        reportType,
        fuelType: reportType === 'queue' || reportType === 'issue' ? undefined : fuelType,
        queueLevel: reportType === 'queue' ? queueLevel : undefined,
        waitMinutes: reportType === 'queue' ? Math.max(0, Math.min(360, Number(waitMinutes) || 0)) : undefined,
        note: note.trim() || undefined,
        deviceFingerprint: getOrCreateAnonymousDeviceId(),
      });
      setSuccessMsg(res.message);
      onSubmitted(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el reporte.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden text-slate-900">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold font-display">Reportar disponibilidad o fila</h2>
            <p className="text-xs text-slate-600 mt-0.5 truncate max-w-[300px]">{station.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {successMsg ? (
          <div className="p-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h3 className="text-base font-bold font-display">Reporte recibido</h3>
            <p className="text-sm text-slate-600">{successMsg}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 px-5 py-2.5 rounded-lg bg-[#0B192C] text-white text-sm font-medium hover:bg-[#163052] cursor-pointer"
            >
              Volver al mapa
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
            <p className="text-xs text-slate-500">
              No requiere registro. Tu reporte de disponibilidad o fila se publica al instante en esta página.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tipo de reporte</label>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as typeof reportType)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="available">Combustible disponible (Sí hay)</option>
                <option value="out_of_stock">Combustible agotado (No hay)</option>
                <option value="queue">Estado de filas</option>
                <option value="issue">Problema o novedad</option>
              </select>
            </div>

            {reportType !== 'queue' && reportType !== 'issue' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Combustible</label>
                <select
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value as FuelType)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {FUEL_ORDER.map((ft) => (
                    <option key={ft} value={ft}>
                      {FUEL_LABELS[ft]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {reportType === 'queue' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nivel de fila</label>
                  <select
                    value={queueLevel}
                    onChange={(e) => setQueueLevel(e.target.value as typeof queueLevel)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="none">Sin fila</option>
                    <option value="short">Corta</option>
                    <option value="medium">Media</option>
                    <option value="long">Larga</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Espera aprox. (min)</label>
                  <input
                    type="number"
                    min="0"
                    max="360"
                    value={waitMinutes}
                    onChange={(e) => setWaitMinutes(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nota adicional (opcional)</label>
              <textarea
                rows={2}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Detalles útiles para otros conductores..."
                className="w-full p-2.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            {error && <p className="text-xs text-red-700 font-medium">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Enviando...' : 'Enviar reporte'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
