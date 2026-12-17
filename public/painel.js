// Painel da loja. JavaScript puro, sem bibliotecas.
// Fala com o servidor por fetch. Na demonstração do navegador, window.PAINEL_API faz o papel do servidor.

const ETAPAS = ['Novo', 'Escolhendo', 'Negociando', 'Vendido', 'Perdido'];
const TIPOS = { urbana: 'Urbana / passeio', mtb: 'MTB / trilha', speed: 'Speed / estrada', infantil: 'Infantil', eletrica: 'Elétrica' };
const TAMANHOS = ['', 'P', 'M', 'G', 'GG', 'Único'];

// ---------- Utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const negrito = (t) => esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
const reais = (c) => (Number.isInteger(c) ? `R$ ${String(Math.floor(Math.abs(c) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(Math.abs(c) % 100).padStart(2, '0')}` : '');
const normalizarBusca = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const dataCurta = (d) => (d ? d.split('-').reverse().slice(0, 2).join('/') : '');
function dataDaqui(dias) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + dias * 86400000));
}
const centavosParaCampo = (c) => (Number.isInteger(c) ? reais(c).replace('R$ ', '') : '');
function lerReais(texto) {
  let t = String(texto ?? '').replace(/r\$/i, '').replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (!/^\d+\.\d{2}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
const hora = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '');
const telefoneBonito = (t) => {
  const d = String(t ?? '');
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : d;
};

async function chamarServidor(metodo, caminho, corpo) {
  const r = await fetch(caminho, {
    method: metodo,
    credentials: 'same-origin',
    headers: metodo === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: metodo === 'GET' ? undefined : JSON.stringify(corpo ?? {}),
  });
  let json = {};
  try { json = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status, json };
}
const chamar = window.PAINEL_API ?? chamarServidor;

async function api(metodo, caminho, corpo) {
  const r = await chamar(metodo, caminho, corpo);
  if (r.status === 401 && caminho !== '/api/login') { mostrarLogin(); throw new Error('Faça login.'); }
  if (r.status >= 400) throw new Error(r.json?.erro || 'Algo deu errado.');
  return r.json;
}

// Caixas de aviso e confirmação do próprio painel (funcionam em qualquer navegador e no celular).
const recado = (texto) => avisar(texto);
function avisar(texto) {
  const caixa = $('#recado');
  caixa.textContent = texto;
  caixa.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => { caixa.hidden = true; }, 5000);
}
function confirmar(texto) {
  const d = $('#confirmar');
  $('#confirmar-texto').textContent = texto;
  return new Promise((ok) => {
    const fim = (r) => { d.close(); ok(r); };
    $('#confirmar-sim').onclick = () => fim(true);
    $('#confirmar-nao').onclick = () => fim(false);
    d.oncancel = () => ok(false);
    d.showModal();
  });
}

// ---------- Estado da tela ----------
const tela = {
  aba: 'conversas', conversaId: null, assinaturaConversa: '', filtroEtapa: 'Todos', filtroRapido: null, filtroBike: 'todas',
  bikes: [], clientes: [], consultas: [], estado: null, sim: { conversaId: null, ultima: null, assinatura: '' },
};

// ---------- Login ----------
function mostrarLogin() {
  $('#app').hidden = true;
  $('#simulador').hidden = true;
  $('#tela-login').hidden = false;
  if (window.PAINEL_DICA_SENHA) { $('#dica-login').hidden = false; $('#dica-login').textContent = window.PAINEL_DICA_SENHA; }
  $('#form-login [name=senha]').focus();
}
$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#erro-login').textContent = '';
  const r = await chamar('POST', '/api/login', { senha: e.target.senha.value });
  if (r.status !== 200) { $('#erro-login').textContent = r.json?.erro || 'Não foi possível entrar.'; return; }
  e.target.reset();
  entrar();
});
$('#sair').addEventListener('click', async () => { await chamar('POST', '/api/logout', {}); mostrarLogin(); });

function entrar() {
  $('#tela-login').hidden = true;
  $('#app').hidden = false;
  atualizarTudo();
}

// ---------- Topo: robô e avisos ----------
function desenharRobo(robo, ligadoAgora) {
  $$('#controle-robo [data-modo]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.modo === robo.modo)));
  $('#robo-horario').hidden = robo.modo !== 'horario';
  $('#resumo-horario').textContent = resumoHorarioHoje(robo);
  const st = $('#robo-status');
  st.textContent = ligadoAgora ? 'respondendo agora' : 'parado agora';
  st.classList.toggle('parado', !ligadoAgora);
  $('#robo-lampada').classList.toggle('acesa', ligadoAgora);
}
$$('#controle-robo [data-modo]').forEach((b) => b.addEventListener('click', async () => {
  try {
    await api('POST', '/api/robo', { modo: b.dataset.modo });
    await atualizarEstado();
  } catch (e) { avisar(e.message); }
}));
$('#ver-horarios').addEventListener('click', () => { tela.subResposta = 'horario'; trocarAba('respostas'); });

// ---------- Horário do robô por dia da semana ----------
const DIAS_SEMANA = [['seg', 'Segunda'], ['ter', 'Terça'], ['qua', 'Quarta'], ['qui', 'Quinta'], ['sex', 'Sexta'], ['sab', 'Sábado'], ['dom', 'Domingo']];
const DIA_JS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const horarioDe = (robo, d) => robo?.dias?.[d] ?? { ligado: true, inicio: robo?.inicio ?? '08:00', fim: robo?.fim ?? '18:00' };
function textoHorario(h) {
  if (!h.ligado) return 'desligado';
  if (h.inicio === h.fim) return 'o dia todo';
  return `das ${h.inicio} às ${h.fim}${h.fim < h.inicio ? ' do dia seguinte' : ''}`;
}
function resumoHorarioHoje(robo) {
  const hoje = DIA_JS[new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })).getDay()];
  return `Hoje: ${textoHorario(horarioDe(robo, hoje))}`;
}
function desenharHorario() {
  const robo = tela.estado?.robo ?? {};
  const form = $('#form-horario');
  form.innerHTML = `<h3 class="titulo-sub">Horário do robô</h3>
    <p class="suave">Quando o robô está em <b>Por horário</b>, ele responde só nestes horários. Fora deles as mensagens ficam para você. Horário que passa da meia-noite (ex.: das 18:00 às 08:00) vale até a manhã seguinte. Início igual ao fim = o dia todo.</p>
    <div class="tabela-dias" role="group" aria-label="Horário por dia">
      ${DIAS_SEMANA.map(([d, nome]) => {
        const h = horarioDe(robo, d);
        return `<div class="linha-dia ${h.ligado ? '' : 'folga'}" data-dia="${d}">
          <label class="interruptor"><input type="checkbox" name="ligado-${d}" ${h.ligado ? 'checked' : ''} aria-label="Robô responde na ${nome.toLowerCase()}"> <b>${nome}</b></label>
          <label class="hora-dia">das <input type="time" name="inicio-${d}" value="${esc(h.inicio)}" required></label>
          <label class="hora-dia">às <input type="time" name="fim-${d}" value="${esc(h.fim)}" required></label>
          <span class="desligado-dia suave">robô não responde</span>
        </div>`;
      }).join('')}
    </div>
    <div class="acoes">
      <button type="button" class="botao" id="copiar-segunda">Usar o horário de segunda de segunda a sexta</button>
    </div>
    <label class="checkbox"><input type="checkbox" name="ativar" ${robo.modo === 'horario' ? 'checked' : ''}> Deixar o robô em <b>Por horário</b> ao salvar</label>
    ${rodapeSalvar('ok-horario', 'Salvar horários')}`;
}
$('#form-horario').addEventListener('change', (e) => {
  const linha = e.target.closest('.linha-dia');
  if (linha && e.target.type === 'checkbox') linha.classList.toggle('folga', !e.target.checked);
});
$('#form-horario').addEventListener('click', (e) => {
  if (!e.target.closest('#copiar-segunda')) return;
  const f = $('#form-horario');
  for (const d of ['ter', 'qua', 'qui', 'sex']) {
    f[`inicio-${d}`].value = f['inicio-seg'].value;
    f[`fim-${d}`].value = f['fim-seg'].value;
    f[`ligado-${d}`].checked = f['ligado-seg'].checked;
    f[`ligado-${d}`].closest('.linha-dia').classList.toggle('folga', !f['ligado-seg'].checked);
  }
});
$('#form-horario').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const dias = Object.fromEntries(DIAS_SEMANA.map(([d]) => [d, { ligado: f[`ligado-${d}`].checked, inicio: f[`inicio-${d}`].value, fim: f[`fim-${d}`].value }]));
  try {
    await api('POST', '/api/robo', { dias, ...(f.ativar.checked ? { modo: 'horario' } : {}) });
    await atualizarEstado();
    mostrarOk('ok-horario', 'Horários salvos');
  } catch (err) { avisar(err.message); }
});

async function atualizarEstado() {
  const [estado, alertas] = await Promise.all([api('GET', '/api/estado'), api('GET', '/api/alertas')]);
  tela.estado = estado;
  $('#nome-loja').textContent = estado.nome_loja || 'Painel da loja';
  document.title = estado.nome_loja ? `Painel · ${estado.nome_loja}` : 'Painel da loja';
  desenharRobo(estado.robo, estado.robo_ligado_agora);
  const pendentes = estado.aguardando + estado.a_consultar;
  $('#cont-conversas').hidden = !pendentes;
  $('#cont-conversas').textContent = pendentes;
  $('#cont-respostas').hidden = !estado.nao_entendidas;
  $('#cont-respostas').textContent = estado.nao_entendidas;

  const whats = estado.whatsapp?.estado ?? 'nao_conectado';
  desenharWhatsTopo(whats);
  const avisos = [];
  if (whats === 'conectado' && estado.modo_teste) {
    avisos.push(`<div class="aviso teste"><span class="texto"><b>Modo teste:</b> o robô só responde ${estado.modo_teste === 1 ? '1 número' : `${estado.modo_teste} números`}. As outras conversas ficam para você.</span><button type="button" class="botao pequeno" data-abrir-whats>Mudar</button></div>`);
  }
  for (const a of alertas.slice(0, 4)) {
    avisos.push(`<div class="aviso ${['falha_ia', 'chamar', 'falha_envio'].includes(a.tipo) ? 'urgente' : a.tipo === 'retorno' ? 'lembrete' : ''}" data-alerta="${a.id}"><span class="texto">${esc(a.texto)}</span>
      ${a.conversa_id ? `<button class="botao pequeno" data-abrir-conversa="${a.conversa_id}" data-lido="${a.id}">Abrir</button>` : ''}
      <button class="botao pequeno fantasma" data-lido="${a.id}" aria-label="Dispensar aviso">OK</button></div>`);
  }
  if (alertas.length > 4) avisos.push(`<div class="aviso info"><span class="texto">E mais ${alertas.length - 4} avisos.</span></div>`);
  $('#avisos').innerHTML = avisos.join('');
}
$('#avisos').addEventListener('click', async (e) => {
  const lido = e.target.closest('[data-lido]')?.dataset.lido;
  const abrir = e.target.closest('[data-abrir-conversa]')?.dataset.abrirConversa;
  if (lido) await api('POST', `/api/alertas/${lido}/lido`, {});
  if (abrir) { trocarAba('conversas'); await abrirConversa(Number(abrir)); }
  if (e.target.closest('[data-abrir-whats]')) { abrirWhatsApp(); return; }
  await atualizarEstado();
});

// ---------- WhatsApp da loja ----------
const NOMES_WHATS = { conectado: 'WhatsApp ligado', conectando: 'Conectando...', reconectando: 'Reconectando...', aguardando_qr: 'Ler QR Code', desconectado: 'WhatsApp desligado', nao_conectado: 'WhatsApp desligado' };
function desenharWhatsTopo(est) {
  const b = $('#botao-whats');
  b.classList.toggle('conectado', est === 'conectado');
  b.classList.toggle('alerta', est === 'reconectando');
  $('#whats-rotulo').textContent = NOMES_WHATS[est] ?? 'WhatsApp';
  b.setAttribute('aria-label', NOMES_WHATS[est] ?? 'WhatsApp da loja');
  b.title = NOMES_WHATS[est] ?? 'WhatsApp';
}
$('#botao-whats').addEventListener('click', () => abrirWhatsApp());

// O WhatsApp fica em Configurar > WhatsApp. Enquanto essa parte está aberta, a tela se atualiza sozinha (QR Code muda).
function abrirWhatsApp() {
  tela.subResposta = 'whatsapp';
  trocarAba('respostas');
}
function vigiarWhatsApp() {
  clearInterval(vigiarWhatsApp.t);
  desenharPainelWhats().catch(() => {});
  vigiarWhatsApp.t = setInterval(async () => {
    if (tela.aba !== 'respostas' || tela.subResposta !== 'whatsapp') { clearInterval(vigiarWhatsApp.t); return; }
    try { await desenharPainelWhats(); } catch { /* tenta de novo */ }
  }, 2000);
}

