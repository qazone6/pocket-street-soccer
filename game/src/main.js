import { STEP, MATCH_SECONDS, STORAGE_KEY } from './config.js';
import { createRandom } from './random.js';
import { createMatch, EVENT_GOAL, EVENT_OVER, EVENT_KICKOFF } from './match.js';
import {
  createInput,
  ACTION_CONFIRM,
  ACTION_PAUSE,
  ACTION_PASS,
  ACTION_SHOOT,
  ACTION_SWITCH,
  ACTION_MUTE,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_OVER } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

function announce(message) {
  if (statusEl) statusEl.textContent = message;
}

function parseParams() {
  const params = new URLSearchParams(window.location.search);
  const seedRaw = params.get('seed');
  const seed = seedRaw === null || seedRaw === '' ? (Math.random() * 0x7fffffff) | 0 : Number(seedRaw);
  return { seed: Number.isFinite(seed) ? seed : 0, shot: params.get('shot') };
}

function loadResults() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed.played === 'number' && typeof parsed.won === 'number') return parsed;
  } catch (_err) {
    // Storage unavailable or corrupt; start fresh.
  }
  return { played: 0, won: 0 };
}

function persistResults(homeWon) {
  try {
    const results = loadResults();
    results.played += 1;
    if (homeWon) results.won += 1;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
  } catch (_err) {
    // Storage unavailable; results are best-effort only.
  }
}

function toggleMute(audio) {
  if (typeof audio.toggleMute === 'function') {
    audio.toggleMute();
  } else if (typeof audio.setMuted === 'function') {
    audio.setMuted(!audio.muted);
  } else {
    audio.muted = !audio.muted;
  }
  announce(audio.muted ? 'Sound muted.' : 'Sound on.');
}

function playerOwnsBall(match, player) {
  if (!player) return false;
  if (player.hasBall) return true;
  const ball = match.state.ball;
  if (!ball) return false;
  return ball.owner === player || ball.owner === match.state.controlled;
}

// Turn a pitch-point click into shoot-or-switch intent.
function resolveClickAim(match, click) {
  const controlled = match.state.controlled;
  if (playerOwnsBall(match, controlled)) return { shoot: true, switchPlayer: false, aim: click };
  return { shoot: false, switchPlayer: true, aim: click };
}

function main() {
  const { seed, shot } = parseParams();
  const random = createRandom(seed);
  const match = createMatch(random);
  const renderer = createRenderer(canvas);
  const input = createInput(canvas);
  const audio = createAudio();

  let screen = SCREEN_TITLE;
  let lastTime = 0;
  let accumulator = 0;

  function setScreen(next, message) {
    screen = next;
    if (message) announce(message);
  }

  function startMatch() {
    if (typeof match.reset === 'function') match.reset();
    else if (typeof match.kickoff === 'function') match.kickoff();
    setScreen(SCREEN_PLAY, 'Kick-off! Ember Foxes versus the visitors.');
  }

  function handleEvents(events) {
    for (const event of events || []) {
      if (event.type === EVENT_GOAL) {
        audio.cheer();
        audio.whistle('goal');
        announce(event.message || 'Goal!');
      } else if (event.type === EVENT_OVER) {
        audio.whistle('end');
        const winner = typeof event.winner !== 'undefined' ? event.winner : match.state.winner;
        persistResults(winner === 0);
        setScreen(SCREEN_OVER, event.message || 'Full time.');
      } else if (event.type === EVENT_KICKOFF) {
        audio.whistle('start');
        announce(event.message || 'Kick-off!');
      }
    }
  }

  // Screenshot staging mode: paint the staged scene, then stop.
  if (shot) {
    const staged = stageShot(shot, match);
    screen = staged.screen;
    renderer.draw(match.state, screen);
    renderer.draw(match.state, screen);
    window.__shotReady = true;
    return;
  }

  function stepPlay(actions, click) {
    const clickAim = click ? resolveClickAim(match, click) : null;
    const snapshot = {
      move: input.move(),
      pass: Boolean(actions & ACTION_PASS),
      shoot: Boolean(actions & ACTION_SHOOT) || Boolean(clickAim && clickAim.shoot),
      switchPlayer: Boolean(actions & ACTION_SWITCH) || Boolean(clickAim && clickAim.switchPlayer),
      sprint: input.sprint(),
      aim: clickAim ? clickAim.aim : null,
    };
    // Fixed-step catch-up, capped at 0.25s of simulation per frame.
    // One-shot actions (pass/shoot/switch) fire only on the first substep.
    const events = [];
    let first = true;
    while (accumulator >= STEP) {
      const sub = first
        ? snapshot
        : { move: snapshot.move, pass: false, shoot: false, switchPlayer: false, sprint: snapshot.sprint, aim: snapshot.aim };
      const stepEvents = match.step(sub);
      if (stepEvents & EVENT_GOAL) events.push({ type: EVENT_GOAL, message: match.state.message });
      if (stepEvents & EVENT_OVER) events.push({ type: EVENT_OVER, message: match.state.message, winner: match.state.winner });
      if (stepEvents & EVENT_KICKOFF) events.push({ type: EVENT_KICKOFF, message: match.state.message });
      accumulator -= STEP;
      first = false;
    }
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - lastTime) / 1000 || 0, 0.25);
    lastTime = now;
    accumulator += dt;

    const actions = input.takeActions();
    if (actions & ACTION_MUTE) toggleMute(audio);

    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) startMatch();
    } else if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_PAUSE) setScreen(SCREEN_PLAY, 'Resumed.');
      else if (actions & ACTION_CONFIRM) setScreen(SCREEN_PLAY, 'Resumed.');
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        setScreen(SCREEN_PAUSED, 'Paused. Press P or Enter to resume.');
        accumulator = 0;
      } else {
        stepPlay(actions, input.takeClick());
      }
    }

    renderer.draw(match.state, screen);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      setScreen(SCREEN_PAUSED, 'Paused. Press P or Enter to resume.');
      accumulator = 0;
    }
  });

  announce('Pocket Street Soccer. Press Enter to kick off.');
  requestAnimationFrame((now) => {
    lastTime = now;
    requestAnimationFrame(frame);
  });
}

main();
