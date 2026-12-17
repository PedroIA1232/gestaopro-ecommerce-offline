// Anexo de mensagem (foto, áudio, vídeo ou documento). Sem Node: roda também na demonstração.
export const limparMime = (mime) => String(mime ?? '').split(';')[0].trim().toLowerCase();

export function tipoDoArquivo(mime) {
  const m = limparMime(mime);
  if (m.startsWith('image/')) return 'imagem';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  return 'documento';
}

export const nomeSeguro = (nome) => String(nome ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 120);

// Confere o anexo que o painel mandou junto com a mensagem (tem que ser um arquivo já guardado aqui).
export function anexoValido(anexo) {
  if (!anexo) return null;
  if (typeof anexo !== 'object' || !/^\/uploads\/arquivos\/[a-f0-9]{24}\.[a-z0-9]{2,5}$/.test(String(anexo.url))) return undefined;
  const tipo = ['imagem', 'audio', 'video', 'documento'].includes(anexo.tipo) ? anexo.tipo : 'documento';
  return {
    url: anexo.url, tipo, mime: limparMime(anexo.mime) || 'application/octet-stream', nome: nomeSeguro(anexo.nome) || 'arquivo',
    tamanho: Number(anexo.tamanho) || 0, ...(anexo.voz ? { voz: true } : {}),
  };
}
