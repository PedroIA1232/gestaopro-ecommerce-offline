#!/bin/bash
# Mac: clique duas vezes para ligar o painel da loja.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Falta instalar o Node.js. Baixe a versão LTS em https://nodejs.org, instale e abra este arquivo de novo."
  read -r -p "Aperte Enter para fechar."; exit 1
fi
if [ ! -d node_modules/ffmpeg-static ]; then
  echo "Preparando o painel. Isso acontece só na primeira vez e leva alguns minutos..."
  npm install --omit=dev
fi
[ -f .env ] || node scripts/primeira-vez.js
[ -f .env ] || { read -r -p "Aperte Enter para fechar."; exit 1; }
(sleep 3; open http://localhost:3000) &
npm start
read -r -p "O painel parou. Aperte Enter para fechar."
