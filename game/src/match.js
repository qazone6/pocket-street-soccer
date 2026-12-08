// Pocket Street Soccer — match simulation (4v4, walled street pitch).
// Original code written for the make.fun "Pocket Street Soccer" bounty.
// The ball bounces off all four walls except through a goal mouth, so
// there are no throw-ins, corners or goal kicks: play never stops
// except for goals and full time.

import { STEP, PITCH, MATCH_SECONDS, TEAMS, PLAYER, BALL, GOAL } from './config.js';
import { createRandom } from './random.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_KICKOFF = 4;

// ---- Config-derived constants (with sane fallbacks) -----------------------

const TEAM_NAMES = [
  (TEAMS && TEAMS[0] && TEAMS[0].name) || 'Ember Foxes',
  (TEAMS && TEAMS[1] && TEAMS[1].name) || 'Harbor Gulls',
];

const PITCH_W = PITCH.width;
const PITCH_H = PITCH.height;
// The playfield is the pitch the renderer draws: inset by the margins, with
// the goal lines at the inset ends (the goals sit outside those lines).
const MARGIN_X = PITCH.marginX ?? 44;
const MARGIN_Y = PITCH.marginY ?? 40;
const MIN_X = MARGIN_X;
const MAX_X = PITCH_W - MARGIN_X;
const MIN_Y = MARGIN_Y;
const MAX_Y = PITCH_H - MARGIN_Y;
const CX = (MIN_X + MAX_X) / 2;
const CY = (MIN_Y + MAX_Y) / 2;

const PLAYER_RADIUS = PLAYER.radius ?? 14;
const PLAYER_SPEED = PLAYER.speed ?? 220;
const SPRINT_MULT = PLAYER.sprintMultiplier ?? 1.45;
const STAMINA_MAX = PLAYER.staminaMax ?? 100;
const STAMINA_DRAIN = PLAYER.staminaDrain ?? 30; // per second while sprinting
const STAMINA_REGEN = PLAYER.staminaRegen ?? 14; // per second otherwise

const BALL_RADIUS = BALL.radius ?? 7;
const PASS_SPEED = BALL.passSpeed ?? 520;
const SHOOT_SPEED = BALL.shootSpeed ?? 780;
const ROLL_DAMPING = BALL.rollDamping ?? 0.9;

const GOAL_MOUTH = GOAL.mouth ?? 120;
const GOAL_DEPTH = GOAL.depth ?? 26;

const PICKUP_DIST = PLAYER_RADIUS + BALL_RADIUS + 4;
const STEAL_TIME = 0.35; // seconds an opponent must touch the carrier to steal
const GOAL_CELEBRATION = 2.5; // seconds the 'goal' phase lasts
const SHOOT_RANGE = 260; // AI shoots when this close to the opponent goal
const BALL_CAPTURE_SPEED = 420; // loose ball must be slower than this to trap

// Formation anchors as fractions of the pitch. Team 0 (Ember Foxes)
// attacks right; team 1 (Harbor Gulls) mirrors the shape, attacks left.
const FORMATION = [
  { role: 'GK', number: 1, fx: 0.06, fy: 0.5 },
  { role: 'DF', number: 4, fx: 0.3, fy: 0.3 },
  { role: 'MF', number: 7, fx: 0.4, fy: 0.68 },
  { role: 'FW', number: 9, fx: 0.46, fy: 0.5 },
];

