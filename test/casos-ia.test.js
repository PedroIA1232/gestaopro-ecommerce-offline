import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { interpretarPorRegras } from '../src/core/interpretar.js';

const casos = JSON.parse(fs.readFileSync(new URL('./casos-ia.json', import.meta.url)));

test('leitor por palavras-chave acerta as 24 mensagens da prova', () => {
  for (const caso of casos) {
    const c = interpretarPorRegras([caso.texto], { marcas: ['Scott', 'OGGI', 'Trek', 'Caloi'] });
    assert.ok(c.intencoes.includes(caso.intencao), `${caso.texto}: ${c.intencoes}`);
    if (caso.nao) assert.ok(!c.intencoes.includes(caso.nao), caso.texto);
    for (const k of ['uso', 'altura_cm', 'aro', 'marca']) if (caso[k] !== undefined) assert.equal(c[k], caso[k], `${caso.texto}: ${k}`);
    if (caso.orcamento_reais) assert.equal(c.orcamento_centavos, caso.orcamento_reais * 100, caso.texto);
  }
});
