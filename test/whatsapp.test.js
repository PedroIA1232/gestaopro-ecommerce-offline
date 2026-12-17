import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lerMensagem, prepararFoto, criarWhatsApp } from '../src/canais/whatsapp.js';
import { criarLoja, variantesTelefone } from '../src/app/loja.js';
import { criarApi } from '../src/app/api.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';
import { fazerCopiaDoDia } from '../src/app/copias.js';

const AGORA = Date.parse('2026-12-17T10:00:00-03:00');
const msgDe = (jid, message, extra = {}) => ({
  key: { remoteJid: jid, id: extra.id ?? 'ABC', fromMe: extra.fromMe ?? false, ...(extra.key ?? {}) },
  message, pushName: extra.nome ?? 'Ana', messageTimestamp: Math.floor((extra.quando ?? AGORA) / 1000),
});

// ---------- Leitura das mensagens ----------
test('lê texto simples e texto com formatação', () => {
  const a = lerMensagem(msgDe('5511988887777@s.whatsapp.net', { conversation: 'oi, tem bike aro 29?' }));
  assert.deepEqual([a.telefone, a.tipo, a.texto, a.nome, a.deMim], ['5511988887777', 'texto', 'oi, tem bike aro 29?', 'Ana', false]);
  const b = lerMensagem(msgDe('5511988887777@s.whatsapp.net', { extendedTextMessage: { text: 'quero speed' } }));
  assert.equal(b.texto, 'quero speed');
});

test('ignora grupo, status, canal, reação, figurinha e aviso do sistema', () => {
  assert.equal(lerMensagem(msgDe('123-456@g.us', { conversation: 'oi' })), null);
  assert.equal(lerMensagem(msgDe('status@broadcast', { conversation: 'oi' })), null);
  assert.equal(lerMensagem(msgDe('123@newsletter', { conversation: 'oi' })), null);
  assert.equal(lerMensagem(msgDe('5511988887777@s.whatsapp.net', { reactionMessage: { text: '👍' } })), null);
  assert.equal(lerMensagem(msgDe('5511988887777@s.whatsapp.net', { stickerMessage: {} })), null);
  assert.equal(lerMensagem(msgDe('5511988887777@s.whatsapp.net', { protocolMessage: {} })), null);
  assert.equal(lerMensagem({ key: { remoteJid: '5511988887777@s.whatsapp.net' }, messageStubType: 2 }), null);
});

test('áudio, foto sem texto, foto com legenda e mensagem temporária', () => {
  const jid = '5511988887777@s.whatsapp.net';
  assert.equal(lerMensagem(msgDe(jid, { audioMessage: {} })).tipo, 'audio');
  const foto = lerMensagem(msgDe(jid, { imageMessage: {} }));
  assert.deepEqual([foto.tipo, foto.texto], ['imagem', '']);
  const legenda = lerMensagem(msgDe(jid, { imageMessage: { caption: 'tem essa?' } }));
  assert.deepEqual([legenda.tipo, legenda.texto], ['texto', '[foto] tem essa?']);
  assert.equal(lerMensagem(msgDe(jid, { ephemeralMessage: { message: { conversation: 'some depois' } } })).texto, 'some depois');
});

test('endereço escondido (lid) usa o número que vem ao lado', () => {
  const m = lerMensagem(msgDe('99887766@lid', { conversation: 'oi' }, { key: { remoteJidAlt: '5521977776666@s.whatsapp.net' } }));
  assert.equal(m.telefone, '5521977776666');
  assert.equal(m.jid, '99887766@lid');
  const sem = lerMensagem(msgDe('99887766@lid', { conversation: 'oi' }));
  assert.equal(sem.telefone, null);
  assert.equal(sem.lid, '99887766@lid');
});

test('foto do cadastro: só JPG/PNG/WEBP, e nunca fora da pasta', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'fotos-'));
  fs.writeFileSync(path.join(pasta, 'a.jpg'), 'x');
  assert.deepEqual(prepararFoto('/uploads/a.jpg', { pastaUploads: pasta }), { url: path.join(pasta, 'a.jpg') });
  assert.equal(prepararFoto('/uploads/../../etc/passwd.jpg', { pastaUploads: pasta }), null);
  assert.equal(prepararFoto('/uploads/nao-existe.jpg', { pastaUploads: pasta }), null);
  assert.equal(prepararFoto('data:image/svg+xml;base64,PHN2Zy8+', { pastaUploads: pasta }), null);
  assert.ok(Buffer.isBuffer(prepararFoto('data:image/png;base64,iVBORw0KGgo=', {})));
});

