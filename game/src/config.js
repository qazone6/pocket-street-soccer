// Pocket Street Soccer — shared tuning constants.
// Plain ES module, no dependencies. All sizes are in pitch pixels
// (the pitch is always 1280 x 720); rendering letterboxes it to fit.

export const STEP = 1 / 60;

export const PITCH = { width: 1280, height: 720, marginX: 44, marginY: 40 };

export const MATCH_SECONDS = 120;

function team(name, short, primary, secondary, trim) {
  return { name, short, primary, secondary, trim };
}

export const TEAMS = [
  team('Ember Foxes', 'FOX', '#ff7a1a', '#ffd23e', '#7a2d00'),
  team('Harbor Gulls', 'GUL', '#17b6d6', '#e8fbff', '#073b47'),
];

export const PLAYER = {
  radius: 16,
  speed: 260,
  sprintMultiplier: 1.45,
  staminaMax: 100,
  staminaDrain: 28,
  staminaRegen: 16,
};

export const BALL = {
  radius: 9,
  rollDamping: 1.6,
  passSpeed: 620,
  shootSpeed: 880,
  maxSpeed: 920,
};

export const GOAL = {
  mouth: 170,
  depth: 26,
};

export const PALETTE = {
  pitch: '#3aa655',
  pitchDark: '#32934a',
  pitchLight: '#46b364',
  line: '#f4fff4',
  panel: '#122019',
  panelEdge: '#2c4a38',
  text: '#f2f7f2',
  muted: '#9db8a6',
  accent: '#ffd23e',
  danger: '#ff5d5d',
  crowd: ['#ff5d5d', '#ffd23e', '#17b6d6', '#ff7a1a', '#f2f7f2', '#b388ff', '#7ee787'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const STORAGE_KEY = 'pocket-street-soccer.results';
