// Junta painel + robô num único arquivo HTML que roda sozinho no navegador (demonstração).
// Uso: npm run demo  -> dist/painel-demo.html
import fs from 'node:fs';
import { build } from 'esbuild';

const r = await build({ entryPoints: ['demo/entrada.js'], bundle: true, format: 'iife', target: 'es2022', write: false, minify: false });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// Fontes entram dentro do arquivo (a demonstração não tem pasta /fontes).
const css = fs.readFileSync('public/estilo.css', 'utf8')
  .replace(/url\(\/fontes\/([\w.-]+\.woff2)\)/g, (_, nome) => `url(data:font/woff2;base64,${fs.readFileSync(`public/fontes/${nome}`).toString('base64')})`);
let html = fs.readFileSync('public/index.html', 'utf8');
html = html.replace('<title>Painel da loja</title>', '<title>Painel da loja de bikes (demonstração)</title>\n  <meta name="claude:search" content="Demonstração de um painel para loja de bicicletas que vende pelo WhatsApp. Mostra conversas atendidas por um robô, um simulador para conversar como cliente, um CRM com etapas de venda, o cadastro de bikes com preço à vista e parcelado e as respostas automáticas. Visual de oficina: cinza asfalto, amarelo refletivo e azul cobalto, letras estreitas.">');
html = html.replace(/\s*<link rel="preload"[^>]*>/g, '');
html = html.replace('<link rel="stylesheet" href="/estilo.css">', () => `<style>\n${css}\n</style>`);
html = html.replace('<script type="module" src="/painel.js"></script>', () => `<script>\n${js}\n</script>`);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/painel-demo.html', html);
console.log(`dist/painel-demo.html (${Math.round(html.length / 1024)} KB)`);
