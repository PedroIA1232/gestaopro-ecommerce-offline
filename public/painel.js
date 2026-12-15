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
  if (document.activeElement !== $('#robo-inicio')) $('#robo-inicio').value = robo.inicio || '18:00';
  if (document.activeElement !== $('#robo-fim')) $('#robo-fim').value = robo.fim || '08:00';
  const st = $('#robo-status');
  st.textContent = ligadoAgora ? 'respondendo agora' : 'parado agora';
  st.classList.toggle('parado', !ligadoAgora);
  $('#robo-lampada').classList.toggle('acesa', ligadoAgora);
}
$$('#controle-robo [data-modo]').forEach((b) => b.addEventListener('click', async () => {
  try {
    await api('POST', '/api/robo', { modo: b.dataset.modo, inicio: $('#robo-inicio').value, fim: $('#robo-fim').value });
    await atualizarEstado();
  } catch (e) { avisar(e.message); }
}));
['#robo-inicio', '#robo-fim'].forEach((s) => $(s).addEventListener('change', async () => {
  try {
    await api('POST', '/api/robo', { modo: 'horario', inicio: $('#robo-inicio').value, fim: $('#robo-fim').value });
    await atualizarEstado();
  } catch (e) { avisar(e.message); }
}));

async function atualizarEstado() {
  const [estado, alertas] = await Promise.all([api('GET', '/api/estado'), api('GET', '/api/alertas')]);
  tela.estado = estado;
  $('#nome-loja').textContent = estado.nome_loja || 'Painel da loja';
  document.title = estado.nome_loja ? `Painel · ${estado.nome_loja}` : 'Painel da loja';
  desenharRobo(estado.robo, estado.robo_ligado_agora);
  const pendentes = estado.aguardando + estado.a_consultar;
  $('#cont-conversas').hidden = !pendentes;
  $('#cont-conversas').textContent = pendentes;

  const avisos = [];
  if (estado.whatsapp !== 'conectado') {
    avisos.push(`<div class="aviso info"><span class="texto">${estado.leitor === 'ia' ? 'Robô lendo com IA.' : 'Robô lendo por palavras-chave (IA desligada).'} WhatsApp ainda não conectado. Para testar, use o <b>Simulador</b> na aba Conversas.</span></div>`);
  }
  for (const a of alertas.slice(0, 4)) {
    avisos.push(`<div class="aviso ${a.tipo === 'falha_ia' || a.tipo === 'chamar' ? 'urgente' : ''}" data-alerta="${a.id}"><span class="texto">${esc(a.texto)}</span>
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
  await atualizarEstado();
});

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
}

async function atualizarTudo() {
  try {
    await atualizarEstado();
    await atualizarAba();
  } catch (e) { console.warn(e.message); }
}

// ---------- Conversas ----------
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
    <li class="cartao item-conversa ${c.id === tela.conversaId ? 'selecionada' : ''}" data-conversa="${c.id}" tabindex="0">
      <span class="nome">${esc(c.nome || telefoneBonito(c.telefone))}</span><span class="hora">${hora(c.ultima?.criado)}</span>
      <span class="previa">${c.ultima ? `${c.ultima.autor === 'robo' ? 'Robô: ' : c.ultima.autor === 'pedro' ? 'Você: ' : ''}${esc(c.ultima.texto)}` : ''}</span>
      <span class="selos">${seloConversa(c)}</span>
    </li>`).join('') : `<li class="vazio">${busca ? 'Nenhuma conversa com esse nome ou telefone.' : 'Nenhuma conversa ainda. Abra o Simulador e mande um "oi".'}</li>`;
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

function bolha(m, { simulador = false } = {}) {
  const autor = m.autor === 'robo' ? 'Robô' : m.autor === 'pedro' ? 'Você (Pedro)' : '';
  const fotos = (m.fotos ?? []).map((f) => `<img src="${esc(f)}" alt="" loading="lazy">`).join('');
  const texto = `<div class="texto">${m.tipo === 'audio' ? '<i>Áudio recebido</i>' : negrito(m.texto)}</div>`;
  return `<div class="bolha ${m.direcao} ${m.autor}">${autor && !simulador ? `<span class="autor">${autor}</span>` : ''}${fotos}${texto}<div class="rodape">${hora(m.criado)}</div></div>`;
}

async function desenharConversa(id) {
  let c;
  try { c = await api('GET', `/api/conversas/${id}`); } catch { tela.conversaId = null; $('#conversas').classList.remove('aberta'); return; }
  const assinatura = JSON.stringify([c.mensagens.length, c.robo_ativo, c.aguardando_pedro, c.consulta?.id, c.pendente, c.cliente?.etapa]);
  if (assinatura === tela.assinaturaConversa) return;
  const rascunho = $('#resposta-pedro')?.value ?? '';
  const estavaDigitando = document.activeElement === $('#resposta-pedro');
  tela.assinaturaConversa = assinatura;
  const caixa = $('#conversa-aberta');
  caixa.innerHTML = `
    <div class="conv-topo">
      <button class="botao fantasma pequeno voltar" id="voltar-lista" aria-label="Voltar para a lista">Voltar</button>
      <div class="quem"><b>${esc(c.cliente?.nome || 'Sem nome')}</b><span class="suave pequeno">${esc(telefoneBonito(c.cliente?.telefone))} · ${esc(c.cliente?.etapa)}${c.cliente?.procura ? ` · procura: ${esc(c.cliente.procura)}` : ''}</span></div>
      <label class="interruptor" title="Liga ou desliga o robô só nesta conversa">Robô aqui <input type="checkbox" id="robo-conversa" ${c.robo_ativo ? 'checked' : ''}></label>
    </div>
    ${c.aguardando_pedro ? '<div class="faixa laranja">Esta conversa está esperando você responder.</div>' : ''}
    ${!c.robo_ativo && !c.aguardando_pedro ? '<div class="faixa">Robô calado nesta conversa. Ligue em "Robô aqui" para ele voltar.</div>' : ''}
    ${c.consulta ? `<div class="faixa azul"><span>A consultar: <b>${esc(c.consulta.pedido)}</b></span><button class="botao pequeno primario" data-consulta-conv="${c.consulta.id}">Lançar e enviar</button></div>` : ''}
    <div class="mensagens" id="mensagens">${c.mensagens.map((m) => bolha(m)).join('') || '<div class="vazio">Sem mensagens.</div>'}</div>
    <form class="responder" id="form-responder">
      <textarea id="resposta-pedro" placeholder="Responder como Pedro…" title="Sai pelo número da loja" rows="1"></textarea>
      <button class="botao primario" type="submit">Enviar</button>
    </form>`;
  $('#resposta-pedro').value = rascunho;
  if (estavaDigitando) $('#resposta-pedro').focus();
  const lista = $('#mensagens');
  lista.scrollTop = lista.scrollHeight;
  $('#voltar-lista').addEventListener('click', () => { tela.conversaId = null; $('#conversas').classList.remove('aberta'); atualizarConversas(); });
  $('#robo-conversa').addEventListener('change', async (e) => {
    await api('POST', `/api/conversas/${id}/robo`, { ativo: e.target.checked });
    tela.assinaturaConversa = '';
    await atualizarConversas();
    await atualizarEstado();
  });
  $('[data-consulta-conv]', caixa)?.addEventListener('click', (e) => abrirConsulta(Number(e.target.dataset.consultaConv)));
  $('#form-responder').addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = $('#resposta-pedro').value.trim();
    if (!texto) return;
    try {
      await api('POST', `/api/conversas/${id}/responder`, { texto });
      $('#resposta-pedro').value = '';
      tela.assinaturaConversa = '';
      await atualizarConversas();
      await atualizarEstado();
    } catch (err) { avisar(err.message); }
  });
}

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
      ${c.conversa_id ? '<button type="button" class="botao" id="ver-conversa">Abrir conversa</button>' : ''}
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
}

// ---------- Respostas ----------
async function carregarRespostas() {
  const r = await api('GET', '/api/respostas');
  const form = $('#form-respostas');
  for (const k of ['nome_loja', 'entrega', 'garantia', 'endereco', 'pagamento', 'horario']) form[k].value = r[k] ?? '';
  form.marcas_consulta.value = (r.marcas_consulta ?? []).join(', ');
}
$('#form-respostas').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const dados = Object.fromEntries(['nome_loja', 'entrega', 'garantia', 'endereco', 'pagamento', 'horario', 'marcas_consulta'].map((k) => [k, form[k].value]));
  try {
    await api('POST', '/api/respostas', dados);
    $('#ok-respostas').textContent = 'Respostas salvas';
    setTimeout(() => { $('#ok-respostas').textContent = ''; }, 2500);
    await atualizarEstado();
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
