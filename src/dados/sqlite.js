// Banco SQLite (arquivo no disco). Usa o SQLite que já vem no Node 22, sem instalar nada.
import { DatabaseSync } from 'node:sqlite';
import { ESQUEMA, UNICOS, ErroDuplicado } from './esquema.js';

const TIPO_SQL = { text: 'TEXT', int: 'INTEGER', bool: 'INTEGER', json: 'TEXT' };

export function criarBancoSqlite(arquivo) {
  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  for (const [t, cols] of Object.entries(ESQUEMA)) {
    const defs = Object.entries(cols).map(([c, tipo]) => `${c} ${TIPO_SQL[tipo]}`).join(', ');
    db.exec(`CREATE TABLE IF NOT EXISTS ${t} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${defs})`);
    for (const [c, tipo] of Object.entries(cols)) {
      const existe = db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = ?`).get(c);
      if (!existe) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${TIPO_SQL[tipo]}`);
    }
    for (const grupo of UNICOS[t] ?? []) {
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS u_${t}_${grupo.join('_')} ON ${t} (${grupo.join(', ')})`);
    }
  }
  db.exec('CREATE INDEX IF NOT EXISTS i_mensagens_conversa ON mensagens (conversa_id)');
  db.exec('CREATE INDEX IF NOT EXISTS i_conversas_cliente ON conversas (cliente_id)');

  const paraBanco = (t, obj) => {
    const out = {};
    for (const [c, tipo] of Object.entries(ESQUEMA[t])) {
      if (obj[c] === undefined) continue;
      const v = obj[c];
      if (v === null) out[c] = null;
      else if (tipo === 'bool') out[c] = v ? 1 : 0;
      else if (tipo === 'json') out[c] = JSON.stringify(v);
      else out[c] = v;
    }
    return out;
  };
  const doBanco = (t, linha) => {
    if (!linha) return null;
    const out = { id: linha.id };
    for (const [c, tipo] of Object.entries(ESQUEMA[t])) {
      const v = linha[c];
      if (v === null || v === undefined) out[c] = tipo === 'bool' ? false : null;
      else if (tipo === 'bool') out[c] = Boolean(v);
      else if (tipo === 'json') out[c] = JSON.parse(v);
      else out[c] = v;
    }
    return out;
  };
  const onde = (t, filtro) => {
    const conv = paraBanco(t, filtro);
    const ks = Object.keys(conv);
    return {
      sql: ks.length ? ` WHERE ${ks.map((k) => (conv[k] === null ? `${k} IS NULL` : `${k} = ?`)).join(' AND ')}` : '',
      valores: ks.filter((k) => conv[k] !== null).map((k) => conv[k]),
    };
  };
  const traduzErro = (e) => {
    if (String(e.message).includes('UNIQUE')) throw new ErroDuplicado(e.message);
    throw e;
  };

  const banco = {
    inserir(t, obj) {
      const v = paraBanco(t, obj);
      const ks = Object.keys(v);
      try {
        const r = ks.length
          ? db.prepare(`INSERT INTO ${t} (${ks.join(', ')}) VALUES (${ks.map(() => '?').join(', ')})`).run(...ks.map((k) => v[k]))
          : db.prepare(`INSERT INTO ${t} DEFAULT VALUES`).run();
        return banco.obter(t, Number(r.lastInsertRowid));
      } catch (e) { return traduzErro(e); }
    },
    atualizar(t, id, campos) {
      const v = paraBanco(t, campos);
      const ks = Object.keys(v);
      if (ks.length) {
        try {
          db.prepare(`UPDATE ${t} SET ${ks.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...ks.map((k) => v[k]), Number(id));
        } catch (e) { return traduzErro(e); }
      }
      return banco.obter(t, id);
    },
    obter(t, id) { return doBanco(t, db.prepare(`SELECT * FROM ${t} WHERE id = ?`).get(Number(id))); },
    listar(t, filtro = {}) {
      const w = onde(t, filtro);
      return db.prepare(`SELECT * FROM ${t}${w.sql} ORDER BY id`).all(...w.valores).map((l) => doBanco(t, l));
    },
    remover(t, filtro) {
      const w = onde(t, filtro);
      return Number(db.prepare(`DELETE FROM ${t}${w.sql}`).run(...w.valores).changes);
    },
    transacao(fn) {
      db.exec('BEGIN');
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    fechar() { db.close(); },
  };
  return banco;
}
