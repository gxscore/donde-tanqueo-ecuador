import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MarkerClusterer } from '@googlemaps/markerclusterer';
import { Navigation, X } from 'lucide-react';
import type { FuelType, ReferencePriceNote, StationSummary } from '../types';
import { detectBrandFromName, formatUSD, haversineDistanceKm, sanitizeId } from '../utils/format';
import { findMatchingCantons } from '../utils/ecuadorTerritory';

export interface RouteSummary {
  distanceKm: number;
  durationMinutes: number;
}

interface FuelMapProps {
  center: { lat: number; lng: number };
  zoom: number;
  cityLabel: string;
  provinceLabel: string;
  cantonLookupKey: string | null;
  userLocation: { lat: number; lng: number } | null;
  stations: StationSummary[];
  selectedStationId: string | null;
  selectedFuel: FuelType | 'all';
  referencePrices: ReferencePriceNote[];
  routeDestination: StationSummary | null;
  textSearchRequest: TextSearchRequest | null;
  onSelectStation: (station: StationSummary) => void;
  onPlacesDiscovered: (result: SearchDiscoveryResult) => void;
  onCantonResolved: (coords: { lat: number; lng: number } | null, zoom: number) => void;
  onClearRoute: () => void;
}

function getStationPinColor(station: StationSummary, selectedFuel: FuelType | 'all'): string {
  const fuelKeys: FuelType[] = selectedFuel === 'all' ? ['extra', 'ecopais', 'super', 'diesel_premium'] : [selectedFuel];
  const statuses = fuelKeys
    .map((k) => station.availability[k]?.status)
    .filter((s): s is 'available' | 'low' | 'out_of_stock' => Boolean(s));

  if (statuses.includes('available')) return '#059669'; // emerald-600
  if (statuses.includes('low')) return '#d97706'; // amber-600
  if (statuses.length > 0 && statuses.every((s) => s === 'out_of_stock')) return '#dc2626'; // red-600
  return '#0f2744'; // deep navy
}

const PLACES_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'regularOpeningHours',
  'photos',
];

const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export interface TextSearchRequest {
  id: number;
  query: string;
}

export interface SearchDiscoveryResult {
  stations: StationSummary[];
  source: 'auto' | 'area' | 'text';
  query?: string;
}

function mapGooglePlacesToStations(
  places: google.maps.places.Place[],
  origin: { lat: number; lng: number },
  cityLabel: string,
  provinceLabel: string
): StationSummary[] {
  const results: StationSummary[] = [];
  const seenIds = new Set<string>();
  for (const p of places) {
    const loc = p.location;
    if (!loc || !p.id) continue;
    const id = sanitizeId(`gm_${p.id}`);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const lat = loc.lat();
    const lng = loc.lng();
    const name = p.displayName || 'Estación de servicio';
    const address = p.formattedAddress || `${cityLabel}, ${provinceLabel}, Ecuador`;
    let photoUrl: string | undefined;
    try {
      if (p.photos && p.photos.length > 0) {
        photoUrl = p.photos[0].getURI({ maxWidth: 800 });
      }
    } catch {
      photoUrl = undefined;
    }
    const hours = p.regularOpeningHours?.weekdayDescriptions?.[0];
    results.push({
      id,
      name,
      brand: detectBrandFromName(name),
      address,
      city: cityLabel,
      province: provinceLabel,
      lat,
      lng,
      hours,
      photoUrl,
      googlePlaceId: p.id,
      source: 'GOOGLE_PLACES',
      verified: true,
      distanceKm: haversineDistanceKm(origin.lat, origin.lng, lat, lng),
      prices: {},
      availability: {},
      queue: null,
      lastUpdatedIso: null,
    });
  }
  return results;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err);
  return msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429');
}

function getBoundsRadiusMeters(
  bounds: google.maps.LatLngBounds | null | undefined,
  center: { lat: number; lng: number },
  fallback: number
): number {
  if (!bounds) return fallback;
  const ne = bounds.getNorthEast();
  const radiusKm = haversineDistanceKm(center.lat, center.lng, ne.lat(), ne.lng());
  return Math.min(40000, Math.max(3000, Math.round(radiusKm * 1000)));
}

