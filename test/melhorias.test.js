import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarLoja } from '../src/app/loja.js';
import { criarApi } from '../src/app/api.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { criarBancoSqlite } from '../src/dados/sqlite.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';

function montar(banco = criarBancoMemoria()) {
  let agora = Date.parse('2026-12-15T10:00:00-03:00');
  const enviadas = [];
  const loja = criarLoja({
    banco, interpretar: async (t, c) => interpretarPorRegras(t, c),
    canal: { enviar: async (tel, m) => { enviadas.push(m); } }, agora: () => agora, esperaMs: 1000,
  });
  loja.salvarRespostas({ nome_loja: 'Pedal Forte' });
  const bike = loja.salvarBike({ marca: 'Rota', modelo: 'Trilha', tipo: 'mtb', aro: '29', tamanho: 'M', marchas: 21, preco_vista: 250000, parcelas: 10, parcela_valor: 26000, fotos: ['/f/1.jpg'] }).bike;
  let n = 0;
  const falar = async (texto, tel = '5511988887777', nome = 'Ana') => {
    loja.receberMensagem({ telefone: tel, nome, texto, ext_id: String(n += 1) });
    agora += 2000;
    await loja.processarPendentes();
  };
  return { loja, banco, falar, enviadas, bike, passar: (ms) => { agora += ms; } };
}

test('mensagem que o robô não entendeu vai para a lista, e some ao resolver', async () => {
  const { loja, falar } = montar();
  await falar('oi');
  await falar('xyzzy plim plom');
  const lista = loja.listarNaoEntendidas();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].texto, 'xyzzy plim plom');
  assert.equal(lista[0].cliente, 'Ana');
  assert.equal(loja.estado().nao_entendidas, 1);
  loja.resolverNaoEntendida(lista[0].id);
  assert.equal(loja.listarNaoEntendidas().length, 0);
});

test('mensagem entendida não entra na lista', async () => {
  const { loja, falar } = montar();
  await falar('quero bike pra trilha');
  assert.equal(loja.listarNaoEntendidas().length, 0);
});

test('lembrete de retorno: aviso uma vez no dia marcado', async () => {
  const { loja, passar } = montar();
  const c = loja.criarCliente({ nome: 'Carla', telefone: '11988881234', proximo_contato: '2026-12-16' });
  await loja.processarPendentes();
  assert.equal(loja.listarAlertas().filter((a) => a.tipo === 'retorno').length, 0, 'ainda não é o dia');
  passar(86400000);
  await loja.processarPendentes();
  await loja.processarPendentes();
  const avisos = loja.listarAlertas().filter((a) => a.tipo === 'retorno');
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].texto, /Hoje é dia de retornar para Carla/);
  loja.atualizarCliente(c.id, { proximo_contato: '2026-12-16', etapa: 'Vendido' });
  loja.atualizarCliente(c.id, { proximo_contato: '2026-12-20' });
  passar(4 * 86400000);
  await loja.processarPendentes();
  assert.equal(loja.listarAlertas().filter((a) => a.tipo === 'retorno').length, 1, 'vendido não recebe lembrete');
});

test('Pedro manda bike do cadastro: preço do cadastro, foto, e o robô se cala', async () => {
  const { loja, falar, enviadas, bike } = montar();
  await falar('oi');
  const conv = loja.listarConversas()[0];
  enviadas.length = 0;
  await loja.enviarBikeNaConversa(conv.id, bike.id);
  assert.match(enviadas[0].texto, /R\$ 2\.500,00/);
  assert.deepEqual(enviadas[0].fotos, ['/f/1.jpg']);
  const depois = loja.obterConversa(conv.id);
  assert.equal(depois.robo_ativo, false);
  assert.equal(depois.mensagens.at(-1).autor, 'pedro');
  await assert.rejects(() => loja.enviarBikeNaConversa(conv.id, 999), /não encontrada/);
});

test('resultados do período', async () => {
  const { loja, falar } = montar();
  await falar('bike pra trilha, 1,70, até 3 mil');
  await falar('oi', '5511977776666', 'Bruno');
  await falar('quero levar', '5511977776666', 'Bruno');
  const bruno = loja.listarClientes().find((c) => c.nome === 'Bruno');
  loja.atualizarCliente(bruno.id, { etapa: 'Vendido', valor_venda: 250000 });
  const r = loja.resultados({ dias: 30 });
  assert.equal(r.conversas_novas, 2);
  assert.equal(r.atendidas, 2);
  assert.equal(r.so_robo, 1, 'a da Ana o robô resolveu sozinho; o Bruno chamou o Pedro');
  assert.equal(r.chamaram_pedro, 1);
  assert.deepEqual(r.vendas, { quantidade: 1, total_centavos: 250000 });
  assert.equal(r.bikes_mais_oferecidas[0].nome, 'Rota Trilha');
  assert.equal(r.por_dia.length, 30);
  assert.equal(r.por_dia.at(-1).recebidas, 3);
});

test('cópia de segurança traz todas as tabelas (memória e SQLite)', async () => {
  for (const banco of [criarBancoMemoria(), criarBancoSqlite(':memory:')]) {
    const { loja, falar } = montar(banco);
    await falar('oi');
    const b = loja.copiaDeSeguranca();
    assert.equal(b.tabelas.bikes.length, 1);
    assert.equal(b.tabelas.clientes.length, 1);
    assert.ok(b.tabelas.mensagens.length >= 2);
    assert.ok('nao_entendidas' in b.tabelas);
  }
});

test('rotas novas exigem login', async () => {
  const { loja } = montar();
  const api = criarApi({ loja, conferirSenha: (s) => s === 'x123456', salvarFoto: async () => '' });
  for (const [m, c] of [['GET', '/api/backup'], ['GET', '/api/resultados/30'], ['GET', '/api/robo/nao-entendidas'], ['POST', '/api/conversas/1/enviar-bike']]) {
    assert.equal((await api.tratar({ metodo: m, caminho: c })).status, 401, c);
  }
  const { token } = await api.tratar({ metodo: 'POST', caminho: '/api/login', corpo: { senha: 'x123456' } });
  assert.equal((await api.tratar({ metodo: 'GET', caminho: '/api/resultados/30', token })).status, 200);
  assert.equal((await api.tratar({ metodo: 'GET', caminho: '/api/resultados/12', token })).status, 404);
});
