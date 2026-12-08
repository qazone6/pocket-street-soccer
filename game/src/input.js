// Pocket Street Soccer — keyboard + mouse input.
// Movement keys are held state; action keys are one-shot flags that
// takeActions() consumes. Clicks are reported in 1280x720 pitch
// coordinates using the letterbox mapping from render.js.

import { PITCH } from './config.js';
import { pitchScale } from './render.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_SHOOT = 8;
export const ACTION_SWITCH = 16;
export const ACTION_MUTE = 32;

const MOVE_KEYS = {
  KeyW: { x: 0, y: -1 },
  ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

const ACTION_KEYS = {
  Space: ACTION_PASS | ACTION_CONFIRM,
  KeyJ: ACTION_SHOOT,
  Enter: ACTION_SHOOT | ACTION_CONFIRM,
  KeyQ: ACTION_SWITCH,
  Tab: ACTION_SWITCH,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyM: ACTION_MUTE,
};

const HANDLED_KEYS = new Set([
  ...Object.keys(MOVE_KEYS),
  ...Object.keys(ACTION_KEYS),
  'ShiftLeft',
  'ShiftRight',
]);

export function createInput(canvas) {
  const held = new Set();
  let queuedActions = 0;
  let lastClick = null;

  function toPitchCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const info = pitchScale(rect.width, rect.height);
    let scale;
    let offsetX;
    let offsetY;
    if (typeof info === 'number') {
      // pitchScale returned just the scale; the pitch is centered.
      scale = info;
      offsetX = (rect.width - PITCH.width * scale) / 2;
      offsetY = (rect.height - PITCH.height * scale) / 2;
    } else {
      scale = info.scale;
      offsetX = info.offsetX ?? 0;
      offsetY = info.offsetY ?? 0;
    }
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  // Sum the directions of every movement key currently held.
  function sumHeldDirections() {
    let x = 0;
    let y = 0;
    for (const code of held) {
      const dir = MOVE_KEYS[code];
      if (!dir) continue;
      x += dir.x;
      y += dir.y;
    }
    return { x, y };
  }

  function onKeyDown(event) {
    if (!HANDLED_KEYS.has(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    const action = ACTION_KEYS[event.code];
    if (action) queuedActions |= action;
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onBlur() {
    held.clear();
  }

  function onPointerDown(event) {
    queuedActions |= ACTION_CONFIRM;
    lastClick = toPitchCoords(event.clientX, event.clientY);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);

  function move() {
    const { x, y } = sumHeldDirections();
    if (x === 0 && y === 0) return { x: 0, y: 0 };
    const len = Math.hypot(x, y);
    return { x: x / len, y: y / len };
  }

  function sprint() {
    return held.has('ShiftLeft') || held.has('ShiftRight');
  }

  function takeActions() {
    const actions = queuedActions;
    queuedActions = 0;
    return actions;
  }

  function takeClick() {
    const click = lastClick;
    lastClick = null;
    return click;
  }

  return { move, sprint, takeActions, takeClick };
}
