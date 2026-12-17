// O que o Pedro configura no painel, sem IA: frases do robô, palavras-chave extras,
// respostas rápidas ("se escrever X, responda Y") e o menu numerado.
// Funciona igual com o leitor por palavras-chave ou com a IA: é aplicado depois da leitura.

import { normalizar } from './interpretar.js';
import { contemChave, palavrasDe } from './casar.js';

export const FRASES_PADRAO = {
  saudacao: 'Olá! Sou o assistente virtual da {loja}.',
  pergunta_uso: 'Vai usar a bike para quê? Cidade/passeio, trilha, estrada ou é para criança?',
  pergunta_altura: 'Qual a sua altura? Assim eu acerto o tamanho do quadro.',
  pergunta_altura_crianca: 'Qual a altura da criança?',
  pergunta_orcamento: 'Até quanto você pretende investir?',
  pergunta_aro: 'Tem preferência de aro (26, 27,5 ou 29)? Se não souber, tudo bem.',
  oferta_fim: 'Gostou de alguma? Se quiser fechar, eu chamo o Pedro para finalizar com você.',
  depois_oferta: 'Se quiser fechar alguma delas ou tirar uma dúvida de preço, é só dizer que eu chamo o Pedro.',
  nao_entendi: 'Não entendi bem. Você está procurando uma bike? Me conta para que vai usar e eu te ajudo.',
  desistir: 'Tudo bem! Se mudar de ideia ou quiser ver outras opções, é só chamar.',
  chamar_fechar: 'Que ótimo! Vou chamar o Pedro para finalizar com você. Ele responde por aqui em breve.',
  chamar_desconto: 'Condição de preço quem vê é o Pedro. Já chamei ele, e ele te responde por aqui em breve.',
  chamar_pessoa: 'Claro! Já chamei o Pedro, e ele te responde por aqui em breve.',
  chamar_audio: 'Recebi seu áudio! Vou chamar o Pedro para ouvir e te responder por aqui.',
  chamar_foto: 'Recebi sua foto! Vou chamar o Pedro para ver e te responder por aqui.',
};

// Categorias de palavra-chave que o Pedro pode ampliar, e o que cada uma faz.
export const CATEGORIAS_PALAVRAS = {
  fechar: { tipo: 'intencao', valor: 'fechar' },
  desconto: { tipo: 'intencao', valor: 'desconto' },
  pessoa: { tipo: 'intencao', valor: 'pessoa' },
  desistir: { tipo: 'intencao', valor: 'desistir' },
  seminova: { tipo: 'intencao', valor: 'seminova' },
  mais_opcoes: { tipo: 'intencao', valor: 'mais_opcoes' },
  saudacao: { tipo: 'intencao', valor: 'saudacao' },
  entrega: { tipo: 'info', valor: 'entrega' },
  garantia: { tipo: 'info', valor: 'garantia' },
  endereco: { tipo: 'info', valor: 'endereco' },
  pagamento: { tipo: 'info', valor: 'pagamento' },
  horario: { tipo: 'info', valor: 'horario' },
  urbana: { tipo: 'uso', valor: 'urbana' },
  mtb: { tipo: 'uso', valor: 'mtb' },
  speed: { tipo: 'uso', valor: 'speed' },
  infantil: { tipo: 'uso', valor: 'infantil' },
  eletrica: { tipo: 'uso', valor: 'eletrica' },
};

export const ACOES_MENU = {
  bikes: 'Ver bikes novas',
  seminovas: 'Ver seminovas',
  entrega: 'Responder Entrega',
  garantia: 'Responder Garantia',
  endereco: 'Responder Endereço',
  pagamento: 'Responder Pagamento',
  horario: 'Responder Horário',
  pedro: 'Chamar o Pedro',
  texto: 'Responder um texto meu',
};

export const MENU_PADRAO = {
  ativo: false,
  abertura: 'Como posso te ajudar? Responda com o número:',
  opcoes: [
    { rotulo: 'Quero uma bike nova', acao: 'bikes', texto: '' },
    { rotulo: 'Bikes seminovas', acao: 'seminovas', texto: '' },
    { rotulo: 'Entrega', acao: 'entrega', texto: '' },
    { rotulo: 'Formas de pagamento', acao: 'pagamento', texto: '' },
    { rotulo: 'Falar com o Pedro', acao: 'pedro', texto: '' },
  ],
};

export function frasesDoRobo(personalizadas = {}) {
  const f = { ...FRASES_PADRAO };
  for (const [k, v] of Object.entries(personalizadas ?? {})) if (k in f && String(v ?? '').trim()) f[k] = String(v).trim();
  return f;
}

export function textoMenu(menu) {
  return [menu.abertura, ...menu.opcoes.map((o, i) => `*${i + 1}* - ${o.rotulo}`)].join('\n');
}

// Comparação tolerante (plural, verbo, ordem das palavras, erro de digitação): veja casar.js.
const contem = (palavrasMsg, chave) => contemChave(palavrasMsg, chave);

