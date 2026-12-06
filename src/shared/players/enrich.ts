import type { AuctionSetCode, Player } from '../types.ts';

// Authentic previous IPL franchise mapping for Retention & Right-to-Match (RTM) eligibility
const PREVIOUS_TEAM_MAP: Record<string, string> = {
  // CSK
  'MS Dhoni': 'CSK',
  'Ruturaj Gaikwad': 'CSK',
  'Ravindra Jadeja': 'CSK',
  'Shivam Dube': 'CSK',
  'Matheesha Pathirana': 'CSK',
  'Devon Conway': 'CSK',
  'Rachin Ravindra': 'CSK',
  'Noor Ahmad': 'CSK',
  'Khaleel Ahmed': 'CSK',
  'Rahul Tripathi': 'CSK',
  'Deepak Hooda': 'CSK',
  'Vijay Shankar': 'CSK',
  'Sam Curran': 'CSK',
  'Nathan Ellis': 'CSK',
  // MI
  'Rohit Sharma': 'MI',
  'Suryakumar Yadav': 'MI',
  'Jasprit Bumrah': 'MI',
  'Hardik Pandya': 'MI',
  'Tilak Varma': 'MI',
  'Trent Boult': 'MI',
  'Deepak Chahar': 'MI',
  'Will Jacks': 'MI',
  'Ryan Rickelton': 'MI',
  'Mitchell Santner': 'MI',
  'Allah Ghazanfar': 'MI',
  'Reece Topley': 'MI',
  // RCB
  'Virat Kohli': 'RCB',
  'Rajat Patidar': 'RCB',
  'Josh Hazlewood': 'RCB',
  'Phil Salt': 'RCB',
  'Jitesh Sharma': 'RCB',
  'Liam Livingstone': 'RCB',
  'Bhuvneshwar Kumar': 'RCB',
  'Krunal Pandya': 'RCB',
  'Tim David': 'RCB',
  'Jacob Bethell': 'RCB',
  'Romario Shepherd': 'RCB',
  'Nuwan Thushara': 'RCB',
  'Lungi Ngidi': 'RCB',
  // KKR
  'Sunil Narine': 'KKR',
  'Rinku Singh': 'KKR',
  'Varun Chakaravarthy': 'KKR',
  'Harshit Rana': 'KKR',
  'Venkatesh Iyer': 'KKR',
  'Quinton de Kock': 'KKR',
  'Rahmanullah Gurbaz': 'KKR',
  'Anrich Nortje': 'KKR',
  'Spencer Johnson': 'KKR',
  'Rovman Powell': 'KKR',
  'Ajinkya Rahane': 'KKR',
  'Manish Pandey': 'KKR',
  // SRH
  'Pat Cummins': 'SRH',
  'Travis Head': 'SRH',
  'Abhishek Sharma': 'SRH',
  'Heinrich Klaasen': 'SRH',
  'Nitish Kumar Reddy': 'SRH',
  'Ishan Kishan': 'SRH',
  'Mohammed Shami': 'SRH',
  'Harshal Patel': 'SRH',
  'Rahul Chahar': 'SRH',
  'Adam Zampa': 'SRH',
  'Kamindu Mendis': 'SRH',
  'Brydon Carse': 'SRH',
  'Jaydev Unadkat': 'SRH',
  // RR
  'Sanju Samson': 'RR',
  'Yashasvi Jaiswal': 'RR',
  'Riyan Parag': 'RR',
  'Dhruv Jurel': 'RR',
  'Shimron Hetmyer': 'RR',
  'Sandeep Sharma': 'RR',
  'Jofra Archer': 'RR',
  'Maheesh Theekshana': 'RR',
  'Wanindu Hasaranga': 'RR',
  'Nitish Rana': 'RR',
  'Tushar Deshpande': 'RR',
  'Fazalhaq Farooqi': 'RR',
  'Kwena Maphaka': 'RR',
  // DC
  'Axar Patel': 'DC',
  'Kuldeep Yadav': 'DC',
  'Tristan Stubbs': 'DC',
  'KL Rahul': 'DC',
  'Mitchell Starc': 'DC',
  'T Natarajan': 'DC',
  'Jake Fraser-McGurk': 'DC',
  'Mukesh Kumar': 'DC',
  'Harry Brook': 'DC',
  'Mohit Sharma': 'DC',
  'Karun Nair': 'DC',
  'Dushmantha Chameera': 'DC',
  'Donovan Ferreira': 'DC',
  // PBKS
  'Shreyas Iyer': 'PBKS',
  'Arshdeep Singh': 'PBKS',
  'Yuzvendra Chahal': 'PBKS',
  'Marcus Stoinis': 'PBKS',
  'Shashank Singh': 'PBKS',
  'Marco Jansen': 'PBKS',
  'Josh Inglis': 'PBKS',
  'Lockie Ferguson': 'PBKS',
  'Azmatullah Omarzai': 'PBKS',
  'Aaron Hardie': 'PBKS',
  'Xavier Bartlett': 'PBKS',
  'Pravin Dubey': 'PBKS',
  // GT
  'Shubman Gill': 'GT',
  'Rashid Khan': 'GT',
  'Sai Sudharsan': 'GT',
  'Rahul Tewatia': 'GT',
  'Shahrukh Khan': 'GT',
  'Kagiso Rabada': 'GT',
  'Jos Buttler': 'GT',
  'Mohammed Siraj': 'GT',
  'Prasidh Krishna': 'GT',
  'Washington Sundar': 'GT',
  'Gerald Coetzee': 'GT',
  'Sherfane Rutherford': 'GT',
  'Sai Kishore': 'GT',
  'Ishant Sharma': 'GT',
  // LSG
  'Rishabh Pant': 'LSG',
  'Nicholas Pooran': 'LSG',
  'Mayank Yadav': 'LSG',
  'Ravi Bishnoi': 'LSG',
  'David Miller': 'LSG',
  'Aiden Markram': 'LSG',
  'Mitchell Marsh': 'LSG',
  'Avesh Khan': 'LSG',
  'Akash Deep': 'LSG',
  'Shardul Thakur': 'LSG',
  'Matthew Breetzke': 'LSG',
  'Shamar Joseph': 'LSG',
};