async function desenharPainelWhats() {
  const w = await api('GET', '/api/whatsapp');
  const corpo = $('#whats-corpo');
  if (!corpo) return;
  const assinatura = JSON.stringify([w.estado, w.qr, w.numero, w.erro, w.so_numeros, w.disponivel]);
  if (corpo.dataset.assinatura === assinatura) return;
  // Não apaga o que o Pedro está digitando na lista do modo teste.
  const digitando = document.activeElement?.id === 'numeros-teste' ? $('#numeros-teste').value : null;
  corpo.dataset.assinatura = assinatura;
  const cuidado = `<div class="cuidado"><p><b>Use só o chip separado da loja, nunca o seu número principal.</b> Esta conexão não é oficial do WhatsApp e o número pode ser bloqueado.</p></div>`;
  let topo;
  if (!w.disponivel) {
    topo = `<p>O WhatsApp conecta no painel instalado no computador da loja. Aqui é só a demonstração.</p>`;
  } else if (w.estado === 'conectado') {
    topo = `<div class="status-whats conectado"><span class="ponto"></span><span>Conectado ao número <b>${esc(telefoneBonito(w.numero))}</b>. O robô está atendendo por ele.</span></div>
      <p class="suave">Se você responder um cliente pelo celular da loja, o robô se cala naquela conversa, igual a quando responde por aqui.</p>
      <div><button type="button" class="botao" id="whats-desconectar">Desconectar este celular</button></div>`;
  } else if (w.estado === 'aguardando_qr' && w.qr) {
    topo = `${cuidado}
      <img class="qr" src="${esc(w.qr)}" alt="QR Code para conectar o WhatsApp da loja">
      <ol>
        <li>Pegue o celular com o <b>chip da loja</b> e abra o WhatsApp.</li>
        <li>Toque em <b>Configurações</b> (ou nos três pontinhos) e depois em <b>Dispositivos conectados</b>.</li>
        <li>Toque em <b>Conectar dispositivo</b> e aponte a câmera para este código.</li>
      </ol>
      <p class="suave">O código muda sozinho a cada poucos segundos. É normal.</p>`;
  } else if (['conectando', 'reconectando'].includes(w.estado)) {
    topo = `<div class="qr-espera">${w.estado === 'reconectando' ? 'Sem conexão com o WhatsApp. Tentando de novo sozinho... Confira a internet do computador.' : 'Conectando ao WhatsApp...'}</div>`;
  } else {
    topo = `${cuidado}
      ${w.erro ? `<p class="erro">${esc(w.erro)}</p>` : ''}
      <p>Para o robô atender pelo WhatsApp, conecte o celular do chip da loja lendo um QR Code (igual ao WhatsApp Web).</p>
      <div><button type="button" class="botao primario" id="whats-conectar">Mostrar QR Code</button></div>`;
  }
  const lista = (w.so_numeros ?? []).map(telefoneBonito).join('\n');
  corpo.innerHTML = `${topo}
    <form id="form-teste" class="sub-bloco">
      <h3 class="titulo-sub">Modo teste</h3>
      <p class="suave">Para começar com calma: coloque aqui um ou mais números (o seu, de amigos). O robô só responde a eles; os outros clientes ficam para você responder. Deixe vazio para o robô atender todo mundo.</p>
      <label>Números que o robô responde <small>um por linha, com DDD</small>
        <textarea id="numeros-teste" rows="3" placeholder="11 91234-5678">${esc(lista)}</textarea></label>
      <div><button type="submit" class="botao">Salvar modo teste</button> <span class="ok" id="ok-teste" role="status"></span></div>
    </form>`;
  if (digitando !== null) { $('#numeros-teste').value = digitando; $('#numeros-teste').focus(); }
  $('#whats-conectar')?.addEventListener('click', async () => {
    try { await api('POST', '/api/whatsapp/conectar', {}); corpo.dataset.assinatura = ''; await desenharPainelWhats(); } catch (e) { avisar(e.message); }
  });
  $('#whats-desconectar')?.addEventListener('click', async () => {
    if (!(await confirmar('Desconectar o WhatsApp da loja? O robô para de responder até você ler o QR Code de novo.'))) return;
    try { await api('POST', '/api/whatsapp/desconectar', {}); corpo.dataset.assinatura = ''; await desenharPainelWhats(); await atualizarEstado(); } catch (e) { avisar(e.message); }
  });
  $('#form-teste').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const r = await api('POST', '/api/whatsapp/teste', { numeros: $('#numeros-teste').value });
      $('#numeros-teste').blur();
      corpo.dataset.assinatura = '';
      await desenharPainelWhats();
      $('#ok-teste').textContent = r.so_numeros.length ? `Salvo: o robô só responde ${r.so_numeros.length === 1 ? '1 número' : `${r.so_numeros.length} números`}.` : 'Salvo: o robô responde todo mundo.';
      await atualizarEstado();
    } catch (e) { avisar(e.message); }
  });
}

// ---------- Abas ----------
function trocarAba(aba) {
  tela.aba = aba;
  $$('.abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === aba));
  $$('.aba').forEach((s) => { s.hidden = s.id !== `aba-${aba}`; });
  atualizarAba();
  window.scrollTo(0, 0);
}
$$('.abas button').forEach((b) => b.addEventListener('click', () => trocarAba(b.dataset.aba)));

async function atualizarAba() {
  if (tela.aba === 'conversas') await atualizarConversas();
  if (tela.aba === 'clientes') await atualizarClientes();
  if (tela.aba === 'bikes') await atualizarBikes();
  if (tela.aba === 'respostas') await carregarRespostas();
  if (tela.aba === 'resultados') await atualizarResultados();
}

async function atualizarTudo() {
  try {
    await atualizarEstado();
    await atualizarAba();
  } catch (e) { console.warn(e.message); }
}

// ---------- Conversas ----------
function iniciais(nome) {
  const t = String(nome ?? '').trim();
  if (/^\d/.test(t)) return t.slice(-2);
  const p = t.split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '?') + (p.length > 1 ? p.at(-1)[0] : '')).toUpperCase();
}
function seloConversa(c) {
  const s = [];
  if (c.canal === 'simulador') s.push('<span class="selo sim">simulador</span>');
  if (c.aguardando_pedro) s.push('<span class="selo voce">precisa de você</span>');
  else if (c.robo_ativo) s.push('<span class="selo robo">robô ligado</span>');
  else s.push('<span class="selo off">robô desligado</span>');
  if (c.etapa) s.push(`<span class="selo">${esc(c.etapa)}</span>`);
  return s.join('');
}

async function atualizarConversas() {
  const [conversas, consultas] = await Promise.all([api('GET', '/api/conversas'), api('GET', '/api/consultas')]);
  tela.consultas = consultas;
  $('#fila-consultar').innerHTML = consultas.length ? `<div class="fila"><h2>A consultar (${consultas.length})</h2>
    ${consultas.map((c) => `<div class="item-fila"><div class="t"><b>${esc(c.cliente?.nome || telefoneBonito(c.cliente?.telefone))}</b>${esc(c.pedido)}</div>
      <button class="botao pequeno primario" data-consulta="${c.id}">Lançar</button></div>`).join('')}</div>` : '';
  const busca = normalizarBusca($('#busca-conversas').value);
  const visiveis = busca ? conversas.filter((c) => normalizarBusca(`${c.nome} ${c.telefone}`).includes(busca)) : conversas;
  $('#lista-conversas').innerHTML = visiveis.length ? visiveis.map((c) => `
    <li class="cartao item-conversa ${c.id === tela.conversaId ? 'selecionada' : ''} ${c.nao_lidas ? 'nao-lida' : ''}" data-conversa="${c.id}" tabindex="0">
      <span class="avatar" aria-hidden="true">${esc(iniciais(c.nome || c.telefone))}</span>
      <span class="nome">${esc(c.nome || telefoneBonito(c.telefone))}</span><span class="hora">${hora(c.ultima?.criado)}</span>
      <span class="previa">${c.ultima ? `${c.ultima.autor === 'robo' ? 'Robô: ' : c.ultima.autor === 'pedro' ? 'Você: ' : ''}${esc(c.ultima.texto)}` : ''}</span>
      ${c.nao_lidas ? `<span class="nao-lidas" aria-label="${c.nao_lidas} não lidas">${c.nao_lidas}</span>` : ''}
      <span class="selos">${seloConversa(c)}</span>
    </li>`).join('') : `<li class="vazio">${busca ? 'Nenhuma conversa com esse nome ou telefone.' : 'Nenhuma conversa ainda. Use "+ Nova conversa" ou teste o robô no Simulador.'}</li>`;
  if (tela.conversaId) await desenharConversa(tela.conversaId);
}

$('#busca-conversas').addEventListener('input', () => atualizarConversas());
$('#lista-conversas').addEventListener('click', (e) => {
  const li = e.target.closest('[data-conversa]');
  if (li) abrirConversa(Number(li.dataset.conversa));
});
$('#lista-conversas').addEventListener('keydown', (e) => {
  const li = e.target.closest('[data-conversa]');
  if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirConversa(Number(li.dataset.conversa)); }
});
$('#fila-consultar').addEventListener('click', (e) => {
  const id = e.target.closest('[data-consulta]')?.dataset.consulta;
  if (id) abrirConsulta(Number(id));
});

async function abrirConversa(id) {
  tela.conversaId = id;
  tela.assinaturaConversa = '';
  $('#conversas').classList.add('aberta');
  $$('#lista-conversas [data-conversa]').forEach((li) => li.classList.toggle('selecionada', Number(li.dataset.conversa) === id));
  await desenharConversa(id);
}

