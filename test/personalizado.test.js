import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarLoja } from '../src/app/loja.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';
import { aplicarPersonalizacao, validarMenu, validarRapidas } from '../src/core/personalizado.js';

function montar() {
  let agora = Date.parse('2026-12-15T10:00:00-03:00');
  const enviadas = [];
  const loja = criarLoja({
    banco: criarBancoMemoria(), interpretar: async (t, c) => interpretarPorRegras(t, c),
    canal: { enviar: async (tel, m) => { enviadas.push(m); } }, agora: () => agora, esperaMs: 1000,
  });
  loja.salvarRespostas({ nome_loja: 'Pedal Forte', entrega: 'Entregamos em toda a cidade.' });
  loja.salvarBike({ marca: 'Rota', modelo: 'Trilha', tipo: 'mtb', aro: '29', tamanho: 'M', marchas: 21, preco_vista: 250000, parcelas: 10, parcela_valor: 26000, fotos: [] });
  let n = 0;
  const falar = async (texto, tel = '5511988887777') => {
    loja.receberMensagem({ telefone: tel, nome: 'Ana', texto, ext_id: String(n += 1) });
    agora += 2000;
    await loja.processarPendentes();
    return enviadas.splice(0).map((m) => m.texto);
  };
  return { loja, falar };
}

test('Pedro troca a frase de apresentação e a pergunta de altura', async () => {
  const { loja, falar } = montar();
  loja.salvarFrases({ saudacao: 'Fala! Aqui é o robô da {loja}.', pergunta_altura: 'Quanto você mede?' });
  const [r] = await falar('quero bike pra trilha até 3 mil');
  assert.match(r, /^Fala! Aqui é o robô da Pedal Forte\./);
  assert.match(r, /Quanto você mede\?/);
});

test('frase vazia volta para a padrão', async () => {
  const { loja, falar } = montar();
  loja.salvarFrases({ saudacao: '   ' });
  const [r] = await falar('oi');
  assert.match(r, /assistente virtual da Pedal Forte/);
});

test('palavra-chave extra do Pedro: "bora fechar" chama o Pedro', async () => {
  const { loja, falar } = montar();
  loja.salvarPalavras({ fechar: 'bora fechar, manda o pix' });
  const r = await falar('bora fechar');
  assert.match(r[0], /chamar o Pedro/);
  assert.equal(loja.listarConversas()[0].robo_ativo, false);
});

test('palavra extra de uso: "pedal de domingo" vira cidade/passeio', () => {
  const c = interpretarPorRegras(['quero uma pro pedal de domingo']);
  const { classificacao } = aplicarPersonalizacao(c, ['quero uma pro pedal de domingo'], { palavras: { urbana: ['pedal de domingo'] } });
  assert.equal(classificacao.uso, 'urbana');
  assert.ok(classificacao.intencoes.includes('procura'));
});

test('palavra-chave não pega pedaço de outra palavra', () => {
  const c = interpretarPorRegras(['quero parcelar']);
  const { extras } = aplicarPersonalizacao(c, ['quero parcelar'], { rapidas: [{ palavras: ['par'], texto: 'X' }] });
  assert.deepEqual(extras.respostas, []);
});

test('resposta rápida responde o texto do Pedro', async () => {
  const { loja, falar } = montar();
  loja.salvarRapidas([{ palavras: ['capacete', 'capacetes'], texto: 'Temos capacetes a partir de R$ 89,90.' }]);
  const r = await falar('vocês vendem capacete?');
  assert.match(r[0], /Temos capacetes a partir de R\$ 89,90\./);
});

test('resposta rápida junto com pedido de bike: responde e continua o atendimento', async () => {
  const { loja, falar } = montar();
  loja.salvarRapidas([{ palavras: ['capacete'], texto: 'Capacete sai junto com desconto.' }]);
  const r = await falar('quero bike pra trilha e capacete');
  assert.match(r[0], /Capacete sai junto com desconto\./);
  assert.match(r[0], /altura/);
});

