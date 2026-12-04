#!/usr/bin/env node
/*
 * Gera o token de acesso do servidor MCP e o arquivo config-mcp.php (só o hash SHA-256 do token fica no arquivo).
 * Uso:  node tools/gerar-token-mcp.js  [https://seu-dominio]
 * Mostra a URL completa do conector para colar no Claude (Configurações > Conectores > Adicionar conector personalizado).
 * Guarde a URL como uma senha: quem a tiver acessa todos os dados. Para revogar, rode de novo e reenvie o config-mcp.php.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const token = crypto.randomBytes(32).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hash = crypto.createHash('sha256').update(token).digest('hex');
const out = process.env.GOA_OUT || path.join(__dirname, '..', 'config-mcp.php');
fs.writeFileSync(out, [
  '<?php',
  '// Gerado por tools/gerar-token-mcp.js. NAO versionar (esta no .gitignore).',
  '// Guarda apenas o hash do token do conector MCP.',
  'return array(',
  "    'token_sha256' => '" + hash + "',",
  "    // 'db_path' => '/caminho/fora/do/public_html/goa.sqlite', // opcional",
  ');',
  '',
].join('\n'));
const base = (process.argv[2] || 'https://SEU-DOMINIO').replace(/\/+$/, '');
console.log('config-mcp.php criado em: ' + out);
console.log('\nURL do conector MCP (guarde em local seguro; ela não é gravada em lugar nenhum):\n');
console.log('  ' + base + '/mcp/' + token + '\n');
console.log('Teste da base depois do deploy:  ' + base + '/mcp/' + token + '/status');
