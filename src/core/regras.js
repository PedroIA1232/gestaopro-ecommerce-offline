// O "cérebro" do robô: recebe a mensagem já entendida e decide o que fazer.
// Ações possíveis: perguntar, oferecer, consultar (fila do Pedro), responder (informação),
// chamar_pedro (o robô para naquela conversa) ou nada.
// Todo preço e todo texto de informação saem do cadastro do painel.

import { textoBike, tamanhoPorAltura, arosInfantis, nomeBike, TIPOS } from './bikes.js';
import { formatarReais } from './dinheiro.js';
import { NOMES_INFO } from './config.js';
import { normalizar } from './interpretar.js';
import { frasesDoRobo, textoMenu } from './personalizado.js';

const MAX_OFERTAS = 3;

export function mesclarPerfil(anterior = {}, c = {}) {
  const p = { ...anterior };
  for (const k of ['uso', 'altura_cm', 'aro', 'orcamento_centavos', 'marca']) {
    if (c[k] !== null && c[k] !== undefined) p[k] = c[k];
  }
  if (c.intencoes?.includes('seminova')) p.seminova = true;
  return p;
}

export function resumoPerfil(p = {}) {
  const partes = [];
  if (p.seminova) partes.push('seminova');
  if (p.uso) partes.push(TIPOS[p.uso] ?? p.uso);
  if (p.marca) partes.push(p.marca);
  if (p.aro) partes.push(`aro ${p.aro}`);
  if (p.altura_cm) partes.push(`${(p.altura_cm / 100).toFixed(2).replace('.', ',')} m`);
  if (p.orcamento_centavos) partes.push(`até ${formatarReais(p.orcamento_centavos)}`);
  return partes.join(', ');
}

function combinaPerfil(b, p, { exigirOrcamento = true } = {}) {
  if (p.uso && b.tipo !== p.uso) return false;
  if (p.marca && normalizar(b.marca) !== normalizar(p.marca)) return false;
  if (p.uso === 'infantil' || b.tipo === 'infantil') {
    const aros = p.aro ? [p.aro] : arosInfantis(p.altura_cm);
    if (aros && b.aro && !aros.includes(b.aro)) return false;
  } else {
    if (p.aro && b.aro && b.aro !== p.aro) return false;
    const t = tamanhoPorAltura(p.altura_cm);
    if (t && b.tamanho && b.tamanho !== 'Único' && b.tamanho !== t) return false;
  }
  if (p.orcamento_centavos && b.preco_vista > p.orcamento_centavos) return false;
  if (exigirOrcamento && !p.orcamento_centavos) return false;
  return true;
}

export function escolherBikes(bikes, perfil, { excluir = [], seminova = false } = {}) {
  return bikes
    .filter((b) => b.disponivel && !b.vendida)
    .filter((b) => (seminova ? b.condicao === 'seminova' : b.condicao !== 'seminova'))
    .filter((b) => !excluir.includes(b.id))
    .filter((b) => combinaPerfil(b, perfil, { exigirOrcamento: !seminova }))
    .sort((a, b) => b.preco_vista - a.preco_vista || a.id - b.id)
    .slice(0, MAX_OFERTAS);
}

function perguntasQueFaltam(p, f) {
  const q = [];
  if (!p.uso) q.push(f.pergunta_uso);
  if (!p.altura_cm) q.push(p.uso === 'infantil' ? f.pergunta_altura_crianca : f.pergunta_altura);
  if (!p.orcamento_centavos) q.push(f.pergunta_orcamento);
  // O aro é opcional: só pergunta junto com outra coisa que falte, e uma vez só.
  if (q.length && !p.aro && !p.perguntou_aro && p.uso !== 'infantil' && p.uso !== 'speed') {
    q.push({ aro: true, texto: f.pergunta_aro });
  }
  return q;
}

function textoPerguntas(q) {
  const t = q.map((x) => (typeof x === 'string' ? x : x.texto));
  if (t.length === 1) return t[0];
  return `Para eu te indicar a bike certa, me conta:\n${t.map((x, i) => `${i + 1}. ${x}`).join('\n')}`;
}