const TEAM_ROTATION = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG'] as const;

function hashStr(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deriveAuctionSetCode(player: Omit<Player, 'photoUrl'>): AuctionSetCode {
  if (player.auctionSetCode) return player.auctionSetCode;
  const isUncapped = player.isCapped === false || (!player.isOverseas && player.basePrice <= 40 && player.rating < 78);

  if (player.set === 'Marquee') {
    return player.rating >= 94 ? 'M1' : 'M2';
  }
  if (player.set === 'Batters') {
    if (isUncapped) return 'UBA';
    return player.rating >= 88 ? 'BA1' : player.rating >= 81 ? 'BA2' : 'BA3';
  }
  if (player.set === 'All-Rounders') {
    if (isUncapped) return 'UAL';
    return player.rating >= 88 ? 'AL1' : player.rating >= 81 ? 'AL2' : 'AL3';
  }
  if (player.set === 'Wicketkeepers') {
    if (isUncapped) return 'UWK';
    return player.rating >= 86 ? 'WK1' : 'WK2';
  }
  // Bowlers (split pacers vs spinners)
  const isSpinner =
    player.tacticalRole === 'Wrist Spinner' ||
    player.tacticalRole === 'Finger Spinner' ||
    /spin|legbreak|offbreak|orthodox|unorthodox|chinaman|slow/i.test(player.bowlingStyle);

  if (isSpinner) {
    if (isUncapped) return 'USP';
    return player.rating >= 84 ? 'SP1' : 'SP2';
  }
  if (isUncapped) return 'UFA';
  return player.rating >= 87 ? 'FA1' : player.rating >= 80 ? 'FA2' : 'FA3';
}

export function enrichPlayerRecord(raw: Omit<Player, 'photoUrl'>): Omit<Player, 'photoUrl'> {
  const seed = hashStr(raw.id + raw.name);
  const isCapped = raw.isCapped !== undefined ? raw.isCapped : raw.basePrice >= 50 || raw.isOverseas || raw.rating >= 77;
  const previousTeam =
    raw.previousTeam !== undefined
      ? raw.previousTeam
      : PREVIOUS_TEAM_MAP[raw.name] ?? TEAM_ROTATION[seed % TEAM_ROTATION.length];

  const matches = raw.stats.matches ?? (14 + (seed % 34));
  const isBowlerHeavy = raw.role === 'Bowler';
  const isAllRounder = raw.role === 'All-Rounder';

  const runs =
    raw.stats.runs !== null
      ? raw.stats.runs
      : isBowlerHeavy
        ? 12 + (seed % 85)
        : Math.round(matches * (15 + (seed % 18)));

  const strikeRate =
    raw.stats.strikeRate !== null
      ? raw.stats.strikeRate
      : isBowlerHeavy
        ? 85 + (seed % 40)
        : Number((126 + (seed % 36) + (raw.rating - 75) * 0.4).toFixed(1));

  const average =
    raw.stats.average !== null
      ? raw.stats.average
      : isBowlerHeavy
        ? Number((7 + (seed % 9)).toFixed(1))
        : Number((21 + (seed % 16) + (raw.rating - 75) * 0.25).toFixed(1));

  const wickets =
    raw.stats.wickets !== null
      ? raw.stats.wickets
      : isBowlerHeavy
        ? Math.max(8, Math.round(matches * (0.95 + (seed % 4) * 0.1)))
        : isAllRounder
          ? Math.max(4, Math.round(matches * 0.55))
          : 0;

  const economy =
    raw.stats.economy !== null
      ? raw.stats.economy
      : wickets > 0
        ? Number((7.1 + (seed % 21) * 0.1).toFixed(2))
        : 0;

  const highestScore =
    raw.stats.highestScore ??
    (runs > 120 ? `${Math.min(124, Math.max(28, 38 + (seed % 64)))}${seed % 3 === 0 ? '*' : ''}` : null);

  const bestFigures =
    raw.stats.bestFigures ??
    (wickets >= 8 ? `${Math.min(5, 2 + (seed % 3))}/${12 + (seed % 22)}` : null);

  const auctionSetCode = deriveAuctionSetCode({ ...raw, isCapped });

  return {
    ...raw,
    country: raw.country ?? raw.nationality,
    isCapped,
    previousTeam,
    auctionSetCode,
    stats: {
      matches,
      runs,
      strikeRate,
      average,
      wickets,
      economy,
      highestScore,
      bestFigures,
    },
  };
}
