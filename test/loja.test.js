import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarLoja } from '../src/app/loja.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { criarBancoSqlite } from '../src/dados/sqlite.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';

function montar({ interpretar, banco = criarBancoMemoria() } = {}) {
  let agora = Date.parse('2026-12-15T10:00:00-03:00');
  const enviadas = [];
  const loja = criarLoja({
    banco,
    interpretar: interpretar ?? (async (textos, ctx) => interpretarPorRegras(textos, ctx)),
    canal: { enviar: async (telefone, m) => { enviadas.push({ telefone, ...m }); } },
    agora: () => agora,
    esperaMs: 5000,
  });
  loja.salvarRespostas({ nome_loja: 'Loja Teste', entrega: 'Entregamos na cidade.' });
  loja.salvarBike({ marca: 'Rota', modelo: 'Trilha', tipo: 'mtb', aro: '29', tamanho: 'M', marchas: 21, preco_vista: 250000, parcelas: 10, parcela_valor: 26000, fotos: ['/f/1.svg'] });
  const passar = (ms) => { agora += ms; };
  const cliente = (texto, extra = {}) => loja.receberMensagem({ telefone: '5511988887777', nome: 'Ana', texto, ...extra });
  return { loja, banco, enviadas, passar, cliente };
}

const lotesDoRobo = (banco) => new Set(banco.listar('mensagens', { autor: 'robo' }).map((m) => m.lote)).size;

test('caso 1: três mensagens seguidas recebem uma resposta só', async () => {
  const { loja, banco, passar, cliente } = montar();
  cliente('oi', { ext_id: 'a' }); passar(1000);
  cliente('quero bike pra trilha', { ext_id: 'b' }); passar(1000);
  cliente('tenho 1,70', { ext_id: 'c' });
  await loja.processarPendentes();
  assert.equal(lotesDoRobo(banco), 0, 'ainda esperando o cliente terminar');
  passar(5000);
  await loja.processarPendentes();
  await loja.processarPendentes();
  assert.equal(lotesDoRobo(banco), 1);
  const resposta = banco.listar('mensagens', { autor: 'robo' });
  assert.equal(resposta.length, 1);
  assert.match(resposta[0].texto, /investir/);
  assert.doesNotMatch(resposta[0].texto, /altura/i, 'altura já foi dita');
});

test('caso 2: Pedro responde enquanto a IA pensa, e o robô desiste', async () => {
  let liberar;
  const lenta = (textos, ctx) => new Promise((ok) => { liberar = () => ok(interpretarPorRegras(textos, ctx)); });
  const { loja, banco, passar, cliente, enviadas } = montar({ interpretar: lenta });
  const { conversa_id } = cliente('oi, quero uma bike', { ext_id: 'x' });
  passar(6000);
  const processando = loja.processarPendentes();
  await new Promise((r) => setTimeout(r, 5));
  await loja.responderComoPedro(conversa_id, 'Oi Ana, aqui é o Pedro!');
  liberar();
  await processando;
  assert.equal(banco.listar('mensagens', { autor: 'robo' }).length, 0);
  assert.equal(enviadas.length, 1);
  assert.equal(enviadas[0].texto, 'Oi Ana, aqui é o Pedro!');
});

test('caso 6: a mesma mensagem recebida duas vezes é processada uma vez só', async () => {
  const { loja, banco, passar, cliente } = montar();
  const r1 = cliente('oi', { ext_id: 'msg-1' });
  const r2 = cliente('oi', { ext_id: 'msg-1' });
  assert.equal(r1.duplicada, false);
  assert.equal(r2.duplicada, true);
  assert.equal(banco.listar('mensagens', { direcao: 'entrada' }).length, 1);
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.listar('mensagens', { autor: 'robo' }).length, 1);
});

test('não responde grupo', async () => {
  const { loja, banco, passar, cliente } = montar();
  const r = cliente('oi', { grupo: true });
  assert.equal(r.ignorada, 'grupo');
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.listar('mensagens').length, 0);
  assert.equal(banco.listar('clientes').length, 0);
});