// Junta o que o leitor entendeu com o que o Pedro configurou.
// Devolve a classificação ampliada e "extras" para a decisão.
export function aplicarPersonalizacao(classificacao, textos, cfg = {}) {
  const c = { ...classificacao, intencoes: [...classificacao.intencoes], info: [...(classificacao.info ?? [])] };
  const partes = (Array.isArray(textos) ? textos : [textos]).map(normalizar).filter(Boolean);
  const t = palavrasDe(partes.join(' . '));
  const extras = { respostas: [], chamarPedro: null, mostrarMenu: false, bateu: [] };
  const add = (lista, v) => { if (!lista.includes(v)) lista.push(v); };

  // Palavras extras do Pedro.
  for (const [cat, palavras] of Object.entries(cfg.palavras ?? {})) {
    const def = CATEGORIAS_PALAVRAS[cat];
    const achou = (palavras ?? []).find((p) => contem(t, p));
    if (!def || !achou) continue;
    extras.bateu.push({ onde: 'palavra', categoria: cat, palavra: achou });
    if (def.tipo === 'intencao') add(c.intencoes, def.valor);
    if (def.tipo === 'info') { add(c.info, def.valor); add(c.intencoes, 'info'); }
    if (def.tipo === 'uso' && !c.uso) { c.uso = def.valor; add(c.intencoes, 'procura'); }
  }
  if (c.intencoes.includes('desistir')) c.intencoes = c.intencoes.filter((x) => x !== 'fechar');

  // Menu: número sozinho escolhe a opção; "menu" sozinho mostra o menu.
  const menu = cfg.menu;
  if (menu?.ativo && menu.opcoes?.length) {
    const ultima = partes.at(-1) ?? '';
    const num = /^\*?(\d)\*?[.)]?$/.exec(ultima);
    const opcao = num ? menu.opcoes[Number(num[1]) - 1] : null;
    if (opcao) {
      if (opcao.acao === 'bikes') add(c.intencoes, 'procura');
      else if (opcao.acao === 'seminovas') { add(c.intencoes, 'seminova'); add(c.intencoes, 'procura'); }
      else if (opcao.acao === 'pedro') add(c.intencoes, 'pessoa');
      else if (opcao.acao === 'texto') { if (opcao.texto) extras.respostas.push(opcao.texto); else add(c.intencoes, 'pessoa'); }
      else { add(c.info, opcao.acao); add(c.intencoes, 'info'); }
    } else if (/^(menu|opcoes|inicio|comecar)$/.test(ultima)) {
      extras.mostrarMenu = true;
    }
  }

  // Respostas rápidas.
  for (const r of cfg.rapidas ?? []) {
    const achou = (r.palavras ?? []).find((p) => contem(t, p));
    if (!achou) continue;
    extras.bateu.push({ onde: 'rapida', palavra: achou });
    if (r.chamar_pedro) { extras.chamarPedro ??= { texto: r.texto, palavra: r.palavras.find((p) => contem(t, p)) }; continue; }
    if (r.texto && !extras.respostas.includes(r.texto)) extras.respostas.push(r.texto);
  }

  c.intencoes = c.intencoes.filter((x) => x !== 'outro' || c.intencoes.length === 1);
  if (!c.intencoes.length) c.intencoes = ['outro'];
  return { classificacao: c, extras };
}

// ---------- Conferência do que vem do painel ----------
const texto = (v, max) => String(v ?? '').trim().slice(0, max);

export function validarFrases(dados = {}) {
  const f = {};
  for (const k of Object.keys(FRASES_PADRAO)) {
    const v = texto(dados[k], 1000);
    if (v && v !== FRASES_PADRAO[k]) f[k] = v;
  }
  return f;
}

function listaPalavras(v) {
  const lista = Array.isArray(v) ? v : String(v ?? '').split(/[,\n]/);
  return [...new Set(lista.map((p) => texto(p, 60)).filter((p) => normalizar(p).length >= 2))].slice(0, 60);
}

export function validarPalavras(dados = {}) {
  const p = {};
  for (const k of Object.keys(CATEGORIAS_PALAVRAS)) {
    const l = listaPalavras(dados[k]);
    if (l.length) p[k] = l;
  }
  return p;
}

export function validarRapidas(lista = []) {
  if (!Array.isArray(lista)) throw new Error('Lista de respostas rápidas inválida.');
  if (lista.length > 60) throw new Error('No máximo 60 respostas rápidas.');
  return lista.map((r, i) => {
    const palavras = listaPalavras(r?.palavras);
    const t = texto(r?.texto, 1500);
    const chamar = Boolean(r?.chamar_pedro);
    if (!palavras.length) throw new Error(`Resposta rápida ${i + 1}: falta a palavra-chave.`);
    if (!t) throw new Error(`Resposta rápida ${i + 1}: falta o texto da resposta.`);
    return { palavras, texto: t, chamar_pedro: chamar };
  });
}

export function validarMenu(m = {}) {
  const opcoes = Array.isArray(m.opcoes) ? m.opcoes : [];
  if (opcoes.length > 9) throw new Error('O menu tem no máximo 9 opções.');
  const ok = opcoes.map((o, i) => {
    const rotulo = texto(o?.rotulo, 80);
    const acao = o?.acao in ACOES_MENU ? o.acao : null;
    if (!rotulo) throw new Error(`Opção ${i + 1} do menu: falta o nome.`);
    if (!acao) throw new Error(`Opção ${i + 1} do menu: escolha o que ela faz.`);
    const t = texto(o?.texto, 1500);
    if (acao === 'texto' && !t) throw new Error(`Opção ${i + 1} do menu: escreva o texto da resposta.`);
    return { rotulo, acao, texto: acao === 'texto' ? t : '' };
  });
  const ativo = Boolean(m.ativo);
  if (ativo && !ok.length) throw new Error('Para ligar o menu, coloque pelo menos uma opção.');
  return { ativo, abertura: texto(m.abertura, 400) || MENU_PADRAO.abertura, opcoes: ok };
}
