import type { StationSummary } from '../types';

/**
 * Estaciones de servicio reales de Ecuador incorporadas con datos públicos verificables
 * (catastro hidrocarburífero / registros geográficos públicos) cuando Google Places API
 * no las devuelve automáticamente en búsquedas cercanas.
 *
 * Nunca se incluyen precios locales ficticios, horarios inventados ni disponibilidad simulada.
 */
export const REGISTERED_ECUADOR_STATIONS: StationSummary[] = [
  {
    id: 'official_ec_pesillo_olmedo_cayambe',
    name: 'Estación de Servicio Pesillo',
    brand: 'EP Petroecuador',
    address: 'Av. Isidro Ayora, vía Pesillo – La Chimba, Parroquia Olmedo (Pesillo)',
    city: 'Olmedo (Pesillo) - Cayambe',
    province: 'Pichincha',
    lat: 0.14397,
    lng: -78.07073,
    source: 'SOURCE_OFFICIAL',
    verified: true,
    verificationStatus: 'verified',
    prices: {},
    availability: {},
    queue: null,
    lastUpdatedIso: null,
  },
];
