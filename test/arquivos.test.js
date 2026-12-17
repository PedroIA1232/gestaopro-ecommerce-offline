// Arquivos e áudios na conversa, conversa nova pelo painel e conversas antigas do chip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';
import { criarArquivos, converterParaVoz } from '../src/app/arquivos.js';
import { anexoValido } from '../src/core/anexo.js';
import { criarWhatsApp, juntarHistorico, lerMensagem } from '../src/canais/whatsapp.js';
import { criarLoja } from '../src/app/loja.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';

const AGORA = Date.parse('2026-12-17T10:00:00-03:00');
const pastaTemp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'arq-'));
const msgDe = (jid, message, extra = {}) => ({
  key: { remoteJid: jid, id: extra.id ?? 'ABC', fromMe: extra.fromMe ?? false, ...(extra.key ?? {}) },
  message, pushName: extra.nome ?? 'Ana', messageTimestamp: Math.floor((extra.quando ?? AGORA) / 1000),
});

// ---------- Guardar arquivos ----------
test('guarda foto e documento com nome sorteado; tipo perigoso vira arquivo comum', async () => {
  const arq = criarArquivos({ pasta: pastaTemp() });
  const foto = await arq.guardar(Buffer.from('jpg'), { mime: 'image/jpeg', nome: 'bike.jpg' });
  assert.match(foto.url, /^\/uploads\/arquivos\/[a-f0-9]{24}\.jpg$/);
  assert.deepEqual([foto.tipo, foto.nome, foto.tamanho], ['imagem', 'bike.jpg', 3]);
  assert.ok(arq.caminho(foto.url));
  assert.deepEqual(anexoValido(foto), foto);
  const html = await arq.guardar(Buffer.from('<script>'), { mime: 'text/html', nome: '../x.html' });
  assert.match(html.url, /\.bin$/);
  assert.equal(html.mime, 'application/octet-stream');
  assert.equal(html.nome, '.._x.html');
  assert.equal(arq.caminho('/uploads/arquivos/../../loja.db'), null);
  assert.equal(anexoValido({ url: '/etc/passwd' }), undefined);
  await assert.rejects(arq.guardar(Buffer.alloc(17 * 1024 * 1024), { mime: 'video/mp4' }), /grande demais/);
});

test('áudio gravado no navegador vira mensagem de voz do WhatsApp (OGG/Opus)', async () => {
  const pasta = pastaTemp();
  const webm = path.join(pasta, 'g.webm');
  const r = spawnSync(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libopus', webm]);
  assert.equal(r.status, 0, String(r.stderr));
  const ogg = await converterParaVoz(fs.readFileSync(webm), { ffmpeg });
  assert.equal(ogg.subarray(0, 4).toString(), 'OggS');
  assert.ok(ogg.includes(Buffer.from('OpusHead')));
  const arq = criarArquivos({ pasta });
  const voz = await arq.guardar(fs.readFileSync(webm), { mime: 'audio/webm;codecs=opus', nome: 'gravacao', voz: true });
  assert.deepEqual([voz.tipo, voz.mime, voz.voz], ['audio', 'audio/ogg', true]);
  assert.match(voz.url, /\.ogg$/);
  // Sem conversor, vai como arquivo de áudio comum (não quebra).
  const semConversor = await converterParaVoz(Buffer.from('nada'), { ffmpeg: '/nao/existe' }).catch((e) => e);
  assert.ok(semConversor instanceof Error);
});

// ---------- WhatsApp: baixar o que chega e mandar anexos ----------
function montarWhats(pasta) {
  const sockets = [];
  const arq = criarArquivos({ pasta });
  const baileys = {
    DisconnectReason: { loggedOut: 401 }, Browsers: { appropriate: (n) => [n, 'Chrome', '1'] },
    fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 1] }),
    useMultiFileAuthState: async (p) => { fs.mkdirSync(p, { recursive: true }); return { state: {}, saveCreds: () => {} }; },
    generateMessageIDV2: () => `ID${Math.random().toString(36).slice(2, 10)}`,
    downloadMediaMessage: async (msg) => Buffer.from(`conteudo-${msg.key.id}`),
    makeWASocket: (opcoes) => {
      const s = { opcoes, ev: new EventEmitter(), user: { id: '5511900001111:3@s.whatsapp.net' }, enviadas: [],
        sendMessage: async (jid, conteudo, op) => { s.enviadas.push({ jid, conteudo }); return { key: { id: op.messageId } }; },
        sendPresenceUpdate: async () => {}, chatModify: async () => {}, end: () => {} };
      sockets.push(s);
      return s;
    },
  };
  const recebidas = []; const doPedro = []; const historicos = [];
  const w = criarWhatsApp({
    baileys, pastaSessao: path.join(pasta, 's'), agora: () => AGORA, log: { error() {}, warn() {} }, pausaDigitandoMs: 0,
    guardarArquivo: (b, i) => arq.guardar(b, i), caminhoArquivo: (u) => arq.caminho(u),
    aoReceber: async (m) => recebidas.push(m), aoPedroResponder: async (t, x, a) => doPedro.push([t, x, a]), aoHistorico: async (c) => historicos.push(c),
  });
  const sock = () => sockets.at(-1);
  const chegou = async (m) => { sock().ev.emit('messages.upsert', { messages: [m], type: 'notify' }); await new Promise((r) => setTimeout(r, 20)); };
  return { w, arq, sock, chegou, recebidas, doPedro, historicos };
}

