// Conexão com o WhatsApp por QR Code (Baileys), para usar SÓ no chip separado da loja.
// Ela não é oficial e há risco de bloqueio. Fica isolada do resto: para trocar pela API
// oficial, basta outro arquivo com as mesmas funções (iniciar, enviar, estado, desconectar).
import fs from 'node:fs';
import path from 'node:path';

const digitos = (t) => String(t ?? '').replace(/\D/g, '');
const usuario = (jid) => String(jid ?? '').split('@')[0].split(':')[0];
const servidor = (jid) => String(jid ?? '').split('@')[1] ?? '';
const ehTelefone = (jid) => servidor(jid) === 's.whatsapp.net';
const ehLid = (jid) => servidor(jid) === 'lid';

const numero = (x) => {
  if (x == null) return 0;
  if (typeof x === 'object') return typeof x.toNumber === 'function' ? x.toNumber() : Number(x.low ?? 0);
  return Number(x);
};

// Tira as "embalagens" que o WhatsApp põe em volta da mensagem (temporária, visualização única...).
function desembrulhar(m) {
  for (let i = 0; i < 5 && m; i += 1) {
    const dentro = m.ephemeralMessage?.message ?? m.viewOnceMessage?.message ?? m.viewOnceMessageV2?.message
      ?? m.viewOnceMessageV2Extension?.message ?? m.documentWithCaptionMessage?.message;
    if (!dentro) break;
    m = dentro;
  }
  return m;
}

// Lê uma mensagem do WhatsApp e devolve só o que a loja precisa. Sem efeitos: fácil de testar.
// Devolve null para o que deve ser ignorado (grupo, status, canal, reação, aviso do sistema).
export function lerMensagem(msg) {
  const key = msg?.key ?? {};
  const jid = key.remoteJid ?? '';
  const srv = servidor(jid);
  if (!jid || !['s.whatsapp.net', 'lid'].includes(srv)) return null; // grupo, status, lista, canal, bot
  const m = desembrulhar(msg.message);
  if (!m || msg.messageStubType) return null;
  if (m.protocolMessage || m.reactionMessage || m.pollUpdateMessage || m.stickerMessage) return null;

  let tipo = 'texto';
  let midia = null; // foto, áudio, vídeo ou documento: o arquivo é baixado depois
  const infoMidia = (o, t) => ({ tipo: t, mime: String(o.mimetype ?? '').split(';')[0], nome: String(o.fileName ?? o.title ?? '').slice(0, 120), tamanho: numero(o.fileLength) });
  let texto = m.conversation ?? m.extendedTextMessage?.text ?? null;
  if (texto == null) {
    if (m.audioMessage) { tipo = 'audio'; texto = ''; midia = infoMidia(m.audioMessage, 'audio'); }
    else if (m.imageMessage || m.videoMessage) {
      const ehVideo = !m.imageMessage;
      const legenda = (m.imageMessage ?? m.videoMessage).caption?.trim();
      midia = infoMidia(m.imageMessage ?? m.videoMessage, ehVideo ? 'video' : 'imagem');
      if (legenda) texto = `[${ehVideo ? 'vídeo' : 'foto'}] ${legenda}`;
      else { tipo = 'imagem'; texto = ''; }
    }
    else if (m.documentMessage) {
      midia = infoMidia(m.documentMessage, 'documento');
      texto = `[arquivo] ${m.documentMessage.caption ?? m.documentMessage.fileName ?? ''}`.trim();
    }
    else if (m.locationMessage || m.liveLocationMessage) texto = '[localização]';
    else if (m.contactMessage || m.contactsArrayMessage) texto = '[contato]';
    else if (m.buttonsResponseMessage || m.listResponseMessage || m.templateButtonReplyMessage) {
      texto = m.buttonsResponseMessage?.selectedDisplayText ?? m.listResponseMessage?.title ?? m.templateButtonReplyMessage?.selectedDisplayText ?? '';
    } else return null;
  }

  // Número de telefone: o WhatsApp às vezes esconde o número (endereço "lid") e manda o número ao lado.
  const alt = key.remoteJidAlt ?? key.senderPn ?? '';
  const telefoneJid = ehTelefone(jid) ? jid : (ehTelefone(alt) ? alt : null);
  return {
    jid,
    telefone: telefoneJid ? digitos(usuario(telefoneJid)) : null,
    lid: ehLid(jid) ? jid : (ehLid(alt) ? alt : null),
    nome: String(msg.pushName ?? '').trim().slice(0, 80),
    tipo,
    texto: String(texto).slice(0, 4000),
    ext_id: key.id ?? null,
    deMim: Boolean(key.fromMe),
    midia,
    quando: numero(msg.messageTimestamp) * 1000,
  };
}

