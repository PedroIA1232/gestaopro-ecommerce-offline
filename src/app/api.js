// Rotas do painel. Não depende do Node: o servidor usa, e a demonstração no navegador também.
import { ErroUsuario } from './loja.js';

const DIA = 86400000;

export function criarApi({ loja, whatsapp = null, conferirSenha, salvarFoto, guardarArquivo = null, agora = () => Date.now(), validadeSessao = 30 * DIA }) {
  const sessoes = new Map();
  const tentativas = { erros: 0, bloqueadoAte: 0 };

  const gerarToken = () => {
    const b = new Uint8Array(32);
    globalThis.crypto.getRandomValues(b);
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  };
  const sessaoValida = (token) => {
    const s = token && sessoes.get(token);
    if (!s) return false;
    if (s.expira < agora()) { sessoes.delete(token); return false; }
    return true;
  };
  const exigir = (cond, msg) => { if (!cond) throw new ErroUsuario(msg); };
  const resultadoBike = (r) => { if (!r.ok) throw new ErroUsuario(r.erros.join(' ')); return r; };

  const rotas = [
    ['POST', /^\/api\/login$/, async ({ corpo }) => {
      if (tentativas.bloqueadoAte > agora()) return { status: 429, json: { erro: 'Muitas tentativas. Espere 15 minutos.' } };
      if (!(await conferirSenha(String(corpo?.senha ?? '')))) {
        tentativas.erros += 1;
        if (tentativas.erros >= 10) { tentativas.bloqueadoAte = agora() + 15 * 60000; tentativas.erros = 0; }
        return { status: 401, json: { erro: 'Senha incorreta.' } };
      }
      tentativas.erros = 0;
      const token = gerarToken();
      sessoes.set(token, { expira: agora() + validadeSessao });
      return { status: 200, json: { ok: true }, token };
    }, true],
    ['POST', /^\/api\/logout$/, ({ token }) => { sessoes.delete(token); return { ok: true }; }, true],
    ['GET', /^\/api\/sessao$/, ({ token }) => ({ logado: sessaoValida(token) }), true],

    ['GET', /^\/api\/estado$/, () => loja.estado()],
    ['POST', /^\/api\/robo$/, ({ corpo }) => loja.salvarRobo(corpo ?? {})],
    ['GET', /^\/api\/alertas$/, () => loja.listarAlertas()],
    ['POST', /^\/api\/alertas\/(\d+)\/lido$/, ({ p }) => loja.marcarAlertaLido(p[1])],

    ['GET', /^\/api\/conversas$/, () => loja.listarConversas()],
    // Arquivo anexado na conversa (foto, documento, áudio gravado). Volta o anexo para mandar junto da mensagem.
    ['POST', /^\/api\/arquivos$/, async ({ corpo }) => {
      exigir(guardarArquivo, 'Anexar arquivo não funciona nesta versão de demonstração.');
      exigir(typeof corpo?.dados === 'string' && corpo.dados.length > 0, 'Arquivo vazio.');
      try {
        return await guardarArquivo({ dados: corpo.dados, mime: String(corpo.mime ?? ''), nome: String(corpo.nome ?? ''), voz: Boolean(corpo.voz) });
      } catch (e) { throw new ErroUsuario(e.message); }
    }],
    ['POST', /^\/api\/conversas\/nova$/, ({ corpo }) => loja.iniciarConversa(corpo ?? {})],
    ['GET', /^\/api\/conversas\/(\d+)$/, ({ p }) => loja.obterConversa(p[1])],
    ['POST', /^\/api\/conversas\/(\d+)\/responder$/, ({ p, corpo }) => loja.responderComoPedro(p[1], corpo?.texto, Array.isArray(corpo?.fotos) ? corpo.fotos : [], corpo?.anexo ?? null)],
    ['POST', /^\/api\/conversas\/(\d+)\/robo$/, ({ p, corpo }) => loja.ligarRoboNaConversa(p[1], Boolean(corpo?.ativo))],

    // WhatsApp (só existe no servidor de verdade; na demonstração fica indisponível).
    ['GET', /^\/api\/whatsapp$/, () => ({
      disponivel: Boolean(whatsapp), ...(whatsapp ? whatsapp.estado() : { estado: 'nao_conectado' }),
      so_numeros: loja.config().whatsapp?.so_numeros ?? [],
    })],
    ['POST', /^\/api\/whatsapp\/conectar$/, async () => {
      exigir(whatsapp, 'O WhatsApp só conecta no painel instalado no computador da loja.');
      return whatsapp.iniciar();
    }],
    ['POST', /^\/api\/whatsapp\/desconectar$/, async () => {
      exigir(whatsapp, 'O WhatsApp só conecta no painel instalado no computador da loja.');
      return whatsapp.desconectar();
    }],
    ['POST', /^\/api\/whatsapp\/teste$/, ({ corpo }) => ({ so_numeros: loja.salvarModoTeste(corpo?.numeros ?? []).so_numeros })],

    ['GET', /^\/api\/consultas$/, () => loja.listarConsultas()],
    ['POST', /^\/api\/consultas\/(\d+)\/enviar$/, async ({ p, corpo }) => resultadoBike(await loja.enviarConsulta(p[1], corpo ?? {}))],
    ['POST', /^\/api\/consultas\/(\d+)\/cancelar$/, ({ p }) => loja.cancelarConsulta(p[1])],

    ['GET', /^\/api\/bikes$/, () => loja.listarBikes()],
    ['POST', /^\/api\/bikes$/, ({ corpo }) => resultadoBike(loja.salvarBike(corpo ?? {}))],
    ['POST', /^\/api\/bikes\/(\d+)$/, ({ p, corpo }) => resultadoBike(loja.salvarBike(corpo ?? {}, p[1]))],
    ['DELETE', /^\/api\/bikes\/(\d+)$/, ({ p }) => ({ ok: loja.removerBike(p[1]) })],

    ['POST', /^\/api\/conversas\/(\d+)\/enviar-bike$/, ({ p, corpo }) => loja.enviarBikeNaConversa(p[1], corpo?.bike_id)],
    ['GET', /^\/api\/robo\/nao-entendidas$/, () => loja.listarNaoEntendidas()],
    ['POST', /^\/api\/robo\/nao-entendidas\/(\d+)\/resolver$/, ({ p }) => loja.resolverNaoEntendida(p[1])],
    ['GET', /^\/api\/resultados\/(7|30|90)$/, ({ p }) => loja.resultados({ dias: Number(p[1]) })],
    ['GET', /^\/api\/backup$/, () => loja.copiaDeSeguranca()],
    ['GET', /^\/api\/robo\/textos$/, () => loja.textosDoRobo()],
    ['POST', /^\/api\/robo\/frases$/, ({ corpo }) => loja.salvarFrases(corpo ?? {})],
    ['POST', /^\/api\/robo\/palavras$/, ({ corpo }) => loja.salvarPalavras(corpo ?? {})],
    ['POST', /^\/api\/robo\/rapidas$/, ({ corpo }) => loja.salvarRapidas(corpo?.lista ?? [])],
    ['POST', /^\/api\/robo\/menu$/, ({ corpo }) => loja.salvarMenu(corpo ?? {})],
    ['POST', /^\/api\/robo\/testar$/, ({ corpo }) => loja.testarMensagem(corpo ?? {})],
    ['GET', /^\/api\/clientes$/, () => loja.listarClientes()],
    ['POST', /^\/api\/clientes$/, ({ corpo }) => loja.criarCliente(corpo ?? {})],
    ['GET', /^\/api\/crm\/resumo$/, () => loja.resumoCrm()],
    ['POST', /^\/api\/clientes\/(\d+)$/, ({ p, corpo }) => loja.atualizarCliente(p[1], corpo ?? {})],
    ['DELETE', /^\/api\/clientes\/(\d+)$/, ({ p }) => ({ ok: loja.removerCliente(p[1]) })],

    ['GET', /^\/api\/respostas$/, () => ({ ...loja.config().respostas, marcas_consulta: loja.config().marcas_consulta })],
    ['POST', /^\/api\/respostas$/, ({ corpo }) => {
      if (corpo?.marcas_consulta !== undefined) loja.salvarMarcasConsulta(corpo.marcas_consulta);
      return loja.salvarRespostas(corpo ?? {});
    }],

    ['POST', /^\/api\/fotos$/, async ({ corpo }) => {
      const dataUrl = String(corpo?.dataUrl ?? '');
      exigir(/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl), 'Envie uma foto JPG, PNG ou WEBP.');
      exigir(dataUrl.length < 8_000_000, 'Foto grande demais.');
      return { url: await salvarFoto(dataUrl) };
    }],

    // Simulador: o Pedro conversa como se fosse um cliente, sem WhatsApp.
    ['POST', /^\/api\/simulador$/, ({ corpo }) => {
      exigir(corpo?.telefone, 'Informe um número para o cliente de teste.');
      return loja.receberMensagem({
        telefone: corpo.telefone, nome: corpo.nome, texto: corpo.texto, tipo: corpo.tipo === 'audio' ? 'audio' : 'texto',
        ext_id: corpo.ext_id ?? null, canal: 'simulador',
      });
    }],
  ];

  async function tratar({ metodo, caminho, corpo = null, token = null }) {
    try {
      for (const [m, re, fn, publica] of rotas) {
        if (m !== metodo) continue;
        const p = re.exec(caminho);
        if (!p) continue;
        if (!publica && !sessaoValida(token)) return { status: 401, json: { erro: 'Faça login.' } };
        const r = await fn({ p, corpo, token });
        if (r && typeof r === 'object' && 'status' in r && 'json' in r) return r;
        return { status: 200, json: r ?? { ok: true } };
      }
      return { status: 404, json: { erro: 'Não encontrado.' } };
    } catch (e) {
      if (e instanceof ErroUsuario) return { status: e.status, json: { erro: e.message } };
      console.error(e);
      return { status: 500, json: { erro: 'Erro interno. Tente de novo.' } };
    }
  }

  return { tratar };
}
