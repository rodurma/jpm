// Constantes do jogo. Valores marcados com "palpite" ainda podem ser ajustados.

export const PX_PER_M = 10;        // escala de desenho: 10 px = 1 m
export const WORLD_W = 96;         // largura do mundo em metros
export const WORLD_H = 60;         // altura do mundo em metros
export const STEP_MS = 5;          // passo fixo da física (200 Hz) para resultados reproduzíveis

export const GRAVITY = 3.0;        // m/s² (palpite: entre a Lua e Marte)
export const THRUST_RATIO = 0.75;  // empuxo de cada motor em relação ao peso da nave (palpite)

export const SHIP_W = 4;           // metros
export const SHIP_H = 1.6;         // metros
export const POD_W = 0.9;          // largura de cada motor (pod) nas pontas

// Critérios de pouso seguro (palpite)
export const SAFE_VY = 2.0;        // velocidade vertical máxima no toque (m/s)
export const SAFE_VX = 1.0;        // velocidade horizontal máxima no toque (m/s)
export const SAFE_ANGLE = 10;      // inclinação máxima no toque (graus)
export const SETTLE_MS = 1000;     // tempo parado na plataforma para confirmar o pouso
export const TIMEOUT_AFTER_MS = 30000; // tempo extra após o fim do programa

// Fases. Coordenadas em metros, y para cima a partir do chão.
// Plataformas e rochas são colunas que vão do chão até "top".
//
// fuel: combustível da fase em "motor-segundos". Um motor ligado por 1 s gasta 1;
// os dois motores juntos por 1 s gastam 2. Sem combustível os motores não ligam mais.
// Para balancear, mude só esse número. Referência: a solução que encontramos para
// cada fase gasta o valor em "solucaoRef" (deixe fuel acima disso para ser possível).
export const LEVELS = [
  {
    name: 'Salto curto',
    hint: 'Decole, incline a nave para a direita, acelere e depois freie.',
    fuel: 40,        // solucaoRef: 24,3
    start: { x: 6, w: 12, top: 6 },
    target: { x: 72, w: 14, top: 6 },
    rocks: [],
  },
  {
    name: 'Sobre o muro',
    hint: 'Ganhe altura antes de cruzar o muro.',
    fuel: 36,        // solucaoRef: 27,7
    start: { x: 5, w: 12, top: 4 },
    target: { x: 74, w: 14, top: 8 },
    rocks: [{ x: 42, w: 6, top: 16 }],
  },
  {
    name: 'Descida no vale',
    hint: 'Comece do alto e desça com cuidado numa plataforma pequena.',
    fuel: 32,        // solucaoRef: 26,8
    start: { x: 3, w: 12, top: 24 },
    target: { x: 78, w: 12, top: 3 },
    rocks: [{ x: 46, w: 6, top: 14 }],
  },
  {
    name: 'Reabastecer no caminho',
    hint: 'O tanque não chega até o fim: passe pelo galão ⛽ para encher 100% e siga até a plataforma.',
    fuel: 20,        // solucaoRef: 30,1 no total, ~15,5 até o galão
    start: { x: 2, w: 10, top: 4 },
    target: { x: 80, w: 12, top: 10 },
    rocks: [
      { x: 18, w: 5, top: 20 },
      { x: 30, w: 22, bottom: 34, top: 40 },
      { x: 56, w: 5, top: 24 },
      { x: 66, w: 8, bottom: 32, top: 36 },
    ],
    // required: só vale pousar depois de pegar o galão
    pickups: [{ x: 46, y: 30, r: 1.2, required: true }],
  },
];

export const DEFAULT_PROGRAM = [
  { m1: true, m2: true, ms: 4500 },
  { m1: true, m2: false, ms: 100 },
  { m1: true, m2: true, ms: 5000 },
];
