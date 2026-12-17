// Núcleo do sistema: recebe mensagens, chama as regras, grava conversas e CRM.
// Não sabe nada de WhatsApp, de IA nem do painel: eles entram como "peças" (canal, interpretar, banco).

import { decidir, resumoPerfil } from '../core/regras.js';
import { validarClassificacao } from '../core/interpretar.js';
import { validarBike, textoBike, nomeBike } from '../core/bikes.js';
import { roboLigado, lerHora, dataEmSaoPaulo, dataValida, DIAS } from '../core/horario.js';

const NOME_DIA = { seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sab: 'sábado', dom: 'domingo' };
import { CONFIG_PADRAO, ETAPAS } from '../core/config.js';
import { ErroDuplicado, ESQUEMA } from '../dados/esquema.js';
import { anexoValido } from '../core/anexo.js';
import {
  aplicarPersonalizacao, validarFrases, validarPalavras, validarRapidas, validarMenu,
  FRASES_PADRAO, MENU_PADRAO, CATEGORIAS_PALAVRAS, ACOES_MENU,
} from '../core/personalizado.js';

export class ErroUsuario extends Error {
  constructor(mensagem, status = 400) { super(mensagem); this.status = status; }
}

const soDigitos = (t) => String(t ?? '').replace(/\D/g, '');

// Celular brasileiro aparece com ou sem o 9 na frente (o WhatsApp às vezes usa o formato antigo).
export function variantesTelefone(tel) {
  const t = soDigitos(tel);
  const v = [t];
  if (/^55\d{2}9\d{8}$/.test(t)) v.push(t.slice(0, 4) + t.slice(5));
  else if (/^55\d{2}[6-9]\d{7}$/.test(t)) v.push(`${t.slice(0, 4)}9${t.slice(4)}`);
  return v;
}