test('resposta rápida marcada para chamar o Pedro: robô avisa e para', async () => {
  const { loja, falar } = montar();
  loja.salvarRapidas([{ palavras: ['troca'], texto: 'Troca quem avalia é o Pedro, já chamei ele!', chamar_pedro: true }]);
  const r = await falar('aceita minha bike na troca?');
  assert.deepEqual(r, ['Olá! Sou o assistente virtual da Pedal Forte. Troca quem avalia é o Pedro, já chamei ele!']);
  assert.equal(loja.listarConversas()[0].aguardando_pedro, true);
  assert.match(loja.listarAlertas()[0].texto, /escreveu "troca"/);
});

test('menu: aparece no "oi", número escolhe a opção', async () => {
  const { loja, falar } = montar();
  loja.salvarMenu({
    ativo: true, abertura: 'Escolha:',
    opcoes: [
      { rotulo: 'Bike nova', acao: 'bikes' },
      { rotulo: 'Entrega', acao: 'entrega' },
      { rotulo: 'Oficina', acao: 'texto', texto: 'A oficina abre de segunda a sábado.' },
      { rotulo: 'Pedro', acao: 'pedro' },
    ],
  });
  let r = await falar('oi');
  assert.match(r[0], /Escolha:\n\*1\* - Bike nova\n\*2\* - Entrega/);
  r = await falar('2');
  assert.match(r[0], /Entregamos em toda a cidade/);
  r = await falar('3');
  assert.match(r[0], /A oficina abre de segunda a sábado\./);
  r = await falar('1');
  assert.match(r[0], /para quê/);
  r = await falar('menu');
  assert.match(r[0], /Escolha:/);
  r = await falar('4');
  assert.match(r[0], /chamei o Pedro/);
});

test('menu desligado: "1" não faz nada de especial e "oi" segue como antes', async () => {
  const { falar } = montar();
  const [r] = await falar('oi');
  assert.doesNotMatch(r, /\*1\*/);
});

test('menu ligado: quem já chega pedindo bike não recebe o menu', async () => {
  const { loja, falar } = montar();
  loja.salvarMenu({ ativo: true, opcoes: [{ rotulo: 'Bike', acao: 'bikes' }] });
  const [r] = await falar('oi, quero bike pra trilha');
  assert.doesNotMatch(r, /\*1\*/);
  assert.match(r, /altura/);
});

test('o painel recusa menu e resposta rápida incompletos', () => {
  assert.throws(() => validarMenu({ ativo: true, opcoes: [] }), /pelo menos uma/);
  assert.throws(() => validarMenu({ opcoes: [{ rotulo: 'X', acao: 'texto', texto: '' }] }), /texto/);
  assert.throws(() => validarMenu({ opcoes: [{ rotulo: 'X', acao: 'apagar_tudo' }] }), /o que ela faz/);
  assert.throws(() => validarRapidas([{ palavras: '', texto: 'oi' }]), /palavra-chave/);
  const { loja } = montar();
  assert.throws(() => loja.salvarRapidas([{ palavras: 'x1', texto: '' }]), (e) => e.status === 400);
});

test('caixa Testar mostra a resposta sem gravar nada nem enviar', async () => {
  const { loja } = montar();
  const r = await loja.testarMensagem({ texto: 'vocês entregam?' });
  assert.equal(r.acao, 'responder');
  assert.match(r.mensagens[0].texto, /Entregamos em toda a cidade/);
  assert.equal(loja.listarConversas().length, 0);
  assert.equal(loja.listarClientes().length, 0);
});

test('preço continua saindo do cadastro mesmo com frases trocadas', async () => {
  const { loja, falar } = montar();
  loja.salvarFrases({ oferta_fim: 'Curtiu?' });
  const r = await falar('bike pra trilha, 1,70, até 3 mil');
  assert.ok(r.some((t) => t.includes('R$ 2.500,00')));
  assert.equal(r.at(-1), 'Curtiu?');
});