// ---------- Conexão (com um WhatsApp de mentira) ----------
function whatsappDeMentira() {
  const sockets = [];
  const baileys = {
    DisconnectReason: { loggedOut: 401, badSession: 500, connectionReplaced: 440 },
    Browsers: { appropriate: (n) => [n, 'Chrome', '1'] },
    fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 1] }),
    useMultiFileAuthState: async (pasta) => {
      fs.mkdirSync(pasta, { recursive: true });
      fs.writeFileSync(path.join(pasta, 'creds.json'), '{}');
      return { state: {}, saveCreds: () => {} };
    },
    generateMessageIDV2: () => `ID${Math.random().toString(36).slice(2, 10)}`,
    makeWASocket: (opcoes) => {
      const s = {
        opcoes, ev: new EventEmitter(), user: { id: '5511900001111:3@s.whatsapp.net' }, enviadas: [], lidas: [],
        sendMessage: async (jid, conteudo, op) => { s.enviadas.push({ jid, conteudo, id: op.messageId }); return { key: { id: op.messageId } }; },
        sendPresenceUpdate: async () => {}, readMessages: async (k) => { s.lidas.push(...k); },
        naoLidas: [], chatModify: async (mod, jid) => { if (mod.markRead === false) s.naoLidas.push([jid, mod.lastMessages[0].key.id]); },
        logout: async () => {}, end: () => {},
      };
      sockets.push(s);
      return s;
    },
  };
  return { baileys, sockets };
}

async function montarWhats(opcoes = {}) {
  const { baileys, sockets } = whatsappDeMentira();
  const pastaSessao = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sessao-')), 's');
  const recebidas = []; const doPedro = []; const avisos = [];
  let agora = AGORA;
  const w = criarWhatsApp({
    baileys, pastaSessao, qrParaImagem: async (qr) => `img:${qr}`, agora: () => agora, log: { error() {}, warn() {} },
    aoReceber: async (m) => recebidas.push(m), aoPedroResponder: async (t, x) => doPedro.push([t, x]),
    aoAvisar: (tipo, texto) => avisos.push(texto), esperaReconexaoMs: 300, pausaDigitandoMs: 0, ...opcoes,
  });
  await w.iniciar();
  const sock = () => sockets.at(-1);
  const abrir = () => sock().ev.emit('connection.update', { connection: 'open' });
  const chegou = async (m, type = 'notify') => { sock().ev.emit('messages.upsert', { messages: [m], type }); await new Promise((r) => setTimeout(r, 10)); };
  return { w, sockets, sock, abrir, chegou, recebidas, doPedro, avisos, pastaSessao, passar: (ms) => { agora += ms; } };
}

test('mostra o QR, conecta e não marca "online" (o celular da loja segue com notificação)', async () => {
  const { w, sock, abrir } = await montarWhats();
  assert.equal(sock().opcoes.markOnlineOnConnect, false);
  assert.equal(sock().opcoes.syncFullHistory, false);
  sock().ev.emit('connection.update', { qr: 'codigo-qr' });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([w.estado().estado, w.estado().qr], ['aguardando_qr', 'img:codigo-qr']);
  abrir();
  assert.deepEqual([w.estado().estado, w.estado().numero, w.estado().qr], ['conectado', '5511900001111', null]);
});

test('cliente manda mensagem: vai para a loja e NÃO fica marcada como lida no celular', async () => {
  const { w, abrir, chegou, recebidas, sock } = await montarWhats();
  abrir();
  await chegou(msgDe('5511988887777@s.whatsapp.net', { conversation: 'oi' }, { id: 'M1' }));
  assert.deepEqual(recebidas, [{ telefone: '5511988887777', nome: 'Ana', tipo: 'texto', texto: 'oi', ext_id: 'M1', canal: 'whatsapp', anexo: null }]);
  assert.equal(sock().lidas.length, 0);
  // Depois que o robô responde, a conversa volta a aparecer como "não lida" para o Pedro.
  await w.enviar('5511988887777', { texto: 'Olá!', autor: 'robo' });
  assert.deepEqual(sock().naoLidas, [['5511988887777@s.whatsapp.net', 'M1']]);
  // Resposta do Pedro pelo painel não mexe nisso.
  await w.enviar('5511988887777', { texto: 'Oi, é o Pedro', autor: 'pedro' });
  assert.equal(sock().naoLidas.length, 1);
});

test('grupo e mensagem antiga (de antes de conectar) não chegam na loja', async () => {
  const { abrir, chegou, recebidas } = await montarWhats();
  abrir();
  await chegou(msgDe('123-456@g.us', { conversation: 'oi grupo' }));
  await chegou(msgDe('5511988887777@s.whatsapp.net', { conversation: 'de ontem' }, { quando: AGORA - 86400000 }));
  assert.equal(recebidas.length, 0);
});

