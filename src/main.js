import { Game, AUTO, Scale } from 'phaser';
import './style.css';
import { FlightScene } from './scene.js';
import { LEVELS, DEFAULT_PROGRAM, PX_PER_M, WORLD_W, WORLD_H, SAFE_VX, SAFE_VY, SAFE_ANGLE } from './config.js';
import { programDuration, programFuel, Flight } from './flight.js';
import { programToText, parseProgram } from './program.js';

const $ = (id) => document.getElementById(id);
const STORE = 'jpm.programs.v1';

const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
let levelIndex = Math.min(saved.level ?? 0, LEVELS.length - 1);
let program = structuredClone(saved.programs?.[levelIndex] ?? DEFAULT_PROGRAM);
let textMode = false;
let lastResult = null;

const scene = new FlightScene();
new Game({
  type: AUTO,
  parent: 'game',
  width: WORLD_W * PX_PER_M,
  height: WORLD_H * PX_PER_M,
  backgroundColor: '#050814',
  scene,
  scale: { mode: Scale.FIT, autoCenter: Scale.CENTER_BOTH },
});

function attempts(i = levelIndex) { return saved.attempts?.[i] ?? 0; }

function renderAttempts() {
  const n = attempts();
  const won = saved.wins?.[levelIndex];
  scene.setAttempts(`TENTATIVAS ${n}` + (won ? ` · ✓ VENCIDA NA ${won}ª` : '') +
    (saved.bestSteps?.[levelIndex] ? ` · RECORDE ${saved.bestSteps[levelIndex]} ETAPAS` : ''));
  [...$('level').options].forEach((o, i) => {
    o.textContent = `${i + 1}. ${LEVELS[i].name}${saved.wins?.[i] ? ' ✓' : ''}`;
  });
}

function persist() {
  saved.level = levelIndex;
  saved.programs = saved.programs || {};
  saved.programs[levelIndex] = program;
  localStorage.setItem(STORE, JSON.stringify(saved));
}

// ---------- editor ----------
function updateTotals() {
  const L = LEVELS[levelIndex];
  const need = programFuel(program), tank = L.fuel ?? Infinity;
  const extra = (L.pickups || []).length;
  const have = tank * (1 + extra); // melhor caso: cada galão enche o tanque de novo
  $('total').innerHTML = `${program.length} ${program.length === 1 ? 'etapa' : 'etapas'} · ${(programDuration(program) / 1000).toFixed(2)} s · ` +
    `<span class="${need > have ? 'over' : ''}" title="Combustível que o programa usaria inteiro">⛽ ${need.toFixed(1)} / ${tank}${extra ? ` + ${extra} galão` : ''}</span>`;
}

// Atualiza só as classes de uma linha, sem recriar a lista (evita a tela "pular").
function paintRow(li, s) {
  li.querySelector('.chip.m1').classList.toggle('on', !!s.m1);
  li.querySelector('.chip.m2').classList.toggle('on', !!s.m2);
  li.classList.toggle('off', !s.m1 && !s.m2);
  li.title = !s.m1 && !s.m2 ? 'Motores desligados: a nave plana/cai durante esta etapa' : '';
}

function renderSteps() {
  const ol = $('steps');
  ol.innerHTML = '';
  program.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = 'step';
    li.innerHTML = `
      <span class="n">${i + 1}</span>
      <label class="chip m1"><input type="checkbox" data-k="m1" ${s.m1 ? 'checked' : ''}>Motor 1</label>
      <label class="chip m2"><input type="checkbox" data-k="m2" ${s.m2 ? 'checked' : ''}>Motor 2</label>
      <span class="verb">por</span>
      <input type="number" min="5" step="50" value="${s.ms}" aria-label="duração em ms">
      <span class="ms">ms</span>
      <span class="tools">
        <button class="icon" data-a="up" title="Subir etapa">↑</button>
        <button class="icon" data-a="down" title="Descer etapa">↓</button>
        <button class="icon" data-a="dup" title="Duplicar etapa">⧉</button>
        <button class="icon" data-a="del" title="Remover etapa">✕</button>
      </span>`;
    paintRow(li, s);
    li.querySelectorAll('input[type=checkbox]').forEach((cb) =>
      cb.addEventListener('change', () => { s[cb.dataset.k] = cb.checked; paintRow(li, s); edited(); }));
    const num = li.querySelector('input[type=number]');
    num.addEventListener('change', () => { s.ms = Math.max(5, Math.round(+num.value || 0)); num.value = s.ms; edited(); });
    li.querySelectorAll('button[data-a]').forEach((btn) => btn.addEventListener('click', () => {
      const a = btn.dataset.a;
      if (a === 'up' && i > 0) [program[i - 1], program[i]] = [program[i], program[i - 1]];
      if (a === 'down' && i < program.length - 1) [program[i + 1], program[i]] = [program[i], program[i + 1]];
      if (a === 'dup') program.splice(i + 1, 0, { ...s });
      if (a === 'del') program.splice(i, 1);
      changed();
    }));
    ol.appendChild(li);
  });
  updateTotals();
  highlightStep(-1, false);
}

// Destaca o passo em execução trocando só classes.
function highlightStep(active, running) {
  const rows = $('steps').children;
  for (let i = 0; i < rows.length; i++) {
    rows[i].classList.toggle('active', i === active);
    rows[i].classList.toggle('done', running && active >= 0 && i < active);
  }
  if (active >= 0 && rows[active]) rows[active].scrollIntoView({ block: 'nearest' });
}

