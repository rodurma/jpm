// Núcleo da simulação: usa o Matter.js que vem dentro do Phaser, em passo fixo.
// Não depende de cena nem de desenho, então serve tanto para o jogo quanto para testes.
import { Physics } from 'phaser';
import {
  PX_PER_M, WORLD_W, WORLD_H, STEP_MS, GRAVITY, THRUST_RATIO,
  SHIP_W, SHIP_H, POD_W, SAFE_VY, SAFE_VX, SAFE_ANGLE, SETTLE_MS, TIMEOUT_AFTER_MS,
} from './config.js';

const Matter = Physics.Matter.Matter;
const { Engine, Bodies, Body, Composite, Events } = Matter;

const P = PX_PER_M;
const H_PX = WORLD_H * P;
const GRAVITY_SCALE = 0.001;
// Matter: aceleração (px/ms²) = gravity.y * scale. Convertendo m/s² -> px/ms².
const GRAVITY_Y = (GRAVITY * P * 1e-6) / GRAVITY_SCALE;

// Converte coordenadas do jogo (m, y para cima) para pixels (y para baixo).
// O chão (y = 0) fica GROUND_PAD metros acima da borda de baixo da tela.
const GROUND_PAD = 2;
export const toPx = (x, y) => ({ x: x * P, y: H_PX - (y + GROUND_PAD) * P });
const fromPxY = (py) => (H_PX - py) / P - GROUND_PAD;

export function programDuration(program) {
  return program.reduce((s, st) => s + Math.max(0, st.ms | 0), 0);
}

// Combustível que o programa gastaria inteiro, em motor-segundos.
export function programFuel(program) {
  return program.reduce((s, st) => s + ((st.m1 ? 1 : 0) + (st.m2 ? 1 : 0)) * Math.max(0, st.ms | 0), 0) / 1000;
}

export function stepAt(program, t) {
  let acc = 0;
  for (let i = 0; i < program.length; i++) {
    acc += Math.max(0, program[i].ms | 0);
    if (t < acc) return i;
  }
  return -1;
}

export class Flight {
  constructor(level, program) {
    this.level = level;
    this.program = program.map((s) => ({ m1: !!s.m1, m2: !!s.m2, ms: Math.max(0, Math.round(s.ms) || 0) }));
    this.programEnd = programDuration(this.program);
    this.t = 0;
    this.status = 'flying'; // flying | landed | crashed | failed
    this.message = '';
    this.motors = { m1: false, m2: false };
    this.activeStep = -1;
    this.vel = { x: 0, y: 0 };   // m/s, y para cima
    this.touchMs = 0;
    this.burnMs = 0;
    this.maxImpact = 0;
    this.contacts = new Set();
    this.cutoff = false;
    // Itens de reabastecimento: enchem o tanque até 100% ao serem tocados.
    this.pickups = (level.pickups || []).map((pk) => ({ ...pk, taken: false }));
    this.refuels = 0;          // corta os motores ao tocar o alvo em segurança
    this.fuelMax = level.fuel ?? Infinity; // em "motor-segundos": 1 motor por 1 s gasta 1
    this.fuel = this.fuelMax;

    this.engine = Engine.create({ gravity: { x: 0, y: GRAVITY_Y, scale: GRAVITY_SCALE } });
    this.engine.positionIterations = 10;
    this.engine.velocityIterations = 8;

    const statics = [];
    // Colunas vão do chão até "top"; com "bottom" viram blocos suspensos.
    const column = (c, label) => {
      const top = toPx(c.x, c.top);
      const h = c.bottom != null ? (c.top - c.bottom) * P : c.top * P + 20; // colunas afundam um pouco no chão
      return Bodies.rectangle(top.x + (c.w * P) / 2, top.y + h / 2, c.w * P, h, {
        isStatic: true, label, friction: 0.9, restitution: 0,
      });
    };
    statics.push(Bodies.rectangle((WORLD_W * P) / 2, toPx(0, 0).y + 50, WORLD_W * P * 3, 100, { isStatic: true, label: 'ground' }));
    statics.push(column(level.start, 'start'));
    statics.push(column(level.target, 'target'));
    level.rocks.forEach((r) => statics.push(column(r, 'rock')));

    const s = toPx(level.start.x + level.start.w / 2, level.start.top + SHIP_H / 2 + 0.01);
    this.ship = Bodies.rectangle(s.x, s.y, SHIP_W * P, SHIP_H * P, {
      label: 'ship', frictionAir: 0, friction: 0.9, restitution: 0.05, density: 0.002,
    });
    // O Matter multiplica a inércia por 4 para estabilidade; voltamos ao valor físico de um retângulo
    // para a nave girar de forma realista quando só um motor liga.
    Body.setInertia(this.ship, (this.ship.mass * ((SHIP_W * P) ** 2 + (SHIP_H * P) ** 2)) / 12);
    this.thrust = this.ship.mass * GRAVITY_Y * GRAVITY_SCALE * THRUST_RATIO;

    Composite.add(this.engine.world, [...statics, this.ship]);

    const other = (pair) => (pair.bodyA === this.ship ? pair.bodyB : pair.bodyB === this.ship ? pair.bodyA : null);
    Events.on(this.engine, 'collisionStart', (e) => {
      for (const pair of e.pairs) {
        const o = other(pair);
        if (o) { this.contacts.add(o); this.onImpact(o); }
      }
    });
    Events.on(this.engine, 'collisionEnd', (e) => {
      for (const pair of e.pairs) {
        const o = other(pair);
        if (o) this.contacts.delete(o);
      }
    });
  }