test('o que o robô mandou não conta como Pedro; o que o Pedro digitou no celular cala o robô', async () => {
  const { w, abrir, chegou, sock, doPedro } = await montarWhats();
  abrir();
  await w.enviar('5511988887777', { texto: 'Olá! Sou o assistente.' });
  const enviada = sock().enviadas[0];
  assert.equal(enviada.jid, '5511988887777@s.whatsapp.net');
  assert.deepEqual(enviada.conteudo, { text: 'Olá! Sou o assistente.' });
  await chegou(msgDe('5511988887777@s.whatsapp.net', { conversation: 'Olá! Sou o assistente.' }, { fromMe: true, id: enviada.id }));
  assert.equal(doPedro.length, 0);
  await chegou(msgDe('5511988887777@s.whatsapp.net', { conversation: 'Oi Ana, é o Pedro' }, { fromMe: true, id: 'DO-CELULAR' }));
  assert.deepEqual(doPedro, [['5511988887777', 'Oi Ana, é o Pedro']]);
});

test('responde pelo mesmo endereço por onde o cliente falou (lid)', async () => {
  const { w, abrir, chegou, sock } = await montarWhats();
  abrir();
  await chegou(msgDe('99887766@lid', { conversation: 'oi' }, { key: { remoteJidAlt: '5521977776666@s.whatsapp.net' } }));
  await w.enviar('5521977776666', { texto: 'oi!' });
  assert.equal(sock().enviadas[0].jid, '99887766@lid');
});

test('manda fotos antes do texto e pula o desenho de exemplo', async () => {
  const { w, abrir, sock } = await montarWhats();
  abrir();
  await w.enviar('5511988887777', { texto: 'Bike X', fotos: ['data:image/svg+xml;base64,PHN2Zy8+', 'https://exemplo.com/a.jpg'] });
  assert.deepEqual(sock().enviadas.map((e) => Object.keys(e.conteudo)[0]), ['image', 'text']);
});

test('sem conexão, enviar falha (a loja avisa o Pedro)', async () => {
  const { w } = await montarWhats();
  await assert.rejects(w.enviar('5511988887777', { texto: 'oi' }), /desconectado/);
});

test('desconectado pelo celular: apaga a sessão e avisa no painel', async () => {
  const { w, sock, abrir, avisos, pastaSessao } = await montarWhats();
  abrir();
  assert.ok(fs.existsSync(pastaSessao));
  sock().ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(w.estado().estado, 'desconectado');
  assert.ok(!fs.existsSync(pastaSessao));
  assert.match(avisos[0], /QR Code de novo/);
});

test('queda de internet: tenta de novo sozinho', async () => {
  const { w, sockets, sock, abrir } = await montarWhats();
  abrir();
  sock().ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  assert.equal(w.estado().estado, 'reconectando');
  await new Promise((r) => setTimeout(r, 2300));
  assert.equal(sockets.length, 2);
  w.parar();
});

// ---------- Loja com WhatsApp ----------
function montarLoja({ falhar = false } = {}) {
  let agora = AGORA;
  const enviadas = [];
  const loja = criarLoja({
    banco: criarBancoMemoria(), interpretar: async (t, c) => interpretarPorRegras(t, c), agora: () => agora, esperaMs: 1000,
    canal: { enviar: async (tel, m) => { if (falhar) throw new Error('WhatsApp desconectado'); enviadas.push([tel, m.texto]); }, estado: () => ({ estado: 'conectado', numero: '5511900001111' }) },
  });
  loja.salvarRespostas({ nome_loja: 'Pedal Forte' });
  let n = 0;
  const falar = async (texto, tel = '5511988887777', extra = {}) => {
    loja.receberMensagem({ telefone: tel, nome: 'Ana', texto, ext_id: `e${n += 1}`, canal: 'whatsapp', ...extra });
    agora += 2000;
    await loja.processarPendentes();
  };
  return { loja, enviadas, falar };
}

test('simulador nunca manda mensagem pelo WhatsApp de verdade', async () => {
  const { loja, enviadas, falar } = montarLoja();
  await falar('oi', '5511912340000', { canal: 'simulador' });
  assert.equal(enviadas.length, 0);
  await falar('oi');
  assert.ok(enviadas.length > 0);
  assert.equal(enviadas[0][0], '5511988887777');
  assert.equal(loja.estado().whatsapp.estado, 'conectado');
});

