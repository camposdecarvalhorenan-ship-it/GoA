#!/usr/bin/env node
/*
 * Gera o config.php com a senha de acesso (hash PBKDF2-SHA256) usado pelo gate.php.
 * Uso:  node tools/gerar-config.js
 * A senha é digitada no terminal (não aparece na tela) e NUNCA é gravada em texto puro.
 * O config.php gerado fica na raiz do projeto, está no .gitignore e deve ser enviado
 * ao servidor pelo Gerenciador de Arquivos da Hostinger (não pelo GitHub).
 */
const readline = require('readline');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ITER = 200000;
const out = path.join(__dirname, '..', 'config.php');

function ask(rl, q) {
  return new Promise(res => {
    rl.question(q, a => { process.stdout.write('\n'); res(a); });
    rl._writeToOutput = () => {}; // depois do prompt impresso, não ecoa o que é digitado
  });
}

function build(pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  // equivale a hash_pbkdf2('sha256', senha, salt, iter, 64, false) no PHP
  const hash = crypto.pbkdf2Sync(pass, salt, ITER, 32, 'sha256').toString('hex');
  return [
    '<?php',
    '// Gerado por tools/gerar-config.js. NAO versionar (esta no .gitignore).',
    'return array(',
    "    'salt' => '" + salt + "',",
    "    'iter' => " + ITER + ',',
    "    'hash' => '" + hash + "',",
    ');',
    '',
  ].join('\n');
}

(async () => {
  // Modo não interativo: GOA_PASS e opcionalmente GOA_OUT
  if (process.env.GOA_PASS) {
    const o = process.env.GOA_OUT || out;
    fs.writeFileSync(o, build(process.env.GOA_PASS));
    console.log('config gerado em', o);
    return;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const p1 = await ask(rl, 'Senha de acesso: ');
  rl._writeToOutput = s => process.stdout.write(s);
  const p2 = await ask(rl, 'Repita a senha: ');
  rl.close();
  if (!p1) { console.error('Senha vazia.'); process.exit(1); }
  if (p1 !== p2) { console.error('As senhas não conferem.'); process.exit(1); }
  if (p1.length < 12) console.warn('Aviso: senha com menos de 12 caracteres é fácil de adivinhar.');
  fs.writeFileSync(out, build(p1));
  console.log('config.php criado em: ' + out);
  console.log('Envie esse arquivo para a raiz do site pelo Gerenciador de Arquivos da Hostinger. Não o envie ao GitHub.');
})();
