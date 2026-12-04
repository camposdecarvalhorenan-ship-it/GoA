# Due Diligence Golfo da América: publicação na Hostinger (via GitHub)

Esta pasta é a **raiz do repositório** e o conteúdo de `public_html` na Hostinger.

```
.htaccess           manda todo pedido para o gate.php
gate.php            login + entrega dos arquivos (PHP 7.4+)
config.sample.php   modelo; o config.php real NÃO vai para o GitHub
tools/gerar-config.js   cria o config.php (senha de acesso, com hash)
tools/gerar-token-mcp.js  cria o config-mcp.php e a URL do conector do Claude (ver "Servidor MCP")
app/                o app (index.html, app.js, data/, photos/), bloqueado para acesso direto
mcp/                servidor MCP: dá ao Claude acesso a todos os dados do app
```

## Antes de publicar: confidencialidade
- O app traz a lista de **ativos de interesse** (Baldpate, Petronius, Gulfstar 1 e os non-op). É informação de negociação. Por isso o repositório **tem que ser privado** e o site fica atrás de login (gate.php).
- As fotos de `app/photos/` (Petronius e Baldpate) são do Offshore Technology, com direitos autorais. Em repositório privado e site com login é uso interno; se preferir, apague os dois `.jpg` e a entrada deles em `app/photos/fotos.js`.
- A página carrega fontes do Google Fonts (`index.html`). Funciona, mas cada acesso é visível ao Google. Dá para embutir as fontes localmente se isso for um problema.

## Passo a passo

### 1. Criar a senha de acesso (no seu computador)
Um `config.php` já foi gerado nesta pasta com a senha combinada. Para trocar por outra, precisa do Node.js. Dentro desta pasta:

```powershell
node tools/gerar-config.js
```

Digite a senha de acesso (ela não aparece na tela; use 12 caracteres ou mais, pois senhas curtas são fáceis de adivinhar). Isso recria o `config.php` aqui. Ele já está no `.gitignore` e **não deve ir para o GitHub**.

### 2. Subir para o GitHub
Crie no GitHub um repositório **Private** vazio e rode, dentro desta pasta (troque a URL):

```powershell
git init -b main
```
```powershell
git add -A
```
```powershell
git status
```
Confira que **`config.php` não aparece** na lista. Depois:
```powershell
git commit -m "Publicação inicial"
```
```powershell
git remote add origin https://github.com/SEU-USUARIO/SEU-REPO.git
```
```powershell
git push -u origin main
```

Limites do GitHub: 100 MB por arquivo (o maior daqui tem 8 MB) e o repositório todo tem cerca de 38 MB. Está dentro.

### 3. Conectar na Hostinger
1. hPanel > seu site > **Avançado > Git** (o nome do menu pode variar).
2. Repositório: a URL SSH do GitHub (`git@github.com:SEU-USUARIO/SEU-REPO.git`), branch `main`, pasta de destino vazia (= `public_html`).
3. Como o repositório é privado, a Hostinger mostra uma **chave SSH pública**. No GitHub: repositório > Settings > **Deploy keys** > Add deploy key, cole a chave (somente leitura).
4. A pasta `public_html` precisa estar **vazia** no primeiro deploy (apague o `default.php` que vem de fábrica).
5. Clique em **Deploy**. Opcional: ative o deploy automático (webhook) para publicar a cada `git push`.

### 4. Enviar o config.php
No hPanel > **Gerenciador de Arquivos** > `public_html`, envie o `config.php` gerado no passo 1. Ele só existe no servidor e no seu computador.

### 5. Testar (nesta ordem)
1. Abra `https://seu-dominio/`: deve aparecer a tela **Acesso restrito**. Se aparecer "Acesso ainda não configurado", falta o config.php.
2. Digite a senha de acesso: o app abre e as abas carregam (Painel, Ativos, Mapa).
3. **Teste de bloqueio (importante):** numa janela anônima, abra `https://seu-dominio/app/data/meta.js`. Tem que dar **erro 403 ou a tela de login**, nunca o conteúdo do arquivo. Se mostrar o conteúdo, o `.htaccess` não está sendo lido: me avise antes de divulgar o endereço.
4. Clique em **Sair** (rodapé) e confirme que volta ao login.

## Atualizar o app depois
Gere os novos arquivos, copie para `app/` (por exemplo, `index.html`, `app.js`, `data/`), e rode `git add -A`, `git commit` e `git push`. Se o deploy automático estiver ligado, o site atualiza sozinho; senão, clique em Deploy na Hostinger. O navegador revalida os arquivos a cada acesso.

## Trocar a senha
Rode `node tools/gerar-config.js` de novo e reenvie o `config.php` pelo Gerenciador de Arquivos. As sessões abertas expiram em 12 horas.

## Problemas comuns
| Sintoma | Causa provável |
|---|---|
| "Acesso ainda não configurado" (503) | `config.php` não foi enviado ao servidor |
| "config.php inválido" (503) | Arquivo editado à mão; gere de novo com o script |
| Erro 500 | PHP abaixo de 7.4: no hPanel, em PHP Configuration, escolha 8.x |
| Login funciona, mas o app não carrega dados | `.htaccess` da raiz não foi publicado (arquivos que começam com ponto podem ter sido ignorados no upload) |
| Bloqueio de tentativas | 5 erros seguidos bloqueiam por 15 minutos |

## Observação técnica
O `gate.php` foi escrito sem poder ser executado na máquina de preparação (sem PHP instalado). Faça o roteiro de teste do passo 5 antes de compartilhar o endereço.

## Servidor MCP: usar a base no Claude (chat)

