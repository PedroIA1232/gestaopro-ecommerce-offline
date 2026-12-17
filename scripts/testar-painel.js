// Teste de ponta a ponta do painel num navegador de verdade (Playwright + Chromium).
// Sobe um servidor separado, com banco temporário, e usa o painel como o Pedro usaria.
// Uso: npm run test:painel   (pasta das fotos de tela: PASTA_FOTOS=... ; padrão: ./dist/telas)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { iniciarServidor } from '../src/server.js';
import { carregarExemplos } from '../src/app/exemplos.js';
import QRCode from 'qrcode';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const pastaDados = fs.mkdtempSync(path.join(os.tmpdir(), 'painel-teste-'));
const pastaFotos = path.resolve(process.env.PASTA_FOTOS || 'dist/telas');
fs.mkdirSync(pastaFotos, { recursive: true });
const SENHA = 'senha-do-teste';
const { servidor, loja, whatsapp, porta } = await iniciarServidor({
  PAINEL_SENHA: SENHA, PORTA: '0', HOST: '127.0.0.1', ESPERA_SEGUNDOS: '2', PASTA_DADOS: pastaDados,
});
carregarExemplos(loja);
const base = `http://127.0.0.1:${servidor.address().port || porta}`;

// Microfone de mentira: o teste grava um áudio de verdade pelo navegador.
const navegador = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
let falhas = 0;
const passo = async (nome, fn) => {
  try { await fn(); console.log(`ok  - ${nome}`); } catch (e) { falhas += 1; console.log(`FALHOU - ${nome}\n      ${e.message.split('\n').slice(0, 12).join('\n      ')}`); }
};

async function semRolagemLateral(pagina, largura) {
  const w = await pagina.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(w <= largura, `página mais larga que a tela: ${w}px > ${largura}px`);
}

