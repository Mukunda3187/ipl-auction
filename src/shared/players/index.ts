import { EXPANDED_RAW_PLAYERS } from '../playersExpanded.ts';
import { PLAYERS_2026_AUCTION } from '../players2026Auction.ts';
import type { Player } from '../types.ts';
import { VERIFIED_PHOTO_IDS } from '../verifiedPhotoIds.ts';
import { CORE_RAW_PLAYERS, RETIRED_OR_ABSENT_2026 } from './core.ts';
import { enrichPlayerRecord } from './enrich.ts';
import { SUPPLEMENTAL_2026_PLAYERS } from './supplemental.ts';
import { UNCAPPED_PLAYERS } from './uncapped.ts';

function isSpinnerRecord(p: Omit<Player, 'photoUrl'>): boolean {
  return (
    p.tacticalRole === 'Wrist Spinner' ||
    p.tacticalRole === 'Finger Spinner' ||
    /spin|legbreak|offbreak|orthodox|unorthodox|chinaman/i.test(p.bowlingStyle)
  );
}

// Build deduplicated, enriched 300+ active player pool, merging uncapped metadata onto photo-verified entries
function buildMasterPool(): Player[] {
  const uncappedByName = new Map<string, Omit<Player, 'photoUrl'>>();
  for (const up of UNCAPPED_PLAYERS) {
    uncappedByName.set(up.name.trim().toLowerCase(), up);
  }

  const baseSources = [
    ...CORE_RAW_PLAYERS,
    ...EXPANDED_RAW_PLAYERS,
    ...PLAYERS_2026_AUCTION,
    ...SUPPLEMENTAL_2026_PLAYERS,
  ].filter((p) => !RETIRED_OR_ABSENT_2026.has(p.id));

  const seenNames = new Set<string>();
  const combined: Omit<Player, 'photoUrl'>[] = [];

  for (const raw of baseSources) {
    const key = raw.name.trim().toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    const uncappedOverride = uncappedByName.get(key);
    if (uncappedOverride) {
      combined.push({
        ...raw,
        isCapped: false,
        previousTeam: uncappedOverride.previousTeam ?? raw.previousTeam,
        auctionSetCode: uncappedOverride.auctionSetCode ?? raw.auctionSetCode,
        stats: {
          ...uncappedOverride.stats,
          ...raw.stats,
          matches: uncappedOverride.stats.matches ?? raw.stats.matches,
          runs: uncappedOverride.stats.runs ?? raw.stats.runs,
          strikeRate: uncappedOverride.stats.strikeRate ?? raw.stats.strikeRate,
          average: uncappedOverride.stats.average ?? raw.stats.average,
          wickets: uncappedOverride.stats.wickets ?? raw.stats.wickets,
          economy: uncappedOverride.stats.economy ?? raw.stats.economy,
          highestScore: uncappedOverride.stats.highestScore ?? raw.stats.highestScore,
          bestFigures: uncappedOverride.stats.bestFigures ?? raw.stats.bestFigures,
        },
      });
    } else {
      combined.push(raw);
    }
  }

  for (const up of UNCAPPED_PLAYERS) {
    const key = up.name.trim().toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    combined.push(up);
  }

  return combined.map((raw) => {
    const enriched = enrichPlayerRecord(raw);
    return {
      ...enriched,
      photoUrl: VERIFIED_PHOTO_IDS.has(enriched.id) ? `/api/player-photo/${enriched.id}` : undefined,
    };
  });
}

export const ALL_ACTIVE_PLAYERS: Player[] = buildMasterPool();

export const MARQUEE_PLAYERS: Player[] = ALL_ACTIVE_PLAYERS.filter((p) => p.set === 'Marquee');
export const BATTERS_POOL: Player[] = ALL_ACTIVE_PLAYERS.filter((p) => p.set === 'Batters');
export const ALLROUNDERS_POOL: Player[] = ALL_ACTIVE_PLAYERS.filter((p) => p.set === 'All-Rounders');
export const WICKETKEEPERS_POOL: Player[] = ALL_ACTIVE_PLAYERS.filter((p) => p.set === 'Wicketkeepers');
export const PACERS_POOL: Player[] = ALL_ACTIVE_PLAYERS.filter(
  (p) => p.set === 'Bowlers' && !isSpinnerRecord(p),
);
export const SPINNERS_POOL: Player[] = ALL_ACTIVE_PLAYERS.filter(
  (p) => p.set === 'Bowlers' && isSpinnerRecord(p),
);
export const UNCAPPED_POOL: Player[] = ALL_ACTIVE_PLAYERS.filter((p) => p.isCapped === false);