const msg = (texto, fotos = []) => ({ texto, fotos });

export function decidir({
  classificacao: c, perfil: anterior = {}, bikes = [], config, primeiraResposta = false,
  ofertadas = [], temAudio = false, temFoto = false, consultaPendente = null, extras = {},
}) {
  const nomeLoja = config?.respostas?.nome_loja?.trim() || 'loja';
  const f = frasesDoRobo(config?.frases);
  const menu = config?.menu?.ativo && config.menu.opcoes?.length ? config.menu : null;
  const intro = primeiraResposta ? `${f.saudacao.replaceAll('{loja}', nomeLoja)} ` : '';
  const perfil = mesclarPerfil(anterior, c);
  const it = new Set(c?.intencoes ?? []);
  const r = {
    acao: 'nada', mensagens: [], perfil, ofertadas: [], consulta: null, alerta: null, avancarEtapa: false,
  };

  // 1) Coisas que só o Pedro resolve: o robô avisa e para naquela conversa.
  const motivoPedro = temAudio ? 'audio'
    : temFoto ? 'foto'
    : it.has('fechar') ? 'fechar'
    : it.has('desconto') ? 'desconto'
    : it.has('pessoa') ? 'pessoa' : null;
  if (motivoPedro) {
    const textos = { audio: f.chamar_audio, foto: f.chamar_foto, fechar: f.chamar_fechar, desconto: f.chamar_desconto, pessoa: f.chamar_pessoa };
    const alertas = {
      audio: 'mandou um áudio', foto: 'mandou uma foto sem texto', fechar: 'quer fechar a compra', desconto: 'pediu desconto', pessoa: 'pediu para falar com você',
    };
    r.acao = 'chamar_pedro';
    r.motivo = motivoPedro;
    r.mensagens.push(msg(intro + textos[motivoPedro]));
    r.alerta = alertas[motivoPedro];
    return r;
  }

  // 1b) Resposta rápida que o Pedro marcou como "chamar o Pedro".
  if (extras.chamarPedro) {
    r.acao = 'chamar_pedro';
    r.motivo = 'resposta_rapida';
    r.mensagens.push(msg(intro + extras.chamarPedro.texto));
    r.alerta = `escreveu "${extras.chamarPedro.palavra}"`;
    return r;
  }

  // 1c) Menu: no primeiro contato sem pedido, ou quando o cliente pede "menu".
  const semPedido = (c?.intencoes ?? []).every((x) => x === 'saudacao' || x === 'outro')
    && !(c?.info ?? []).length && !(extras.respostas ?? []).length;
  if (menu && semPedido && (extras.mostrarMenu || primeiraResposta)) {
    r.acao = 'responder';
    r.mensagens.push(msg(intro + textoMenu(menu)));
    return r;
  }

  // 2) Perguntas de informação: resposta sai do painel; o que não está lá fica para o Pedro.
  const partesInfo = [...(extras.respostas ?? [])];
  const semResposta = [];
  for (const k of c?.info ?? []) {
    const texto = config?.respostas?.[k]?.trim();
    if (texto) partesInfo.push(`*${NOMES_INFO[k]}:* ${texto}`);
    else semResposta.push(NOMES_INFO[k].toLowerCase());
  }
  if (semResposta.length) {
    partesInfo.push(`Sobre ${semResposta.join(' e ')}, vou deixar para o Pedro te responder.`);
    r.alerta = `perguntou sobre ${semResposta.join(' e ')} (não está nas Respostas do painel)`;
  }

  const querBike = it.has('procura') || it.has('seminova') || it.has('mais_opcoes');

  // 3) Desistência: responde com educação e não insiste.
  if (it.has('desistir') && !querBike) {
    r.acao = 'responder';
    r.mensagens.push(msg(intro + [...partesInfo, f.desistir].join('\n\n')));
    return r;
  }

  // 4) Só informação.
  if (!querBike && partesInfo.length) {
    r.acao = 'responder';
    r.mensagens.push(msg(intro + partesInfo.join('\n\n')));
    return r;
  }

  const prefixo = intro + (partesInfo.length ? `${partesInfo.join('\n\n')}\n\n` : '');

  // 5) Bike sob consulta (elétrica ou marca da lista), ou já existe consulta aberta.
  const marcaConsulta = perfil.marca && (config?.marcas_consulta ?? []).some((m) => normalizar(m) === normalizar(perfil.marca));
  const temCadastradaDaMarca = perfil.marca && bikes.some((b) => b.disponivel && !b.vendida && normalizar(b.marca) === normalizar(perfil.marca));
  if (perfil.uso === 'eletrica' || (marcaConsulta && !temCadastradaDaMarca)) {
    return consultar(r, perfil, prefixo, consultaPendente);
  }

  // 6) Seminova: mostra as que tem, com fotos reais e estado.
  if (perfil.seminova && querBike) {
    const lista = escolherBikes(bikes, perfil, { excluir: ofertadas, seminova: true });
    if (lista.length) return oferecer(r, lista, prefixo, `Tenho ${lista.length === 1 ? 'esta seminova' : 'estas seminovas'}:`, true, f);
    return consultar(r, perfil, prefixo, consultaPendente, 'No momento não tenho seminova com esse perfil.');
  }

  // 7) Procura de bike nova.
  if (querBike || it.has('saudacao') || primeiraResposta) {
    const faltam = perguntasQueFaltam(perfil, f);
    if (faltam.length) {
      if (faltam.some((q) => q.aro)) perfil.perguntou_aro = true;
      r.acao = 'perguntar';
      r.mensagens.push(msg(prefixo + textoPerguntas(faltam)));
      return r;
    }
    const lista = escolherBikes(bikes, perfil, { excluir: it.has('mais_opcoes') ? ofertadas : [] });
    if (lista.length) return oferecer(r, lista, prefixo, lista.length === 1 ? 'Separei esta opção para você:' : `Separei ${lista.length} opções para você:`, false, f);
    if (it.has('mais_opcoes') && ofertadas.length) {
      return consultar(r, perfil, prefixo, consultaPendente, 'Cadastradas para esse perfil eram só essas.');
    }
    return consultar(r, perfil, prefixo, consultaPendente, 'Não tenho agora uma opção cadastrada com esse perfil.');
  }

  // 8) Qualquer outra coisa.
  r.acao = 'responder';
  if (!ofertadas.length) r.motivo = 'nao_entendeu';
  const fala = ofertadas.length ? f.depois_oferta
    : menu ? `${f.nao_entendi}\n\n${textoMenu(menu)}` : f.nao_entendi;
  r.mensagens.push(msg(prefixo + fala));
  return r;
}