const ICONES = {
  clipe: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 11-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"/></svg>',
  microfone: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>',
  documento: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2.5h8l4 4v15H6z"/><path d="M14 2.5v4h4"/></svg>',
  enviar: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 20 4l-6 16-3-7z"/></svg>',
};
const tamanhoBonito = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round((b || 0) / 1024))} KB`);
function anexoHtml(a) {
  if (!a?.url) return '';
  const url = esc(a.url);
  if (a.tipo === 'imagem') return `<a class="midia" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="Foto${a.nome ? `: ${esc(a.nome)}` : ''}" loading="lazy"></a>`;
  if (a.tipo === 'audio') return `<audio class="midia" controls preload="metadata" src="${url}" aria-label="Áudio"></audio>`;
  if (a.tipo === 'video') return `<video class="midia" controls preload="metadata" src="${url}"></video>`;
  return `<a class="arquivo" href="${url}" download="${esc(a.nome || 'arquivo')}">${ICONES.documento}<span class="t"><b>${esc(a.nome || 'Arquivo')}</b><small>${tamanhoBonito(a.tamanho)} · baixar</small></span></a>`;
}
function textoDaBolha(m) {
  if (m.anexo) {
    // Com o arquivo na tela, as marcas "[arquivo] nome" e "[foto]" sobram: fica só a legenda.
    const t = m.anexo.tipo === 'documento' ? String(m.texto ?? '').replace(/^\[arquivo\].*$/s, '') : String(m.texto ?? '').replace(/^\[(foto|vídeo)\]\s*/, '');
    return t ? negrito(t) : '';
  }
  if (m.tipo === 'audio') return '<i>Áudio recebido (abra no celular da loja)</i>';
  if (m.tipo === 'imagem' && !m.texto) return '<i>Foto recebida (veja no celular da loja)</i>';
  return negrito(m.texto);
}
function bolha(m, { simulador = false } = {}) {
  const autor = m.autor === 'robo' ? 'Robô' : m.autor === 'pedro' ? 'Você (Pedro)' : '';
  const fotos = (m.fotos ?? []).map((f) => `<img src="${esc(f)}" alt="" loading="lazy">`).join('');
  const t = textoDaBolha(m);
  return `<div class="bolha ${m.direcao} ${m.autor} ${m.anexo ? `com-${m.anexo.tipo}` : ''}">${autor && !simulador ? `<span class="autor">${autor}</span>` : ''}${fotos}${anexoHtml(m.anexo)}${t ? `<div class="texto">${t}</div>` : ''}<div class="rodape">${hora(m.criado)}</div></div>`;
}

// A conversa aberta: o topo e as mensagens se atualizam sozinhos; a caixa de resposta fica (não perde o que está escrito,
// o arquivo anexado nem a gravação) e o áudio que está tocando não para quando chega mensagem nova.
async function desenharConversa(id) {
  let c;
  try { c = await api('GET', `/api/conversas/${id}`); } catch { tela.conversaId = null; $('#conversas').classList.remove('aberta'); return; }
  const caixa = $('#conversa-aberta');
  if (caixa.dataset.id !== String(id)) montarConversa(caixa, id);
  const assinatura = JSON.stringify([c.robo_ativo, c.aguardando_pedro, c.consulta?.id, c.cliente?.etapa, c.cliente?.nome, c.cliente?.procura]);
  if (assinatura !== tela.assinaturaConversa) {
    tela.assinaturaConversa = assinatura;
    $('#conv-cabeca').innerHTML = `
      <div class="conv-topo">
        <button class="botao fantasma pequeno voltar" id="voltar-lista" aria-label="Voltar para a lista">Voltar</button>
        <span class="avatar grande" aria-hidden="true">${esc(iniciais(c.cliente?.nome || c.cliente?.telefone))}</span>
        <div class="quem"><b>${esc(c.cliente?.nome || 'Sem nome')}</b><span class="suave pequeno">${esc(telefoneBonito(c.cliente?.telefone))} · ${esc(c.cliente?.etapa)}${c.cliente?.procura ? ` · procura: ${esc(c.cliente.procura)}` : ''}</span></div>
        <label class="interruptor" title="Liga ou desliga o robô só nesta conversa">Robô aqui <input type="checkbox" id="robo-conversa" ${c.robo_ativo ? 'checked' : ''}></label>
      </div>
      ${c.aguardando_pedro ? '<div class="faixa laranja">Esta conversa está esperando você responder.</div>' : ''}
      ${!c.robo_ativo && !c.aguardando_pedro ? '<div class="faixa">Robô calado nesta conversa. Ligue em "Robô aqui" para ele voltar.</div>' : ''}
      ${c.consulta ? `<div class="faixa azul"><span>A consultar: <b>${esc(c.consulta.pedido)}</b></span><button class="botao pequeno primario" data-consulta-conv="${c.consulta.id}">Lançar e enviar</button></div>` : ''}`;
    $('#voltar-lista').addEventListener('click', () => { tela.conversaId = null; $('#conversas').classList.remove('aberta'); atualizarConversas(); });
    $('#robo-conversa').addEventListener('change', async (e) => {
      await api('POST', `/api/conversas/${id}/robo`, { ativo: e.target.checked });
      tela.assinaturaConversa = '';
      await atualizarConversas();
      await atualizarEstado();
    });
    $('[data-consulta-conv]', caixa)?.addEventListener('click', (e) => abrirConsulta(Number(e.target.dataset.consultaConv)));
  }
  const lista = $('#mensagens');
  const ja = Number(lista.dataset.qtd ?? -1);
  const noFim = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 80;
  if (c.mensagens.length !== ja) {
    if (ja > 0 && c.mensagens.length > ja) lista.insertAdjacentHTML('beforeend', c.mensagens.slice(ja).map((m) => bolha(m)).join(''));
    else lista.innerHTML = c.mensagens.map((m) => bolha(m)).join('') || '<div class="vazio">Sem mensagens.</div>';
    lista.dataset.qtd = c.mensagens.length;
    if (noFim || ja <= 0) lista.scrollTop = lista.scrollHeight;
  }
}

function montarConversa(caixa, id) {
  pararGravacao(false);
  tela.anexo = null;
  tela.assinaturaConversa = '';
  caixa.dataset.id = id;
  caixa.innerHTML = `
    <div id="conv-cabeca"></div>
    <div class="mensagens" id="mensagens"></div>
    <div class="extras-resposta">
      <button type="button" class="botao pequeno" id="mandar-bike">Mandar bike</button>
      <select id="texto-pronto" class="pequeno" aria-label="Inserir texto pronto"><option value="">Texto pronto…</option></select>
    </div>
    <div class="anexo-pendente" id="anexo-pendente" hidden></div>
    <form class="responder" id="form-responder">
      <button type="button" class="botao-icone" id="anexar" title="Anexar foto, vídeo, áudio ou documento" aria-label="Anexar arquivo">${ICONES.clipe}</button>
      <input type="file" id="arquivo-anexo" hidden>
      <textarea id="resposta-pedro" placeholder="Mensagem" title="Sai pelo número da loja, como você" rows="1"></textarea>
      <button type="button" class="botao-icone" id="gravar" title="Gravar áudio" aria-label="Gravar áudio">${ICONES.microfone}</button>
      <button class="botao primario" type="submit" aria-label="Enviar">Enviar</button>
    </form>
    <div class="gravando" id="gravando" hidden role="status">
      <span class="ponto-rec" aria-hidden="true"></span><span>Gravando <b id="tempo-gravacao">0:00</b></span>
      <span class="espaco"></span>
      <button type="button" class="botao pequeno fantasma" id="cancelar-gravacao">Cancelar</button>
      <button type="button" class="botao pequeno primario" id="parar-gravacao">Parar e enviar</button>
    </div>`;
  ligarExtrasDaConversa(id);
  const campo = $('#resposta-pedro');
  // Enter envia; Shift+Enter quebra a linha. O campo cresce com o texto.
  campo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#form-responder').requestSubmit(); } });
  campo.addEventListener('input', () => { campo.style.height = 'auto'; campo.style.height = `${Math.min(campo.scrollHeight, 160)}px`; });
  $('#anexar').addEventListener('click', () => $('#arquivo-anexo').click());
  $('#arquivo-anexo').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) anexarArquivo(f); });
  $('#anexo-pendente').addEventListener('click', (e) => { if (e.target.closest('[data-tirar-anexo]')) { tela.anexo = null; desenharAnexo(); } });
  $('#gravar').addEventListener('click', () => comecarGravacao(id));
  $('#cancelar-gravacao').addEventListener('click', () => pararGravacao(false));
  $('#parar-gravacao').addEventListener('click', () => pararGravacao(true));
  $('#form-responder').addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = campo.value.trim();
    if (tela.anexo?.enviando) { avisar('Espere o arquivo terminar de carregar.'); return; }
    if (!texto && !tela.anexo) return;
    await enviarResposta(id, { texto, anexo: tela.anexo });
  });
}

async function enviarResposta(id, { texto = '', anexo = null }) {
  const botao = $('#form-responder button[type=submit]');
  botao.disabled = true;
  try {
    await api('POST', `/api/conversas/${id}/responder`, { texto, ...(anexo ? { anexo } : {}) });
    if (texto) { $('#resposta-pedro').value = ''; $('#resposta-pedro').style.height = ''; }
    if (anexo && tela.anexo === anexo) { tela.anexo = null; desenharAnexo(); }
    tela.assinaturaConversa = '';
    await atualizarConversas();
    await atualizarEstado();
  } catch (err) { avisar(err.message); } finally { botao.disabled = false; }
}

// ---------- Anexos e áudio ----------
const LIMITE_ANEXO = 16 * 1024 * 1024;
const lerComoDataUrl = (blob) => new Promise((ok, falha) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => falha(new Error('Não deu para ler o arquivo.'));
  r.readAsDataURL(blob);
});
async function subirArquivo(blob, { nome, voz = false }) {
  if (blob.size > LIMITE_ANEXO) throw new Error('Arquivo grande demais. O WhatsApp aceita até 16 MB.');
  const dados = await lerComoDataUrl(blob);
  return api('POST', '/api/arquivos', { nome, mime: blob.type || 'application/octet-stream', dados, voz });
}
function desenharAnexo() {
  const caixa = $('#anexo-pendente');
  if (!caixa) return;
  const a = tela.anexo;
  caixa.hidden = !a;
  if (!a) { caixa.innerHTML = ''; return; }
  const previa = a.enviando ? '<span class="carregando" aria-hidden="true"></span>'
    : a.tipo === 'imagem' ? `<img src="${esc(a.url)}" alt="">` : a.tipo === 'audio' ? `<audio controls src="${esc(a.url)}"></audio>` : ICONES.documento;
  caixa.innerHTML = `${previa}<span class="t"><b>${esc(a.nome)}</b><small>${a.enviando ? 'carregando…' : `${tamanhoBonito(a.tamanho)} · escreva uma legenda se quiser e clique em Enviar`}</small></span>
    <button type="button" class="botao pequeno fantasma" data-tirar-anexo aria-label="Tirar arquivo">Tirar</button>`;
}
async function anexarArquivo(arquivo) {
  const marca = { enviando: true, nome: arquivo.name, tamanho: arquivo.size };
  tela.anexo = marca;
  desenharAnexo();
  try {
    const a = await subirArquivo(arquivo, { nome: arquivo.name });
    if (tela.anexo === marca) { tela.anexo = a; desenharAnexo(); $('#resposta-pedro')?.focus(); }
  } catch (err) {
    if (tela.anexo === marca) { tela.anexo = null; desenharAnexo(); }
    avisar(err.message);
  }
}

const gravacao = { gravador: null, partes: [], inicio: 0, relogio: null, conversa: null, enviar: false, fluxo: null };
async function comecarGravacao(id) {
  if (gravacao.gravador) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    avisar('Este navegador não deixa gravar áudio aqui. No celular pela rede da loja o navegador bloqueia o microfone: grave no computador da loja, ou anexe um áudio pelo clipe.');
    return;
  }
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
    avisar('O microfone não foi liberado. Clique no cadeado ao lado do endereço e permita o microfone.');
    return;
  }
  const tipo = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
  const gravador = new MediaRecorder(fluxo, tipo ? { mimeType: tipo } : {});
  Object.assign(gravacao, { gravador, partes: [], inicio: Date.now(), conversa: id, enviar: false, fluxo });
  gravador.addEventListener('dataavailable', (e) => { if (e.data.size) gravacao.partes.push(e.data); });
  gravador.addEventListener('stop', async () => {
    fluxo.getTracks().forEach((t) => t.stop());
    const { enviar, partes, conversa } = gravacao;
    Object.assign(gravacao, { gravador: null, partes: [], fluxo: null });
    if (!enviar || !partes.length) return;
    const blob = new Blob(partes, { type: gravador.mimeType || tipo || 'audio/webm' });
    try {
      recado('Enviando áudio…');
      const anexo = await subirArquivo(blob, { nome: 'Áudio', voz: true });
      await enviarResposta(conversa, { anexo });
      recado('Áudio enviado');
    } catch (err) { avisar(err.message); }
  });
  gravador.start(250);
  $('#gravando').hidden = false;
  $('#form-responder').hidden = true;
  clearInterval(gravacao.relogio);
  gravacao.relogio = setInterval(() => {
    const s = Math.floor((Date.now() - gravacao.inicio) / 1000);
    const t = $('#tempo-gravacao');
    if (t) t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s >= 300) pararGravacao(true); // no máximo 5 minutos
  }, 250);
}
function pararGravacao(enviar) {
  clearInterval(gravacao.relogio);
  if ($('#gravando')) { $('#gravando').hidden = true; $('#form-responder').hidden = false; }
  if (!gravacao.gravador) return;
  gravacao.enviar = enviar;
  if (gravacao.gravador.state !== 'inactive') gravacao.gravador.stop();
}

// ---------- Nova conversa: Pedro chama um número ----------
function abrirNovaConversa({ telefone = '', nome = '' } = {}) {
  abrirModal(`<form class="formulario" id="form-nova">
    <div class="modal-topo"><h2 class="titulo-secao">Nova conversa</h2><button type="button" class="botao fantasma" data-fechar>Fechar</button></div>
    <p class="suave">A mensagem sai pelo WhatsApp da loja, como você. O robô fica calado nessa conversa até você ligar "Robô aqui".</p>
    <div class="grade-campos">
      <label>Telefone <small>com DDD</small><input name="telefone" inputmode="tel" autocomplete="off" required placeholder="(11) 98888-1234" value="${esc(telefone ? telefoneBonito(telefone) : '')}"></label>
      <label>Nome <small>opcional</small><input name="nome" maxlength="80" value="${esc(nome)}"></label>
    </div>
    <label>Mensagem <textarea name="texto" rows="4" required placeholder="Oi! Aqui é o Pedro, da loja de bikes…"></textarea></label>
    <p class="cuidado pequeno">Chame só quem conhece a loja (quem pediu retorno, por exemplo). Mandar para muita gente que não chamou pode bloquear o chip. Limite: 20 conversas novas por dia.</p>
    <p class="erro" id="erro-nova" role="alert"></p>
    <div class="acoes"><span class="espaco"></span><button type="button" class="botao" data-fechar>Cancelar</button><button type="submit" class="botao primario">Enviar mensagem</button></div>
  </form>`);
  const form = $('#form-nova');
  form[telefone ? 'texto' : 'telefone'].focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = $('button[type=submit]', form);
    botao.disabled = true;
    try {
      const r = await api('POST', '/api/conversas/nova', { telefone: form.telefone.value, nome: form.nome.value, texto: form.texto.value });
      fecharModal();
      trocarAba('conversas');
      await abrirConversa(r.conversa_id);
      recado('Mensagem enviada');
    } catch (err) { $('#erro-nova').textContent = err.message; botao.disabled = false; }
  });
}
$('#nova-conversa').addEventListener('click', () => abrirNovaConversa());

// ---------- Simulador ----------
function novoNumeroTeste() { return `5511900${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`; }
$('#abrir-simulador').addEventListener('click', () => {
  if (!$('#sim-telefone').value) $('#sim-telefone').value = novoNumeroTeste();
  $('#simulador').hidden = false;
  $('#sim-texto').focus();
  atualizarSimulador();
});
$('#fechar-simulador').addEventListener('click', () => { $('#simulador').hidden = true; });
$('#sim-novo').addEventListener('click', () => {
  $('#sim-telefone').value = novoNumeroTeste();
  $('#sim-nome').value = `Cliente teste ${Math.floor(Math.random() * 90 + 10)}`;
  tela.sim = { conversaId: null, ultima: null, assinatura: '' };
  $('#sim-mensagens').innerHTML = '';
  $('#sim-texto').focus();
});

async function enviarSimulado({ texto = '', tipo = 'texto', ext_id = null }) {
  const corpo = { telefone: $('#sim-telefone').value, nome: $('#sim-nome').value, texto, tipo, ext_id: ext_id ?? `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  try {
    const r = await api('POST', '/api/simulador', corpo);
    tela.sim.conversaId = r.conversa_id;
    tela.sim.ultima = corpo;
    if (r.duplicada) mostrarAvisoSim('Mensagem repetida: o sistema percebeu e não processou de novo.');
    await atualizarSimulador();
    atualizarConversas().catch(() => {});
  } catch (e) { avisar(e.message); }
}
function mostrarAvisoSim(texto) {
  const div = document.createElement('div');
  div.className = 'aviso info';
  div.textContent = texto;
  $('#sim-mensagens').append(div);
  $('#sim-mensagens').scrollTop = $('#sim-mensagens').scrollHeight;
  setTimeout(() => div.remove(), 6000);
}
$('#sim-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = $('#sim-texto').value.trim();
  if (!texto) return;
  $('#sim-texto').value = '';
  enviarSimulado({ texto });
});
$('#sim-audio').addEventListener('click', () => enviarSimulado({ tipo: 'audio' }));
$('#sim-repetir').addEventListener('click', () => {
  if (!tela.sim.ultima) { avisar('Mande uma mensagem primeiro.'); return; }
  enviarSimulado(tela.sim.ultima);
});

