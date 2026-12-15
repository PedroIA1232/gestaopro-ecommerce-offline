import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarLoja } from '../src/app/loja.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { carregarExemplos, BIKES_EXEMPLO } from '../src/app/exemplos.js';

test('todas as bikes de exemplo passam na validação do cadastro', () => {
  const loja = criarLoja({ banco: criarBancoMemoria(), interpretar: async () => ({}) });
  carregarExemplos(loja);
  assert.equal(loja.listarBikes().length, BIKES_EXEMPLO.length);
  carregarExemplos(loja);
  assert.equal(loja.listarBikes().length, BIKES_EXEMPLO.length, 'não duplica');
});
