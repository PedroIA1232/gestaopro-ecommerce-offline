# Chatbot de vendas de bikes com CRM

O dono é o Pedro. Ele vende bikes pelo WhatsApp e não é programador: fale em português simples, sem jargão, e faça você mesmo as escolhas técnicas, avisando em uma linha.

## Estado atual
Etapas 1 a 4 do plano prontas e testadas (15/12/2026): regras do robô, dados e CRM, painel e simulador.
Etapa 5 (IA) construída em `src/ia/leitor.js`, mas **desligada** (`IA_LIGADA=nao`): Pedro escolheu o modelo do meio (Sonnet 5.5, ~US$ 8/mês). Falta criar a conta/chave para ligar.
CRM ampliado: cadastro manual de cliente, busca, arrastar entre etapas, próximo contato, valor da venda e resumo do mês.
Aba Respostas configura frases, palavras-chave, respostas rápidas e menu numerado (sem IA), com caixa de teste.
Melhorias (15/12/2026): lista "Não entendidas" com Ensinar, aviso de retorno no dia do próximo contato, aba Resultados, Mandar bike e Texto pronto na conversa, planilha de clientes e cópia de segurança (sem restaurar ainda).
WhatsApp (17/12/2026): conexão por QR Code pronta em `src/canais/whatsapp.js` (Baileys), com tela no painel, modo teste (só números escolhidos), aviso de queda e cópia diária em `data/copias`. Testada com WhatsApp de mentira; **falta o teste real** no computador do Pedro com o chip (daqui não se alcança o WhatsApp). Guia: `docs/como-ligar.md`. Roda no computador da loja; servidor pago ainda não. Sem IA, o leitor é por palavras-chave.
Palavras-chave tolerantes (17/12/2026): `src/core/casar.js` aceita plural, verbo, ordem trocada, palavras a mais e 1 erro de digitação. Mensagem do cliente não é marcada como lida (sem `readMessages`; após resposta do robô a conversa volta a não lida) — confirmar no teste real. Visual claro e moderno; aba Palavras-chave com etiquetas que salvam na hora e grupos que abrem e fecham.
Painel 2 (17/12/2026): tema escuro com menu lateral; Configurar agrupado (Robô, O que o robô entende e fala, Conexão, Seus dados); aviso cinza do topo removido. Nova conversa pelo painel (máx. 20 por dia, `loja.iniciarConversa`). Histórico de antes da conexão importado na 1ª leitura do QR (`juntarHistorico` + `loja.importarHistorico`). Arquivos, fotos, vídeos e áudios: mandar, receber e ouvir no painel; gravação vira áudio de voz com `ffmpeg-static` (`src/app/arquivos.js`, `src/core/anexo.js`). Horário do robô por dia da semana (`robo.dias`). Falta confirmar tudo isso no teste real do WhatsApp.
Demonstração privada no navegador: https://claude.ai/artifact/LT4PM2xWDrzdtGbEKvd23y (senha demo123).
Antes de mexer, rode `npm test` e `npm run test:painel`. Veja o README.

## Leia antes de começar
1. `docs/projeto.md`: o que o sistema faz (aprovado pelo Pedro)
2. `docs/plano.md`: ordem de construção e testes

## Regras que não mudam
- Preço e parcela saem do cadastro, nunca do texto da IA.
- O robô só responde quem chamou. Não dispara mensagem e não responde grupo.
- Se o Pedro responder, o robô se cala naquela conversa até ser religado.
- Conexão por QR Code só em chip separado, nunca no número principal. Ela não é oficial e há risco de bloqueio.
- Não contratar nem ligar nada pago sem mostrar o valor e o Pedro aprovar.
- Senhas e chaves ficam em `.env`, fora do git.
- Só diga que algo funciona depois de testar.