async function atualizarSimulador() {
  if ($('#simulador').hidden || !tela.sim.conversaId) return;
  let c;
  try { c = await api('GET', `/api/conversas/${tela.sim.conversaId}`); } catch { tela.sim.conversaId = null; return; }
  $('#sim-digitando').hidden = !(c.pendente && c.robo_ativo && tela.estado?.robo_ligado_agora);
  const assinatura = String(c.mensagens.length);
  if (assinatura === tela.sim.assinatura) return;
  tela.sim.assinatura = assinatura;
  $('#sim-mensagens').innerHTML = c.mensagens.map((m) => bolha(m, { simulador: true })).join('');
  $('#sim-mensagens').scrollTop = $('#sim-mensagens').scrollHeight;
}

// ---------- Formulário de bike (cadastro e consulta) ----------
function formularioBike(b = {}, { titulo, botao, consulta = null } = {}) {
  const opt = (lista, atual, rotulos = {}) => lista.map((v) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(rotulos[v] ?? (v || '—'))}</option>`).join('');
  return `<form class="formulario" id="form-bike" novalidate>
    <div class="modal-topo"><h2 class="titulo-secao">${esc(titulo)}</h2><button type="button" class="botao fantasma" data-fechar>Fechar</button></div>
    ${consulta ? `<div class="pedido">Pedido de <b>${esc(consulta.cliente?.nome || telefoneBonito(consulta.cliente?.telefone))}</b>: ${esc(consulta.pedido)}</div>` : ''}
    <div class="grade-campos">
      <label>Marca <input name="marca" value="${esc(b.marca)}" required></label>
      <label>Modelo <input name="modelo" value="${esc(b.modelo)}" required></label>
      <label>Tipo <select name="tipo">${opt(Object.keys(TIPOS), b.tipo || 'mtb', TIPOS)}</select></label>
      <label>Condição <select name="condicao">${opt(['nova', 'seminova'], b.condicao || 'nova', { nova: 'Nova', seminova: 'Seminova (peça única)' })}</select></label>
      <label>Aro <input name="aro" value="${esc(b.aro)}" placeholder="29"></label>
      <label>Tamanho do quadro <select name="tamanho">${opt(TAMANHOS, b.tamanho ?? '')}</select></label>
      <label>Marchas <input name="marchas" inputmode="numeric" value="${esc(b.marchas ?? '')}"></label>
      <label>Preço à vista (R$) <input name="preco_vista" inputmode="decimal" value="${centavosParaCampo(b.preco_vista)}" placeholder="2.499,00" required></label>
      <label>Nº de parcelas <input name="parcelas" inputmode="numeric" value="${esc(b.parcelas ?? 10)}" required></label>
      <label>Valor da parcela (R$) <input name="parcela_valor" inputmode="decimal" value="${centavosParaCampo(b.parcela_valor)}" placeholder="269,90" required></label>
      <div class="total inteiro" id="total-parcelado">Preencha os preços.</div>
      <label class="inteiro" data-so-seminova>Estado da seminova <input name="estado" value="${esc(b.estado)}" placeholder="Ex.: ótimo estado, revisada"></label>
      <label class="inteiro">Configuração / observações <small>Opcional. Aparece junto da oferta.</small><textarea name="descricao" rows="2">${esc(b.descricao)}</textarea></label>
      <div class="inteiro"><b>Fotos</b>
        <div class="fotos-form" id="fotos-form"></div>
        <label class="botao pequeno botao-foto">Adicionar foto<input type="file" accept="image/*" id="arquivo-foto" multiple hidden></label>
      </div>
      <label class="checkbox inteiro"><input type="checkbox" name="disponivel" ${(consulta ? false : (b.disponivel ?? true)) ? 'checked' : ''}>
        ${consulta ? 'Deixar disponível para o robô oferecer a outros clientes' : 'Disponível (o robô pode oferecer)'}</label>
    </div>
    <p class="erro" id="erro-bike" role="alert"></p>
    <div class="acoes">
      ${b.id ? '<button type="button" class="botao perigo" id="apagar-bike">Apagar</button>' : ''}
      ${consulta ? '<button type="button" class="botao perigo" id="cancelar-consulta">Descartar pedido</button>' : ''}
      <span class="espaco"></span>
      <button type="button" class="botao" data-fechar>Cancelar</button>
      <button type="submit" class="botao primario">${esc(botao)}</button>
    </div>
  </form>`;
}

function ligarFormularioBike(fotosIniciais, aoSalvar) {
  const form = $('#form-bike');
  let fotos = [...(fotosIniciais ?? [])];
  const desenharFotos = () => {
    $('#fotos-form').innerHTML = fotos.map((f, i) => `<div class="mini"><img src="${esc(f)}" alt="Foto ${i + 1}"><button type="button" class="tirar" data-tirar="${i}" aria-label="Tirar foto">✕</button></div>`).join('') || '<span class="suave pequeno">Nenhuma foto.</span>';
  };
  desenharFotos();
  $('#fotos-form').addEventListener('click', (e) => {
    const i = e.target.closest('[data-tirar]')?.dataset.tirar;
    if (i !== undefined) { fotos.splice(Number(i), 1); desenharFotos(); }
  });
  $('#arquivo-foto').addEventListener('change', async (e) => {
    for (const arquivo of e.target.files) {
      try {
        const dataUrl = await reduzirFoto(arquivo);
        const { url } = await api('POST', '/api/fotos', { dataUrl });
        fotos.push(url);
        desenharFotos();
      } catch (err) { $('#erro-bike').textContent = err.message; }
    }
    e.target.value = '';
  });
  const conferirTotal = () => {
    const vista = lerReais(form.preco_vista.value);
    const n = Number(form.parcelas.value);
    const parcela = lerReais(form.parcela_valor.value);
    const caixa = $('#total-parcelado');
    $('[data-so-seminova]', form).hidden = form.condicao.value !== 'seminova';
    if (!vista || !n || !parcela) { caixa.textContent = 'Preencha os preços.'; caixa.classList.remove('ruim'); return; }
    const total = n * parcela;
    const ruim = total < vista;
    caixa.classList.toggle('ruim', ruim);
    caixa.textContent = `Total parcelado: ${n}x de ${reais(parcela)} = ${reais(total)}${ruim ? ` — menor que o à vista (${reais(vista)}). Não dá para salvar assim.` : ''}`;
  };
  form.addEventListener('input', conferirTotal);
  conferirTotal();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#erro-bike').textContent = '';
    const dados = {
      marca: form.marca.value, modelo: form.modelo.value, tipo: form.tipo.value, condicao: form.condicao.value,
      aro: form.aro.value, tamanho: form.tamanho.value, marchas: form.marchas.value === '' ? null : Number(form.marchas.value),
      preco_vista: lerReais(form.preco_vista.value), parcelas: Number(form.parcelas.value), parcela_valor: lerReais(form.parcela_valor.value),
      estado: form.estado.value, descricao: form.descricao.value, disponivel: form.disponivel.checked, fotos,
    };
    try { await aoSalvar(dados); fecharModal(); } catch (err) { $('#erro-bike').textContent = err.message; }
  });
}

async function reduzirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Não consegui abrir essa foto.')); i.src = url; });
    const escala = Math.min(1, 1280 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

// ---------- Modal ----------
const modal = $('#modal');
function abrirModal(html) {
  modal.innerHTML = html;
  if (!modal.open) modal.showModal();
  $$('[data-fechar]', modal).forEach((b) => b.addEventListener('click', fecharModal));
}
function fecharModal() { if (modal.open) modal.close(); modal.innerHTML = ''; }

// ---------- Fila "A consultar" ----------
async function abrirConsulta(id) {
  if (!tela.consultas.length) tela.consultas = await api('GET', '/api/consultas');
  const consulta = tela.consultas.find((c) => c.id === id);
  if (!consulta) return;
  const p = consulta.perfil ?? {};
  abrirModal(formularioBike({ marca: p.marca ?? '', tipo: p.uso ?? 'mtb', aro: p.aro ?? '', parcelas: 10 }, { titulo: 'Lançar bike consultada', botao: 'Enviar ao cliente', consulta }));
  ligarFormularioBike([], async (dados) => {
    await api('POST', `/api/consultas/${id}/enviar`, dados);
    tela.assinaturaConversa = '';
    await atualizarTudo();
  });
  $('#cancelar-consulta').addEventListener('click', async () => {
    if (!await confirmar('Descartar este pedido da fila? O cliente não recebe nada.')) return;
    await api('POST', `/api/consultas/${id}/cancelar`, {});
    fecharModal();
    tela.assinaturaConversa = '';
    await atualizarTudo();
  });
}

// ---------- Bikes ----------
const FILTROS_BIKE = { todas: 'Todas', disponiveis: 'Disponíveis', indisponiveis: 'Indisponíveis', seminovas: 'Seminovas', consultadas: 'Consultadas' };
async function atualizarBikes() {
  tela.bikes = await api('GET', '/api/bikes');
  const filtro = {
    todas: () => true, disponiveis: (b) => b.disponivel, indisponiveis: (b) => !b.disponivel,
    seminovas: (b) => b.condicao === 'seminova', consultadas: (b) => b.origem === 'consulta',
  }[tela.filtroBike];
  $('#filtro-bikes').innerHTML = Object.entries(FILTROS_BIKE).map(([k, v]) => `<button type="button" class="chip ${k === tela.filtroBike ? 'ativo' : ''}" data-filtro-bike="${k}">${v}</button>`).join('');
  const lista = tela.bikes.filter(filtro);
  $('#grade-bikes').innerHTML = lista.length ? lista.map((b) => `
    <article class="cartao cartao-bike ${b.disponivel ? '' : 'indisponivel'}">
      ${b.fotos?.[0] ? `<img class="foto" src="${esc(b.fotos[0])}" alt="${esc(`${b.marca} ${b.modelo}`)}" loading="lazy">` : '<div class="foto sem-foto">sem foto</div>'}
      <div class="corpo">
        <div class="etiquetas">
          ${b.condicao === 'seminova' ? '<span class="selo voce">seminova</span>' : '<span class="selo">nova</span>'}
          ${b.origem === 'consulta' ? '<span class="selo consulta">consultada</span>' : ''}
          ${b.vendida ? '<span class="selo off">vendida</span>' : ''}
        </div>
        <div class="nome">${esc(b.marca)} ${esc(b.modelo)}</div>
        <div class="conf">${esc(TIPOS[b.tipo] ?? b.tipo)}${b.aro ? ` · aro ${esc(b.aro)}` : ''}${b.tamanho ? ` · ${esc(b.tamanho)}` : ''}${b.marchas ? ` · ${b.marchas} marchas` : ''}</div>
        <div class="preco">${reais(b.preco_vista)} <span class="suave pequeno">à vista</span></div>
        <div class="parc">ou ${b.parcelas}x de ${reais(b.parcela_valor)}</div>
        ${b.condicao === 'seminova' && b.estado ? `<div class="pequeno">Estado: ${esc(b.estado)}</div>` : ''}
        <div class="linha-acoes">
          <label class="interruptor">Disponível <input type="checkbox" data-disponivel="${b.id}" ${b.disponivel ? 'checked' : ''} ${b.vendida ? 'disabled' : ''}></label>
          <span>
            ${b.condicao === 'seminova' && !b.vendida ? `<button type="button" class="botao pequeno" data-vendida="${b.id}">Vendida</button>` : ''}
            <button type="button" class="botao pequeno fantasma" data-duplicar="${b.id}" title="Mesma bike em outro tamanho ou cor">Duplicar</button>
            <button type="button" class="botao pequeno" data-editar="${b.id}">Editar</button>
          </span>
        </div>
      </div>
    </article>`).join('') : '<div class="vazio">Nenhuma bike aqui.</div>';
}
$('#filtro-bikes').addEventListener('click', (e) => {
  const f = e.target.closest('[data-filtro-bike]')?.dataset.filtroBike;
  if (f) { tela.filtroBike = f; atualizarBikes(); }
});
$('#grade-bikes').addEventListener('change', async (e) => {
  const id = e.target.dataset.disponivel;
  if (!id) return;
  try { await api('POST', `/api/bikes/${id}`, { disponivel: e.target.checked }); } catch (err) { avisar(err.message); }
  await atualizarBikes();
});
$('#grade-bikes').addEventListener('click', async (e) => {
  const editar = e.target.closest('[data-editar]')?.dataset.editar;
  const vendida = e.target.closest('[data-vendida]')?.dataset.vendida;
  if (vendida && await confirmar('Marcar esta seminova como vendida? O robô para de oferecer.')) {
    await api('POST', `/api/bikes/${vendida}`, { vendida: true, disponivel: false });
    await atualizarBikes();
  }
  if (editar) abrirBike(tela.bikes.find((b) => b.id === Number(editar)));
  const duplicar = e.target.closest('[data-duplicar]')?.dataset.duplicar;
  if (duplicar) {
    const { id, criado, vendida, origem, ...copia } = tela.bikes.find((b) => b.id === Number(duplicar));
    abrirBike({ ...copia, tamanho: '' }, 'Duplicar bike');
  }
});
$('#nova-bike').addEventListener('click', () => abrirBike({}));

function abrirBike(b, titulo) {
  abrirModal(formularioBike(b, { titulo: titulo ?? (b.id ? 'Editar bike' : 'Nova bike'), botao: 'Salvar' }));
  ligarFormularioBike(b.fotos, async (dados) => {
    await api('POST', b.id ? `/api/bikes/${b.id}` : '/api/bikes', dados);
    await atualizarBikes();
  });
  $('#apagar-bike')?.addEventListener('click', async () => {
    if (!await confirmar(`Apagar ${b.marca} ${b.modelo}? Não dá para desfazer.`)) return;
    await api('DELETE', `/api/bikes/${b.id}`);
    fecharModal();
    await atualizarBikes();
  });
}

// ---------- Clientes (CRM) ----------
const RAPIDOS = {
  retornar: (c) => c.retorno && !['Vendido', 'Perdido'].includes(c.etapa),
  parados: (c) => c.dias_parado >= 3 && !['Vendido', 'Perdido'].includes(c.etapa),
};

async function atualizarClientes() {
  const [clientes, resumo] = await Promise.all([api('GET', '/api/clientes'), api('GET', '/api/crm/resumo')]);
  tela.clientes = clientes;
  desenharResumo(resumo);
  desenharKanban();
}

function desenharResumo(r) {
  const andamento = r.por_etapa.Novo + r.por_etapa.Escolhendo + r.por_etapa.Negociando;
  const rapido = tela.filtroRapido;
  $('#resumo-crm').innerHTML = `
    <div class="medida"><span class="numero">${andamento}</span><span class="rotulo">em andamento</span></div>
    <button type="button" class="medida ${r.retornar ? 'alerta' : ''} ${rapido === 'retornar' ? 'ativo' : ''}" data-rapido="retornar" aria-pressed="${rapido === 'retornar'}">
      <span class="numero">${r.retornar}</span><span class="rotulo">para retornar hoje</span></button>
    <button type="button" class="medida ${rapido === 'parados' ? 'ativo' : ''}" data-rapido="parados" aria-pressed="${rapido === 'parados'}">
      <span class="numero">${r.parados}</span><span class="rotulo">parados há 3+ dias</span></button>
    <div class="medida venda"><span class="numero">${reais(r.vendas_mes.total_centavos)}</span>
      <span class="rotulo">vendido no mês · ${r.vendas_mes.quantidade} ${r.vendas_mes.quantidade === 1 ? 'venda' : 'vendas'}</span></div>`;
}

function clientesFiltrados() {
  const busca = normalizarBusca($('#busca-clientes').value);
  const digitos = busca.replace(/\D/g, '');
  return tela.clientes.filter((c) => {
    if (tela.filtroRapido && !RAPIDOS[tela.filtroRapido](c)) return false;
    if (!busca) return true;
    if (digitos.length >= 3 && String(c.telefone).includes(digitos)) return true;
    return normalizarBusca(`${c.nome} ${c.procura} ${c.anotacoes}`).includes(busca);
  });
}

function cartaoCliente(c) {
  const parado = RAPIDOS.parados(c);
  const marcas = [];
  if (c.retorno === 'atrasado' && RAPIDOS.retornar(c)) marcas.push(`<span class="sinal atrasado">Retorno atrasado (${dataCurta(c.proximo_contato)})</span>`);
  else if (c.retorno === 'hoje' && RAPIDOS.retornar(c)) marcas.push('<span class="sinal hoje">Retornar hoje</span>');
  else if (c.proximo_contato && !['Vendido', 'Perdido'].includes(c.etapa)) marcas.push(`<span class="sinal">Retorno ${dataCurta(c.proximo_contato)}</span>`);
  if (parado) marcas.push(`<span class="sinal parado">Parado há ${c.dias_parado} dias</span>`);
  return `<div class="cartao cartao-cliente" data-cliente="${c.id}" tabindex="0" draggable="true">
    <b>${esc(c.nome || 'Sem nome')}</b>
    <span class="suave pequeno">${esc(telefoneBonito(c.telefone))}</span>
    ${c.procura ? `<span class="procura">${esc(c.procura)}</span>` : ''}
    ${c.etapa === 'Vendido' && Number.isInteger(c.valor_venda) ? `<span class="valor">${reais(c.valor_venda)}</span>` : ''}
    ${marcas.length ? `<span class="sinais">${marcas.join('')}</span>` : ''}
    ${c.anotacoes ? `<span class="anot">${esc(c.anotacoes)}</span>` : ''}
  </div>`;
}

function desenharKanban() {
  const lista = clientesFiltrados();
  const contar = (e) => lista.filter((c) => c.etapa === e).length;
  $('#filtro-etapas').innerHTML = ['Todos', ...ETAPAS].map((e) => `<button type="button" class="chip ${e === tela.filtroEtapa ? 'ativo' : ''}" data-etapa="${e}">${e} (${e === 'Todos' ? lista.length : contar(e)})</button>`).join('');
  const kanban = $('#kanban');
  kanban.dataset.filtro = tela.filtroEtapa;
  const filtrando = tela.filtroRapido || $('#busca-clientes').value.trim();
  kanban.innerHTML = ETAPAS.map((etapa) => {
    const daEtapa = lista.filter((c) => c.etapa === etapa);
    const vazio = filtrando ? 'Nenhum com esse filtro.' : etapa === 'Novo' ? 'Clientes novos aparecem aqui sozinhos quando chamam no WhatsApp.' : 'Ninguém aqui.';
    return `<div class="coluna-etapa ${etapa === tela.filtroEtapa ? 'visivel' : ''}" data-coluna="${etapa}">
      <h3><span>${etapa}</span><span>${daEtapa.length}</span></h3>
      <div class="cartoes">${daEtapa.map(cartaoCliente).join('') || `<div class="vazio pequeno">${vazio}</div>`}</div>
    </div>`;
  }).join('');
}

$('#resumo-crm').addEventListener('click', (e) => {
  const r = e.target.closest('[data-rapido]')?.dataset.rapido;
  if (!r) return;
  tela.filtroRapido = tela.filtroRapido === r ? null : r;
  atualizarClientes();
});
$('#busca-clientes').addEventListener('input', () => desenharKanban());
$('#filtro-etapas').addEventListener('click', (e) => {
  const etapa = e.target.closest('[data-etapa]')?.dataset.etapa;
  if (etapa) { tela.filtroEtapa = etapa; desenharKanban(); }
});
$('#kanban').addEventListener('click', (e) => {
  const id = e.target.closest('[data-cliente]')?.dataset.cliente;
  if (id) abrirCliente(Number(id));
});
$('#kanban').addEventListener('keydown', (e) => {
  const id = e.target.closest('[data-cliente]')?.dataset.cliente;
  if (id && e.key === 'Enter') abrirCliente(Number(id));
});

// Arrastar o cartão de uma coluna para outra muda a etapa.
$('#kanban').addEventListener('dragstart', (e) => {
  const id = e.target.closest?.('[data-cliente]')?.dataset.cliente;
  if (!id) return;
  e.dataTransfer.setData('text/plain', id);
  e.dataTransfer.effectAllowed = 'move';
  e.target.classList.add('arrastando');
});
$('#kanban').addEventListener('dragend', (e) => {
  e.target.classList?.remove('arrastando');
  $$('.coluna-etapa.alvo').forEach((c) => c.classList.remove('alvo'));
});
$('#kanban').addEventListener('dragover', (e) => {
  const col = e.target.closest('[data-coluna]');
  if (!col) return;
  e.preventDefault();
  $$('.coluna-etapa.alvo').forEach((c) => { if (c !== col) c.classList.remove('alvo'); });
  col.classList.add('alvo');
});
$('#kanban').addEventListener('drop', async (e) => {
  const col = e.target.closest('[data-coluna]');
  const id = Number(e.dataTransfer.getData('text/plain'));
  if (!col || !id) return;
  e.preventDefault();
  col.classList.remove('alvo');
  const c = tela.clientes.find((x) => x.id === id);
  if (!c || c.etapa === col.dataset.coluna) return;
  try {
    await api('POST', `/api/clientes/${id}`, { etapa: col.dataset.coluna });
    await atualizarClientes();
    recado(`${c.nome || 'Cliente'} foi para ${col.dataset.coluna}`);
    if (col.dataset.coluna === 'Vendido' && !Number.isInteger(c.valor_venda)) abrirCliente(id, { focar: 'valor_venda' });
  } catch (err) { avisar(err.message); }
});

function camposCliente(c = {}) {
  return `<div class="grade-campos">
      <label>Nome <input name="nome" value="${esc(c.nome)}" maxlength="80" autocomplete="off"></label>
      ${c.id ? '' : '<label>Telefone com DDD <input name="telefone" inputmode="tel" placeholder="(11) 98888-1234" required autocomplete="off"></label>'}
      <label>Etapa <select name="etapa">${ETAPAS.map((e) => `<option ${e === (c.etapa ?? 'Novo') ? 'selected' : ''}>${e}</option>`).join('')}</select></label>
      <label class="campo-valor" ${c.etapa === 'Vendido' ? '' : 'hidden'}>Valor da venda <input name="valor_venda" inputmode="decimal" placeholder="1.899,00" value="${esc(centavosParaCampo(c.valor_venda))}"></label>
      <label class="inteiro">O que procura <input name="procura" value="${esc(c.procura)}" maxlength="300" placeholder="Ex.: MTB aro 29, 1,75 m, até R$ 3.000"></label>
      <div class="inteiro retorno">
        <label>Próximo contato <input type="date" name="proximo_contato" value="${esc(c.proximo_contato)}"></label>
        <div class="atalhos-data" role="group" aria-label="Atalhos de data">
          <button type="button" class="chip" data-dias="1">Amanhã</button>
          <button type="button" class="chip" data-dias="3">Em 3 dias</button>
          <button type="button" class="chip" data-dias="7">Em 1 semana</button>
          <button type="button" class="chip" data-dias="">Sem data</button>
        </div>
      </div>
      <label class="inteiro">Anotações <textarea name="anotacoes" rows="4" placeholder="Ex.: vai passar na loja sábado; prefere preta">${esc(c.anotacoes)}</textarea></label>
    </div>`;
}

function lerCamposCliente(form) {
  const dados = {
    nome: form.nome.value, etapa: form.etapa.value, procura: form.procura.value,
    proximo_contato: form.proximo_contato.value, anotacoes: form.anotacoes.value,
  };
  if (form.telefone) dados.telefone = form.telefone.value;
  const v = form.valor_venda.value.trim();
  if (form.etapa.value === 'Vendido' && v) {
    const centavos = lerReais(v);
    if (centavos === null) throw new Error('Valor da venda inválido. Ex.: 1.899,00');
    dados.valor_venda = centavos;
  } else if (!v) dados.valor_venda = null;
  return dados;
}

function ligarCamposCliente(form) {
  form.etapa.addEventListener('change', () => { $('.campo-valor', form).hidden = form.etapa.value !== 'Vendido'; });
  $('.atalhos-data', form).addEventListener('click', (e) => {
    const b = e.target.closest('[data-dias]');
    if (b) form.proximo_contato.value = b.dataset.dias === '' ? '' : dataDaqui(Number(b.dataset.dias));
  });
}

$('#novo-cliente').addEventListener('click', () => {
  abrirModal(`<form class="formulario" id="form-cliente">
    <div class="modal-topo"><h2 class="titulo-secao">Novo cliente</h2><button type="button" class="botao fantasma" data-fechar>Fechar</button></div>
    <p class="suave">Para quem chamou por outro lugar (loja, Instagram, indicação). Se depois chamar no WhatsApp, cai neste mesmo cadastro.</p>
    ${camposCliente()}
    <p class="erro" id="erro-cliente" role="alert"></p>
    <div class="acoes"><span class="espaco"></span><button type="submit" class="botao primario">Cadastrar cliente</button></div>
  </form>`);
  const form = $('#form-cliente');
  ligarCamposCliente(form);
  form.nome.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const c = await api('POST', '/api/clientes', lerCamposCliente(form));
      fecharModal();
      await atualizarClientes();
      recado(`${c.nome || 'Cliente'} cadastrado`);
    } catch (err) { $('#erro-cliente').textContent = err.message; }
  });
});

function abrirCliente(id, { focar } = {}) {
  const c = tela.clientes.find((x) => x.id === id);
  if (!c) return;
  abrirModal(`<form class="formulario" id="form-cliente">
    <div class="modal-topo"><h2 class="titulo-secao">${esc(c.nome || 'Cliente')}</h2><button type="button" class="botao fantasma" data-fechar>Fechar</button></div>
    <div class="suave">${esc(telefoneBonito(c.telefone))} · cliente desde ${hora(c.criado).split(',')[0]}</div>
    ${camposCliente(c)}
    <p class="erro" id="erro-cliente" role="alert"></p>
    <div class="acoes">
      <button type="button" class="botao perigo" id="apagar-cliente">Apagar cliente</button>
      <span class="espaco"></span>
      ${c.conversa_id ? '<button type="button" class="botao" id="ver-conversa">Abrir conversa</button>' : '<button type="button" class="botao" id="mandar-mensagem">Mandar mensagem</button>'}
      <button type="submit" class="botao primario">Salvar</button>
    </div>
  </form>`);
  const form = $('#form-cliente');
  ligarCamposCliente(form);
  if (focar) form[focar]?.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('POST', `/api/clientes/${id}`, lerCamposCliente(form));
      fecharModal();
      await atualizarClientes();
      recado('Cliente salvo');
    } catch (err) { $('#erro-cliente').textContent = err.message; }
  });
  $('#apagar-cliente').addEventListener('click', async () => {
    if (!await confirmar(`Apagar ${c.nome || 'este cliente'} e toda a conversa? Não dá para desfazer.`)) return;
    await api('DELETE', `/api/clientes/${id}`);
    if (tela.conversaId === c.conversa_id) tela.conversaId = null;
    fecharModal();
    await atualizarTudo();
  });
  $('#ver-conversa')?.addEventListener('click', async () => { fecharModal(); trocarAba('conversas'); await abrirConversa(c.conversa_id); });
  $('#mandar-mensagem')?.addEventListener('click', () => abrirNovaConversa({ telefone: c.telefone, nome: c.nome }));
}

// ---------- Respostas: frases, palavras-chave, respostas rápidas, menu e teste ----------
const GRUPOS_FRASES = [
  ['Começo da conversa', [['saudacao', 'Apresentação', 'Vai antes da primeira resposta. {loja} vira o nome da loja.']]],
  ['Perguntas para achar a bike', [
    ['pergunta_uso', 'Para que vai usar', ''], ['pergunta_altura', 'Altura do cliente', ''],
    ['pergunta_altura_crianca', 'Altura da criança', ''], ['pergunta_orcamento', 'Quanto quer investir', ''],
    ['pergunta_aro', 'Preferência de aro', 'Só vai junto com outra pergunta, e uma vez.'],
  ]],
  ['Depois de mostrar bikes', [
    ['oferta_fim', 'Fechamento da oferta', 'Vai logo depois das bikes.'],
    ['depois_oferta', 'Resposta solta depois das bikes', 'Quando o cliente escreve algo que o robô não entende.'],
  ]],
  ['Quando o robô chama você (e para de responder)', [
    ['chamar_fechar', 'Cliente quer fechar', ''], ['chamar_desconto', 'Cliente pede desconto', ''],
    ['chamar_pessoa', 'Cliente quer falar com você', ''], ['chamar_audio', 'Cliente mandou áudio', ''],
    ['chamar_foto', 'Cliente mandou foto sem texto', ''],
  ]],
  ['Outras', [
    ['nao_entendi', 'Não entendeu', 'Se o menu estiver ligado, o menu vai junto.'],
    ['desistir', 'Cliente desistiu', ''],
  ]],
];
const CATEGORIAS = [
  ['Perguntas sobre a loja', [
    ['entrega', 'Entrega', 'entrega, frete, envia'], ['garantia', 'Garantia', 'garantia'],
    ['endereco', 'Endereço', 'endereço, onde fica, localização'], ['pagamento', 'Pagamento', 'pix, cartão, boleto, parcelar'],
    ['horario', 'Horário', 'horário, que horas, abre, funciona'],
  ]],
  ['Chamam você', [
    ['fechar', 'Quer fechar a compra', 'quero comprar, vou levar, pode separar, fechou'],
    ['desconto', 'Pede desconto', 'desconto, faz por, melhor preço, chorinho'],
    ['pessoa', 'Quer falar com você', 'atendente, falar com o Pedro, é robô'],
  ]],
  ['Conversa', [
    ['saudacao', 'Cumprimento', 'oi, olá, bom dia, e aí'],
    ['desistir', 'Desistiu', 'vou pensar, deixa pra lá, não vou levar'],
    ['seminova', 'Quer seminova ou usada', 'usada, seminova, segunda mão'],
    ['mais_opcoes', 'Quer ver mais opções', 'tem outras, mais opções, outros modelos'],
  ]],
  ['Tipo de bike', [
    ['urbana', 'Cidade / passeio', 'cidade, trabalho, passeio, lazer'], ['mtb', 'Trilha (MTB)', 'trilha, mtb, montanha, terra'],
    ['speed', 'Estrada (speed)', 'speed, estrada, road, asfalto'], ['infantil', 'Infantil', 'criança, filho, filha, infantil'],
    ['eletrica', 'Elétrica', 'elétrica'],
  ]],
];
const NOMES_INTENCAO = {
  saudacao: 'cumprimento', procura: 'procura bike', info: 'pergunta de informação', fechar: 'quer fechar', desconto: 'pede desconto',
  pessoa: 'quer falar com você', desistir: 'desistiu', seminova: 'seminova', mais_opcoes: 'mais opções', outro: 'nada reconhecido',
};
const NOMES_ACAO = {
  perguntar: 'Faz perguntas', oferecer: 'Mostra bikes do cadastro', consultar: 'Põe em "A consultar"', responder: 'Responde',
  chamar_pedro: 'Chama você e para de responder', nada: 'Não responde',
};

const SEM_TESTE = ['whatsapp', 'dados', 'horario'];
function abrirSubResposta(sub) {
  tela.subResposta = sub;
  $$('#sub-respostas [data-sub-aba]').forEach((b) => { b.classList.toggle('ativo', b.dataset.subAba === sub); b.setAttribute('aria-current', b.dataset.subAba === sub ? 'page' : 'false'); });
  $$('.col-config [data-sub]').forEach((f) => { f.hidden = f.dataset.sub !== sub; });
  // A caixa "Testar o robô" só aparece onde faz sentido.
  $('#caixa-testar').hidden = SEM_TESTE.includes(sub);
  $('.layout-respostas').classList.toggle('sem-teste', SEM_TESTE.includes(sub));
  if (sub === 'whatsapp') vigiarWhatsApp();
  if (sub === 'horario') desenharHorario();
}
$('#sub-respostas').addEventListener('click', (e) => {
  const sub = e.target.closest('[data-sub-aba]')?.dataset.subAba;
  if (sub) abrirSubResposta(sub);
});

async function carregarRespostas() {
  const [r, t] = await Promise.all([api('GET', '/api/respostas'), api('GET', '/api/robo/textos')]);
  const form = $('#form-respostas');
  for (const k of ['nome_loja', 'entrega', 'garantia', 'endereco', 'pagamento', 'horario']) form[k].value = r[k] ?? '';
  form.marcas_consulta.value = (r.marcas_consulta ?? []).join(', ');
  tela.textosRobo = t;
  tela.prontos = null;
  desenharFrases(); desenharPalavras(); desenharRapidas(); desenharMenu();
  await desenharNaoEntendidas();
  abrirSubResposta(tela.subResposta ?? 'info');
}
const rodapeSalvar = (id, rotulo) => `<div class="acoes"><button class="botao primario" type="submit">${rotulo}</button><span class="ok" id="${id}" role="status"></span></div>`;
function mostrarOk(id, texto) {
  $(`#${id}`).textContent = texto;
  setTimeout(() => { if ($(`#${id}`)) $(`#${id}`).textContent = ''; }, 2500);
}