  // Ângulo em graus, positivo = inclinada para a direita (sentido horário na tela)
  get angleDeg() {
    let a = (this.ship.angle * 180) / Math.PI;
    a = ((a + 180) % 360 + 360) % 360 - 180;
    return a;
  }

  get pos() {
    return { x: this.ship.position.x / P, y: fromPxY(this.ship.position.y) };
  }

  // Altura da parte mais baixa da nave, em metros
  get bottomY() {
    return Math.min(...this.ship.vertices.map((v) => fromPxY(v.y)));
  }

  end(status, message) {
    if (this.status !== 'flying') return;
    this.status = status;
    this.message = message;
    this.motors = { m1: false, m2: false };
  }

  onImpact(o) {
    if (this.status !== 'flying') return;
    const vx = this.vel.x, vy = this.vel.y;
    const impact = Math.hypot(vx, vy);
    this.maxImpact = Math.max(this.maxImpact, impact);
    if (this.t === 0) return; // contato inicial com a plataforma de partida

    if (o.label === 'ground') return this.end('crashed', 'A nave bateu no chão.');
    if (o.label === 'rock') return this.end('crashed', 'A nave bateu numa rocha.');

    const plat = o.label === 'start' ? this.level.start : this.level.target;
    if (this.bottomY < plat.top - 0.3) return this.end('crashed', 'A nave bateu na lateral da plataforma.');
    if (-vy > SAFE_VY) return this.end('crashed', `Desceu rápido demais: ${(-vy).toFixed(1)} m/s (máx. ${SAFE_VY}).`);
    if (Math.abs(vx) > SAFE_VX) return this.end('crashed', `Velocidade lateral alta demais: ${Math.abs(vx).toFixed(1)} m/s (máx. ${SAFE_VX}).`);
    if (Math.abs(this.angleDeg) > SAFE_ANGLE) return this.end('crashed', `Tocou inclinada demais: ${Math.abs(this.angleDeg).toFixed(0)}° (máx. ${SAFE_ANGLE}°).`);
    // Toque seguro no alvo: o sensor de contato desliga os motores de vez.
    if (o.label === 'target') this.cutoff = true;
  }

