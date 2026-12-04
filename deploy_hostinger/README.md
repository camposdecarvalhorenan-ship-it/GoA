# Due Diligence Golfo da América: publicação na Hostinger (via GitHub)

Esta pasta é a **raiz do repositório** e o conteúdo de `public_html` na Hostinger.

```
.htaccess           manda todo pedido para o gate.php
gate.php            login + entrega dos arquivos (PHP 7.4+)
config.sample.php   modelo; o config.php real NÃO vai para o GitHub
tools/gerar-config.js   cria o config.php (senha de acesso, com hash)
app/                o app (index.html, app.js, data/, photos/), bloqueado para acesso direto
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
