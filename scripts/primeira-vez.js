// Configuração da primeira vez: cria o arquivo .env com a senha do painel.
// Uso: node scripts/primeira-vez.js  (os arquivos "Iniciar loja" chamam sozinhos)
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destino = path.join(RAIZ, '.env');
const [maior, menor] = process.versions.node.split('.').map(Number);
if (maior < 22 || (maior === 22 && menor < 13)) {
  console.log(`Este computador tem o Node ${process.versions.node}. Instale o Node 22 (ou mais novo) em https://nodejs.org e abra de novo.`);
  process.exit(1);
}
if (fs.existsSync(destino)) {
  console.log('O painel já está configurado (arquivo .env). Para mudar a senha, edite o .env.');
  process.exit(0);
}
const rl = readline.createInterface({ input: process.stdin });
const linhas = rl[Symbol.asyncIterator]();
const perguntar = async (texto) => {
  process.stdout.write(texto);
  const r = await linhas.next();
  if (r.done) { console.log('\nConfiguração cancelada.'); process.exit(1); }
  return r.value;
};
console.log('\nConfiguração do painel da loja (só na primeira vez)\n');
let senha = '';
while (senha.length < 6) {
  senha = (await perguntar('Escolha a senha do painel (pelo menos 6 letras ou números): ')).trim();
  if (senha.length < 6) console.log('Senha curta demais.');
}
const cel = (await perguntar('Quer abrir o painel também no celular, pelo Wi-Fi da loja? (s/n): ')).trim().toLowerCase();
rl.close();
const modelo = fs.readFileSync(path.join(RAIZ, '.env.example'), 'utf8');
const texto = modelo
  .replace(/^PAINEL_SENHA=.*$/m, `PAINEL_SENHA=${senha.replace(/[\r\n]/g, '')}`)
  .replace(/^HOST=.*$/m, `HOST=${cel.startsWith('s') ? '0.0.0.0' : '127.0.0.1'}`);
fs.writeFileSync(destino, texto, { mode: 0o600 });
console.log('\nPronto! Configuração salva no arquivo .env.\n');
