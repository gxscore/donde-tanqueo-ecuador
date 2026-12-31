import { useEffect, useMemo, useState } from 'react';
import { Clock, LocateFixed, Map as MapIcon, List, RefreshCw, Search } from 'lucide-react';
import type { CitizenReportEntry, FuelType, ReferencePriceNote, StationSummary } from '../types';
import {
  AVAILABILITY_LABELS,
  FUEL_LABELS,
  FUEL_ORDER,
  QUEUE_LABELS,
  formatRelativeTime,
  formatUSD,
  isFreshRecord,
} from '../utils/format';
import {
  ECUADOR_PROVINCES,
  TOTAL_CANTONS,
  TOTAL_PROVINCES,
  findMatchingCantons,
  getCantonsByProvince,
} from '../utils/ecuadorTerritory';
import { FuelMap, type SearchDiscoveryResult, type TextSearchRequest } from '../maps/FuelMap';
import { SourceLabel } from '../components/SourceLabel';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface PublicExplorePageProps {
  center: { lat: number; lng: number };
  zoom: number;
  cityLabel: string;
  provinceLabel: string;
  cantonLookupKey: string | null;
  userLocation: { lat: number; lng: number } | null;
  stations: StationSummary[];
  reports: CitizenReportEntry[];
  referencePrices: ReferencePriceNote[];
  referencePeriod: string;
  referenceSource: string;
  referenceUpdatedAtIso: string | null;
  referenceCitations: Array<{ url: string; title?: string }>;
  referenceNotice: string;
  lastSyncIso: string | null;
  syncingData: boolean;
  onRefreshData: () => void;
  quickReportingKey: string | null;
  quickFeedback: string | null;
  quickError: string | null;
  onQuickAvailability: (
    station: StationSummary,
    fuelType: FuelType,
    label: 'Sí hay' | 'No hay' | 'Disponible'
  ) => void;
  selectedStationId: string | null;
  routeDestination: StationSummary | null;
  onChangeProvince: (province: string) => void;
  onChangeCanton: (canton: string, province: string) => void;
  onCantonResolved: (coords: { lat: number; lng: number } | null, zoom: number) => void;
  onLocateUser: () => void;
  locating: boolean;
  locationError: string | null;
  onSelectStation: (station: StationSummary) => void;
  textSearchRequest: TextSearchRequest | null;
  searchFeedback: string | null;
  onTriggerTextSearch: (query: string) => void;
  onPlacesDiscovered: (result: SearchDiscoveryResult) => void;
  onClearRoute: () => void;
}

type TimeWindow = '1' | '6' | '24' | 'all';

const TIME_WINDOWS: Array<{ id: TimeWindow; label: string; maxHours: number }> = [
  { id: '1', label: 'Última hora', maxHours: 1 },
  { id: '6', label: 'Últimas 6 h', maxHours: 6 },
  { id: '24', label: 'Últimas 24 h', maxHours: 24 },
  { id: 'all', label: 'Todo', maxHours: 24 * 365 },
];

