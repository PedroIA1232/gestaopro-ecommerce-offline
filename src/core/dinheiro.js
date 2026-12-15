// Dinheiro é sempre guardado em centavos (número inteiro). Nunca em número quebrado.

export function formatarReais(centavos) {
  if (!Number.isInteger(centavos)) throw new Error(`Valor em centavos inválido: ${centavos}`);
  const sinal = centavos < 0 ? '-' : '';
  const abs = Math.abs(centavos);
  const reais = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sinal}R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}

// Lê o que o Pedro digita no painel ("2.499,90", "2499", "R$ 269,90") e devolve centavos.
export function lerReais(texto) {
  let t = String(texto ?? '').replace(/r\$/i, '').replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  if (t.includes(',')) {
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+\.\d{2}$/.test(t)) {
    // "2499.90": ponto como separador de centavos
  } else {
    t = t.replace(/\./g, '');
  }
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}