test('áudio, foto e documento do cliente chegam com o arquivo para ouvir/ver no painel', async () => {
  const { w, sock, chegou, recebidas, doPedro, arq } = montarWhats(pastaTemp());
  await w.iniciar();
  sock().ev.emit('connection.update', { connection: 'open' });
  await chegou(msgDe('5511988887777@s.whatsapp.net', { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, fileLength: 900 } }, { id: 'A1' }));
  await chegou(msgDe('5511988887777@s.whatsapp.net', { documentMessage: { mimetype: 'application/pdf', fileName: 'orcamento.pdf' } }, { id: 'D1' }));
  await chegou(msgDe('5511988887777@s.whatsapp.net', { videoMessage: { mimetype: 'video/mp4', caption: 'olha essa' } }, { id: 'V1' }));
  assert.deepEqual(recebidas.map((r) => [r.tipo, r.texto, r.anexo?.tipo]), [['audio', '', 'audio'], ['texto', '[arquivo] orcamento.pdf', 'documento'], ['texto', '[vídeo] olha essa', 'video']]);
  assert.equal(fs.readFileSync(arq.caminho(recebidas[0].anexo.url), 'utf8'), 'conteudo-A1');
  assert.equal(recebidas[1].anexo.nome, 'orcamento.pdf');
  // O Pedro mandou um áudio pelo celular da loja: entra no painel com o arquivo.
  await chegou(msgDe('5511988887777@s.whatsapp.net', { audioMessage: { mimetype: 'audio/ogg' } }, { id: 'P1', fromMe: true }));
  assert.equal(doPedro[0][2].tipo, 'audio');
  // Vídeo grande demais não é baixado (entra sem arquivo).
  await chegou(msgDe('5511988887777@s.whatsapp.net', { videoMessage: { mimetype: 'video/mp4', fileLength: 40 * 1024 * 1024 } }, { id: 'V2' }));
  assert.equal(recebidas.at(-1).anexo, null);
  w.parar();
});

test('Pedro manda áudio gravado, documento e foto com legenda pelo painel', async () => {
  const { w, sock, arq } = montarWhats(pastaTemp());
  await w.iniciar();
  sock().ev.emit('connection.update', { connection: 'open' });
  const voz = { ...(await arq.guardar(Buffer.from('OggS'), { mime: 'audio/ogg', nome: 'gravacao', voz: true })) };
  await w.enviar('5511988887777', { texto: 'ouve aí', anexo: voz, autor: 'pedro' });
  const [audio, texto] = sock().enviadas;
  assert.equal(audio.conteudo.ptt, true);
  assert.equal(audio.conteudo.mimetype, 'audio/ogg; codecs=opus');
  assert.equal(audio.conteudo.audio.url, arq.caminho(voz.url));
  assert.deepEqual(texto.conteudo, { text: 'ouve aí' });
  const pdf = await arq.guardar(Buffer.from('%PDF'), { mime: 'application/pdf', nome: 'nota.pdf' });
  await w.enviar('5511988887777', { texto: 'segue a nota', anexo: pdf, autor: 'pedro' });
  assert.deepEqual(Object.keys(sock().enviadas.at(-1).conteudo).sort(), ['caption', 'document', 'fileName', 'mimetype']);
  assert.equal(sock().enviadas.at(-1).conteudo.fileName, 'nota.pdf');
  const foto = await arq.guardar(Buffer.from('jpg'), { mime: 'image/jpeg' });
  await w.enviar('5511988887777', { texto: 'essa', anexo: foto, autor: 'pedro' });
  assert.equal(sock().enviadas.at(-1).conteudo.caption, 'essa');
  assert.ok(sock().enviadas.at(-1).conteudo.image);
  await assert.rejects(w.enviar('5511988887777', { anexo: { ...foto, url: '/uploads/arquivos/000000000000000000000000.jpg' } }), /não encontrado/);
  w.parar();
});

