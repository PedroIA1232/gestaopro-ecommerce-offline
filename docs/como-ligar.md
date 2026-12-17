# Como ligar o painel e o WhatsApp na loja

O painel roda no computador da loja. Enquanto ele estiver ligado, o robô atende pelo WhatsApp.
Se o computador desligar ou dormir, o robô para (as mensagens ficam no celular para você).

## 1. Uma vez só: preparar o computador
1. Instale o **Node.js** (versão LTS) em https://nodejs.org. É só avançar até o fim.
2. Baixe a pasta do painel do GitHub (botão verde **Code** → **Download ZIP**) e descompacte em um lugar fácil, como a Área de Trabalho.
3. Deixe o computador sem dormir: no Windows, **Configurações → Sistema → Energia** → "Suspender" = **Nunca** (quando ligado na tomada).

## 2. Ligar o painel
- **Windows:** clique duas vezes em **Iniciar loja.bat**.
- **Mac:** clique duas vezes em **Iniciar loja.command** (na primeira vez, clique com o botão direito → Abrir).

Na primeira vez ele prepara tudo (alguns minutos) e pergunta:
- a **senha do painel**;
- se quer abrir **no celular** pelo Wi-Fi da loja. Se disser sim, a janela mostra o endereço (algo como `http://192.168.0.10:3000`) para digitar no navegador do celular.

O navegador abre sozinho no painel. **Não feche a janela preta**: fechar desliga o robô.

## 3. Conectar o WhatsApp (chip separado)
> Use só o chip separado da loja, nunca o seu número principal. Essa conexão não é oficial do WhatsApp e o número pode ser bloqueado.

1. No painel, clique em **WhatsApp** no menu da esquerda (ou Configurar → WhatsApp) e depois em **Mostrar QR Code**.
2. No celular do chip da loja: WhatsApp → **Configurações** (ou os três pontinhos) → **Dispositivos conectados** → **Conectar dispositivo**.
3. Aponte a câmera para o código. O botão do topo fica verde: **WhatsApp ligado**.

Da próxima vez que ligar o painel, ele entra sozinho, sem QR Code.

As conversas dos últimos 30 dias aparecem no painel **só na primeira leitura do QR Code**. Se você já tinha conectado antes e quer trazê-las, clique em **Desconectar** e leia o QR Code de novo.

> Atualizou o painel? Abra o **Iniciar loja** de novo: na primeira vez ele baixa o conversor de áudio (gratuito, uns 80 MB) que faz o áudio gravado chegar como áudio de voz.

## 4. Começar com calma: modo teste
Na mesma janela do WhatsApp, em **Modo teste**, coloque o seu número e de 1 ou 2 amigos.
O robô só responde a eles; os clientes de verdade ficam para você responder.
Quando gostar do resultado, apague os números e salve: o robô passa a atender todo mundo.

## Como ele se comporta
- Só responde quem chamou. Não responde grupo, status nem lista de transmissão.
- Não responde mensagem antiga (de antes de conectar).
- Se você responder um cliente pelo celular da loja ou pelo painel, o robô se cala naquela conversa.
- Se cair a internet, ele tenta de novo sozinho. Se o WhatsApp for desconectado pelo celular, aparece um aviso vermelho no painel para ler o QR Code de novo.
- As conversas do **Simulador** nunca vão para o WhatsApp.
- Gravar áudio pelo painel só funciona no navegador do próprio computador da loja, não pelo celular no Wi-Fi.
- Fotos de bike: vão as que você cadastrou (JPG ou PNG). Os desenhos das bikes de exemplo não são enviados.

## Cópia de segurança
Todo dia ele salva uma cópia de tudo em `data/copias` (ficam as 14 mais novas).
De vez em quando, copie essa pasta para um pendrive ou para o Google Drive.

## Para desligar
Feche a janela preta. Para trocar de chip, use **Desconectar este celular** na janela do WhatsApp.