test('se o envio falhar, a conversa fica para o Pedro com aviso', async () => {
  const { loja, falar } = montarLoja({ falhar: true });
  await falar('oi');
  const aviso = loja.listarAlertas().find((a) => a.tipo === 'falha_envio');
  assert.match(aviso.texto, /Não consegui mandar.*Ana.*celular da loja/);
  assert.equal(loja.listarConversas()[0].aguardando_pedro, true);
});

test('modo teste: robô só responde os números da lista', async () => {
  const { loja, enviadas, falar } = montarLoja();
  assert.deepEqual(loja.salvarModoTeste('11 98888-7777').so_numeros, ['5511988887777']);
  await falar('oi', '5521977776666');
  assert.equal(enviadas.length, 0);
  assert.equal(loja.listarConversas()[0].aguardando_pedro, true);
  await falar('oi', '551188887777'); // mesmo número sem o 9
  assert.equal(enviadas.length > 0, true);
  assert.equal(loja.estado().modo_teste, 1);
  assert.throws(() => loja.salvarModoTeste('123'), /Confira os números/);
  loja.salvarModoTeste([]);
  await falar('oi', '5531966665555');
  assert.ok(enviadas.some((e) => e[0] === '5531966665555'));
});

test('celular com e sem o 9 é o mesmo cliente', async () => {
  assert.deepEqual(variantesTelefone('5511988887777'), ['5511988887777', '551188887777']);
  assert.deepEqual(variantesTelefone('551188887777'), ['551188887777', '5511988887777']);
  assert.deepEqual(variantesTelefone('551133334444'), ['551133334444']); // fixo fica igual
  const { loja, falar } = montarLoja();
  loja.criarCliente({ nome: 'Ana', telefone: '11 98888-7777' });
  await falar('oi', '551188887777');
  assert.equal(loja.listarClientes().length, 1);
});

test('Pedro respondeu pelo celular: robô se cala e a mensagem aparece no painel', async () => {
  const { loja, enviadas, falar } = montarLoja();
  await falar('oi');
  const antes = enviadas.length;
  assert.equal(loja.registrarRespostaDoCelular('551188887777', 'Oi Ana, aqui é o Pedro').ok, true);
  await falar('quero bike pra trilha');
  assert.equal(enviadas.length, antes);
  const conv = loja.obterConversa(loja.listarConversas()[0].id);
  assert.ok(conv.mensagens.some((m) => m.autor === 'pedro' && m.texto === 'Oi Ana, aqui é o Pedro'));
});

test('foto sem texto: robô avisa que recebeu e chama o Pedro', async () => {
  const { loja, enviadas, falar } = montarLoja();
  await falar('', '5511988887777', { tipo: 'imagem' });
  assert.match(enviadas.at(-1)[1], /Recebi sua foto/);
  assert.ok(loja.listarAlertas().some((a) => /mandou uma foto/.test(a.texto)));
});

// ---------- Painel e cópia diária ----------
test('rotas do WhatsApp exigem login; na demonstração ficam indisponíveis', async () => {
  const { loja } = montarLoja();
  const api = criarApi({ loja, conferirSenha: async (s) => s === 'x123456' });
  assert.equal((await api.tratar({ metodo: 'GET', caminho: '/api/whatsapp' })).status, 401);
  const { token } = await api.tratar({ metodo: 'POST', caminho: '/api/login', corpo: { senha: 'x123456' } });
  const r = await api.tratar({ metodo: 'GET', caminho: '/api/whatsapp', token });
  assert.equal(r.json.disponivel, false);
  const c = await api.tratar({ metodo: 'POST', caminho: '/api/whatsapp/conectar', corpo: {}, token });
  assert.equal(c.status, 400);
  const t = await api.tratar({ metodo: 'POST', caminho: '/api/whatsapp/teste', corpo: { numeros: '21 97777-6666' }, token });
  assert.deepEqual(t.json.so_numeros, ['5521977776666']);
});

test('cópia diária: um arquivo por dia e só as 14 mais novas', () => {
  const { loja } = montarLoja();
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'copias-'));
  for (let d = 1; d <= 16; d += 1) fs.writeFileSync(path.join(pasta, `copia-2026-11-${String(d).padStart(2, '0')}.json`), '{}');
  const r = fazerCopiaDoDia({ loja, pasta, agora: AGORA });
  assert.equal(r.criada, true);
  assert.equal(fazerCopiaDoDia({ loja, pasta, agora: AGORA }).criada, false);
  const arquivos = fs.readdirSync(pasta).sort();
  assert.equal(arquivos.length, 14);
  assert.equal(arquivos.at(-1), 'copia-2026-12-17.json');
  assert.equal(JSON.parse(fs.readFileSync(r.arquivo, 'utf8')).sistema, 'painel-loja-bikes');
});
