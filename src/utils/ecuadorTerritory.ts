/**
 * División Político-Administrativa de Ecuador
 * 24 provincias y 223 cantones (221 tradicionales + Sevilla Don Bosco en Morona Santiago + Borbón en Esmeraldas),
 * más la parroquia rural Olmedo (Pesillo) en Cayambe, Pichincha, para acceso directo.
 *
 * Las coordenadas exactas de cada localidad se resuelven dinámicamente mediante
 * Google Maps Platform Places API (New) para evitar coordenadas inventadas o desactualizadas.
 */

export interface ProvinceEntry {
  name: string;
  region: 'Costa' | 'Sierra' | 'Amazonía' | 'Insular';
  capital: string;
  cantons: string[];
}

export const ECUADOR_PROVINCES: ProvinceEntry[] = [
  {
    name: 'Azuay',
    region: 'Sierra',
    capital: 'Cuenca',
    cantons: [
      'Camilo Ponce Enríquez',
      'Chordeleg',
      'Cuenca',
      'El Pan',
      'Girón',
      'Guachapala',
      'Gualaceo',
      'Nabón',
      'Oña',
      'Paute',
      'Pucará',
      'San Fernando',
      'Santa Isabel',
      'Sevilla de Oro',
      'Sigsig',
    ],
  },
  {
    name: 'Bolívar',
    region: 'Sierra',
    capital: 'Guaranda',
    cantons: [
      'Caluma',
      'Chillanes',
      'Chimbo',
      'Echeandía',
      'Guaranda',
      'Las Naves',
      'San Miguel',
    ],
  },
  {
    name: 'Cañar',
    region: 'Sierra',
    capital: 'Azogues',
    cantons: [
      'Azogues',
      'Biblián',
      'Cañar',
      'Déleg',
      'El Tambo',
      'La Troncal',
      'Suscal',
    ],
  },
  {
    name: 'Carchi',
    region: 'Sierra',
    capital: 'Tulcán',
    cantons: [
      'Bolívar',
      'Espejo',
      'Mira',
      'Montúfar',
      'San Pedro de Huaca',
      'Tulcán',
    ],
  },
  {
    name: 'Chimborazo',
    region: 'Sierra',
    capital: 'Riobamba',
    cantons: [
      'Alausí',
      'Chambo',
      'Chunchi',
      'Colta',
      'Cumandá',
      'Guamote',
      'Guano',
      'Pallatanga',
      'Penipe',
      'Riobamba',
    ],
  },
  {
    name: 'Cotopaxi',
    region: 'Sierra',
    capital: 'Latacunga',
    cantons: [
      'La Maná',
      'Latacunga',
      'Pangua',
      'Pujilí',
      'Salcedo',
      'Saquisilí',
      'Sigchos',
    ],
  },
  {
    name: 'El Oro',
    region: 'Costa',
    capital: 'Machala',
    cantons: [
      'Arenillas',
      'Atahualpa',
      'Balsas',
      'Chilla',
      'El Guabo',
      'Huaquillas',
      'Las Lajas',
      'Machala',
      'Marcabelí',
      'Pasaje',
      'Piñas',
      'Portovelo',
      'Santa Rosa',
      'Zaruma',
    ],
  },
  {
    name: 'Esmeraldas',
    region: 'Costa',
    capital: 'Esmeraldas',
    cantons: [
      'Atacames',
      'Borbón',
      'Eloy Alfaro',
      'Esmeraldas',
      'Muisne',
      'Quinindé',
      'Rioverde',
      'San Lorenzo',
    ],
  },
  {
    name: 'Galápagos',
    region: 'Insular',
    capital: 'San Cristóbal',
    cantons: [
      'Isabela',
      'San Cristóbal',
      'Santa Cruz',
    ],
  },
  {
    name: 'Guayas',
    region: 'Costa',
    capital: 'Guayaquil',
    cantons: [
      'Alfredo Baquerizo Moreno (Jujan)',
      'Balao',
      'Balzar',
      'Colimes',
      'Daule',
      'Durán',
      'El Empalme',
      'El Triunfo',
      'General Antonio Elizalde (Bucay)',
      'Guayaquil',
      'Isidro Ayora',
      'Lomas de Sargentillo',
      'Marcelino Maridueña',
      'Milagro',
      'Naranjal',
      'Naranjito',
      'Nobol',
      'Palestina',
      'Pedro Carbo',
      'Playas (General Villamil)',
      'Salitre (Urbina Jado)',
      'Samborondón',
      'Santa Lucía',
      'Simón Bolívar',
      'Yaguachi',
    ],
  },
  {
    name: 'Imbabura',
    region: 'Sierra',
    capital: 'Ibarra',
    cantons: [
      'Antonio Ante',
      'Cotacachi',
      'Ibarra',
      'Otavalo',
      'Pimampiro',
      'San Miguel de Urcuquí',
    ],
  },
  {
    name: 'Loja',
    region: 'Sierra',
    capital: 'Loja',
    cantons: [
      'Calvas',
      'Catamayo',
      'Celica',
      'Chaguarpamba',
      'Espíndola',
      'Gonzanamá',
      'Loja',
      'Macará',
      'Olmedo',
      'Paltas',
      'Pindal',
      'Puyango',
      'Quilanga',
      'Saraguro',
      'Sozoranga',
      'Zapotillo',
    ],
  },
  {
    name: 'Los Ríos',
    region: 'Costa',
    capital: 'Babahoyo',
    cantons: [
      'Baba',
      'Babahoyo',
      'Buena Fe',
      'Mocache',
      'Montalvo',
      'Palenque',
      'Puebloviejo',
      'Quevedo',
      'Quinsaloma',
      'Urdaneta',
      'Valencia',
      'Ventanas',
      'Vinces',
    ],
  },
  {
    name: 'Manabí',
    region: 'Costa',
    capital: 'Portoviejo',
    cantons: [
      '24 de Mayo',
      'Bolívar (Calceta)',
      'Chone',
      'El Carmen',
      'Flavio Alfaro',
      'Jama',
      'Jaramijó',
      'Jipijapa',
      'Junín',
      'Manta',
      'Montecristi',
      'Olmedo',
      'Paján',
      'Pedernales',
      'Pichincha',
      'Portoviejo',
      'Puerto López',
      'Rocafuerte',
      'San Vicente',
      'Santa Ana',
      'Sucre (Bahía de Caráquez)',
      'Tosagua',
    ],
  },
  {
    name: 'Morona Santiago',
    region: 'Amazonía',
    capital: 'Morona (Macas)',
    cantons: [
      'Gualaquiza',
      'Huamboya',
      'Limón Indanza',
      'Logroño',
      'Morona (Macas)',
      'Pablo Sexto',
      'Palora',
      'San Juan Bosco',
      'Santiago de Méndez',
      'Sevilla Don Bosco',
      'Sucúa',
      'Taisha',
      'Tiwintza',
    ],
  },
  {
    name: 'Napo',
    region: 'Amazonía',
    capital: 'Tena',
    cantons: [
      'Archidona',
      'Carlos Julio Arosemena Tola',
      'El Chaco',
      'Quijos',
      'Tena',
    ],
  },
  {
    name: 'Orellana',
    region: 'Amazonía',
    capital: 'Francisco de Orellana (El Coca)',
    cantons: [
      'Aguarico',
      'Francisco de Orellana (El Coca)',
      'La Joya de los Sachas',
      'Loreto',
    ],
  },
  {
    name: 'Pastaza',
    region: 'Amazonía',
    capital: 'Pastaza (Puyo)',
    cantons: [
      'Arajuno',
      'Mera',
      'Pastaza (Puyo)',
      'Santa Clara',
    ],
  },
  {
    name: 'Pichincha',
    region: 'Sierra',
    capital: 'Quito',
    cantons: [
      'Cayambe',
      'Mejía (Machachi)',
      'Olmedo (Pesillo) - Cayambe',
      'Pedro Moncayo (Tabacundo)',
      'Pedro Vicente Maldonado',
      'Puerto Quito',
      'Quito',
      'Rumiñahui (Sangolquí)',
      'San Miguel de los Bancos',
    ],
  },
  {
    name: 'Santa Elena',
    region: 'Costa',
    capital: 'Santa Elena',
    cantons: [
      'La Libertad',
      'Salinas',
      'Santa Elena',
    ],
  },
  {
    name: 'Santo Domingo de los Tsáchilas',
    region: 'Costa',
    capital: 'Santo Domingo',
    cantons: [
      'La Concordia',
      'Santo Domingo',
    ],
  },
  {
    name: 'Sucumbíos',
    region: 'Amazonía',
    capital: 'Lago Agrio (Nueva Loja)',
    cantons: [
      'Cascales',
      'Cuyabeno',
      'Gonzalo Pizarro',
      'Lago Agrio (Nueva Loja)',
      'Putumayo',
      'Shushufindi',
      'Sucumbíos',
    ],
  },
  {
    name: 'Tungurahua',
    region: 'Sierra',
    capital: 'Ambato',
    cantons: [
      'Ambato',
      'Baños de Agua Santa',
      'Cevallos',
      'Mocha',
      'Patate',
      'Pelileo',
      'Píllaro',
      'Quero',
      'Tisaleo',
    ],
  },
  {
    name: 'Zamora Chinchipe',
    region: 'Amazonía',
    capital: 'Zamora',
    cantons: [
      'Centinela del Cóndor',
      'Chinchipe',
      'El Pangui',
      'Nangaritza',
      'Palanda',
      'Paquisha',
      'Yacuambi',
      'Yantzaza',
      'Zamora',
    ],
  },
];

