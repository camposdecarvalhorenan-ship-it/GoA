<?php
/*
 * Portão de acesso do app "Due Diligence Golfo da América".
 * Todo pedido ao site passa por aqui (ver .htaccess). Sem login, nada do app é entregue.
 * Os arquivos reais ficam em /app, que o servidor bloqueia para acesso direto (app/.htaccess).
 * Compatível com PHP 7.4+.
 */

$APP_DIR = __DIR__ . '/app';
$CFG_FILE = __DIR__ . '/config.php';

header('X-Robots-Tag: noindex, nofollow, noarchive');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: SAMEORIGIN');

/* Servidor MCP (Claude): /mcp/<token>. Autenticação própria por token, sem a sessão de login. */
$mcpPath = isset($_GET['p']) ? ltrim(str_replace('\\', '/', (string)$_GET['p']), '/') : '';
if ($mcpPath === 'mcp' || strpos($mcpPath, 'mcp/') === 0) {
    define('GOA_GATE', 1);
    require __DIR__ . '/mcp/server.php';
    goa_mcp_handle($mcpPath);
    exit;
}

function fail($code, $msg)
{
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    echo $msg;
    exit;
}

if (!is_file($CFG_FILE)) {
    fail(503, "Acesso ainda nao configurado: envie o arquivo config.php para a pasta do site (veja o README).");
}
$cfg = require $CFG_FILE;
if (!is_array($cfg) || empty($cfg['salt']) || empty($cfg['hash']) || empty($cfg['iter'])) {
    fail(503, 'config.php invalido. Gere de novo com: node tools/gerar-config.js');
}

