// Demonstração no navegador: o "servidor" roda dentro da própria página, com os dados guardados neste navegador.
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { criarLoja } from '../src/app/loja.js';
import { criarApi } from '../src/app/api.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';
import { carregarExemplos } from '../src/app/exemplos.js';

const CHAVE = 'painel-bikes-demo-v1';
const SENHA = 'demo123';
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* navegador sem armazenamento */ } };
const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

let inicial = null;
try { inicial = JSON.parse(ler(CHAVE)); } catch { inicial = null; }
let espera;
const banco = criarBancoMemoria({
  inicial,
  aoMudar: () => { clearTimeout(espera); espera = setTimeout(() => guardar(CHAVE, JSON.stringify(banco.exportar())), 300); },
});
const loja = criarLoja({ banco, interpretar: async (t, c) => interpretarPorRegras(t, c), esperaMs: 4000 });
carregarExemplos(loja);
const api = criarApi({ loja, conferirSenha: (s) => s === SENHA, salvarFoto: async (dataUrl) => dataUrl });

let token = ler(`${CHAVE}-sessao`);
window.PAINEL_API = async (metodo, caminho, corpo) => {
  const r = await api.tratar({ metodo, caminho, corpo: corpo ? JSON.parse(JSON.stringify(corpo)) : null, token });
  if (r.token) { token = r.token; guardar(`${CHAVE}-sessao`, token); }
  if (caminho === '/api/logout') { token = null; guardar(`${CHAVE}-sessao`, ''); }
  return { status: r.status, json: JSON.parse(JSON.stringify(r.json ?? {})) };
};
window.PAINEL_DICA_SENHA = `Demonstração: a senha é ${SENHA}. Os dados ficam só neste navegador.`;
setInterval(() => { loja.processarPendentes().catch((e) => console.error(e)); }, 1000);