async function rodar(largura, altura, rotulo) {
  const contexto = await navegador.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 2, locale: 'pt-BR', acceptDownloads: true });
  const p = await contexto.newPage();
  const errosJs = [];
  p.on('pageerror', (e) => errosJs.push(e.message));
  const foto = (nome) => p.screenshot({ path: path.join(pastaFotos, `${rotulo}-${nome}.png`) });
  const telefone = `55119${largura}0001`;
  const telefone2 = `55119${largura}0002`;
  const ana = `Ana ${rotulo}`;
  const bruno = `Bruno ${rotulo}`;

  await p.goto(base);
  await passo(`[${rotulo}] senha errada não entra`, async () => {
    await p.fill('#form-login [name=senha]', 'errada');
    await p.click('#form-login button[type=submit]');
    await p.waitForSelector('#erro-login:has-text("Senha incorreta")');
  });
  await passo(`[${rotulo}] senha certa entra`, async () => {
    await p.fill('#form-login [name=senha]', SENHA);
    await p.click('#form-login button[type=submit]');
    await p.waitForSelector('#app:not([hidden])');
    await p.waitForSelector('#robo-status:has-text("respondendo agora")', { state: 'attached' }); // no celular fica escondido quando está tudo bem
  });

  await passo(`[${rotulo}] aba Bikes mostra as bikes de exemplo`, async () => {
    await p.click('.abas [data-aba=bikes]');
    await p.waitForSelector('.cartao-bike');
    assert.equal(await p.locator('.cartao-bike').count(), loja.listarBikes().length);
    assert.ok(loja.listarBikes().length >= 12);
    await semRolagemLateral(p, largura);
    await foto('bikes');
  });

  if (rotulo === 'notebook') {
    await passo(`[${rotulo}] cadastro recusa parcelado menor que à vista`, async () => {
      await p.click('#nova-bike');
      await p.fill('#form-bike [name=marca]', 'Teste');
      await p.fill('#form-bike [name=modelo]', 'Errada');
      await p.fill('#form-bike [name=preco_vista]', '2.000,00');
      await p.fill('#form-bike [name=parcelas]', '10');
      await p.fill('#form-bike [name=parcela_valor]', '150,00');
      await p.waitForSelector('#total-parcelado.ruim');
      await foto('bike-recusada');
      await p.click('#form-bike button[type=submit]');
      await p.waitForSelector('#erro-bike:has-text("parcelado")');
      await p.fill('#form-bike [name=parcela_valor]', '210,00');
      await p.click('#form-bike button[type=submit]');
      await p.waitForSelector('#modal:not([open])', { state: 'attached' });
      await p.waitForSelector('.cartao-bike:has-text("Teste Errada")');
    });
  }

  if (rotulo === 'notebook') {
    await passo(`[${rotulo}] seminova marcada como vendida (com confirmação na tela)`, async () => {
      await p.click('.cartao-bike:has-text("seminova") [data-vendida]');
      await p.waitForSelector('#confirmar[open]');
      await p.click('#confirmar-sim');
      await p.waitForSelector('.cartao-bike:has-text("Pro 29 (seminova)") .selo:has-text("vendida")');
    });
  }

  await passo(`[${rotulo}] simulador: 3 mensagens seguidas, 1 resposta com bikes do cadastro`, async () => {
    await p.click('.abas [data-aba=conversas]');
    await p.click('#abrir-simulador');
    await p.fill('#sim-nome', ana);
    await p.fill('#sim-telefone', telefone);
    for (const t of ['oi', 'quero bike pra trilha', 'tenho 1,70, até 3 mil']) {
      await p.fill('#sim-texto', t);
      await p.press('#sim-texto', 'Enter');
      await p.waitForSelector(`#sim-mensagens .bolha:has-text("${t}")`);
    }
    await p.waitForSelector('#sim-mensagens .bolha.saida:has-text("Trilhar Pro 29")', { timeout: 15000 });
    await p.waitForTimeout(2500);
    const conv = loja.listarConversas().find((c) => c.telefone === telefone);
    const msgs = loja.obterConversa(conv.id).mensagens.filter((m) => m.autor === 'robo');
    assert.equal(new Set(msgs.map((m) => m.lote)).size, 1, 'mais de uma resposta');
    const texto = await p.textContent('#sim-mensagens');
    assert.match(texto, /assistente virtual/);
    assert.match(texto, /R\$ 2\.799,00/);
    assert.match(texto, /12x de R\$ 249,90/);
    await foto('simulador-oferta');
  });

  await passo(`[${rotulo}] mensagem repetida não é processada de novo`, async () => {
    const antes = await p.locator('#sim-mensagens .bolha').count();
    await p.click('#sim-repetir');
    await p.waitForSelector('#sim-mensagens .aviso:has-text("repetida")');
    await p.waitForTimeout(3000);
    assert.equal(await p.locator('#sim-mensagens .bolha').count(), antes);
  });

  await passo(`[${rotulo}] "vou levar" chama o Pedro e aparece aviso`, async () => {
    await p.fill('#sim-texto', 'vou levar a Pro 29');
    await p.press('#sim-texto', 'Enter');
    await p.waitForSelector('#sim-mensagens .bolha.saida:has-text("chamar o Pedro")', { timeout: 15000 });
    await p.click('#fechar-simulador');
    await p.waitForSelector(`.aviso:has-text("${ana} quer fechar")`, { timeout: 6000 });
    await foto('aviso-fechar');
  });

  await passo(`[${rotulo}] Pedro responde pelo painel e o robô se cala`, async () => {
    await p.click(`.aviso:has-text("${ana} quer fechar") [data-abrir-conversa]`);
    await p.waitForSelector('#conversa-aberta .faixa:has-text("esperando você")');
    await p.fill('#resposta-pedro', 'Oi Ana! Aqui é o Pedro, vamos fechar?');
    await p.click('#form-responder button[type=submit]');
    await p.waitForSelector('#mensagens .bolha.pedro:has-text("vamos fechar")');
    assert.equal(await p.isChecked('#robo-conversa'), false);
    await semRolagemLateral(p, largura);
    await foto('conversa');
  });

  await passo(`[${rotulo}] Pedro manda bike do cadastro e usa texto pronto`, async () => {
    await p.click('#mandar-bike');
    await p.waitForSelector('#lista-mandar li[data-busca]');
    await p.fill('#busca-mandar', 'alpha');
    await p.locator('#lista-mandar li:not([hidden]) [data-mandar]').first().click();
    await p.waitForSelector('#mensagens .bolha.pedro:has-text("Alpha 29")');
    await p.waitForSelector('#mensagens .bolha.pedro:has-text("R$ 1.899,00")');
    await p.selectOption('#texto-pronto', { index: 1 }).catch(async () => { await p.focus('#texto-pronto'); await p.waitForTimeout(300); await p.selectOption('#texto-pronto', { index: 1 }); });
    assert.notEqual(await p.inputValue('#resposta-pedro'), '', 'texto pronto entrou no campo');
    await p.fill('#resposta-pedro', '');
    await semRolagemLateral(p, largura);
    await foto('mandar-bike');
  });

  await passo(`[${rotulo}] anexa documento e foto, grava áudio e o áudio toca no painel`, async () => {
    await p.setInputFiles('#arquivo-anexo', { name: 'orcamento.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') });
    await p.waitForSelector('#anexo-pendente:has-text("orcamento.pdf"):has-text("KB")');
    await p.fill('#resposta-pedro', 'segue o orçamento');
    await p.click('#form-responder button[type=submit]');
    await p.waitForSelector('#mensagens .bolha.pedro .arquivo:has-text("orcamento.pdf")');
    await p.waitForSelector('#mensagens .bolha.pedro:has-text("segue o orçamento")');
    assert.ok(await p.isHidden('#anexo-pendente'));
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await p.setInputFiles('#arquivo-anexo', { name: 'quadro.png', mimeType: 'image/png', buffer: png });
    await p.waitForSelector('#anexo-pendente img');
    await p.click('#form-responder button[type=submit]');
    await p.waitForSelector('#mensagens .bolha.pedro img[alt*="quadro.png"]');
    // Grava 2 segundos com o microfone de mentira e envia.
    await p.click('#gravar');
    await p.waitForSelector('#gravando:not([hidden])');
    await p.waitForTimeout(2000);
    await p.click('#parar-gravacao');
    await p.waitForSelector('#mensagens .bolha.pedro audio', { timeout: 15000 });
    const conv = loja.listarConversas().find((c) => c.nome === ana);
    const audio = loja.obterConversa(conv.id).mensagens.at(-1).anexo;
    assert.deepEqual([audio.tipo, audio.mime, audio.voz], ['audio', 'audio/ogg', true]);
    const resp = await p.evaluate(async (url) => { const r = await fetch(url); return [r.status, r.headers.get('content-type')]; }, audio.url);
    assert.deepEqual(resp, [200, 'audio/ogg']);
    const duracao = await p.evaluate(() => new Promise((ok) => {
      const a = [...document.querySelectorAll('#mensagens .bolha.pedro audio')].at(-1);
      if (a.readyState >= 1) ok(a.duration); else { a.addEventListener('loadedmetadata', () => ok(a.duration)); a.load(); }
    }));
    assert.ok(duracao > 0.5, `áudio sem duração (${duracao})`);
    await semRolagemLateral(p, largura);
    await foto('anexos');
  });

  await passo(`[${rotulo}] Nova conversa: Pedro chama um número que ainda não escreveu`, async () => {
    const [estadoReal, enviarReal] = [whatsapp.estado, whatsapp.enviar];
    const saiu = [];
    whatsapp.estado = () => ({ estado: 'conectado', qr: null, numero: '5511900001111' });
    whatsapp.enviar = async (tel, m) => { saiu.push([tel, m.texto, m.autor]); };
    try {
      if (rotulo === 'celular') await p.click('#voltar-lista');
      await p.click('#nova-conversa');
      await p.fill('#form-nova [name=telefone]', `(11) 9${largura}-0008`);
      await p.fill('#form-nova [name=nome]', `Carla ${rotulo}`);
      await p.fill('#form-nova [name=texto]', 'Oi Carla, chegou a bike que você pediu!');
      await foto('nova-conversa');
      await p.click('#form-nova button[type=submit]');
      await p.waitForSelector(`#conversa-aberta .quem:has-text("Carla ${rotulo}")`);
      await p.waitForSelector('#mensagens .bolha.pedro:has-text("chegou a bike")');
      assert.deepEqual(saiu, [[`55119${largura}0008`, 'Oi Carla, chegou a bike que você pediu!', 'pedro']]);
      assert.equal(await p.isChecked('#robo-conversa'), false);
    } finally {
      whatsapp.estado = estadoReal;
      whatsapp.enviar = enviarReal;
    }
  });

  await passo(`[${rotulo}] marca sob consulta vai para a fila e o Pedro envia`, async () => {
    if (rotulo === 'celular') await p.click('#voltar-lista');
    await p.click('#abrir-simulador');
    await p.click('#sim-novo');
    await p.fill('#sim-nome', bruno);
    await p.fill('#sim-telefone', telefone2);
    await p.fill('#sim-texto', 'vocês têm Scott aro 29? tenho 1,80 e até 6 mil');
    await p.press('#sim-texto', 'Enter');
    await p.waitForSelector('#sim-mensagens .bolha.saida:has-text("Pedro vai consultar")', { timeout: 15000 });
    await p.click('#fechar-simulador');
    await p.waitForSelector(`#fila-consultar .item-fila:has-text("${bruno}")`, { timeout: 6000 });
    await foto('fila-consultar');
    await p.click(`#fila-consultar .item-fila:has-text("${bruno}") [data-consulta]`);
    await p.waitForSelector('#form-bike .pedido:has-text("Scott")');
    assert.equal(await p.inputValue('#form-bike [name=marca]'), 'Scott');
    await p.fill('#form-bike [name=modelo]', 'Scale 970');
    await p.selectOption('#form-bike [name=tamanho]', 'G');
    await p.fill('#form-bike [name=marchas]', '12');
    await p.fill('#form-bike [name=preco_vista]', '5.490,00');
    await p.fill('#form-bike [name=parcelas]', '10');
    await p.fill('#form-bike [name=parcela_valor]', '589,00');
    await foto('lancar-consulta');
    await p.click('#form-bike button[type=submit]');
    await p.waitForSelector('#modal:not([open])', { state: 'attached' });
    await p.waitForFunction(() => !document.querySelector('#fila-consultar .item-fila'));
    const conv = loja.listarConversas().find((c) => c.telefone === telefone2);
    const ultimas = loja.obterConversa(conv.id).mensagens.map((m) => m.texto).join('\n');
    assert.match(ultimas, /Scott Scale 970/);
    assert.match(ultimas, /R\$ 5\.490,00/);
  });

  await passo(`[${rotulo}] CRM mostra os clientes e muda etapa`, async () => {
    await p.click('.abas [data-aba=clientes]');
    await p.waitForSelector(`.cartao-cliente:has-text("${ana}")`);
    if (rotulo === 'celular') {
      await p.click('#filtro-etapas [data-etapa="Todos"]');
    }
    await foto('clientes');
    await p.click(`.cartao-cliente:has-text("${ana}")`);
    await p.selectOption('#form-cliente [name=etapa]', 'Negociando');
    await p.fill('#form-cliente [name=anotacoes]', 'Vem buscar sábado.');
    await p.click('#form-cliente button[type=submit]');
    await p.waitForSelector(`[data-coluna="Negociando"] .cartao-cliente:has-text("${ana}")`);
    await semRolagemLateral(p, largura);
  });

  await passo(`[${rotulo}] CRM: cadastrar cliente na mão, com retorno para hoje`, async () => {
    const carla = `Carla ${rotulo}`;
    await p.click('#novo-cliente');
    await p.fill('#form-cliente [name=nome]', carla);
    await p.fill('#form-cliente [name=telefone]', `(11) 9${largura}-7777`);
    await p.fill('#form-cliente [name=procura]', 'Speed aro 700, até R$ 4.000');
    await p.click('#form-cliente [data-dias="1"]');
    assert.notEqual(await p.inputValue('#form-cliente [name=proximo_contato]'), '');
    await p.click('#form-cliente button[type=submit]');
    await p.waitForSelector(`.cartao-cliente:has-text("${carla}")`);
    // telefone repetido é recusado
    await p.click('#novo-cliente');
    await p.fill('#form-cliente [name=nome]', 'Repetida');
    await p.fill('#form-cliente [name=telefone]', `11 9${largura}7777`);
    await p.click('#form-cliente button[type=submit]');
    await p.waitForSelector('#erro-cliente:has-text("já está cadastrado")');
    await p.click('#form-cliente [data-fechar]');
    // retorno para hoje aparece no resumo
    await p.click(`.cartao-cliente:has-text("${carla}")`);
    await p.evaluate(() => { document.querySelector('#form-cliente [name=proximo_contato]').value = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); });
    await p.click('#form-cliente button[type=submit]');
    await p.waitForSelector(`.cartao-cliente:has-text("${carla}") .sinal.hoje`);
    await p.click('#resumo-crm [data-rapido="retornar"]');
    await p.waitForSelector('#resumo-crm [data-rapido="retornar"].ativo');
    const visiveis = await p.locator('#kanban .cartao-cliente').count();
    assert.ok(visiveis >= 1 && visiveis < loja.listarClientes().length, 'filtro esconde quem não tem retorno');
    assert.equal(await p.locator('#kanban .cartao-cliente:not(:has(.sinal.hoje)):not(:has(.sinal.atrasado))').count(), 0, 'filtro "retornar hoje" só mostra quem tem retorno');
    await p.waitForSelector(`#kanban .cartao-cliente:has-text("${carla}")`);
    await foto('crm-retornar');
    await p.click('#resumo-crm [data-rapido="retornar"]');
  });

  await passo(`[${rotulo}] CRM: busca por nome e por telefone`, async () => {
    await p.fill('#busca-clientes', bruno.toLowerCase());
    await p.waitForFunction(() => document.querySelectorAll('#kanban .cartao-cliente').length === 1);
    await p.fill('#busca-clientes', telefone2.slice(-6));
    await p.waitForSelector(`#kanban .cartao-cliente:has-text("${bruno}")`);
    assert.equal(await p.locator('#kanban .cartao-cliente').count(), 1);
    await p.fill('#busca-clientes', '');
  });

  if (rotulo === 'notebook') {
    await passo(`[${rotulo}] CRM: arrastar para Vendido pede o valor e soma no mês`, async () => {
      await p.dragAndDrop(`.cartao-cliente:has-text("${ana}")`, '[data-coluna="Vendido"]');
      await p.waitForSelector('#form-cliente [name=valor_venda]:focus');
      await p.fill('#form-cliente [name=valor_venda]', '1.899,00');
      await p.click('#form-cliente button[type=submit]');
      await p.waitForSelector(`[data-coluna="Vendido"] .cartao-cliente:has-text("${ana}") .valor:has-text("R$ 1.899,00")`);
      await p.waitForSelector('#resumo-crm .venda:has-text("R$ 1.899,00")');
      await foto('crm-vendido');
    });

    await passo(`[${rotulo}] Bikes: duplicar em outro tamanho`, async () => {
      await p.click('.abas [data-aba=bikes]');
      const antes = loja.listarBikes().length;
      await p.locator('.cartao-bike:has-text("Alpha 29") [data-duplicar]').first().click();
      await p.waitForSelector('#form-bike');
      assert.equal(await p.inputValue('#form-bike [name=modelo]'), 'Alpha 29');
      await p.selectOption('#form-bike [name=tamanho]', 'G');
      await p.click('#form-bike button[type=submit]');
      await p.waitForSelector('#modal:not([open])', { state: 'attached' });
      assert.equal(loja.listarBikes().length, antes + 1);
      await p.click('.abas [data-aba=clientes]');
    });
  }

  await passo(`[${rotulo}] Conversas: busca filtra a lista`, async () => {
    await p.click('.abas [data-aba=conversas]');
    if (await p.isVisible('#voltar-lista')) await p.click('#voltar-lista');
    await p.fill('#busca-conversas', bruno);
    await p.waitForFunction(() => document.querySelectorAll('#lista-conversas [data-conversa]').length === 1);
    await p.fill('#busca-conversas', 'ninguem-com-esse-nome');
    await p.waitForSelector('#lista-conversas .vazio:has-text("Nenhuma conversa")');
    await p.fill('#busca-conversas', '');
    await p.click('.abas [data-aba=clientes]');
  });

  await passo(`[${rotulo}] Respostas salvam e o robô usa`, async () => {
    await p.click('.abas [data-aba=respostas]');
    await p.waitForFunction(() => document.querySelector('#form-respostas [name=nome_loja]').value !== '');
    await p.fill('#form-respostas [name=garantia]', 'Garantia de 1 ano no quadro.');
    await p.click('#form-respostas button[type=submit]');
    await p.waitForSelector('#ok-respostas:has-text("salvas")');
    assert.equal(loja.config().respostas.garantia, 'Garantia de 1 ano no quadro.');
    await semRolagemLateral(p, largura);
    await foto('respostas');
  });

  await passo(`[${rotulo}] Frases: troca a apresentação e o teste mostra a frase nova`, async () => {
    await p.click('#sub-respostas [data-sub-aba=frases]');
    await p.fill('#form-frases [name=saudacao]', `Fala, aqui é o robô da {loja} (${rotulo}).`);
    await p.click('#form-frases button[type=submit]');
    await p.waitForSelector('#ok-frases:has-text("salvas")');
    await p.fill('#texto-testar', 'oi');
    await p.click('#form-testar button[type=submit]');
    await p.waitForSelector(`#resultado-teste .bolha:has-text("Fala, aqui é o robô da")`);
    await semRolagemLateral(p, largura);
    await foto('frases');
    // apagar o campo volta para a frase padrão
    await p.fill('#form-frases [name=saudacao]', '');
    await p.click('#form-frases button[type=submit]');
    await p.waitForFunction(() => document.querySelector('#ok-frases')?.textContent.includes('salvas'));
    assert.equal(loja.config().frases.saudacao, undefined);
  });

  await passo(`[${rotulo}] Palavras-chave: "bora fechar" passa a chamar o Pedro`, async () => {
    await p.click('#sub-respostas [data-sub-aba=palavras]');
    // o grupo "Chamam você" começa fechado: abre e digita a palavra, Enter salva na hora
    await p.click('#form-palavras details:has(input[data-cat=fechar]) > summary');
    await p.fill('#form-palavras input[data-cat=fechar]', 'bora fechar, manda o pix');
    await p.press('#form-palavras input[data-cat=fechar]', 'Enter');
    await p.waitForSelector('#ok-palavras:has-text("salvas")');
    await p.waitForSelector('#form-palavras .linha-palavra[data-cat=fechar] .tag:has-text("manda o pix")');
    assert.deepEqual(loja.config().palavras.fechar, ['bora fechar', 'manda o pix']);
    // continua aberto depois de salvar
    assert.ok(await p.isVisible('#form-palavras input[data-cat=fechar]'));
    await semRolagemLateral(p, largura);
    await foto('palavras');
    // ordem trocada e plural também batem
    await p.fill('#texto-testar', 'me manda os pix que eu pago');
    await p.click('#form-testar button[type=submit]');
    await p.waitForSelector('#resultado-teste .acao-teste.chama');
    await p.waitForSelector('#resultado-teste .bateu:has-text("manda o pix")');
    // tirar uma etiqueta
    await p.click('#form-palavras [data-tirar=fechar][data-i="1"]');
    await p.waitForFunction(() => !document.querySelector('#form-palavras .linha-palavra[data-cat=fechar] .tag:nth-of-type(2)'));
    assert.deepEqual(loja.config().palavras.fechar, ['bora fechar']);
  });

  await passo(`[${rotulo}] Respostas rápidas: capacete responde o texto do Pedro`, async () => {
    await p.click('#sub-respostas [data-sub-aba=rapidas]');
    if (!(await p.isVisible('#form-rapidas [data-item="0"]'))) await p.click('#nova-rapida');
    await p.fill('#form-rapidas [data-item="0"] [name=palavras]', 'capacete, capacetes');
    await p.fill('#form-rapidas [data-item="0"] [name=texto]', 'Temos capacetes a partir de R$ 89,90.');
    await p.click('#form-rapidas button[type=submit]');
    await p.waitForSelector('#ok-rapidas:has-text("salvas")');
    await p.fill('#texto-testar', 'vende capacete?');
    await p.click('#form-testar button[type=submit]');
    await p.waitForSelector('#resultado-teste .bolha:has-text("a partir de R$ 89,90")');
    await foto('rapidas');
  });

  await passo(`[${rotulo}] Menu: liga, cliente diz "oi" e escolhe "2" no simulador`, async () => {
    await p.click('#sub-respostas [data-sub-aba=menu]');
    await p.check('#form-menu [name=ativo]');
    await p.waitForSelector('#previa-menu:has-text("1")');
    await p.click('#form-menu button[type=submit]');
    await p.waitForSelector('#ok-menu:has-text("salvo")');
    assert.equal(loja.config().menu.ativo, true);
    await p.fill('#texto-testar', 'oi');
    await p.click('#form-testar button[type=submit]');
    await p.waitForSelector('#resultado-teste .bolha:has-text("Responda com o número")');
    await semRolagemLateral(p, largura);
    await foto('menu');
    // desliga de novo para não mudar os próximos passos
    await p.uncheck('#form-menu [name=ativo]');
    await p.click('#form-menu button[type=submit]');
    await p.waitForSelector('#ok-menu:has-text("salvo")');
    assert.equal(loja.config().menu.ativo, false);
    await p.click('#sub-respostas [data-sub-aba=info]');
  });

  await passo(`[${rotulo}] não entendidas: aparece, e "Ensinar" abre resposta rápida`, async () => {
    const tel = `55119${largura}0009`;
    const peca = largura > 600 ? 'bagageiro' : 'paralama';
    loja.receberMensagem({ telefone: tel, nome: `Zé ${rotulo}`, texto: 'oi', ext_id: `ze-${rotulo}-1` });
    await new Promise((r) => setTimeout(r, 2600));
    await loja.processarPendentes();
    loja.receberMensagem({ telefone: tel, nome: `Zé ${rotulo}`, texto: `tem ${peca}`, ext_id: `ze-${rotulo}-2` });
    await new Promise((r) => setTimeout(r, 2600));
    await loja.processarPendentes();
    await p.click('.abas [data-aba=conversas]');
    await p.click('.abas [data-aba=respostas]');
    await p.click('#sub-respostas [data-sub-aba=naoentendidas]');
    await p.waitForSelector(`#nao-entendidas li:has-text("tem ${peca}")`);
    await foto('nao-entendidas');
    await p.click(`#nao-entendidas li:has-text("tem ${peca}") [data-ensinar]`);
    await p.waitForSelector('#form-rapidas:not([hidden])');
    assert.equal(await p.locator('#form-rapidas [name=palavras]').last().inputValue(), `tem ${peca}`);
    await p.fill('#form-rapidas [name=palavras] >> nth=-1', peca);
    await p.fill('#form-rapidas [name=texto] >> nth=-1', `Instalamos ${peca}, a partir de R$ 70,00.`);
    await p.click('#form-rapidas button[type=submit]');
    await p.waitForSelector('#ok-rapidas:has-text("salvas")');
    assert.ok(loja.config().rapidas.some((r) => r.palavras.includes(peca)));
    assert.equal(loja.listarNaoEntendidas().filter((n) => n.texto === `tem ${peca}`).length, 0);
    await p.click('#sub-respostas [data-sub-aba=info]');
  });

  await passo(`[${rotulo}] Resultados mostram números e gráfico; planilha e cópia baixam`, async () => {
    await p.click('.abas [data-aba=resultados]');
    await p.waitForSelector('#resultados .resumo-crm');
    assert.ok(await p.locator('#resultados .coluna-barra').count() >= 7);
    await p.waitForSelector('#resultados .ranking li');
    await p.click('#periodo-resultados [data-dias="7"]');
    await p.waitForFunction(() => document.querySelectorAll('#resultados .coluna-barra').length === 7);
    await semRolagemLateral(p, largura);
    await foto('resultados');
    await p.click('.abas [data-aba=respostas]');
    await p.click('#sub-respostas [data-sub-aba=dados]');
    const [planilha] = await Promise.all([p.waitForEvent('download'), p.click('#baixar-planilha-2')]);
    const csv = fs.readFileSync(await planilha.path(), 'utf8');
    assert.match(csv, /"Nome";"Telefone";"Etapa"/);
    assert.match(csv, new RegExp(ana));
    const [copia] = await Promise.all([p.waitForEvent('download'), p.click('#baixar-copia')]);
    const dados = JSON.parse(fs.readFileSync(await copia.path(), 'utf8'));
    assert.ok(dados.tabelas.bikes.length >= 12);
  });

  await passo(`[${rotulo}] WhatsApp: aviso do chip, QR Code, conectado e modo teste`, async () => {
    const estadoReal = whatsapp.estado;
    try {
      await p.click('#botao-whats');
      await p.waitForSelector('#whats-conectar');
      assert.match(await p.textContent('#painel-whats'), /chip separado da loja, nunca o seu número principal/);
      // Simula o que o WhatsApp devolve (daqui não dá para falar com o WhatsApp de verdade).
      const qr = await QRCode.toDataURL('teste-do-painel', { margin: 1, width: 320 });
      whatsapp.estado = () => ({ estado: 'aguardando_qr', qr, numero: null });
      await p.waitForSelector('#painel-whats img.qr', { timeout: 5000 });
      await semRolagemLateral(p, largura);
      await foto('whatsapp-qr');
      whatsapp.estado = () => ({ estado: 'conectado', qr: null, numero: '5511900001111' });
      await p.waitForSelector('#whats-desconectar', { timeout: 5000 });
      assert.match(await p.textContent('#painel-whats'), /\(11\) 90000-1111/);
      await p.fill('#numeros-teste', '11 98888-7777');
      await p.click('#form-teste button[type=submit]');
      await p.waitForSelector('#ok-teste:has-text("1 número")');
      assert.deepEqual(loja.config().whatsapp.so_numeros, ['5511988887777']);
      await foto('whatsapp-conectado');
      await p.click('.abas [data-aba=conversas]');
      await p.waitForSelector('#botao-whats.conectado');
      await p.waitForSelector('.aviso.teste:has-text("Modo teste")');
      await foto('whatsapp-topo');
      loja.salvarModoTeste([]);
    } finally {
      whatsapp.estado = estadoReal;
    }
  });

  await passo(`[${rotulo}] Horário do robô por dia: domingo de folga, segunda a sexta igual`, async () => {
    await p.click('.abas [data-aba=respostas]');
    await p.click('#sub-respostas [data-sub-aba=horario]');
    await p.fill('#form-horario [name=inicio-seg]', '08:00');
    await p.fill('#form-horario [name=fim-seg]', '18:00');
    await p.click('#copiar-segunda');
    await p.uncheck('#form-horario [name=ligado-dom]');
    await p.waitForSelector('.linha-dia.folga[data-dia=dom]');
    await p.fill('#form-horario [name=inicio-sab]', '08:00');
    await p.fill('#form-horario [name=fim-sab]', '12:00');
    await p.check('#form-horario [name=ativar]');
    await p.click('#form-horario button[type=submit]');
    await p.waitForSelector('#ok-horario:has-text("salvos")');
    const robo = loja.config().robo;
    assert.equal(robo.modo, 'horario');
    assert.deepEqual(robo.dias.qui, { ligado: true, inicio: '08:00', fim: '18:00' });
    assert.deepEqual(robo.dias.sab, { ligado: true, inicio: '08:00', fim: '12:00' });
    assert.equal(robo.dias.dom.ligado, false);
    await p.waitForSelector('#robo-horario:not([hidden]) #resumo-horario:has-text("Hoje")');
    await semRolagemLateral(p, largura);
    await foto('horario');
    loja.salvarRobo({ modo: 'ligado' });
  });

  await passo(`[${rotulo}] liga e desliga do robô no topo, por horário`, async () => {
    await p.click('#controle-robo [data-modo=horario]');
    await p.waitForSelector('#robo-horario:not([hidden])');
    assert.equal(loja.config().robo.modo, 'horario');
    await foto('robo-horario');
    await p.click('#controle-robo [data-modo=ligado]');
    await p.waitForSelector('#robo-horario[hidden]', { state: 'attached' });
  });

  await passo(`[${rotulo}] sem erros de JavaScript na página`, async () => {
    assert.deepEqual(errosJs, []);
  });
  await contexto.close();
}

try {
  await rodar(1280, 800, 'notebook');
  await rodar(390, 844, 'celular');
} finally {
  await navegador.close();
  servidor.close();
  fs.rmSync(pastaDados, { recursive: true, force: true });
}
console.log(falhas ? `\n${falhas} passo(s) falharam.` : `\nTodos os passos passaram. Fotos de tela em ${pastaFotos}`);
process.exit(falhas ? 1 : 0);
