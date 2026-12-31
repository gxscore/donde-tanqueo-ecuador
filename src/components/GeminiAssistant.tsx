import React, { useState } from 'react';
import { Camera, Send } from 'lucide-react';
import type { CitizenReportEntry, StationSummary } from '../types';
import { analyzePriceBoardPhoto, askGeminiAssistant, type PriceBoardAnalysis } from '../services/apiClient';
import { FUEL_LABELS, formatUSD } from '../utils/format';

interface GeminiAssistantProps {
  stations: StationSummary[];
  reports: CitizenReportEntry[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTIONS = [
  '¿Qué estaciones cargadas tienen datos recientes de precios?',
  '¿Cómo identifico una inconsistencia entre reportes ciudadanos y precios de propietarios?',
  'Resume la disponibilidad de combustible en las estaciones actuales.',
];

export function GeminiAssistant({ stations, reports }: GeminiAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Soy el Asistente Dónde Tanqueo. Respondo únicamente con la información real cargada en esta plataforma y nunca invento precios, disponibilidad ni ubicaciones. Puedes preguntarme por las estaciones visibles en el mapa o subir una foto de un cartel de precios para leerla.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoResult, setPhotoResult] = useState<PriceBoardAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;
    setError(null);
    setInput('');
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);
    try {
      const stationsContext = stations.slice(0, 20).map((s) => ({
        name: s.name,
        brand: s.brand,
        city: s.city,
        address: s.address,
        source: s.source,
        verified: s.verified,
        distanceKm: s.distanceKm,
        prices: s.prices,
        availability: s.availability,
        queue: s.queue,
      }));
      const reportsContext = reports.slice(0, 20).map((r) => ({
        stationName: r.stationName,
        reportType: r.reportType,
        fuelType: r.fuelType,
        pricePerGallon: r.pricePerGallon,
        queueLevel: r.queueLevel,
        moderationStatus: r.moderationStatus,
        createdAtIso: r.createdAtIso,
      }));
      const answer = await askGeminiAssistant({
        question: q,
        stations: stationsContext,
        reports: reportsContext,
      });
      setMessages((prev) => [...prev, { id: `a_${Date.now()}`, role: 'assistant', text: answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo obtener respuesta del asistente.');
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setError(null);
    setPhotoResult(null);
    setPhotoLoading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.readAsDataURL(file);
      });
      const result = await analyzePriceBoardPhoto(dataUrl, file.type || 'image/jpeg');
      setPhotoResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al analizar la imagen.');
    } finally {
      setPhotoLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-8 flex flex-col bg-white border border-slate-200 rounded-2xl overflow-hidden min-h-[540px]">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#0B192C] text-white">
          <h1 className="text-lg font-bold font-display">Asistente Dónde Tanqueo</h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Conectado a {stations.length} estaciones reales en vista y {reports.length} reportes recientes.
          </p>
        </div>

        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'ml-auto bg-[#0B192C] text-white'
                  : 'bg-slate-100 text-slate-800'
              }`}
            >
              {msg.text}
            </div>
          ))}
          {loading && (
            <div className="max-w-[70%] rounded-2xl px-4 py-3 text-sm bg-slate-100 text-slate-500">
              Consultando datos reales...
            </div>
          )}
        </div>

        <div className="px-5 pb-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void sendQuestion(s)}
              className="text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg px-3 py-1.5 transition-colors cursor-pointer text-left"
            >
              {s}
            </button>
          ))}
        </div>

        {error && <p className="px-5 pb-2 text-xs text-red-700 font-medium">{error}</p>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion(input);
          }}
          className="p-4 border-t border-slate-200 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pregunta por precios, disponibilidad o fuentes..."
            className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="h-11 px-4 rounded-xl bg-emerald-600 text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </form>
      </div>

      {/* Lector de carteles */}
      <aside className="lg:col-span-4 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold font-display text-[#0B192C]">
            Lector de carteles de precios
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Sube una fotografía nítida del cartel de una gasolinera en Ecuador. El sistema extraerá solo valores legibles en USD por galón y marcará baja legibilidad si existe riesgo de error.
          </p>
          <label className="w-full h-11 rounded-xl border border-dashed border-slate-300 hover:border-emerald-600 hover:bg-emerald-50/40 transition-colors flex items-center justify-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <Camera className="w-4 h-4 text-emerald-700" />
            <span>{photoLoading ? 'Analizando imagen...' : 'Seleccionar fotografía'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => void handlePhotoChange(e)} />
          </label>

          {photoResult && (
            <div className="pt-3 border-t border-slate-200 space-y-2.5 text-xs">
              <p className="font-semibold text-slate-900">
                {photoResult.isReadablePriceBoard
                  ? 'Cartel detectado'
                  : 'No se pudo confirmar cartel legible'}
              </p>
              {photoResult.stationNameVisible && (
                <p className="text-slate-600">Estación visible: {photoResult.stationNameVisible}</p>
              )}
              {photoResult.prices.length > 0 ? (
                <div className="divide-y divide-slate-100 border-t border-b border-slate-200">
                  {photoResult.prices.map((p, idx) => (
                    <div key={`${p.fuelType}-${idx}`} className="py-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800">{FUEL_LABELS[p.fuelType]}</span>
                      <span className="font-mono tabular-nums font-bold text-[#0B192C]">
                        {formatUSD(p.pricePerGallon)} · {p.confidence}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500">Sin valores numéricos legibles con certeza.</p>
              )}
              <p className="text-slate-600">{photoResult.observations}</p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
