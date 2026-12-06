// Conversão do programa de voo para texto e de volta.

export function describeStep(s) {
  if (s.m1 && s.m2) return `Motor 1 e Motor 2 ligados por ${s.ms} ms`;
  if (s.m1) return `Motor 1 ligado por ${s.ms} ms`;
  if (s.m2) return `Motor 2 ligado por ${s.ms} ms`;
  return `Motores desligados por ${s.ms} ms`;
}

export function programToText(program) {
  return program.map(describeStep).join('\n');
}

// Aceita linhas como "Motor 1 e motor 2 ligados por 4500 ms", "M1 100ms",
// "motores desligados por 800 ms" ou "1+2 4500".
export function parseProgram(text) {
  const steps = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#')) continue;
    const line = raw.toLowerCase();
    const dur = line.match(/(\d+(?:[.,]\d+)?)\s*(ms|s)?\s*$/) || line.match(/(\d+(?:[.,]\d+)?)\s*(ms|s)\b/);
    if (!dur) throw new Error(`Linha ${i + 1}: não achei a duração (ex.: "por 500 ms").`);
    let ms = parseFloat(dur[1].replace(',', '.'));
    if (dur[2] === 's') ms *= 1000;
    ms = Math.round(ms);
    const rest = line.slice(0, dur.index);
    const off = /deslig|nenhum|parad|espera|aguard/.test(rest);
    const m1 = !off && /(motor|m)\s*1|\b1\b/.test(rest);
    const m2 = !off && /(motor|m)\s*2|\b2\b/.test(rest);
    if (!off && !m1 && !m2) throw new Error(`Linha ${i + 1}: diga qual motor (1, 2 ou os dois) ou "desligados".`);
    if (ms <= 0) throw new Error(`Linha ${i + 1}: a duração precisa ser maior que zero.`);
    if (ms > 60000) throw new Error(`Linha ${i + 1}: o máximo por passo é 60000 ms.`);
    steps.push({ m1, m2, ms });
  }
  return steps;
}
