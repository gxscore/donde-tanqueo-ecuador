import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { MobileTabBar } from './components/MobileTabBar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StationDetailDrawer } from './components/StationDetailDrawer';
import { ReportModal } from './components/ReportModal';
import { GeminiAssistant } from './components/GeminiAssistant';
import { PublicExplorePage } from './pages/PublicExplorePage';
import type { SearchDiscoveryResult, TextSearchRequest } from './maps/FuelMap';
import { REGISTERED_ECUADOR_STATIONS } from './data/registeredStations';
import {
  fetchApprovedFuelData,
  fetchVerifiedStations,
} from './services/firestoreService';
import {
  fetchCitizenReports,
  fetchReferencePrices,
  submitCitizenReport,
} from './services/apiClient';
import {
  ECUADOR_CITIES,
  FUEL_LABELS,
  getOrCreateAnonymousDeviceId,
  haversineDistanceKm,
} from './utils/format';
import { ECUADOR_PROVINCES, buildCantonSearchQuery } from './utils/ecuadorTerritory';
import type {
  AppView,
  AvailabilityRecord,
  CitizenReportEntry,
  FuelPriceRecord,
  FuelType,
  QueueRecord,
  ReferencePriceNote,
  StationSummary,
} from './types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

const FAVORITES_STORAGE_KEY = 'dte_favorite_stations_v1';

function readStoredFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function AppContent() {
  const [activeView, setActiveView] = useState<AppView>('explore');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Estado de mapa / ubicación
  const [provinceLabel, setProvinceLabel] = useState('Pichincha');
  const [cityLabel, setCityLabel] = useState('Quito');
  const [cantonLookupKey, setCantonLookupKey] = useState<string | null>(null);
  const [mapCenter, setMapCenter] = useState({ lat: ECUADOR_CITIES[0].lat, lng: ECUADOR_CITIES[0].lng });
  const [mapZoom, setMapZoom] = useState(ECUADOR_CITIES[0].zoom);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Datos reales combinados (Google Places + Firestore + reportes ciudadanos)
  const [placesStations, setPlacesStations] = useState<StationSummary[]>([]);
  const placesStationsRef = useRef<StationSummary[]>([]);
  placesStationsRef.current = placesStations;
  const [firestoreStations, setFirestoreStations] = useState<StationSummary[]>([]);
  const [approvedPrices, setApprovedPrices] = useState<FuelPriceRecord[]>([]);
  const [approvedAvailability, setApprovedAvailability] = useState<AvailabilityRecord[]>([]);
  const [approvedQueues, setApprovedQueues] = useState<QueueRecord[]>([]);
  const [citizenReports, setCitizenReports] = useState<CitizenReportEntry[]>([]);
  const [referencePrices, setReferencePrices] = useState<ReferencePriceNote[]>([]);
  const [referencePeriod, setReferencePeriod] = useState('');
  const [referenceSource, setReferenceSource] = useState('ARCH / EP Petroecuador');
  const [referenceUpdatedAtIso, setReferenceUpdatedAtIso] = useState<string | null>(null);
  const [referenceCitations, setReferenceCitations] = useState<Array<{ url: string; title?: string }>>([]);
  const [referenceNotice, setReferenceNotice] = useState(
    'Los precios generales de referencia de Ecuador se mantienen separados de cada estación.'
  );
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(null);
  const [syncingData, setSyncingData] = useState(false);
  const [quickReportingKey, setQuickReportingKey] = useState<string | null>(null);
  const [quickFeedback, setQuickFeedback] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [textSearchRequest, setTextSearchRequest] = useState<TextSearchRequest | null>(null);
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => readStoredFavorites());

  // UI interactiva
  const [selectedStation, setSelectedStation] = useState<StationSummary | null>(null);
  const [routeDestination, setRouteDestination] = useState<StationSummary | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    station: StationSummary;
    type: 'available' | 'out_of_stock' | 'queue';
    fuelType?: FuelType;
  } | null>(null);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const applyReferencePayload = useCallback(
    (refRes: {
      updatedAtIso: string | null;
      periodLabel?: string;
      sourceLabel?: string;
      notice: string;
      citations?: Array<{ url: string; title?: string }>;
      fuels: ReferencePriceNote[];
    }) => {
      setReferencePrices(refRes.fuels);
      setReferenceNotice(refRes.notice);
      setReferencePeriod(refRes.periodLabel || '');
      setReferenceSource(refRes.sourceLabel || 'ARCH / EP Petroecuador');
      setReferenceUpdatedAtIso(refRes.updatedAtIso || null);
      setReferenceCitations(Array.isArray(refRes.citations) ? refRes.citations : []);
    },
    []
  );

  const loadBackendData = useCallback(async () => {
    try {
      const [reports, refRes] = await Promise.all([fetchCitizenReports(), fetchReferencePrices()]);
      setCitizenReports(reports);
      applyReferencePayload(refRes);
      setLastSyncIso(new Date().toISOString());
    } catch (err) {
      console.error('Backend fetch error:', err);
    }
  }, [applyReferencePayload]);

  const loadFirestorePublic = useCallback(async () => {
    try {
      const [st, fuelData] = await Promise.all([
        fetchVerifiedStations(),
        fetchApprovedFuelData(),
      ]);
      setFirestoreStations(st);
      setApprovedPrices(fuelData.prices);
      setApprovedAvailability(fuelData.availability);
      setApprovedQueues(fuelData.queues);
    } catch (err) {
      console.error('Firestore public fetch:', err);
    }
  }, []);

  const handleRefreshData = useCallback(async () => {
    setSyncingData(true);
    try {
      await Promise.all([loadBackendData(), loadFirestorePublic()]);
    } finally {
      setSyncingData(false);
    }
  }, [loadBackendData, loadFirestorePublic]);

  const handleQuickAvailability = useCallback(
    async (
      station: StationSummary,
      fuelType: FuelType,
      label: 'Sí hay' | 'No hay' | 'Disponible'
    ) => {
      const key = `${station.id}:${fuelType}`;
      setQuickReportingKey(key);
      setQuickError(null);
      setQuickFeedback(null);
      try {
        const res = await submitCitizenReport({
          stationId: station.id,
          stationName: station.name,
          city: station.city,
          reportType: label === 'No hay' ? 'out_of_stock' : 'available',
          fuelType,
          note: `Confirmado: ${label}`,
          deviceFingerprint: getOrCreateAnonymousDeviceId(),
        });
        setCitizenReports((prev) => [res.report, ...prev]);
        setLastSyncIso(new Date().toISOString());
        setQuickFeedback(
          `¡Listo! "${label}" en ${station.name} (${FUEL_LABELS[fuelType]}) actualizado al instante.`
        );
        window.setTimeout(() => {
          setQuickFeedback((curr) =>
            curr && curr.includes(station.name) ? null : curr
          );
        }, 4000);
      } catch (err) {
        setQuickError(
          err instanceof Error ? err.message : 'No se pudo registrar la disponibilidad.'
        );
        window.setTimeout(() => setQuickError(null), 5000);
      } finally {
        setQuickReportingKey(null);
      }
    },
    []
  );

  useEffect(() => {
    void loadBackendData();
    void loadFirestorePublic();
    const timer = window.setInterval(() => {
      void loadBackendData();
      void loadFirestorePublic();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [loadBackendData, loadFirestorePublic]);


  // Combinar estaciones reales sin duplicados ni datos ficticios
  const mergedStations = useMemo(() => {
    const byId: Record<string, StationSummary> = {};
    const origin = userLocation || mapCenter;

    for (const s of [...placesStations, ...firestoreStations]) {
      byId[s.id] = {
        ...s,
        distanceKm: haversineDistanceKm(origin.lat, origin.lng, s.lat, s.lng),
        prices: { ...s.prices },
        availability: { ...s.availability },
        queue: s.queue ?? null,
      };
    }

    // Incorporar estaciones oficiales verificadas que Google Places no siempre devuelve en áreas rurales
    for (const reg of REGISTERED_ECUADOR_STATIONS) {
      const distKm = haversineDistanceKm(origin.lat, origin.lng, reg.lat, reg.lng);
      const isTargetArea =
        cityLabel === reg.city ||
        (cityLabel === 'Cayambe' && reg.city.toLowerCase().includes('cayambe')) ||
        distKm <= 35;
      if (!isTargetArea) continue;

      const hasDuplicateNearby = Object.values(byId).some(
        (existing) =>
          existing.id !== reg.id &&
          haversineDistanceKm(existing.lat, existing.lng, reg.lat, reg.lng) < 0.35 &&
          existing.name.toLowerCase().includes('pesillo')
      );
      if (!hasDuplicateNearby) {
        byId[reg.id] = {
          ...reg,
          distanceKm: distKm,
          prices: { ...reg.prices },
          availability: { ...reg.availability },
          queue: reg.queue ?? null,
        };
      }
    }

    // Aplicar precios aprobados de Firestore (respetando el más reciente)
    for (const p of approvedPrices) {
      const st = byId[p.stationId];
      if (!st) continue;
      const existing = st.prices[p.fuelType];
      if (!existing || Date.parse(p.updatedAtIso) > Date.parse(existing.updatedAtIso)) {
        st.prices[p.fuelType] = p;
      }
      if (!st.lastUpdatedIso || Date.parse(p.updatedAtIso) > Date.parse(st.lastUpdatedIso)) {
        st.lastUpdatedIso = p.updatedAtIso;
      }
    }

    // Aplicar disponibilidad aprobada
    for (const av of approvedAvailability) {
      const st = byId[av.stationId];
      if (!st) continue;
      const existing = st.availability[av.fuelType];
      if (!existing || Date.parse(av.createdAtIso) > Date.parse(existing.createdAtIso)) {
        st.availability[av.fuelType] = av;
      }
    }

    // Aplicar fila más reciente aprobada
    for (const q of approvedQueues) {
      const st = byId[q.stationId];
      if (!st) continue;
      if (!st.queue || Date.parse(q.createdAtIso) > Date.parse(st.queue.createdAtIso)) {
        st.queue = q;
      }
    }

    // Integrar reportes ciudadanos publicados en vivo desde la misma página
    for (const rep of citizenReports) {
      if (rep.moderationStatus === 'rejected') continue;
      const st = byId[rep.stationId];
      if (!st) continue;

      if (rep.reportType === 'price' && rep.fuelType && typeof rep.pricePerGallon === 'number') {
        const existing = st.prices[rep.fuelType];
        if (!existing || Date.parse(rep.createdAtIso) > Date.parse(existing.updatedAtIso)) {
          st.prices[rep.fuelType] = {
            id: rep.id,
            stationId: rep.stationId,
            stationName: rep.stationName,
            fuelType: rep.fuelType,
            pricePerGallon: rep.pricePerGallon,
            currency: 'USD',
            source: 'SOURCE_CITIZEN_REPORT',
            verified: false,
            moderationStatus: 'approved',
            createdAtIso: rep.createdAtIso,
            updatedAtIso: rep.createdAtIso,
          };
        }
        if (!st.lastUpdatedIso || Date.parse(rep.createdAtIso) > Date.parse(st.lastUpdatedIso)) {
          st.lastUpdatedIso = rep.createdAtIso;
        }
      } else if (
        (rep.reportType === 'available' || rep.reportType === 'out_of_stock') &&
        rep.fuelType
      ) {
        const existing = st.availability[rep.fuelType];
        if (!existing || Date.parse(rep.createdAtIso) > Date.parse(existing.createdAtIso)) {
          st.availability[rep.fuelType] = {
            id: rep.id,
            stationId: rep.stationId,
            stationName: rep.stationName,
            fuelType: rep.fuelType,
            status: rep.reportType === 'available' ? 'available' : 'out_of_stock',
            source: 'SOURCE_CITIZEN_REPORT',
            verified: false,
            moderationStatus: 'approved',
            note: rep.note,
            createdAtIso: rep.createdAtIso,
          };
        }
        if (!st.lastUpdatedIso || Date.parse(rep.createdAtIso) > Date.parse(st.lastUpdatedIso)) {
          st.lastUpdatedIso = rep.createdAtIso;
        }
      } else if (rep.reportType === 'queue' && rep.queueLevel) {
        if (!st.queue || Date.parse(rep.createdAtIso) > Date.parse(st.queue.createdAtIso)) {
          st.queue = {
            id: rep.id,
            stationId: rep.stationId,
            stationName: rep.stationName,
            queueLevel: rep.queueLevel,
            waitMinutes: rep.waitMinutes ?? 0,
            source: 'SOURCE_CITIZEN_REPORT',
            moderationStatus: 'approved',
            note: rep.note,
            createdAtIso: rep.createdAtIso,
          };
        }
        if (!st.lastUpdatedIso || Date.parse(rep.createdAtIso) > Date.parse(st.lastUpdatedIso)) {
          st.lastUpdatedIso = rep.createdAtIso;
        }
      }
    }

    return Object.values(byId);
  }, [
    placesStations,
    firestoreStations,
    approvedPrices,
    approvedAvailability,
    approvedQueues,
    citizenReports,
    userLocation,
    mapCenter,
    cityLabel,
  ]);

  const activeSelectedStation = useMemo(() => {
    if (!selectedStation) return null;
    return mergedStations.find((s) => s.id === selectedStation.id) || selectedStation;
  }, [mergedStations, selectedStation]);

  const handlePlacesDiscovered = useCallback((result: SearchDiscoveryResult) => {
    const byId = new Map<string, StationSummary>();
    for (const s of placesStationsRef.current) byId.set(s.id, s);
    let added = 0;
    for (const s of result.stations) {
      const existing = byId.get(s.id);
      if (!existing) {
        byId.set(s.id, s);
        added += 1;
      } else if (!existing.photoUrl && s.photoUrl) {
        byId.set(s.id, { ...existing, photoUrl: s.photoUrl });
      }
    }

    const next = Array.from(byId.values());
    placesStationsRef.current = next;
    setPlacesStations(next);

    if (result.source === 'area') {
      const msg =
        added > 0
          ? `Se agregaron ${added} gasolineras nuevas en esta zona (${next.length} en total).`
          : 'No se encontraron gasolineras nuevas en esta vista. Mueve el mapa o busca un sector.';
      setSearchFeedback(msg);
      window.setTimeout(() => setSearchFeedback((curr) => (curr === msg ? null : curr)), 4500);
    } else if (result.source === 'text') {
      const msg =
        result.stations.length === 0
          ? `Sin resultados nuevos en Google Maps para "${result.query}".`
          : added > 0
            ? `Google Maps encontró ${added} gasolineras nuevas para "${result.query}" (${next.length} en total).`
            : `Las gasolineras de "${result.query}" ya están en el mapa (${next.length} en total).`;
      setSearchFeedback(msg);
      window.setTimeout(() => setSearchFeedback((curr) => (curr === msg ? null : curr)), 5000);
    }
  }, []);

  const handleTriggerTextSearch = useCallback((query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setTextSearchRequest({ id: Date.now(), query: clean });
  }, []);

  const handleChangeProvince = (province: string) => {
    const provEntry = ECUADOR_PROVINCES.find((p) => p.name === province);
    if (!provEntry) return;
    const nextCanton = provEntry.cantons.includes(provEntry.capital)
      ? provEntry.capital
      : provEntry.cantons[0] || provEntry.capital;
    setProvinceLabel(province);
    setCityLabel(nextCanton);
    setCantonLookupKey(buildCantonSearchQuery(nextCanton, province));
    setPlacesStations([]);
    setSearchFeedback(null);
    setRouteDestination(null);
  };

  const handleChangeCanton = (canton: string, province: string) => {
    setProvinceLabel(province);
    setCityLabel(canton);
    setCantonLookupKey(buildCantonSearchQuery(canton, province));
    setPlacesStations([]);
    setSearchFeedback(null);
    setRouteDestination(null);
  };

  const handleCantonResolved = useCallback(
    (coords: { lat: number; lng: number } | null, zoom: number) => {
      if (coords) {
        setMapCenter(coords);
        setMapZoom(zoom);
      }
      setCantonLookupKey(null);
    },
    []
  );

  const handleLocateUser = () => {
    if (!navigator.geolocation) {
      setLocationError('Tu navegador no admite geolocalización.');
      return;
    }
    setLocationError(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setMapCenter(coords);
        setMapZoom(14);
        setCantonLookupKey(null);
        setProvinceLabel('Ecuador');
        setCityLabel('Tu ubicación');
        setPlacesStations([]);
        setRouteDestination(null);
        setLocating(false);
      },
      () => {
        setLocationError('No se pudo obtener tu ubicación. Revisa los permisos del navegador.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleToggleFavorite = (station: StationSummary) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(station.id)
        ? prev.filter((id) => id !== station.id)
        : [...prev, station.id];
      try {
        window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignorar errores de almacenamiento local
      }
      return next;
    });
  };

  const handleRoute = (station: StationSummary) => {
    setRouteDestination(station);
    setSelectedStation(null);
    setActiveView('explore');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <Header activeView={activeView} onChangeView={setActiveView} />

      <main className="flex-1">
        {activeView === 'explore' && (
          <PublicExplorePage
            center={mapCenter}
            zoom={mapZoom}
            cityLabel={cityLabel}
            provinceLabel={provinceLabel}
            cantonLookupKey={cantonLookupKey}
            userLocation={userLocation}
            stations={mergedStations}
            reports={citizenReports}
            referencePrices={referencePrices}
            referencePeriod={referencePeriod}
            referenceSource={referenceSource}
            referenceUpdatedAtIso={referenceUpdatedAtIso}
            referenceCitations={referenceCitations}
            referenceNotice={referenceNotice}
            lastSyncIso={lastSyncIso}
            syncingData={syncingData}
            onRefreshData={() => void handleRefreshData()}
            quickReportingKey={quickReportingKey}
            quickFeedback={quickFeedback}
            quickError={quickError}
            onQuickAvailability={(station, fuel, label) =>
              void handleQuickAvailability(station, fuel, label)
            }
            selectedStationId={activeSelectedStation?.id ?? null}
            routeDestination={routeDestination}
            onChangeProvince={handleChangeProvince}
            onChangeCanton={handleChangeCanton}
            onCantonResolved={handleCantonResolved}
            onLocateUser={handleLocateUser}
            locating={locating}
            locationError={locationError}
            onSelectStation={setSelectedStation}
            textSearchRequest={textSearchRequest}
            searchFeedback={searchFeedback}
            onTriggerTextSearch={handleTriggerTextSearch}
            onPlacesDiscovered={handlePlacesDiscovered}
            onClearRoute={() => setRouteDestination(null)}
          />
        )}

        {activeView === 'assistant' && (
          <GeminiAssistant stations={mergedStations} reports={citizenReports} />
        )}
      </main>

      <footer className="hidden md:block border-t border-slate-200 bg-white px-6 py-5 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <p>
            Dónde Tanqueo Ecuador · USD por galón · Plataforma independiente. Referencia externa:{' '}
            <a
              href="https://qikstarts.com/dondetanqueo/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-800"
            >
              Qikstarts
            </a>
          </p>
          <p>
            Mapas y rutas impulsados por{' '}
            <a
              href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-800"
            >
              Google Maps Platform
            </a>
          </p>
        </div>
      </footer>

      <MobileTabBar activeView={activeView} onChangeView={setActiveView} />
      <OfflineIndicator />

      <StationDetailDrawer
        station={activeSelectedStation}
        reports={citizenReports}
        referencePrices={referencePrices}
        isFavorite={activeSelectedStation ? favoriteIds.includes(activeSelectedStation.id) : false}
        canFavorite={true}
        quickReportingKey={quickReportingKey}
        quickFeedback={quickFeedback}
        onClose={() => setSelectedStation(null)}
        onRoute={handleRoute}
        onToggleFavorite={handleToggleFavorite}
        onQuickAvailability={(station, fuel, label) =>
          void handleQuickAvailability(station, fuel, label)
        }
        onOpenReport={(station, type, fuelType) =>
          setReportTarget({ station, type, fuelType })
        }
      />

      {reportTarget && (
        <ReportModal
          station={reportTarget.station}
          initialType={reportTarget.type}
          initialFuelType={reportTarget.fuelType}
          onClose={() => setReportTarget(null)}
          onSubmitted={(rep) => {
            setCitizenReports((prev) => [rep, ...prev]);
            setLastSyncIso(new Date().toISOString());
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <APIProvider apiKey={MAPS_API_KEY} language="es" region="EC">
        <AppContent />
      </APIProvider>
    </ErrorBoundary>
  );
}