// Mudança que não altera a quantidade de passos: não precisa recriar a lista.
function edited() {
  persist();
  updateTotals();
  if (!scene.running) scene.reset(program);
}

let currentStep = -1;
function changed() {
  persist();
  renderSteps();
  if (!scene.running) scene.reset(program);
}

$('add').addEventListener('click', () => {
  if (textMode) return;
  program.push({ m1: true, m2: true, ms: 500 });
  changed();
});

$('toggle-text').addEventListener('click', () => {
  if (textMode) {
    if (!applyText()) return;
  } else {
    $('program-text').value = programToText(program);
  }
  textMode = !textMode;
  $('program-text').hidden = !textMode;
  $('steps').hidden = textMode;
  $('add').hidden = textMode;
  $('toggle-text').textContent = textMode ? 'Voltar para a lista' : 'Editar como texto';
});

function applyText() {
  try {
    program = parseProgram($('program-text').value);
    $('parse-error').hidden = true;
    changed();
    return true;
  } catch (e) {
    $('parse-error').textContent = e.message;
    $('parse-error').hidden = false;
    return false;
  }
}

// ---------- controles ----------
$('play').addEventListener('click', () => {
  if (textMode && !applyText()) return;
  if (!program.length) return;
  $('result').hidden = true;
  saved.attempts = saved.attempts || {};
  saved.attempts[levelIndex] = attempts() + 1;
  persist();
  renderAttempts();
  scene.play(program);
  $('play').disabled = true;
});

$('reset').addEventListener('click', () => {
  $('result').hidden = true;
  scene.reset(program);
  $('play').disabled = false;
  renderSteps();
});

$('speed').addEventListener('change', (e) => { scene.speed = +e.target.value; });

const sel = $('level');
LEVELS.forEach((l, i) => {
  const o = document.createElement('option');
  o.value = i;
  o.textContent = `${i + 1}. ${l.name}`;
  sel.appendChild(o);
});
sel.value = levelIndex;
sel.addEventListener('change', () => {
  persist();
  levelIndex = +sel.value;
  program = structuredClone(saved.programs?.[levelIndex] ?? DEFAULT_PROGRAM);
  if (textMode) $('program-text').value = programToText(program);
  loadLevel();
});

function loadLevel() {
  $('hint').textContent = LEVELS[levelIndex].hint;
  $('result').hidden = true;
  $('play').disabled = false;
  persist();
  renderSteps();
  renderAttempts();
  scene.setLevel(LEVELS[levelIndex], program);
}

$('r-vy').textContent = SAFE_VY;
$('r-vx').textContent = SAFE_VX;
$('r-ang').textContent = SAFE_ANGLE;

// ---------- telemetria e resultado ----------
scene.on('ready', loadLevel);
scene.on('tick', (f) => {
  const vx = f.vel.x, vy = f.vel.y, ang = f.angleDeg;
  const alt = f.bottomY - LEVELS[levelIndex].target.top;
  const warn = (bad) => (bad ? ' class="warn"' : '');
  $('telemetry').innerHTML = `
    <span>tempo <b>${(f.t / 1000).toFixed(2)} s</b></span>
    <span>vel. vertical <b${warn(-vy > SAFE_VY)}>${vy.toFixed(2)} m/s</b></span>
    <span>vel. horizontal <b${warn(Math.abs(vx) > SAFE_VX)}>${vx.toFixed(2)} m/s</b></span>
    <span>inclinação <b${warn(Math.abs(ang) > SAFE_ANGLE)}>${ang.toFixed(1)}°</b></span>
    <span>altura sobre o alvo <b>${alt.toFixed(1)} m</b></span>
    <span>combustível <b${warn(f.fuel <= 0)}>${Math.max(0, f.fuel).toFixed(1)} / ${f.fuelMax}</b></span>`;
  if (f.activeStep !== currentStep) {
    currentStep = f.activeStep;
    if (!textMode) highlightStep(currentStep, scene.running);
  }
});
scene.on('end', (f) => {
  lastResult = f;
  if (f.status === 'landed') {
    saved.wins = saved.wins || {};
    saved.bestSteps = saved.bestSteps || {};
    if (!saved.wins[levelIndex]) saved.wins[levelIndex] = attempts();
    const steps = f.program.length;
    if (!saved.bestSteps[levelIndex] || steps < saved.bestSteps[levelIndex]) saved.bestSteps[levelIndex] = steps;
    persist();
    renderAttempts();
  }
  const r = $('result');
  r.className = 'result ' + (f.status === 'landed' ? 'ok' : 'bad');
  r.innerHTML = f.status === 'landed'
    ? `🚀 ${f.message}<small>Tentativa ${attempts()} · ${f.program.length} etapas · Tempo ${(f.t / 1000).toFixed(1)} s · combustível restante ${Math.max(0, f.fuel).toFixed(1)} de ${f.fuelMax}</small>`
    : `${f.status === 'crashed' ? '💥' : '⚠️'} ${f.message}<small>Tentativa ${attempts()}. ${f.fuel <= 0 ? 'O combustível acabou durante o voo. ' : ''}Ajuste o programa e tente de novo.</small>`;
  r.hidden = false;
  $('play').disabled = false;
  currentStep = -1;
  if (!textMode) highlightStep(-1, false);
});

// Exposto para testes no navegador
window.__jpm = { scene, LEVELS, Flight, get lastResult() { return lastResult; } };
