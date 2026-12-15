// Banco em memória, com a mesma interface do SQLite. Usado nos testes e na demonstração do navegador.
import { ESQUEMA, UNICOS, ErroDuplicado } from './esquema.js';

const copiar = (o) => (o === undefined ? undefined : structuredClone(o));

export function criarBancoMemoria({ inicial = null, aoMudar = null } = {}) {
  const tabelas = {};
  const proximo = {};
  for (const t of Object.keys(ESQUEMA)) { tabelas[t] = new Map(); proximo[t] = 1; }
  if (inicial) {
    for (const [t, linhas] of Object.entries(inicial.tabelas ?? {})) {
      if (!tabelas[t]) continue;
      for (const l of linhas) tabelas[t].set(l.id, l);
      proximo[t] = inicial.proximo?.[t] ?? (Math.max(0, ...linhas.map((l) => l.id)) + 1);
    }
  }
  const avisar = () => aoMudar?.();
  const limpar = (t, obj) => {
    const out = {};
    for (const k of Object.keys(ESQUEMA[t])) if (obj[k] !== undefined) out[k] = copiar(obj[k]);
    return out;
  };
  const confere = (t, linha, ignorarId) => {
    for (const cols of UNICOS[t] ?? []) {
      if (cols.some((c) => linha[c] === null || linha[c] === undefined)) continue;
      for (const outra of tabelas[t].values()) {
        if (outra.id !== ignorarId && cols.every((c) => outra[c] === linha[c])) {
          throw new ErroDuplicado(`${t}: ${cols.join('+')} repetido`);
        }
      }
    }
  };
  const bate = (l, filtro) => Object.entries(filtro).every(([k, v]) => l[k] === v);

  return {
    inserir(t, obj) {
      const linha = { id: proximo[t], ...limpar(t, obj) };
      confere(t, linha);
      proximo[t] += 1;
      tabelas[t].set(linha.id, linha);
      avisar();
      return copiar(linha);
    },
    atualizar(t, id, campos) {
      const atual = tabelas[t].get(id);
      if (!atual) return null;
      const nova = { ...atual, ...limpar(t, campos) };
      confere(t, nova, id);
      tabelas[t].set(id, nova);
      avisar();
      return copiar(nova);
    },
    obter(t, id) { return copiar(tabelas[t].get(Number(id))) ?? null; },
    listar(t, filtro = {}) {
      return [...tabelas[t].values()].filter((l) => bate(l, filtro)).sort((a, b) => a.id - b.id).map(copiar);
    },
    remover(t, filtro) {
      let n = 0;
      for (const [id, l] of tabelas[t]) if (bate(l, filtro)) { tabelas[t].delete(id); n += 1; }
      if (n) avisar();
      return n;
    },
    transacao(fn) { return fn(); },
    exportar() {
      const out = { tabelas: {}, proximo: { ...proximo } };
      for (const t of Object.keys(tabelas)) out.tabelas[t] = [...tabelas[t].values()];
      return out;
    },
  };
}
