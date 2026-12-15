import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarLeitorIA, ESQUEMA_IA } from '../src/ia/leitor.js';
import { validarClassificacao } from '../src/core/interpretar.js';

// Cliente falso da Anthropic: guarda o pedido e devolve a resposta combinada. Nada é cobrado.
function clienteFalso(resposta) {
  const pedidos = [];
  const criar = async (params, opcoes) => { pedidos.push({ params, opcoes }); return typeof resposta === 'function' ? resposta(params) : resposta; };
  return { pedidos, messages: { create: criar }, beta: { messages: { create: criar } } };
}
const ok = (obj) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(obj) }] });
const vazio = { intencoes: ['procura'], info: [], uso: null, altura_cm: null, aro: null, orcamento_reais: null, marca: null };

test('pede resposta no formato fixo e devolve a classificação do robô', async () => {
  const cli = clienteFalso(ok({ ...vazio, uso: 'mtb', altura_cm: 178, aro: '29', orcamento_reais: 3000 }));
  const ler = criarLeitorIA({ cliente: cli, modelo: 'claude-haiku-5-5' });
  const c = await ler(['quero bike pra trilha, 1,78, aro 29, até 3 mil'], { marcas: ['Scott'], perfil: {}, historico: [] });
  assert.equal(c.orcamento_centavos, 300000, 'reais viram centavos');
  assert.equal(validarClassificacao(c).ok, true);
  const p = cli.pedidos[0].params;
  assert.equal(p.model, 'claude-haiku-5-5');
  assert.equal(p.output_config.format.type, 'json_schema');
  assert.deepEqual(p.output_config.format.schema, ESQUEMA_IA);
  assert.equal(p.output_config.effort, 'low');
});

test('o esquema não deixa a IA devolver preço de bike nem texto para o cliente', () => {
  const campos = Object.keys(ESQUEMA_IA.properties);
  assert.ok(!campos.some((c) => /preco|parcela|resposta|texto|mensagem/.test(c)), campos.join());
  assert.equal(ESQUEMA_IA.additionalProperties, false);
});

test('no modelo Opus usa a troca automática de modelo em caso de recusa', async () => {
  const cli = clienteFalso(ok(vazio));
  await criarLeitorIA({ cliente: cli, modelo: 'claude-opus-5-5' })(['oi'], {});
  const p = cli.pedidos[0].params;
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(p.fallbacks, 'default');
});

test('manda o histórico e o que já se sabe, com o texto do cliente marcado como dado', async () => {
  const cli = clienteFalso(ok(vazio));
  await criarLeitorIA({ cliente: cli, modelo: 'claude-haiku-5-5' })(['e de aro 29?'], {
    perfil: { uso: 'mtb' }, historico: [{ autor: 'cliente', texto: 'quero bike pra trilha' }, { autor: 'robo', texto: 'Qual sua altura?' }],
  });
  const conteudo = cli.pedidos[0].params.messages[0].content;
  assert.match(conteudo, /quero bike pra trilha/);
  assert.match(conteudo, /"uso":"mtb"/);
  assert.match(conteudo, /<mensagens_novas>[\s\S]*e de aro 29\?[\s\S]*<\/mensagens_novas>/);
});

test('recusa, resposta cortada, JSON quebrado ou demora viram erro (a conversa vai para o Pedro)', async () => {
  const casos = [
    { stop_reason: 'refusal', content: [] },
    { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"intencoes":' }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'não sei' }] },
  ];
  for (const r of casos) {
    await assert.rejects(criarLeitorIA({ cliente: clienteFalso(r), modelo: 'claude-haiku-5-5' })(['oi'], {}), r.stop_reason);
  }
  const lento = { messages: { create: () => new Promise(() => {}) }, beta: { messages: { create: () => new Promise(() => {}) } } };
  await assert.rejects(criarLeitorIA({ cliente: lento, modelo: 'claude-haiku-5-5', limiteMs: 50 })(['oi'], {}), /demorou/);
});

test('aro e altura absurdos da IA são barrados pela conferência', async () => {
  const cli = clienteFalso(ok({ ...vazio, altura_cm: 950 }));
  const c = await criarLeitorIA({ cliente: cli, modelo: 'claude-haiku-5-5' })(['oi'], {});
  assert.equal(validarClassificacao(c).ok, false);
});

test('o modelo padrão é o Sonnet 5.5 (escolha do Pedro) e também tem a troca automática', async () => {
  const cli = clienteFalso(ok(vazio));
  await criarLeitorIA({ cliente: cli })(['oi'], {});
  const p = cli.pedidos[0].params;
  assert.equal(p.model, 'claude-sonnet-5-5');
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(p.fallbacks, 'default');
});
