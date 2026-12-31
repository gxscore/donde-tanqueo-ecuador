import { useState } from 'react';
import {
  Clock,
  Heart,
  MapPin,
  Navigation,
  Share2,
  X,
} from 'lucide-react';
import type { CitizenReportEntry, FuelType, ReferencePriceNote, StationSummary } from '../types';
import {
  AVAILABILITY_LABELS,
  FUEL_LABELS,
  FUEL_ORDER,
  QUEUE_LABELS,
  formatDateTimeEC,
  formatRelativeTime,
  formatUSD,
  isFreshRecord,
  pickStationPhoto,
} from '../utils/format';
import { SourceLabel } from './SourceLabel';

interface StationDetailDrawerProps {
  station: StationSummary | null;
  reports: CitizenReportEntry[];
  referencePrices: ReferencePriceNote[];
  isFavorite: boolean;
  canFavorite: boolean;
  quickReportingKey: string | null;
  quickFeedback: string | null;
  onClose: () => void;
  onRoute: (station: StationSummary) => void;
  onToggleFavorite: (station: StationSummary) => void;
  onQuickAvailability: (
    station: StationSummary,
    fuelType: FuelType,
    label: 'Sí hay' | 'No hay' | 'Disponible'
  ) => void;
  onOpenReport: (
    station: StationSummary,
    defaultType: 'available' | 'out_of_stock' | 'queue',
    fuelType?: FuelType
  ) => void;
}

