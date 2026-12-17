// Cópia diária automática: um arquivo por dia na pasta data/copias, guardando as últimas 14.
import fs from 'node:fs';
import path from 'node:path';
import { dataEmSaoPaulo } from '../core/horario.js';

export function fazerCopiaDoDia({ loja, pasta, agora = Date.now(), manter = 14 }) {
  fs.mkdirSync(pasta, { recursive: true });
  const arquivo = path.join(pasta, `copia-${dataEmSaoPaulo(agora)}.json`);
  let criada = false;
  if (!fs.existsSync(arquivo)) {
    const temp = `${arquivo}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(loja.copiaDeSeguranca()));
    fs.renameSync(temp, arquivo);
    criada = true;
  }
  const todas = fs.readdirSync(pasta).filter((n) => /^copia-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  for (const velha of todas.slice(0, Math.max(0, todas.length - manter))) fs.rmSync(path.join(pasta, velha));
  return { arquivo, criada };
}
