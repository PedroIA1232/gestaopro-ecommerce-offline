import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatarReais, lerReais } from '../src/core/dinheiro.js';

test('formata centavos em reais', () => {
  assert.equal(formatarReais(249900), 'R$ 2.499,00');
  assert.equal(formatarReais(26990), 'R$ 269,90');
  assert.equal(formatarReais(5), 'R$ 0,05');
  assert.equal(formatarReais(123456789), 'R$ 1.234.567,89');
});

test('não aceita valor quebrado em centavos', () => {
  assert.throws(() => formatarReais(10.5));
});

test('lê valores digitados no painel', () => {
  assert.equal(lerReais('2.499,90'), 249990);
  assert.equal(lerReais('2499,90'), 249990);
  assert.equal(lerReais('2499'), 249900);
  assert.equal(lerReais('2.499'), 249900);
  assert.equal(lerReais('R$ 269,90'), 26990);
  assert.equal(lerReais('2499.90'), 249990);
  assert.equal(lerReais(''), null);
  assert.equal(lerReais('abc'), null);
});