function oferecer(r, lista, prefixo, abertura, todasFotos = false, f = frasesDoRobo()) {
  r.acao = 'oferecer';
  r.ofertadas = lista.map((b) => b.id);
  r.avancarEtapa = true;
  r.mensagens.push(msg(prefixo + abertura));
  for (const b of lista) r.mensagens.push(msg(textoBike(b), todasFotos ? b.fotos.slice(0, 4) : b.fotos.slice(0, 1)));
  r.mensagens.push(msg(f.oferta_fim));
  return r;
}

function consultar(r, perfil, prefixo, consultaPendente, abertura = '') {
  r.acao = 'consultar';
  const pedido = resumoPerfil(perfil) || 'bike (sem detalhes ainda)';
  r.consulta = { pedido, perfil, atualizar: Boolean(consultaPendente) };
  const faltam = [];
  if (!perfil.altura_cm) faltam.push('sua altura');
  if (!perfil.orcamento_centavos) faltam.push('até quanto quer investir');
  const pedeMais = faltam.length ? ` Se puder, me diga ${faltam.join(' e ')}, que eu já passo para ele.` : '';
  const texto = consultaPendente
    ? `Anotei e já passei para o Pedro: ${pedido}. Ele te responde por aqui.${pedeMais}`
    : `${abertura ? `${abertura} ` : ''}Anotei seu pedido (${pedido}) e o Pedro vai consultar. Ele te responde por aqui com foto, configuração e preço.${pedeMais}`;
  r.mensagens.push(msg(prefixo + texto));
  return r;
}

export { nomeBike };
