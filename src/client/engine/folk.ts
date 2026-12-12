import { SPRITE_SCALE, cellX, cellY, clamp } from "./iso";
import { type RoadNet, keyX, keyY, pathTo, tileKey } from "./terrain";
import type { FX } from "./fx";

export type Look = {
  tunic: string;
  pants: string;
  skin: string;
  hat: "cap" | "helmet" | "straw" | "hood" | "none";
  hatColor: string;
  hair: string;
};

const TUNICS = ["#d9534f", "#4f8fd9", "#e0a63a", "#5bb56b", "#a06bd1", "#e07fa0", "#3fb8b0", "#d98a4a"];
const SKINS = ["#f3d0b0", "#e6b995", "#c98e65", "#8d5a3b", "#f6dcc0"];
const HAIRS = ["#3a2a1c", "#6b4423", "#c9a34a", "#1c1c1c", "#9b4a2a"];

export function randomLook(r: () => number, role: "villager" | "miner" = "villager"): Look {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  const hats: Look["hat"][] = role === "miner" ? ["helmet"] : ["cap", "straw", "hood", "none", "cap"];
  return {
    tunic: pick(TUNICS),
    pants: pick(["#4a4f63", "#5b4a3a", "#3d5a4a", "#55466b"]),
    skin: pick(SKINS),
    hat: pick(hats),
    hatColor: role === "miner" ? "#ffcf3d" : pick(["#8a5a2b", "#c43b3b", "#3b6fc4", "#e0c36b"]),
    hair: pick(HAIRS),
  };
}

export type PersonOpts = {
  look: Look;
  dir: 1 | -1;
  /** Walk-cycle phase in radians, or null when standing. */
  walk: number | null;
  /** 0..1 pick-axe swing, or undefined. */
  swing?: number;
  carry?: boolean;
  scale?: number;
  t: number;
};

