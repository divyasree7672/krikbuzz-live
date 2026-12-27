/** Squads + fixture data for the seeded matches. */

export const SQUAD_A = [
  "Rohan Sharma",
  "Ishan Kishan",
  "Virat Kohli",
  "Surya Yadav",
  "Hardik Pandya",
  "Rishabh Pant",
  "Axar Patel",
  "Ravindra Jadeja",
  "Jasprit Bumrah",
  "Mohammed Shami",
  "Kuldeep Yadav",
];

export const SQUAD_B = [
  "David Warner",
  "Travis Head",
  "Steve Smith",
  "Glenn Maxwell",
  "Marcus Stoinis",
  "Matthew Wade",
  "Cameron Green",
  "Pat Cummins",
  "Mitchell Starc",
  "Adam Zampa",
  "Josh Hazlewood",
];

export const SQUAD_C = [
  "Jos Buttler",
  "Phil Salt",
  "Joe Root",
  "Harry Brook",
  "Ben Stokes",
  "Liam Livingstone",
  "Moeen Ali",
  "Sam Curran",
  "Jofra Archer",
  "Adil Rashid",
  "Mark Wood",
];

export const SQUAD_D = [
  "Babar Azam",
  "Mohammad Rizwan",
  "Fakhar Zaman",
  "Iftikhar Ahmed",
  "Shadab Khan",
  "Mohammad Nawaz",
  "Haider Ali",
  "Shaheen Afridi",
  "Haris Rauf",
  "Naseem Shah",
  "Usama Mir",
];

export const TEAMS = {
  IND: { name: "India Warriors", short: "IND", squad: SQUAD_A },
  AUS: { name: "Australia Eagles", short: "AUS", squad: SQUAD_B },
  ENG: { name: "England Lions", short: "ENG", squad: SQUAD_C },
  PAK: { name: "Pakistan Falcons", short: "PAK", squad: SQUAD_D },
} as const;

export type UpcomingFixture = {
  id: string;
  teamA: keyof typeof TEAMS;
  teamB: keyof typeof TEAMS;
  venue: string;
  city: string;
  startsInHours: number;
  format: string;
};

export const UPCOMING_FIXTURES: UpcomingFixture[] = [
  {
    id: "eng-vs-pak",
    teamA: "ENG",
    teamB: "PAK",
    venue: "Lord's",
    city: "London",
    startsInHours: 5,
    format: "T20",
  },
  {
    id: "aus-vs-ind-2nd",
    teamA: "AUS",
    teamB: "IND",
    venue: "Sydney Cricket Ground",
    city: "Sydney",
    startsInHours: 28,
    format: "T20",
  },
  {
    id: "pak-vs-aus",
    teamA: "PAK",
    teamB: "AUS",
    venue: "Gaddafi Stadium",
    city: "Lahore",
    startsInHours: 52,
    format: "ODI",
  },
];

export type CompletedFixture = {
  id: string;
  teamA: keyof typeof TEAMS;
  teamB: keyof typeof TEAMS;
  venue: string;
  city: string;
  daysAgo: number;
  result: string;
  scoreA: string;
  scoreB: string;
};

export const COMPLETED_FIXTURES: CompletedFixture[] = [
  {
    id: "eng-vs-ind",
    teamA: "ENG",
    teamB: "IND",
    venue: "Eden Gardens",
    city: "Kolkata",
    daysAgo: 2,
    result: "India Warriors won by 6 wickets",
    scoreA: "168/7 (20)",
    scoreB: "172/4 (18.4)",
  },
  {
    id: "aus-vs-pak",
    teamA: "AUS",
    teamB: "PAK",
    venue: "Melbourne Cricket Ground",
    city: "Melbourne",
    daysAgo: 4,
    result: "Australia Eagles won by 24 runs",
    scoreA: "191/5 (20)",
    scoreB: "167/9 (20)",
  },
  {
    id: "ind-vs-pak",
    teamA: "IND",
    teamB: "PAK",
    venue: "Narendra Modi Stadium",
    city: "Ahmedabad",
    daysAgo: 7,
    result: "Pakistan Falcons won by 3 wickets",
    scoreA: "177/6 (20)",
    scoreB: "178/7 (19.5)",
  },
];

export const DEMO_MATCH_ID = "demo";
