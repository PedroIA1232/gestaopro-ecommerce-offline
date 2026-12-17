# Robô de vendas de bikes + painel (CRM)

Leia `CLAUDE.md` e a pasta `docs/` para entender o projeto.

## Como usar no computador
**Jeito fácil (Pedro):** clique duas vezes em `Iniciar loja.bat` (Windows) ou `Iniciar loja.command` (Mac). Passo a passo, inclusive o WhatsApp: `docs/como-ligar.md`.

Jeito manual:
1. Instale o Node 22 (nodejs.org).
2. Copie `.env.example` para `.env` e troque `PAINEL_SENHA`.
3. `npm run exemplos` coloca bikes e respostas de exemplo (só se o cadastro estiver vazio).
4. `npm start` e abra http://127.0.0.1:3000

Os dados ficam em `data/loja.db` (fora do git).

## Testes
- `npm test`: regras do robô, banco, CRM e os 6 casos do plano.
- `npm run test:painel`: usa o painel num navegador de verdade, em 1280px e 390px (precisa do Playwright).
- `npm run demo` + `node scripts/testar-demo.js`: gera e confere `dist/painel-demo.html`, uma demonstração que roda inteira no navegador.

## Como está organizado
- `src/core/`: regras do robô (entender a mensagem, decidir, horário, dinheiro em centavos, validação de bikes). Não depende de nada.
- `src/dados/`: banco SQLite (uso real) e em memória (testes e demonstração), com a mesma interface.
- `src/app/loja.js`: núcleo que junta tudo (conversas, CRM, fila "A consultar", alertas).
- `src/app/api.js`: rotas do painel e login.
- `src/server.js`: servidor. O WhatsApp entra depois como mais um "canal", sem mexer no resto.
- `public/`: o painel (HTML, CSS e JS puro).

O leitor de mensagens padrão é por palavras-chave (`src/core/interpretar.js`). O robô não marca a mensagem do cliente como lida no WhatsApp. A IA (`src/ia/leitor.js`) gera a mesma classificação, conferida por `validarClassificacao`; se falhar, a conversa vai para o Pedro. Ela só liga com `IA_LIGADA=sim` e uma chave no `.env` (é paga; ver `.env.example`). `node scripts/avaliar-ia.js` compara os leitores nos casos de `test/casos-ia.json` (com `--ia` usa a IA e custa centavos).

## Respostas do robô (sem IA)
Aba Respostas, seis partes:
- **Informações**: entrega, garantia, endereço, pagamento, horário e marcas sob consulta.
- **Frases do robô**: cada fala do robô; campo vazio usa a frase padrão. `{loja}` vira o nome da loja.
- **Palavras-chave**: palavras extras por assunto (somam às que o robô já conhece), em etiquetas que salvam na hora. A comparação (`src/core/casar.js`) aceita plural, verbo, ordem trocada, palavras a mais e um erro de digitação.
- **Respostas rápidas**: "se o cliente escrever X, responda Y", com opção de chamar o Pedro.
- **Menu**: opções numeradas no primeiro "oi" e quando o cliente escreve "menu".
- **Não entendidas**: mensagens em que o robô disse "não entendi". "Ensinar" abre uma resposta rápida já preenchida; "Ignorar" tira da lista.
- **Testar o robô**: mostra o que o robô entenderia e responderia, sem enviar nada.
Código em `src/core/personalizado.js` (aplicado depois da leitura, vale com ou sem IA).

## CRM (aba Clientes)
- Resumo no topo: em andamento, para retornar hoje, parados há 3+ dias e vendido no mês. Clicar em "retornar" ou "parados" filtra.
- "+ Novo cliente" para quem chegou por fora do WhatsApp; o telefone vira o formato do WhatsApp e, se a pessoa chamar depois, cai no mesmo cadastro.
- No computador, arraste o cartão entre colunas. Ao soltar em Vendido, o painel pede o valor da venda.
- Cada cliente tem "Próximo contato" (com atalhos Amanhã / 3 dias / 1 semana), o que procura e anotações.
- No dia do "Próximo contato" aparece um aviso no topo ("Hoje é dia de retornar..."), uma vez só. Vendido e Perdido não avisam.
- "Baixar planilha" gera um arquivo que abre no Excel ou Google Planilhas.
- Bikes: "Duplicar" copia uma bike para cadastrar outro tamanho ou cor.

## Conversas
- "Mandar bike": escolhe uma bike do cadastro e manda ficha, preço e fotos como Pedro (o robô se cala na conversa).
- "Texto pronto": usa as respostas rápidas e informações da loja para responder sem digitar.
- "+ Nova conversa": chama um número direto pelo painel (máx. 20 conversas novas por dia, para não bloquear o chip). O robô fica calado nela.
- Clipe: manda foto, vídeo, PDF ou outro arquivo (até 16 MB). Microfone: grava áudio que chega como áudio de voz (convertido com `ffmpeg-static`). Áudios, fotos e arquivos recebidos aparecem e tocam no painel.
- O microfone só funciona no navegador do próprio computador (`localhost`); pelo celular no Wi-Fi o navegador bloqueia.

## Resultados
Aba com 7, 30 ou 90 dias: conversas novas, quantas o robô resolveu sozinho, vezes que chamou o Pedro, vendas, mensagens por dia, bikes mais oferecidas e o que o robô precisa aprender. Conversas do simulador não entram.
"Baixar cópia" salva tudo num arquivo (guarde num pendrive ou no Google Drive). Restaurar a cópia ainda não existe. Os botões de baixar ficam em Configurar → Cópia e planilha.

## Horário do robô
Configurar → Horário do robô: cada dia da semana com liga/desliga e horário (ex.: segunda das 8h às 18h, domingo folga). Vale quando o robô está em **Por horário**. Horário que passa da meia-noite vale até a manhã seguinte.

## WhatsApp (QR Code, chip separado)
- Código em `src/canais/whatsapp.js` (biblioteca Baileys), isolado: para trocar pela API oficial, basta outro arquivo com `iniciar`, `enviar`, `estado` e `desconectar`.
- Botão **WhatsApp** no menu lateral (Configurar → WhatsApp): QR Code, número conectado, desconectar e **modo teste** (o robô só responde os números da lista).
- Na primeira leitura do QR Code, as conversas dos últimos 30 dias aparecem no painel (só para ver; o robô não responde mensagem antiga). Conversas em que o Pedro já falou ficam com o robô calado.
- Ignora grupos, status, listas e mensagens de antes de conectar. Mensagem que o Pedro digita no celular da loja cala o robô naquela conversa.
- Falha no envio ou queda da conexão vira aviso vermelho no painel. Conversas do simulador nunca vão para o WhatsApp.
- Sessão em `data/whatsapp-sessao` e cópia diária em `data/copias` (14 dias), ambas fora do git. `WHATSAPP=nao` no `.env` desliga.
