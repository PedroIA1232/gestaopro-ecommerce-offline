// Compara a mensagem do cliente com uma palavra-chave do Pedro, de um jeito tolerante:
// - singular e plural, masculino e feminino, verbo conjugado: "entrega" = "entregas" = "entregam"
// - frase com várias palavras: basta todas aparecerem, em qualquer ordem ("faz entrega" acha "vocês fazem entrega?")
// - palavrinhas como "de", "o", "vocês" não precisam aparecer
// - um erro de digitação em palavra comprida: "bagajeiro" = "bagageiro"
// Acento e maiúscula não importam.

import { normalizar } from './interpretar.js';

export const palavrasDe = (t) => normalizar(t).split(/[^a-z0-9]+/).filter(Boolean);

const VAZIAS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'uns', 'umas',
  'e', 'ou', 'para', 'pra', 'pro', 'com', 'por', 'que', 'se', 'me', 'te', 'voce', 'voces', 'vc', 'vcs', 'ce', 'oce',
  'tem', 'ter', 'tbm', 'tb', 'tambem', 'ai', 'la', 'aqui', 'qual', 'quais', 'como', 'eu', 'meu', 'minha', 'seu', 'sua',
]);

// Finais que só mudam a forma da palavra (plural, gênero, verbo). Comparados depois de tirar a vogal final.
const FINAIS = new Set([
  's', 'm', 'r', 'u', 'i', 'am', 'em', 'ar', 'er', 'ir', 'ou', 'eu', 'iu', 'ei', 'ad', 'id', 'and', 'end', 'ind',
  'av', 'aram', 'eram', 'iram', 'ass', 'ess', 'iss', 'ari', 'eri', 'iri', 'ariam', 'eriam',
]);

function raiz(p) {
  let r = p;
  if (r.length > 4) {
    if (/(oes|aes)$/.test(r)) r = `${r.slice(0, -3)}ao`;
    else if (r.endsWith('ns')) r = `${r.slice(0, -2)}m`;
    else if (/[rzl]es$/.test(r)) r = r.slice(0, -2);
    else if (r.endsWith('s')) r = r.slice(0, -1);
  } else if (r.length === 4 && r.endsWith('s')) r = r.slice(0, -1);
  if (r.length > 4 && /[aoe]$/.test(r)) r = r.slice(0, -1);
  return r;
}

function distanciaAteUm(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  const [longa, curta] = a.length > b.length ? [a, b] : [b, a];
  return longa.slice(i + 1) === curta.slice(i);
}

// A palavra da chave (k) e a da mensagem (m) são "a mesma"?
export function parecidas(k, m) {
  if (k === m) return true;
  if (k.length <= 2 || m.length <= 2 || /\d/.test(k) || /\d/.test(m)) return false;
  const rk = raiz(k);
  const rm = raiz(m);
  if (rk === rm) return true;
  const [curta, longa] = rk.length <= rm.length ? [rk, rm] : [rm, rk];
  if (curta.length >= 3 && longa.startsWith(curta) && FINAIS.has(longa.slice(curta.length))) return true;
  return Math.min(k.length, m.length) >= 6 && distanciaAteUm(k, m);
}

// A mensagem contém a palavra-chave (palavra ou frase)?
export function contemChave(mensagem, chave) {
  const msg = Array.isArray(mensagem) ? mensagem : palavrasDe(mensagem);
  const ch = palavrasDe(chave);
  if (!ch.length || !msg.length) return false;
  const uteis = ch.filter((p) => !VAZIAS.has(p));
  if (!uteis.length) {
    // Chave só de palavrinhas ("e ai"): precisa aparecer igual, na ordem.
    return ` ${msg.join(' ')} `.includes(` ${ch.join(' ')} `);
  }
  return uteis.every((k) => msg.some((m) => parecidas(k, m)));
}

// Qual chave da lista bateu (ou null).
export const chaveQueBate = (mensagem, chaves = []) => {
  const msg = Array.isArray(mensagem) ? mensagem : palavrasDe(mensagem);
  return chaves.find((c) => contemChave(msg, c)) ?? null;
};