  applyMotor(side) {
    const b = this.ship;
    const a = b.angle;
    const cos = Math.cos(a), sin = Math.sin(a);
    const lx = side * (SHIP_W / 2 - POD_W / 2) * P;
    const ly = (SHIP_H / 2) * P;
    const point = { x: b.position.x + lx * cos - ly * sin, y: b.position.y + lx * sin + ly * cos };
    // "Para cima" da nave em coordenadas de tela
    const force = { x: sin * this.thrust, y: -cos * this.thrust };
    Body.applyForce(b, point, force);
  }

  step() {
    if (this.status !== 'flying') return;

    this.activeStep = stepAt(this.program, this.t);
    const st = this.activeStep >= 0 ? this.program[this.activeStep] : null;
    const want = this.cutoff ? { m1: false, m2: false } : { m1: !!st?.m1, m2: !!st?.m2 };
    const need = ((want.m1 ? 1 : 0) + (want.m2 ? 1 : 0)) * (STEP_MS / 1000);
    if (need > 0 && this.fuel + 1e-9 < need) { want.m1 = false; want.m2 = false; this.fuel = 0; }
    this.motors = want;
    if (this.motors.m1) { this.applyMotor(-1); this.burnMs += STEP_MS; this.fuel -= STEP_MS / 1000; }
    if (this.motors.m2) { this.applyMotor(1); this.burnMs += STEP_MS; this.fuel -= STEP_MS / 1000; }

    const prev = { x: this.ship.position.x, y: this.ship.position.y };
    Engine.update(this.engine, STEP_MS);
    this.t += STEP_MS;
    this.vel = {
      x: (this.ship.position.x - prev.x) / P / (STEP_MS / 1000),
      y: -(this.ship.position.y - prev.y) / P / (STEP_MS / 1000),
    };
    if (this.status !== 'flying') return;

    const p = this.pos;
    if (p.x < -5 || p.x > WORLD_W + 5 || p.y > WORLD_H * 2) return this.end('failed', 'A nave saiu da área de voo.');
    if (Math.abs(this.angleDeg) > 70 && this.contacts.size) return this.end('crashed', 'A nave capotou.');

    for (const pk of this.pickups) {
      if (pk.taken) continue;
      const d = Math.hypot(p.x - pk.x, p.y - pk.y);
      if (d <= (pk.r ?? 1.2) + SHIP_W / 2) { pk.taken = true; this.fuel = this.fuelMax; this.refuels++; }
    }

    const onTarget = [...this.contacts].some((c) => c.label === 'target');
    const onStart = [...this.contacts].some((c) => c.label === 'start');
    const still = Math.hypot(this.vel.x, this.vel.y) < 0.15;
    const motorsOff = !this.motors.m1 && !this.motors.m2;
    if ((onTarget || onStart) && still && motorsOff) this.touchMs += STEP_MS; else this.touchMs = 0;

    if (this.touchMs >= SETTLE_MS) {
      if (onTarget) {
        const tg = this.level.target;
        const xs = this.ship.vertices.map((v) => v.x / P);
        const inside = Math.min(...xs) >= tg.x - 0.2 && Math.max(...xs) <= tg.x + tg.w + 0.2;
        if (!inside) return this.end('failed', 'Pousou com parte da nave fora da plataforma.');
        if (Math.abs(this.angleDeg) > SAFE_ANGLE) return this.end('failed', 'Pousou torta demais.');
        if (this.pickups.some((pk) => pk.required && !pk.taken)) return this.end('failed', 'Pousou sem pegar o combustível ⛽ no caminho.');
        return this.end('landed', 'Pouso perfeito!');
      }
      if (this.t > this.programEnd) {
        return this.end('failed', this.t <= SETTLE_MS + this.programEnd && this.burnMs === 0
          ? 'A nave não saiu do lugar.'
          : 'A nave ficou na plataforma de partida.');
      }
    }
    if (this.t > this.programEnd + TIMEOUT_AFTER_MS) return this.end('failed', 'Tempo esgotado.');
  }

  // Roda tudo sem desenhar (para testes).
  runToEnd(maxMs = 300000) {
    while (this.status === 'flying' && this.t < maxMs) this.step();
    return this;
  }
}