$('#form-respostas').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const dados = Object.fromEntries(['nome_loja', 'entrega', 'garantia', 'endereco', 'pagamento', 'horario', 'marcas_consulta'].map((k) => [k, form[k].value]));
  try {
    await api('POST', '/api/respostas', dados);
    mostrarOk('ok-respostas', 'Respostas salvas');
    await atualizarEstado();
  } catch (err) { avisar(err.message); }
});

// Frases
function desenharFrases() {
  const { frases, frases_padrao: padrao } = tela.textosRobo;
  $('#form-frases').innerHTML = `<h3 class="titulo-sub">Frases do robô</h3>
    <p class="suave">Troque o jeito que o robô fala. Campo vazio usa a frase padrão (aparece em cinza). Preço e parcela não entram aqui: saem sempre do cadastro das bikes.</p>
    <div class="grupos-palavras">${GRUPOS_FRASES.map(([grupo, itens], i) => {
      const mudadas = itens.filter(([k]) => frases[k]).length;
      return `<details class="grupo-abre" ${i === 0 ? 'open' : ''}><summary>${grupo}${mudadas ? `<span class="qtd">${mudadas === 1 ? '1 frase sua' : `${mudadas} frases suas`}</span>` : ''}</summary>
      <div class="corpo-grupo">${itens.map(([k, rotulo, dica]) => `<label>${rotulo}${dica ? ` <small>${esc(dica)}</small>` : ''}
        <textarea name="${k}" rows="2" placeholder="${esc(padrao[k])}">${esc(frases[k] ?? '')}</textarea></label>`).join('')}</div>
    </details>`;
    }).join('')}</div>
    ${rodapeSalvar('ok-frases', 'Salvar frases')}`;
}
$('#form-frases').addEventListener('submit', async (e) => {
  e.preventDefault();
  const dados = Object.fromEntries($$('textarea', e.target).map((t) => [t.name, t.value]));
  try { tela.textosRobo.frases = await api('POST', '/api/robo/frases', dados); mostrarOk('ok-frases', 'Frases salvas'); } catch (err) { avisar(err.message); }
});

