// Arquivos das conversas (fotos, áudios, vídeos e documentos), guardados em data/uploads/arquivos.
// Os nomes no disco são sorteados; o nome original fica só no banco, para mostrar no painel.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { tipoDoArquivo, nomeSeguro, limparMime } from '../core/anexo.js';

export { anexoValido, tipoDoArquivo } from '../core/anexo.js';

export const LIMITE_ARQUIVO = 16 * 1024 * 1024; // o WhatsApp não aceita vídeo/foto maior que isso

// Tipos aceitos e a extensão com que ficam no disco. Nada de HTML, SVG ou programa.
const EXTENSOES = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'audio/ogg': '.ogg', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/aac': '.aac', 'audio/webm': '.weba', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/amr': '.amr',
  'video/mp4': '.mp4', 'video/3gpp': '.3gp', 'video/webm': '.webm', 'video/quicktime': '.mov',
  'application/pdf': '.pdf', 'text/plain': '.txt', 'text/csv': '.csv',
  'application/msword': '.doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/zip': '.zip',
};
// Como cada extensão é servida de volta ao navegador.
export const TIPO_DA_EXTENSAO = Object.fromEntries(Object.entries(EXTENSOES).map(([m, e]) => [e, m]));
TIPO_DA_EXTENSAO['.bin'] = 'application/octet-stream';


export function tamanhoLegivel(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Procura o conversor de áudio: o que vem com o programa (ffmpeg-static) ou o do computador.
async function acharFfmpeg() {
  try {
    const m = await import('ffmpeg-static');
    if (m.default && fs.existsSync(m.default)) return m.default;
  } catch { /* não instalado */ }
  return 'ffmpeg';
}

// Converte o áudio gravado no navegador para o formato de "mensagem de voz" do WhatsApp (OGG/Opus).
export function converterParaVoz(buffer, { ffmpeg = 'ffmpeg', tempoMs = 30000 } = {}) {
  return new Promise((ok, falha) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip', '-f', 'ogg', 'pipe:1']);
    const saida = [];
    let erro = '';
    const relogio = setTimeout(() => { p.kill('SIGKILL'); falha(new Error('Conversão do áudio demorou demais.')); }, tempoMs);
    p.stdout.on('data', (d) => saida.push(d));
    p.stderr.on('data', (d) => { erro += d; });
    p.on('error', (e) => { clearTimeout(relogio); falha(e); });
    p.on('close', (codigo) => {
      clearTimeout(relogio);
      const ogg = Buffer.concat(saida);
      if (codigo === 0 && ogg.length > 0) ok(ogg);
      else falha(new Error(`Não deu para converter o áudio (${erro.trim().split('\n').at(-1) || codigo}).`));
    });
    p.stdin.on('error', () => { /* o conversor fechou antes: o erro aparece no close */ });
    p.stdin.end(buffer);
  });
}

export function criarArquivos({ pasta, log = console }) {
  const pastaArquivos = path.join(pasta, 'arquivos');
  fs.mkdirSync(pastaArquivos, { recursive: true });
  let ffmpeg = null;

  // Guarda um arquivo e devolve o "anexo" que vai junto da mensagem.
  async function guardar(buffer, { mime, nome = '', voz = false } = {}) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Arquivo vazio.');
    if (buffer.length > LIMITE_ARQUIVO) throw new Error(`Arquivo grande demais (máximo ${tamanhoLegivel(LIMITE_ARQUIVO)}).`);
    let m = limparMime(mime);
    let dados = buffer;
    let ehVoz = false;
    // Gravação do painel: vira mensagem de voz do WhatsApp. Se não der para converter, vai como arquivo de áudio.
    if (voz && m.startsWith('audio/')) {
      if (m === 'audio/ogg') ehVoz = true;
      else {
        try {
          ffmpeg ??= await acharFfmpeg();
          dados = await converterParaVoz(buffer, { ffmpeg });
          m = 'audio/ogg';
          ehVoz = true;
        } catch (e) { log.warn?.('Áudio vai sem converter:', e.message); }
      }
    }
    const ext = EXTENSOES[m] ?? '.bin';
    const arquivo = `${crypto.randomBytes(12).toString('hex')}${ext}`;
    await fs.promises.writeFile(path.join(pastaArquivos, arquivo), dados);
    const tipo = tipoDoArquivo(m);
    return {
      url: `/uploads/arquivos/${arquivo}`, tipo, mime: ext === '.bin' ? 'application/octet-stream' : m,
      nome: nomeSeguro(nome) || (tipo === 'audio' ? 'Áudio' : arquivo), tamanho: dados.length, ...(ehVoz ? { voz: true } : {}),
    };
  }

  // Caminho no disco de um anexo (só dentro da pasta de arquivos).
  function caminho(url) {
    const rel = String(url ?? '');
    if (!rel.startsWith('/uploads/arquivos/')) return null;
    const alvo = path.resolve(pastaArquivos, `.${rel.slice('/uploads/arquivos'.length)}`);
    if (!alvo.startsWith(pastaArquivos + path.sep) || !fs.existsSync(alvo)) return null;
    return alvo;
  }

  return { guardar, caminho, pasta: pastaArquivos };
}

