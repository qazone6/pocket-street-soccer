// Pocket Street Soccer — canvas renderer (original code, no assets).
// Draws the pitch, crowd, players, ball, scoreboard and screen overlays
// from the match state, in a 1280x720 logical space letterboxed into the canvas.

import { PITCH, TEAMS, PLAYER, BALL, GOAL, PALETTE, FONT, MATCH_SECONDS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

// ---- Config fallbacks (keeps the renderer usable if a field is absent) ----
const LOGICAL_W = (PITCH && (PITCH.width ?? PITCH.W)) || 1280;
const LOGICAL_H = (PITCH && (PITCH.height ?? PITCH.H)) || 720;
const MARGIN_X = (PITCH && (PITCH.marginX ?? PITCH.margin)) || 44;
const MARGIN_Y = (PITCH && (PITCH.marginY ?? PITCH.margin)) || 40;
const FONT_FAMILY = FONT || 'Arial, sans-serif';
const MATCH_LEN = MATCH_SECONDS || 180;

const C = {
  backdrop: (PALETTE && (PALETTE.backdrop ?? PALETTE.dark)) || '#0b1020',
  apron: (PALETTE && (PALETTE.apron ?? PALETTE.pitchDark)) || '#1d6b34',
  grassA: (PALETTE && (PALETTE.grassA ?? PALETTE.pitchLight ?? PALETTE.pitch)) || '#2f9e44',
  grassB: (PALETTE && (PALETTE.grassB ?? PALETTE.pitch ?? PALETTE.pitchDark)) || '#2b8a3e',
  line: (PALETTE && (PALETTE.line ?? PALETTE.white)) || '#f8f9fa',
  accent: (PALETTE && PALETTE.accent) || '#ffd43b',
  panel: (PALETTE && PALETTE.panel) || 'rgba(10, 14, 24, 0.78)',
  panelEdge: (PALETTE && PALETTE.panelEdge) || 'rgba(255, 255, 255, 0.25)',
  text: (PALETTE && PALETTE.text) || '#f2f7f2',
  muted: (PALETTE && PALETTE.muted) || '#adb5bd',
};

const CROWD_COLORS = (PALETTE && Array.isArray(PALETTE.crowd) && PALETTE.crowd.length > 0)
  ? PALETTE.crowd
  : ['#e03131', '#f08c00', '#ffd43b', '#2f9e44', '#1971c2', '#862e9c', '#f783ac', '#ffffff', '#adb5bd', '#e599f7'];

const PITCH_RECT = {
  x: MARGIN_X,
  y: MARGIN_Y,
  w: LOGICAL_W - MARGIN_X * 2,
  h: LOGICAL_H - MARGIN_Y * 2,
};

const PLAYER_R = (PLAYER && (PLAYER.radius ?? PLAYER.RADIUS)) || 14;
const BALL_R = (BALL && (BALL.radius ?? BALL.RADIUS)) || 7;
const GOAL_MOUTH = (GOAL && GOAL.mouth) || 120;
const GOAL_DEPTH = (GOAL && GOAL.depth) || 26;

// ---- Team resolution (accepts 'home'/'away' keys or 0/1 indices) ----
const HOME_FALLBACK = { name: 'Ember Foxes', short: 'FOX', color: '#e8590c', trim: '#7a2d05' };
const AWAY_FALLBACK = { name: 'Harbor Gulls', short: 'GUL', color: '#1971c2', trim: '#0b3d66' };

function teamDef(team) {
  let def = null;
  if (typeof team === 'number') {
    def = Array.isArray(TEAMS) ? TEAMS[team] : (team === 0 ? TEAMS && TEAMS.home : TEAMS && TEAMS.away);
  } else if (typeof team === 'string') {
    if (Array.isArray(TEAMS)) def = TEAMS[team === 'home' ? 0 : 1];
    else if (TEAMS) def = TEAMS[team];
  }
  const fb = (team === 1 || team === 'away') ? AWAY_FALLBACK : HOME_FALLBACK;
  if (!def) return fb;
  return {
    name: def.name ?? def.label ?? fb.name,
    short: def.short ?? def.code ?? fb.short,
    color: def.color ?? def.primary ?? def.colour ?? fb.color,
    trim: def.trim ?? def.secondary ?? fb.trim,
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function font(size, weight) {
  return (weight || 400) + ' ' + size + 'px ' + FONT_FAMILY;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function centreText(ctx, text, x, y, fontSpec, fill) {
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function formatClock(seconds) {
  const t = clamp(Math.floor(seconds == null ? MATCH_LEN : seconds), 0, 99 * 60 + 59);
  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(t % 60).padStart(2, '0');
  return mm + ':' + ss;
}

// ---- Letterboxed fit of the logical pitch into the view ----
export function pitchScale(viewW, viewH) {
  const scale = Math.min(viewW / LOGICAL_W, viewH / LOGICAL_H);
  return {
    scale: scale,
    offsetX: (viewW - LOGICAL_W * scale) / 2,
    offsetY: (viewH - LOGICAL_H * scale) / 2,
  };
}

// ---- Crowd: deterministic pseudo-random dots built once ----
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let crowdDots = null;
function getCrowdDots() {
  if (crowdDots) return crowdDots;
  const rand = mulberry32(0xC0FFEE);
  const dots = [];
  const r = PITCH_RECT;
  const N = 640;
  for (let i = 0; i < N; i++) {
    const side = Math.floor(rand() * 4); // 0 top, 1 bottom, 2 left, 3 right
    let x, y;
    if (side === 0) {
      x = rand() * LOGICAL_W;
      y = rand() * r.y;
    } else if (side === 1) {
      x = rand() * LOGICAL_W;
      y = r.y + r.h + rand() * (LOGICAL_H - r.y - r.h);
    } else if (side === 2) {
      x = rand() * r.x;
      y = rand() * LOGICAL_H;
    } else {
      x = r.x + r.w + rand() * (LOGICAL_W - r.x - r.w);
      y = rand() * LOGICAL_H;
    }
    dots.push({
      x: x,
      y: y,
      r: 2 + rand() * 1.8,
      color: CROWD_COLORS[Math.floor(rand() * CROWD_COLORS.length)],
      phase: rand() * Math.PI * 2,
    });
  }
  crowdDots = dots;
  return dots;
}

// Which end of the pitch celebrates a goal: home scores into the right goal,
// away scores into the left goal. Returns the end x, or null if unknown.
function scoringEndX(state) {
  let team = null;
  if (state.scorer != null) {
    if (state.scorer === 'home' || state.scorer === 'away' || typeof state.scorer === 'number') {
      team = state.scorer;
    } else if (Array.isArray(state.players)) {
      const p = state.players.find((pl) => pl.name === state.scorer);
      if (p) team = p.team;
    }
  }
  if (team === 'home' || team === 0) return PITCH_RECT.x + PITCH_RECT.w;
  if (team === 'away' || team === 1) return PITCH_RECT.x;
  return null;
}

function scorerTeamKey(state) {
  if (state.scorer === 'home' || state.scorer === 'away' || typeof state.scorer === 'number') {
    return state.scorer;
  }
  if (typeof state.scorer === 'string' && Array.isArray(state.players)) {
    const p = state.players.find((pl) => pl.name === state.scorer);
    if (p) return p.team;
  }
  return null;
}

// ---- Pitch ----
function drawPitch(ctx) {
  const r = PITCH_RECT;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;

  ctx.fillStyle = C.apron;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? C.grassA : C.grassB;
    ctx.fillRect(r.x + (r.w / stripes) * i, r.y, r.w / stripes + 1, r.h);
  }

  ctx.strokeStyle = C.line;
  ctx.fillStyle = C.line;
  ctx.lineWidth = 3;
  ctx.strokeRect(r.x, r.y, r.w, r.h);

  // Halfway line.
  ctx.beginPath();
  ctx.moveTo(cx, r.y);
  ctx.lineTo(cx, r.y + r.h);
  ctx.stroke();

  // Centre circle + spot.
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes, goal boxes, penalty spots.
  const boxDepth = 150;
  const boxH = 320;
  const goalBoxDepth = 62;
  const goalBoxH = 190;
  for (const left of [true, false]) {
    const bx = left ? r.x : r.x + r.w - boxDepth;
    ctx.strokeRect(bx, cy - boxH / 2, boxDepth, boxH);
    const gx = left ? r.x : r.x + r.w - goalBoxDepth;
    ctx.strokeRect(gx, cy - goalBoxH / 2, goalBoxDepth, goalBoxH);
    const px = left ? r.x + 108 : r.x + r.w - 108;
    ctx.beginPath();
    ctx.arc(px, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Corner arcs.
  const corners = [
    [r.x, r.y, 0],
    [r.x + r.w, r.y, Math.PI / 2],
    [r.x + r.w, r.y + r.h, Math.PI],
    [r.x, r.y + r.h, -Math.PI / 2],
  ];
  for (const [x, y, a0] of corners) {
    ctx.beginPath();
    ctx.arc(x, y, 18, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
}

// ---- Goals: white-framed nets at each end ----
function drawGoal(ctx, left) {
  const r = PITCH_RECT;
  const cy = r.y + r.h / 2;
  const mouth = GOAL_MOUTH;
  const depth = GOAL_DEPTH;
  const x0 = left ? r.x - depth : r.x + r.w;
  const x1 = left ? r.x : r.x + r.w + depth;
  const y0 = cy - mouth / 2;
  const y1 = cy + mouth / 2;

  // Net fill.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(Math.min(x0, x1), y0, depth, mouth);

  // Net crosshatch.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1;
  const step = 9;
  for (let x = Math.min(x0, x1) + step; x < Math.max(x0, x1); x += step) {
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
  }
  for (let y = y0 + step; y < y1; y += step) {
    ctx.beginPath();
    ctx.moveTo(Math.min(x0, x1), y);
    ctx.lineTo(Math.max(x0, x1), y);
    ctx.stroke();
  }

  // White frame: posts + crossbar.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x0, y1);
  ctx.stroke();
}

function drawCrowd(ctx, state, now) {
  const dots = getCrowdDots();
  const celebrating = state.phase === 'goal';
  const endX = celebrating ? scoringEndX(state) : null;
  for (const d of dots) {
    let y = d.y;
    if (celebrating) {
      if (endX == null) {
        y -= Math.abs(Math.sin(now / 200 + d.phase)) * 4;
      } else {
        const dist = Math.abs(d.x - endX);
        if (dist < 300) {
          y -= Math.abs(Math.sin(now / 160 + d.phase)) * 12 * (1 - dist / 300);
        }
      }
    }
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(d.x, y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- Players ----
function staminaColor(st) {
  const r = Math.round(224 + (46 - 224) * st);
  const g = Math.round(49 + (204 - 49) * st);
  const b = Math.round(49 + (113 - 49) * st);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function isBallOwner(p, state) {
  const owner = state.ball && state.ball.owner;
  if (owner == null) return false;
  if (owner === p) return true;
  if (typeof owner === 'number' && Array.isArray(state.players)) return state.players[owner] === p;
  if (typeof owner === 'string') return owner === p.name;
  return false;
}

function drawPlayer(ctx, p, state) {
  const t = teamDef(p.team);
  const isGK = /gk|goal|keeper/i.test(String(p.role || ''));
  const r = PLAYER_R * (isGK ? 1.18 : 1);
  const x = p.x;
  const y = p.y;

  // Soft shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + r * 0.85, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ball-owner highlight.
  if (isBallOwner(p, state)) {
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Body: goalkeepers wear the team trim colour, outfielders the team colour.
  // The trim ring swaps to the team colour for keepers so it stays visible.
  ctx.fillStyle = isGK ? t.trim : t.color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Darker trim ring.
  ctx.strokeStyle = isGK ? t.color : t.trim;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, r - 1, 0, Math.PI * 2);
  ctx.stroke();

  // Facing tick.
  const dirLen = Math.hypot(p.dirX || 0, p.dirY || 0);
  if (dirLen > 0.01) {
    const dx = (p.dirX || 0) / dirLen;
    const dy = (p.dirY || 0) / dirLen;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + dx * (r - 2), y + dy * (r - 2));
    ctx.lineTo(x + dx * (r + 6), y + dy * (r + 6));
    ctx.stroke();
  }

  // Shirt number.
  ctx.font = font(Math.max(10, Math.round(r * 0.85)), 800);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(p.number != null ? p.number : ''), x, y + 0.5);

  if (p.controlled) {
    // White control ring.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r + 4, 0, Math.PI * 2);
    ctx.stroke();

    // "YOU" tag.
    ctx.font = font(11, 800);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.strokeText('YOU', x, y - r - 12);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('YOU', x, y - r - 12);

    // Stamina bar (green -> red).
    let st = p.stamina == null ? 1 : p.stamina;
    if (st > 1) st = st / 100;
    st = clamp(st, 0, 1);
    const bw = r * 2.4;
    const bh = 5;
    const bx = x - bw / 2;
    const by = y + r + 8;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    roundRectPath(ctx, bx - 1, by - 1, bw + 2, bh + 2, 2.5);
    ctx.fill();
    ctx.fillStyle = staminaColor(st);
    if (st > 0) {
      roundRectPath(ctx, bx, by, Math.max(2, bw * st), bh, 2);
      ctx.fill();
    }
  }
}

// ---- Ball ----
function drawBall(ctx, ball) {
  const vx = ball.vx || 0;
  const vy = ball.vy || 0;
  const speed = Math.hypot(vx, vy);
  const r = BALL_R;

  // Motion trail when moving fast.
  if (speed > 240) {
    for (let i = 3; i >= 1; i--) {
      const dt = i * 0.045;
      const bx = ball.x - vx * dt;
      const by = ball.y - vy * dt;
      ctx.globalAlpha = 0.28 - i * 0.07;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1, r * (1 - i * 0.18)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Soft shadow, offset by speed.
  const shx = clamp(vx * 0.012, -6, 6);
  const shy = clamp(4 + vy * 0.012, 1, 12);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(ball.x + shx, ball.y + r + shy, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body.
  ctx.fillStyle = '#f8f9fa';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Pentagon-ish patches: centre dot + four around it.
  ctx.fillStyle = '#212529';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  const patchAngles = [0.3, 1.8, 3.3, 4.8];
  for (const a of patchAngles) {
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * r * 0.62, ball.y + Math.sin(a) * r * 0.62, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- Scoreboard ----
function drawScoreboard(ctx, state) {
  const score = state.score || [0, 0];
  const home = teamDef('home');
  const away = teamDef('away');
  const clockText = state.phase === 'over' ? 'FT' : formatClock(state.clock);
  const panelW = 400;
  const panelH = 62;
  const px = (LOGICAL_W - panelW) / 2;
  const py = 8;

  ctx.fillStyle = C.panel;
  roundRectPath(ctx, px, py, panelW, panelH, 10);
  ctx.fill();
  ctx.strokeStyle = C.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  centreText(ctx, 'POCKET STREET SOCCER', LOGICAL_W / 2, py + 13, font(11, 700), C.muted);

  const scoreText = home.short + ' ' + (score[0] || 0) + ' – ' + (score[1] || 0) + ' ' + away.short;
  const gap = '   ';
  ctx.font = font(26, 800);
  const fullW = ctx.measureText(scoreText + gap + clockText).width;
  const startX = LOGICAL_W / 2 - fullW / 2;
  const textY = py + 43;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.text;
  ctx.fillText(scoreText, startX, textY);
  ctx.fillStyle = C.accent;
  ctx.fillText(clockText, startX + ctx.measureText(scoreText + gap).width, textY);
}

// ---- Message banner ----
function drawMessage(ctx, state) {
  if (!state.message) return;
  let size = 44;
  if (state.phase === 'goal') {
    const gt = state.goalT || 0;
    size = 44 * (1 + 0.45 * Math.max(0, 1 - gt));
  }
  const key = scorerTeamKey(state);
  const color = key != null ? teamDef(key).color : C.accent;
  const y = LOGICAL_H * 0.38;
  ctx.font = font(Math.round(size), 900);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.strokeText(state.message, LOGICAL_W / 2, y);
  ctx.fillStyle = color;
  ctx.fillText(state.message, LOGICAL_W / 2, y);
}

// ---- Screen overlays ----
function dim(ctx, alpha) {
  ctx.fillStyle = 'rgba(5, 8, 18, ' + alpha + ')';
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
}

function drawTitle(ctx, now) {
  dim(ctx, 0.62);
  centreText(ctx, 'POCKET STREET SOCCER', LOGICAL_W / 2, LOGICAL_H * 0.26, font(62, 900), '#ffffff');
  centreText(ctx, 'Ember Foxes vs Harbor Gulls', LOGICAL_W / 2, LOGICAL_H * 0.26 + 52, font(26, 600), C.accent);
  const lines = [
    'WASD / Arrows — move',
    'Shift — sprint  ·  Space — pass',
    'J — shoot  ·  Q — switch player',
    'Click — aim a shot  ·  P — pause  ·  M — mute',
  ];
  lines.forEach((line, i) => {
    centreText(ctx, line, LOGICAL_W / 2, LOGICAL_H * 0.5 + i * 30, font(19, 500), '#e9ecef');
  });
  const pulse = 0.65 + 0.35 * Math.sin(now / 300);
  ctx.globalAlpha = pulse;
  centreText(ctx, 'Press Space or click to kick off', LOGICAL_W / 2, LOGICAL_H * 0.78, font(24, 700), '#ffffff');
  ctx.globalAlpha = 1;
}

function drawPaused(ctx) {
  dim(ctx, 0.55);
  centreText(ctx, 'PAUSED', LOGICAL_W / 2, LOGICAL_H * 0.44, font(56, 900), '#ffffff');
  centreText(ctx, 'press P to resume', LOGICAL_W / 2, LOGICAL_H * 0.44 + 52, font(22, 500), '#e9ecef');
}

function drawOver(ctx, state, now) {
  dim(ctx, 0.6);
  const score = state.score || [0, 0];
  const home = teamDef('home');
  const away = teamDef('away');
  centreText(ctx, 'FULL TIME', LOGICAL_W / 2, LOGICAL_H * 0.3, font(56, 900), '#ffffff');
  centreText(
    ctx,
    home.short + ' ' + (score[0] || 0) + ' – ' + (score[1] || 0) + ' ' + away.short,
    LOGICAL_W / 2,
    LOGICAL_H * 0.3 + 64,
    font(40, 800),
    C.accent
  );
  let winnerLine = "It's a draw!";
  if (state.winner === 'home' || state.winner === 0) winnerLine = home.name + ' win!';
  else if (state.winner === 'away' || state.winner === 1) winnerLine = away.name + ' win!';
  else if (typeof state.winner === 'string' && state.winner !== 'draw') winnerLine = state.winner + ' win!';
  else if ((score[0] || 0) > (score[1] || 0)) winnerLine = home.name + ' win!';
  else if ((score[1] || 0) > (score[0] || 0)) winnerLine = away.name + ' win!';
  centreText(ctx, winnerLine, LOGICAL_W / 2, LOGICAL_H * 0.3 + 122, font(28, 700), '#ffffff');
  const pulse = 0.65 + 0.35 * Math.sin(now / 300);
  ctx.globalAlpha = pulse;
  centreText(ctx, 'Press Space to play again', LOGICAL_W / 2, LOGICAL_H * 0.72, font(24, 700), '#ffffff');
  ctx.globalAlpha = 1;
}

// ---- Renderer ----
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function draw(state, screen) {
    const s = state || {};
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const viewW = canvas.clientWidth || canvas.width || LOGICAL_W;
    const viewH = canvas.clientHeight || canvas.height || LOGICAL_H;
    const targetW = Math.round(viewW * dpr);
    const targetH = Math.round(viewH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.backdrop;
    ctx.fillRect(0, 0, viewW, viewH);

    const fit = pitchScale(viewW, viewH);
    ctx.save();
    ctx.translate(fit.offsetX, fit.offsetY);
    ctx.scale(fit.scale, fit.scale);

    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    drawPitch(ctx);
    drawGoal(ctx, true);
    drawGoal(ctx, false);
    drawCrowd(ctx, s, now);

    const players = Array.isArray(s.players) ? s.players : [];
    for (const p of players) drawPlayer(ctx, p, s);
    if (s.ball) drawBall(ctx, s.ball);

    drawScoreboard(ctx, s);
    // The full-time overlay already states the result: never let the
    // message banner print over it.
    if (screen !== SCREEN_OVER) drawMessage(ctx, s);

    if (screen === SCREEN_TITLE) drawTitle(ctx, now);
    else if (screen === SCREEN_PAUSED) drawPaused(ctx);
    else if (screen === SCREEN_OVER) drawOver(ctx, s, now);

    ctx.restore();
  }

  return { draw: draw };
}
