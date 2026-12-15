// Liga e desliga do robô. Toda hora é lida no fuso de São Paulo, seja qual for o fuso do servidor.

const FUSO = 'America/Sao_Paulo';
const formatador = new Intl.DateTimeFormat('en-GB', {
  timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function minutosEmSaoPaulo(ms) {
  const partes = formatador.formatToParts(new Date(ms));
  const h = Number(partes.find((p) => p.type === 'hour').value);
  const m = Number(partes.find((p) => p.type === 'minute').value);
  return h * 60 + m;
}

export function lerHora(hhmm) {
  const r = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? '').trim());
  if (!r) return null;
  const h = Number(r[1]); const m = Number(r[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

// Início incluído, fim não. Se o fim for antes do início, o horário atravessa a meia-noite.
export function dentroDoHorario(inicio, fim, minutos) {
  const a = lerHora(inicio); const b = lerHora(fim);
  if (a === null || b === null) return false;
  if (a === b) return true;
  if (a < b) return minutos >= a && minutos < b;
  return minutos >= a || minutos < b;
}

export function roboLigado(robo, ms) {
  if (!robo || robo.modo === 'desligado') return false;
  if (robo.modo === 'ligado') return true;
  if (robo.modo === 'horario') return dentroDoHorario(robo.inicio, robo.fim, minutosEmSaoPaulo(ms));
  return false;
}
