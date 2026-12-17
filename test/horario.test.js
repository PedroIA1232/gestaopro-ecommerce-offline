import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roboLigado, minutosEmSaoPaulo, dentroDoHorario, diaEmSaoPaulo } from '../src/core/horario.js';

// São Paulo é UTC-3 (sem horário de verão).
const sp = (hhmm) => Date.parse(`2026-12-15T${hhmm}:00-03:00`);

test('lê a hora no fuso de São Paulo, não no do servidor', () => {
  assert.equal(minutosEmSaoPaulo(Date.parse('2026-12-15T02:30:00Z')), 23 * 60 + 30);
});

test('caso 5: horário que vira a noite (18h às 8h)', () => {
  const robo = { modo: 'horario', inicio: '18:00', fim: '08:00' };
  assert.equal(roboLigado(robo, sp('17:59')), false);
  assert.equal(roboLigado(robo, sp('18:00')), true);
  assert.equal(roboLigado(robo, sp('23:30')), true);
  assert.equal(roboLigado(robo, sp('00:15')), true);
  assert.equal(roboLigado(robo, sp('07:59')), true);
  assert.equal(roboLigado(robo, sp('08:00')), false);
  assert.equal(roboLigado(robo, sp('12:00')), false);
});

test('horário no mesmo dia (8h às 18h)', () => {
  assert.equal(dentroDoHorario('08:00', '18:00', 9 * 60), true);
  assert.equal(dentroDoHorario('08:00', '18:00', 19 * 60), false);
});

test('ligado e desligado ignoram o horário', () => {
  assert.equal(roboLigado({ modo: 'ligado' }, sp('03:00')), true);
  assert.equal(roboLigado({ modo: 'desligado' }, sp('12:00')), false);
});

test('horário por dia da semana: segunda 8h às 18h, sábado meio período, domingo desligado', () => {
  // 14/12/2026 é segunda-feira.
  const dia = (data, hhmm) => Date.parse(`2026-12-${data}T${hhmm}:00-03:00`);
  const h = (inicio, fim, ligado = true) => ({ ligado, inicio, fim });
  const robo = {
    modo: 'horario', inicio: '08:00', fim: '18:00',
    dias: { seg: h('08:00', '18:00'), ter: h('08:00', '18:00'), qua: h('08:00', '18:00'), qui: h('08:00', '18:00'), sex: h('18:00', '02:00'), sab: h('08:00', '12:00'), dom: h('00:00', '00:00', false) },
  };
  assert.equal(diaEmSaoPaulo(dia('14', '10:00')), 'seg');
  assert.equal(roboLigado(robo, dia('14', '07:59')), false);
  assert.equal(roboLigado(robo, dia('14', '08:00')), true);
  assert.equal(roboLigado(robo, dia('14', '17:59')), true);
  assert.equal(roboLigado(robo, dia('14', '18:00')), false);
  // Sexta das 18h às 2h: vale até as 2h de sábado.
  assert.equal(roboLigado(robo, dia('18', '12:00')), false);
  assert.equal(roboLigado(robo, dia('18', '23:00')), true);
  assert.equal(roboLigado(robo, dia('19', '01:30')), true);
  assert.equal(roboLigado(robo, dia('19', '02:00')), false);
  assert.equal(roboLigado(robo, dia('19', '11:00')), true);
  assert.equal(roboLigado(robo, dia('19', '12:30')), false);
  // Domingo desligado o dia todo.
  assert.equal(roboLigado(robo, dia('20', '10:00')), false);
  // Início igual ao fim = o dia todo.
  assert.equal(roboLigado({ ...robo, dias: { ...robo.dias, dom: h('00:00', '00:00') } }, dia('20', '03:00')), true);
});

test('loja salva o horário por dia e recusa hora errada', async () => {
  const { criarLoja } = await import('../src/app/loja.js');
  const { criarBancoMemoria } = await import('../src/dados/memoria.js');
  const loja = criarLoja({ banco: criarBancoMemoria(), interpretar: async () => ({}), agora: () => Date.parse('2026-12-20T10:00:00-03:00') });
  const dias = { seg: { ligado: true, inicio: '08:00', fim: '18:00' }, dom: { ligado: false, inicio: '08:00', fim: '12:00' } };
  const r = loja.salvarRobo({ modo: 'horario', dias });
  assert.deepEqual(r.dias.seg, { ligado: true, inicio: '08:00', fim: '18:00' });
  assert.equal(Object.keys(r.dias).length, 7); // os dias que faltaram usam o horário geral
  assert.equal(loja.estado().robo_ligado_agora, false); // domingo desligado
  assert.throws(() => loja.salvarRobo({ dias: { ...dias, ter: { ligado: true, inicio: '25:00', fim: '18:00' } } }), /terça/);
  // Trocar só o modo mantém os dias.
  assert.ok(loja.salvarRobo({ modo: 'ligado' }).dias);
});
