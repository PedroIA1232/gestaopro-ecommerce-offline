import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { criarBancoSqlite } from '../src/dados/sqlite.js';
import { ErroDuplicado } from '../src/dados/esquema.js';

for (const [nome, criar] of [['memória', () => criarBancoMemoria()], ['SQLite', () => criarBancoSqlite(':memory:')]]) {
  test(`banco (${nome}): grava, lê, filtra e apaga`, () => {
    const db = criar();
    const b = db.inserir('bikes', { marca: 'Rota', modelo: 'X', fotos: ['a.jpg'], disponivel: true, preco_vista: 100 });
    assert.equal(b.id, 1);
    assert.deepEqual(b.fotos, ['a.jpg']);
    assert.equal(b.disponivel, true);
    db.inserir('bikes', { marca: 'Vento', disponivel: false });
    assert.equal(db.listar('bikes', { disponivel: true }).length, 1);
    db.atualizar('bikes', 1, { preco_vista: 200 });
    assert.equal(db.obter('bikes', 1).preco_vista, 200);
    assert.equal(db.remover('bikes', { marca: 'Vento' }), 1);
    assert.equal(db.listar('bikes').length, 1);
  });

  test(`banco (${nome}): não aceita telefone nem mensagem repetidos`, () => {
    const db = criar();
    db.inserir('clientes', { telefone: '5511999990000' });
    assert.throws(() => db.inserir('clientes', { telefone: '5511999990000' }), ErroDuplicado);
    db.inserir('mensagens', { conversa_id: 1, ext_id: 'abc' });
    assert.throws(() => db.inserir('mensagens', { conversa_id: 1, ext_id: 'abc' }), ErroDuplicado);
    db.inserir('mensagens', { conversa_id: 1, ext_id: null });
    db.inserir('mensagens', { conversa_id: 1, ext_id: null });
  });
}
