import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contemChave } from '../src/core/casar.js';
import { aplicarPersonalizacao } from '../src/core/personalizado.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';

test('palavra-chave bate com plural, verbo, outra ordem, palavrinhas e erro de digitação', () => {
  const casos = [
    ['Fazem entregas?', 'entrega'], ['fazem entrega?', 'entregas'], ['vocês entregam em casa?', 'entrega'], ['já foi entregue?', 'entrega'],
    ['vocês fazem entrega?', 'faz entrega'], ['entrega em casa vocês fazem?', 'fazem entrega em casa'], ['tem bagajeiro', 'bagageiro'],
    ['Tem bagageiros?', 'bagageiro'], ['quero parcelar', 'parcela'], ['bikes usadas', 'usada'], ['tem usado?', 'usada'],
    ['qual o horário?', 'horarios'], ['aceitam cartões?', 'cartao'], ['capacetes infantis', 'capacete'], ['e ai mano', 'e ai'],
    ['tem garantia?', 'tem garantia'], ['vcs entregam', 'vocês entregam'], ['tem pix?', 'pix'], ['Aro 29', 'aro 29'],
  ];
  for (const [msg, chave] of casos) assert.ok(contemChave(msg, chave), `"${msg}" devia bater com "${chave}"`);
});

test('palavra-chave não bate com palavra só parecida', () => {
  const casos = [
    ['quero um casaco', 'casa'], ['tem carroça', 'carro'], ['tem pneu', 'pneus de trilha'], ['oi', 'oi tudo bem'], ['meu carro', 'barro'],
    ['aro 26', 'aro 29'], ['quero bike', 'bikes elétricas'], ['entrego', 'entrada'], ['pixel', 'pix'], ['eai', 'e ai'], ['parceiro', 'parcela'],
  ];
  for (const [msg, chave] of casos) assert.ok(!contemChave(msg, chave), `"${msg}" não devia bater com "${chave}"`);
});

test('"Fazem entregas?" é entendido como pergunta de entrega, com ou sem palavra cadastrada', () => {
  const base = interpretarPorRegras(['Fazem entregas?'], { marcas: [] });
  assert.deepEqual(base.info, ['entrega']);
  const r = aplicarPersonalizacao(interpretarPorRegras(['Tem bagajeiro?'], {}), ['Tem bagajeiro?'], { rapidas: [{ palavras: ['bagageiro'], texto: 'Temos!' }] });
  assert.deepEqual(r.extras.respostas, ['Temos!']);
  assert.deepEqual(r.extras.bateu, [{ onde: 'rapida', palavra: 'bagageiro' }]);
});
