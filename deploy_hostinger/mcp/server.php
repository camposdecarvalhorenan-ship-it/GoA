<?php
/*
 * Servidor MCP (Model Context Protocol) da base GoA, transporte "Streamable HTTP" sem estado:
 * cada POST traz uma mensagem JSON-RPC e recebe a resposta em application/json.
 * Chamado pelo gate.php para caminhos que começam com "mcp" (ver goa_mcp_handle()).
 *
 * URL do conector:  https://SEU-DOMINIO/mcp/<TOKEN>
 *   - POST  /mcp/<TOKEN>          mensagens MCP (initialize, tools/list, tools/call, ping)
 *   - GET   /mcp/<TOKEN>/status   verifica e, se preciso, (re)constrói a base; útil após cada deploy
 *   - GET   /mcp/<TOKEN>/rebuild  força a reconstrução da base
 * O token também pode ir no cabeçalho  Authorization: Bearer <TOKEN>  com a URL /mcp.
 * Compatível com PHP 7.4+.
 */

if (!defined('GOA_GATE')) {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/lib/tools.php';

const GOA_MCP_VERSION = '1.0.0';
const GOA_MCP_PROTOCOLS = array('2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05');

function goa_mcp_out($code, $body, $type = 'application/json; charset=utf-8')
{
    http_response_code($code);
    header('Content-Type: ' . $type);
    header('Cache-Control: no-store');
    if ($body !== null) {
        echo is_string($body) ? $body : json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    }
    exit;
}

function goa_mcp_instructions()
{
    return 'Base de due diligence de ativos offshore do Golfo da América (EUA), com dados públicos do BSEE, BOEM e eCFR: '
        . 'plataformas, leases e titularidade, produção, poços, dutos, campos e reservas, INCs e PINC, incidentes, investigações, penalidades, '
        . 'aprovações/desvios, custos de abandono, regulamentos e o conteúdo de referência do app (regulatório, data room, matriz de risco). '
        . 'Comece por visao_geral. Para um ativo: buscar_ativos e depois ficha_ativo. Para perguntas analíticas use esquema e consulta_sql (SQLite somente leitura). '
        . 'Datas são inteiros AAAAMMDD. Cite que são dados públicos e que a ferramenta é de triagem (não substitui auditoria nem parecer jurídico). '
        . 'A lista de ativos de interesse (carteiras) é informação confidencial de negociação.';
}

function goa_mcp_dispatch($msg)
{
    if (!is_array($msg) || ($msg['jsonrpc'] ?? null) !== '2.0' || !isset($msg['method'])) {
        if (is_array($msg) && array_key_exists('id', $msg) && (isset($msg['result']) || isset($msg['error']))) {
            return null; /* resposta do cliente a algo que não pedimos: ignora */
        }
        return array('jsonrpc' => '2.0', 'id' => $msg['id'] ?? null, 'error' => array('code' => -32600, 'message' => 'Invalid Request'));
    }
    $isNote = !array_key_exists('id', $msg);
    $id = $msg['id'] ?? null;
    $params = isset($msg['params']) && is_array($msg['params']) ? $msg['params'] : array();
    $ok = function ($r) use ($id) {
        return array('jsonrpc' => '2.0', 'id' => $id, 'result' => $r);
    };
    $err = function ($c, $m) use ($id) {
        return array('jsonrpc' => '2.0', 'id' => $id, 'error' => array('code' => $c, 'message' => $m));
    };
    switch ($msg['method']) {
        case 'initialize':
            $want = (string)($params['protocolVersion'] ?? '');
            return $ok(array(
                'protocolVersion' => in_array($want, GOA_MCP_PROTOCOLS, true) ? $want : GOA_MCP_PROTOCOLS[0],
                'capabilities' => array('tools' => array('listChanged' => false)),
                'serverInfo' => array('name' => 'goa-due-diligence', 'title' => 'GoA · Due Diligence Golfo da América', 'version' => GOA_MCP_VERSION),
                'instructions' => goa_mcp_instructions(),
            ));
        case 'ping':
            return $isNote ? null : $ok(new stdClass());
        case 'tools/list':
            $list = array();
            foreach (goa_tools() as $name => $t) {
                $list[] = array(
                    'name' => $name,
                    'title' => ucfirst(str_replace('_', ' ', $name)),
                    'description' => $t[0],
                    'inputSchema' => $t[1],
                    'annotations' => array('readOnlyHint' => true, 'destructiveHint' => false, 'idempotentHint' => true, 'openWorldHint' => false),
                );
            }
            return $ok(array('tools' => $list));
        case 'tools/call':
            $name = (string)($params['name'] ?? '');
            if (!array_key_exists($name, goa_tools())) {
                return $err(-32602, "Unknown tool: $name");
            }
            try {
                $res = goa_call_tool($name, $params['arguments'] ?? array());
                $txt = json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PRESERVE_ZERO_FRACTION);
                $max = 200000;
                if (strlen($txt) > $max) {
                    $txt = (function_exists('mb_strcut') ? mb_strcut($txt, 0, $max, 'UTF-8') : substr($txt, 0, $max)) . "\n[... resposta truncada em " . $max . ' bytes: reduza limite/limite_itens, escolha secoes ou use consulta_sql com agregação]';
                }
                return $ok(array('content' => array(array('type' => 'text', 'text' => $txt)), 'isError' => false));
            } catch (GoaToolError $e) {
                return $ok(array('content' => array(array('type' => 'text', 'text' => $e->getMessage())), 'isError' => true));
            } catch (Throwable $e) {
                error_log('goa-mcp: ' . $e);
                return $ok(array('content' => array(array('type' => 'text', 'text' => 'Erro interno: ' . $e->getMessage())), 'isError' => true));
            }
        case 'resources/list':
            return $ok(array('resources' => array()));
        case 'resources/templates/list':
            return $ok(array('resourceTemplates' => array()));
        case 'prompts/list':
            return $ok(array('prompts' => array()));
        default:
            if ($isNote) {
                return null; /* notifications/initialized, notifications/cancelled etc. */
            }
            return $err(-32601, 'Method not found: ' . $msg['method']);
    }
}

