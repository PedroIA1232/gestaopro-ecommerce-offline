# Robô de vendas de bikes + painel (CRM)

Leia `CLAUDE.md` e a pasta `docs/` para entender o projeto.

## Como usar no computador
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

O leitor de mensagens hoje é por palavras-chave (`src/core/interpretar.js`). Na etapa 5 a IA passa a gerar a mesma classificação, conferida por `validarClassificacao`; se falhar, a conversa vai para o Pedro.