function CantonLocationResolver({
  cantonLookupKey,
  onResolved,
}: {
  cantonLookupKey: string | null;
  onResolved: (coords: { lat: number; lng: number } | null, zoom: number) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const lastResolvedRef = useRef<string | null>(null);
  const onResolvedRef = useRef(onResolved);

  useEffect(() => {
    onResolvedRef.current = onResolved;
  });

  useEffect(() => {
    if (!cantonLookupKey) {
      lastResolvedRef.current = null;
      return;
    }
    if (!placesLib || lastResolvedRef.current === cantonLookupKey) return;
    lastResolvedRef.current = cantonLookupKey;
    let cancelled = false;

    placesLib.Place.searchByText({
      textQuery: cantonLookupKey,
      fields: ['location', 'displayName'],
      region: 'EC',
      language: 'es',
      maxResultCount: 1,
      internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
    })
      .then(({ places }) => {
        if (cancelled) return;
        const loc = places?.[0]?.location;
        if (loc) {
          onResolvedRef.current({ lat: loc.lat(), lng: loc.lng() }, 13);
        } else {
          onResolvedRef.current(null, 13);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        } else {
          console.error('Error resolviendo cantón:', err);
        }
        onResolvedRef.current(null, 13);
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, cantonLookupKey]);

  return null;
}

function MapCameraSync({ center, zoom }: { center: { lat: number; lng: number }; zoom: number }) {
  const map = useMap();
  const lastKeyRef = useRef('');

  useEffect(() => {
    if (!map) return;
    const key = `${center.lat.toFixed(4)},${center.lng.toFixed(4)}:${zoom}`;
    if (lastKeyRef.current === key) return;
    lastKeyRef.current = key;
    map.panTo(center);
    map.setZoom(zoom);
  }, [map, center.lat, center.lng, zoom]);

  return null;
}

function PlacesGasStationLoader({
  center,
  cityLabel,
  provinceLabel,
  isResolvingCanton,
  userLocation,
  textSearchRequest,
  onDiscovered,
}: {
  center: { lat: number; lng: number };
  cityLabel: string;
  provinceLabel: string;
  isResolvingCanton: boolean;
  userLocation: { lat: number; lng: number } | null;
  textSearchRequest: TextSearchRequest | null;
  onDiscovered: (result: SearchDiscoveryResult) => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const lastKeyRef = useRef<string | null>(null);
  const lastTextSearchIdRef = useRef<number | null>(null);
  const onDiscoveredRef = useRef(onDiscovered);
  const userLocationRef = useRef(userLocation);
  const [searchingArea, setSearchingArea] = useState(false);

  useEffect(() => {
    onDiscoveredRef.current = onDiscovered;
    userLocationRef.current = userLocation;
  });

  const centerKey = `${center.lat.toFixed(3)},${center.lng.toFixed(3)}:${cityLabel}:${provinceLabel}`;

  // Búsqueda inicial combinada (searchNearby + searchByText) para superar el límite de 20 resultados
  useEffect(() => {
    if (!placesLib || isResolvingCanton || lastKeyRef.current === centerKey) return;
    lastKeyRef.current = centerKey;
    let cancelled = false;

    const runInitialSearch = async () => {
      const origin = userLocationRef.current || center;
      const isOlmedoCayambe =
        cityLabel.toLowerCase().includes('olmedo') && cityLabel.toLowerCase().includes('cayambe');
      const locationQuery = isOlmedoCayambe
        ? 'Pesillo, Olmedo, Cayambe, Pichincha, Ecuador'
        : provinceLabel && provinceLabel !== 'Ecuador'
          ? `${cityLabel}, ${provinceLabel}, Ecuador`
          : `${cityLabel}, Ecuador`;

      const [nearbyRes, textRes] = await Promise.allSettled([
        placesLib.Place.searchNearby({
          fields: PLACES_FIELDS,
          locationRestriction: {
            center: { lat: center.lat, lng: center.lng },
            radius: 15000,
          },
          includedTypes: ['gas_station'],
          rankPreference: 'DISTANCE',
          maxResultCount: 20,
          language: 'es',
          region: 'EC',
          internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
        }),
        placesLib.Place.searchByText({
          textQuery: `gasolinera en ${locationQuery}`,
          fields: PLACES_FIELDS,
          includedType: 'gas_station',
          useStrictTypeFiltering: false,
          locationBias: {
            center: { lat: center.lat, lng: center.lng },
            radius: 22000,
          },
          maxResultCount: 20,
          language: 'es',
          region: 'EC',
          internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
        }),
      ]);

      if (cancelled) return;

      const combinedPlaces: google.maps.places.Place[] = [];
      let quotaHit = false;

      if (nearbyRes.status === 'fulfilled' && nearbyRes.value.places) {
        combinedPlaces.push(...nearbyRes.value.places);
      } else if (nearbyRes.status === 'rejected') {
        if (isQuotaError(nearbyRes.reason)) quotaHit = true;
        else console.error('Places nearby search error:', nearbyRes.reason);
      }

      if (textRes.status === 'fulfilled' && textRes.value.places) {
        combinedPlaces.push(...textRes.value.places);
      } else if (textRes.status === 'rejected') {
        if (isQuotaError(textRes.reason)) quotaHit = true;
        else console.error('Places text search error:', textRes.reason);
      }

      if (quotaHit && combinedPlaces.length === 0) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        return;
      }

      // En cantones pequeños o rurales (ej. Olmedo en Manabí o Loja), ampliar radio y búsqueda sin filtro estricto
      if (!quotaHit && combinedPlaces.length < 5) {
        try {
          const wideRes = await placesLib.Place.searchByText({
            textQuery: `estación de servicio ${locationQuery}`,
            fields: PLACES_FIELDS,
            locationBias: {
              center: { lat: center.lat, lng: center.lng },
              radius: 30000,
            },
            maxResultCount: 20,
            language: 'es',
            region: 'EC',
            internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
          });
          if (!cancelled && wideRes.places) {
            combinedPlaces.push(...wideRes.places);
          }
        } catch (err) {
          if (isQuotaError(err)) quotaHit = true;
          else console.error('Places wide search error:', err);
        }
      }

      if (cancelled) return;
      if (combinedPlaces.length > 0) {
        onDiscoveredRef.current({
          stations: mapGooglePlacesToStations(combinedPlaces, origin, cityLabel, provinceLabel),
          source: 'auto',
        });
      }
    };

    void runInitialSearch();
    return () => {
      cancelled = true;
    };
  }, [placesLib, isResolvingCanton, centerKey, center.lat, center.lng, cityLabel, provinceLabel]);

  // Búsqueda explícita por texto (marca, avenida, parroquia, estación específica)
  useEffect(() => {
    if (!placesLib || !textSearchRequest || lastTextSearchIdRef.current === textSearchRequest.id) {
      return;
    }
    const q = textSearchRequest.query.trim();
    if (!q) return;
    lastTextSearchIdRef.current = textSearchRequest.id;
    let cancelled = false;

    const runTextSearch = async () => {
      setSearchingArea(true);
      try {
        const liveCenter = map?.getCenter();
        const searchCenter = liveCenter
          ? { lat: liveCenter.lat(), lng: liveCenter.lng() }
          : center;
        const origin = userLocationRef.current || searchCenter;
        const matchingCantons = findMatchingCantons(q);
        const matchesOtherCanton =
          matchingCantons.length > 0 &&
          !matchingCantons.some(
            (m) =>
              m.canton.toLowerCase() === cityLabel.toLowerCase() &&
              m.province.toLowerCase() === provinceLabel.toLowerCase()
          );
        const locationQuery = matchesOtherCanton
          ? 'Ecuador'
          : provinceLabel && provinceLabel !== 'Ecuador'
            ? `${cityLabel}, ${provinceLabel}, Ecuador`
            : 'Ecuador';
        const hasGasWord = /gasolinera|estaci[oó]n|petroecuador|primax|terpel|masgas|mobil|p&s/i.test(q);
        const fullQuery = hasGasWord ? `${q} ${locationQuery}` : `gasolinera ${q} ${locationQuery}`;

        const { places } = await placesLib.Place.searchByText({
          textQuery: fullQuery,
          fields: PLACES_FIELDS,
          ...(matchesOtherCanton
            ? {}
            : {
                locationBias: {
                  center: searchCenter,
                  radius: 25000,
                },
              }),
          maxResultCount: 20,
          language: 'es',
          region: 'EC',
          internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
        });

        if (cancelled) return;
        const mapped = mapGooglePlacesToStations(places || [], origin, cityLabel, provinceLabel);
        if (mapped.length > 0 && map) {
          map.panTo({ lat: mapped[0].lat, lng: mapped[0].lng });
          if ((map.getZoom() ?? 12) < 13) map.setZoom(13);
        }
        onDiscoveredRef.current({
          stations: mapped,
          source: 'text',
          query: q,
        });
      } catch (err) {
        if (!cancelled) {
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          } else {
            console.error('Places query search error:', err);
          }
        }
      } finally {
        if (!cancelled) setSearchingArea(false);
      }
    };

    void runTextSearch();
    return () => {
      cancelled = true;
    };
  }, [placesLib, textSearchRequest, map, center, cityLabel, provinceLabel]);

  const handleSearchCurrentArea = async () => {
    if (!placesLib || !map || searchingArea) return;
    setSearchingArea(true);
    try {
      const mapCenter = map.getCenter();
      const targetCenter = mapCenter ? { lat: mapCenter.lat(), lng: mapCenter.lng() } : center;
      const bounds = map.getBounds();
      const radius = getBoundsRadiusMeters(bounds, targetCenter, 12000);
      const origin = userLocationRef.current || targetCenter;

      const requests: Array<Promise<{ places: google.maps.places.Place[] }>> = [
        placesLib.Place.searchNearby({
          fields: PLACES_FIELDS,
          locationRestriction: {
            center: targetCenter,
            radius,
          },
          includedTypes: ['gas_station'],
          rankPreference: 'DISTANCE',
          maxResultCount: 20,
          language: 'es',
          region: 'EC',
          internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
        }),
      ];

      if (bounds) {
        requests.push(
          placesLib.Place.searchByText({
            textQuery: 'estación de servicio gasolinera',
            fields: PLACES_FIELDS,
            includedType: 'gas_station',
            useStrictTypeFiltering: false,
            locationRestriction: bounds,
            maxResultCount: 20,
            language: 'es',
            region: 'EC',
            internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
          })
        );
      }

      const settled = await Promise.allSettled(requests);
      const combined: google.maps.places.Place[] = [];
      let quotaHit = false;

      for (const item of settled) {
        if (item.status === 'fulfilled' && item.value.places) {
          combined.push(...item.value.places);
        } else if (item.status === 'rejected') {
          if (isQuotaError(item.reason)) quotaHit = true;
          else console.error('Places area search error:', item.reason);
        }
      }

      if (quotaHit && combined.length === 0) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        return;
      }

      onDiscoveredRef.current({
        stations: mapGooglePlacesToStations(combined, origin, cityLabel, provinceLabel),
        source: 'area',
      });
    } finally {
      setSearchingArea(false);
    }
  };

  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
      <button
        type="button"
        onClick={() => void handleSearchCurrentArea()}
        disabled={!placesLib || searchingArea}
        className="pointer-events-auto h-9 px-3.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-300 shadow-md text-xs font-semibold text-[#0B192C] hover:bg-emerald-50 hover:border-emerald-500 disabled:opacity-70 transition-colors cursor-pointer whitespace-nowrap"
      >
        {searchingArea ? 'Buscando gasolineras...' : 'Buscar más en esta zona'}
      </button>
    </div>
  );
}

