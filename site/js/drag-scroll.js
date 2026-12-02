const DRAG_THRESHOLD = 5;
const FRAME_MS = 1000 / 60;
const FOLLOW = 0.4;
const FRICTION = 0.92;
const EDGE_DRAG = 0.6;
const SETTLE = 0.18;
const STRETCH = 0.55;
const MAX_SPEED = 3;
const MIN_SPEED = 0.01;
const RELEASE_IDLE_MS = 80;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// rubber band offset for an overscroll of distance px in a box of size px
function rubberBand(distance, size) {
  return Math.sign(distance) * (1 - 1 / ((Math.abs(distance) * STRETCH) / size + 1)) * size;
}

// fraction of the remaining distance covered this frame for a per frame rate
function ease(rate, frames) {
  return 1 - Math.pow(1 - rate, frames);
}

// lets a horizontal scroller be dragged with the mouse, with smoothing, inertia and elastic edges
export function enableDragScroll(scroller, row) {
  let pointerId = null;
  let startX = 0;
  let startPos = 0;
  let target = 0;
  let pos = 0;
  let velocity = 0;
  let lastX = 0;
  let lastMove = 0;
  let lastFrame = 0;
  let raf = 0;
  let moved = false;

  const maxScroll = () => Math.max(scroller.scrollWidth - scroller.clientWidth, 0);

  const render = () => {
    const edge = Math.min(Math.max(pos, 0), maxScroll());
    scroller.scrollLeft = edge;
    const over = pos - edge;
    row.style.transform = Math.abs(over) > 0.1 ? `translateX(${-rubberBand(over, scroller.clientWidth)}px)` : '';
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    row.style.transform = '';
    scroller.style.scrollBehavior = '';
  };

  const frame = (now) => {
    const frames = Math.min(now - lastFrame, 50) / FRAME_MS;
    lastFrame = now;
    const edge = Math.min(Math.max(pos, 0), maxScroll());
    if (pointerId !== null) {
      pos += (target - pos) * (REDUCED_MOTION ? 1 : ease(FOLLOW, frames));
    } else {
      pos += velocity * FRAME_MS * frames;
      velocity *= Math.pow(pos === edge ? FRICTION : FRICTION * EDGE_DRAG, frames);
      const bounded = Math.min(Math.max(pos, 0), maxScroll());
      if (pos !== bounded) {
        pos += (bounded - pos) * ease(SETTLE, frames);
      }
      if (Math.abs(velocity) < MIN_SPEED && Math.abs(pos - bounded) < 0.5) {
        pos = bounded;
        render();
        stop();
        return;
      }
    }
    render();
    raf = requestAnimationFrame(frame);
  };

  const start = () => {
    if (!raf) {
      scroller.style.scrollBehavior = 'auto';
      lastFrame = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  scroller.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) {
      return;
    }
    stop();
    pointerId = e.pointerId;
    pos = scroller.scrollLeft;
    startPos = pos;
    target = pos;
    startX = e.clientX;
    lastX = e.clientX;
    lastMove = performance.now();
    velocity = 0;
    moved = false;
  });

  scroller.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) {
      return;
    }
    if (!moved && Math.abs(e.clientX - startX) > DRAG_THRESHOLD) {
      moved = true;
      scroller.classList.add('dragging');
      scroller.setPointerCapture(pointerId);
      start();
    }
    if (!moved) {
      return;
    }
    const now = performance.now();
    const dt = Math.max(now - lastMove, 1);
    const instant = -(e.clientX - lastX) / dt;
    velocity = 0.7 * instant + 0.3 * velocity;
    lastX = e.clientX;
    lastMove = now;
    target = startPos - (e.clientX - startX);
  });

  const release = (e) => {
    if (e.pointerId !== pointerId) {
      return;
    }
    pointerId = null;
    scroller.classList.remove('dragging');
    if (!moved) {
      return;
    }
    const idle = performance.now() - lastMove > RELEASE_IDLE_MS;
    velocity = idle || REDUCED_MOTION ? 0 : Math.max(Math.min(velocity, MAX_SPEED), -MAX_SPEED);
    start();
  };
  scroller.addEventListener('pointerup', release);
  scroller.addEventListener('pointercancel', release);

  scroller.addEventListener('click', (e) => {
    if (moved) {
      e.preventDefault();
      e.stopPropagation();
      moved = false;
    }
  }, true);
  scroller.addEventListener('dragstart', (e) => e.preventDefault());

  return { stop };
}