const TIPOS_FOTO = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

// Transforma a foto do cadastro em algo que o WhatsApp aceita (só JPG, PNG ou WEBP).
export function prepararFoto(foto, { pastaUploads, pastaPublica }) {
  const f = String(foto ?? '');
  const dados = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(f);
  if (dados) return Buffer.from(dados[2], 'base64');
  if (/^https:\/\//.test(f)) return { url: f };
  const ext = path.extname(f.split('?')[0]).toLowerCase();
  if (!TIPOS_FOTO[ext]) return null; // desenho de exemplo (SVG) e outros formatos ficam de fora
  const [base, rel] = f.startsWith('/uploads/') ? [pastaUploads, f.slice('/uploads'.length)] : [pastaPublica, f];
  if (!base) return null;
  const alvo = path.resolve(base, `.${rel}`);
  if (!alvo.startsWith(path.resolve(base) + path.sep) || !fs.existsSync(alvo)) return null;
  return { url: alvo };
}

// Junta o histórico que o WhatsApp manda ao conectar em conversas por telefone (só pessoas; sem grupos).
// Fica com as conversas dos últimos `dias`, no máximo `maxConversas`, e as últimas `maxMensagens` de cada uma.
export function juntarHistorico({ messages = [], contacts = [], lidPnMappings = [] } = {}, { agora = Date.now(), dias = 30, maxConversas = 150, maxMensagens = 40 } = {}) {
  const pnDoLid = new Map(lidPnMappings.map((m) => [m.lid, m.pn]));
  const nomes = new Map();
  for (const c of contacts) {
    const nome = String(c.name ?? c.notify ?? c.verifiedName ?? '').trim();
    if (!nome) continue;
    for (const id of [c.id, c.lid, c.phoneNumber, c.jid]) if (id) nomes.set(id, nome);
  }
  const limite = agora - dias * 86400000;
  const porTelefone = new Map();
  for (const msg of messages) {
    const lida = lerMensagem(msg);
    if (!lida || (lida.quando && lida.quando < limite)) continue;
    if (!lida.telefone && lida.lid && pnDoLid.get(lida.lid)) lida.telefone = digitos(usuario(pnDoLid.get(lida.lid)));
    if (!lida.telefone) continue;
    const conv = porTelefone.get(lida.telefone) ?? { telefone: lida.telefone, nome: '', mensagens: [] };
    if (!lida.deMim && lida.nome) conv.nome = lida.nome;
    conv.nome ||= nomes.get(lida.jid) ?? nomes.get(`${lida.telefone}@s.whatsapp.net`) ?? '';
    conv.mensagens.push({ deMim: lida.deMim, tipo: lida.tipo, texto: lida.texto, ext_id: lida.ext_id, quando: lida.quando || agora });
    porTelefone.set(lida.telefone, conv);
  }
  return [...porTelefone.values()]
    .map((c) => ({ ...c, mensagens: c.mensagens.sort((a, b) => a.quando - b.quando).slice(-maxMensagens) }))
    .sort((a, b) => b.mensagens.at(-1).quando - a.mensagens.at(-1).quando)
    .slice(0, maxConversas);
}

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function criarWhatsApp({
  baileys, pastaSessao, pastaUploads = null, pastaPublica = null, guardarArquivo = null, caminhoArquivo = () => null, qrParaImagem = async () => null,
  aoReceber, aoPedroResponder, aoHistorico = async () => {}, aoAvisar = () => {}, agora = () => Date.now(), log = console,
  esperaReconexaoMs = 20000, pausaDigitandoMs = 1200,
}) {
  const { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys;
  let sock = null;
  let situacao = { estado: 'desconectado', qr: null, numero: null, desde: agora(), erro: null };
  let conectadoEm = 0;
  let tentativas = 0;
  let parado = true;
  let avisouQueda = false;
  const enviadasPorAqui = new Set(); // ids das mensagens que o painel/robô mandou (o resto é o Pedro no celular)
  const jidDoTelefone = new Map(); // telefone -> endereço por onde o cliente falou
  const ultimaDoCliente = new Map(); // endereço -> última mensagem do cliente (para manter a conversa "não lida")

  const mudar = (novo) => { situacao = { ...situacao, ...novo, desde: agora() }; };
  const silencioso = { level: 'silent', child() { return this; }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} };

  async function conectar() {
    if (parado) return;
    fs.mkdirSync(pastaSessao, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(pastaSessao);
    let version;
    try { ({ version } = await fetchLatestBaileysVersion()); } catch { /* usa a versão que vem na biblioteca */ }
    mudar({ estado: 'conectando', qr: null, erro: null });
    const s = makeWASocket({
      auth: state,
      ...(version ? { version } : {}),
      logger: silencioso,
      browser: Browsers?.appropriate ? Browsers.appropriate('Painel da loja') : ['Painel da loja', 'Chrome', '1.0'],
      markOnlineOnConnect: false, // o celular da loja continua recebendo notificações
      syncFullHistory: false, // só as conversas recentes, que o celular manda ao conectar pela primeira vez
      generateHighQualityLinkPreview: false,
    });
    sock = s;
    s.ev.on('creds.update', saveCreds);
    s.ev.on('connection.update', async (u) => {
      if (sock !== s) return;
      if (u.qr) {
        let imagem = null;
        try { imagem = await qrParaImagem(u.qr); } catch (e) { log.error?.('QR:', e.message); }
        mudar({ estado: 'aguardando_qr', qr: imagem });
      }
      if (u.connection === 'open') {
        conectadoEm = agora();
        tentativas = 0;
        mudar({ estado: 'conectado', qr: null, erro: null, numero: digitos(usuario(s.user?.id)) || null });
        if (avisouQueda) aoAvisar('whatsapp', 'WhatsApp conectado de novo.');
        avisouQueda = false;
      }
      if (u.connection === 'close') {
        const codigo = u.lastDisconnect?.error?.output?.statusCode;
        sock = null;
        if (codigo === DisconnectReason.loggedOut || codigo === DisconnectReason.badSession) {
          fs.rmSync(pastaSessao, { recursive: true, force: true });
          mudar({ estado: 'desconectado', qr: null, numero: null, erro: 'O WhatsApp foi desconectado pelo celular. Leia o QR Code de novo.' });
          parado = true;
          aoAvisar('whatsapp', 'O WhatsApp da loja foi desconectado. Abra "WhatsApp" no painel e leia o QR Code de novo. Enquanto isso o robô não responde.');
          return;
        }
        if (codigo === DisconnectReason.connectionReplaced) {
          mudar({ estado: 'desconectado', erro: 'Outro computador abriu esta mesma conexão. Feche o outro e clique em Conectar.' });
          parado = true;
          aoAvisar('whatsapp', 'O WhatsApp da loja foi aberto em outro computador e este parou. Deixe o painel ligado em um lugar só.');
          return;
        }
        if (parado) { mudar({ estado: 'desconectado', qr: null }); return; }
        tentativas += 1;
        mudar({ estado: 'reconectando', qr: null });
        if (tentativas === 3 && !avisouQueda) {
          avisouQueda = true;
          aoAvisar('whatsapp', 'O WhatsApp da loja está sem conexão (internet do computador?). Tentando de novo sozinho.');
        }
        await espera(Math.min(30000, 1000 * 2 ** Math.min(tentativas, 5)));
        conectar().catch((e) => { log.error?.('WhatsApp:', e.message); mudar({ estado: 'desconectado', erro: e.message }); });
      }
    });
    // Conversas de antes da conexão: chegam uma vez, logo depois de ler o QR Code. Só entram no painel; o robô não responde.
    s.ev.on('messaging-history.set', async (h) => {
      if (sock !== s) return;
      try {
        const conversas = juntarHistorico(h, { agora: agora() });
        if (conversas.length) await aoHistorico(conversas);
      } catch (e) { log.error?.('Erro ao trazer conversas antigas:', e); }
    });
    s.ev.on('messages.upsert', async ({ messages, type }) => {
      if (sock !== s) return;
      for (const msg of messages ?? []) {
        try { await tratarMensagem(msg, type); } catch (e) { log.error?.('Erro ao ler mensagem do WhatsApp:', e); }
      }
    });
  }

  async function tratarMensagem(msg, type) {
    const lida = lerMensagem(msg);
    if (!lida) return;
    // Mensagem antiga (de antes de conectar) não é respondida: evita responder conversa velha.
    if (lida.quando && conectadoEm && lida.quando < conectadoEm - 60000) return;
    if (type !== 'notify' && type !== 'append') return;
    if (!lida.telefone && lida.lid && sock?.signalRepository?.lidMapping?.getPNForLID) {
      try { const pn = await sock.signalRepository.lidMapping.getPNForLID(lida.lid); if (pn) lida.telefone = digitos(usuario(pn)); } catch { /* segue sem */ }
    }
    if (!lida.telefone) {
      log.warn?.('Mensagem sem número de telefone visível; ficou de fora.', lida.jid);
      return;
    }
    jidDoTelefone.set(lida.telefone, lida.jid);
    if (lida.deMim && enviadasPorAqui.has(lida.ext_id)) { enviadasPorAqui.delete(lida.ext_id); return; }
    const anexo = await baixarMidia(msg, lida.midia);
    if (lida.deMim) {
      // O Pedro respondeu pelo celular da loja: o robô se cala nesta conversa.
      await aoPedroResponder(lida.telefone, anexo ? lida.texto : (lida.tipo === 'audio' ? '(áudio)' : (lida.texto || '(foto)')), anexo);
      return;
    }
    // Não marca como lida: a mensagem continua "não lida" no celular da loja até o Pedro abrir.
    ultimaDoCliente.set(lida.jid, { key: msg.key, messageTimestamp: msg.messageTimestamp });
    await aoReceber({ telefone: lida.telefone, nome: lida.nome, tipo: lida.tipo, texto: lida.texto, ext_id: lida.ext_id, canal: 'whatsapp', anexo });
  }

  // Baixa a foto/áudio/vídeo/documento para o painel mostrar. Se falhar, a mensagem entra sem o arquivo.
  async function baixarMidia(msg, midia) {
    if (!midia || !guardarArquivo || !baileys.downloadMediaMessage) return null;
    if (midia.tamanho > 16 * 1024 * 1024) return null;
    try {
      const buffer = await baileys.downloadMediaMessage(msg, 'buffer', {}, { logger: silencioso, reuploadRequest: sock?.updateMediaMessage });
      return await guardarArquivo(buffer, { mime: midia.mime, nome: midia.nome });
    } catch (e) {
      log.warn?.('Não deu para baixar o arquivo da mensagem:', e.message);
      return null;
    }
  }

  async function aguardarConexao() {
    const limite = Date.now() + esperaReconexaoMs; // relógio de verdade: é uma espera real
    while (situacao.estado !== 'conectado' && Date.now() < limite && !parado) await espera(100);
    if (situacao.estado !== 'conectado' || !sock) throw new Error('WhatsApp desconectado');
  }

  async function mandar(jid, conteudo, baileysUtils) {
    const id = baileysUtils?.generateMessageIDV2 ? baileysUtils.generateMessageIDV2(sock.user?.id) : undefined;
    if (id) enviadasPorAqui.add(id);
    const r = await sock.sendMessage(jid, conteudo, id ? { messageId: id } : {});
    if (r?.key?.id) enviadasPorAqui.add(r.key.id);
    if (enviadasPorAqui.size > 2000) enviadasPorAqui.delete(enviadasPorAqui.values().next().value);
  }

  // Arquivo anexado pelo Pedro no painel, no formato que o WhatsApp espera.
  function conteudoDoAnexo(anexo, legenda) {
    const local = caminhoArquivo(anexo.url);
    if (!local) throw new Error('Arquivo não encontrado no computador.');
    const arquivo = { url: local };
    const comLegenda = legenda ? { caption: legenda } : {};
    if (anexo.tipo === 'imagem' && anexo.mime !== 'image/gif') return { image: arquivo, ...comLegenda };
    if (anexo.tipo === 'video') return { video: arquivo, ...comLegenda };
    if (anexo.tipo === 'audio') return anexo.voz ? { audio: arquivo, mimetype: 'audio/ogg; codecs=opus', ptt: true } : { audio: arquivo, mimetype: anexo.mime };
    return { document: arquivo, mimetype: anexo.mime, fileName: anexo.nome || 'arquivo', ...comLegenda };
  }

  async function enviar(telefone, { texto = '', fotos = [], anexo = null, autor = 'robo' } = {}) {
    await aguardarConexao();
    const tel = digitos(telefone);
    const jid = jidDoTelefone.get(tel) ?? `${tel}@s.whatsapp.net`;
    try { await sock.sendPresenceUpdate?.('composing', jid); } catch { /* segue */ }
    if (pausaDigitandoMs) await espera(pausaDigitandoMs);
    for (const foto of fotos) {
      const imagem = prepararFoto(foto, { pastaUploads, pastaPublica });
      if (imagem) await mandar(jid, { image: imagem }, baileys);
    }
    if (anexo) {
      // Legenda vai junto da foto/vídeo/documento; com áudio o texto vai em mensagem separada.
      const vaiNaLegenda = anexo.tipo !== 'audio' && String(texto).trim();
      await mandar(jid, conteudoDoAnexo(anexo, vaiNaLegenda ? String(texto) : ''), baileys);
      if (!vaiNaLegenda && String(texto).trim()) await mandar(jid, { text: String(texto) }, baileys);
    } else if (String(texto).trim()) await mandar(jid, { text: String(texto) }, baileys);
    try { await sock.sendPresenceUpdate?.('paused', jid); } catch { /* segue */ }
    // Resposta do robô: deixa a conversa marcada como "não lida" no celular, para o Pedro ver depois.
    const ultima = ultimaDoCliente.get(jid);
    if (autor === 'robo' && ultima && sock?.chatModify) {
      try { await sock.chatModify({ markRead: false, lastMessages: [ultima] }, jid); } catch (e) { log.warn?.('Não deu para marcar como não lida:', e.message); }
    }
  }

  return {
    // Liga (mostra o QR na primeira vez; depois entra sozinho).
    async iniciar() {
      if (!parado && sock) return situacao;
      parado = false;
      tentativas = 0;
      await conectar();
      return situacao;
    },
    temSessao: () => fs.existsSync(path.join(pastaSessao, 'creds.json')),
    enviar,
    estado: () => ({ ...situacao }),
    // Desliga e esquece o celular (para conectar outro chip ou parar de vez).
    async desconectar() {
      parado = true;
      const s = sock;
      sock = null;
      try { await s?.logout?.(); } catch { /* já estava fora */ }
      try { s?.end?.(); } catch { /* idem */ }
      fs.rmSync(pastaSessao, { recursive: true, force: true });
      mudar({ estado: 'desconectado', qr: null, numero: null, erro: null });
      return situacao;
    },
    // Só para encerrar o programa (mantém o celular conectado para a próxima vez).
    parar() {
      parado = true;
      try { sock?.end?.(); } catch { /* ok */ }
      sock = null;
    },
    _tratarMensagem: tratarMensagem,
  };
}