$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
session_name('goadd');
session_set_cookie_params(array('lifetime' => 0, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Lax'));
session_start();

$base = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/') . '/';
$p = isset($_GET['p']) ? (string)$_GET['p'] : '';
$p = ltrim(str_replace('\\', '/', $p), '/');

/* sair */
if ($p === 'logout') {
    $_SESSION = array();
    session_destroy();
    header('Location: ' . $base);
    exit;
}

$MAX_AGE = 12 * 3600; /* sessão expira em 12 h */
$authed = !empty($_SESSION['ok']) && isset($_SESSION['t']) && (time() - (int)$_SESSION['t']) < $MAX_AGE;

/* ---------- login ---------- */
$error = '';
if (!$authed && $_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['pw'], $_POST['csrf'])) {
    $tf = sys_get_temp_dir() . '/goadd_' . md5(isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '') . '.json';
    $th = is_file($tf) ? json_decode((string)file_get_contents($tf), true) : null;
    if (!is_array($th)) {
        $th = array('n' => 0, 't' => 0);
    }
    if ($th['n'] >= 5 && (time() - (int)$th['t']) < 900) {
        $error = 'Muitas tentativas. Aguarde 15 minutos.';
    } elseif (!isset($_SESSION['csrf']) || !hash_equals((string)$_SESSION['csrf'], (string)$_POST['csrf'])) {
        $error = 'Sessao expirada. Tente de novo.';
    } else {
        $calc = hash_pbkdf2('sha256', (string)$_POST['pw'], (string)$cfg['salt'], (int)$cfg['iter'], 64, false);
        if (hash_equals((string)$cfg['hash'], $calc)) {
            session_regenerate_id(true);
            $_SESSION['ok'] = 1;
            $_SESSION['t'] = time();
            if (is_file($tf)) {
                @unlink($tf);
            }
            header('Location: ' . $base . $p);
            exit;
        }
        $th['n'] = ((time() - (int)$th['t']) < 900 ? $th['n'] : 0) + 1;
        $th['t'] = time();
        @file_put_contents($tf, json_encode($th));
        usleep(700000);
        $error = 'Senha incorreta.';
    }
}

if (!$authed) {
    $ext0 = strtolower(pathinfo($p, PATHINFO_EXTENSION));
    if ($ext0 !== '' && $ext0 !== 'html') {
        fail(401, 'Acesso restrito. Faca login em ' . $base);
    }
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    }
    $csrf = $_SESSION['csrf'];
    session_write_close();
    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    ?><!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Acesso restrito</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#10191e);--ink:light-dark(#121212,#e9eef1);--mut:light-dark(#5a6268,#9aa8b0);--red:#e3120b;--rule:light-dark(#d5dde1,#2a3a43);--pn:light-dark(#e3ecf0,#18252c)}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 Inter,system-ui,sans-serif;padding:16px}
form{width:min(380px,100%);background:var(--pn);padding:26px 24px;border-top:3px solid var(--red)}
.tab{display:inline-block;background:var(--red);color:#fff;font-weight:600;font-size:13px;padding:3px 9px;margin-bottom:12px}
h1{font:600 24px/1.15 Georgia,serif;margin:0 0 6px}
p{color:var(--mut);font-size:14px;margin:0 0 16px}
label{display:block;font-size:13px;color:var(--mut);margin:12px 0 4px}
input{width:100%;font:inherit;font-size:16px;color:var(--ink);background:var(--bg);border:1px solid var(--rule);border-radius:3px;min-height:44px;padding:8px 10px}
button{margin-top:18px;width:100%;min-height:44px;border:0;border-radius:3px;background:var(--ink);color:var(--bg);font:inherit;font-weight:600;font-size:16px;cursor:pointer}
label.sh{display:flex;align-items:center;gap:8px;margin-top:10px;color:var(--ink);font-size:14px}
label.sh input{width:18px;min-height:18px;padding:0}
.err{margin-top:14px;border-left:4px solid var(--red);padding:6px 10px;font-size:14px;background:var(--bg)}
</style>
</head>
<body>
<form method="post" autocomplete="on">
<span class="tab">Due diligence · Golfo da América</span>
<h1>Acesso restrito</h1>
<p>Digite a senha de acesso para abrir o painel.</p>
<input type="hidden" name="csrf" value="<?php echo htmlspecialchars($csrf, ENT_QUOTES, 'UTF-8'); ?>">
<label for="pw">Senha de acesso</label>
<input id="pw" name="pw" type="password" autocomplete="current-password" required autofocus>
<label class="sh"><input type="checkbox" id="sh" onchange="document.getElementById('pw').type=this.checked?'text':'password'"> Mostrar senha</label>
<?php if ($error !== '') { ?><div class="err" role="alert"><?php echo htmlspecialchars($error, ENT_QUOTES, 'UTF-8'); ?></div><?php } ?>
<button type="submit">Entrar</button>
</form>
</body>
</html>
<?php
    exit;
}

/* ---------- autenticado: entrega do arquivo do app ---------- */
session_write_close(); /* libera a sessão para os pedidos paralelos dos arquivos de dados */

$rel = $p === '' ? 'index.html' : $p;
if (strpos($rel, "\0") !== false) {
    fail(400, 'Pedido invalido');
}
if (substr($rel, -1) === '/') {
    $rel .= 'index.html';
}
if ($rel === 'gate.php' || basename($rel)[0] === '.') {
    fail(403, 'Proibido');
}
$root = realpath($APP_DIR);
$full = realpath($APP_DIR . '/' . $rel);
if ($root === false || $full === false || strpos($full, $root . DIRECTORY_SEPARATOR) !== 0 || !is_file($full)) {
    fail(404, 'Nao encontrado');
}

$types = array(
    'html' => 'text/html; charset=utf-8',
    'js' => 'application/javascript; charset=utf-8',
    'css' => 'text/css; charset=utf-8',
    'json' => 'application/json; charset=utf-8',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'gif' => 'image/gif',
    'webp' => 'image/webp',
    'svg' => 'image/svg+xml',
    'ico' => 'image/x-icon',
);
$ext = strtolower(pathinfo($full, PATHINFO_EXTENSION));
if (!isset($types[$ext])) {
    fail(403, 'Tipo de arquivo nao permitido');
}

$mtime = filemtime($full);
$etag = '"' . md5($mtime . '-' . filesize($full)) . '"';
header('Content-Type: ' . $types[$ext]);
header('Cache-Control: private, no-cache'); /* sempre revalida; 304 é barato */
header('ETag: ' . $etag);
header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $mtime) . ' GMT');
header('Vary: Accept-Encoding');

if (isset($_SERVER['HTTP_IF_NONE_MATCH']) && trim($_SERVER['HTTP_IF_NONE_MATCH']) === $etag) {
    http_response_code(304);
    exit;
}

if (function_exists('ini_get') && ini_get('zlib.output_compression')) {
    @ini_set('zlib.output_compression', '0');
}
$text = in_array($ext, array('html', 'js', 'css', 'json', 'svg'), true);
$acceptGz = isset($_SERVER['HTTP_ACCEPT_ENCODING']) && strpos($_SERVER['HTTP_ACCEPT_ENCODING'], 'gzip') !== false;
if ($text && $acceptGz && function_exists('gzencode')) {
    $gz = gzencode((string)file_get_contents($full), 6);
    if ($gz !== false) {
        header('Content-Encoding: gzip');
        header('Content-Length: ' . strlen($gz));
        if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') {
            echo $gz;
        }
        exit;
    }
}
header('Content-Length: ' . filesize($full));
if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') {
    readfile($full);
}
exit;