/** Draws one little citizen with its feet at world pixel (x, y). */
export function drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, o: PersonOpts) {
  const s = o.scale ?? 1;
  const walking = o.walk !== null;
  const step = walking ? Math.sin(o.walk as number) : 0;
  const bob = walking ? Math.abs(Math.cos(o.walk as number)) * 1.3 : Math.sin(o.t * 2 + x) * 0.25;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(o.dir * s, s);

  ctx.fillStyle = "rgba(10,25,10,.28)";
  ctx.beginPath();
  ctx.ellipse(0, 1, 6.5, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = "round";
  // legs
  ctx.strokeStyle = o.look.pants;
  ctx.lineWidth = 2.6;
  const hipY = -9 - bob;
  ctx.beginPath();
  ctx.moveTo(-1.2, hipY);
  ctx.lineTo(-1.2 + step * 3.4, -0.6 - Math.max(0, -step) * 1.6);
  ctx.moveTo(1.4, hipY);
  ctx.lineTo(1.4 - step * 3.4, -0.6 - Math.max(0, step) * 1.6);
  ctx.stroke();
  ctx.fillStyle = "#2c211a";
  ctx.fillRect(-2.7 + step * 3.4, -1.6, 3, 1.8);
  ctx.fillRect(0 - step * 3.4, -1.6, 3, 1.8);

  // back arm
  const shoulderY = -17 - bob;
  ctx.strokeStyle = o.look.tunic;
  ctx.lineWidth = 2.4;
  if (o.swing === undefined) {
    ctx.beginPath();
    ctx.moveTo(-3, shoulderY + 1);
    ctx.lineTo(-3 - (o.carry ? 0 : step * 2.6), shoulderY + 8);
    ctx.stroke();
  }

  // torso
  ctx.fillStyle = o.look.tunic;
  ctx.beginPath();
  ctx.roundRect(-4, shoulderY - 1, 8, 9.5, 2.2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,.28)";
  ctx.fillRect(-4, hipY - 1.8, 8, 1.6);
  ctx.fillStyle = "rgba(255,255,255,.14)";
  ctx.fillRect(-4, shoulderY - 1, 2.6, 9);

  // head
  const headY = shoulderY - 5.2;
  ctx.fillStyle = o.look.skin;
  ctx.beginPath();
  ctx.arc(0.4, headY, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a1c12";
  ctx.fillRect(2.2, headY - 0.6, 1.1, 1.5);
  // hat / hair
  const h = o.look.hat;
  if (h === "helmet") {
    ctx.fillStyle = o.look.hatColor;
    ctx.beginPath();
    ctx.arc(0.3, headY - 0.8, 4.4, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-4.4, headY - 1, 9.6, 1.6);
    ctx.fillStyle = "#fffbe0";
    ctx.beginPath();
    ctx.arc(3.9, headY - 2.2, 1.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (h === "straw") {
    ctx.fillStyle = "#e8cf7a";
    ctx.beginPath();
    ctx.ellipse(0.3, headY - 2, 7, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.3, headY - 2.4, 3.4, Math.PI, 0);
    ctx.fill();
  } else if (h === "cap") {
    ctx.fillStyle = o.look.hatColor;
    ctx.beginPath();
    ctx.arc(0.3, headY - 1.2, 4.2, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(1.5, headY - 1.6, 4.6, 1.4);
  } else if (h === "hood") {
    ctx.fillStyle = o.look.tunic;
    ctx.beginPath();
    ctx.arc(-0.2, headY - 0.5, 4.7, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
  } else {
    ctx.fillStyle = o.look.hair;
    ctx.beginPath();
    ctx.arc(-0.1, headY - 1, 4.2, Math.PI, 0);
    ctx.fill();
  }

  // front arm (+ tool or sack)
  ctx.strokeStyle = o.look.skin;
  ctx.lineWidth = 2.2;
  if (o.swing !== undefined) {
    const k = clamp(o.swing, 0, 1);
    const ang = -2.5 + k * 3.1; // wind-up behind the head, strike forward and down
    const hx = 1 + Math.cos(ang) * 6.5;
    const hy = shoulderY + 1 + Math.sin(ang) * 6.5;
    ctx.strokeStyle = o.look.tunic;
    ctx.beginPath();
    ctx.moveTo(1.5, shoulderY + 1);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    // pick-axe
    const tx = hx + Math.cos(ang) * 8;
    const ty = hy + Math.sin(ang) * 8;
    ctx.strokeStyle = "#7a5230";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(hx - Math.cos(ang) * 2, hy - Math.sin(ang) * 2);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = "#cfd6dc";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tx - Math.sin(ang) * 4, ty + Math.cos(ang) * 4);
    ctx.lineTo(tx + Math.sin(ang) * 4, ty - Math.cos(ang) * 4);
    ctx.stroke();
  } else if (o.carry) {
    ctx.strokeStyle = o.look.tunic;
    ctx.beginPath();
    ctx.moveTo(2, shoulderY + 1);
    ctx.lineTo(3.5, shoulderY - 3.5);
    ctx.stroke();
    ctx.fillStyle = "#a9794a";
    ctx.beginPath();
    ctx.ellipse(1, shoulderY - 6.6, 5.4, 4, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#6fe3ff";
    ctx.beginPath();
    ctx.moveTo(1, shoulderY - 12);
    ctx.lineTo(3, shoulderY - 8.8);
    ctx.lineTo(-1, shoulderY - 8.8);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = o.look.tunic;
    ctx.beginPath();
    ctx.moveTo(3, shoulderY + 1);
    ctx.lineTo(3 + step * 2.6, shoulderY + 8);
    ctx.stroke();
    ctx.fillStyle = o.look.skin;
    ctx.beginPath();
    ctx.arc(3 + step * 2.6, shoulderY + 8.4, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------ wandering folk ---------------------------- */

type Person = {
  id: number;
  x: number;
  y: number;
  path: number[];
  pi: number;
  mode: "out" | "work" | "back" | "rest";
  timer: number;
  speed: number;
  phase: number;
  dir: 1 | -1;
  carry: boolean;
  look: Look;
  ox: number;
  oy: number;
  targetMine: string | null;
};

export type MineSpot = { id: string; gx: number; gy: number; working: boolean };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Folk {
  people: Person[] = [];
  private mines: MineSpot[] = [];
  private wander: number[] = [];
  private nextId = 1;
  private r = rng(777);

  constructor(
    private net: RoadNet,
    private root: { gx: number; gy: number },
  ) {
    for (const [k, d] of net.depth) if (d >= 1 && d <= 7) this.wander.push(k);
  }

  setMines(mines: MineSpot[]) {
    this.mines = mines;
    const want = clamp(4 + mines.length * 2, 4, 26);
    while (this.people.length < want) this.people.push(this.spawn());
    while (this.people.length > want) this.people.pop();
    // anyone heading for a mine that disappeared just goes home
    for (const p of this.people) {
      if (p.targetMine && !mines.some((m) => m.id === p.targetMine)) this.goHome(p);
    }
  }

  private spawn(): Person {
    const r = this.r;
    return {
      id: this.nextId++,
      x: this.root.gx,
      y: this.root.gy,
      path: [],
      pi: 0,
      mode: "rest",
      timer: r() * 7,
      speed: 0.85 + r() * 0.55,
      phase: r() * 6.28,
      dir: 1,
      carry: false,
      look: randomLook(r),
      ox: (r() - 0.5) * 0.3,
      oy: (r() - 0.5) * 0.3,
      targetMine: null,
    };
  }

  private goHome(p: Person) {
    p.path = p.path.slice(0, Math.max(1, p.pi + 1)).reverse();
    p.pi = 0;
    p.mode = "back";
    p.targetMine = null;
  }

  private startTrip(p: Person) {
    const r = this.r;
    let path: number[] = [];
    p.targetMine = null;
    if (this.mines.length && r() < 0.8) {
      const working = this.mines.filter((m) => m.working);
      const pool = working.length && r() < 0.7 ? working : this.mines;
      const m = pool[Math.floor(r() * pool.length) % pool.length];
      path = pathTo(this.net, m.gx, m.gy);
      if (path.length > 2) path = path.slice(0, -1); // stop beside the mine, not on top of it
      p.targetMine = m.id;
    } else if (this.wander.length) {
      const k = this.wander[Math.floor(r() * this.wander.length) % this.wander.length];
      path = pathTo(this.net, keyX(k), keyY(k));
    }
    if (path.length < 2) {
      p.timer = 1 + r() * 3;
      p.mode = "rest";
      return;
    }
    p.path = path;
    p.pi = 1;
    p.mode = "out";
    p.carry = false;
  }

  update(dt: number) {
    const r = this.r;
    for (const p of this.people) {
      if (p.mode === "rest" || p.mode === "work") {
        p.timer -= dt;
        if (p.timer <= 0) {
          if (p.mode === "work") {
            p.path = p.path.slice().reverse();
            p.pi = 1;
            p.mode = "back";
            const m = this.mines.find((mm) => mm.id === p.targetMine);
            p.carry = !!m?.working;
          } else {
            this.startTrip(p);
          }
        }
        continue;
      }
      const target = p.path[p.pi];
      if (target === undefined) {
        p.mode = "rest";
        p.timer = 1 + r() * 3;
        continue;
      }
      const tx = keyX(target) + p.ox;
      const ty = keyY(target) + p.oy;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const px = cellX(tx, ty) - cellX(p.x, p.y);
      const py = cellY(tx, ty) - cellY(p.x, p.y);
      const dist = Math.hypot(px, py);
      // a calm walking pace of roughly 45-70 px/s
      const step = p.speed * 52 * dt;
      p.phase += dt * p.speed * 7.5;
      // screen-space heading decides which way the figure faces
      if (Math.abs(px) > 0.01) p.dir = px > 0 ? 1 : -1;
      if (dist <= step) {
        p.x = tx;
        p.y = ty;
        p.pi++;
        if (p.pi >= p.path.length) {
          if (p.mode === "out") {
            p.mode = "work";
            p.timer = 2 + r() * 4;
          } else {
            p.mode = "rest";
            p.carry = false;
            p.targetMine = null;
            p.timer = 0.5 + r() * 2.5;
          }
        }
      } else {
        p.x += dx * (step / dist);
        p.y += dy * (step / dist);
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, fx: FX, p: Person) {
    const walking = p.mode === "out" || p.mode === "back";
    const x = cellX(p.x, p.y);
    const y = cellY(p.x, p.y);
    const k = 0.85 + SPRITE_SCALE * 0.25;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    drawPerson(ctx, 0, 0, {
      look: p.look,
      dir: p.dir,
      walk: walking ? p.phase : null,
      carry: p.carry,
      t: fx.t,
    });
    ctx.restore();
  }
}

export { tileKey };
