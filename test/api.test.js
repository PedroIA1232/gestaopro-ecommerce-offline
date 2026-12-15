import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarApi } from '../src/app/api.js';
import { criarLoja } from '../src/app/loja.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';

function montar() {
  let agora = Date.parse('2026-12-15T10:00:00-03:00');
  const loja = criarLoja({ banco: criarBancoMemoria(), interpretar: async (t, c) => interpretarPorRegras(t, c), agora: () => agora, esperaMs: 1000 });
  const api = criarApi({ loja, conferirSenha: (s) => s === 'segredo', salvarFoto: async () => '/uploads/x.jpg', agora: () => agora });
  const chamar = (metodo, caminho, corpo, token) => api.tratar({ metodo, caminho, corpo, token });
  return { api, chamar, loja, passar: (ms) => { agora += ms; } };
}

test('sem login, o painel não mostra nada', async () => {
  const { chamar } = montar();
  assert.equal((await chamar('GET', '/api/bikes')).status, 401);
  assert.equal((await chamar('GET', '/api/clientes', null, 'token-inventado')).status, 401);
});

test('senha errada não entra; senha certa entra', async () => {
  const { chamar } = montar();
  assert.equal((await chamar('POST', '/api/login', { senha: 'errada' })).status, 401);
  const r = await chamar('POST', '/api/login', { senha: 'segredo' });
  assert.equal(r.status, 200);
  assert.ok(r.token);
  assert.equal((await chamar('GET', '/api/bikes', null, r.token)).status, 200);
  await chamar('POST', '/api/logout', null, r.token);
  assert.equal((await chamar('GET', '/api/bikes', null, r.token)).status, 401);
});

test('muitas senhas erradas seguidas bloqueiam por um tempo', async () => {
  const { chamar, passar } = montar();
  for (let i = 0; i < 10; i += 1) await chamar('POST', '/api/login', { senha: 'x' });
  assert.equal((await chamar('POST', '/api/login', { senha: 'segredo' })).status, 429);
  passar(16 * 60 * 1000);
  assert.equal((await chamar('POST', '/api/login', { senha: 'segredo' })).status, 200);
});

test('cadastro de bike com parcelado errado volta com a explicação', async () => {
  const { chamar } = montar();
  const { token } = await chamar('POST', '/api/login', { senha: 'segredo' });
  const r = await chamar('POST', '/api/bikes', { marca: 'A', modelo: 'B', tipo: 'mtb', preco_vista: 100000, parcelas: 10, parcela_valor: 5000 }, token);
  assert.equal(r.status, 400);
  assert.match(r.json.erro, /parcelado/);
});

test('simulador conversa com o robô pelo painel', async () => {
  const { chamar, loja, passar } = montar();
  const { token } = await chamar('POST', '/api/login', { senha: 'segredo' });
  await chamar('POST', '/api/respostas', { nome_loja: 'Loja X' }, token);
  const r = await chamar('POST', '/api/simulador', { telefone: '11 99999-0000', nome: 'Teste', texto: 'oi' }, token);
  assert.equal(r.status, 200);
  passar(2000);
  await loja.processarPendentes();
  const conv = await chamar('GET', `/api/conversas/${r.json.conversa_id}`, null, token);
  assert.match(conv.json.mensagens.at(-1).texto, /assistente virtual da Loja X/);
});

test('rota desconhecida dá 404', async () => {
  const { chamar } = montar();
  const { token } = await chamar('POST', '/api/login', { senha: 'segredo' });
  assert.equal((await chamar('GET', '/api/nada', null, token)).status, 404);
});

test('CRM: criar cliente pelo painel, telefone repetido recusado, resumo', async () => {
  const { chamar } = montar();
  const { token } = await chamar('POST', '/api/login', { senha: 'segredo' });
  const r = await chamar('POST', '/api/clientes', { nome: 'Carla', telefone: '(11) 98888-1234' }, token);
  assert.equal(r.status, 200);
  assert.equal(r.json.telefone, '5511988881234');
  const repetido = await chamar('POST', '/api/clientes', { nome: 'Outra', telefone: '11988881234' }, token);
  assert.equal(repetido.status, 409);
  assert.match(repetido.json.erro, /já está cadastrado/);
  const resumo = await chamar('GET', '/api/crm/resumo', null, token);
  assert.equal(resumo.json.por_etapa.Novo, 1);
});
