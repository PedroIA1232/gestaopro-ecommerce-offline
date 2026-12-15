// Coloca bikes e respostas de exemplo no banco (só se ainda estiver vazio). Uso: npm run exemplos
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { criarBancoSqlite } from '../src/dados/sqlite.js';
import { criarLoja } from '../src/app/loja.js';
import { carregarExemplos } from '../src/app/exemplos.js';
import { lerEnv } from '../src/server.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pasta = path.resolve(raiz, lerEnv().PASTA_DADOS || 'data');
fs.mkdirSync(pasta, { recursive: true });
const banco = criarBancoSqlite(path.join(pasta, 'loja.db'));
const loja = criarLoja({ banco, interpretar: async () => ({}) });
carregarExemplos(loja);
console.log(`Pronto: ${loja.listarBikes().length} bikes no cadastro.`);
banco.fechar();
