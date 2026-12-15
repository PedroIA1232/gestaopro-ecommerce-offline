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

const formatadorData = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });

// Data do dia em São Paulo, no formato AAAA-MM-DD.
export function dataEmSaoPaulo(ms) { return formatadorData.format(new Date(ms)); }

export function dataValida(texto) {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto ?? ''));
  if (!r) return false;
  const d = new Date(Date.UTC(+r[1], +r[2] - 1, +r[3]));
  return d.getUTCMonth() === +r[2] - 1 && d.getUTCDate() === +r[3];
}

export function somarDias(data, dias) {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}