// ---------- Conversas de antes da conexão ----------
test('histórico: junta por telefone, só pessoas, últimos 30 dias, com nome do contato', () => {
  const h = juntarHistorico({
    messages: [
      msgDe('5511988887777@s.whatsapp.net', { conversation: 'tem bike aro 29?' }, { id: 'h1', quando: AGORA - 3600000 }),
      msgDe('5511988887777@s.whatsapp.net', { conversation: 'tenho sim' }, { id: 'h2', fromMe: true, quando: AGORA - 3500000, nome: 'Loja' }),
      msgDe('99887766@lid', { conversation: 'bom dia' }, { id: 'h3', quando: AGORA - 7200000, nome: '' }),
      msgDe('123-456@g.us', { conversation: 'grupo' }, { id: 'h4' }),
      msgDe('5511977776666@s.whatsapp.net', { conversation: 'velha' }, { id: 'h5', quando: AGORA - 40 * 86400000 }),
    ],
    contacts: [{ id: '99887766@lid', name: 'Carlos Bike' }],
    lidPnMappings: [{ lid: '99887766@lid', pn: '5511966665555@s.whatsapp.net' }],
  }, { agora: AGORA });
  assert.deepEqual(h.map((c) => [c.telefone, c.nome, c.mensagens.length]), [['5511988887777', 'Ana', 2], ['5511966665555', 'Carlos Bike', 1]]);
  assert.deepEqual(h[0].mensagens.map((m) => m.deMim), [false, true]);
});

test('o WhatsApp avisa a loja quando chega o histórico, e não desliga a sincronização', async () => {
  const { w, sock, historicos } = montarWhats(pastaTemp());
  await w.iniciar();
  assert.equal(sock().opcoes.shouldSyncHistoryMessage, undefined); // desligar tudo deixa a conexão instável
  sock().ev.emit('messaging-history.set', { messages: [msgDe('5511988887777@s.whatsapp.net', { conversation: 'oi' }, { id: 'x' })], contacts: [] });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(historicos[0][0].telefone, '5511988887777');
  w.parar();
});

function montarLoja({ conectado = true, falhar = false } = {}) {
  let agora = AGORA;
  const enviadas = [];
  const loja = criarLoja({
    banco: criarBancoMemoria(), interpretar: async (t, c) => interpretarPorRegras(t, c), agora: () => agora, esperaMs: 1000,
    canal: {
      enviar: async (tel, m) => { if (falhar) throw new Error('caiu'); enviadas.push([tel, m.texto, m.autor, m.anexo?.tipo ?? null]); },
      estado: () => ({ estado: conectado ? 'conectado' : 'desconectado' }),
    },
  });
  loja.salvarRespostas({ nome_loja: 'Pedal Forte' });
  return { loja, enviadas, passar: (ms) => { agora += ms; } };
}

test('loja traz as conversas antigas sem responder nada velho; onde o Pedro já falou, o robô fica calado', async () => {
  const { loja, enviadas, passar } = montarLoja();
  const r = loja.importarHistorico([
    { telefone: '5511988887777', nome: 'Ana', mensagens: [{ deMim: false, tipo: 'texto', texto: 'tem aro 29?', ext_id: 'h1', quando: AGORA - 3600000 }, { deMim: true, tipo: 'texto', texto: 'tenho', ext_id: 'h2', quando: AGORA - 3500000 }] },
    { telefone: '5511966665555', nome: 'Carlos', mensagens: [{ deMim: false, tipo: 'texto', texto: 'bom dia', ext_id: 'h3', quando: AGORA - 7200000 }] },
  ]);
  assert.equal(r.novas, 2);
  await loja.processarPendentes();
  assert.equal(enviadas.length, 0);
  const convs = loja.listarConversas();
  assert.deepEqual(convs.map((c) => [c.nome, c.robo_ativo, c.nao_lidas]), [['Ana', false, 0], ['Carlos', true, 0]]);
  assert.equal(loja.obterConversa(convs[0].id).mensagens.length, 2);
  assert.ok(loja.listarAlertas().some((a) => a.tipo === 'historico'));
  // Importar de novo não duplica.
  assert.equal(loja.importarHistorico([{ telefone: '5511966665555', mensagens: [{ texto: 'bom dia', ext_id: 'h3', quando: AGORA }] }]).novas, 0);
  // Carlos escreve de novo: o robô responde só a mensagem nova; Ana escreve: robô calado.
  loja.receberMensagem({ telefone: '5511966665555', texto: 'oi', ext_id: 'n1' });
  loja.receberMensagem({ telefone: '5511988887777', texto: 'e aí?', ext_id: 'n2' });
  passar(2000);
  await loja.processarPendentes();
  assert.deepEqual(enviadas.map((e) => e[0]), ['5511966665555']);
});