// Palavras-chave
// Cada assunto mostra as palavras do Pedro como etiquetas. Adicionar ou tirar salva na hora.
function desenharPalavras(foco = null) {
  const { palavras } = tela.textosRobo;
  const abertos = new Set($$('#form-palavras details[open]').map((d) => d.dataset.grupo));
  const primeiraVez = !$('#form-palavras details');
  $('#form-palavras').innerHTML = `<h3 class="titulo-sub">Palavras-chave</h3>
    <div class="dica-palavras"><p>Ensine as palavras que seus clientes usam. Não precisa escrever plural, verbo nem acento: <b>entrega</b> já vale para "entregas", "entregam" e "entregar". Pode ser frase também, como <b>faz entrega</b>, em qualquer ordem.</p></div>
    <div class="grupos-palavras">${CATEGORIAS.map(([grupo, itens], gi) => {
      const total = itens.reduce((n, [k]) => n + (palavras[k]?.length ?? 0), 0);
      const aberto = primeiraVez ? gi === 0 : abertos.has(String(gi));
      return `<details class="grupo-abre" data-grupo="${gi}" ${aberto ? 'open' : ''}>
        <summary>${grupo}${total ? `<span class="qtd">${total === 1 ? '1 palavra sua' : `${total} palavras suas`}</span>` : ''}</summary>
        <div class="corpo-grupo">${itens.map(([k, rotulo, ja]) => `<div class="linha-palavra" data-cat="${k}">
          <div class="nome-cat"><b>${rotulo}</b><small>Já entende: ${esc(ja)}…</small></div>
          <div class="caixa-tags">
            ${(palavras[k] ?? []).map((p, i) => `<span class="tag">${esc(p)}<button type="button" data-tirar="${k}" data-i="${i}" aria-label="Tirar ${esc(p)}">×</button></span>`).join('')}
            <input class="nova-tag" name="${k}" data-cat="${k}" placeholder="+ palavra" autocomplete="off" aria-label="Nova palavra para ${rotulo}" enterkeyhint="done">
          </div>
        </div>`).join('')}</div>
      </details>`;
    }).join('')}</div>
    <span class="ok" id="ok-palavras" role="status"></span>`;
  if (foco) $(`#form-palavras input[data-cat="${foco}"]`)?.focus();
}
async function salvarPalavras(cat, nova, foco) {
  const atual = structuredClone(tela.textosRobo.palavras);
  atual[cat] = nova;
  try {
    tela.textosRobo.palavras = await api('POST', '/api/robo/palavras', atual);
    desenharPalavras(foco);
    mostrarOk('ok-palavras', 'Palavras salvas');
  } catch (err) { avisar(err.message); }
}
function adicionarPalavras(input) {
  const cat = input.dataset.cat;
  const novas = input.value.split(',').map((p) => p.trim()).filter((p) => p.length >= 2);
  input.value = '';
  if (!novas.length) return;
  const lista = [...(tela.textosRobo.palavras[cat] ?? [])];
  for (const n of novas) if (!lista.some((p) => p.toLowerCase() === n.toLowerCase())) lista.push(n);
  salvarPalavras(cat, lista, cat);
}
$('#form-palavras').addEventListener('submit', (e) => e.preventDefault());
$('#form-palavras').addEventListener('keydown', (e) => {
  if (!e.target.matches('input.nova-tag')) return;
  if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); adicionarPalavras(e.target); }
  if (e.key === 'Backspace' && !e.target.value) {
    const lista = tela.textosRobo.palavras[e.target.dataset.cat] ?? [];
    if (lista.length) salvarPalavras(e.target.dataset.cat, lista.slice(0, -1), e.target.dataset.cat);
  }
});
$('#form-palavras').addEventListener('focusout', (e) => {
  if (e.target.matches('input.nova-tag') && e.target.value.trim()) adicionarPalavras(e.target);
});
$('#form-palavras').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tirar]');
  if (b) {
    const cat = b.dataset.tirar;
    salvarPalavras(cat, (tela.textosRobo.palavras[cat] ?? []).filter((_, i) => i !== Number(b.dataset.i)));
    return;
  }
  const caixa = e.target.closest('.caixa-tags');
  if (caixa && e.target === caixa) $('input', caixa).focus();
});

