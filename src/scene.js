import { Scene } from 'phaser';
import { PX_PER_M, WORLD_W, WORLD_H, STEP_MS, SHIP_W, SHIP_H, POD_W } from './config.js';
import { Flight, toPx } from './flight.js';

const P = PX_PER_M;
const MAX_STEPS_PER_FRAME = 200;

export class FlightScene extends Scene {
  constructor() {
    super('flight');
    this.flight = null;
    this.running = false;
    this.speed = 1;
    this.buffer = 0;
    this.trail = [];
    this.ghost = [];
    this.particles = [];
    this.listeners = {};
  }

  on(name, fn) { this.listeners[name] = fn; return this; }
  emit(name, data) { this.listeners[name]?.(data); }

  create() {
    this.bg = this.add.graphics();
    this.terrain = this.add.graphics();
    this.trails = this.add.graphics();
    this.pickG = this.add.graphics();
    this.shipG = this.add.graphics();
    this.fx = this.add.graphics();
    this.stepText = this.add.text(WORLD_W * P - 14, 9, '', { fontFamily: 'monospace', fontSize: '14px', color: '#ff9b3d' }).setOrigin(1, 0);
    this.attemptsText = this.add.text(14, 30, this.attemptsLabel || '', { fontFamily: 'monospace', fontSize: '12px', color: '#cfd6ee' });
    this.fuelText = this.add.text(182, 11, '', { fontFamily: 'monospace', fontSize: '12px', color: '#cfd6ee' });
    this.offText = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '12px', color: '#ff9b3d' }).setVisible(false);
    this.drawStars();
    this.emit('ready');
  }

  drawStars() {
    const g = this.bg;
    g.clear();
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 140; i++) {
      g.fillStyle(0xffffff, 0.15 + rnd() * 0.5);
      g.fillCircle(rnd() * WORLD_W * P, rnd() * WORLD_H * P * 0.85, rnd() < 0.1 ? 1.6 : 0.9);
    }
  }

  // Texto de tentativas desenhado no canvas
  setAttempts(label) {
    this.attemptsLabel = label;
    this.attemptsText?.setText(label);
  }

  // Mostra a fase com a nave parada na plataforma de partida.
  setLevel(level, program) {
    this.level = level;
    this.ghost = [];
    this.trail = [];
    this.prepare(program);
    this.drawTerrain();
  }

  prepare(program) {
    this.running = false;
    this.particles = [];
    this.flight = new Flight(this.level, program);
    this.trail = [];
    this.buffer = 0;
    this.seenRefuels = 0;
    this.flashUntil = 0;
    this.emit('tick', this.flight);
  }

  play(program) {
    if (this.trail.length) this.ghost = this.trail;
    this.prepare(program);
    this.running = true;
  }

  reset(program) {
    if (this.trail.length) this.ghost = this.trail;
    this.prepare(program);
  }

  drawTerrain() {
    const g = this.terrain;
    const L = this.level;
    g.clear();
    // chão
    const ground = toPx(0, 0);
    g.fillStyle(0x2a2238, 1);
    g.fillRect(0, ground.y, WORLD_W * P, WORLD_H * P - ground.y);
    g.lineStyle(2, 0x4a3d63, 1);
    g.lineBetween(0, ground.y, WORLD_W * P, ground.y);

    const column = (c, fill, edge) => {
      const tl = toPx(c.x, c.top);
      const h = (c.top - (c.bottom ?? 0)) * P;
      g.fillStyle(fill, 1);
      g.fillRect(tl.x, tl.y, c.w * P, h);
      g.lineStyle(2, edge, 1);
      g.strokeRect(tl.x, tl.y, c.w * P, h);
    };
    L.rocks.forEach((r) => column(r, 0x3b2f4f, 0x5c4a78));
    column(L.start, 0x2b3550, 0x5a6b99);
    column(L.target, 0x1f3d34, 0x48d597);

    // faixa de pouso do alvo
    const t = toPx(L.target.x, L.target.top);
    for (let i = 0; i < L.target.w * P; i += 12) {
      g.fillStyle(i % 24 === 0 ? 0x48d597 : 0x1f3d34, 1);
      g.fillRect(t.x + i, t.y - 3, 12, 3);
    }
    // bandeiras
    const flag = (x) => {
      g.lineStyle(2, 0xcfd6ee, 1);
      g.lineBetween(x, t.y - 3, x, t.y - 26);
      g.fillStyle(0x48d597, 1);
      g.fillTriangle(x, t.y - 26, x + 12, t.y - 21, x, t.y - 16);
    };
    flag(t.x + 4);
    flag(t.x + L.target.w * P - 4);
  }

  update(time, delta) {
    const f = this.flight;
    if (!f) return;
    if (this.running) {
      this.buffer += Math.min(delta, 100) * this.speed;
      let n = 0;
      while (this.buffer >= STEP_MS && f.status === 'flying' && n < MAX_STEPS_PER_FRAME) {
        f.step();
        this.buffer -= STEP_MS;
        n++;
        if (f.t % 50 === 0) this.trail.push({ x: f.ship.position.x, y: f.ship.position.y });
      }
      if (f.refuels > (this.seenRefuels || 0)) { this.seenRefuels = f.refuels; this.flashUntil = time + 1500; }
      this.emit('tick', f);
      if (f.status !== 'flying') {
        this.running = false;
        this.trail.push({ x: f.ship.position.x, y: f.ship.position.y });
        if (f.status === 'crashed') this.explode();
        this.emit('end', f);
      }
    }
    this.drawTrails();
    this.drawFuel();
    this.drawPickups(time);
    this.drawShip(time);
    this.drawParticles(delta);
  }

  drawFuel() {
    const f = this.flight;
    const g = this.trails;
    if (!isFinite(f.fuelMax)) { this.stepText.setText(`ETAPAS ${f.program.length}`); return; }
    const frac = Math.max(0, f.fuel) / f.fuelMax;
    const x = 14, y = 14, w = 160, h = 10;
    g.fillStyle(0x141a2e, 0.9);
    g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle(frac > 0.3 ? 0x48d597 : frac > 0.1 ? 0xffcc4d : 0xff5b6b, 1);
    g.fillRect(x, y, w * frac, h);
    g.lineStyle(1, 0x8e97b8, 0.8);
    g.strokeRect(x - 2, y - 2, w + 4, h + 4);
    this.fuelText.setText(`COMBUSTÍVEL ${Math.max(0, f.fuel).toFixed(1)}` + (this.time.now < (this.flashUntil || 0) ? '  ⛽ REABASTECIDO!' : ''));
    const n = f.program.length;
    const label = f.t === 0 ? `ETAPAS ${n}`
      : f.activeStep >= 0 ? `ETAPA ${f.activeStep + 1} / ${n}`
      : `ETAPA ${n} / ${n} · FIM DO PROGRAMA`;
    this.stepText.setText(label);
  }

  // Galão de combustível flutuando
  drawPickups(time) {
    const g = this.pickG;
    g.clear();
    for (const pk of this.flight.pickups) {
      if (pk.taken) continue;
      const c = toPx(pk.x, pk.y);
      const bob = Math.sin(time * 0.003) * 3;
      const pulse = 0.25 + 0.15 * Math.sin(time * 0.006);
      g.fillStyle(0x48d597, pulse);
      g.fillCircle(c.x, c.y + bob, (pk.r ?? 1.2) * P + 6);
      g.fillStyle(0xffcc4d, 1);
      g.fillRoundedRect(c.x - 7, c.y - 9 + bob, 14, 18, 3);
      g.fillStyle(0x1a1000, 1);
      g.fillRect(c.x - 3, c.y - 13 + bob, 6, 4);
      g.fillRect(c.x - 4, c.y - 2 + bob, 8, 2);
      g.fillRect(c.x - 1, c.y - 5 + bob, 2, 8);
    }
  }

  drawTrails() {
    const g = this.trails;
    g.clear();
    const line = (pts, color, alpha) => {
      if (pts.length < 2) return;
      g.lineStyle(1.5, color, alpha);
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.strokePath();
    };
    line(this.ghost, 0x8e97b8, 0.35);
    line(this.trail, 0xff9b3d, 0.6);
  }

  drawShip(time) {
    const g = this.shipG;
    g.clear();
    const f = this.flight;
    if (f.status === 'crashed') return;
    const b = f.ship;
    if (b.position.y < -10) {
      // nave acima da tela: mostra um marcador na borda
      const x = Math.max(10, Math.min(WORLD_W * P - 10, b.position.x));
      g.fillStyle(0xff9b3d, 1);
      g.fillTriangle(x, 4, x - 7, 16, x + 7, 16);
      this.offText.setText(`${Math.round(f.pos.y)} m`).setPosition(x + 10, 6).setVisible(true);
      return;
    }
    this.offText.setVisible(false);
    const a = b.angle, cos = Math.cos(a), sin = Math.sin(a);
    const cx = b.position.x, cy = b.position.y;
    const tr = (lx, ly) => ({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });
    const poly = (pts, color, alpha = 1) => {
      g.fillStyle(color, alpha);
      g.fillPoints(pts.map(([x, y]) => tr(x, y)), true);
    };
    const w = (SHIP_W * P) / 2, h = (SHIP_H * P) / 2, pw = POD_W * P;

    // chamas
    const flame = (side, on, color) => {
      if (!on) return;
      const x = side * (w - pw / 2);
      const len = 14 + Math.sin(time * 0.05 + side) * 3 + Math.random() * 4;
      poly([[x - pw * 0.4, h + 2], [x + pw * 0.4, h + 2], [x, h + 2 + len]], 0xff9b3d, 0.9);
      poly([[x - pw * 0.22, h + 2], [x + pw * 0.22, h + 2], [x, h + 2 + len * 0.6]], color, 1);
    };
    flame(-1, f.motors.m1, 0xfff1b8);
    flame(1, f.motors.m2, 0xfff1b8);

    // casco
    poly([[-w + pw, -h], [w - pw, -h], [w - pw, h], [-w + pw, h]], 0xd7dcef);
    poly([[-w + pw + 3, -h + 3], [w - pw - 3, -h + 3], [w - pw - 3, -h + 6], [-w + pw + 3, -h + 6]], 0x8e97b8);
    // janela
    poly([[-4, -h + 8], [4, -h + 8], [4, h - 3], [-4, h - 3]], 0x24304f);
    // motores (pods): 1 à esquerda (azul), 2 à direita (amarelo)
    poly([[-w, -h + 2], [-w + pw, -h], [-w + pw, h], [-w, h + 2]], f.motors.m1 ? 0x9fe2ff : 0x5cc8ff);
    poly([[w, -h + 2], [w - pw, -h], [w - pw, h], [w, h + 2]], f.motors.m2 ? 0xffe39a : 0xffcc4d);
  }

  explode() {
    const b = this.flight.ship;
    this.particles = [];
    for (let i = 0; i < 70; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 160;
      this.particles.push({
        x: b.position.x, y: b.position.y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 60,
        life: 1, color: [0xff9b3d, 0xff5b6b, 0xfff1b8, 0xd7dcef][i % 4], r: 1.5 + Math.random() * 2.5,
      });
    }
  }

  drawParticles(delta) {
    const g = this.fx;
    g.clear();
    const dt = delta / 1000;
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.particles) {
      p.vy += 120 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 0.7;
      g.fillStyle(p.color, Math.max(0, p.life));
      g.fillCircle(p.x, p.y, p.r);
    }
  }
}
