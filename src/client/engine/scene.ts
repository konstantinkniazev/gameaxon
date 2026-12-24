import { accruedYield, type MineKindId } from "@/game/rules";
import { CENTER, TOWN, allCells, decorationAt, hasTree, isBuildable } from "@/game/world";
import { Birds, Butterflies, CloudSea, drawCloudShadows, drawFireflies, drawMist, drawTint, drawWater, skyAt, drawPostFX, drawSkyBehind, type Sky } from "./atmosphere";
import type { FX, Light } from "./fx";
import { Folk, type MineSpot } from "./folk";
import { GemFlight } from "./gems";
import { HEX_HALF_H, HEX_ROW, SPRITE_SCALE, WORLD, cellX, cellY, clamp, hexPath, worldToCell } from "./iso";
import { drawMine, mineHeight, type MineVisual } from "./mines";
import { Particles } from "./particles";
import { drawDecoration, drawTownHall, drawTree } from "./props";
import { placeSprite } from "./sprite";
import { GROUND_SCALE, buildRoadNet, drawRoads, paintGround, pathTo, ROOT, type Ground } from "./terrain";

export type SceneEvents = {
  onMineClick?: (id: string | null) => void;
  onTileClick?: (gx: number, gy: number) => void;
  onHover?: (info: { gx: number; gy: number } | null) => void;
};

export type SceneOptions = {
  /** Cycle through day and night. When false the scene stays in warm daylight. */
  dayNight: boolean;
  /** Hide HUD-style overlays (badges, selection) – used by the menu backdrop. */
  decorative: boolean;
};

type Floater = { x: number; y: number; text: string; life: number; color: string };
type Draw = { depth: number; fn: () => void };

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.4;

export class Scene {
  private ctx: CanvasRenderingContext2D;
  private ground: Ground;
  private net = buildRoadNet();
  private folk = new Folk(this.net, ROOT);
  private birds = new Birds();
  private butterflies = new Butterflies();
  private sea = new CloudSea();
  private gemsFlying = new GemFlight();
  private beams: { x: number; y: number; seed: number }[] = [];
  /** Screen position (CSS px, canvas-relative) that diamonds fly to – the balance chip. */
  private balanceAnchor: (() => { x: number; y: number } | null) | null = null;
  private particles = new Particles();
  private raf = 0;
  private last = 0;
  private t = 0;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private lights: Light[] = [];
  private timers = new Map<string, number>();
  private floaters: Floater[] = [];
  private fpsAvg = 16;
  private slowFor = 0;
  private quality: 0 | 1 = 1;

  private mines: MineVisual[] = [];
  private ghost: { kind: MineKindId; gx: number; gy: number; ok: boolean } | null = null;
  private selectedId: string | null = null;
  private placeMode = false;
  private hover: { gx: number; gy: number } | null = null;
  private roadTiles = new Set<number>();
  private staticItems: { depth: number; kind: "tree" | "deco"; gx: number; gy: number; deco?: "flowers" | "rock" | "grass" }[] = [];
  private zoomPulse = 0;