export function PublicExplorePage({
  center,
  zoom,
  cityLabel,
  provinceLabel,
  cantonLookupKey,
  userLocation,
  stations,
  reports,
  referencePrices,
  referencePeriod,
  referenceSource,
  referenceCitations,
  referenceNotice,
  lastSyncIso,
  syncingData,
  onRefreshData,
  quickReportingKey,
  quickFeedback,
  quickError,
  onQuickAvailability,
  selectedStationId,
  routeDestination,
  onChangeProvince,
  onChangeCanton,
  onCantonResolved,
  onLocateUser,
  locating,
  locationError,
  onSelectStation,
  textSearchRequest,
  searchFeedback,
  onTriggerTextSearch,
  onPlacesDiscovered,
  onClearRoute,
}: PublicExplorePageProps) {
  const [searchText, setSearchText] = useState('');
  const [selectedFuel, setSelectedFuel] = useState<FuelType | 'all'>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('24');
  const [mobileMode, setMobileMode] = useState<'map' | 'list'>('map');
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const windowHours = TIME_WINDOWS.find((w) => w.id === timeWindow)?.maxHours ?? 24;
  const cantonsForProvince = useMemo(() => getCantonsByProvince(provinceLabel), [provinceLabel]);
  const cantonMatches = useMemo(() => findMatchingCantons(searchText), [searchText]);
  const refByFuel = useMemo(() => {
    const map = new Map<FuelType, ReferencePriceNote>();
    for (const r of referencePrices) map.set(r.fuelType, r);
    return map;
  }, [referencePrices]);

  const recentReportsCount = useMemo(() => {
    if (timeWindow === 'all') return reports.length;
    const cutoff = nowTick - windowHours * 3600 * 1000;
    return reports.filter((r) => Date.parse(r.createdAtIso) >= cutoff).length;
  }, [reports, timeWindow, windowHours, nowTick]);

  const filteredStations = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return stations
      .filter((s) => {
        if (q) {
          const match =
            s.name.toLowerCase().includes(q) ||
            s.brand.toLowerCase().includes(q) ||
            s.address.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (onlyAvailable) {
          const checkFuels: FuelType[] = selectedFuel === 'all' ? FUEL_ORDER : [selectedFuel];
          const hasAvail = checkFuels.some((f) => {
            const av = s.availability[f];
            return av && av.status === 'available' && isFreshRecord(av.createdAtIso, windowHours);
          });
          if (!hasAvail) return false;
        }
        return true;
      })
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }, [stations, searchText, onlyAvailable, selectedFuel, windowHours, nowTick]);

  return (
    <div className="space-y-6 pb-20 md:pb-12">
      {/* Hero editorial compacto */}
      <section className="relative w-full h-56 md:h-64 bg-[#0B192C] overflow-hidden">
        <img
          src="/src/assets/images/hero_ecuador_station_1798744330215.jpg"
          alt="Estación de servicio en carretera de Ecuador al amanecer"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B192C]/92 via-[#0B192C]/72 to-[#0B192C]/35" />
        <div className="relative z-10 max-w-7xl mx-auto h-full px-4 md:px-6 flex flex-col justify-center">
          <div className="max-w-2xl">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold font-display text-white tracking-tight leading-tight text-balance">
              Dónde Tanqueo Ecuador
            </h1>
            <p className="mt-2 text-sm md:text-base text-slate-200 max-w-xl leading-relaxed">
              Estaciones reales, precios verificables por galón en USD, disponibilidad y filas con trazabilidad clara de cada fuente.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onLocateUser}
                disabled={locating}
                className="h-10 px-4 rounded-lg bg-emerald-600 text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-emerald-700 disabled:opacity-70 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LocateFixed className="w-4 h-4 shrink-0" />
                <span>{locating ? 'Ubicando...' : 'Usar mi ubicación'}</span>
              </button>
              <PWAInstallButton compact={false} />
            </div>
            {locationError && <p className="text-xs text-amber-300 mt-2">{locationError}</p>}
          </div>
        </div>
      </section>

      {/* Precios oficiales vigentes de combustibles en Ecuador (solo lectura) */}
      <section className="max-w-7xl mx-auto px-4 md:px-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base md:text-lg font-bold font-display text-[#0B192C]">
                Precios oficiales vigentes en Ecuador
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {referencePeriod ? `Vigencia: ${referencePeriod}` : 'Tarifas nacionales'} ·{' '}
                {referenceSource || 'ARCH / EP Petroecuador'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SourceLabel source="SOURCE_OFFICIAL" verified />
              <button
                type="button"
                onClick={onRefreshData}
                disabled={syncingData}
                className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B192C] inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingData ? 'animate-spin' : ''}`} />
                <span>{syncingData ? 'Actualizando...' : 'Actualizar disponibilidad'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 pt-4">
            {referencePrices.map((ref) => (
              <div
                key={ref.fuelType}
                className="space-y-1 border-l-2 border-emerald-600 pl-3.5"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {ref.label}
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#0B192C]">
                  {ref.pricePerGallon != null ? formatUSD(ref.pricePerGallon) : '—'}
                </p>
                <p className="text-[11px] font-medium text-slate-600">
                  {ref.regulated === false
                    ? 'USD / galón · Referencial libre'
                    : 'USD / galón · Regulado'}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
            <p>{referenceNotice}</p>
            {referenceCitations.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {referenceCitations.slice(0, 2).map((c) => (
                  <a
                    key={c.url}
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-slate-800 whitespace-nowrap"
                  >
                    {c.title || 'Fuente oficial'}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Barra de búsqueda y filtros */}
      <section className="max-w-7xl mx-auto px-4 md:px-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchText.trim()) {
                    e.preventDefault();
                    onTriggerTextSearch(searchText.trim());
                  }
                }}
                placeholder="Buscar gasolinera, marca, avenida o sector..."
                className="w-full h-11 pl-10 pr-3 rounded-xl bg-white border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
              />
            </div>
            {searchText.trim().length >= 2 && (
              <button
                type="button"
                onClick={() => onTriggerTextSearch(searchText.trim())}
                className="h-11 px-3.5 rounded-xl bg-[#0B192C] text-white text-xs font-semibold hover:bg-[#163052] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Buscar en mapa
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
            <select
              aria-label="Seleccionar provincia de Ecuador"
              value={provinceLabel}
              onChange={(e) => onChangeProvince(e.target.value)}
              className="h-11 px-3 rounded-xl bg-white border border-slate-300 text-sm font-medium text-slate-800 sm:min-w-[185px]"
            >
              {provinceLabel === 'Ecuador' && (
                <option value="Ecuador">Ubicación actual (GPS)</option>
              )}
              {ECUADOR_PROVINCES.map((prov) => (
                <option key={prov.name} value={prov.name}>
                  {prov.name} ({prov.cantons.length})
                </option>
              ))}
            </select>

            <select
              aria-label="Seleccionar cantón de Ecuador"
              value={cityLabel}
              onChange={(e) => onChangeCanton(e.target.value, provinceLabel)}
              disabled={cantonsForProvince.length === 0}
              className="h-11 px-3 rounded-xl bg-white border border-slate-300 text-sm font-medium text-slate-800 sm:min-w-[185px] disabled:opacity-60"
            >
              {provinceLabel === 'Ecuador' && (
                <option value="Tu ubicación">Tu ubicación</option>
              )}
              {cantonsForProvince.map((canton) => (
                <option key={canton} value={canton}>
                  {canton}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setOnlyAvailable((v) => !v)}
            className={`h-11 px-4 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              onlyAvailable
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Solo con disponibilidad confirmada
          </button>
        </div>

        {cantonMatches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600 font-medium">Ir directamente a cantón:</span>
            {cantonMatches.map((m) => (
              <button
                key={`${m.province}-${m.canton}`}
                type="button"
                onClick={() => {
                  onChangeCanton(m.canton, m.province);
                  setSearchText('');
                }}
                className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                {m.canton}, {m.province}
              </button>
            ))}
          </div>
        )}

        {/* Selector de combustible + vista móvil */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setSelectedFuel('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedFuel === 'all' ? 'bg-white text-[#0B192C] shadow-sm' : 'text-slate-600 hover:text-[#0B192C]'
              }`}
            >
              Todos
            </button>
            {FUEL_ORDER.map((fuel) => (
              <button
                key={fuel}
                type="button"
                onClick={() => setSelectedFuel(fuel)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedFuel === fuel ? 'bg-white text-[#0B192C] shadow-sm' : 'text-slate-600 hover:text-[#0B192C]'
                }`}
              >
                {FUEL_LABELS[fuel]}
              </button>
            ))}
          </div>

          <div className="flex md:hidden items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setMobileMode('map')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                mobileMode === 'map' ? 'bg-white text-[#0B192C] shadow-sm' : 'text-slate-600'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Mapa
            </button>
            <button
              type="button"
              onClick={() => setMobileMode('list')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                mobileMode === 'list' ? 'bg-white text-[#0B192C] shadow-sm' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Lista
            </button>
          </div>

          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {cantonLookupKey
              ? `Ubicando ${cityLabel}, ${provinceLabel}...`
              : `${filteredStations.length} estaciones en ${cityLabel}, ${provinceLabel} · ${TOTAL_PROVINCES} provincias / ${TOTAL_CANTONS} cantones · ${recentReportsCount} reportes`}
          </p>
        </div>

        {/* Disponibilidad por tiempo */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B192C] mr-1">
              <Clock className="w-3.5 h-3.5 text-emerald-700" />
              Disponibilidad por tiempo:
            </span>
            {TIME_WINDOWS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setTimeWindow(w.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  timeWindow === w.id
                    ? 'bg-[#0B192C] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {lastSyncIso
              ? `Actualizado ${formatRelativeTime(lastSyncIso)} · Auto cada 30 s`
              : 'Actualización automática cada 30 s'}
          </p>
        </div>

        {searchFeedback && (
          <p className="text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-xl px-4 py-2.5">
            {searchFeedback}
          </p>
        )}
        {quickFeedback && (
          <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
            {quickFeedback}
          </p>
        )}
        {quickError && (
          <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
            {quickError}
          </p>
        )}

        {/* Vista principal Mapa + Lista */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className={`lg:col-span-8 h-[540px] ${mobileMode === 'list' ? 'hidden md:block' : 'block'}`}>
            <FuelMap
              center={center}
              zoom={zoom}
              cityLabel={cityLabel}
              provinceLabel={provinceLabel}
              cantonLookupKey={cantonLookupKey}
              userLocation={userLocation}
              stations={filteredStations}
              selectedStationId={selectedStationId}
              selectedFuel={selectedFuel}
              referencePrices={referencePrices}
              routeDestination={routeDestination}
              textSearchRequest={textSearchRequest}
              onSelectStation={onSelectStation}
              onPlacesDiscovered={onPlacesDiscovered}
              onCantonResolved={onCantonResolved}
              onClearRoute={onClearRoute}
            />
          </div>

          <div
            className={`lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col max-h-[540px] overflow-hidden ${
              mobileMode === 'map' ? 'hidden md:flex' : 'flex'
            }`}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold font-display text-[#0B192C]">Estaciones encontradas</h2>
              <span className="text-xs text-slate-500">Orden: distancia</span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
              {filteredStations.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  No se encontraron estaciones con estos filtros en {cityLabel}.
                </div>
              ) : (
                filteredStations.map((station) => {
                  const selected = station.id === selectedStationId;
                  const priceObj =
                    selectedFuel !== 'all'
                      ? station.prices[selectedFuel]
                      : station.prices.extra ??
                        station.prices.ecopais ??
                        station.prices.super ??
                        station.prices.diesel_premium;
                  const targetFuel: FuelType = selectedFuel === 'all' ? 'extra' : selectedFuel;
                  const availObj =
                    selectedFuel !== 'all'
                      ? station.availability[selectedFuel]
                      : station.availability.extra ??
                        station.availability.ecopais ??
                        station.availability.super ??
                        station.availability.diesel_premium;
                  const hasFreshPrice = priceObj && isFreshRecord(priceObj.updatedAtIso, 24);
                  const fallbackRef = refByFuel.get(targetFuel);
                  const availFresh = Boolean(
                    availObj && isFreshRecord(availObj.createdAtIso, windowHours)
                  );
                  const availStatus = availFresh && availObj ? availObj.status : 'unknown';
                  const rowKey = `${station.id}:${targetFuel}`;
                  const busy = quickReportingKey === rowKey;

                  return (
                    <div
                      key={station.id}
                      onClick={() => onSelectStation(station)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectStation(station);
                        }
                      }}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        selected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#0B192C] truncate">
                            {station.name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {station.brand}
                            {station.distanceKm !== undefined ? ` · ${station.distanceKm} km` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          {hasFreshPrice ? (
                            <>
                              <p className="text-sm font-bold font-mono tabular-nums text-[#0B192C]">
                                {formatUSD(priceObj.pricePerGallon)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {FUEL_LABELS[priceObj.fuelType]}
                              </p>
                            </>
                          ) : fallbackRef?.pricePerGallon != null ? (
                            <>
                              <p className="text-sm font-bold font-mono tabular-nums text-slate-700">
                                {formatUSD(fallbackRef.pricePerGallon)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {fallbackRef.label} · {fallbackRef.regulated === false ? 'Ref. libre' : 'Oficial'}
                              </p>
                            </>
                          ) : (
                            <p className="text-[11px] font-medium text-slate-500">Sin dato reciente</p>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span
                          className={
                            availStatus === 'available'
                              ? 'text-emerald-700 font-semibold'
                              : availStatus === 'low'
                                ? 'text-amber-700 font-semibold'
                                : availStatus === 'out_of_stock'
                                  ? 'text-red-700 font-semibold'
                                  : 'text-slate-500'
                          }
                        >
                          {AVAILABILITY_LABELS[availStatus]}
                        </span>
                        {availFresh && availObj?.createdAtIso && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-600 font-mono tabular-nums text-[11px]">
                              {formatRelativeTime(availObj.createdAtIso)}
                            </span>
                          </>
                        )}
                        {station.queue && isFreshRecord(station.queue.createdAtIso, 3) && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-600">{QUEUE_LABELS[station.queue.queueLevel]}</span>
                          </>
                        )}
                      </div>

                      {/* Botones rápidos de disponibilidad */}
                      <div
                        className="mt-2.5 grid grid-cols-3 gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onQuickAvailability(station, targetFuel, 'Sí hay')}
                          className="h-8 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          Sí hay
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onQuickAvailability(station, targetFuel, 'Disponible')}
                          className="h-8 rounded-lg bg-teal-700 text-white text-[11px] font-semibold hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          Disponible
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onQuickAvailability(station, targetFuel, 'No hay')}
                          className="h-8 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          No hay
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <SourceLabel source={station.source} />
                        <span className="text-[11px] text-slate-400">
                          {FUEL_LABELS[targetFuel]}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </section>

    </div>
  );
}
