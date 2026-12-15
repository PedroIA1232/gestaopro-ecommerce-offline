import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roboLigado, minutosEmSaoPaulo, dentroDoHorario } from '../src/core/horario.js';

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
