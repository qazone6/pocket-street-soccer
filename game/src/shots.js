import { MATCH_SECONDS, PITCH } from './config.js';

const FORWARD_ROLES = ['FW', 'FWD', 'ST', 'CF', 'forward'];

function findPlayer(match, team, roles) {
  const players = (match.state && match.state.players) || [];
  if (roles) {
    const found = players.find(
      (p) => p.team === team && roles.includes(p.role),
    );
    if (found) return found;
  }
  return players.find((p) => p.team === team) || null;
}

function placePlayer(player, x, y) {
  if (!player) return;
  player.x = x;
  player.y = y;
  if ('vx' in player) player.vx = 0;
  if ('vy' in player) player.vy = 0;
  // hasBall is a live getter on the match's players (ball.owner === player),
  // so never assign it here.
}

function placeBall(match, x, y, owner) {
  const state = match.state;
  const ball = state.ball || (state.ball = {});
  ball.x = x;
  ball.y = y;
  if ('vx' in ball) ball.vx = 0;
  if ('vy' in ball) ball.vy = 0;
  ball.owner = owner === undefined ? null : owner;
  return ball;
}

function giveBall(match, player) {
  const state = match.state;
  placeBall(match, player.x, player.y, player);
  const players = state.players || [];
  for (const p of players) {
    // The renderer marks the controlled player with p.controlled.
    p.controlled = p === player;
  }
  state.controlled = player;
  if (typeof state.controlled === 'number') {
    const index = players.indexOf(player);
    if (index >= 0) state.controlled = index;
  }
}

function setScore(match, home, away) {
  match.state.score = [home, away];
}

function spreadAttack(match) {
  // Home (team 0) pushes up toward the away goal on the right;
  // away (team 1) drops back to defend.
  const home = (match.state.players || []).filter((p) => p.team === 0);
  const away = (match.state.players || []).filter((p) => p.team === 1);
  const homeXs = [0.08, 0.3, 0.45, 0.55, 0.62, 0.78];
  const awayXs = [0.92, 0.7, 0.6, 0.52, 0.45, 0.35];
  home.forEach((p, i) => {
    const x = PITCH.width * (homeXs[i] !== undefined ? homeXs[i] : 0.5);
    const y = PITCH.height * (0.2 + 0.12 * (i % 4));
    placePlayer(p, x, y);
  });
  away.forEach((p, i) => {
    const x = PITCH.width * (awayXs[i] !== undefined ? awayXs[i] : 0.5);
    const y = PITCH.height * (0.2 + 0.12 * ((i + 1) % 4));
    placePlayer(p, x, y);
  });
}

function stageStart(match) {
  if (typeof match.kickoff === 'function') match.kickoff();
  else if (typeof match.reset === 'function') match.reset();
  match.state.phase = 'play';
  setScore(match, 0, 0);
  match.state.clock = MATCH_SECONDS;
  match.state.message = '';
  return { screen: 'play' };
}

function stageAttack(match) {
  stageStart(match);
  const fw = findPlayer(match, 0, FORWARD_ROLES);
  spreadAttack(match);
  if (fw) {
    placePlayer(fw, PITCH.width * 0.78, PITCH.height * 0.5);
    giveBall(match, fw);
  }
  match.state.clock = 73;
  return { screen: 'play' };
}

function stageGoal(match) {
  stageStart(match);
  const fw = findPlayer(match, 0, FORWARD_ROLES);
  match.state.phase = 'goal';
  setScore(match, 1, 0);
  // The renderer resolves the scorer by player name (or 'home'/'away').
  match.state.scorer = fw && fw.name ? fw.name : 'home';
  match.state.message = 'GOAL! Dax scores for the Ember Foxes!';
  match.state.goalT = 2.0;
  match.state.clock = 41;
  // Inside the away goal mouth (right end, centre height).
  // The net spans the last ~26px of the pitch, so sit just inside it.
  placeBall(match, PITCH.width - 32, PITCH.height / 2, null);
  return { screen: 'play' };
}

function stageEnd(match) {
  stageStart(match);
  match.state.phase = 'over';
  setScore(match, 2, 1);
  match.state.winner = 0;
  match.state.clock = 0;
  match.state.message = 'Full time! Ember Foxes win 2-1!';
  return { screen: 'over' };
}

export function stageShot(name, match) {
  switch (name) {
    case 'attack':
      return stageAttack(match);
    case 'goal':
      return stageGoal(match);
    case 'end':
      return stageEnd(match);
    case 'start':
    default:
      return stageStart(match);
  }
}
