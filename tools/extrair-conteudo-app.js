#!/usr/bin/env node
/*
 * Extrai o conteúdo fixo do app (tabelas regulatórias, checklist do data room, matriz de risco,
 * listas de ativos de interesse, dicionários de códigos, fotos e textos das abas) para
 * mcp/conteudo_app.json, que o servidor MCP inclui na base.
 * Rode depois de alterar app/app.js, app/index.html ou app/photos/fotos.js:
 *     node tools/extrair-conteudo-app.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app', 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'app', 'index.html'), 'utf8');

/* Lê o literal que segue "const NOME = " contando colchetes/chaves (respeitando strings). */
function literal(name) {
  const m = new RegExp('\\bconst ' + name + ' = ').exec(appJs);
  if (!m) return undefined;
  let i = m.index + m[0].length, depth = 0, q = null;
  const start = i;
  for (; i < appJs.length; i++) {
    const c = appJs[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '[' || c === '{' || c === '(') depth++;
    else if (c === ']' || c === '}' || c === ')') { depth--; if (depth === 0) { i++; break; } }
    else if (depth === 0 && c === ';') break;
  }
  try { return vm.runInNewContext('(' + appJs.slice(start, i) + ')'); } catch (e) { return undefined; }
}

const DICT = ['TYPE', 'WST', 'PST', 'LST', 'ASG', 'ENF', 'FST', 'FCL', 'DRV', 'FTY', 'PLA', 'PFA', 'PTY', 'APM'];
const out = {
  _sobre: 'Conteúdo fixo extraído de app/app.js, app/index.html e app/photos/fotos.js por tools/extrair-conteudo-app.js.',
  dicionarios: {},
  carteiras: literal('PRESETS'),
  orgaos_reguladores: {colunas: ['Órgão', 'Vinculação', 'Competência', 'Regulamento', 'Equivalente no Brasil'], linhas: literal('AG')},
  etapas_transferencia: {colunas: ['Etapa', 'O que é', 'Órgão', 'Base legal'], linhas: literal('TR')},
  meio_ambiente: {colunas: ['Norma', 'Aplicação', 'Órgão', 'Equivalente no Brasil'], linhas: literal('ENV')},
  legislacao_base: {colunas: ['Lei', 'Citação', 'Objeto'], linhas: literal('LAW')},
  sems_x_sgso: {descricao: 'Seção do 30 CFR 250 Subpart S -> prática de gestão do SGSO (Resolução ANP 43/2007) mais próxima', mapa: literal('SGSO')},
  estudos_tecnicos: {colunas: ['Estudo', 'Obrigação (R regulatório, C condicional, D due diligence)', 'Para que serve'], linhas: literal('ST')},
  normas_tecnicas: {colunas: ['Norma', 'Assunto'], linhas: literal('STD')},
  matriz_risco: {
    descricao: 'Matriz de exposição do ativo (aba GRIS): notas 0 a 100 por dimensão (0 = sem deficiência), média ponderada. Faixas: >=75 crítica, >=50 alta, >=25 moderada, abaixo baixa. Pesos propostos pela ferramenta, não pelo BSEE/BOEM.',
    dimensoes: {colunas: ['Código', 'Dimensão', 'Peso'], linhas: literal('DIM')},
    condicoes_criticas: literal('RF'),
  },
  data_room: {colunas: ['Pacote', 'Tema', 'Documentos'], linhas: literal('VDR'), status_possiveis: literal('VST')},
};
DICT.forEach(k => { out.dicionarios[k] = literal(k); });
out.dicionarios._legenda = {TYPE: 'tipo de estrutura', WST: 'status de poço', PST: 'status de duto', LST: 'status de lease', ASG: 'tipo de cessão', ENF: 'medida do INC (W/C/S)', FST: 'status de campo', FCL: 'classe de campo', DRV: 'mecanismo de produção', FTY: 'tipo de campo', PLA: 'região', PFA: 'decisão de plano', PTY: 'tipo de plano', APM: 'operação APM'};

/* Fotos cadastradas (window.PHOTOS) */
try {
  const ctx = {window: {}};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'app', 'photos', 'fotos.js'), 'utf8'), ctx);
  out.fotos = ctx.window.PHOTOS || ctx.PHOTOS || null;
} catch (e) { out.fotos = null; }

/* Textos das abas (HTML -> texto simples) */
const strip = s => s.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '')
  .replace(/<(br|\/p|\/li|\/h\d|\/dd|\/div|\/tr)>/gi, '\n').replace(/<dt>/gi, '\n• ').replace(/<li>/gi, '\n- ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').replace(/\n{2,}/g, '\n').trim();
out.textos_abas = {};
const re = /<section class="view band" id="v-([a-z]+)">([\s\S]*?)<\/section>/g;
let m;
while ((m = re.exec(html))) out.textos_abas[m[1]] = strip(m[2]);

const missing = Object.entries(out).filter(([, v]) => v === undefined || (v && v.linhas === undefined && typeof v === 'object' && 'linhas' in v)).map(([k]) => k);
fs.writeFileSync(path.join(root, 'mcp', 'conteudo_app.json'), JSON.stringify(out, null, 1));
console.log('mcp/conteudo_app.json gerado' + (missing.length ? ' (sem: ' + missing.join(', ') + ')' : ''));
