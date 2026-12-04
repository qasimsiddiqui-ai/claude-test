// The Pixel Machine palette and the palette roles a parts-kit object picks
// from. Parts never carry colours: each names a role, and the style maps the
// role to a four-band toon ramp (deep shadow, shadow, lit, highlight) plus its
// specular and rim settings. A change here is a change of look: a new style
// version (ADR-0005).

export const PALETTE = {
  void: "#0A112D",
  voidDeep: "#070819",
  ink: "#141029",
  ink2: "#1B162D",
  cardInk: "#1B1530",
  plate: "#14193F",
  plateLight: "#1E2557",
  yellow: ["#7D4B2F", "#B78031", "#F2B92E", "#FFD23A"],
  gun: ["#1B162D", "#2E2C39", "#3F3E5E", "#5B5C82"],
  chrome: ["#3F3E5E", "#766B7E", "#B2BAAF", "#E0E6E2"],
  red: ["#67362F", "#B0300F", "#DD2F05", "#F05A3C"],
  blue: ["#2E3470", "#4A62C4", "#6E95F0", "#A6C5FC"],
  cream: ["#B78031", "#E1B361", "#F6EAB4", "#FDF0DF"],
  gold: ["#7D4B2F", "#B78031", "#E5C24F", "#FDE7A0"],
  copper: ["#67362F", "#A85A2A", "#E08A3A", "#F2B06A"],
  spring: ["#2E3470", "#5A6FC0", "#8BA6E9", "#C2D2F7"],
  green: ["#0E3B3A", "#1F6B4F", "#2FA36B", "#7FD9A0"],
  navy: ["#141029", "#1B162D", "#232046", "#2E2C50"],
  mint: "#9EFAC1",
  mintGhost: "#86E6AC",
  mintGlow: "#D8FFE6",
  teal: "#0E3B3A",
  tick: "#2BB3A3",
  maroon: "#5A1414",
  rings: ["#B78031", "#7D4B2F", "#67362F", "#462C2C", "#241827"],
  white: "#FDF8EE",
  spark: "#FFB347",
} as const;

export type Ramp = readonly [string, string, string, string];

/** What a palette role looks like: its toon ramp and how shiny it is. */
export type RoleLook = {
  ramp: Ramp;
  /** Hard specular strip size, 0 (none) .. 1 (chrome). */
  spec: number;
  specColor: string;
  /** Rim light from behind-right, 0..1. */
  rim: number;
  /** Drawn unlit in one flat colour that also glows (screens, sparks). */
  emissive?: boolean;
  /** Drawn as a see-through shell (silhouette line and sparse dither) at all times. */
  glass?: boolean;
  description: string;
};

export const ROLES = {
  body: { ramp: PALETTE.yellow, spec: 0.35, specColor: PALETTE.gold[3], rim: 0.5, description: "The main housing: saturated safety yellow plastic." },
  trim: { ramp: PALETTE.gun, spec: 0.3, specColor: PALETTE.gun[3], rim: 0.6, description: "Bumpers, grips, bezels, knurled rings: gunmetal rubber." },
  metal: { ramp: PALETTE.chrome, spec: 1, specColor: PALETTE.white, rim: 0.4, description: "Chrome: shafts, shackles, screws, rivets, balls." },
  accent: { ramp: PALETTE.red, spec: 0.4, specColor: "#FFB59E", rim: 0, description: "Red accents: triggers, pointers, the first of a pair." },
  accent2: { ramp: PALETTE.blue, spec: 0.4, specColor: PALETTE.white, rim: 0.5, description: "Blue accents: the second of a pair, magnets' S pole." },
  gold: { ramp: PALETTE.gold, spec: 0.5, specColor: PALETTE.gold[3], rim: 0.6, description: "Gold: rails, plaques, marked teeth, trophies." },
  copper: { ramp: PALETTE.copper, spec: 0.3, specColor: PALETTE.copper[3], rim: 0.3, description: "Copper: coils, windings, back plates." },
  spring: { ramp: PALETTE.spring, spec: 0.6, specColor: PALETTE.white, rim: 0.3, description: "Periwinkle blue: springs." },
  cream: { ramp: PALETTE.cream, spec: 0, specColor: PALETTE.white, rim: 0.3, description: "Cream: paper, envelopes, dial faces, labels." },
  green: { ramp: PALETTE.green, spec: 0.2, specColor: PALETTE.mint, rim: 0.2, description: "Circuit green: boards, chips." },
  dark: { ramp: PALETTE.navy, spec: 0, specColor: PALETTE.white, rim: 0, description: "Navy ink: slots, holes, recesses." },
  glass: { ramp: PALETTE.cream, spec: 0, specColor: PALETTE.white, rim: 0, glass: true, description: "See-through: drawn as a pale outline with sparse dither, so what is inside reads." },
  screen: { ramp: [PALETTE.mint, PALETTE.mint, PALETTE.mint, PALETTE.mint], spec: 0, specColor: PALETTE.mint, rim: 0, emissive: true, description: "Mint LCD glass: glows. Screens use it by default." },
  glow: { ramp: [PALETTE.spark, PALETTE.spark, PALETTE.spark, PALETTE.spark], spec: 0, specColor: PALETTE.spark, rim: 0, emissive: true, description: "Hot orange light: sparks, heating elements, warning lamps." },
} as const satisfies Record<string, RoleLook>;

export type Role = keyof typeof ROLES;
export const ROLE_IDS = Object.keys(ROLES) as [Role, ...Role[]];