O site também é um **servidor MCP** (Model Context Protocol). Com ele o Claude consulta, durante a conversa, todos os dados do app: estruturas, leases e titularidade, produção, poços, dutos, campos e reservas, INCs e PINC, incidentes, investigações, penalidades, aprovações e desvios, custos de abandono, regulamentos, checklist do data room, matriz de risco e as carteiras de ativos de interesse.

**Requisito do `.htaccess` da raiz (o que fica só na Hostinger):** ele precisa mandar também os endereços `/mcp/...` para o `gate.php`. Se a regra já envia *todo* pedido ao gate (por exemplo `RewriteRule ^(.*)$ gate.php?p=$1 [QSA,L]`), não precisa mudar nada. A pasta `mcp/` traz o próprio `.htaccess` (`Require all denied`), que impede o acesso direto aos arquivos do servidor e à base.

Funciona na mesma hospedagem PHP: o `gate.php` encaminha `/mcp/...` para `mcp/server.php`. Na primeira chamada, o servidor converte `app/data/*.js` numa base SQLite (cerca de 60 MB, poucos segundos) e a refaz sozinho quando os arquivos de dados mudam. A base fica fora da pasta pública (`../goa-mcp-dados/`) quando a hospedagem permite; senão, em `mcp/var/`, bloqueada pelo `.htaccess`.

### Ativar
1. No seu computador, dentro desta pasta (troque pelo seu domínio):
   ```powershell
   node tools/gerar-token-mcp.js https://seu-dominio
   ```
   Isso cria o `config-mcp.php` (só com o hash do token) e mostra a **URL do conector**, no formato `https://seu-dominio/mcp/<token>`. Guarde a URL como uma senha: quem a tiver lê todos os dados. Ela não é gravada em lugar nenhum.
2. Envie o `config-mcp.php` para `public_html` pelo Gerenciador de Arquivos, como o `config.php`. Ele está no `.gitignore` e não vai para o GitHub.
3. Abra `https://seu-dominio/mcp/<token>/status` no navegador. Deve responder `"status":"rebuilt"` (base criada) ou `"ok"`. Repita após cada atualização dos dados para já deixar a base pronta. Para forçar a reconstrução, abra `.../mcp/<token>/rebuild`.
4. No Claude (claude.ai): **Configurações > Conectores > Adicionar conector personalizado**, cole a URL do passo 1 e salve. Em planos Team/Enterprise, quem adiciona é o administrador da organização. Depois, na conversa, ative o conector no menu de ferramentas.
5. Teste perguntando, por exemplo: "Use o GoA e faça a due diligence do Baldpate", "Compare a exposição de abandono dos alvos" ou "Quais operadores têm mais estruturas ociosas?".

### Ferramentas disponíveis
| Ferramenta | Para quê |
|---|---|
| `visao_geral` | datas, contagens, carteiras de interesse, dicionários de códigos |
| `buscar_ativos` | localizar plataformas por nome, área/bloco, lease, campo, operador ou carteira |
| `ficha_ativo` | dossiê completo de uma plataforma, como a ficha do app, com sinais de atenção |
| `consultar_lease`, `consultar_campo`, `consultar_operador` | aprofundar por lease, campo ou empresa |
| `buscar_incidentes`, `buscar_incs`, `consultar_pinc`, `buscar_penalidades`, `buscar_cfr` | segurança, fiscalização e regulamentos |
| `matriz_risco` | notas sugeridas da matriz de exposição (aba GRIS) |
| `conteudo_referencia` | textos regulatórios, data room, normas, estudos técnicos, fotos |
| `esquema` + `consulta_sql` | qualquer outra pergunta, em SQL somente leitura sobre todas as tabelas |
| `dados_brutos` | registro original de qualquer conjunto de dados |

O que fica só no navegador de cada usuário (avaliações salvas da matriz de risco, progresso do checklist do data room, listas personalizadas) não chega ao servidor e por isso não aparece no MCP.

### Atualizar e revogar
- Novos dados em `app/data/`: nada a fazer além do deploy; abra `/status` para reconstruir a base na hora.
- Mudou `app/app.js`, `app/index.html` ou `app/photos/fotos.js`: rode `node tools/extrair-conteudo-app.js` para atualizar `mcp/conteudo_app.json` (textos, checklists, carteiras) e faça commit.
- Trocar ou revogar o acesso: rode `node tools/gerar-token-mcp.js` de novo, reenvie o `config-mcp.php` e atualize a URL no Claude. A URL antiga deixa de funcionar na hora.

### Segurança
- A URL com o token dá acesso de leitura a tudo, inclusive à lista de ativos de interesse. Não compartilhe em chat, e-mail ou documento.
- O token aparece nos logs de acesso do servidor (está no caminho da URL). Clientes que aceitam cabeçalho podem usar `https://seu-dominio/mcp` com `Authorization: Bearer <token>`.
- Quando o conector está ativo numa conversa, o conteúdo consultado passa a fazer parte dessa conversa no Claude.
- Teste de bloqueio: `https://seu-dominio/mcp/qualquer-coisa/status` tem que responder 401, e `https://seu-dominio/mcp/server.php` não pode mostrar código.

| Sintoma no MCP | Causa provável |
|---|---|
| 503 "MCP não configurado" | `config-mcp.php` não foi enviado |
| 401 | URL/token errado, ou `config-mcp.php` de outra geração |
| 500 em `/status` com "Sem permissão de escrita" | pasta sem escrita: defina `'db_path'` no `config-mcp.php` para uma pasta gravável fora de `public_html` |
| 500 por memória | a construção usa cerca de 130 MB; suba o `memory_limit` no hPanel (PHP Configuration) |
| Claude não lista o conector | a URL precisa ser HTTPS pública; confira `/status` no navegador |
