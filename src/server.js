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
import { criarWhatsApp } from './canais/whatsapp.js';
import { fazerCopiaDoDia } from './app/copias.js';
import os from 'node:os';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function lerEnv(arquivo = path.join(RAIZ, '.env')) {
  const env = {};
  if (fs.existsSync(arquivo)) {
    for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
      const r = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linha);
      if (r) env[r[1]] = r[2].replace(/^["']|["']$/g, '');
    }
  }
  return { ...env, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k in env || k.startsWith('PAINEL_') || k.startsWith('IA_') || k === 'ANTHROPIC_API_KEY' || ['PORTA', 'HOST', 'ESPERA_SEGUNDOS', 'PASTA_DADOS', 'WHATSAPP'].includes(k))) };
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

export async function iniciarServidor(env = lerEnv()) {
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
  // WhatsApp por QR Code (chip separado). WHATSAPP=nao no .env desliga de vez.
  let loja = null;
  let whatsapp = null;
  if (String(env.WHATSAPP ?? 'sim').toLowerCase() !== 'nao') {
    const [baileys, QRCode] = await Promise.all([import('@whiskeysockets/baileys'), import('qrcode')]);
    whatsapp = criarWhatsApp({
      baileys,
      pastaSessao: path.join(pastaDados, 'whatsapp-sessao'),
      pastaUploads: pastaFotos,
      pastaPublica: path.join(RAIZ, 'public'),
      qrParaImagem: (qr) => QRCode.toDataURL(qr, { margin: 1, width: 320 }),
      aoReceber: async (m) => { loja.receberMensagem(m); },
      aoPedroResponder: async (telefone, texto) => { loja.registrarRespostaDoCelular(telefone, texto); },
      aoAvisar: (tipo, texto) => loja.criarAlerta('falha_envio', texto),
    });
  }
  loja = criarLoja({
    banco,
    interpretar,
    leitor: usarIA ? 'ia' : 'palavras',
    canal: {
      enviar: async (telefone, msg) => {
        if (!whatsapp) throw new Error('WhatsApp desligado no .env');
        return whatsapp.enviar(telefone, msg);
      },
      estado: () => {
        const s = whatsapp?.estado() ?? { estado: 'nao_conectado' };
        return { estado: s.estado, numero: s.numero ?? null };
      },
    },
    esperaMs: Number(env.ESPERA_SEGUNDOS || 6) * 1000,
  });
  if (whatsapp?.temSessao()) whatsapp.iniciar().catch((e) => console.error('WhatsApp:', e.message));

  const hashSenha = crypto.createHash('sha256').update(senha).digest();
  const api = criarApi({
    loja,
    whatsapp,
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
  // Cópia de segurança automática, uma por dia (as 14 mais novas ficam em data/copias).
  const copiar = () => {
    try { fazerCopiaDoDia({ loja, pasta: path.join(pastaDados, 'copias') }); } catch (e) { console.error('Cópia diária:', e.message); }
  };
  copiar();
  const relogioCopia = setInterval(copiar, 60 * 60 * 1000);
  servidor.on('close', () => { clearInterval(relogio); clearInterval(relogioCopia); whatsapp?.parar(); banco.fechar(); });

  const porta = Number(env.PORTA || 3000);
  const host = env.HOST || '127.0.0.1';
  return new Promise((ok) => servidor.listen(porta, host, () => ok({ servidor, loja, whatsapp, porta, host })));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.on('unhandledRejection', (e) => console.error('Erro não tratado:', e));
    const { porta, host } = await iniciarServidor();
    console.log(`Painel no ar: http://${host === '0.0.0.0' ? 'localhost' : host}:${porta}`);
    if (host === '0.0.0.0') {
      const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
      for (const ip of ips) console.log(`No celular (mesmo Wi-Fi): http://${ip}:${porta}`);
    }
    console.log('Deixe esta janela aberta. Fechar a janela desliga o robô.');
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
