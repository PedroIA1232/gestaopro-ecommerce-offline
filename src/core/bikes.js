import { formatarReais } from './dinheiro.js';

export const TIPOS = {
  urbana: 'Urbana / passeio', mtb: 'MTB / trilha', speed: 'Speed / estrada', infantil: 'Infantil', eletrica: 'Elétrica',
};
export const TAMANHOS = ['P', 'M', 'G', 'GG', 'Único'];

const inteiro = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

// Confere uma bike antes de salvar. Devolve { ok, erros, bike } com os campos já limpos.
export function validarBike(dados) {
  const erros = [];
  const d = dados || {};
  const bike = {
    marca: String(d.marca ?? '').trim(),
    modelo: String(d.modelo ?? '').trim(),
    tipo: String(d.tipo ?? '').trim(),
    aro: String(d.aro ?? '').trim().replace('.', ','),
    tamanho: String(d.tamanho ?? '').trim(),
    marchas: d.marchas === '' || d.marchas == null ? null : inteiro(d.marchas),
    fotos: Array.isArray(d.fotos) ? d.fotos.filter((f) => typeof f === 'string' && f).slice(0, 8) : [],
    preco_vista: inteiro(d.preco_vista),
    parcelas: inteiro(d.parcelas),
    parcela_valor: inteiro(d.parcela_valor),
    condicao: d.condicao === 'seminova' ? 'seminova' : 'nova',
    estado: String(d.estado ?? '').trim(),
    descricao: String(d.descricao ?? '').trim(),
    disponivel: d.disponivel === undefined ? true : Boolean(d.disponivel),
    vendida: Boolean(d.vendida),
    origem: d.origem === 'consulta' ? 'consulta' : 'cadastro',
  };

  if (!bike.marca) erros.push('Falta a marca.');
  if (!bike.modelo) erros.push('Falta o modelo.');
  if (!TIPOS[bike.tipo]) erros.push('Escolha o tipo da bike.');
  if (bike.tamanho && !TAMANHOS.includes(bike.tamanho)) erros.push('Tamanho deve ser P, M, G, GG ou Único.');
  if (bike.marchas !== null && (!Number.isInteger(bike.marchas) || bike.marchas < 1 || bike.marchas > 40)) erros.push('Número de marchas inválido.');
  if (!Number.isInteger(bike.preco_vista) || bike.preco_vista <= 0) erros.push('Preço à vista inválido.');
  if (!Number.isInteger(bike.parcelas) || bike.parcelas < 1 || bike.parcelas > 24) erros.push('Número de parcelas deve ser de 1 a 24.');
  if (!Number.isInteger(bike.parcela_valor) || bike.parcela_valor <= 0) erros.push('Valor da parcela inválido.');

  if (!erros.length) {
    const total = bike.parcelas * bike.parcela_valor;
    if (total < bike.preco_vista) {
      erros.push(`O total parcelado (${bike.parcelas}x de ${formatarReais(bike.parcela_valor)} = ${formatarReais(total)}) ficou menor que o preço à vista (${formatarReais(bike.preco_vista)}). Confira os valores.`);
    }
  }
  if (bike.vendida) bike.disponivel = false;
  return { ok: erros.length === 0, erros, bike };
}

export function tamanhoPorAltura(cm) {
  if (!cm) return null;
  if (cm < 160) return 'P';
  if (cm < 172) return 'M';
  if (cm < 185) return 'G';
  return 'GG';
}

// Bike infantil se escolhe pelo aro, conforme a altura da criança.
export function arosInfantis(cm) {
  if (!cm) return null;
  if (cm <= 105) return ['12', '16'];
  if (cm <= 120) return ['16', '20'];
  if (cm <= 135) return ['20', '24'];
  return ['24', '26'];
}

export function nomeBike(b) {
  return `${b.marca} ${b.modelo}`.trim();
}

// Texto de oferta. Preço e parcela vêm SEMPRE do cadastro.
export function textoBike(b) {
  const conf = [
    b.aro ? `Aro ${b.aro}` : null,
    b.tamanho && b.tamanho !== 'Único' ? `quadro ${b.tamanho}` : null,
    b.marchas ? `${b.marchas} ${b.marchas === 1 ? 'marcha' : 'marchas'}` : null,
  ].filter(Boolean).join(', ');
  const linhas = [`*${nomeBike(b)}*${conf ? ` (${conf})` : ''}`];
  if (b.descricao) linhas.push(b.descricao);
  if (b.condicao === 'seminova') {
    linhas.push('Seminova, peça única.');
    if (b.estado) linhas.push(`Estado: ${b.estado}`);
  }
  linhas.push(`À vista: ${formatarReais(b.preco_vista)}`);
  linhas.push(`Parcelado: ${b.parcelas}x de ${formatarReais(b.parcela_valor)}`);
  return linhas.join('\n');
}
