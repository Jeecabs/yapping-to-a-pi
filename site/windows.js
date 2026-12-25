// The windows. Each one's open while you're at its place, and shut otherwise.

import { $$, clamp, defined, reduceMotion } from "./listen.js";

export class Windows {
  /** `onOpen` gets each window as it opens. */
  constructor({ onOpen }) {
    this.onOpen = onOpen;
    this.list = $$("[data-open]").map((element) => {
      const [from, to] = defined(element.dataset.open, "when to open").split(" ").map(Number);
      return { element, from, to, isOpen: false };
    });
    addEventListener("focusin", ({ target }) => this.goTo(target));
  }

  /** `t` is how far down the page it is, in places. */
  step(t) {
    for (const win of this.list) {
      const isOpen = t >= win.from && t < win.to;
      if (isOpen === win.isOpen) continue;
      win.isOpen = isOpen;
      win.element.classList.toggle("is-open", isOpen);
      if (isOpen) this.onOpen(win.element);
    }
  }

  /** Tabbing into a window that's further on takes you there. */
  goTo(target) {
    const win = this.list.find(({ element }) => element.contains(target));
    if (!win || win.isOpen) return;
    const section = defined(target.closest("[data-beat]"), "a place for every window");
    const { top, height } = section.getBoundingClientRect();
    scrollTo({ top: top + scrollY + (height - innerHeight) * 0.6, behavior: reduceMotion ? "instant" : "smooth" });
  }
}

/**
 * Lets something be dragged about by its handle, a dot at a time. It can't leave
 * the screen, or go behind the `ceiling`. Call what it gives you if the thing's
 * been put somewhere else, to make sure it's still all there.
 */
export function letDrag({ handle, element, ceiling, dotSize }) {
  const at = { x: 0, y: 0 };
  let from = null;
  const put = ({ x, y }) => {
    const { offsetLeft: left, offsetTop: top, offsetWidth: wide, offsetHeight: tall } = element;
    at.x = clamp(x, -left, innerWidth - left - wide);
    at.y = clamp(y, ceiling.offsetHeight - top, innerHeight - top - tall);
    const dot = dotSize();
    element.style.translate = [at.x, at.y].map((way) => `${Math.round(way / dot) * dot}px`).join(" ");
  };
  handle.addEventListener("pointerdown", (event) => {
    handle.setPointerCapture(event.pointerId);
    from = { x: event.clientX - at.x, y: event.clientY - at.y };
  });
  handle.addEventListener("pointermove", (event) => { if (from) put({ x: event.clientX - from.x, y: event.clientY - from.y }); });
  for (const name of ["pointerup", "pointercancel"]) handle.addEventListener(name, () => { from = null; });
  const keep = () => put(at);
  addEventListener("resize", keep);
  return keep;
}
