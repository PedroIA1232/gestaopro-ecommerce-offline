import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretarPorRegras as ler, validarClassificacao } from '../src/core/interpretar.js';

const marcas = ['Scott', 'OGGI', 'Trek', 'Caloi', 'Rota'];
const i = (t) => ler([t], { marcas });

test('caso 3: "não vou levar" não é fechamento', () => {
  const c = i('Não vou levar não, obrigado');
  assert.ok(!c.intencoes.includes('fechar'));
  assert.ok(c.intencoes.includes('desistir'));
});

test('fechamento, desconto e pedido de pessoa', () => {
  assert.ok(i('vou levar a segunda').intencoes.includes('fechar'));
  assert.ok(i('quero fechar').intencoes.includes('fechar'));
  assert.ok(i('faz um desconto?').intencoes.includes('desconto'));
  assert.ok(i('quero falar com o Pedro').intencoes.includes('pessoa'));
});

test('"que horas fecha" é pergunta de horário, não fechamento', () => {
  const c = i('que horas fecha hoje?');
  assert.ok(!c.intencoes.includes('fechar'));
  assert.ok(c.info.includes('horario'));
});

test('entende uso, altura, aro e orçamento', () => {
  const c = i('quero uma bike pra trilha, tenho 1,78 de altura, aro 29, até 3 mil');
  assert.equal(c.uso, 'mtb');
  assert.equal(c.altura_cm, 178);
  assert.equal(c.aro, '29');
  assert.equal(c.orcamento_centavos, 300000);
  assert.ok(c.intencoes.includes('procura'));
});

test('orçamento em vários formatos', () => {
  assert.equal(i('até R$ 2.500').orcamento_centavos, 250000);
  assert.equal(i('uns 1800 reais').orcamento_centavos, 180000);
  assert.equal(i('2,5 mil').orcamento_centavos, 250000);
  assert.equal(i('tenho 1,70').orcamento_centavos, null);
});

test('marca e elétrica', () => {
  assert.equal(i('vocês têm Scott?').marca, 'Scott');
  assert.equal(i('procuro bike elétrica').uso, 'eletrica');
  assert.ok(i('tem bike usada?').intencoes.includes('seminova'));
});

test('perguntas de informação', () => {
  const c = i('vocês entregam? e tem garantia? aceita pix?');
  assert.deepEqual(c.info.sort(), ['entrega', 'garantia', 'pagamento']);
});

test('junta várias mensagens seguidas', () => {
  const c = ler(['oi', 'quero uma bike pra cidade', 'tenho 1,65'], { marcas });
  assert.equal(c.uso, 'urbana');
  assert.equal(c.altura_cm, 165);
  assert.ok(c.intencoes.includes('saudacao'));
});

test('valida o formato da classificação', () => {
  assert.equal(validarClassificacao(i('oi')).ok, true);
  assert.equal(validarClassificacao({ intencoes: ['vender_foguete'] }).ok, false);
  assert.equal(validarClassificacao({ intencoes: ['procura'], orcamento_centavos: 'muito' }).ok, false);
  assert.equal(validarClassificacao(null).ok, false);
});
