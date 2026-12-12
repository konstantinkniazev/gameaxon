export type Particle = {
  kind: "smoke" | "spark" | "glint" | "dust" | "steam" | "coin";
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
};

export class Particles {
  list: Particle[] = [];
  private cap = 700;

  add(p: Particle) {
    if (this.list.length >= this.cap) this.list.shift();
    this.list.push(p);
  }

  update(dt: number, windPush: number) {
    for (const p of this.list) {
      p.life += dt;
      if (p.kind === "smoke" || p.kind === "steam") {
        p.x += (p.vx + windPush * 14) * dt;
        p.y += p.vy * dt;
        p.size += dt * (p.kind === "smoke" ? 7 : 5);
      } else if (p.kind === "spark" || p.kind === "dust") {
        p.vy += 120 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    this.list = this.list.filter((p) => p.life < p.max);
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.list) {
      const k = p.life / p.max;
      if (p.kind === "smoke") {
        ctx.globalAlpha = (1 - k) * 0.5;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "steam") {
        ctx.globalAlpha = (1 - k) * 0.55;
        ctx.fillStyle = "#f4f8ff";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "spark") {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.kind === "dust") {
        ctx.globalAlpha = (1 - k) * 0.6;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.6 + k), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "glint") {
        const a = Math.sin(k * Math.PI);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        const s = p.size * (0.5 + a * 0.7);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s);
        ctx.quadraticCurveTo(p.x, p.y, p.x + s, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
        ctx.quadraticCurveTo(p.x, p.y, p.x - s, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s);
        ctx.fill();
      } else {
        // coin: a little gem that pops up and fades
        ctx.globalAlpha = 1 - k * k;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.size);
        ctx.lineTo(p.x + p.size * 0.8, p.y);
        ctx.lineTo(p.x, p.y + p.size);
        ctx.lineTo(p.x - p.size * 0.8, p.y);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}
