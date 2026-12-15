# Projeto aprovado em 15/12/2026

## Objetivo
Responder rápido e bem quem chama no WhatsApp, sem perder venda enquanto o Pedro está ocupado ou consultando preço. Volume: 30 a 40 mensagens por dia, 20 a 30 modelos, com modelos novos conforme o pedido.

Seria um fracasso se o robô passasse preço errado, atropelasse uma conversa do Pedro ou desse mais trabalho do que responder na mão.

**Fica para depois:** Pix automático, relatórios, vários atendentes, disparo em massa, ligação com outros sistemas.

## Atendimento
O robô descobre uso, altura, aro e orçamento e segue um caminho:

| Tipo | Robô | Pedro |
| --- | --- | --- |
| Cadastrada | Manda até 3 opções com foto, configuração, à vista e parcelado | Entra quando o cliente quer fechar |
| Sob consulta (Scott, OGGI, Trek, Caloi, elétricas e outras) | Anota o pedido, avisa que o Pedro vai consultar e põe na fila | Consulta a marca ou o responsável, lança preço, configuração e fotos e toca em Enviar |
| Seminova | Manda fotos reais, configuração, estado e valor | Cadastra como peça única e marca quando vender |

Bike consultada fica salva, mas só volta a ser oferecida se o Pedro marcar como disponível. Fechamento, desconto ou pedido de pessoa: o robô avisa o Pedro e para naquela conversa.

## Painel
Abre no navegador do celular e do notebook, com senha. O liga e desliga do robô fica sempre no topo: ligado, desligado ou por horário.

- **Conversas:** mensagens e fila "A consultar". O Pedro responde o cliente por aqui, pelo número da loja, e liga ou desliga o robô só naquela conversa.
- **Clientes (CRM):** entram sozinhos com nome, número e o que procuram. Etapas: Novo, Escolhendo, Negociando, Vendido, Perdido. Anotações e aviso de quem está parado há dias. O robô só muda de Novo para Escolhendo.
- **Bikes:** marca, modelo, tipo, aro, tamanho, marchas, fotos, à vista, número e valor das parcelas, disponibilidade.
- **Respostas:** entrega, garantia, endereço, pagamento e horário.

## Regras do robô
- Só informa o que está no painel. Não dá desconto, não promete prazo e não confirma estoque.
- Apresenta-se como assistente virtual da loja, sem fingir ser o Pedro.
- Áudio: avisa que recebeu e chama o Pedro. Pendente: perguntar se os clientes mandam muito áudio; se sim, incluir transcrição.
- WhatsApp desconectado ou IA com falha: alerta no painel e mensagens ficam para o Pedro.

## Construção
Sistema próprio (escolhido), no lugar de juntar ferramentas prontas ou usar só o WhatsApp Business. Conexão por QR Code isolada do resto, para permitir trocar pela API oficial sem refazer o painel. No uso real precisa de servidor sempre ligado. Dados: acesso com senha, cópia diária e opção de apagar um cliente.

## Falta o Pedro providenciar
- [ ] Chip separado com WhatsApp ativo
- [ ] 5 a 10 bikes que mais vende, com foto, preço e parcelado
- [ ] Respostas de entrega, garantia, endereço e pagamento
- [ ] Nome da loja que o robô vai usar