  private cam = { x: 0, y: 0, zoom: 1 };
  /** Screen area covered by UI panels; the "centre" of the view is the free area that is left. */
  private inset = { r: 0, b: 0 };
  private insetGoal = { r: 0, b: 0 };
  private goal: { x: number; y: number; zoom: number } | null = null;
  private clockOffset = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { sx: number; sy: number; cx: number; cy: number; moved: boolean } | null = null;
  private pinch: { dist: number; zoom: number } | null = null;
  private cleanup: (() => void)[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private events: SceneEvents,
    private opts: SceneOptions,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
    this.ground = paintGround();
    for (const [gx, gy] of allCells()) {
      const depth = cellY(gx, gy) + cellX(gx, gy) * 0.0001;
      if (hasTree(gx, gy)) this.staticItems.push({ depth, kind: "tree", gx, gy });
      else {
        const deco = decorationAt(gx, gy);
        if (deco) this.staticItems.push({ depth, kind: "deco", gx, gy, deco });
      }
    }
    this.staticItems.sort((a, b) => a.depth - b.depth);
    this.resize();
    this.focus(ROOT.gx, ROOT.gy - 1, 1);
    this.bind();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* --------------------------------- public -------------------------------- */

  setOptions(opts: Partial<SceneOptions>) {
    this.opts = { ...this.opts, ...opts };
  }

  setClock(serverNow: number) {
    this.clockOffset = serverNow - Date.now();
  }

  now() {
    return Date.now() + this.clockOffset;
  }

  setMines(list: MineVisual[]) {
    this.mines = list;
    const tiles = new Set<number>();
    for (const m of list) for (const k of pathTo(this.net, m.gx, m.gy)) tiles.add(k);
    this.roadTiles = tiles;
    const spots: MineSpot[] = list.map((m) => ({ id: m.id, gx: m.gx, gy: m.gy, working: m.endMs != null && this.now() < m.endMs }));
    this.folk.setMines(spots);
  }

  setSelected(id: string | null) {
    this.selectedId = id;
  }

  setPlaceMode(on: boolean) {
    this.placeMode = on;
    if (!on) this.ghost = null;
  }

  setGhost(g: { kind: MineKindId; gx: number; gy: number } | null) {
    this.ghost = g ? { ...g, ok: true } : null;
  }

  /** Centre the view on a tile. Pass `smooth` to glide there instead of jumping. */
  focus(gx: number, gy: number, zoom?: number, smooth = false) {
    const x = cellX(gx, gy);
    const y = cellY(gx, gy);
    const z = clamp(zoom ?? this.cam.zoom, MIN_ZOOM, MAX_ZOOM);
    if (smooth) {
      this.goal = { x, y, zoom: z };
      return;
    }
    this.goal = null;
    this.cam.x = x;
    this.cam.y = y;
    this.cam.zoom = z;
    this.clampCamera();
  }

  /** Tell the scene how much of the screen the UI covers, so focused things stay visible. */
  setInset(right: number, bottom: number) {
    this.insetGoal = { r: right, b: bottom };
  }

  private cxp() {
    return (this.w - this.inset.r) / 2;
  }

  private cyp() {
    return (this.h - this.inset.b) / 2;
  }

  /** Zoom around the centre of the visible area (used by the + / − buttons). */
  zoomBy(factor: number) {
    // Any running glide would pull the zoom back to its own goal, so a manual zoom cancels it.
    this.goal = null;
    this.cam.zoom = clamp(this.cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.clampCamera();
  }

  /** Where flying diamonds should land, in canvas-relative CSS pixels. */
  setBalanceAnchor(fn: (() => { x: number; y: number } | null) | null) {
    this.balanceAnchor = fn;
  }

  /** World position -> canvas-relative CSS pixels. */
  worldToScreen(wx: number, wy: number) {
    return { x: (wx - this.cam.x) * this.cam.zoom + this.cxp(), y: (wy - this.cam.y) * this.cam.zoom + this.cyp() };
  }

  /**
   * Diamonds fly from a mine to the balance chip. `onArrive` is called per gem with its share
   * of `total`; returns false when there is nowhere to fly (caller should then credit at once).
   */
  flyGems(mineId: string, total: number, onArrive: (share: number) => void): boolean {
    const m = this.mines.find((v) => v.id === mineId);
    const to = this.balanceAnchor?.();
    if (!m || !to) return false;
    const from = this.worldToScreen(cellX(m.gx, m.gy), cellY(m.gx, m.gy) - mineHeight(m.kind, m.tier) * SPRITE_SCALE * 0.6);
    this.gemsFlying.launchWith(from, to, total, onArrive);
    return true;
  }

  /** A burst of gems and a floating label above a mine. */
  celebrate(mineId: string, text: string) {
    const m = this.mines.find((v) => v.id === mineId);
    if (!m) return;
    const x = cellX(m.gx, m.gy);
    const y = cellY(m.gx, m.gy) - mineHeight(m.kind, m.tier) * SPRITE_SCALE * 0.7;
    this.floaters.push({ x, y, text, life: 0, color: "#7ff0ff" });
    for (let i = 0; i < 16; i++) {
      this.particles.add({
        kind: "coin",
        x: x + (Math.random() - 0.5) * 30,
        y: y + 20,
        vx: (Math.random() - 0.5) * 70,
        vy: -50 - Math.random() * 70,
        life: 0,
        max: 1.1 + Math.random() * 0.6,
        size: 4 + Math.random() * 3,
        color: i % 3 ? "#7ff0ff" : "#ffe27a",
      });
    }
  }

  /** Little dust cloud + hammering when something is built or upgraded. */
  puff(gx: number, gy: number) {
    const x = cellX(gx, gy);
    const y = cellY(gx, gy);
    for (let i = 0; i < 14; i++) {
      this.particles.add({
        kind: "dust",
        x: x + (Math.random() - 0.5) * 40,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 50,
        vy: -30 - Math.random() * 30,
        life: 0,
        max: 0.9 + Math.random() * 0.5,
        size: 5 + Math.random() * 4,
        color: "#d9c9a0",
      });
    }
  }

  /** Jump the animation clock (used by visual checks to see night, dusk, etc.). */
  debugTime(seconds: number) {
    this.t = seconds;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    for (const fn of this.cleanup) fn();
  }

  /* --------------------------------- camera -------------------------------- */

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, this.quality === 1 ? 2 : 1.25);
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    const cw = Math.floor(this.w * this.dpr);
    const ch = Math.floor(this.h * this.dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    this.clampCamera();
  }

  private clampCamera() {
    const halfW = this.w / 2 / this.cam.zoom;
    const halfH = this.h / 2 / this.cam.zoom;
    const margin = 220;
    const minX = WORLD.minX - margin + Math.min(halfW, (WORLD.maxX - WORLD.minX) / 2);
    const maxX = WORLD.maxX + margin - Math.min(halfW, (WORLD.maxX - WORLD.minX) / 2);
    const minY = WORLD.minY - margin + Math.min(halfH, (WORLD.maxY - WORLD.minY) / 2);
    const maxY = WORLD.maxY + margin - Math.min(halfH, (WORLD.maxY - WORLD.minY) / 2);
    this.cam.x = clamp(this.cam.x, Math.min(minX, maxX), Math.max(minX, maxX));
    this.cam.y = clamp(this.cam.y, Math.min(minY, maxY), Math.max(minY, maxY));
  }

  private toWorld(px: number, py: number) {
    return { x: (px - this.cxp()) / this.cam.zoom + this.cam.x, y: (py - this.cyp()) / this.cam.zoom + this.cam.y };
  }

  /* --------------------------------- input --------------------------------- */

  private bind() {
    const c = this.canvas;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      this.goal = null;
      const p = local(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 1) this.drag = { sx: p.x, sy: p.y, cx: this.cam.x, cy: this.cam.y, moved: false };
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.cam.zoom };
        if (this.drag) this.drag.moved = true;
      }
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
      if (this.pinch && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.cam.zoom = clamp((this.pinch.zoom * d) / this.pinch.dist, MIN_ZOOM, MAX_ZOOM);
        this.clampCamera();
        return;
      }
      if (this.drag && this.pointers.size === 1) {
        const dx = p.x - this.drag.sx;
        const dy = p.y - this.drag.sy;
        if (!this.drag.moved && Math.hypot(dx, dy) > 6) this.drag.moved = true;
        if (this.drag.moved) {
          this.cam.x = this.drag.cx - dx / this.cam.zoom;
          this.cam.y = this.drag.cy - dy / this.cam.zoom;
          this.clampCamera();
          c.style.cursor = "grabbing";
        }
      }
      if (!this.drag?.moved) this.updateHover(p.x, p.y);
    };
    const up = (e: PointerEvent) => {
      const p = local(e);
      const wasDrag = this.drag;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        this.drag = null;
        c.style.cursor = this.placeMode ? "crosshair" : "default";
        if (wasDrag && !wasDrag.moved) this.click(p.x, p.y);
      }
    };
    const leave = () => {
      this.hover = null;
      this.events.onHover?.(null);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.goal = null;
      const p = local(e);
      const before = this.toWorld(p.x, p.y);
      this.cam.zoom = clamp(this.cam.zoom * Math.exp(-e.deltaY * 0.0012), MIN_ZOOM, MAX_ZOOM);
      const after = this.toWorld(p.x, p.y);
      this.cam.x += before.x - after.x;
      this.cam.y += before.y - after.y;
      this.clampCamera();
    };
    const noGesture = (e: Event) => e.preventDefault();
    c.addEventListener("gesturestart", noGesture);
    c.addEventListener("gesturechange", noGesture);
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("pointerleave", leave);
    c.addEventListener("wheel", wheel, { passive: false });
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(c);
    this.cleanup.push(() => {
      c.removeEventListener("gesturestart", noGesture);
      c.removeEventListener("gesturechange", noGesture);
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
      c.removeEventListener("pointerleave", leave);
      c.removeEventListener("wheel", wheel);
      ro.disconnect();
    });
  }

  private tileAtScreen(px: number, py: number) {
    const w = this.toWorld(px, py);
    const c = worldToCell(w.x, w.y);
    return { gx: c.gx, gy: c.gy, wx: w.x, wy: w.y };
  }

  private mineAtScreen(px: number, py: number): MineVisual | null {
    const { wx, wy, gx, gy } = this.tileAtScreen(px, py);
    let best: MineVisual | null = null;
    let bestDepth = -Infinity;
    for (const m of this.mines) {
      const ax = cellX(m.gx, m.gy);
      const ay = cellY(m.gx, m.gy);
      const hit = (Math.abs(wx - ax) < 40 && wy > ay - mineHeight(m.kind, m.tier) * SPRITE_SCALE && wy < ay + HEX_HALF_H) || (m.gx === gx && m.gy === gy);
      if (hit && ay > bestDepth) {
        best = m;
        bestDepth = ay;
      }
    }
    return best;
  }

  private updateHover(px: number, py: number) {
    const { gx, gy } = this.tileAtScreen(px, py);
    this.hover = { gx, gy };
    this.events.onHover?.({ gx, gy });
    if (this.opts.decorative) return;
    if (this.placeMode) {
      this.canvas.style.cursor = "crosshair";
    } else {
      this.canvas.style.cursor = this.mineAtScreen(px, py) ? "pointer" : "default";
    }
  }

  private click(px: number, py: number) {
    if (this.opts.decorative) return;
    const { gx, gy } = this.tileAtScreen(px, py);
    if (this.placeMode) {
      this.events.onTileClick?.(gx, gy);
      return;
    }
    const m = this.mineAtScreen(px, py);
    this.events.onMineClick?.(m ? m.id : null);
  }

  /* ---------------------------------- loop --------------------------------- */

  private frame = (stamp: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = clamp((stamp - this.last) / 1000, 0.001, 0.05);
    this.last = stamp;
    if (document.hidden) return;
    this.t += dt;

    // Adaptive quality: drop effects (and resolution) when the device struggles.
    this.fpsAvg = this.fpsAvg * 0.95 + dt * 1000 * 0.05;
    if (this.quality === 1 && this.fpsAvg > 30) {
      this.slowFor += dt;
      if (this.slowFor > 4) {
        this.quality = 0;
        this.resize();
      }
    } else this.slowFor = Math.max(0, this.slowFor - dt);

    if (this.opts.decorative) {
      // The menu backdrop drifts slowly so the town feels alive behind the card.
      this.cam.x += Math.cos(this.t * 0.11) * 9 * dt;
      this.cam.y += Math.sin(this.t * 0.083) * 4 * dt;
      this.clampCamera();
    }
    const ease = 1 - Math.exp(-dt * 7);
    this.inset.r += (this.insetGoal.r - this.inset.r) * ease;
    this.inset.b += (this.insetGoal.b - this.inset.b) * ease;
    if (this.goal) {
      this.cam.x += (this.goal.x - this.cam.x) * ease;
      this.cam.y += (this.goal.y - this.cam.y) * ease;
      this.cam.zoom += (this.goal.zoom - this.cam.zoom) * ease;
      const px = this.cam.x;
      const py = this.cam.y;
      this.clampCamera();
      const arrived = Math.abs(this.goal.x - this.cam.x) < 0.5 && Math.abs(this.goal.y - this.cam.y) < 0.5 && Math.abs(this.goal.zoom - this.cam.zoom) < 0.004;
      // the clamp can make the goal unreachable: stop gliding when the camera no longer moves
      const stuck = Math.abs(px - this.cam.x) < 0.01 && Math.abs(py - this.cam.y) < 0.01 && Math.abs(this.goal.zoom - this.cam.zoom) < 0.004;
      if (arrived || stuck) this.goal = null;
    }
    this.folk.update(dt);
    this.birds.update(dt, this.w, this.h);
    this.draw(dt);
  };

  private draw(dt: number) {
    const ctx = this.ctx;
    const sky: Sky = skyAt(this.t, this.opts.dayNight);
    const now = this.now();
    this.lights.length = 0;
    this.beams.length = 0;

    const fx: FX = {
      t: this.t,
      dt,
      night: sky.night,
      quality: this.quality,
      particles: this.particles,
      every: (key, seconds, fn) => {
        const left = (this.timers.get(key) ?? Math.random() * seconds) - dt;
        if (left <= 0) {
          fn();
          this.timers.set(key, seconds * (0.6 + Math.random() * 0.8));
        } else this.timers.set(key, left);
      },
      light: (x, y, r, color, a) => {
        if (this.quality === 1) this.lights.push({ x, y, r, color, a });
      },
    };

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const s = this.dpr * this.cam.zoom;
    ctx.setTransform(s, 0, 0, s, (this.cxp() - this.cam.x * this.cam.zoom) * this.dpr, (this.cyp() - this.cam.y * this.cam.zoom) * this.dpr);

    const view = {
      x0: this.cam.x - this.cxp() / this.cam.zoom - 90,
      x1: this.cam.x + (this.w - this.cxp()) / this.cam.zoom + 90,
      y0: this.cam.y - this.cyp() / this.cam.zoom - 140,
      y1: this.cam.y + (this.h - this.cyp()) / this.cam.zoom + 90,
    };
    const visible = (x: number, y: number, up = 120) => x > view.x0 && x < view.x1 && y > view.y0 + 140 - up && y < view.y1;

    // sea of clouds the island floats in (behind everything, drifts very slowly)
    this.sea.draw(ctx, this.t, this.quality);

    // ground
    ctx.drawImage(
      this.ground.canvas,
      WORLD.minX - (this.ground.ox + WORLD.minX),
      WORLD.minY - (this.ground.oy + WORLD.minY),
      this.ground.canvas.width / GROUND_SCALE,
      this.ground.canvas.height / GROUND_SCALE,
    );
    drawWater(ctx, this.t);
    drawRoads(ctx, this.roadTiles);
    if (this.quality === 1) drawCloudShadows(ctx, this.t, sky.night);

    // build-mode overlay under everything
    if (this.placeMode && !this.opts.decorative) this.drawBuildGrid();

    this.particles.update(dt, Math.sin(this.t * 0.37));

    // collect depth-sorted drawables
    const items: Draw[] = [];
    for (const it of this.staticItems) {
      const x = cellX(it.gx, it.gy);
      const y = cellY(it.gx, it.gy);
      if (!visible(x, y, it.kind === "tree" ? 110 : 30)) continue;
      items.push({
        depth: it.depth,
        fn: () =>
          it.kind === "tree"
            ? placeSprite(ctx, fx, it.gx, it.gy, (f) => drawTree(ctx, f, it.gx, it.gy), 1.3)
            : placeSprite(ctx, fx, it.gx, it.gy, (f) => drawDecoration(ctx, f, it.deco as "flowers" | "rock" | "grass", it.gx, it.gy), 1.35),
      });
    }
    // the town hall stands on the centre cell and the ring around it; it is drawn after the cells behind it
    items.push({
      depth: cellY(TOWN.gx, TOWN.gy + 1) + 0.5,
      fn: () => placeSprite(ctx, fx, TOWN.gx, TOWN.gy, (f) => drawTownHall(ctx, f), 1.0),
    });

    for (const m of this.mines) {
      const x = cellX(m.gx, m.gy);
      const y = cellY(m.gx, m.gy);
      if (!visible(x, y, mineHeight(m.kind, m.tier) * SPRITE_SCALE + 40)) continue;
      const working = m.endMs != null && now < m.endMs;
      const v: MineVisual = { ...m, working };
      items.push({ depth: y + 1 + x * 0.0001, fn: () => placeSprite(ctx, fx, m.gx, m.gy, (f) => drawMine(ctx, f, v)) });
      if (working && this.quality === 1) {
        this.beams.push({ x, y: y - mineHeight(m.kind, m.tier) * SPRITE_SCALE * 0.5, seed: m.seed });
        fx.light(x, y - 30, 110, [90, 225, 255], 0.75);
        // a diamond keeps popping out of a working mine, so earning is visible
        fx.every(`earn:${m.id}`, 0.9, () => {
          fx.particles.add({
            kind: "coin",
            x: x + (Math.random() - 0.5) * 26,
            y: y - mineHeight(m.kind, m.tier) * SPRITE_SCALE * 0.45,
            vx: (Math.random() - 0.5) * 8,
            vy: -22 - Math.random() * 10,
            life: 0,
            max: 1.7,
            size: 7,
            color: "#8cefff",
          });
        });
      }
    }
    if (this.ghost && !this.opts.decorative) {
      const g = this.ghost;
      const ok = isBuildable(g.gx, g.gy) && !this.mines.some((m) => m.gx === g.gx && m.gy === g.gy);
      const v: MineVisual = { id: "ghost", kind: g.kind, gx: g.gx, gy: g.gy, tier: 0, working: false, seed: 1, ghost: true };
      items.push({
        depth: 10000,
        fn: () => {
          this.drawTileMark(g.gx, g.gy, ok ? "rgba(120,255,170,.55)" : "rgba(255,110,110,.55)");
          placeSprite(ctx, fx, g.gx, g.gy, (f) => drawMine(ctx, f, v));
        },
      });
    }
    for (const p of this.folk.people) {
      const x = cellX(p.x, p.y);
      const y = cellY(p.x, p.y);
      if (!visible(x, y, 40)) continue;
      items.push({ depth: y + 0.4, fn: () => this.folk.draw(ctx, fx, p) });
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) it.fn();
    if (this.quality === 1) fx.light(cellX(TOWN.gx, TOWN.gy), cellY(TOWN.gx, TOWN.gy) - 40, 190, [255, 214, 130], 0.4);

    // mist along the rim of the island: its edge dissolves into the clouds instead of ending abruptly
    drawMist(ctx, this.t, this.quality);

    this.butterflies.draw(ctx, this.t, sky.night);
    this.particles.draw(ctx);
    if (!this.opts.decorative) this.drawOverlays(now);
    this.drawFloaters(dt);

    // atmosphere: tint the world, then add glows
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    drawTint(ctx, this.canvas.width, this.canvas.height, sky);
    ctx.globalCompositeOperation = "source-over";

    ctx.setTransform(s, 0, 0, s, (this.cxp() - this.cam.x * this.cam.zoom) * this.dpr, (this.cyp() - this.cam.y * this.cam.zoom) * this.dpr);
    ctx.globalCompositeOperation = "lighter";
    const glowK = 0.35 + 0.65 * sky.night;
    for (const l of this.lights) {
      if (!visible(l.x, l.y, 100)) continue;
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      g.addColorStop(0, `rgba(${l.color[0]},${l.color[1]},${l.color[2]},${l.a * glowK * 0.7})`);
      g.addColorStop(1, `rgba(${l.color[0]},${l.color[1]},${l.color[2]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const b of this.beams) {
      if (!visible(b.x, b.y, 320)) continue;
      const pulse = 0.75 + 0.25 * Math.sin(this.t * 3 + b.seed);
      const bg = ctx.createLinearGradient(0, b.y, 0, b.y - 300);
      bg.addColorStop(0, `rgba(120,235,255,${0.36 * pulse})`);
      bg.addColorStop(0.5, `rgba(120,235,255,${0.16 * pulse})`);
      bg.addColorStop(1, "rgba(120,235,255,0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(b.x - 15, b.y);
      ctx.lineTo(b.x + 15, b.y);
      ctx.lineTo(b.x + 6, b.y - 300);
      ctx.lineTo(b.x - 6, b.y - 300);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    if (this.quality === 1) drawFireflies(ctx, this.t, sky.night);

    // sky goes behind everything, in screen space
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    drawSkyBehind(ctx, this.w, this.h, sky, this.t, this.cam.x, this.quality);
    this.birds.draw(ctx, this.t, sky.night);
    drawPostFX(ctx, this.w, this.h, sky, this.t, this.quality);

    // diamonds flying to the balance chip: drawn last, in screen space, never tinted by the night
    if (this.gemsFlying.active) {
      const target = this.balanceAnchor?.() ?? null;
      this.gemsFlying.update(dt, target);
      this.gemsFlying.draw(ctx, target);
    }
  }

  private drawTileMark(gx: number, gy: number, fill: string) {
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    hexPath(ctx, cellX(gx, gy), cellY(gx, gy), 0.96);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.8)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawBuildGrid() {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 3);
    ctx.lineWidth = 1.2;
    for (const [gx, gy] of allCells()) {
      if (!isBuildable(gx, gy) || this.mines.some((m) => m.gx === gx && m.gy === gy)) continue;
      const hov = this.hover && this.hover.gx === gx && this.hover.gy === gy;
      hexPath(ctx, cellX(gx, gy), cellY(gx, gy), 0.9);
      ctx.fillStyle = hov ? "rgba(120,255,170,.5)" : `rgba(255,255,255,${0.1 + pulse * 0.07})`;
      ctx.fill();
      ctx.strokeStyle = hov ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.4)";
      ctx.stroke();
    }
  }

  /** Progress rings, earnings counters, "ready" markers and the selection halo. */
  private drawOverlays(now: number) {
    const ctx = this.ctx;
    for (const m of this.mines) {
      const x = cellX(m.gx, m.gy);
      const y = cellY(m.gx, m.gy);
      const top = y - mineHeight(m.kind, m.tier) * SPRITE_SCALE - 22;
      const working = m.endMs != null && now < m.endMs;
      if (m.id === this.selectedId) {
        const pulse = 0.5 + 0.5 * Math.sin(this.t * 4);
        ctx.strokeStyle = `rgba(255,255,255,${0.7 + pulse * 0.3})`;
        ctx.lineWidth = 3.5;
        hexPath(ctx, x, y, 1.0);
        ctx.stroke();
        ctx.strokeStyle = `rgba(80,210,255,${0.5 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        hexPath(ctx, x, y, 1.1);
        ctx.stroke();
      }
      if (working && m.endMs != null) {
        const total = m.endMs - (m.startMs ?? m.endMs);
        const p = total > 0 ? clamp(1 - (m.endMs - now) / total, 0, 1) : 0;
        const R = 16;
        ctx.fillStyle = "rgba(14,22,40,.82)";
        ctx.beginPath();
        ctx.arc(x, top, R + 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.22)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, top, R - 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "#5ee6ff";
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(x, top, R - 2, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
        ctx.stroke();
        // a tiny diamond in the ring
        ctx.fillStyle = "#c9f7ff";
        ctx.beginPath();
        ctx.moveTo(x, top - 6);
        ctx.lineTo(x + 5, top - 1);
        ctx.lineTo(x, top + 7);
        ctx.lineTo(x - 5, top - 1);
        ctx.closePath();
        ctx.fill();
        // live earnings: what the run has accrued so far
        if (m.run) {
          const earned = accruedYield({ kind: m.kind, amount: m.run.amount, minutes: m.run.minutes, seed: m.run.seed, level: m.run.level }, (now - (m.startMs ?? now)) / 60000);
          const label = `+${earned < 10 ? earned.toFixed(1) : Math.round(earned).toString()}`;
          ctx.font = "bold 13px system-ui, sans-serif";
          const w = ctx.measureText(label).width + 14;
          ctx.fillStyle = "rgba(14,22,40,.86)";
          ctx.beginPath();
          ctx.roundRect(x - w / 2, top + R + 5, w, 19, 10);
          ctx.fill();
          ctx.fillStyle = "#8cefff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, x, top + R + 15);
        }
      } else {
        const bob = Math.sin(this.t * 3 + m.gx) * 3.5;
        ctx.fillStyle = "rgba(255,200,60,.97)";
        ctx.beginPath();
        ctx.arc(x, top + bob, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff6cf";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = "#5a3b00";
        ctx.font = "bold 20px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", x, top + bob + 1);
      }
      if ((m.level ?? 0) > 0) {
        const label = `${m.level}`;
        // a small level badge on the shoulder of the ring
        const bx = x + 15;
        const by = top - 14;
        ctx.fillStyle = "#ffcf3f";
        ctx.beginPath();
        ctx.arc(bx, by, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(14,22,40,.9)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#3b2700";
        ctx.font = "bold 13px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, bx, by + 0.5);
      }
    }
    ctx.textBaseline = "alphabetic";
  }

  private drawFloaters(dt: number) {
    const ctx = this.ctx;
    for (const f of this.floaters) {
      f.life += dt;
      const k = f.life / 2.2;
      ctx.globalAlpha = clamp(1 - k * k, 0, 1);
      ctx.font = "bold 26px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(10,25,45,.85)";
      ctx.strokeText(f.text, f.x, f.y - k * 46);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - k * 46);
    }
    ctx.globalAlpha = 1;
    this.floaters = this.floaters.filter((f) => f.life < 2.2);
  }
}