// Respostas rápidas
function itemRapida(r, i) {
  return `<fieldset class="item-lista" data-item="${i}"><legend>Resposta ${i + 1}</legend>
    <label>Se o cliente escrever <small>Uma ou mais palavras, separadas por vírgula</small>
      <input name="palavras" value="${esc((r.palavras ?? []).join(', '))}" placeholder="Ex.: capacete, capacetes" autocomplete="off"></label>
    <label>O robô responde <textarea name="texto" rows="3" placeholder="Ex.: Temos capacetes a partir de R$ 89,90. Quer ver?">${esc(r.texto ?? '')}</textarea></label>
    <div class="linha-acoes">
      <label class="interruptor"><input type="checkbox" name="chamar_pedro" ${r.chamar_pedro ? 'checked' : ''}> Depois disso, chamar o Pedro</label>
      <button type="button" class="botao pequeno perigo" data-remover="${i}">Remover</button>
    </div>
  </fieldset>`;
}
function lerRapidas() {
  return $$('#form-rapidas [data-item]').map((f) => ({ palavras: $('[name=palavras]', f).value, texto: $('[name=texto]', f).value, chamar_pedro: $('[name=chamar_pedro]', f).checked }));
}
function desenharRapidas(lista = tela.textosRobo.rapidas) {
  $('#form-rapidas').innerHTML = `<h3 class="titulo-sub">Respostas rápidas</h3>
    <p class="suave">Se o cliente escrever uma destas palavras, o robô manda o seu texto. Se o cliente também pedir bike, o robô responde e continua o atendimento. Marcando "chamar o Pedro", o robô manda o texto e passa a conversa para você.</p>
    <div class="lista-itens">${lista.length ? lista.map(itemRapida).join('') : '<p class="vazio pequeno">Nenhuma ainda. Ex.: capacete, oficina, troca de bike, aluguel.</p>'}</div>
    <button type="button" class="botao" id="nova-rapida">+ Nova resposta rápida</button>
    ${rodapeSalvar('ok-rapidas', 'Salvar respostas rápidas')}`;
}
$('#form-rapidas').addEventListener('click', (e) => {
  if (e.target.closest('#nova-rapida')) {
    const lista = [...lerRapidas(), { palavras: [], texto: '', chamar_pedro: false }];
    desenharRapidas(lista.map((r) => ({ ...r, palavras: typeof r.palavras === 'string' ? [r.palavras].filter(Boolean) : r.palavras })));
    $$('#form-rapidas [name=palavras]').at(-1).focus();
  }
  const rem = e.target.closest('[data-remover]')?.dataset.remover;
  if (rem !== undefined) {
    const lista = lerRapidas().map((r) => ({ ...r, palavras: [r.palavras].filter(Boolean) }));
    lista.splice(Number(rem), 1);
    desenharRapidas(lista);
  }
});
$('#form-rapidas').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    tela.textosRobo.rapidas = await api('POST', '/api/robo/rapidas', { lista: lerRapidas() });
    desenharRapidas();
    mostrarOk('ok-rapidas', 'Respostas rápidas salvas');
  } catch (err) { avisar(err.message); }
});