export function criarLoja({ banco, interpretar, canal = { enviar: async () => {} }, agora = () => Date.now(), esperaMs = 6000, leitor = 'palavras' }) {
  const processando = new Set();

  // ---------- Configuração ----------
  function lerConfig(chave) {
    const linha = banco.listar('config', { chave })[0];
    return linha ? linha.valor : structuredClone(CONFIG_PADRAO[chave]);
  }
  function gravarConfig(chave, valor) {
    const linha = banco.listar('config', { chave })[0];
    if (linha) banco.atualizar('config', linha.id, { valor });
    else banco.inserir('config', { chave, valor });
    return valor;
  }
  function config() {
    return {
      robo: lerConfig('robo'), respostas: lerConfig('respostas'), marcas_consulta: lerConfig('marcas_consulta'),
      frases: lerConfig('frases'), palavras: lerConfig('palavras'), rapidas: lerConfig('rapidas'), menu: lerConfig('menu'),
      whatsapp: lerConfig('whatsapp'),
    };
  }
  // Tudo o que a aba "Robô" do painel edita, com os padrões para mostrar.
  function textosDoRobo() {
    const c = config();
    return {
      frases: c.frases, frases_padrao: FRASES_PADRAO, palavras: c.palavras, categorias: Object.keys(CATEGORIAS_PALAVRAS),
      rapidas: c.rapidas, menu: c.menu, acoes_menu: ACOES_MENU,
    };
  }
  const comErroDeUsuario = (fn) => { try { return fn(); } catch (e) { throw new ErroUsuario(e.message); } };
  const salvarFrases = (dados) => gravarConfig('frases', validarFrases(dados ?? {}));
  const salvarPalavras = (dados) => gravarConfig('palavras', validarPalavras(dados ?? {}));
  const salvarRapidas = (lista) => gravarConfig('rapidas', comErroDeUsuario(() => validarRapidas(lista)));
  const salvarMenu = (dados) => gravarConfig('menu', comErroDeUsuario(() => validarMenu(dados ?? {})));
  function salvarRobo(dados) {
    const atual = lerConfig('robo');
    const novo = { ...atual, ...dados };
    if (!['ligado', 'desligado', 'horario'].includes(novo.modo)) throw new ErroUsuario('Modo do robô inválido.');
    if (lerHora(novo.inicio) === null || lerHora(novo.fim) === null) throw new ErroUsuario('Horário inválido. Use o formato 18:00.');
    let dias = null;
    if (novo.dias) {
      if (typeof novo.dias !== 'object') throw new ErroUsuario('Horário por dia inválido.');
      dias = {};
      for (const d of DIAS) {
        const h = novo.dias[d] ?? { ligado: true, inicio: novo.inicio, fim: novo.fim };
        if (lerHora(h.inicio) === null || lerHora(h.fim) === null) throw new ErroUsuario(`Horário inválido em ${NOME_DIA[d]}. Use o formato 18:00.`);
        dias[d] = { ligado: Boolean(h.ligado), inicio: String(h.inicio), fim: String(h.fim) };
      }
    }
    return gravarConfig('robo', { modo: novo.modo, inicio: novo.inicio, fim: novo.fim, ...(dias ? { dias } : {}) });
  }
  function salvarRespostas(dados) {
    const atual = lerConfig('respostas');
    const novo = { ...atual };
    for (const k of Object.keys(CONFIG_PADRAO.respostas)) if (dados[k] !== undefined) novo[k] = String(dados[k]).trim().slice(0, 1500);
    return gravarConfig('respostas', novo);
  }
  function salvarMarcasConsulta(lista) {
    const limpa = [...new Set((Array.isArray(lista) ? lista : String(lista).split(','))
      .map((m) => String(m).trim()).filter(Boolean))];
    return gravarConfig('marcas_consulta', limpa);
  }
  // Modo teste: lista de números que o robô pode responder pelo WhatsApp (vazia = todos).
  function salvarModoTeste(numeros) {
    const lista = [...new Set((Array.isArray(numeros) ? numeros : String(numeros ?? '').split(/[\n,;]+/))
      .map((n) => soDigitos(n)).filter(Boolean).map((n) => (n.length <= 11 ? `55${n}` : n)))];
    if (lista.some((n) => n.length < 12 || n.length > 13)) throw new ErroUsuario('Confira os números do modo teste: use DDD + número, ex.: 11 91234-5678.');
    return gravarConfig('whatsapp', { ...lerConfig('whatsapp'), so_numeros: lista.slice(0, 30) });
  }
  const liberadoNoTeste = (conv) => {
    if (conv.canal !== 'whatsapp') return true;
    const lista = lerConfig('whatsapp').so_numeros ?? [];
    if (!lista.length) return true;
    const tel = clienteDaConversa(conv)?.telefone;
    return variantesTelefone(tel).some((v) => lista.some((n) => variantesTelefone(n).includes(v)));
  };
  const roboLigadoAgora = () => roboLigado(lerConfig('robo'), agora());

  // ---------- Alertas ----------
  function criarAlerta(tipo, texto, conversa_id = null) {
    return banco.inserir('alertas', { tipo, texto, conversa_id, lido: false, criado: agora() });
  }
  const listarAlertas = ({ todos = false } = {}) => banco.listar('alertas', todos ? {} : { lido: false }).reverse();
  const marcarAlertaLido = (id) => banco.atualizar('alertas', Number(id), { lido: true });

  // ---------- Clientes e conversas ----------
  function clienteDaConversa(conv) { return banco.obter('clientes', conv.cliente_id); }
  const nomeCliente = (c) => c?.nome || c?.telefone || 'Cliente';

  const acharCliente = (telefone) => variantesTelefone(telefone).map((t) => banco.listar('clientes', { telefone: t })[0]).find(Boolean);
  function acharOuCriarConversa(telefone, nome, canalNome) {
    let cliente = acharCliente(telefone);
    if (!cliente) {
      cliente = banco.inserir('clientes', {
        telefone, nome: nome || '', procura: '', etapa: 'Novo', anotacoes: '', proximo_contato: '', valor_venda: null, criado: agora(), atualizado: agora(), etapa_em: agora(),
      });
    } else if (nome && !cliente.nome) {
      cliente = banco.atualizar('clientes', cliente.id, { nome });
    }
    let conversa = banco.listar('conversas', { cliente_id: cliente.id })[0];
    if (!conversa) {
      conversa = banco.inserir('conversas', {
        cliente_id: cliente.id, robo_ativo: true, perfil: {}, ofertadas: [], pendente: false, aguardando_pedro: false,
        ultima_entrada: 0, ultima_lida: 0, versao_pedro: 0, apresentou: false, canal: canalNome, atualizado: agora(),
      });
    }
    return { cliente, conversa };
  }

  // Chega mensagem do cliente (do WhatsApp ou do simulador).
  function receberMensagem({ telefone, nome = '', ext_id = null, tipo = 'texto', texto = '', anexo = null, grupo = false, canal: canalNome = 'whatsapp' }) {
    if (grupo) return { ignorada: 'grupo' };
    const tel = soDigitos(telefone);
    if (tel.length < 8) throw new ErroUsuario('Número de telefone inválido.');
    return banco.transacao(() => {
      const { cliente, conversa } = acharOuCriarConversa(tel, String(nome).trim().slice(0, 80), canalNome);
      if (ext_id && banco.listar('mensagens', { conversa_id: conversa.id, ext_id: String(ext_id) }).length) {
        return { duplicada: true, conversa_id: conversa.id };
      }
      try {
        banco.inserir('mensagens', {
          conversa_id: conversa.id, ext_id: ext_id ? String(ext_id) : null, direcao: 'entrada', autor: 'cliente',
          tipo: ['texto', 'audio', 'imagem'].includes(tipo) ? tipo : 'texto', texto: String(texto ?? '').slice(0, 4000), fotos: [], anexo: anexoValido(anexo) ?? null, lote: null, criado: agora(),
        });
      } catch (e) {
        if (e instanceof ErroDuplicado) return { duplicada: true, conversa_id: conversa.id };
        throw e;
      }
      banco.atualizar('conversas', conversa.id, { pendente: true, ultima_entrada: agora(), atualizado: agora() });
      banco.atualizar('clientes', cliente.id, { atualizado: agora() });
      return { duplicada: false, conversa_id: conversa.id };
    });
  }

  const entradasNaoLidas = (conv) => banco.listar('mensagens', { conversa_id: conv.id, direcao: 'entrada' }).filter((m) => m.id > conv.ultima_lida);

  async function enviar(conv, mensagens, autor) {
    const cliente = clienteDaConversa(conv);
    const lote = `${conv.id}-${agora()}-${Math.random().toString(36).slice(2, 7)}`;
    for (const m of mensagens) {
      banco.inserir('mensagens', {
        conversa_id: conv.id, ext_id: null, direcao: 'saida', autor, tipo: 'texto', texto: m.texto, fotos: m.fotos ?? [], anexo: m.anexo ?? null, lote, criado: agora(),
      });
      // Conversa do simulador nunca vai para o WhatsApp de verdade.
      if (conv.canal === 'simulador') continue;
      try {
        await canal.enviar(cliente.telefone, { texto: m.texto, fotos: m.fotos ?? [], ...(m.anexo ? { anexo: m.anexo } : {}), autor });
      } catch (e) {
        banco.atualizar('conversas', conv.id, { aguardando_pedro: true, atualizado: agora() });
        criarAlerta('falha_envio', `Não consegui mandar a mensagem para ${nomeCliente(cliente)} pelo WhatsApp (${e.message}). Responda pelo celular da loja.`, conv.id);
        return { enviado: false };
      }
    }
    banco.atualizar('conversas', conv.id, { atualizado: agora() });
    return { enviado: true };
  }

  // Passa pelas conversas que já esperaram o cliente terminar de digitar.
  // Lembrete de retorno: no dia do "próximo contato", um aviso por cliente.
  function verificarLembretes() {
    const dia = dataEmSaoPaulo(agora());
    for (const c of banco.listar('clientes')) {
      if (!c.proximo_contato || c.proximo_contato > dia || c.lembrete_em === c.proximo_contato) continue;
      if (['Vendido', 'Perdido'].includes(c.etapa)) continue;
      const conv = banco.listar('conversas', { cliente_id: c.id })[0];
      const quando = c.proximo_contato === dia ? 'Hoje é dia de retornar para' : 'Retorno atrasado:';
      criarAlerta('retorno', `${quando} ${nomeCliente(c)}${c.procura ? ` (${c.procura})` : ''}.`, conv?.id ?? null);
      banco.atualizar('clientes', c.id, { lembrete_em: c.proximo_contato });
    }
  }

  async function processarPendentes() {
    verificarLembretes();
    const prontas = banco.listar('conversas', { pendente: true })
      .filter((c) => agora() - c.ultima_entrada >= esperaMs && !processando.has(c.id));
    const resultados = [];
    for (const c of prontas) resultados.push(await processarConversa(c.id));
    return resultados;
  }

  async function processarConversa(id) {
    if (processando.has(id)) return { acao: 'ocupado' };
    processando.add(id);
    try {
      let conv = banco.obter('conversas', id);
      if (!conv) return { acao: 'nada' };
      if (!conv.robo_ativo || !roboLigadoAgora() || !liberadoNoTeste(conv)) {
        banco.atualizar('conversas', id, { pendente: false, aguardando_pedro: entradasNaoLidas(conv).length > 0 });
        return { acao: 'para_o_pedro' };
      }
      const novas = entradasNaoLidas(conv);
      if (!novas.length) { banco.atualizar('conversas', id, { pendente: false }); return { acao: 'nada' }; }
      const versaoPedro = conv.versao_pedro;
      const ultimoId = novas.at(-1).id;
      const cfg = config();
      const bikes = banco.listar('bikes');
      const marcas = [...new Set([...cfg.marcas_consulta, ...bikes.map((b) => b.marca)])];
      const textos = novas.filter((m) => m.tipo === 'texto').map((m) => m.texto);
      const temAudio = novas.some((m) => m.tipo === 'audio');
      const temFoto = !textos.some((t) => t.trim()) && novas.some((m) => m.tipo === 'imagem');

      let classificacao;
      try {
        const historico = banco.listar('mensagens', { conversa_id: id })
          .filter((m) => m.id < novas[0].id && m.texto).slice(-10).map((m) => ({ autor: m.autor, texto: m.texto }));
        const bruta = await interpretar(textos.length ? textos : [''], { marcas, perfil: conv.perfil, historico });
        const v = validarClassificacao(bruta);
        if (!v.ok) throw new Error(`resposta fora do formato (${v.erro})`);
        classificacao = v.valor;
      } catch (e) {
        const atual = banco.obter('conversas', id);
        if (!atual) return { acao: 'nada' };
        banco.atualizar('conversas', id, { pendente: false, robo_ativo: false, aguardando_pedro: true });
        criarAlerta('falha_ia', `O robô não conseguiu entender ${nomeCliente(clienteDaConversa(atual))} (${e.message}). A conversa ficou para você.`, id);
        return { acao: 'falha' };
      }

      // Enquanto pensava: o Pedro respondeu? Desligaram o robô? O cliente mandou mais coisa?
      conv = banco.obter('conversas', id);
      if (!conv) return { acao: 'nada' };
      if (conv.versao_pedro !== versaoPedro || !conv.robo_ativo || !roboLigadoAgora()) return { acao: 'desistiu' };
      if (entradasNaoLidas(conv).some((m) => m.id > ultimoId)) return { acao: 'adiado' };

      const consultaPendente = banco.listar('consultas', { conversa_id: id, status: 'pendente' })[0] ?? null;
      const p = aplicarPersonalizacao(classificacao, textos, cfg);
      const d = decidir({
        classificacao: p.classificacao, perfil: conv.perfil, bikes, config: cfg, primeiraResposta: !conv.apresentou,
        ofertadas: conv.ofertadas, temAudio, temFoto, consultaPendente, extras: p.extras,
      });

      banco.atualizar('conversas', id, {
        ultima_lida: ultimoId, pendente: false, perfil: d.perfil, apresentou: conv.apresentou || d.mensagens.length > 0,
        ofertadas: [...new Set([...conv.ofertadas, ...d.ofertadas])],
        ...(d.acao === 'chamar_pedro' ? { robo_ativo: false, aguardando_pedro: true } : { aguardando_pedro: false }),
      });
      const cliente = clienteDaConversa(conv);
      const camposCliente = { procura: resumoPerfil(d.perfil) || cliente.procura };
      if (d.avancarEtapa && cliente.etapa === 'Novo') Object.assign(camposCliente, { etapa: 'Escolhendo', etapa_em: agora() });
      banco.atualizar('clientes', cliente.id, camposCliente);

      if (d.consulta) {
        if (consultaPendente) banco.atualizar('consultas', consultaPendente.id, { pedido: d.consulta.pedido, perfil: d.consulta.perfil });
        else banco.inserir('consultas', { conversa_id: id, cliente_id: cliente.id, pedido: d.consulta.pedido, perfil: d.consulta.perfil, status: 'pendente', bike_id: null, criado: agora() });
        if (!consultaPendente) criarAlerta('consulta', `${nomeCliente(cliente)} pediu: ${d.consulta.pedido}. Está em "A consultar".`, id);
      }
      if (d.alerta) criarAlerta(d.acao === 'chamar_pedro' ? 'chamar' : 'info', `${nomeCliente(cliente)} ${d.alerta}.`, id);
      if (d.motivo === 'nao_entendeu' && textos.join(' ').trim()) {
        banco.inserir('nao_entendidas', { conversa_id: id, texto: textos.join('\n').slice(0, 1000), resolvida: false, criado: agora() });
      }

      await enviar(conv, d.mensagens, 'robo');
      return { acao: d.acao };
    } finally {
      processando.delete(id);
    }
  }

  // ---------- Pedro ----------
  function pedroAssumiu(conv) {
    const ultimaEntrada = banco.listar('mensagens', { conversa_id: conv.id, direcao: 'entrada' }).at(-1);
    banco.atualizar('conversas', conv.id, {
      robo_ativo: false, versao_pedro: conv.versao_pedro + 1, pendente: false, aguardando_pedro: false,
      ultima_lida: Math.max(conv.ultima_lida, ultimaEntrada?.id ?? 0),
    });
  }

  async function responderComoPedro(conversaId, texto, fotos = [], anexo = null) {
    const conv = banco.obter('conversas', Number(conversaId));
    if (!conv) throw new ErroUsuario('Conversa não encontrada.', 404);
    const t = String(texto ?? '').trim();
    const a = anexoValido(anexo);
    if (a === undefined) throw new ErroUsuario('Arquivo inválido. Anexe de novo.');
    if (!t && !fotos.length && !a) throw new ErroUsuario('Escreva a mensagem.');
    pedroAssumiu(conv); // primeiro cala o robô, depois envia
    await enviar(banco.obter('conversas', conv.id), [{ texto: t, fotos, ...(a ? { anexo: a } : {}) }], 'pedro');
    return { ok: true };
  }

  // Para a etapa 6: Pedro respondeu direto pelo celular da loja.
  function registrarRespostaDoCelular(telefone, texto, anexo = null) {
    const cliente = acharCliente(telefone);
    const conv = cliente && banco.listar('conversas', { cliente_id: cliente.id })[0];
    if (!conv) return { ok: false };
    const a = anexoValido(anexo) ?? null;
    const t = String(texto ?? '').trim() || (a ? '' : '(foto ou arquivo)');
    pedroAssumiu(conv);
    banco.inserir('mensagens', { conversa_id: conv.id, ext_id: null, direcao: 'saida', autor: 'pedro', tipo: 'texto', texto: t.slice(0, 4000), fotos: [], anexo: a, lote: `cel-${agora()}`, criado: agora() });
    return { ok: true };
  }

  // Pedro chama um número pelo painel (cliente que ainda não escreveu, ou um contato do CRM).
  // É o Pedro falando, um por vez: o robô fica calado nessa conversa até ser religado.
  const LIMITE_NOVAS_POR_DIA = 20;
  async function iniciarConversa({ telefone, nome = '', texto = '' } = {}) {
    const tel = telefoneWhatsApp(telefone);
    const t = String(texto ?? '').trim();
    if (!t) throw new ErroUsuario('Escreva a mensagem.');
    const est = canal.estado?.();
    if (est && est.estado !== 'conectado') throw new ErroUsuario('O WhatsApp da loja não está conectado. Conecte em Configurar > WhatsApp e tente de novo.');
    const inicioDoDia = agora() - 86400000;
    const novasHoje = banco.listar('mensagens', { autor: 'pedro' }).filter((m) => String(m.lote ?? '').startsWith('novo-') && m.criado > inicioDoDia).length;
    if (novasHoje >= LIMITE_NOVAS_POR_DIA) throw new ErroUsuario(`Já foram ${LIMITE_NOVAS_POR_DIA} conversas novas nas últimas 24 horas. Mandar para muita gente que não chamou pode bloquear o chip. Tente amanhã.`, 429);
    const { cliente, conversa } = acharOuCriarConversa(tel, String(nome).trim().slice(0, 80), 'whatsapp');
    const temMensagens = banco.listar('mensagens', { conversa_id: conversa.id }).length > 0;
    if (temMensagens) {
      await responderComoPedro(conversa.id, t);
      return { conversa_id: conversa.id, nova: false };
    }
    pedroAssumiu(conversa);
    banco.inserir('mensagens', { conversa_id: conversa.id, ext_id: null, direcao: 'saida', autor: 'pedro', tipo: 'texto', texto: t.slice(0, 4000), fotos: [], lote: `novo-${agora()}`, criado: agora() });
    banco.atualizar('conversas', conversa.id, { atualizado: agora() });
    banco.atualizar('clientes', cliente.id, { atualizado: agora() });
    try {
      await canal.enviar(cliente.telefone, { texto: t, fotos: [], autor: 'pedro' });
    } catch (e) {
      throw new ErroUsuario(`A conversa foi criada, mas a mensagem não saiu (${e.message}). Tente de novo pela conversa.`, 502);
    }
    return { conversa_id: conversa.id, nova: true };
  }

  // Conversas que já estavam no chip antes de conectar. Entram só para consulta: o robô não responde
  // nada antigo, e onde o Pedro já tinha respondido o robô fica calado (como se ele tivesse respondido agora).
  function importarHistorico(conversas = []) {
    let novas = 0;
    for (const c of conversas) {
      let tel;
      try { tel = soDigitos(c.telefone); if (tel.length < 8) continue; } catch { continue; }
      banco.transacao(() => {
        const { cliente, conversa } = acharOuCriarConversa(tel, String(c.nome ?? '').trim().slice(0, 80), 'whatsapp');
        if (banco.listar('mensagens', { conversa_id: conversa.id }).length) return; // já está no painel
        const msgs = (c.mensagens ?? []).filter((m) => m.texto || m.tipo !== 'texto');
        if (!msgs.length) return;
        let ultimaEntrada = 0;
        let ultimoQuando = 0;
        for (const m of msgs) {
          try {
            const r = banco.inserir('mensagens', {
              conversa_id: conversa.id, ext_id: m.ext_id ? String(m.ext_id) : null, direcao: m.deMim ? 'saida' : 'entrada', autor: m.deMim ? 'pedro' : 'cliente',
              tipo: ['texto', 'audio', 'imagem'].includes(m.tipo) ? m.tipo : 'texto', texto: String(m.texto ?? '').slice(0, 4000), fotos: [], lote: m.deMim ? 'historico' : null, criado: Number(m.quando) || agora(),
            });
            if (!m.deMim) ultimaEntrada = r.id;
            ultimoQuando = Math.max(ultimoQuando, Number(m.quando) || 0);
          } catch (e) { if (!(e instanceof ErroDuplicado)) throw e; }
        }
        const pedroFalou = msgs.some((m) => m.deMim);
        banco.atualizar('conversas', conversa.id, {
          ultima_lida: Math.max(conversa.ultima_lida, ultimaEntrada), pendente: false, atualizado: ultimoQuando || agora(),
          ...(pedroFalou ? { robo_ativo: false, apresentou: true } : {}),
        });
        banco.atualizar('clientes', cliente.id, { atualizado: ultimoQuando || agora() });
        novas += 1;
      });
    }
    if (novas) criarAlerta('historico', `Trouxe ${novas} ${novas === 1 ? 'conversa' : 'conversas'} que já estavam no WhatsApp da loja. O robô não responde mensagens antigas.`);
    return { novas };
  }

  function ligarRoboNaConversa(conversaId, ativo) {
    const conv = banco.obter('conversas', Number(conversaId));
    if (!conv) throw new ErroUsuario('Conversa não encontrada.', 404);
    const campos = { robo_ativo: Boolean(ativo) };
    if (ativo) {
      campos.aguardando_pedro = false;
      // Se o cliente mandou algo que ninguém respondeu, o robô responde.
      if (entradasNaoLidas(conv).length) Object.assign(campos, { pendente: true });
    }
    return banco.atualizar('conversas', conv.id, campos);
  }

  const NOME_ANEXO = { audio: 'Áudio', imagem: 'Foto', video: 'Vídeo', documento: 'Arquivo' };
  function previaMensagem(m) {
    if (m.texto) return m.texto;
    if (m.anexo) return m.anexo.tipo === 'documento' ? `Arquivo: ${m.anexo.nome}` : NOME_ANEXO[m.anexo.tipo];
    return m.tipo === 'audio' ? 'Áudio' : m.tipo === 'imagem' ? 'Foto' : '';
  }
  function listarConversas() {
    return banco.listar('conversas').map((conv) => {
      const cliente = clienteDaConversa(conv);
      const msgs = banco.listar('mensagens', { conversa_id: conv.id });
      const ultima = msgs.at(-1);
      return {
        id: conv.id, cliente_id: conv.cliente_id, nome: cliente?.nome ?? '', telefone: cliente?.telefone ?? '', etapa: cliente?.etapa,
        robo_ativo: conv.robo_ativo, aguardando_pedro: conv.aguardando_pedro, pendente: conv.pendente, canal: conv.canal,
        ultima: ultima ? { texto: previaMensagem(ultima), autor: ultima.autor, criado: ultima.criado } : null,
        nao_lidas: msgs.filter((m) => m.direcao === 'entrada' && m.id > conv.ultima_lida).length,
        atualizado: conv.atualizado,
      };
    }).sort((a, b) => b.atualizado - a.atualizado);
  }

  function obterConversa(id) {
    const conv = banco.obter('conversas', Number(id));
    if (!conv) throw new ErroUsuario('Conversa não encontrada.', 404);
    return {
      ...conv, cliente: clienteDaConversa(conv),
      mensagens: banco.listar('mensagens', { conversa_id: conv.id }),
      consulta: banco.listar('consultas', { conversa_id: conv.id, status: 'pendente' })[0] ?? null,
    };
  }

  // ---------- Bikes ----------
  const listarBikes = () => banco.listar('bikes').reverse();
  function salvarBike(dados, id = null) {
    const atual = id ? banco.obter('bikes', Number(id)) : null;
    if (id && !atual) throw new ErroUsuario('Bike não encontrada.', 404);
    const v = validarBike({ ...(atual ?? {}), ...dados });
    if (!v.ok) return { ok: false, erros: v.erros };
    const bike = atual ? banco.atualizar('bikes', atual.id, v.bike) : banco.inserir('bikes', { ...v.bike, criado: agora() });
    return { ok: true, bike };
  }
  function removerBike(id) { return banco.remover('bikes', { id: Number(id) }) > 0; }

  // ---------- Fila "A consultar" ----------
  function listarConsultas() {
    return banco.listar('consultas', { status: 'pendente' }).map((c) => ({ ...c, cliente: banco.obter('clientes', c.cliente_id) }));
  }
  async function enviarConsulta(consultaId, dadosBike) {
    const consulta = banco.obter('consultas', Number(consultaId));
    if (!consulta || consulta.status !== 'pendente') throw new ErroUsuario('Consulta não encontrada.', 404);
    const conv = banco.obter('conversas', consulta.conversa_id);
    const v = validarBike({ ...dadosBike, origem: 'consulta', disponivel: Boolean(dadosBike.disponivel) });
    if (!v.ok) return { ok: false, erros: v.erros };
    const bike = banco.inserir('bikes', { ...v.bike, criado: agora() });
    banco.atualizar('consultas', consulta.id, { status: 'enviada', bike_id: bike.id });
    await enviar(conv, [
      { texto: `O Pedro consultou para você:\n\n${textoBike(bike)}`, fotos: bike.fotos.slice(0, 4) },
      { texto: 'Se quiser fechar, é só responder por aqui.' },
    ], 'pedro');
    banco.atualizar('conversas', conv.id, { ofertadas: [...new Set([...conv.ofertadas, bike.id])], aguardando_pedro: false });
    return { ok: true, bike };
  }
  function cancelarConsulta(id) { return banco.atualizar('consultas', Number(id), { status: 'cancelada' }); }

  // ---------- CRM ----------
  const EM_ANDAMENTO = ['Novo', 'Escolhendo', 'Negociando'];
  const hoje = () => dataEmSaoPaulo(agora());
  function situacaoRetorno(c, dia = hoje()) {
    if (!c.proximo_contato) return null;
    if (c.proximo_contato < dia) return 'atrasado';
    return c.proximo_contato === dia ? 'hoje' : null;
  }
  // Telefone digitado pelo Pedro: (11) 98888-1234 vira 5511988881234, igual ao que chega do WhatsApp.
  function telefoneWhatsApp(texto) {
    let t = soDigitos(texto);
    if (t.length === 10 || t.length === 11) t = `55${t}`;
    if (t.length < 12 || t.length > 13) throw new ErroUsuario('Telefone inválido. Use DDD + número, ex.: (11) 98888-1234.');
    return t;
  }
  function camposEditaveis(dados, atual = {}) {
    const campos = {};
    if (dados.nome !== undefined) campos.nome = String(dados.nome).trim().slice(0, 80);
    if (dados.procura !== undefined) campos.procura = String(dados.procura).trim().slice(0, 300);
    if (dados.anotacoes !== undefined) campos.anotacoes = String(dados.anotacoes).slice(0, 5000);
    if (dados.proximo_contato !== undefined) {
      const d = String(dados.proximo_contato ?? '').trim();
      if (d && !dataValida(d)) throw new ErroUsuario('Data do próximo contato inválida.');
      campos.proximo_contato = d;
    }
    if (dados.valor_venda !== undefined) {
      const v = dados.valor_venda === null || dados.valor_venda === '' ? null : Number(dados.valor_venda);
      if (v !== null && (!Number.isInteger(v) || v < 0)) throw new ErroUsuario('Valor da venda inválido.');
      campos.valor_venda = v;
    }
    if (dados.etapa !== undefined) {
      if (!ETAPAS.includes(dados.etapa)) throw new ErroUsuario('Etapa inválida.');
      if (dados.etapa !== atual.etapa) Object.assign(campos, { etapa: dados.etapa, etapa_em: agora(), atualizado: agora() });
    }
    return campos;
  }
  function criarCliente(dados = {}) {
    const telefone = telefoneWhatsApp(dados.telefone);
    if (acharCliente(telefone)) throw new ErroUsuario('Esse telefone já está cadastrado.', 409);
    const campos = camposEditaveis({ etapa: 'Novo', ...dados });
    return banco.inserir('clientes', {
      telefone, nome: '', procura: '', anotacoes: '', proximo_contato: '', valor_venda: null,
      criado: agora(), atualizado: agora(), etapa_em: agora(), ...campos,
    });
  }
  function listarClientes() {
    const dia = hoje();
    return banco.listar('clientes').map((c) => ({
      ...c,
      conversa_id: banco.listar('conversas', { cliente_id: c.id })[0]?.id ?? null,
      dias_parado: Math.floor((agora() - c.atualizado) / 86400000),
      retorno: situacaoRetorno(c, dia),
    })).sort((a, b) => b.atualizado - a.atualizado);
  }
  function atualizarCliente(id, dados) {
    const c = banco.obter('clientes', Number(id));
    if (!c) throw new ErroUsuario('Cliente não encontrado.', 404);
    return banco.atualizar('clientes', c.id, camposEditaveis(dados, c));
  }
  function resumoCrm() {
    const clientes = listarClientes();
    const mes = hoje().slice(0, 7);
    const por_etapa = Object.fromEntries(ETAPAS.map((e) => [e, 0]));
    const vendas_mes = { quantidade: 0, total_centavos: 0 };
    let retornar = 0; let parados = 0;
    for (const c of clientes) {
      por_etapa[c.etapa] = (por_etapa[c.etapa] ?? 0) + 1;
      const andamento = EM_ANDAMENTO.includes(c.etapa);
      if (c.retorno && andamento) retornar += 1;
      if (andamento && c.dias_parado >= 3) parados += 1;
      if (c.etapa === 'Vendido' && dataEmSaoPaulo(c.etapa_em).slice(0, 7) === mes) {
        vendas_mes.quantidade += 1;
        vendas_mes.total_centavos += c.valor_venda ?? 0;
      }
    }
    return { por_etapa, retornar, parados, vendas_mes };
  }
  // Apaga o cliente e tudo dele (pedido de exclusão de dados).
  function removerCliente(id) {
    const c = banco.obter('clientes', Number(id));
    if (!c) throw new ErroUsuario('Cliente não encontrado.', 404);
    banco.transacao(() => {
      for (const conv of banco.listar('conversas', { cliente_id: c.id })) {
        banco.remover('mensagens', { conversa_id: conv.id });
        banco.remover('alertas', { conversa_id: conv.id });
        banco.remover('conversas', { id: conv.id });
      }
      banco.remover('consultas', { cliente_id: c.id });
      banco.remover('clientes', { id: c.id });
    });
    return true;
  }

  // Caixa "Testar" do painel: mostra o que o robô entenderia e responderia, sem gravar nem enviar nada.
  async function testarMensagem({ texto, primeira = true } = {}) {
    const t = String(texto ?? '').trim().slice(0, 1000);
    if (!t) throw new ErroUsuario('Escreva uma mensagem para testar.');
    const cfg = config();
    const bikes = banco.listar('bikes');
    const marcas = [...new Set([...cfg.marcas_consulta, ...bikes.map((b) => b.marca)])];
    const v = validarClassificacao(await interpretar([t], { marcas, perfil: {}, historico: [] }));
    if (!v.ok) throw new ErroUsuario(`O robô não entendeu (${v.erro}).`);
    const p = aplicarPersonalizacao(v.valor, [t], cfg);
    const d = decidir({ classificacao: p.classificacao, perfil: {}, bikes, config: cfg, primeiraResposta: Boolean(primeira), extras: p.extras });
    return { classificacao: p.classificacao, extras: p.extras, acao: d.acao, alerta: d.alerta, mensagens: d.mensagens };
  }

  // ---------- Pedro manda uma bike do cadastro (preço sai do cadastro) ----------
  async function enviarBikeNaConversa(conversaId, bikeId) {
    const conv = banco.obter('conversas', Number(conversaId));
    if (!conv) throw new ErroUsuario('Conversa não encontrada.', 404);
    const bike = banco.obter('bikes', Number(bikeId));
    if (!bike) throw new ErroUsuario('Bike não encontrada.', 404);
    pedroAssumiu(conv);
    await enviar(banco.obter('conversas', conv.id), [{ texto: textoBike(bike), fotos: (bike.fotos ?? []).slice(0, 4) }], 'pedro');
    const atual = banco.obter('conversas', conv.id);
    banco.atualizar('conversas', conv.id, { ofertadas: [...new Set([...atual.ofertadas, bike.id])] });
    return { ok: true };
  }

  // ---------- O que o robô não entendeu ----------
  function listarNaoEntendidas() {
    return banco.listar('nao_entendidas', { resolvida: false }).reverse().slice(0, 100).map((n) => {
      const conv = banco.obter('conversas', n.conversa_id);
      return { ...n, cliente: conv ? nomeCliente(clienteDaConversa(conv)) : '' };
    });
  }
  function resolverNaoEntendida(id) {
    if (!banco.obter('nao_entendidas', Number(id))) throw new ErroUsuario('Não encontrada.', 404);
    return banco.atualizar('nao_entendidas', Number(id), { resolvida: true });
  }

  // ---------- Resultados ----------
  function resultados({ dias = 30 } = {}) {
    const n = [7, 30, 90].includes(Number(dias)) ? Number(dias) : 30;
    const desde = agora() - n * 86400000;
    const msgs = banco.listar('mensagens');
    const doPeriodo = msgs.filter((m) => m.criado >= desde);
    const conversas = banco.listar('conversas');
    const primeiraDe = new Map();
    for (const m of msgs) if (!primeiraDe.has(m.conversa_id)) primeiraDe.set(m.conversa_id, m.criado);
    const novas = conversas.filter((c) => (primeiraDe.get(c.id) ?? 0) >= desde && c.canal !== 'simulador');
    const autores = (id) => new Set(doPeriodo.filter((m) => m.conversa_id === id).map((m) => m.autor));
    const ativas = conversas.filter((c) => c.canal !== 'simulador' && autores(c.id).has('cliente'));
    const soRobo = ativas.filter((c) => !autores(c.id).has('pedro') && !c.aguardando_pedro).length;
    const alertas = banco.listar('alertas').filter((a) => a.criado >= desde);
    const vendidos = banco.listar('clientes').filter((c) => c.etapa === 'Vendido' && c.etapa_em >= desde);
    const contagem = new Map();
    for (const c of conversas) for (const id of c.ofertadas ?? []) contagem.set(id, (contagem.get(id) ?? 0) + 1);
    const bikes = [...contagem].sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([id, vezes]) => ({ nome: (() => { const b = banco.obter('bikes', id); return b ? nomeBike(b) : 'Bike apagada'; })(), vezes }));
    const porDia = [];
    for (let i = Math.min(n, 30) - 1; i >= 0; i -= 1) {
      const dia = dataEmSaoPaulo(agora() - i * 86400000);
      porDia.push({ dia, recebidas: doPeriodo.filter((m) => m.direcao === 'entrada' && dataEmSaoPaulo(m.criado) === dia).length });
    }
    return {
      dias: n,
      conversas_novas: novas.length,
      atendidas: ativas.length,
      so_robo: soRobo,
      chamaram_pedro: alertas.filter((a) => a.tipo === 'chamar').length,
      consultas: banco.listar('consultas').filter((c) => c.criado >= desde).length,
      perguntas_sem_resposta: alertas.filter((a) => a.tipo === 'info' && a.texto.includes('não está nas Respostas')).length,
      nao_entendidas: banco.listar('nao_entendidas').filter((x) => x.criado >= desde).length,
      vendas: { quantidade: vendidos.length, total_centavos: vendidos.reduce((s, c) => s + (c.valor_venda ?? 0), 0) },
      bikes_mais_oferecidas: bikes,
      por_dia: porDia,
    };
  }

  // ---------- Cópia de segurança ----------
  function copiaDeSeguranca() {
    return { sistema: 'painel-loja-bikes', versao: 1, gerado: new Date(agora()).toISOString(), tabelas: Object.fromEntries(Object.keys(ESQUEMA).map((t) => [t, banco.listar(t)])) };
  }

  function estado() {
    return {
      robo: lerConfig('robo'), robo_ligado_agora: roboLigadoAgora(),
      alertas: banco.listar('alertas', { lido: false }).length,
      a_consultar: banco.listar('consultas', { status: 'pendente' }).length,
      nao_entendidas: banco.listar('nao_entendidas', { resolvida: false }).length,
      aguardando: banco.listar('conversas', { aguardando_pedro: true }).length,
      nome_loja: lerConfig('respostas').nome_loja,
      whatsapp: canal.estado ? canal.estado() : { estado: 'nao_conectado' },
      modo_teste: (lerConfig('whatsapp').so_numeros ?? []).length,
      leitor,
    };
  }

  return {
    receberMensagem, iniciarConversa, importarHistorico, processarPendentes, processarConversa, responderComoPedro, registrarRespostaDoCelular,
    ligarRoboNaConversa, listarConversas, obterConversa, listarBikes, salvarBike, removerBike,
    listarConsultas, enviarConsulta, cancelarConsulta, listarClientes, criarCliente, atualizarCliente, removerCliente, resumoCrm,
    listarAlertas, marcarAlertaLido, criarAlerta, config, salvarRobo, salvarRespostas, salvarMarcasConsulta, estado,
    enviarBikeNaConversa, listarNaoEntendidas, resolverNaoEntendida, resultados, copiaDeSeguranca, verificarLembretes,
    textosDoRobo, salvarModoTeste, salvarFrases, salvarPalavras, salvarRapidas, salvarMenu, testarMensagem,
  };
}
