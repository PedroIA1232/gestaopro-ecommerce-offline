// Entende a mensagem do cliente.
// Nesta fase é um leitor por palavras-chave. Na etapa 5 a IA passa a gerar esta mesma
// classificação, e ela é conferida por validarClassificacao antes de ser usada.

export const INTENCOES = ['saudacao', 'procura', 'info', 'fechar', 'desconto', 'pessoa', 'desistir', 'seminova', 'mais_opcoes', 'outro'];
export const INFOS = ['entrega', 'garantia', 'endereco', 'pagamento', 'horario'];
export const USOS = ['urbana', 'mtb', 'speed', 'infantil', 'eletrica'];

export function normalizar(t) {
  return String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

const FECHAR = [
  /\bquero (fechar|comprar|levar|pagar)\b/, /\bvou (levar|querer|comprar|fechar|ficar com)\b/,
  /\b(pode|podem) separar\b/, /\bsepara (pra|para) mim\b/, /\bfechou\b/, /^fechado\b/,
  /\bfechar (negocio|a compra|o pedido)\b/, /\bcomo (faco|faz) (pra|para) (comprar|pagar|fechar)\b/,
  /\bquero (essa|esta|ela)\b/,
];
const DESISTIR = /\b(desisti|vou pensar|deixa pra la|nao tenho (mais )?interesse|(nao|nem) vou (mais )?(levar|querer|comprar|fechar))\b/;
const DESCONTO = /\b(desconto|abaixa|abaixar|faz por|faz mais barato|consegue (fazer|baixar|um preco|melhorar)|melhorar (o|esse|esse ai|seu) preco|melhor preco|menor preco|chorinho|negociar|da pra fazer)\b/;
const PESSOA = /\b(atendente|humano|pessoa de verdade|falar com (o |a |uma |um )?(pedro|dono|vendedor|alguem|pessoa|gerente|humano)|e robo)\b/;
const SAUDACAO = /^(oi+|ola|opa|bom dia|boa tarde|boa noite|e ai|eai|salve|ei)\b/;
const SEMINOVA = /\b(usada|usadas|usado|seminova|seminovas|semi nova|semi-nova|segunda mao)\b/;
const MAIS = /\b(outras opcoes|mais opcoes|outras bikes|tem outra|tem outras|tem mais|outros modelos|mais alguma)\b/;
const PROCURA = /\b(bike|bikes|bicicleta|bicicletas|magrela|procuro|procurando|preciso de uma|quero uma|tem alguma)\b/;
const INFO = {
  entrega: /\b(entreg(a|as|am|ar|amos|ue|uem|ador)|fretes?|envi(a|am|ar|o|os)|mandam pra|manda pra|delivery|motoboy)\b/,
  garantia: /\bgarantias?\b/,
  endereco: /\b(enderecos?|onde fica|onde voces ficam|onde e a loja|localizacao|qual o local|como chego|como chegar)\b/,
  pagamento: /\b(pagamentos?|pix|cart(ao|oes)|credito|debito|boletos?|parcel(a|as|am|ar|ado|ada|amento)|forma de pag|formas de pag|aceita|aceitam|a vista)\b/,
  horario: /\b(horarios?|que horas|abre|abrem|aberto|aberta|funciona|funcionam|funcionamento)\b|\bhoras fecha\b/,
};
const USO = [
  ['eletrica', /\beletric/],
  ['infantil', /\b(crianca|criancas|infantil|filho|filha|menino|menina|sobrinh\w*|neto|neta)\b/],
  ['speed', /\b(speed|estrada|road|asfalto|triathlon|pedal longo)\b/],
  ['mtb', /\b(trilha|trilhas|mtb|montanha|mountain|terra|serra|cross country)\b/],
  ['urbana', /\b(cidade|urbana|trabalho|trabalhar|passeio|passear|dia a dia|lazer|faculdade|mercado|ciclovia|praia)\b/],
];

function temNegacaoAntes(texto, idx) {
  return /\b(nao|nem|nunca)\b(\s+\S+){0,2}\s*$/.test(texto.slice(Math.max(0, idx - 25), idx));
}

function lerAltura(t) {
  const padroes = [
    [/\b1 metro e (\d{2})\b/, (r) => 100 + Number(r[1])],
    [/\b1\s?m\s?(\d{2})\b/, (r) => 100 + Number(r[1])],
    [/\b1 e (\d{2})\b/, (r) => 100 + Number(r[1])],
    [/(?<![\d$])\b([12])[,.](\d{2})(?!\d)\s*(m\b|metros?\b|de altura)?(?!\s*mil)/, (r) => Number(r[1]) * 100 + Number(r[2])],
    [/\b(\d{3})\s*cm\b/, (r) => Number(r[1])],
    [/\b(meco|tenho|altura(?: de| e)?)\s*(\d{3})\b(?!\s*(reais|conto|mil))/, (r) => Number(r[2])],
  ];
  for (const [re, f] of padroes) {
    const r = re.exec(t);
    if (r) {
      const cm = f(r);
      if (cm >= 80 && cm <= 220) return { cm, trecho: r[0] };
    }
  }
  return null;
}

function numeroBR(s) {
  // "2.500" -> 2500 ; "2,5" -> 2.5
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return Number(s.replace(',', '.'));
}

function lerOrcamento(t) {
  const padroes = [
    [/(\d+(?:[.,]\d+)?)\s*(mil|k)\b/, (r) => numeroBR(r[1]) * 1000],
    [/r\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?/, (r) => numeroBR(r[1]) + (r[2] ? Number(r[2]) / 100 : 0)],
    [/\b(\d{1,3}(?:\.\d{3})+|\d{3,6})(?:,(\d{2}))?\s*(reais|conto|contos|pila)\b/, (r) => numeroBR(r[1]) + (r[2] ? Number(r[2]) / 100 : 0)],
    [/\bate\s*(\d{1,3}(?:\.\d{3})+|\d{3,6})\b/, (r) => numeroBR(r[1])],
  ];
  for (const [re, f] of padroes) {
    const r = re.exec(t);
    if (r) {
      const reais = f(r);
      if (reais >= 100 && reais <= 200000) return Math.round(reais * 100);
    }
  }
  return null;
}

export function interpretarPorRegras(textos, { marcas = [] } = {}) {
  const partes = (Array.isArray(textos) ? textos : [textos]).map(normalizar).filter(Boolean);
  const t = partes.join(' . ');
  const intencoes = new Set();
  const info = new Set();

  if (partes.some((p) => SAUDACAO.test(p))) intencoes.add('saudacao');

  for (const re of FECHAR) {
    for (const p of partes) {
      const r = re.exec(p);
      if (r && !temNegacaoAntes(p, r.index)) intencoes.add('fechar');
    }
  }
  if (DESISTIR.test(t)) { intencoes.add('desistir'); intencoes.delete('fechar'); }
  if (DESCONTO.test(t)) intencoes.add('desconto');
  if (PESSOA.test(t)) intencoes.add('pessoa');
  if (SEMINOVA.test(t)) intencoes.add('seminova');
  if (MAIS.test(t)) intencoes.add('mais_opcoes');
  for (const [k, re] of Object.entries(INFO)) if (re.test(t)) info.add(k);
  if (info.size) intencoes.add('info');

  let resto = t;
  const altura = lerAltura(resto);
  if (altura) resto = resto.replace(altura.trecho, ' ');
  const aroR = /\baro\s*(\d{2})(?:[,.](5))?\b/.exec(resto);
  const aro = aroR ? (aroR[2] ? `${aroR[1]},5` : aroR[1]) : null;
  if (aroR) resto = resto.replace(aroR[0], ' ');
  const orcamento = lerOrcamento(resto);

  const uso = USO.find(([, re]) => re.test(t))?.[0] ?? null;
  const marca = marcas.find((m) => new RegExp(`\\b${normalizar(m).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t)) ?? null;

  if (uso || altura || aro || orcamento || marca || PROCURA.test(t)) intencoes.add('procura');
  if (!intencoes.size) intencoes.add('outro');

  return {
    intencoes: [...intencoes],
    info: [...info],
    uso,
    altura_cm: altura?.cm ?? null,
    aro,
    orcamento_centavos: orcamento,
    marca,
  };
}

// Confere uma classificação (vinda das regras ou, depois, da IA) antes de usar.
export function validarClassificacao(c) {
  const erro = (e) => ({ ok: false, erro: e });
  if (!c || typeof c !== 'object') return erro('classificação vazia');
  if (!Array.isArray(c.intencoes) || !c.intencoes.length || c.intencoes.some((x) => !INTENCOES.includes(x))) return erro('intenções inválidas');
  const info = c.info ?? [];
  if (!Array.isArray(info) || info.some((x) => !INFOS.includes(x))) return erro('info inválida');
  const nulo = (v) => v === null || v === undefined;
  if (!nulo(c.uso) && !USOS.includes(c.uso)) return erro('uso inválido');
  if (!nulo(c.altura_cm) && !(Number.isInteger(c.altura_cm) && c.altura_cm >= 80 && c.altura_cm <= 220)) return erro('altura inválida');
  if (!nulo(c.aro) && !/^\d{2}(,5)?$/.test(String(c.aro))) return erro('aro inválido');
  if (!nulo(c.orcamento_centavos) && !(Number.isInteger(c.orcamento_centavos) && c.orcamento_centavos > 0)) return erro('orçamento inválido');
  if (!nulo(c.marca) && typeof c.marca !== 'string') return erro('marca inválida');
  return {
    ok: true,
    valor: {
      intencoes: c.intencoes, info, uso: c.uso ?? null, altura_cm: c.altura_cm ?? null,
      aro: c.aro ?? null, orcamento_centavos: c.orcamento_centavos ?? null, marca: c.marca ?? null,
    },
  };
}