export const TOTAL_PROVINCES = ECUADOR_PROVINCES.length;

export const TOTAL_CANTONS = ECUADOR_PROVINCES.reduce(
  (sum, province) =>
    sum +
    province.cantons.filter((c) => c !== 'Olmedo (Pesillo) - Cayambe').length,
  0
);

export function getCantonsByProvince(provinceName: string): string[] {
  return ECUADOR_PROVINCES.find((p) => p.name === provinceName)?.cantons ?? [];
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const DISAMBIGUATED_CANTONS = new Set(['olmedo', 'bolivar', 'pichincha', 'eloy alfaro']);

/** Limpia anotaciones entre paréntesis para consultas de geocodificación en Google Maps. */
export function buildCantonSearchQuery(canton: string, province: string): string {
  const cleanCanton = canton.replace(/\(([^)]+)\)/g, '$1').trim();
  const normalized = normalizeText(cleanCanton);
  if (normalized.includes('olmedo') && normalized.includes('cayambe')) {
    return 'Parroquia Olmedo Pesillo, Cayambe, Pichincha, Ecuador';
  }
  if (DISAMBIGUATED_CANTONS.has(normalized)) {
    return `Cantón ${cleanCanton}, ${province}, Ecuador`;
  }
  return `${cleanCanton}, ${province}, Ecuador`;
}

/** Busca cantones coincidentes en las 24 provincias de Ecuador (sin distinguir tildes). */
export function findMatchingCantons(query: string): Array<{ canton: string; province: string }> {
  const q = normalizeText(query);
  if (q.length < 3) return [];
  const matches: Array<{ canton: string; province: string }> = [];
  for (const prov of ECUADOR_PROVINCES) {
    for (const canton of prov.cantons) {
      if (normalizeText(canton).includes(q)) {
        matches.push({ canton, province: prov.name });
      }
    }
  }
  return matches.slice(0, 6);
}
