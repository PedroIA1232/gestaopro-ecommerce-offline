import { MENU_PADRAO } from './personalizado.js';

export const ETAPAS = ['Novo', 'Escolhendo', 'Negociando', 'Vendido', 'Perdido'];

export const CONFIG_PADRAO = {
  robo: { modo: 'ligado', inicio: '18:00', fim: '08:00' },
  respostas: { nome_loja: '', entrega: '', garantia: '', endereco: '', pagamento: '', horario: '' },
  frases: {},
  palavras: {},
  rapidas: [],
  menu: MENU_PADRAO,
  // Modo teste do WhatsApp: com números aqui, o robô só responde a eles (os outros ficam para o Pedro).
  whatsapp: { so_numeros: [] },
  marcas_consulta: ['Scott', 'OGGI', 'Trek', 'Caloi', 'Specialized', 'Cannondale', 'Giant'],
};

export const NOMES_INFO = {
  entrega: 'Entrega', garantia: 'Garantia', endereco: 'Endereço', pagamento: 'Pagamento', horario: 'Horário',
};
