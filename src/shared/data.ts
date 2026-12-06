import { ALL_ACTIVE_PLAYERS } from './players/index.ts';
import type { AuctionConfig, FranchiseTemplate, Player, PlayerSet, PoolPreset } from './types.ts';

export const FRANCHISE_TEMPLATES: FranchiseTemplate[] = [
  {
    id: 'csk',
    name: 'Chennai Super Kings',
    shortCode: 'CSK',
    color: '#FDB913',
    accentColor: '#1E3A8A',
    city: 'Chennai',
    homeVenue: 'MA Chidambaram Stadium, Chepauk',
  },
  {
    id: 'mi',
    name: 'Mumbai Indians',
    shortCode: 'MI',
    color: '#004BA0',
    accentColor: '#D4AF37',
    city: 'Mumbai',
    homeVenue: 'Wankhede Stadium, Mumbai',
  },
  {
    id: 'rcb',
    name: 'Royal Challengers Bengaluru',
    shortCode: 'RCB',
    color: '#C8102E',
    accentColor: '#E5B842',
    city: 'Bengaluru',
    homeVenue: 'M. Chinnaswamy Stadium, Bengaluru',
  },
  {
    id: 'kkr',
    name: 'Kolkata Knight Riders',
    shortCode: 'KKR',
    color: '#5B2C8E',
    accentColor: '#E0B85A',
    city: 'Kolkata',
    homeVenue: 'Eden Gardens, Kolkata',
  },
  {
    id: 'srh',
    name: 'Sunrisers Hyderabad',
    shortCode: 'SRH',
    color: '#EE7429',
    accentColor: '#1F2937',
    city: 'Hyderabad',
    homeVenue: 'Rajiv Gandhi Intl. Stadium, Uppal',
  },
  {
    id: 'rr',
    name: 'Rajasthan Royals',
    shortCode: 'RR',
    color: '#EA1A85',
    accentColor: '#254AA5',
    city: 'Jaipur',
    homeVenue: 'Sawai Mansingh Stadium, Jaipur',
  },
  {
    id: 'dc',
    name: 'Delhi Capitals',
    shortCode: 'DC',
    color: '#0078BC',
    accentColor: '#EF1B23',
    city: 'Delhi',
    homeVenue: 'Arun Jaitley Stadium, New Delhi',
  },
  {
    id: 'pbks',
    name: 'Punjab Kings',
    shortCode: 'PBKS',
    color: '#DD1F2D',
    accentColor: '#D6D9E0',
    city: 'Mohali',
    homeVenue: 'Maharaja Yadavindra Singh Stadium, Mullanpur',
  },
  {
    id: 'gt',
    name: 'Gujarat Titans',
    shortCode: 'GT',
    color: '#1C355E',
    accentColor: '#D4AF37',
    city: 'Ahmedabad',
    homeVenue: 'Narendra Modi Stadium, Ahmedabad',
  },
  {
    id: 'lsg',
    name: 'Lucknow Super Giants',
    shortCode: 'LSG',
    color: '#00A8E8',
    accentColor: '#FF6B00',
    city: 'Lucknow',
    homeVenue: 'BRSABV Ekana Cricket Stadium, Lucknow',
  },
  {
    id: 'dec',
    name: 'Deccan Chargers',
    shortCode: 'DEC',
    color: '#475569',
    accentColor: '#CBD5E1',
    city: 'Visakhapatnam',
    homeVenue: 'ACA-VDCA Stadium, Visakhapatnam',
  },
  {
    id: 'ktk',
    name: 'Kochi Tuskers',
    shortCode: 'KTK',
    color: '#D97706',
    accentColor: '#FDE68A',
    city: 'Kochi',
    homeVenue: 'Jawaharlal Nehru Stadium, Kochi',
  },
];

export const OFFICIAL_IPL_10_TEMPLATES = FRANCHISE_TEMPLATES.slice(0, 10);

export const DEFAULT_CONFIG: AuctionConfig = {
  mode: 'solo',
  auctionFormat: 'mega',
  enableRetentions: false,
  teamCount: 10,
  startingPurse: 12000, // ₹120 Crore Mega Auction Purse
  minSquadSize: 18,
  maxSquadSize: 25,
  maxOverseas: 8,
  timerSeconds: 15,
  antiSnipeSeconds: 5,
  botDifficulty: 'medium',
  poolPreset: 'standard_40',
  enabledSets: ['Marquee', 'Batters', 'All-Rounders', 'Wicketkeepers', 'Bowlers'],
  roleRequirements: {
    Batter: 3,
    Bowler: 3,
    'All-Rounder': 2,
    Wicketkeeper: 1,
  },
};

export const SET_ORDER: PlayerSet[] = ['Marquee', 'Batters', 'All-Rounders', 'Wicketkeepers', 'Bowlers'];

export const REAL_PLAYER_POOL: Player[] = ALL_ACTIVE_PLAYERS;
export const FICTIONAL_PLAYER_POOL = REAL_PLAYER_POOL;

const LIMIT_BY_SET: Record<PoolPreset, Record<PlayerSet, number>> = {
  quick_25: {
    Marquee: 5,
    Batters: 5,
    'All-Rounders': 5,
    Wicketkeepers: 4,
    Bowlers: 6,
  },
  standard_40: {
    Marquee: 7,
    Batters: 9,
    'All-Rounders': 8,
    Wicketkeepers: 6,
    Bowlers: 10,
  },
  mega_60: {
    Marquee: 8,
    Batters: 14,
    'All-Rounders': 12,
    Wicketkeepers: 10,
    Bowlers: 16,
  },
  full_pool: {
    Marquee: Infinity,
    Batters: Infinity,
    'All-Rounders': Infinity,
    Wicketkeepers: Infinity,
    Bowlers: Infinity,
  },
};

function getRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    while (true) {
      cryptoObj.getRandomValues(buf);
      if (buf[0] < limit) {
        return buf[0] % maxExclusive;
      }
    }
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function shufflePlayers<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = getRandomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getCanonicalPoolForSet(setName: PlayerSet, preset: PoolPreset): Player[] {
  const setPlayers = REAL_PLAYER_POOL.filter((p) => p.set === setName);
  const limit = LIMIT_BY_SET[preset][setName];
  if (!Number.isFinite(limit) || limit >= setPlayers.length) {
    return [...setPlayers];
  }
  const indexById = new Map(setPlayers.map((p, idx) => [p.id, idx]));
  const canonical = [...setPlayers].sort(
    (a, b) =>
      b.rating - a.rating ||
      b.basePrice - a.basePrice ||
      (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0),
  );
  return canonical.slice(0, limit);
}

export function buildPlayerQueue(enabledSets: PlayerSet[], preset: PoolPreset): Player[] {
  const result: Player[] = [];
  for (const setName of SET_ORDER) {
    if (!enabledSets.includes(setName)) continue;
    const canonicalPool = getCanonicalPoolForSet(setName, preset);
    result.push(...shufflePlayers(canonicalPool));
  }
  return result;
}
