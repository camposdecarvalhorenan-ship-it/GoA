<?php
/*
 * Configuração, localização e abertura da base SQLite do MCP.
 * A base é gerada a partir de app/data/*.js e refeita sozinha quando esses arquivos mudam.
 */

require_once __DIR__ . '/build.php';

function goa_root()
{
    return dirname(__DIR__, 2);
}

function goa_mcp_config()
{
    static $cfg = null;
    if ($cfg === null) {
        $f = goa_root() . '/config-mcp.php';
        $cfg = is_file($f) ? require $f : array();
        if (!is_array($cfg)) {
            $cfg = array();
        }
    }
    return $cfg;
}

/* Onde fica a base. Preferência: fora da pasta pública (pai de public_html). */
function goa_db_path()
{
    $cfg = goa_mcp_config();
    if (!empty($cfg['db_path'])) {
        return $cfg['db_path'];
    }
    $parent = dirname(goa_root());
    $out = $parent . '/goa-mcp-dados';
    if ((is_dir($out) && is_writable($out)) || (!is_dir($out) && is_writable($parent) && @mkdir($out, 0750))) {
        return $out . '/goa.sqlite';
    }
    $in = goa_root() . '/mcp/var';
    if (!is_dir($in)) {
        @mkdir($in, 0750);
    }
    return $in . '/goa.sqlite';
}

function goa_data_dir()
{
    return goa_root() . '/app/data';
}

function goa_db_signature_of($path)
{
    if (!is_file($path)) {
        return null;
    }
    try {
        $db = new PDO('sqlite:' . $path);
        $v = $db->query("SELECT valor FROM info WHERE chave='assinatura'")->fetchColumn();
        return $v === false ? null : $v;
    } catch (Exception $e) {
        return null;
    }
}

/* Garante a base atualizada; devolve array(status, mensagem). */
function goa_ensure_db($force = false)
{
    $path = goa_db_path();
    $want = goa_data_signature(goa_data_dir());
    if (!$force && goa_db_signature_of($path) === $want) {
        return array('ok', 'base em dia');
    }
    $lock = fopen($path . '.lock', 'c');
    if ($lock === false) {
        throw new RuntimeException('Sem permissão de escrita para a base em ' . dirname($path));
    }
    flock($lock, LOCK_EX);
    try {
        if ($force || goa_db_signature_of($path) !== $want) {
            goa_build(goa_data_dir(), $path);
            return array('rebuilt', 'base reconstruída');
        }
        return array('ok', 'base em dia (construída por outro pedido)');
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/* Conexão somente leitura. */
function goa_db()
{
    static $db = null;
    if ($db) {
        return $db;
    }
    goa_ensure_db();
    $path = goa_db_path();
    $opts = array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC);
    if (defined('PDO::SQLITE_ATTR_OPEN_FLAGS')) {
        $opts[PDO::SQLITE_ATTR_OPEN_FLAGS] = PDO::SQLITE_OPEN_READONLY;
    }
    $db = new PDO('sqlite:' . $path, null, null, $opts);
    $db->exec('PRAGMA query_only = ON');
    $db->sqliteCreateFunction('norm_emp', 'goa_norm', 1);
    return $db;
}

/* Normaliza nome de empresa (mesma regra do app). */
function goa_norm($n)
{
    $s = strtolower((string)$n);
    $s = preg_replace('/[.,&()]/', ' ', $s);
    $s = preg_replace('/\b(inc|llc|l l c|lp|l p|corporation|corp|company|co|ltd|limited|the|usa|u s a|operating|offshore|energy|oil|gas|exploration|production|e p|petroleum|of|and)\b/', ' ', $s);
    return trim(preg_replace('/\s+/', ' ', $s));
}