const NAMES = [
  ['Ash', 'Bram', 'Cleo', 'Dax'],
  ['Finn', 'Gwen', 'Hale', 'Ivo'],
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// The injected random instance is the only source of AI jitter. It may
// expose next(), random(), or itself be a function; adapt to any of those.
function adaptRandom(r) {
  if (!r) return null;
  if (typeof r.next === 'function') return { next: () => r.next() };
  if (typeof r.random === 'function') return { next: () => r.random() };
  if (typeof r === 'function') return { next: r };
  return null;
}

// Fallback used only when createMatch() is called without a random
// instance: build one from the module's own createRandom, else Math.random.
function safeCreateRandom() {
  try {
    if (typeof createRandom === 'function') return adaptRandom(createRandom(20261208));
  } catch (err) {
    // Fall through to Math.random below.
  }
  return null;
}

export function createMatch(random) {
  const rng = adaptRandom(random) || safeCreateRandom() || { next: Math.random };
  const rnd = () => rng.next();
  const chance = (p) => rnd() < p;

  const state = {
    phase: 'title',
    clock: MATCH_SECONDS,
    score: [0, 0],
    players: [],
    ball: { x: CX, y: CY, vx: 0, vy: 0, owner: null, lastOwner: null, passTarget: null },
    message: '',
    goalT: 0,
    scorer: null,
    winner: null,
    controlled: null,
  };

  // Team that scored the most recent goal (for the kick-off that follows).
  let lastGoalTeam = null;

  function makePlayers() {
    const players = [];
    for (let team = 0; team < 2; team++) {
      for (let i = 0; i < FORMATION.length; i++) {
        const f = FORMATION[i];
        const fx = team === 0 ? f.fx : 1 - f.fx;
        const p = {
          id: team * 4 + i,
          team,
          role: f.role,
          name: NAMES[team][i],
          number: f.number,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          dirX: team === 0 ? 1 : -1,
          dirY: 0,
          stamina: STAMINA_MAX,
          controlled: false,
          homeX: MIN_X + fx * (MAX_X - MIN_X),
          homeY: MIN_Y + f.fy * (MAX_Y - MIN_Y),
          pressT: 0,
        };
        Object.defineProperty(p, 'hasBall', {
          get() { return state.ball.owner === p; },
          enumerable: true,
          configurable: true,
        });
        players.push(p);
      }
    }
    return players;
  }

  state.players = makePlayers();

  function clampPlayer(p) {
    const r = PLAYER_RADIUS;
    let minX = MIN_X + r;
    let maxX = MAX_X - r;
    // Only the keeper may step into the goal area behind the goal line.
    if (p.role === 'GK') {
      if (p.team === 0) minX = MIN_X - GOAL_DEPTH + r;
      else maxX = MAX_X + GOAL_DEPTH - r;
    }
    p.x = clamp(p.x, minX, maxX);
    p.y = clamp(p.y, MIN_Y + r, MAX_Y - r);
  }

  function placePlayers() {
    for (const p of state.players) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
      p.dirX = p.team === 0 ? 1 : -1;
      p.dirY = 0;
      p.stamina = STAMINA_MAX;
      p.pressT = 0;
      p.controlled = false;
    }
  }

  function setControlled(p) {
    if (state.controlled) state.controlled.controlled = false;
    state.controlled = p || null;
    if (p) p.controlled = true;
  }

  function findPlayer(team, role) {
    return state.players.find((p) => p.team === team && p.role === role);
  }

  // Put the ball at the centre, owned by the conceding team's forward.
  function setupKickoff(concedingTeam) {
    placePlayers();
    const fw = findPlayer(concedingTeam, 'FW');
    const dir = concedingTeam === 0 ? 1 : -1; // direction that team attacks
    fw.x = CX - dir * (PLAYER_RADIUS + BALL_RADIUS + 8);
    fw.y = CY;
    fw.dirX = dir;
    fw.dirY = 0;
    state.ball.x = CX;
    state.ball.y = CY;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.owner = fw;
    state.ball.lastOwner = fw;
    state.ball.passTarget = null;
    state.goalT = 0;
    state.phase = 'play';
    state.message = 'Kick-off';
    setControlled(findPlayer(0, 'FW'));
  }

  function reset() {
    state.score = [0, 0];
    state.clock = MATCH_SECONDS;
    state.scorer = null;
    state.winner = null;
    lastGoalTeam = null;
    setupKickoff(0); // home team kicks off to start the match
  }

  function kickoff(scoringTeam) {
    const conceding = scoringTeam == null ? 0 : 1 - scoringTeam;
    setupKickoff(conceding);
  }

  // ---- Human input ---------------------------------------------------------

  function switchControl() {
    const me = state.controlled;
    if (!me) return;
    const ball = state.ball;
    const ownGoalX = me.team === 0 ? MIN_X : MAX_X;
    // The keeper only takes control when the ball is close to our own goal.
    const nearOwnGoal = Math.abs(ball.x - ownGoalX) < 150;
    let best = null;
    let bestD = Infinity;
    for (const q of state.players) {
      if (q.team !== me.team || q === me) continue;
      if (q.role === 'GK' && !nearOwnGoal) continue;
      const d = dist(q.x, q.y, ball.x, ball.y);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    if (best) setControlled(best);
  }

  function choosePassTarget(p, aim) {
    const attackDir = p.team === 0 ? 1 : -1;
    const ball = state.ball;
    let best = null;
    let bestScore = -Infinity;
    for (const q of state.players) {
      if (q.team !== p.team || q === p || q.role === 'GK') continue;
      const dx = q.x - ball.x;
      const dy = q.y - ball.y;
      const d = Math.hypot(dx, dy) || 1;
      // Openness: distance from the nearest opponent.
      let open = Infinity;
      for (const o of state.players) {
        if (o.team === p.team) continue;
        open = Math.min(open, dist(o.x, o.y, q.x, q.y));
      }
      open = Math.min(open, 120);
      let score;
      if (aim && typeof aim.x === 'number' && typeof aim.y === 'number') {
        // Prefer a teammate roughly in the aimed direction.
        const ax = aim.x - ball.x;
        const ay = aim.y - ball.y;
        const ad = Math.hypot(ax, ay) || 1;
        const align = (dx * ax + dy * ay) / (d * ad); // -1 .. 1
        score = align * 100 - d * 0.15 + open * 0.2;
      } else {
        // No aim: the most forward open teammate.
        const forward = attackDir * q.x;
        score = forward * 0.5 + open * 0.4 - d * 0.2;
      }
      if (score > bestScore) {
        bestScore = score;
        best = q;
      }
    }
    return best;
  }

  function doPass(p, aim) {
    const target = choosePassTarget(p, aim);
    if (!target) return false;
    const ball = state.ball;
    // Lead the receiver slightly so the pass arrives at their feet.
    const tx = target.x + target.vx * 0.2;
    const ty = target.y + target.vy * 0.2;
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * PASS_SPEED;
    ball.vy = (dy / d) * PASS_SPEED;
    ball.owner = null;
    ball.lastOwner = p;
    ball.passTarget = target;
    return true;
  }

  function doShoot(p, aim) {
    const ball = state.ball;
    const attackDir = p.team === 0 ? 1 : -1;
    const goalX = attackDir > 0 ? MAX_X + GOAL_DEPTH * 0.5 : MIN_X - GOAL_DEPTH * 0.5;
    let targetY = CY;
    if (aim && typeof aim.y === 'number') {
      // Bias the shot toward the aim point, kept inside the mouth.
      targetY = clamp(aim.y, CY - GOAL_MOUTH / 2 + BALL_RADIUS, CY + GOAL_MOUTH / 2 - BALL_RADIUS);
    } else {
      // A little natural spread around the centre of the goal.
      targetY = CY + (rnd() - 0.5) * GOAL_MOUTH * 0.4;
    }
    const dx = goalX - ball.x;
    const dy = targetY - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    // 2D top-down: the "arc" is felt as extra pace, not a z axis.
    ball.vx = (dx / d) * SHOOT_SPEED;
    ball.vy = (dy / d) * SHOOT_SPEED;
    ball.owner = null;
    ball.lastOwner = p;
    ball.passTarget = null;
  }

  function handleInput(dt, inp) {
    let p = state.controlled;
    if (!p) return;
    if (inp.switchPlayer) {
      switchControl();
      p = state.controlled;
      if (!p) return;
    }

    const mv = inp.move || { x: 0, y: 0 };
    const ox = mv.x || 0;
    const oy = mv.y || 0;
    const len = Math.hypot(ox, oy);
    const nx = len > 1 ? ox / len : ox;
    const ny = len > 1 ? oy / len : oy;
    const wantSprint = !!inp.sprint && p.stamina > 0 && len > 0.1;
    const speed = PLAYER_SPEED * (wantSprint ? SPRINT_MULT : 1);
    if (wantSprint) p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
    else p.stamina = Math.min(STAMINA_MAX, p.stamina + STAMINA_REGEN * dt);
    p.vx = nx * speed;
    p.vy = ny * speed;
    if (len > 0.1) {
      p.dirX = ox / len;
      p.dirY = oy / len;
    }

    if (state.ball.owner === p) {
      if (inp.pass) doPass(p, inp.aim || null);
      else if (inp.shoot) doShoot(p, inp.aim || null);
    }
  }

  // ---- AI ------------------------------------------------------------------

  function moveToward(p, tx, ty, speed) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) {
      p.vx = 0;
      p.vy = 0;
      return;
    }
    p.vx = (dx / d) * speed;
    p.vy = (dy / d) * speed;
    p.dirX = dx / d;
    p.dirY = dy / d;
  }

  // The n nearest outfield players of a team to a point (x, y).
  function nearestTeammates(team, x, y, n) {
    return state.players
      .filter((p) => p.team === team && p.role !== 'GK')
      .map((p) => ({ p, d: dist(p.x, p.y, x, y) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, n)
      .map((e) => e.p);
  }

  function isPressed(p) {
    for (const o of state.players) {
      if (o.team === p.team) continue;
      if (dist(o.x, o.y, p.x, p.y) < PLAYER_RADIUS * 2 + 2) return true;
    }
    return false;
  }

  function updateGoalkeeper(p) {
    const ball = state.ball;
    const ownGoalX = p.team === 0 ? MIN_X : MAX_X;
    const lineX = p.team === 0
      ? ownGoalX + PLAYER_RADIUS + 6
      : ownGoalX - PLAYER_RADIUS - 6;
    // Shuffle along the line tracking the ball, staying inside the mouth.
    let tx = lineX;
    let ty = clamp(ball.y, CY - GOAL_MOUTH / 2, CY + GOAL_MOUTH / 2);
    let speed = PLAYER_SPEED * 0.8;
    // Dive: the loose ball is close, fast, and heading for our goal.
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const towardGoal = (p.team === 0 && ball.vx < 0) || (p.team === 1 && ball.vx > 0);
    if (!ball.owner && ballSpeed > 300 && towardGoal && dist(p.x, p.y, ball.x, ball.y) < 170) {
      tx = ball.x;
      ty = ball.y;
      speed = PLAYER_SPEED * 1.6;
    }
    moveToward(p, tx, ty, speed);
  }

  // Hold shape: drift back toward the formation anchor, shading slightly
  // toward the ball so the team stays compact without ball-watching.
  function holdFormation(p) {
    const ball = state.ball;
    const tx = clamp(p.homeX + (ball.x - p.homeX) * 0.2, MIN_X + PLAYER_RADIUS, MAX_X - PLAYER_RADIUS);
    const ty = clamp(p.homeY + (ball.y - p.homeY) * 0.2, MIN_Y + PLAYER_RADIUS, MAX_Y - PLAYER_RADIUS);
    moveToward(p, tx, ty, PLAYER_SPEED * 0.7);
  }

  function updateOutfieldAI(p) {
    const ball = state.ball;
    const owner = ball.owner;
    const attackDir = p.team === 0 ? 1 : -1;
    const goalX = attackDir > 0 ? MAX_X : MIN_X;

    if (owner && owner.team === p.team) {
      if (owner === p) {
        // Dribble toward the opponent goal with random sidesteps.
        const dx = goalX - p.x;
        const dy = CY - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const side = (rnd() - 0.5) * 0.9;
        let mx = dx / d + (-dy / d) * side;
        let my = dy / d + (dx / d) * side;
        const m = Math.hypot(mx, my) || 1;
        p.vx = (mx / m) * PLAYER_SPEED * 0.9;
        p.vy = (my / m) * PLAYER_SPEED * 0.9;
        p.dirX = mx / m;
        p.dirY = my / m;
        const goalDist = dist(p.x, p.y, goalX, CY);
        if (goalDist < SHOOT_RANGE) {
          doShoot(p, { x: goalX, y: CY + (rnd() - 0.5) * GOAL_MOUTH * 0.6 });
        } else if (isPressed(p) && chance(0.015)) {
          doPass(p, null);
        }
      } else {
        // Support: drift into open space ahead of the ball.
        const ahead = ball.x + attackDir * 90;
        const tx = clamp(ahead + (p.homeX - CX) * 0.3, MIN_X + PLAYER_RADIUS, MAX_X - PLAYER_RADIUS);
        const ty = clamp(p.homeY + (ball.y - CY) * 0.25, MIN_Y + PLAYER_RADIUS, MAX_Y - PLAYER_RADIUS);
        moveToward(p, tx, ty, PLAYER_SPEED * 0.7);
      }
      return;
    }

    if (owner) {
      // Defending: the nearest two press the carrier, the rest hold shape.
      const pressers = nearestTeammates(p.team, owner.x, owner.y, 2);
      if (pressers.includes(p)) {
        moveToward(p, owner.x, owner.y, PLAYER_SPEED * 0.95);
      } else {
        holdFormation(p);
      }
      return;
    }

    // Loose ball: the nearest two chase it, the rest hold shape.
    const chasers = nearestTeammates(p.team, ball.x, ball.y, 2);
    if (chasers.includes(p)) {
      moveToward(p, ball.x + ball.vx * 0.15, ball.y + ball.vy * 0.15, PLAYER_SPEED * 0.95);
    } else {
      holdFormation(p);
    }
  }

  function updateAI() {
    for (const p of state.players) {
      if (p.controlled) continue;
      if (p.role === 'GK') updateGoalkeeper(p);
      else updateOutfieldAI(p);
    }
  }

  // ---- Physics ---------------------------------------------------------------

  function integratePlayers(dt) {
    for (const p of state.players) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      clampPlayer(p);
    }
  }

  // Soft separation so players never overlap each other.
  function separatePlayers() {
    const players = state.players;
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER_RADIUS * 2;
        if (d > 0 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          clampPlayer(a);
          clampPlayer(b);
        } else if (d === 0) {
          a.x -= 1;
          b.x += 1;
        }
      }
    }
  }

  function nearestAttacker(team) {
    const ball = state.ball;
    let best = null;
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== team) continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function registerGoal(team) {
    const ball = state.ball;
    state.score[team]++;
    lastGoalTeam = team;
    const scorer = ball.lastOwner && ball.lastOwner.team === team
      ? ball.lastOwner
      : nearestAttacker(team);
    state.scorer = scorer ? scorer.name : null;
    state.message = `GOAL! ${scorer ? scorer.name : 'Someone'} scores for the ${TEAM_NAMES[team]}!`;
    state.phase = 'goal';
    state.goalT = GOAL_CELEBRATION;
    ball.owner = null;
    ball.passTarget = null;
    ball.vx *= 0.25;
    ball.vy *= 0.25;
    ball.x = clamp(ball.x, MIN_X - GOAL_DEPTH, MAX_X + GOAL_DEPTH);
    return EVENT_GOAL;
  }

  function tryPickup() {
    const ball = state.ball;
    if (ball.owner) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    let best = null;
    let bestD = Infinity;
    for (const p of state.players) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      const reach = PICKUP_DIST + (p.role === 'GK' ? 4 : 0);
      if (d > reach) continue;
      // The intended receiver traps a pass at any speed; a keeper smothers
      // a fast ball heading for his goal (a save); everyone else needs the
      // ball to slow down first.
      const towardMyGoal = (p.team === 0 && ball.vx < 0) || (p.team === 1 && ball.vx > 0);
      const canTrap = ball.passTarget === p
        || (p.role === 'GK' && towardMyGoal)
        || speed < BALL_CAPTURE_SPEED;
      if (!canTrap) continue;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) {
      ball.owner = best;
      ball.lastOwner = best;
      ball.passTarget = null;
      ball.vx = 0;
      ball.vy = 0;
    }
  }

  function updateBall(dt) {
    const ball = state.ball;
    if (ball.owner) {
      // The ball rides just ahead of its owner.
      const o = ball.owner;
      ball.x = o.x + o.dirX * (PLAYER_RADIUS + BALL_RADIUS + 2);
      ball.y = o.y + o.dirY * (PLAYER_RADIUS + BALL_RADIUS + 2);
      ball.vx = 0;
      ball.vy = 0;
      ball.x = clamp(ball.x, MIN_X - GOAL_DEPTH, MAX_X + GOAL_DEPTH);
      ball.y = clamp(ball.y, MIN_Y + BALL_RADIUS, MAX_Y - BALL_RADIUS);
      return 0;
    }

    const damp = Math.exp(-ROLL_DAMPING * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // Top / bottom walls: bounce.
    if (ball.y < MIN_Y + BALL_RADIUS) {
      ball.y = MIN_Y + BALL_RADIUS;
      ball.vy = Math.abs(ball.vy);
    } else if (ball.y > MAX_Y - BALL_RADIUS) {
      ball.y = MAX_Y - BALL_RADIUS;
      ball.vy = -Math.abs(ball.vy);
    }

    // End walls: through the goal mouth is a goal, otherwise bounce.
    const inMouth = Math.abs(ball.y - CY) < GOAL_MOUTH / 2 - 1;
    if (ball.x < MIN_X) {
      if (inMouth) return registerGoal(1); // into the left goal: Gulls score
      ball.x = MIN_X;
      ball.vx = Math.abs(ball.vx);
    } else if (ball.x > MAX_X) {
      if (inMouth) return registerGoal(0); // into the right goal: Foxes score
      ball.x = MAX_X;
      ball.vx = -Math.abs(ball.vx);
    }

    tryPickup();
    return 0;
  }

  // Let the ball settle into the net while the goal is celebrated.
  function updateBallInGoal(dt) {
    const ball = state.ball;
    const damp = Math.exp(-ROLL_DAMPING * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.x = clamp(ball.x, MIN_X - GOAL_DEPTH, MAX_X + GOAL_DEPTH);
    ball.y = clamp(ball.y, CY - GOAL_MOUTH / 2, CY + GOAL_MOUTH / 2);
  }

  // An opponent touching the carrier for 0.35s steals the ball.
  function updateSteals(dt) {
    const ball = state.ball;
    const owner = ball.owner;
    if (!owner) return;
    for (const p of state.players) {
      if (p.team === owner.team) {
        if (p !== owner) p.pressT = 0;
        continue;
      }
      if (dist(p.x, p.y, owner.x, owner.y) < PLAYER_RADIUS * 2 + 2) {
        p.pressT += dt;
        if (p.pressT >= STEAL_TIME) {
          ball.owner = p;
          ball.lastOwner = p;
          ball.vx = 0;
          ball.vy = 0;
          p.pressT = 0;
          break;
        }
      } else {
        p.pressT = Math.max(0, p.pressT - dt);
      }
    }
  }

  // ---- Main step -------------------------------------------------------------

  function step(dt, input) {
    if (typeof dt !== 'number' || !(dt > 0)) dt = STEP;
    if (dt > 0.25) dt = 0.25; // clamp huge frames so nothing tunnels
    const inp = input || {};

    if (state.phase === 'goal') {
      state.goalT -= dt;
      updateBallInGoal(dt);
      if (state.goalT <= 0) {
        kickoff(lastGoalTeam);
        return EVENT_KICKOFF;
      }
      return 0;
    }
    if (state.phase !== 'play') return 0;

    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = 'over';
      state.winner = state.score[0] === state.score[1]
        ? 'draw'
        : (state.score[0] > state.score[1] ? 0 : 1);
      state.message = state.winner === 'draw'
        ? 'Full time — a draw!'
        : `Full time — ${TEAM_NAMES[state.winner]} win!`;
      state.ball.owner = null;
      return EVENT_OVER;
    }

    let events = 0;
    handleInput(dt, inp);
    updateAI();
    integratePlayers(dt);
    separatePlayers();
    events |= updateBall(dt);
    updateSteals(dt);
    return events;
  }

  return { state, reset, step, kickoff };
}
