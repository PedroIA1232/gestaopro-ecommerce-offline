// Bikes e respostas de EXEMPLO, para testar o painel e o simulador.
// As marcas são inventadas. O Pedro troca tudo pelo cadastro real.

export function fotoExemplo(cor, rotulo, { crianca = false, speed = false } = {}) {
  const r = crianca ? 40 : 58;
  const y = crianca ? 196 : 182;
  const guidao = speed
    ? `<path d="M318 92 q22 0 22 18 q0 14 -14 14" fill="none" stroke="#222" stroke-width="7" stroke-linecap="round"/>`
    : `<path d="M300 92 h34" stroke="#222" stroke-width="7" stroke-linecap="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 300">
<rect width="440" height="300" fill="#f3f1ec"/>
<g fill="none" stroke="#222" stroke-width="7"><circle cx="110" cy="${y}" r="${r}"/><circle cx="330" cy="${y}" r="${r}"/></g>
<g fill="none" stroke="#999" stroke-width="2"><circle cx="110" cy="${y}" r="${r - 10}"/><circle cx="330" cy="${y}" r="${r - 10}"/></g>
<g fill="none" stroke="${cor}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round">
<path d="M110 ${y} L190 ${y} L160 110 Z"/><path d="M190 ${y} L300 112 L160 110"/><path d="M300 112 L330 ${y}"/>
</g>
<path d="M160 110 L152 88" stroke="#222" stroke-width="7"/><path d="M134 84 h40" stroke="#222" stroke-width="10" stroke-linecap="round"/>
<path d="M300 112 L310 92" stroke="#222" stroke-width="7"/>${guidao}
<circle cx="190" cy="${y}" r="12" fill="#222"/>
<text x="220" y="40" font-family="Arial, sans-serif" font-size="22" font-weight="700" text-anchor="middle" fill="#333">${rotulo}</text>
<text x="220" y="290" font-family="Arial, sans-serif" font-size="13" text-anchor="middle" fill="#888">foto de exemplo</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const b = (marca, modelo, tipo, aro, tamanho, marchas, preco_vista, parcelas, parcela_valor, cor, extra = {}) => ({
  marca, modelo, tipo, aro, tamanho, marchas, preco_vista, parcelas, parcela_valor, condicao: 'nova', disponivel: true,
  fotos: [fotoExemplo(cor, `${marca} ${modelo}`, { crianca: tipo === 'infantil', speed: tipo === 'speed' })], ...extra,
});

export const BIKES_EXEMPLO = [
  b('Rota', 'Urbana 26', 'urbana', '26', 'M', 18, 129900, 10, 13990, '#2f7d6d'),
  b('Rota', 'Passeio Retrô', 'urbana', '26', 'M', 7, 109900, 10, 11990, '#c0563f'),
  b('Rota', 'Urbana 29', 'urbana', '29', 'G', 21, 149900, 10, 15990, '#3b5ba5'),
  b('Trilhar', 'Base 27,5', 'mtb', '27,5', 'P', 21, 159900, 10, 16990, '#e0a526'),
  b('Trilhar', 'Alpha 29', 'mtb', '29', 'M', 21, 189900, 10, 19990, '#d1342f'),
  b('Trilhar', 'Alpha 29', 'mtb', '29', 'G', 21, 189900, 10, 19990, '#d1342f'),
  b('Trilhar', 'Pro 29', 'mtb', '29', 'M', 24, 279900, 12, 24990, '#1d1d1d'),
  b('Trilhar', 'Pro 29', 'mtb', '29', 'G', 24, 279900, 12, 24990, '#1d1d1d'),
  b('Vento', 'Speed 700', 'speed', '700', 'M', 16, 349000, 12, 30990, '#5b3fa8'),
  b('Pedal Kids', 'Aro 20', 'infantil', '20', 'Único', 6, 89900, 10, 9490, '#1e9bd7'),
  b('Pedal Kids', 'Aro 16', 'infantil', '16', 'Único', 1, 64900, 10, 6990, '#ec5f9b'),
  b('Trilhar', 'Pro 29 (seminova)', 'mtb', '29', 'M', 24, 190000, 10, 20990, '#555555', {
    condicao: 'seminova', estado: 'Ótimo estado, revisada, pneus novos. Pouco uso.',
  }),
];

export const RESPOSTAS_EXEMPLO = {
  nome_loja: 'Loja de Bikes (nome de exemplo)',
  entrega: 'Entregamos na cidade; o frete depende do bairro. (texto de exemplo, troque no painel)',
  garantia: 'Bikes novas têm garantia de fábrica. (texto de exemplo, troque no painel)',
  endereco: 'Rua Exemplo, 123, Centro. (texto de exemplo, troque no painel)',
  pagamento: 'Pix, dinheiro e cartão em até 12x. (texto de exemplo, troque no painel)',
  horario: 'Segunda a sexta, das 9h às 18h; sábado, das 9h às 13h. (texto de exemplo, troque no painel)',
};

export function carregarExemplos(loja) {
  if (loja.listarBikes().length === 0) {
    for (const bike of BIKES_EXEMPLO) {
      const r = loja.salvarBike(bike);
      if (!r.ok) throw new Error(`Exemplo inválido (${bike.modelo}): ${r.erros.join(' ')}`);
    }
  }
  if (!loja.config().respostas.nome_loja) loja.salvarRespostas(RESPOSTAS_EXEMPLO);
}
