// Servidor do painel. Uso: npm start (lê as configurações do arquivo .env)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { criarBancoSqlite } from './dados/sqlite.js';
import { criarLoja } from './app/loja.js';
import { criarApi } from './app/api.js';
import Anthropic from '@anthropic-ai/sdk';
import { interpretarPorRegras } from './core/interpretar.js';
import { criarLeitorIA } from './ia/leitor.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function lerEnv(arquivo = path.join(RAIZ, '.env')) {
  const env = {};
  if (fs.existsSync(arquivo)) {
    for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
      const r = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linha);
      if (r) env[r[1]] = r[2].replace(/^["']|["']$/g, '');
    }
  }
  return { ...env, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k in env || k.startsWith('PAINEL_') || k.startsWith('IA_') || k === 'ANTHROPIC_API_KEY' || ['PORTA', 'HOST', 'ESPERA_SEGUNDOS', 'PASTA_DADOS'].includes(k))) };
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

export function iniciarServidor(env = lerEnv()) {
  const senha = env.PAINEL_SENHA;
  if (!senha || senha === 'troque-esta-senha' || senha.length < 6) {
    throw new Error('Defina uma senha de pelo menos 6 caracteres em PAINEL_SENHA no arquivo .env (veja .env.example).');
  }
  const pastaDados = path.resolve(RAIZ, env.PASTA_DADOS || 'data');
  const pastaFotos = path.join(pastaDados, 'uploads');
  fs.mkdirSync(pastaFotos, { recursive: true });

  const banco = criarBancoSqlite(path.join(pastaDados, 'loja.db'));
  // IA só liga com IA_LIGADA=sim no .env (é paga: o Pedro aprova o custo antes).
  const usarIA = String(env.IA_LIGADA ?? '').toLowerCase() === 'sim';
  const interpretar = usarIA
    ? criarLeitorIA({
      cliente: new Anthropic({ ...(env.ANTHROPIC_API_KEY ? { apiKey: env.ANTHROPIC_API_KEY } : {}), maxRetries: 1 }),
      modelo: env.IA_MODELO || 'claude-sonnet-5-5',
    })
    : async (textos, ctx) => interpretarPorRegras(textos, ctx);
  const loja = criarLoja({
    banco,
    interpretar,
    leitor: usarIA ? 'ia' : 'palavras',
    // WhatsApp ainda não está ligado (etapa 6). Por enquanto as respostas só aparecem no painel/simulador.
    canal: { enviar: async () => {} },
    esperaMs: Number(env.ESPERA_SEGUNDOS || 6) * 1000,
  });

  const hashSenha = crypto.createHash('sha256').update(senha).digest();
  const api = criarApi({
    loja,
    conferirSenha: (s) => crypto.timingSafeEqual(crypto.createHash('sha256').update(s).digest(), hashSenha),
    salvarFoto: async (dataUrl) => {
      const [, tipo, b64] = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(dataUrl);
      const nome = `${crypto.randomBytes(12).toString('hex')}.${tipo === 'jpeg' ? 'jpg' : tipo}`;
      await fs.promises.writeFile(path.join(pastaFotos, nome), Buffer.from(b64, 'base64'));
      return `/uploads/${nome}`;
    },
  });

  const cabecalhos = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  };

  function servirArquivo(res, base, relativo) {
    const alvo = path.resolve(base, `.${relativo}`);
    if (!alvo.startsWith(base + path.sep)) { res.writeHead(404, cabecalhos).end(); return; }
    fs.readFile(alvo, (err, dados) => {
      if (err) { res.writeHead(404, cabecalhos).end('Não encontrado'); return; }
      res.writeHead(200, { ...cabecalhos, 'Content-Type': TIPOS[path.extname(alvo).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(dados);
    });
  }

  const tokenDoCookie = (req) => /(?:^|;\s*)sessao=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1] ?? null;

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && !String(req.headers['content-type'] ?? '').startsWith('application/json')) {
        res.writeHead(415, { ...cabecalhos, 'Content-Type': 'application/json' }).end('{"erro":"Use JSON."}');
        return;
      }
      let tamanho = 0; const partes = [];
      for await (const p of req) {
        tamanho += p.length;
        if (tamanho > 10_000_000) { res.writeHead(413, cabecalhos).end(); return; }
        partes.push(p);
      }
      let corpo = null;
      try { corpo = partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : null; } catch {
        res.writeHead(400, { ...cabecalhos, 'Content-Type': 'application/json' }).end('{"erro":"JSON inválido."}');
        return;
      }
      const r = await api.tratar({ metodo: req.method, caminho: url.pathname, corpo, token: tokenDoCookie(req) });
      const h = { ...cabecalhos, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
      if (r.token) h['Set-Cookie'] = `sessao=${r.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${30 * 86400}`;
      if (url.pathname === '/api/logout') h['Set-Cookie'] = 'sessao=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
      res.writeHead(r.status, h).end(JSON.stringify(r.json));
      return;
    }
    if (url.pathname.startsWith('/uploads/')) { servirArquivo(res, pastaFotos, url.pathname.slice('/uploads'.length)); return; }
    servirArquivo(res, path.join(RAIZ, 'public'), url.pathname === '/' ? '/index.html' : url.pathname);
  });

  const relogio = setInterval(() => {
    loja.processarPendentes().catch((e) => console.error('Erro ao processar conversas:', e));
  }, 1000);
  servidor.on('close', () => { clearInterval(relogio); banco.fechar(); });

  const porta = Number(env.PORTA || 3000);
  const host = env.HOST || '127.0.0.1';
  return new Promise((ok) => servidor.listen(porta, host, () => ok({ servidor, loja, porta, host })));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { porta, host } = await iniciarServidor();
    console.log(`Painel no ar: http://${host === '0.0.0.0' ? 'localhost' : host}:${porta}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