/* $p = caminho depois do domínio, ex.: "mcp/abc123" ou "mcp/abc123/status" */
function goa_mcp_handle($p)
{
    header('X-Robots-Tag: noindex, nofollow');
    $cfg = goa_mcp_config();
    if (empty($cfg['token_sha256'])) {
        goa_mcp_out(503, array('error' => 'MCP não configurado: gere o config-mcp.php com  node tools/gerar-token-mcp.js  e envie ao servidor.'));
    }
    $seg = array_values(array_filter(explode('/', $p), 'strlen'));
    $token = $seg[1] ?? '';
    $action = $seg[2] ?? '';
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
    if ($token === '' && preg_match('/^Bearer\s+(\S+)$/i', $auth, $m)) {
        $token = $m[1];
    }
    if ($token === '' || !hash_equals((string)$cfg['token_sha256'], hash('sha256', $token))) {
        usleep(300000);
        goa_mcp_out(401, array('error' => 'Token inválido ou ausente.'));
    }
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($action === 'status' || $action === 'rebuild') {
        try {
            $t = microtime(true);
            list($st, $msg) = goa_ensure_db($action === 'rebuild' || isset($_GET['rebuild']));
            $info = array();
            foreach (goa_db()->query('SELECT chave, valor FROM info') as $r) {
                $info[$r['chave']] = $r['valor'];
            }
            unset($info['assinatura']);
            goa_mcp_out(200, array('status' => $st, 'mensagem' => $msg, 'segundos' => round(microtime(true) - $t, 1), 'base' => $info, 'ferramentas' => array_keys(goa_tools()), 'servidor' => GOA_MCP_VERSION, 'php' => PHP_VERSION, 'sqlite' => goa_db()->query('select sqlite_version()')->fetchColumn()));
        } catch (Throwable $e) {
            goa_mcp_out(500, array('status' => 'erro', 'mensagem' => $e->getMessage()));
        }
    }
    if ($method === 'OPTIONS') {
        header('Allow: POST, OPTIONS');
        goa_mcp_out(204, null);
    }
    if ($method === 'DELETE') {
        goa_mcp_out(405, null);
    }
    if ($method !== 'POST') {
        header('Allow: POST');
        goa_mcp_out(405, array('error' => 'Use POST (MCP Streamable HTTP). Para testar a base abra .../status.'));
    }
    $body = file_get_contents('php://input');
    $msg = json_decode((string)$body, true);
    if ($msg === null) {
        goa_mcp_out(400, array('jsonrpc' => '2.0', 'id' => null, 'error' => array('code' => -32700, 'message' => 'Parse error')));
    }
    if (isset($msg['method']) && $msg['method'] === 'initialize') {
        header('Mcp-Session-Id: ' . bin2hex(random_bytes(16)));
    }
    if (is_array($msg) && array_keys($msg) === range(0, count($msg) - 1) && $msg) {
        $out = array();
        foreach ($msg as $m) {
            $r = goa_mcp_dispatch($m);
            if ($r !== null) {
                $out[] = $r;
            }
        }
        if (!$out) {
            goa_mcp_out(202, null);
        }
        goa_mcp_out(200, $out);
    }
    $r = goa_mcp_dispatch($msg);
    if ($r === null) {
        goa_mcp_out(202, null);
    }
    goa_mcp_out(200, $r);
}