test('Pedro respondeu: robô fica calado na conversa até ser religado', async () => {
  const { loja, banco, passar, cliente } = montar();
  const { conversa_id } = cliente('oi', { ext_id: '1' });
  await loja.responderComoPedro(conversa_id, 'Oi!');
  cliente('quero bike pra trilha', { ext_id: '2' });
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.listar('mensagens', { autor: 'robo' }).length, 0);

  loja.ligarRoboNaConversa(conversa_id, true);
  cliente('tenho 1,70 e até 3 mil', { ext_id: '3' });
  passar(6000);
  await loja.processarPendentes();
  const robo = banco.listar('mensagens', { autor: 'robo' });
  assert.ok(robo.length >= 1);
  assert.match(robo.map((m) => m.texto).join(), /Rota Trilha/, 'usou o que já sabia + a nova mensagem');
});

test('robô desligado no topo: mensagens ficam para o Pedro', async () => {
  const { loja, banco, passar, cliente } = montar();
  loja.salvarRobo({ modo: 'desligado' });
  const { conversa_id } = cliente('oi', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.listar('mensagens', { autor: 'robo' }).length, 0);
  assert.equal(banco.obter('conversas', conversa_id).aguardando_pedro, true);
});

test('CRM: cliente entra sozinho e o robô só move de Novo para Escolhendo', async () => {
  const { loja, banco, passar, cliente } = montar();
  cliente('bike pra trilha, 1,70, aro 29, até 3 mil', { ext_id: '1' });
  let c = banco.listar('clientes')[0];
  assert.equal(c.nome, 'Ana');
  assert.equal(c.etapa, 'Novo');
  passar(6000);
  await loja.processarPendentes();
  c = banco.obter('clientes', c.id);
  assert.equal(c.etapa, 'Escolhendo');
  assert.match(c.procura, /MTB/);

  loja.atualizarCliente(c.id, { etapa: 'Negociando' });
  cliente('tem mais opções?', { ext_id: '2' });
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.obter('clientes', c.id).etapa, 'Negociando', 'robô não mexe em outra etapa');
});

