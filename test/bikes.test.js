import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarBike, tamanhoPorAltura, textoBike } from '../src/core/bikes.js';

const base = {
  marca: 'Rota', modelo: 'Trilha 29', tipo: 'mtb', aro: '29', tamanho: 'M', marchas: 21,
  preco_vista: 249900, parcelas: 10, parcela_valor: 26990, condicao: 'nova', disponivel: true,
};

test('aceita bike com dados certos', () => {
  const r = validarBike(base);
  assert.equal(r.ok, true, r.erros?.join());
});

test('caso 4: total parcelado menor que o preço à vista é recusado', () => {
  const r = validarBike({ ...base, parcelas: 10, parcela_valor: 24000 });
  assert.equal(r.ok, false);
  assert.match(r.erros.join(' '), /parcelado/i);
});

test('total parcelado igual ao à vista é aceito', () => {
  assert.equal(validarBike({ ...base, parcelas: 10, parcela_valor: 24990 }).ok, true);
});

test('recusa preço faltando ou quebrado', () => {
  assert.equal(validarBike({ ...base, preco_vista: 0 }).ok, false);
  assert.equal(validarBike({ ...base, preco_vista: 10.5 }).ok, false);
  assert.equal(validarBike({ ...base, marca: '' }).ok, false);
  assert.equal(validarBike({ ...base, tipo: 'foguete' }).ok, false);
});

test('tamanho do quadro pela altura', () => {
  assert.equal(tamanhoPorAltura(155), 'P');
  assert.equal(tamanhoPorAltura(170), 'M');
  assert.equal(tamanhoPorAltura(180), 'G');
  assert.equal(tamanhoPorAltura(190), 'GG');
});

test('texto da bike usa o preço do cadastro', () => {
  const t = textoBike(validarBike(base).bike);
  assert.match(t, /Rota Trilha 29/);
  assert.match(t, /R\$ 2\.499,00/);
  assert.match(t, /10x de R\$ 269,90/);
});