function ClusteredAdvancedMarkers({
  stations,
  selectedStationId,
  selectedFuel,
  referencePrices,
  userLocation,
  onSelectStation,
}: {
  stations: StationSummary[];
  selectedStationId: string | null;
  selectedFuel: FuelType | 'all';
  referencePrices: ReferencePriceNote[];
  userLocation: { lat: number; lng: number } | null;
  onSelectStation: (station: StationSummary) => void;
}) {
  const map = useMap();
  const markerLib = useMapsLibrary('marker');
  const clustererRef = useRef<MarkerClusterer | null>(null);
  const markersRef = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const userMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [hoveredStation, setHoveredStation] = useState<StationSummary | null>(null);

  useEffect(() => {
    if (!map || !markerLib) return;
    if (!clustererRef.current) {
      clustererRef.current = new MarkerClusterer({
        map,
        renderer: {
          render: ({ count, position }) => {
            const el = document.createElement('div');
            el.style.cssText =
              'width:38px;height:38px;border-radius:9999px;background:#0b192c;color:#fff;font-family:"JetBrains Mono",monospace;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #10b981;box-shadow:0 4px 12px rgba(11,25,44,0.35);cursor:pointer;';
            el.textContent = String(count);
            return new markerLib.AdvancedMarkerElement({ position, content: el });
          },
        },
      });
    }

    // Limpiar marcadores previos
    clustererRef.current.clearMarkers();
    markersRef.current.forEach((m) => {
      m.map = null;
    });

    const created: google.maps.marker.AdvancedMarkerElement[] = [];

    const refPriceMap = new Map<FuelType, number>();
    for (const ref of referencePrices) {
      if (typeof ref.pricePerGallon === 'number') {
        refPriceMap.set(ref.fuelType, ref.pricePerGallon);
      }
    }
    const fallbackRefPrice =
      selectedFuel !== 'all'
        ? refPriceMap.get(selectedFuel)
        : refPriceMap.get('extra') ??
          refPriceMap.get('ecopais') ??
          refPriceMap.get('diesel_premium') ??
          refPriceMap.get('super');

    for (const station of stations) {
      const isSelected = station.id === selectedStationId;
      const bg = getStationPinColor(station, selectedFuel);
      const activePrice =
        selectedFuel !== 'all'
          ? station.prices[selectedFuel]?.pricePerGallon
          : station.prices.extra?.pricePerGallon ??
            station.prices.ecopais?.pricePerGallon ??
            station.prices.super?.pricePerGallon ??
            station.prices.diesel_premium?.pricePerGallon;
      const displayPrice = activePrice ?? fallbackRefPrice;
      const isStationSpecific = activePrice != null;

      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', station.name);
      el.style.cssText = `
        display:flex;align-items:center;gap:4px;
        padding:${isSelected ? '6px 10px' : '5px 8px'};
        border-radius:10px;
        background:${isSelected ? '#10b981' : bg};
        color:#ffffff;
        border:2px solid ${isSelected ? '#0b192c' : isStationSpecific ? '#a7f3d0' : '#ffffff'};
        font-family:"JetBrains Mono",monospace;
        font-size:11px;font-weight:700;
        white-space:nowrap;
        box-shadow:0 4px 14px rgba(11,25,44,0.32);
        cursor:pointer;
        transform:${isSelected ? 'scale(1.1)' : 'scale(1)'};
        transition:transform 150ms ease;
      `;
      el.textContent = displayPrice != null ? formatUSD(displayPrice) : 'E/S';

      const advMarker = new markerLib.AdvancedMarkerElement({
        position: { lat: station.lat, lng: station.lng },
        title: station.name,
        content: el,
        zIndex: isSelected ? 100 : isStationSpecific ? 20 : 10,
      });

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectStation(station);
        setHoveredStation(station);
      });

      created.push(advMarker);
    }

    markersRef.current = created;
    clustererRef.current.addMarkers(created);

    return () => {
      if (clustererRef.current) {
        clustererRef.current.clearMarkers();
      }
      created.forEach((m) => {
        m.map = null;
      });
    };
  }, [map, markerLib, stations, selectedStationId, selectedFuel, referencePrices, onSelectStation]);

  // Marcador de geolocalización del usuario
  useEffect(() => {
    if (!map || !markerLib) return;
    if (userMarkerRef.current) {
      userMarkerRef.current.map = null;
      userMarkerRef.current = null;
    }
    if (!userLocation) return;
    const dot = document.createElement('div');
    dot.style.cssText =
      'width:16px;height:16px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 0 0 6px rgba(37,99,235,0.22);';
    userMarkerRef.current = new markerLib.AdvancedMarkerElement({
      map,
      position: userLocation,
      title: 'Tu ubicación',
      content: dot,
      zIndex: 200,
    });
    return () => {
      if (userMarkerRef.current) {
        userMarkerRef.current.map = null;
      }
    };
  }, [map, markerLib, userLocation?.lat, userLocation?.lng]);

  const activeInfo = useMemo(
    () => (hoveredStation ? stations.find((s) => s.id === hoveredStation.id) || hoveredStation : null),
    [hoveredStation, stations]
  );

  if (!activeInfo) return null;
  return (
    <InfoWindow
      position={{ lat: activeInfo.lat, lng: activeInfo.lng }}
      onCloseClick={() => setHoveredStation(null)}
    >
      <div className="p-1 max-w-[220px] text-slate-900">
        <div className="font-semibold text-sm leading-tight">{activeInfo.name}</div>
        <div className="text-xs text-slate-600 mt-0.5">{activeInfo.brand}</div>
        <button
          type="button"
          onClick={() => onSelectStation(activeInfo)}
          className="mt-2 text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline"
        >
          Ver ficha y reportes
        </button>
      </div>
    </InfoWindow>
  );
}