// ---------- Pedro chama um número pelo painel ----------
test('Pedro chama um número novo: cria cliente e conversa, manda como Pedro e o robô fica calado', async () => {
  const { loja, enviadas, passar } = montarLoja();
  const r = await loja.iniciarConversa({ telefone: '(11) 98888-1234', nome: 'Bruno', texto: 'Oi Bruno, chegou a bike que você pediu!' });
  assert.equal(r.nova, true);
  assert.deepEqual(enviadas, [['5511988881234', 'Oi Bruno, chegou a bike que você pediu!', 'pedro', null]]);
  const conv = loja.listarConversas()[0];
  assert.deepEqual([conv.nome, conv.robo_ativo, conv.ultima.autor], ['Bruno', false, 'pedro']);
  assert.equal(loja.listarClientes()[0].etapa, 'Novo');
  // O cliente responde: o robô não se mete.
  loja.receberMensagem({ telefone: '5511988881234', texto: 'opa, quanto fica?', ext_id: 'c1' });
  passar(2000);
  await loja.processarPendentes();
  assert.equal(enviadas.length, 1);
  // Mesmo número de novo: vai na mesma conversa.
  assert.equal((await loja.iniciarConversa({ telefone: '11988881234', texto: 'fica 2.500' })).nova, false);
  assert.equal(loja.listarConversas().length, 1);
});

test('chamar número: telefone inválido, mensagem vazia, WhatsApp desconectado e limite por dia', async () => {
  await assert.rejects(montarLoja().loja.iniciarConversa({ telefone: '123', texto: 'oi' }), /Telefone inválido/);
  await assert.rejects(montarLoja().loja.iniciarConversa({ telefone: '11988881234', texto: ' ' }), /Escreva/);
  await assert.rejects(montarLoja({ conectado: false }).loja.iniciarConversa({ telefone: '11988881234', texto: 'oi' }), /não está conectado/);
  await assert.rejects(montarLoja({ falhar: true }).loja.iniciarConversa({ telefone: '11988881234', texto: 'oi' }), /não saiu/);
  const { loja } = montarLoja();
  for (let i = 0; i < 20; i += 1) await loja.iniciarConversa({ telefone: `119888800${String(i).padStart(2, '0')}`, texto: 'oi' });
  await assert.rejects(loja.iniciarConversa({ telefone: '11977770000', texto: 'oi' }), /bloquear o chip/);
});

test('Pedro responde com anexo pelo painel; anexo falso é recusado', async () => {
  const { loja, enviadas } = montarLoja();
  loja.receberMensagem({ telefone: '5511988887777', texto: 'manda foto', ext_id: 'm1' });
  const id = loja.listarConversas()[0].id;
  const anexo = { url: '/uploads/arquivos/0123456789abcdef01234567.pdf', tipo: 'documento', mime: 'application/pdf', nome: 'ficha.pdf', tamanho: 10 };
  await loja.responderComoPedro(id, 'segue', [], anexo);
  assert.deepEqual(enviadas.at(-1), ['5511988887777', 'segue', 'pedro', 'documento']);
  assert.equal(loja.obterConversa(id).mensagens.at(-1).anexo.nome, 'ficha.pdf');
  await loja.responderComoPedro(id, '', [], { ...anexo, tipo: 'audio', voz: true });
  assert.equal(loja.listarConversas()[0].ultima.texto, 'Áudio');
  await assert.rejects(loja.responderComoPedro(id, 'x', [], { url: '/loja.db' }), /Arquivo inválido/);
  // Áudio que o cliente mandou fica guardado para ouvir.
  loja.receberMensagem({ telefone: '5511988887777', tipo: 'audio', texto: '', ext_id: 'm2', anexo: { ...anexo, tipo: 'audio', mime: 'audio/ogg' } });
  assert.equal(loja.obterConversa(id).mensagens.at(-1).anexo.tipo, 'audio');
});

test('lerMensagem: vídeo sem legenda e documento trazem as informações do arquivo', () => {
  const v = lerMensagem(msgDe('5511988887777@s.whatsapp.net', { videoMessage: { mimetype: 'video/mp4', fileLength: 1000 } }));
  assert.deepEqual([v.tipo, v.midia], ['imagem', { tipo: 'video', mime: 'video/mp4', nome: '', tamanho: 1000 }]);
});