test('fechamento: avisa o Pedro, cria alerta e para na conversa', async () => {
  const { loja, banco, passar, cliente } = montar();
  const { conversa_id } = cliente('vou levar', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  const conv = banco.obter('conversas', conversa_id);
  assert.equal(conv.robo_ativo, false);
  assert.equal(conv.aguardando_pedro, true);
  assert.match(loja.listarAlertas()[0].texto, /Ana quer fechar/);
});

test('caso 3 no fluxo: "não vou levar" não chama o Pedro', async () => {
  const { loja, banco, passar, cliente } = montar();
  const { conversa_id } = cliente('não vou levar não', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.obter('conversas', conversa_id).robo_ativo, true);
  assert.equal(loja.listarAlertas().length, 0);
});

test('IA com falha: alerta no painel e mensagens ficam para o Pedro', async () => {
  const { loja, banco, passar, cliente } = montar({ interpretar: async () => { throw new Error('fora do ar'); } });
  const { conversa_id } = cliente('oi', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.listar('mensagens', { autor: 'robo' }).length, 0);
  assert.equal(banco.obter('conversas', conversa_id).aguardando_pedro, true);
  assert.equal(loja.listarAlertas()[0].tipo, 'falha_ia');
});

test('IA devolvendo formato errado conta como falha', async () => {
  const { loja, banco, passar, cliente } = montar({ interpretar: async () => ({ intencoes: ['dar_desconto_de_90'] }) });
  cliente('oi', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.listar('mensagens', { autor: 'robo' }).length, 0);
  assert.equal(loja.listarAlertas()[0].tipo, 'falha_ia');
});

test('sob consulta: fila do Pedro, ele lança preço e toca em Enviar', async () => {
  const { loja, banco, passar, cliente, enviadas } = montar();
  cliente('vocês têm Scott aro 29? tenho 1,80 e até 5 mil', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  const [consulta] = loja.listarConsultas();
  assert.equal(consulta.status, 'pendente');
  assert.match(consulta.pedido, /Scott/);

  const r = await loja.enviarConsulta(consulta.id, {
    marca: 'Scott', modelo: 'Scale 970', tipo: 'mtb', aro: '29', tamanho: 'G', marchas: 12,
    preco_vista: 480000, parcelas: 10, parcela_valor: 50000, fotos: ['/f/s.jpg'],
  });
  assert.equal(r.ok, true);
  const ultima = enviadas.find((m) => m.texto.includes('consultou'));
  assert.match(ultima.texto, /Scott Scale 970/);
  assert.match(ultima.texto, /R\$ 4\.800,00/);
  assert.equal(loja.listarConsultas().length, 0, 'saiu da fila');
  const bike = banco.obter('bikes', r.bike.id);
  assert.equal(bike.disponivel, false, 'consultada fica salva mas não volta a ser oferecida sozinha');
});

test('consulta com parcelado errado é recusada e nada é enviado', async () => {
  const { loja, passar, cliente, enviadas } = montar();
  cliente('quero bike elétrica', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  const antes = enviadas.length;
  const [c] = loja.listarConsultas();
  const r = await loja.enviarConsulta(c.id, { marca: 'X', modelo: 'E', tipo: 'eletrica', preco_vista: 900000, parcelas: 10, parcela_valor: 1000 });
  assert.equal(r.ok, false);
  assert.equal(enviadas.length, antes);
});

test('áudio: avisa que recebeu e chama o Pedro', async () => {
  const { loja, passar, cliente, enviadas } = montar();
  cliente('', { ext_id: '1', tipo: 'audio' });
  passar(6000);
  await loja.processarPendentes();
  assert.match(enviadas[0].texto, /áudio/);
  assert.match(loja.listarAlertas()[0].texto, /áudio/);
});

test('apagar cliente remove conversa, mensagens e consultas', async () => {
  const { loja, banco, passar, cliente } = montar();
  cliente('quero bike elétrica', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  const [c] = banco.listar('clientes');
  loja.removerCliente(c.id);
  for (const t of ['clientes', 'conversas', 'mensagens', 'consultas', 'alertas']) assert.equal(banco.listar(t).length, 0, t);
});

test('bike com parcelado menor que à vista não é salva', () => {
  const { loja } = montar();
  const r = loja.salvarBike({ marca: 'A', modelo: 'B', tipo: 'mtb', preco_vista: 100000, parcelas: 10, parcela_valor: 5000 });
  assert.equal(r.ok, false);
  assert.equal(loja.listarBikes().length, 1);
});

test('funciona igual com o banco SQLite', async () => {
  const { loja, banco, passar, cliente } = montar({ banco: criarBancoSqlite(':memory:') });
  cliente('bike pra trilha, 1,70, aro 29, até 3 mil', { ext_id: '1' });
  cliente('bike pra trilha, 1,70, aro 29, até 3 mil', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  assert.equal(banco.listar('mensagens', { direcao: 'entrada' }).length, 1);
  assert.equal(lotesDoRobo(banco), 1);
  assert.equal(loja.listarClientes()[0].etapa, 'Escolhendo');
});

test('o leitor recebe o histórico da conversa e o que já se sabe do cliente', async () => {
  const vistos = [];
  const { loja, passar, cliente } = montar({ interpretar: async (t, ctx) => { vistos.push(ctx); return interpretarPorRegras(t, ctx); } });
  cliente('quero bike pra trilha', { ext_id: '1' });
  passar(6000);
  await loja.processarPendentes();
  cliente('tenho 1,70', { ext_id: '2' });
  passar(6000);
  await loja.processarPendentes();
  const ctx = vistos.at(-1);
  assert.equal(ctx.perfil.uso, 'mtb');
  assert.deepEqual(ctx.historico.map((m) => m.autor), ['cliente', 'robo']);
});
