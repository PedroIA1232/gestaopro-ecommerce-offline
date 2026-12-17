# Plano de construção

**Estrutura:** o núcleo (regras do robô, CRM, cadastro) fica separado do WhatsApp, da IA e do painel. A IA só classifica a mensagem; preço e textos saem do cadastro.

**Tecnologia sugerida:** Node 22, SQLite, painel em HTML/CSS/JS. Dinheiro guardado em centavos.

Escreva os testes de cada parte antes do código.

- [x] 1. **Regras do robô:** entender a mensagem e decidir entre oferecer, consultar, responder ou chamar o Pedro
- [x] 2. **Dados e CRM:** clientes, conversas, bikes, consultas e respostas
- [x] 3. **Painel:** quatro abas, login, liga e desliga; conferir em 390px e 1280px
- [x] 4. **Simulador:** conversar como cliente dentro do painel, sem WhatsApp. O Pedro testa e aprova (aguardando o Pedro)
- [~] 5. **IA:** (construída e testada com IA de mentira; desligada até o Pedro aprovar o custo) classificação com resposta estruturada e validada; se falhar, chama o Pedro
- [x] Extras: não entendidas, aviso de retorno, Resultados, mandar bike, texto pronto, planilha e cópia
- [~] 6. **WhatsApp por QR Code** no chip separado, com números conhecidos (construído e testado com WhatsApp de mentira; falta o teste real com o chip do Pedro)
- [~] 7. **Servidor e cópia diária**, depois de aprovar os custos (cópia diária pronta; por enquanto roda no computador da loja, sem custo)

## Casos que precisam de teste
1. Três mensagens seguidas do cliente: uma resposta só.
2. Pedro responde enquanto a IA ainda pensa: o robô desiste.
3. "Não vou levar" não é fechamento.
4. Total parcelado menor que o preço à vista: cadastro recusado.
5. Horário que vira a noite (18h às 8h), no fuso de São Paulo.
6. A mesma mensagem recebida duas vezes: processada uma vez só.
