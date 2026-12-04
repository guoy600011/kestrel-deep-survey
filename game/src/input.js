// Kestrel — Deep Survey: keyboard and mouse.
// Keys are read every frame; one-shot actions (jump, dock, confirm, pause,
// mute) are queued and handed out once, so a held key never double-fires.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_JUMP = 4;
export const ACTION_DOCK = 8;
export const ACTION_MUTE = 16;
export const ACTION_UNDOCK = 32;

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ShiftLeft: 'cruise',
  ShiftRight: 'cruise',
  KeyE: 'scan',
};

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let mouse = { x: 0, y: 0, inside: false };
  let clicked = null;
  let shopKey = null;

  function toLocal(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    const name = KEYMAP[event.code];
    if (name) {
      held.add(name);
      event.preventDefault();
    }
    if (event.code === 'Space' || event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    }
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyJ') actions |= ACTION_JUMP;
    if (event.code === 'KeyF') actions |= ACTION_DOCK;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (event.code === 'KeyU') actions |= ACTION_UNDOCK;
    if (/^Digit[1-8]$/.test(event.code)) shopKey = Number(event.code.slice(5));
  }

  function onKeyUp(event) {
    const name = KEYMAP[event.code];
    if (name) held.delete(name);
  }

  function onMouseMove(event) {
    mouse = { ...toLocal(event), inside: true };
  }

  function onMouseLeave() {
    mouse.inside = false;
  }

  function onClick(event) {
    clicked = toLocal(event);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('click', onClick);

  return {
    /** -1 left, 0 none, 1 right, from held keys. */
    turn() {
      return (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    },
    thrust() {
      return held.has('up') ? 1 : 0;
    },
    brake() {
      return held.has('down') ? 1 : 0;
    },
    cruise() {
      return held.has('cruise') ? 1 : 0;
    },
    scan() {
      return held.has('scan') ? 1 : 0;
    },
    mouse() {
      return mouse;
    },
    takeClick() {
      const c = clicked;
      clicked = null;
      return c;
    },
    takeShopKey() {
      const k = shopKey;
      shopKey = null;
      return k;
    },
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
  };
}
