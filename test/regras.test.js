import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidir } from '../src/core/regras.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';
import { CONFIG_PADRAO } from '../src/core/config.js';

const config = structuredClone(CONFIG_PADRAO);
config.respostas.nome_loja = 'Bike Loja Teste';
config.respostas.entrega = 'Entregamos na cidade em até 2 dias.';

const bike = (id, extra) => ({
  id, marca: 'Rota', modelo: `Modelo ${id}`, tipo: 'mtb', aro: '29', tamanho: 'M', marchas: 21,
  fotos: [`/f/${id}.jpg`], preco_vista: 200000, parcelas: 10, parcela_valor: 21000,
  condicao: 'nova', disponivel: true, vendida: false, estado: '', ...extra,
});
const bikes = [
  bike(1, { preco_vista: 180000, parcela_valor: 19000 }),
  bike(2, { preco_vista: 250000, parcela_valor: 26000 }),
  bike(3, { preco_vista: 290000, parcela_valor: 30000 }),
  bike(4, { preco_vista: 260000, parcela_valor: 27000, disponivel: false }),
  bike(5, { preco_vista: 270000, parcela_valor: 28000, tamanho: 'G' }),
  bike(6, { preco_vista: 120000, parcela_valor: 13000, tipo: 'urbana', aro: '26' }),
  bike(7, { preco_vista: 150000, parcela_valor: 16000, condicao: 'seminova', estado: 'Ótimo, pouco uso' }),
  bike(8, { preco_vista: 280000, parcela_valor: 29000 }),
  bike(9, { preco_vista: 100000, parcela_valor: 11000 }),
];

const rodar = (textos, extra = {}) => decidir({
  classificacao: interpretarPorRegras(textos, { marcas: ['Scott', 'Rota'] }),
  perfil: {}, bikes, config, primeiraResposta: true, ofertadas: [], ...extra,
});

test('primeira resposta se apresenta como assistente virtual, sem fingir ser o Pedro', () => {
  const d = rodar(['oi']);
  assert.equal(d.acao, 'perguntar');
  assert.match(d.mensagens[0].texto, /assistente virtual da Bike Loja Teste/);
  assert.doesNotMatch(d.mensagens[0].texto, /sou o pedro/i);
});

test('pergunta o que falta antes de oferecer', () => {
  const d = rodar(['quero uma bike pra trilha']);
  assert.equal(d.acao, 'perguntar');
  assert.match(d.mensagens[0].texto, /altura/i);
  assert.match(d.mensagens[0].texto, /investir/i);
  assert.equal(d.perfil.uso, 'mtb');
});

test('oferece até 3 bikes cadastradas, dentro do orçamento, do tamanho certo e disponíveis', () => {
  const d = rodar(['bike pra trilha, tenho 1,70, aro 29, até 2.800 reais']);
  assert.equal(d.acao, 'oferecer');
  assert.deepEqual(d.ofertadas, [8, 2, 1]);
  assert.ok(!d.ofertadas.includes(4), 'indisponível não entra');
  assert.ok(!d.ofertadas.includes(5), 'tamanho errado não entra');
  assert.ok(!d.ofertadas.includes(7), 'seminova só se pedir');
  const textos = d.mensagens.map((m) => m.texto).join('\n');
  assert.match(textos, /R\$ 2\.800,00/);
  assert.match(textos, /10x de R\$ 290,00/);
  assert.ok(d.mensagens.some((m) => m.fotos?.length));
  assert.equal(d.avancarEtapa, true);
});

test('preço sai do cadastro, mesmo que o cliente diga outro valor', () => {
  const d = rodar(['trilha, 1,70, aro 29, até 2.800 reais, a Modelo 8 sai por 1000 né?']);
  const textos = d.mensagens.map((m) => m.texto).join('\n');
  assert.doesNotMatch(textos, /R\$ 1\.000,00/);
  assert.match(textos, /R\$ 2\.800,00/);
});

test('"mais opções" mostra as que ainda não foram mandadas', () => {
  const perfil = { uso: 'mtb', altura_cm: 170, aro: '29', orcamento_centavos: 280000, perguntou_aro: true };
  const d = rodar(['tem mais opções?'], { perfil, ofertadas: [8, 2, 1], primeiraResposta: false });
  assert.equal(d.acao, 'oferecer');
  assert.deepEqual(d.ofertadas, [9]); // a 3 passa do orçamento
});

test('sem bike cadastrada para o perfil: anota e põe na fila do Pedro', () => {
  const d = rodar(['bike de trilha, 1,70, até 500 reais']);
  assert.equal(d.acao, 'consultar');
  assert.ok(d.consulta);
  assert.match(d.mensagens[0].texto, /Pedro/);
});

test('marca sob consulta vai para a fila "A consultar"', () => {
  const d = rodar(['vocês têm Scott aro 29?']);
  assert.equal(d.acao, 'consultar');
  assert.match(d.consulta.pedido, /Scott/);
});

test('elétrica é sob consulta', () => {
  assert.equal(rodar(['quero uma bike elétrica']).acao, 'consultar');
});

test('seminova mostra estado e valor', () => {
  const d = rodar(['tem bike usada?']);
  assert.equal(d.acao, 'oferecer');
  assert.deepEqual(d.ofertadas, [7]);
  assert.match(d.mensagens.map((m) => m.texto).join(), /Ótimo, pouco uso/);
});

test('fechamento, desconto e pedido de pessoa chamam o Pedro', () => {
  for (const t of ['vou levar a primeira', 'faz um desconto?', 'quero falar com uma pessoa']) {
    const d = rodar([t]);
    assert.equal(d.acao, 'chamar_pedro', t);
    assert.ok(d.alerta, t);
  }
});

test('"não vou levar" não chama o Pedro', () => {
  const d = rodar(['não vou levar não'], { primeiraResposta: false });
  assert.notEqual(d.acao, 'chamar_pedro');
});

test('áudio: avisa que recebeu e chama o Pedro', () => {
  const d = decidir({ classificacao: interpretarPorRegras([''], {}), temAudio: true, perfil: {}, bikes, config, primeiraResposta: false, ofertadas: [] });
  assert.equal(d.acao, 'chamar_pedro');
  assert.match(d.mensagens[0].texto, /áudio/);
});

test('responde informação a partir do painel', () => {
  const d = rodar(['vocês entregam?'], { primeiraResposta: false });
  assert.equal(d.acao, 'responder');
  assert.match(d.mensagens[0].texto, /Entregamos na cidade em até 2 dias/);
});

test('informação que não está no painel fica para o Pedro, sem inventar', () => {
  const d = rodar(['tem garantia?'], { primeiraResposta: false });
  assert.match(d.mensagens[0].texto, /Pedro/);
  assert.ok(d.alerta);
});

test('nunca promete desconto, prazo nem estoque nos textos fixos', () => {
  const d = rodar(['bike pra trilha, tenho 1,70, aro 29, até 2.800 reais']);
  const textos = d.mensagens.map((m) => m.texto).join('\n');
  assert.doesNotMatch(textos, /desconto|pronta entrega|temos em estoque|chega em/i);
});