// Menu
function itemMenu(o, i) {
  const acoes = tela.textosRobo.acoes_menu;
  return `<fieldset class="item-lista" data-item="${i}"><legend>Opção ${i + 1}</legend>
    <div class="grade-campos">
      <label>Nome da opção <input name="rotulo" value="${esc(o.rotulo ?? '')}" placeholder="Ex.: Quero uma bike nova" autocomplete="off"></label>
      <label>Ao escolher <select name="acao">${Object.entries(acoes).map(([k, v]) => `<option value="${k}" ${k === o.acao ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="inteiro campo-texto-menu" ${o.acao === 'texto' ? '' : 'hidden'}>Texto da resposta <textarea name="texto" rows="2">${esc(o.texto ?? '')}</textarea></label>
    </div>
    <div class="linha-acoes"><span></span><button type="button" class="botao pequeno perigo" data-remover="${i}">Remover</button></div>
  </fieldset>`;
}
function lerMenu() {
  const f = $('#form-menu');
  return {
    ativo: f.ativo.checked, abertura: f.abertura.value,
    opcoes: $$('[data-item]', f).map((o) => ({ rotulo: $('[name=rotulo]', o).value, acao: $('[name=acao]', o).value, texto: $('[name=texto]', o).value })),
  };
}
function previaMenu(m) {
  const linhas = [m.abertura || '', ...m.opcoes.map((o, i) => `*${i + 1}* - ${o.rotulo || '…'}`)];
  return negrito(linhas.join('\n'));
}
function desenharMenu(m = tela.textosRobo.menu) {
  $('#form-menu').innerHTML = `<h3 class="titulo-sub">Menu de opções</h3>
    <p class="suave">Com o menu ligado, o robô manda as opções no primeiro "oi" e quando o cliente escreve "menu". O cliente responde só com o número. Quem já chega pedindo bike não recebe o menu.</p>
    <label class="interruptor"><input type="checkbox" name="ativo" ${m.ativo ? 'checked' : ''}> Menu ligado</label>
    <label>Frase antes das opções <input name="abertura" value="${esc(m.abertura)}" autocomplete="off"></label>
    <div class="lista-itens">${m.opcoes.map(itemMenu).join('')}</div>
    <button type="button" class="botao" id="nova-opcao" ${m.opcoes.length >= 9 ? 'disabled' : ''}>+ Nova opção</button>
    <div class="bloco-previa"><span class="pequeno suave">Como o cliente vê:</span><div class="bolha robo previa-menu" id="previa-menu"><div class="texto">${previaMenu(m)}</div></div></div>
    ${rodapeSalvar('ok-menu', 'Salvar menu')}`;
}
$('#form-menu').addEventListener('input', (e) => {
  if (e.target.name === 'acao') e.target.closest('[data-item]').querySelector('.campo-texto-menu').hidden = e.target.value !== 'texto';
  $('#previa-menu .texto').innerHTML = previaMenu(lerMenu());
});
$('#form-menu').addEventListener('change', (e) => {
  if (e.target.name === 'acao') e.target.closest('[data-item]').querySelector('.campo-texto-menu').hidden = e.target.value !== 'texto';
});
$('#form-menu').addEventListener('click', (e) => {
  const m = lerMenu();
  if (e.target.closest('#nova-opcao')) { m.opcoes.push({ rotulo: '', acao: 'bikes', texto: '' }); desenharMenu(m); $$('#form-menu [name=rotulo]').at(-1).focus(); }
  const rem = e.target.closest('[data-remover]')?.dataset.remover;
  if (rem !== undefined) { m.opcoes.splice(Number(rem), 1); desenharMenu(m); }
});
$('#form-menu').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { tela.textosRobo.menu = await api('POST', '/api/robo/menu', lerMenu()); desenharMenu(); mostrarOk('ok-menu', 'Menu salvo'); } catch (err) { avisar(err.message); }
});

// Testar
$('#form-testar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const caixa = $('#resultado-teste');
  try {
    const r = await api('POST', '/api/robo/testar', { texto: $('#texto-testar').value, primeira: $('#testar-primeira').checked });
    const c = r.classificacao;
    const entendeu = [
      ...c.intencoes.filter((x) => x !== 'info' && !(x === 'outro' && (r.extras.respostas.length || r.extras.chamarPedro || r.extras.mostrarMenu))).map((x) => NOMES_INTENCAO[x] ?? x),
      r.extras.mostrarMenu && 'pediu o menu',
      ...c.info.map((x) => `pergunta: ${x}`),
      c.uso && `tipo: ${TIPOS[c.uso] ?? c.uso}`,
      c.altura_cm && `altura: ${(c.altura_cm / 100).toFixed(2).replace('.', ',')} m`,
      c.aro && `aro ${c.aro}`,
      Number.isInteger(c.orcamento_centavos) && `até ${reais(c.orcamento_centavos)}`,
      c.marca && `marca: ${c.marca}`,
      r.extras.respostas.length && 'resposta rápida',
      r.extras.chamarPedro && 'resposta rápida (chama você)',
    ].filter(Boolean);
    caixa.innerHTML = `<div class="entendeu"><b>Entendeu:</b> ${entendeu.map((x) => `<span class="selo">${esc(x)}</span>`).join(' ')}</div>
      ${(r.extras.bateu ?? []).length ? `<div class="bateu">Bateu com: ${r.extras.bateu.map((b) => `"${esc(b.palavra)}"`).join(', ')}</div>` : ''}
      <div class="acao-teste ${r.acao === 'chamar_pedro' ? 'chama' : ''}"><b>O robô:</b> ${esc(NOMES_ACAO[r.acao] ?? r.acao)}</div>
      <div class="bolhas-teste">${r.mensagens.map((m) => `<div class="bolha robo"><div class="texto">${negrito(m.texto)}</div>${m.fotos?.length ? `<div class="pequeno suave">+ ${m.fotos.length} foto(s)</div>` : ''}</div>`).join('')}</div>`;
  } catch (err) { caixa.innerHTML = `<p class="erro">${esc(err.message)}</p>`; }
});

// ---------- Textos prontos e "mandar bike" na conversa ----------
async function textosProntos() {
  if (!tela.prontos) {
    const [r, t] = await Promise.all([api('GET', '/api/respostas'), api('GET', '/api/robo/textos')]);
    const nomes = { entrega: 'Entrega', garantia: 'Garantia', endereco: 'Endereço', pagamento: 'Pagamento', horario: 'Horário' };
    tela.prontos = [
      ...Object.entries(nomes).filter(([k]) => r[k]).map(([k, n]) => ({ rotulo: n, texto: r[k] })),
      ...t.rapidas.filter((x) => !x.chamar_pedro).map((x) => ({ rotulo: x.palavras[0], texto: x.texto })),
    ];
  }
  return tela.prontos;
}
function ligarExtrasDaConversa(id) {
  $('#texto-pronto').addEventListener('focus', async (e) => {
    const lista = await textosProntos();
    if (e.target.options.length > 1) return;
    e.target.insertAdjacentHTML('beforeend', lista.length
      ? lista.map((x, i) => `<option value="${i}">${esc(x.rotulo)}</option>`).join('')
      : '<option disabled>Nenhum ainda (aba Configurar)</option>');
  });
  $('#texto-pronto').addEventListener('change', async (e) => {
    const x = (await textosProntos())[Number(e.target.value)];
    if (x) {
      const campo = $('#resposta-pedro');
      campo.value = campo.value ? `${campo.value}\n${x.texto}` : x.texto;
      campo.focus();
    }
    e.target.value = '';
  });
  $('#mandar-bike').addEventListener('click', () => abrirMandarBike(id));
}
async function abrirMandarBike(conversaId) {
  const bikes = (await api('GET', '/api/bikes')).filter((b) => b.disponivel && !b.vendida);
  abrirModal(`<div class="formulario">
    <div class="modal-topo"><h2 class="titulo-secao">Mandar bike do cadastro</h2><button type="button" class="botao fantasma" data-fechar>Fechar</button></div>
    <p class="suave">Vai com foto, configuração e preço do cadastro. O robô fica calado nesta conversa, como quando você responde.</p>
    <input type="search" id="busca-mandar" placeholder="Buscar marca, modelo, aro ou tamanho" aria-label="Buscar bike" autocomplete="off">
    <ul class="lista-mandar" id="lista-mandar">${bikes.map((b) => `<li data-busca="${esc(normalizarBusca(`${b.marca} ${b.modelo} aro ${b.aro} ${b.tamanho} ${TIPOS[b.tipo] ?? ''}`))}">
      ${b.fotos?.[0] ? `<img src="${esc(b.fotos[0])}" alt="">` : '<span class="sem-foto-mini"></span>'}
      <span class="t"><b>${esc(b.marca)} ${esc(b.modelo)}</b><span class="suave pequeno">${b.aro ? `aro ${esc(b.aro)}` : ''}${b.tamanho ? ` · ${esc(b.tamanho)}` : ''} · ${reais(b.preco_vista)}</span></span>
      <button type="button" class="botao pequeno primario" data-mandar="${b.id}">Enviar</button></li>`).join('') || '<li class="vazio">Nenhuma bike disponível.</li>'}</ul>
  </div>`);
  $('#busca-mandar').addEventListener('input', (e) => {
    const q = normalizarBusca(e.target.value);
    $$('#lista-mandar li[data-busca]').forEach((li) => { li.hidden = q && !li.dataset.busca.includes(q); });
  });
  $('#lista-mandar').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-mandar]')?.dataset.mandar;
    if (!id) return;
    e.target.disabled = true;
    try {
      await api('POST', `/api/conversas/${conversaId}/enviar-bike`, { bike_id: Number(id) });
      fecharModal();
      recado('Bike enviada');
      tela.assinaturaConversa = '';
      await atualizarConversas();
      await atualizarEstado();
    } catch (err) { avisar(err.message); e.target.disabled = false; }
  });
}

// ---------- Não entendidas ----------
async function desenharNaoEntendidas() {
  const lista = await api('GET', '/api/robo/nao-entendidas');
  $('#cont-nao-entendidas').textContent = lista.length ? `(${lista.length})` : '';
  $('#nao-entendidas').innerHTML = `<h3 class="titulo-sub">O que o robô não entendeu</h3>
    <p class="suave">Mensagens em que o robô respondeu "não entendi". Ensine uma resposta rápida ou uma palavra-chave para ele acertar na próxima.</p>
    ${lista.length ? `<ul class="lista-nao-entendidas">${lista.map((n) => `<li class="item-lista">
      <div class="t"><span class="msg">"${esc(n.texto)}"</span><span class="suave pequeno">${esc(n.cliente || 'Cliente')} · ${hora(n.criado)}</span></div>
      <div class="botoes-barra">
        <button type="button" class="botao pequeno primario" data-ensinar="${n.id}">Ensinar resposta</button>
        <button type="button" class="botao pequeno fantasma" data-ignorar="${n.id}">Ignorar</button>
      </div></li>`).join('')}</ul>` : '<p class="vazio">Nada por aqui. Quando o robô não entender alguém, a mensagem aparece nesta lista.</p>'}`;
  tela.naoEntendidas = lista;
}
$('#nao-entendidas').addEventListener('click', async (e) => {
  const ensinar = e.target.closest('[data-ensinar]')?.dataset.ensinar;
  const ignorar = e.target.closest('[data-ignorar]')?.dataset.ignorar;
  if (ignorar) { await api('POST', `/api/robo/nao-entendidas/${ignorar}/resolver`, {}); await desenharNaoEntendidas(); await atualizarEstado(); }
  if (ensinar) {
    const n = tela.naoEntendidas.find((x) => x.id === Number(ensinar));
    await api('POST', `/api/robo/nao-entendidas/${ensinar}/resolver`, {});
    const palavra = normalizarBusca(n.texto).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    abrirSubResposta('rapidas');
    desenharRapidas([...lerRapidas().map((r) => ({ ...r, palavras: [r.palavras].filter(Boolean) })), { palavras: [palavra], texto: '', chamar_pedro: false }]);
    $$('#form-rapidas [name=texto]').at(-1).focus();
    recado('Ajuste a palavra-chave, escreva a resposta e salve');
    await desenharNaoEntendidas();
    await atualizarEstado();
  }
});

// ---------- Resultados ----------
async function atualizarResultados() {
  const dias = tela.diasResultados ?? 30;
  $$('#periodo-resultados [data-dias]').forEach((b) => b.classList.toggle('ativo', Number(b.dataset.dias) === dias));
  const r = await api('GET', `/api/resultados/${dias}`);
  const pct = r.atendidas ? Math.round((r.so_robo / r.atendidas) * 100) : 0;
  const maxDia = Math.max(1, ...r.por_dia.map((d) => d.recebidas));
  const maxBike = Math.max(1, ...r.bikes_mais_oferecidas.map((b) => b.vezes));
  const diaCurto = (d) => d.split('-').reverse().slice(0, 2).join('/');
  $('#resultados').innerHTML = `
    <div class="resumo-crm">
      <div class="medida"><span class="numero">${r.conversas_novas}</span><span class="rotulo">conversas novas</span></div>
      <div class="medida"><span class="numero">${r.atendidas ? `${pct}%` : '–'}</span><span class="rotulo">resolvidas só pelo robô (${r.so_robo} de ${r.atendidas})</span></div>
      <div class="medida"><span class="numero">${r.chamaram_pedro}</span><span class="rotulo">vezes que chamou você</span></div>
      <div class="medida venda"><span class="numero">${reais(r.vendas.total_centavos)}</span><span class="rotulo">${r.vendas.quantidade} ${r.vendas.quantidade === 1 ? 'venda' : 'vendas'} no período</span></div>
    </div>
    <div class="grade-resultados">
      <section class="cartao painel-grafico" aria-labelledby="t-dias">
        <h3 class="titulo-sub" id="t-dias">Mensagens de clientes por dia</h3>
        <div class="barras" role="img" aria-label="Mensagens recebidas por dia, últimos ${r.por_dia.length} dias. Maior dia: ${maxDia === 1 && !r.por_dia.some((d) => d.recebidas) ? 0 : maxDia}.">
          ${r.por_dia.map((d) => `<div class="coluna-barra" title="${diaCurto(d.dia)}: ${d.recebidas} ${d.recebidas === 1 ? 'mensagem' : 'mensagens'}"><span class="valor-barra">${d.recebidas}</span><span class="barra-dia" style="height:${Math.round((d.recebidas / maxDia) * 100)}%"></span></div>`).join('')}
        </div>
        <div class="eixo-barras suave pequeno"><span>${diaCurto(r.por_dia[0].dia)}</span><span>hoje</span></div>
        <table class="escondido"><caption>Mensagens por dia</caption><tr><th>Dia</th><th>Mensagens</th></tr>${r.por_dia.map((d) => `<tr><td>${diaCurto(d.dia)}</td><td>${d.recebidas}</td></tr>`).join('')}</table>
      </section>
      <section class="cartao painel-grafico" aria-labelledby="t-bikes">
        <h3 class="titulo-sub" id="t-bikes">Bikes mais oferecidas</h3>
        ${r.bikes_mais_oferecidas.length ? `<ul class="ranking">${r.bikes_mais_oferecidas.map((b) => `<li><span class="nome">${esc(b.nome)}</span><span class="trilho"><span class="barra-h" style="width:${Math.round((b.vezes / maxBike) * 100)}%"></span></span><span class="n">${b.vezes}</span></li>`).join('')}</ul>` : '<p class="vazio pequeno">O robô ainda não ofereceu bikes.</p>'}
      </section>
      <section class="cartao painel-grafico" aria-labelledby="t-melhorar">
        <h3 class="titulo-sub" id="t-melhorar">Para o robô melhorar</h3>
        <ul class="lista-melhorar">
          <li><b>${r.nao_entendidas}</b> ${r.nao_entendidas === 1 ? 'mensagem que ele não entendeu' : 'mensagens que ele não entendeu'} <button type="button" class="botao pequeno" data-ir="naoentendidas">Ver e ensinar</button></li>
          <li><b>${r.perguntas_sem_resposta}</b> ${r.perguntas_sem_resposta === 1 ? 'pergunta' : 'perguntas'} sem resposta cadastrada <button type="button" class="botao pequeno" data-ir="info">Completar respostas</button></li>
          <li><b>${r.consultas}</b> ${r.consultas === 1 ? 'pedido foi' : 'pedidos foram'} para "A consultar" (bikes que você não tem cadastradas)</li>
        </ul>
      </section>
    </div>`;
}
$('#periodo-resultados').addEventListener('click', (e) => {
  const d = e.target.closest('[data-dias]')?.dataset.dias;
  if (d) { tela.diasResultados = Number(d); atualizarResultados(); }
});
$('#resultados').addEventListener('click', (e) => {
  const ir = e.target.closest('[data-ir]')?.dataset.ir;
  if (ir) { tela.subResposta = ir; trocarAba('respostas'); }
});

// ---------- Baixar dados ----------
function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nome; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const hojeArquivo = () => dataDaqui(0);
async function baixarPlanilha() {
  const clientes = await api('GET', '/api/clientes');
  const cel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = [['Nome', 'Telefone', 'Etapa', 'Procura', 'Próximo contato', 'Valor da venda', 'Anotações', 'Cliente desde']]
    .concat(clientes.map((c) => [c.nome, telefoneBonito(c.telefone), c.etapa, c.procura, c.proximo_contato ? c.proximo_contato.split('-').reverse().join('/') : '',
      Number.isInteger(c.valor_venda) ? centavosParaCampo(c.valor_venda) : '', c.anotacoes, hora(c.criado).split(',')[0]]));
  baixar(`clientes-${hojeArquivo()}.csv`, `﻿${linhas.map((l) => l.map(cel).join(';')).join('\r\n')}`, 'text/csv;charset=utf-8');
  recado('Planilha baixada (abre no Excel ou Google Planilhas)');
}
$('#baixar-planilha').addEventListener('click', () => baixarPlanilha().catch((e) => avisar(e.message)));
$('#baixar-planilha-2').addEventListener('click', () => baixarPlanilha().catch((e) => avisar(e.message)));
$('#baixar-copia').addEventListener('click', async () => {
  try {
    const dados = await api('GET', '/api/backup');
    baixar(`copia-loja-${hojeArquivo()}.json`, JSON.stringify(dados), 'application/json');
    recado('Cópia de segurança baixada');
  } catch (err) { avisar(err.message); }
});

// ---------- Atualização automática ----------
setInterval(async () => {
  if ($('#app').hidden || document.hidden) return;
  try {
    await atualizarEstado();
    await atualizarSimulador();
    if (tela.aba === 'conversas') await atualizarConversas();
  } catch { /* tenta de novo no próximo ciclo */ }
}, 2000);

// ---------- Início ----------
(async () => {
  const r = await chamar('GET', '/api/sessao');
  if (r.json?.logado) entrar(); else mostrarLogin();
})();
