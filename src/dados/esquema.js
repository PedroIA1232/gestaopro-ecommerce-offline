// Tabelas do sistema. Os mesmos nomes servem para o SQLite (uso real) e para a memória (testes e demonstração).
export const ESQUEMA = {
  bikes: {
    marca: 'text', modelo: 'text', tipo: 'text', aro: 'text', tamanho: 'text', marchas: 'int', fotos: 'json',
    preco_vista: 'int', parcelas: 'int', parcela_valor: 'int', disponivel: 'bool', condicao: 'text',
    estado: 'text', descricao: 'text', origem: 'text', vendida: 'bool', criado: 'int',
  },
  clientes: {
    telefone: 'text', nome: 'text', procura: 'text', etapa: 'text', anotacoes: 'text',
    criado: 'int', atualizado: 'int', etapa_em: 'int', proximo_contato: 'text', valor_venda: 'int', lembrete_em: 'text',
  },
  conversas: {
    cliente_id: 'int', robo_ativo: 'bool', perfil: 'json', ofertadas: 'json', pendente: 'bool',
    aguardando_pedro: 'bool', ultima_entrada: 'int', ultima_lida: 'int', versao_pedro: 'int',
    apresentou: 'bool', canal: 'text', atualizado: 'int',
  },
  mensagens: {
    conversa_id: 'int', ext_id: 'text', direcao: 'text', autor: 'text', tipo: 'text', texto: 'text',
    fotos: 'json', anexo: 'json', lote: 'text', criado: 'int',
  },
  consultas: {
    conversa_id: 'int', cliente_id: 'int', pedido: 'text', perfil: 'json', status: 'text', bike_id: 'int', criado: 'int',
  },
  nao_entendidas: { conversa_id: 'int', texto: 'text', resolvida: 'bool', criado: 'int' },
  alertas: { tipo: 'text', texto: 'text', conversa_id: 'int', lido: 'bool', criado: 'int' },
  config: { chave: 'text', valor: 'json' },
};

// Combinações que não podem se repetir.
export const UNICOS = {
  clientes: [['telefone']],
  config: [['chave']],
  mensagens: [['conversa_id', 'ext_id']],
};

export class ErroDuplicado extends Error {}
