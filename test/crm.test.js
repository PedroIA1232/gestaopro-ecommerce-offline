import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarLoja } from '../src/app/loja.js';
import { criarBancoMemoria } from '../src/dados/memoria.js';
import { criarBancoSqlite } from '../src/dados/sqlite.js';
import { interpretarPorRegras } from '../src/core/interpretar.js';
import { dataEmSaoPaulo, somarDias } from '../src/core/horario.js';

function montar(banco = criarBancoMemoria()) {
  let agora = Date.parse('2026-12-15T10:00:00-03:00');
  const loja = criarLoja({ banco, interpretar: async (t, c) => interpretarPorRegras(t, c), agora: () => agora, esperaMs: 5000 });
  return { loja, banco, passar: (ms) => { agora += ms; } };
}

test('data de São Paulo, mesmo perto da meia-noite UTC', () => {
  assert.equal(dataEmSaoPaulo(Date.parse('2026-12-16T01:30:00Z')), '2026-12-15');
  assert.equal(somarDias('2026-12-30', 3), '2027-01-02');
});

test('Pedro cadastra cliente na mão; telefone vira formato do WhatsApp e não repete', () => {
  const { loja } = montar();
  const c = loja.criarCliente({ nome: 'Carla', telefone: '(11) 98888-1234', procura: 'speed aro 700' });
  assert.equal(c.telefone, '5511988881234');
  assert.equal(c.etapa, 'Novo');
  assert.throws(() => loja.criarCliente({ nome: 'Outra', telefone: '5511988881234' }), /já está cadastrado/);
  assert.throws(() => loja.criarCliente({ nome: 'X', telefone: '123' }), /Telefone/);
  assert.throws(() => loja.criarCliente({ nome: 'X', telefone: '11977776666', etapa: 'Bla' }), /Etapa/);
});

test('cliente cadastrado na mão que depois chama no WhatsApp é o mesmo cliente', async () => {
  const { loja, banco } = montar();
  const c = loja.criarCliente({ nome: 'Carla', telefone: '11988881234', etapa: 'Negociando' });
  loja.receberMensagem({ telefone: '5511988881234', nome: 'Carla WhatsApp', texto: 'oi', ext_id: '1' });
  assert.equal(banco.listar('clientes').length, 1);
  assert.equal(banco.obter('clientes', c.id).nome, 'Carla', 'não troca o nome que o Pedro deu');
});

test('próximo contato, valor da venda e procura podem ser editados', () => {
  const { loja } = montar();
  const c = loja.criarCliente({ nome: 'Carla', telefone: '11988881234' });
  let r = loja.atualizarCliente(c.id, { proximo_contato: '2026-12-20', procura: 'urbana', etapa: 'Vendido', valor_venda: 189900 });
  assert.equal(r.proximo_contato, '2026-12-20');
  assert.equal(r.valor_venda, 189900);
  assert.equal(r.procura, 'urbana');
  r = loja.atualizarCliente(c.id, { proximo_contato: '' });
  assert.equal(r.proximo_contato, '');
  assert.throws(() => loja.atualizarCliente(c.id, { proximo_contato: '20/12' }), /Data/);
  assert.throws(() => loja.atualizarCliente(c.id, { valor_venda: 10.5 }), /Valor/);
  assert.throws(() => loja.atualizarCliente(c.id, { valor_venda: -1 }), /Valor/);
});

test('lista marca retorno de hoje e atrasado', () => {
  const { loja } = montar();
  const a = loja.criarCliente({ nome: 'A', telefone: '11900000001', proximo_contato: '2026-12-15' });
  const b = loja.criarCliente({ nome: 'B', telefone: '11900000002', proximo_contato: '2026-12-10' });
  const c = loja.criarCliente({ nome: 'C', telefone: '11900000003', proximo_contato: '2026-12-20' });
  const lista = Object.fromEntries(loja.listarClientes().map((x) => [x.id, x.retorno]));
  assert.equal(lista[a.id], 'hoje');
  assert.equal(lista[b.id], 'atrasado');
  assert.equal(lista[c.id], null);
});

test('resumo do CRM: etapas, retornos, parados e vendas do mês', () => {
  const { loja, passar } = montar();
  loja.criarCliente({ nome: 'A', telefone: '11900000001', etapa: 'Negociando' });
  const v1 = loja.criarCliente({ nome: 'V1', telefone: '11900000002' });
  const v2 = loja.criarCliente({ nome: 'V2', telefone: '11900000003' });
  loja.criarCliente({ nome: 'R', telefone: '11900000004', proximo_contato: '2026-12-15' });
  loja.atualizarCliente(v1.id, { etapa: 'Vendido', valor_venda: 200000 });
  loja.atualizarCliente(v2.id, { etapa: 'Vendido', valor_venda: 150050 });
  passar(4 * 86400000);
  const r = loja.resumoCrm();
  assert.equal(r.por_etapa.Novo, 1);
  assert.equal(r.por_etapa.Negociando, 1);
  assert.equal(r.por_etapa.Vendido, 2);
  assert.equal(r.retornar, 1, 'retorno de 15/12 está atrasado em 19/12 e conta');
  assert.equal(r.parados, 2, 'Novo e Negociando sem movimento há 4 dias; vendidos não contam');
  assert.deepEqual(r.vendas_mes, { quantidade: 2, total_centavos: 350050 });
  passar(20 * 86400000); // janeiro
  assert.deepEqual(loja.resumoCrm().vendas_mes, { quantidade: 0, total_centavos: 0 });
});

test('campos novos também gravam no SQLite', () => {
  const { loja } = montar(criarBancoSqlite(':memory:'));
  const c = loja.criarCliente({ nome: 'Carla', telefone: '11988881234', proximo_contato: '2026-12-18' });
  loja.atualizarCliente(c.id, { etapa: 'Vendido', valor_venda: 99900 });
  const [x] = loja.listarClientes();
  assert.equal(x.proximo_contato, '2026-12-18');
  assert.equal(x.valor_venda, 99900);
});