function ActiveRouteOverlay({
  origin,
  destination,
  onClear,
}: {
  origin: { lat: number; lng: number } | null;
  destination: StationSummary | null;
  onClear: () => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const [summary, setSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const originKey = origin ? `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}` : '';
  const destKey = destination ? `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}` : '';

  useEffect(() => {
    if (!originKey || !destKey || !origin || !destination) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      setSummary(null);
      setRouteError(null);
      return;
    }
    if (!routesLib || !map) return;

    const reqKey = `${originKey}->${destKey}`;
    if (lastKeyRef.current === reqKey) return;
    lastKeyRef.current = reqKey;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    setLoading(true);
    setRouteError(null);

    let cancelled = false;
    routesLib.Route.computeRoutes({
      origin,
      destination: { lat: destination.lat, lng: destination.lng },
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    })
      .then(({ routes }) => {
        if (cancelled) return;
        setLoading(false);
        if (!routes || routes.length === 0) {
          setRouteError('No se encontró una ruta disponible.');
          return;
        }
        const primary = routes[0];
        const lines = primary.createPolylines();
        lines.forEach((pl: google.maps.Polyline) => {
          pl.setOptions({ strokeColor: '#059669', strokeWeight: 5, strokeOpacity: 0.9 });
          pl.setMap(map);
        });
        polylinesRef.current = lines;
        if (primary.viewport) map.fitBounds(primary.viewport);
        setSummary({
          distanceKm: Math.round(((primary.distanceMeters ?? 0) / 1000) * 10) / 10,
          durationMinutes: Math.max(1, Math.round((primary.durationMillis ?? 0) / 60000)),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoading(false);
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setRouteError('No se pudo calcular la ruta interna. Puedes abrir la navegación en Google Maps.');
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destKey, origin, destination]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
    };
  }, []);

  if (!destination) return null;

  return (
    <div className="absolute top-3 left-3 right-3 sm:right-auto z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-3 shadow-lg max-w-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <Navigation className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ruta hacia {destination.name}</span>
          </div>
          {loading && <p className="text-xs text-slate-600 mt-1">Calculando ruta...</p>}
          {routeError && <p className="text-xs text-amber-700 mt-1">{routeError}</p>}
          {summary && (
            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-1">
              {summary.distanceKm} km · {summary.durationMinutes} min aprox.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClear}
          className="p-1 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Cerrar ruta"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <a
        href={`https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:text-emerald-700 underline"
      >
        Abrir navegación en Google Maps
      </a>
    </div>
  );
}

export function FuelMap({
  center,
  zoom,
  cityLabel,
  provinceLabel,
  cantonLookupKey,
  userLocation,
  stations,
  selectedStationId,
  selectedFuel,
  referencePrices,
  routeDestination,
  textSearchRequest,
  onSelectStation,
  onPlacesDiscovered,
  onCantonResolved,
  onClearRoute,
}: FuelMapProps) {
  return (
    <div className="relative w-full h-full min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={center}
        defaultZoom={zoom}
        gestureHandling="greedy"
        disableDefaultUI={false}
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        className="w-full h-full"
      >
        <CantonLocationResolver
          cantonLookupKey={cantonLookupKey}
          onResolved={onCantonResolved}
        />
        <MapCameraSync center={center} zoom={zoom} />
        <PlacesGasStationLoader
          center={center}
          cityLabel={cityLabel}
          provinceLabel={provinceLabel}
          isResolvingCanton={Boolean(cantonLookupKey)}
          userLocation={userLocation}
          textSearchRequest={textSearchRequest}
          onDiscovered={onPlacesDiscovered}
        />
        <ClusteredAdvancedMarkers
          stations={stations}
          selectedStationId={selectedStationId}
          selectedFuel={selectedFuel}
          referencePrices={referencePrices}
          userLocation={userLocation}
          onSelectStation={onSelectStation}
        />
        <ActiveRouteOverlay
          origin={userLocation || center}
          destination={routeDestination}
          onClear={onClearRoute}
        />
      </GoogleMap>
    </div>
  );
}