export function StationDetailDrawer({
  station,
  reports,
  referencePrices,
  isFavorite,
  canFavorite,
  quickReportingKey,
  quickFeedback,
  onClose,
  onRoute,
  onToggleFavorite,
  onQuickAvailability,
  onOpenReport,
}: StationDetailDrawerProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!station) return null;

  const photo = pickStationPhoto(station.id, imgFailed ? undefined : station.photoUrl);
  const stationReports = reports.filter((r) => r.stationId === station.id).slice(0, 6);

  const handleShare = async () => {
    const shareText = `${station.name} — ${station.address} (${station.lat.toFixed(5)}, ${station.lng.toFixed(5)})`;
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${station.lat},${station.lng}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: station.name, text: shareText, url: mapUrl });
      } else {
        await navigator.clipboard.writeText(`${shareText} · ${mapUrl}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Cancelado por usuario
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end md:items-stretch md:justify-end bg-slate-950/40 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-label={`Ficha de ${station.name}`}
        className="w-full md:w-[440px] max-h-[90vh] md:max-h-full bg-white rounded-t-3xl md:rounded-none shadow-2xl overflow-y-auto flex flex-col"
      >
        {/* Cabecera visual */}
        <div className="relative h-48 w-full bg-[#0B192C] shrink-0 overflow-hidden">
          <img
            src={photo}
            alt={`Fotografía de ${station.name}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B192C]/90 via-[#0B192C]/35 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ficha"
            className="absolute top-3 right-3 w-9 h-9 rounded-full bg-slate-950/60 text-white flex items-center justify-center hover:bg-slate-950/80 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="absolute bottom-3 left-4 right-4 text-white">
            <p className="text-xs text-slate-200 font-medium">{station.brand}</p>
            <h2 className="text-xl font-bold font-display leading-snug mt-0.5">{station.name}</h2>
          </div>
        </div>

        {/* Contenido */}
        <div className="p-5 space-y-6 flex-1">
          {/* Dirección, coordenadas y horarios */}
          <div className="space-y-2 text-sm text-slate-700">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <p>{station.address}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {station.city}, {station.province}
                  {station.distanceKm !== undefined ? ` · ${station.distanceKm} km` : ''}
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                  {station.lat.toFixed(5)}, {station.lng.toFixed(5)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{station.hours || 'Horario no verificado en la base de datos'}</span>
            </div>
            <div className="pt-1">
              <SourceLabel source={station.source} verified={station.verified} />
            </div>
          </div>

          {/* Botones principales */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onRoute(station)}
              className="col-span-2 h-11 rounded-xl bg-[#0B192C] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#163052] transition-colors cursor-pointer"
            >
              <Navigation className="w-4 h-4" />
              <span>Cómo llegar</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenReport(station, 'queue')}
              className="h-10 rounded-lg border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Reportar fila
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="h-10 rounded-lg border border-slate-300 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{copied ? 'Enlace copiado' : 'Compartir'}</span>
            </button>
            {canFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(station)}
                className={`col-span-2 h-10 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isFavorite
                    ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-emerald-600' : ''}`} />
                <span>{isFavorite ? 'Guardada en favoritos' : 'Guardar en favoritos'}</span>
              </button>
            )}
          </div>

          {/* Combustibles, precios oficiales y disponibilidad instantánea */}
          <section>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold text-[#0B192C] font-display">
                Disponibilidad y precios oficiales (USD / gal)
              </h3>
            </div>
            {quickFeedback && (
              <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-3">
                {quickFeedback}
              </p>
            )}
            <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
              {FUEL_ORDER.map((fuel: FuelType) => {
                const price = station.prices[fuel];
                const avail = station.availability[fuel];
                const ref = referencePrices.find((r) => r.fuelType === fuel);
                const priceFresh = price && isFreshRecord(price.updatedAtIso, 24);
                const availFresh = avail && isFreshRecord(avail.createdAtIso, 24);
                const availStatus = availFresh ? avail.status : 'unknown';
                const rowKey = `${station.id}:${fuel}`;
                const busy = quickReportingKey === rowKey;

                return (
                  <div key={fuel} className="py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{FUEL_LABELS[fuel]}</p>
                        <p
                          className={`text-xs mt-0.5 font-medium ${
                            availStatus === 'available'
                              ? 'text-emerald-700'
                              : availStatus === 'low'
                                ? 'text-amber-700'
                                : availStatus === 'out_of_stock'
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                          }`}
                        >
                          {AVAILABILITY_LABELS[availStatus]}
                          {availFresh && avail?.createdAtIso
                            ? ` · ${formatRelativeTime(avail.createdAtIso)}`
                            : ''}
                        </p>
                        {priceFresh ? (
                          <div className="mt-1 space-y-0.5">
                            <SourceLabel source={price.source} verified={price.verified} />
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {formatDateTimeEC(price.updatedAtIso)}
                            </p>
                          </div>
                        ) : ref?.pricePerGallon != null ? (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {ref.sourceLabel || 'ARCH / EP Petroecuador'}
                          </p>
                        ) : null}
                      </div>
                      <div className="text-right shrink-0">
                        {priceFresh ? (
                          <>
                            <p className="text-base font-bold font-mono tabular-nums text-[#0B192C]">
                              {formatUSD(price.pricePerGallon)}
                            </p>
                            <p className="text-[11px] text-slate-500">/ galón</p>
                          </>
                        ) : ref?.pricePerGallon != null ? (
                          <>
                            <p className="text-base font-bold font-mono tabular-nums text-slate-700">
                              {formatUSD(ref.pricePerGallon)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {ref.regulated === false ? 'Ref. libre / gal' : 'Oficial / gal'}
                            </p>
                          </>
                        ) : (
                          <p className="text-xs font-medium text-slate-500">Sin dato reciente</p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onQuickAvailability(station, fuel, 'Sí hay')}
                        className="h-9 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        Sí hay
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onQuickAvailability(station, fuel, 'Disponible')}
                        className="h-9 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        Disponible
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onQuickAvailability(station, fuel, 'No hay')}
                        className="h-9 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        No hay
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Estado de filas */}
          <section>
            <h3 className="text-sm font-bold text-[#0B192C] font-display mb-2">Estado de filas</h3>
            {station.queue && isFreshRecord(station.queue.createdAtIso, 3) ? (
              <div className="text-sm text-slate-700">
                <p className="font-semibold">
                  {QUEUE_LABELS[station.queue.queueLevel]} · {station.queue.waitMinutes} min aprox.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Actualizado {formatRelativeTime(station.queue.createdAtIso)}
                </p>
                <SourceLabel source={station.queue.source} className="mt-0.5" />
              </div>
            ) : (
              <p className="text-xs text-slate-500">SIN INFORMACIÓN RECIENTE de filas en las últimas 3 horas.</p>
            )}
          </section>

          {/* Reportes ciudadanos recientes */}
          <section>
            <h3 className="text-sm font-bold text-[#0B192C] font-display mb-2">
              Reportes ciudadanos recientes
            </h3>
            {stationReports.length === 0 ? (
              <p className="text-xs text-slate-500">
                Aún no hay reportes ciudadanos recientes para esta estación.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-200">
                {stationReports.map((rep) => (
                  <div key={rep.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-slate-800 font-medium">
                      <span>
                        {rep.reportType === 'price' && rep.fuelType && rep.pricePerGallon != null
                          ? `Precio ${FUEL_LABELS[rep.fuelType]}: ${formatUSD(rep.pricePerGallon)}`
                          : rep.reportType === 'available' && rep.fuelType
                            ? `${FUEL_LABELS[rep.fuelType]} disponible`
                            : rep.reportType === 'out_of_stock' && rep.fuelType
                              ? `${FUEL_LABELS[rep.fuelType]} agotado`
                              : rep.reportType === 'queue' && rep.queueLevel
                                ? `${QUEUE_LABELS[rep.queueLevel]} (${rep.waitMinutes ?? 0} min)`
                                : 'Reporte de novedad'}
                      </span>
                      <span className="text-slate-500 font-normal">
                        {formatRelativeTime(rep.createdAtIso)}
                      </span>
                    </div>
                    {rep.note && <p className="text-slate-600 mt-1">{rep.note}</p>}
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {rep.reporterTag} · Publicado · Reporte ciudadano
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
