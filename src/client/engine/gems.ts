import { clamp } from "./iso";

type Gem = {
  sx: number;
  sy: number;
  /** Control point of the curved flight path. */
  cx: number;
  cy: number;
  delay: number;
  age: number;
  dur: number;
  size: number;
  hue: number;
  spin: number;
  share: number;
  trail: { x: number; y: number }[];
  arrived: boolean;
};

const HUES = [
  ["#d8fbff", "#5ee6ff", "#2b9fd6"],
  ["#e6dcff", "#a98bff", "#6a4bd1"],
  ["#d6e4ff", "#7aa6ff", "#3f66d6"],
];

const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/**
 * Diamonds that fly from a mine to the balance chip in screen space.
 * Each gem carries a share of the payout and reports it on arrival, so the
 * balance can grow exactly when the gems land.
 */
export class GemFlight {
  private gems: Gem[] = [];

  get active() {
    return this.gems.length > 0;
  }

  private launch(from: { x: number; y: number }, to: { x: number; y: number }, total: number, onArrive: (share: number) => void) {
    const n = total >= 1 ? clamp(Math.min(Math.round(total), 5 + Math.floor(Math.log2(total + 1) * 1.7)), 1, 16) : 3;
    let left = Math.max(0, Math.round(total));
    for (let i = 0; i < n; i++) {
      const share = i === n - 1 ? left : Math.floor(Math.max(0, Math.round(total)) / n);
      left -= share;
      const spread = (Math.random() - 0.5) * 60;
      const mx = (from.x + to.x) / 2;
      const my = (from.y + to.y) / 2;
      // arc up and away from the straight line, so the flight reads as a throw
      const lift = 90 + Math.random() * 90;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const side = ny < 0 ? 1 : -1;
      const g: Gem = {
        sx: from.x + spread * 0.4,
        sy: from.y + (Math.random() - 0.5) * 14,
        cx: mx + nx * lift * side + spread,
        cy: my + ny * lift * side - 30,
        delay: i * 0.075 + Math.random() * 0.06,
        age: 0,
        dur: 1.05 + Math.random() * 0.35,
        size: 10 + Math.random() * 4,
        hue: i % HUES.length,
        spin: (Math.random() - 0.5) * 6,
        share,
        trail: [],
        arrived: false,
      };
      this.gems.push(g);
    }
    void onArrive;
  }

  private listeners = new Map<Gem, (share: number) => void>();

  /**
   * `from` and `to` are screen coordinates (CSS px). `onArrive` is called once per gem
   * with that gem's share of `total`; the shares always add up to the rounded total.
   */
  launchWith(from: { x: number; y: number }, to: { x: number; y: number }, total: number, onArrive: (share: number) => void) {
    const before = this.gems.length;
    this.launch(from, to, total, onArrive);
    for (let i = before; i < this.gems.length; i++) this.listeners.set(this.gems[i], onArrive);
  }

  update(dt: number, target: { x: number; y: number } | null) {
    for (const g of this.gems) {
      if (g.arrived) continue;
      if (g.delay > 0) {
        g.delay -= dt;
        continue;
      }
      g.age += dt;
      const p = this.pos(g, target);
      g.trail.push(p);
      if (g.trail.length > 9) g.trail.shift();
      if (g.age >= g.dur) {
        g.arrived = true;
        this.listeners.get(g)?.(g.share);
        this.listeners.delete(g);
      }
    }
    // keep arrived gems briefly so their last flash can fade
    this.gems = this.gems.filter((g) => !g.arrived || g.trail.length > 0);
    for (const g of this.gems) if (g.arrived) g.trail.shift();
  }

  private pos(g: Gem, target: { x: number; y: number } | null) {
    const u = easeInOut(clamp(g.age / g.dur, 0, 1));
    const ex = target ? target.x : g.cx;
    const ey = target ? target.y : g.cy;
    const a = (1 - u) * (1 - u);
    const b = 2 * (1 - u) * u;
    const c = u * u;
    return { x: a * g.sx + b * g.cx + c * ex, y: a * g.sy + b * g.cy + c * ey };
  }

  draw(ctx: CanvasRenderingContext2D, target: { x: number; y: number } | null) {
    ctx.save();
    for (const g of this.gems) {
      if (g.delay > 0) continue;
      const col = HUES[g.hue];
      // trail
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < g.trail.length; i++) {
        const t = g.trail[i];
        const k = (i + 1) / g.trail.length;
        ctx.fillStyle = `rgba(110,225,255,${0.35 * k * (g.arrived ? k : 1)})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, g.size * 0.5 * k, 0, Math.PI * 2);
        ctx.fill();
      }
      if (g.arrived) continue;
      const p = this.pos(g, target);
      const grow = 1 - clamp((g.age / g.dur - 0.8) / 0.2, 0, 1) * 0.35;
      const s = g.size * grow;
      const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 3);
      halo.addColorStop(0, "rgba(120,235,255,.55)");
      halo.addColorStop(1, "rgba(120,235,255,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(g.age * g.spin) * 0.35);
      // a cut diamond: crown, girdle and pavilion facets
      const pts = {
        l: [-s * 0.95, -s * 0.15],
        r: [s * 0.95, -s * 0.15],
        tl: [-s * 0.55, -s * 0.75],
        tr: [s * 0.55, -s * 0.75],
        b: [0, s],
      } as const;
      ctx.fillStyle = col[0];
      ctx.beginPath();
      ctx.moveTo(pts.tl[0], pts.tl[1]);
      ctx.lineTo(pts.tr[0], pts.tr[1]);
      ctx.lineTo(pts.r[0], pts.r[1]);
      ctx.lineTo(pts.l[0], pts.l[1]);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = col[1];
      ctx.beginPath();
      ctx.moveTo(pts.l[0], pts.l[1]);
      ctx.lineTo(0, -s * 0.15);
      ctx.lineTo(pts.b[0], pts.b[1]);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = col[2];
      ctx.beginPath();
      ctx.moveTo(pts.r[0], pts.r[1]);
      ctx.lineTo(0, -s * 0.15);
      ctx.lineTo(pts.b[0], pts.b[1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pts.tl[0], pts.tl[1]);
      ctx.lineTo(pts.tr[0], pts.tr[1]);
      ctx.lineTo(pts.r[0], pts.r[1]);
      ctx.lineTo(pts.b[0], pts.b[1]);
      ctx.lineTo(pts.l[0], pts.l[1]);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}
