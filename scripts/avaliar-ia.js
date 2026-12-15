// Prova de leitura: 24 mensagens de cliente com a resposta certa conhecida.
// Sem argumentos: testa só o leitor por palavras-chave (grátis).
// Com --ia: testa também a IA. CUSTA DINHEIRO (centavos) e precisa de ANTHROPIC_API_KEY e da aprovação do Pedro.
import fs from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { interpretarPorRegras } from '../src/core/interpretar.js';
import { criarLeitorIA } from '../src/ia/leitor.js';
import { lerEnv } from '../src/server.js';

const casos = JSON.parse(fs.readFileSync(new URL('../test/casos-ia.json', import.meta.url)));
const marcas = ['Scott', 'OGGI', 'Trek', 'Caloi', 'Rota', 'Trilhar'];

function conferir(c, caso) {
  const erros = [];
  if (!c.intencoes.includes(caso.intencao)) erros.push(`intenção ${caso.intencao} (veio ${c.intencoes.join('+')})`);
  if (caso.nao && c.intencoes.includes(caso.nao)) erros.push(`não devia ser ${caso.nao}`);
  if (caso.info && !c.info.includes(caso.info)) erros.push(`info ${caso.info}`);
  for (const k of ['uso', 'altura_cm', 'aro', 'marca']) if (caso[k] !== undefined && c[k] !== caso[k]) erros.push(`${k}=${c[k]} (esperado ${caso[k]})`);
  if (caso.orcamento_reais !== undefined && c.orcamento_centavos !== caso.orcamento_reais * 100) erros.push(`orçamento ${c.orcamento_centavos / 100}`);
  return erros;
}

async function avaliar(nome, ler) {
  let acertos = 0;
  console.log(`\n== ${nome} ==`);
  for (const caso of casos) {
    let erros;
    try { erros = conferir(await ler([caso.texto], { marcas, perfil: {}, historico: [] }), caso); } catch (e) { erros = [`falhou: ${e.message}`]; }
    if (erros.length) console.log(`  ✗ "${caso.texto}": ${erros.join('; ')}`); else acertos += 1;
  }
  console.log(`  ${acertos} de ${casos.length} certos`);
}

await avaliar('Leitor por palavras-chave', async (t, ctx) => interpretarPorRegras(t, ctx));
if (process.argv.includes('--ia')) {
  const env = lerEnv();
  const modelo = env.IA_MODELO || 'claude-sonnet-5-5';
  const cliente = new Anthropic({ ...(env.ANTHROPIC_API_KEY ? { apiKey: env.ANTHROPIC_API_KEY } : {}), maxRetries: 1 });
  await avaliar(`IA (${modelo})`, criarLeitorIA({ cliente, modelo }));
}
