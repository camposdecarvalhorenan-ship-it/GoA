<?php
/*
 * Ferramentas do servidor MCP "GoA Due Diligence".
 * Cada ferramenta recebe um array de argumentos e devolve um array (serializado como JSON).
 * Datas são inteiros AAAAMMDD (ex.: 20261031); valores em US$, volumes em bbl/Mcf, profundidades em pés.
 */

require_once __DIR__ . '/db.php';

class GoaToolError extends Exception
{
}

/* ======================================================================= helpers */

function q_all($sql, $args = array())
{
    $st = goa_db()->prepare($sql);
    $st->execute($args);
    return $st->fetchAll(PDO::FETCH_ASSOC);
}

function q_one($sql, $args = array())
{
    $r = q_all($sql, $args);
    return $r ? $r[0] : null;
}

function q_val($sql, $args = array())
{
    $st = goa_db()->prepare($sql);
    $st->execute($args);
    $v = $st->fetchColumn();
    return $v === false ? null : $v;
}

function arg($a, $k, $def = null)
{
    return (isset($a[$k]) && $a[$k] !== '' && $a[$k] !== null) ? $a[$k] : $def;
}

function arg_int($a, $k, $def, $min, $max)
{
    $v = arg($a, $k, $def);
    return max($min, min($max, (int)$v));
}

function today_int()
{
    return (int)date('Ymd');
}

function json_list($s)
{
    if ($s === null || $s === '') {
        return array();
    }
    $v = json_decode($s, true);
    return is_array($v) ? $v : array();
}

function brute($set, $key)
{
    $j = q_val('SELECT json FROM bruto WHERE conjunto = ? AND chave = ?', array($set, (string)$key));
    return $j === null ? null : json_decode($j, true);
}

function content_app($k)
{
    return brute('conteudo_app', $k);
}

function cap_list($rows, $limit, $label = null)
{
    $n = count($rows);
    if ($n <= $limit) {
        return $rows;
    }
    $out = array_slice($rows, 0, $limit);
    $out[] = array('_truncado' => "mostrando $limit de $n" . ($label ? " $label" : '') . '; use limite_itens maior ou consulta_sql para ver tudo');
    return $out;
}

function strip_nulls($row)
{
    return array_filter($row, function ($v) {
        return $v !== null && $v !== '';
    });
}

function usd_txt($x)
{
    if (!$x) {
        return '-';
    }
    $a = abs($x);
    if ($a >= 1e9) {
        return 'US$ ' . number_format($x / 1e9, 2, ',', '.') . ' bi';
    }
    if ($a >= 1e6) {
        return 'US$ ' . number_format($x / 1e6, 1, ',', '.') . ' mi';
    }
    return 'US$ ' . number_format($x, 0, ',', '.');
}

const LIVE_LEASE = array('PRIMRY', 'PROD', 'UNIT', 'SOP', 'DSO', 'OPERNS', 'CONSOL');

/* ======================================================================= estruturas: busca e resolução */

function all_structs()
{
    static $S = null;
    if ($S === null) {
        $S = q_all('SELECT * FROM estruturas');
        $types = (content_app('dicionarios') ?: array())['TYPE'] ?? array();
        foreach ($S as &$s) {
            $s['_h'] = strtoupper(implode(' ', array($s['nome'], $s['operador'], $s['tipo'], $types[$s['tipo']] ?? '', $s['area'], $s['bloco'], $s['campo'] ?? '', $s['lease'] ?? '')));
        }
        unset($s);
    }
    return $S;
}

function op_group($op)
{
    $split = array('white', 'union', 'high', 'gulf', 'houston', 'general', 'century', 'blue', 'marathon', 'santa', 'prime', 'el');
    $t = explode(' ', goa_norm($op));
    $k = $t[0] !== '' ? $t[0] : '?';
    return in_array($k, $split, true) ? implode(' ', array_slice($t, 0, 2)) : $k;
}

function term_hit($s, $t)
{
    $tt = preg_replace('/\s+/', '', $t);
    if ($s['area'] . $s['bloco'] === $tt || $s['complex_id'] === $t || $s['lease'] === $t || (preg_match('/^[A-Z]{2}$/', $tt) && $s['area'] === $tt)) {
        return true;
    }
    foreach (preg_split('/\s+/', $t) as $w) {
        if (strpos($s['_h'], $w) === false && !($w === 'ONE' && preg_match('/ 1(\s|\)|$)/', $s['_h']))) {
            return false;
        }
    }
    return true;
}

function sit_ok($s, $sit)
{
    switch ($sit) {
        case 'instalada':
            return empty($s['removida_em']);
        case 'removida':
            return !empty($s['removida_em']);
        case 'ociosa':
            return empty($s['removida_em']) && !($s['boed_media_12m'] > 0);
        case 'produzindo':
            return empty($s['removida_em']) && $s['boed_media_12m'] > 0;
        default:
            return true;
    }
}

function struct_brief($s)
{
    return strip_nulls(array(
        'complex_id' => $s['complex_id'], 'estrutura_n' => $s['estrutura_n'], 'chave' => $s['complex_id'] . '-' . $s['estrutura_n'],
        'area_bloco' => $s['area'] . ' ' . $s['bloco'], 'nome' => $s['nome'], 'tipo' => $s['tipo'], 'operador' => $s['operador'],
        'campo' => $s['campo'], 'lease' => $s['lease'], 'lamina_ft' => $s['lamina_ft'], 'principal' => (int)$s['principal'],
        'situacao' => $s['situacao'], 'instalada_em' => $s['instalada_em'], 'removida_em' => $s['removida_em'],
        'boed_media_12m' => $s['boed_media_12m'], 'ultima_producao_em' => $s['ultima_producao_em'],
        'incs_total' => $s['incs_total'], 'incs_5a' => $s['incs_5a'], 'incs_5a_s' => $s['incs_5a_s'], 'abandono_p70' => $s['abandono_p70'],
    ));
}

function find_structs($termsStr, $opts = array())
{
    $terms = array_values(array_filter(array_map(function ($t) {
        return strtoupper(trim($t));
    }, preg_split('/[,;\n]+/', (string)$termsStr))));
    $sit = $opts['situacao'] ?? 'todas';
    $ops = $opts['grupos_operador'] ?? array();
    $out = array();
    foreach (all_structs() as $s) {
        if (!sit_ok($s, $sit)) {
            continue;
        }
        if ($ops && !in_array(op_group($s['operador']), $ops, true)) {
            continue;
        }
        if (!empty($opts['operador']) && stripos($s['operador'], $opts['operador']) === false) {
            continue;
        }
        if (!empty($opts['tipo']) && !in_array($s['tipo'], (array)$opts['tipo'], true)) {
            continue;
        }
        if (isset($opts['lamina_min']) && $s['lamina_ft'] < $opts['lamina_min']) {
            continue;
        }
        if (isset($opts['lamina_max']) && $s['lamina_ft'] > $opts['lamina_max']) {
            continue;
        }
        if (!empty($opts['apenas_principais']) && !$s['principal']) {
            continue;
        }
        if ($terms) {
            $hit = false;
            foreach ($terms as $t) {
                if (term_hit($s, $t)) {
                    $hit = true;
                    break;
                }
            }
            if (!$hit) {
                continue;
            }
        }
        $out[] = $s;
    }
    return $out;
}

/* Resolve "70012", "70012-1", "VK 786", "VK786" ou um nome para uma estrutura. */
function resolve_struct($key)
{
    $key = trim((string)$key);
    if ($key === '') {
        throw new GoaToolError('Informe o ativo: Complex ID (ex.: 70012), área/bloco (ex.: VK 786) ou nome (ex.: Petronius).');
    }
    $S = all_structs();
    $rank = function ($a, $b) {
        return (empty($a['removida_em']) ? 0 : 1) - (empty($b['removida_em']) ? 0 : 1) ?: ((int)$b['principal'] - (int)$a['principal']) ?: ($b['boed_media_12m'] <=> $a['boed_media_12m']) ?: ((int)$a['estrutura_n'] <=> (int)$b['estrutura_n']);
    };
    if (preg_match('/^(\d+)(?:[-\/](\w+))?$/', $key, $m)) {
        $c = array_values(array_filter($S, function ($s) use ($m) {
            return $s['complex_id'] === $m[1] && (empty($m[2]) || $s['estrutura_n'] === $m[2]);
        }));
        if ($c) {
            usort($c, $rank);
            return array($c[0], array_slice($c, 1));
        }
    }
    $k = strtoupper(preg_replace('/\s+/', '', $key));
    $c = array_values(array_filter($S, function ($s) use ($k) {
        return $s['area'] . $s['bloco'] === $k;
    }));
    if (!$c) {
        $c = find_structs($key);
    }
    if (!$c) {
        throw new GoaToolError("Ativo não encontrado: '$key'. Use buscar_ativos para localizar o Complex ID.");
    }
    usort($c, $rank);
    return array($c[0], array_slice($c, 1, 15));
}

function field_of($s)
{
    if (!empty($s['campo']) && q_val('SELECT 1 FROM campos WHERE campo = ?', array($s['campo']))) {
        return array($s['campo'], false);
    }
    if (!empty($s['lease'])) {
        $f = q_val('SELECT campo FROM campo_leases WHERE lease = ? LIMIT 1', array($s['lease']));
        if ($f) {
            return array($f, false);
        }
    }
    $f = q_val('SELECT campo FROM campos WHERE blocos LIKE ? LIMIT 1', array('%"' . $s['area'] . ' ' . $s['bloco'] . '"%'));
    if ($f) {
        return array($f, false);
    }
    if (empty($s['lat'])) {
        return array(null, false);
    }
    $best = null;
    $bd = .015;
    foreach (q_all('SELECT campo, lat, lon FROM campos WHERE lat IS NOT NULL') as $f) {
        $d = pow($f['lat'] - $s['lat'], 2) + pow(($f['lon'] - $s['lon']) * .89, 2);
        if ($d < $bd) {
            $bd = $d;
            $best = $f['campo'];
        }
    }
    return array($best, $best !== null);
}

function field_decode($F)
{
    if ($F) {
        foreach (array('plays', 'cronozonas', 'blocos', 'operadores') as $k) {
            $F[$k] = json_list($F[$k]);
        }
    }
    return $F;
}

/* ======================================================================= blocos reutilizados */

function lease_block($ls, $lim)
{
    $L = q_one('SELECT * FROM leases WHERE lease = ?', array($ls));
    if (!$L) {
        return null;
    }
    $lst = (content_app('dicionarios') ?: array())['LST'] ?? array();
    $L['status_descricao'] = $lst[$L['status']] ?? $L['status'];
    return array(
        'cadastro' => strip_nulls($L),
        'titulares_atuais' => q_all("SELECT empresa, participacao_pct, desde_em FROM lease_titulares WHERE lease = ? AND situacao = 'atual' ORDER BY participacao_pct DESC", array($ls)),
        'titulares_anteriores' => cap_list(q_all("SELECT empresa, participacao_pct, desde_em FROM lease_titulares WHERE lease = ? AND situacao <> 'atual'", array($ls)), $lim),
        'cessoes' => cap_list(q_all('SELECT aprovada_em, tipo, cedente, cessionario FROM lease_cessoes WHERE lease = ? ORDER BY aprovada_em DESC', array($ls)), $lim, 'cessões'),
        'registros_nao_obrigatorios' => cap_list(q_all('SELECT data, texto FROM lease_registros_nao_obrigatorios WHERE lease = ? ORDER BY data DESC', array($ls)), $lim),
        'estimativas_abandono_bsee' => q_all('SELECT item, quantidade, p50, p70, p90 FROM lease_abandono WHERE lease = ?', array($ls)),
        'producao_anual' => q_all('SELECT ano, oleo_bbl, gas_mcf, agua_bbl FROM producao_lease_ano WHERE lease = ? ORDER BY ano', array($ls)),
        'pocos_por_status' => q_all('SELECT status, quantidade FROM lease_pocos_por_status WHERE lease = ?', array($ls)),
    );
}

function lease_register_block($ls, $lim)
{
    $R = q_one('SELECT * FROM lease_registro WHERE lease = ?', array($ls));
    return array(
        'serial_register' => $R ? strip_nulls($R) : 'Sem registro no Serial Register (o número pode ser de uma RUE que hospeda a plataforma).',
        'observacoes' => cap_list(q_all('SELECT data, texto FROM lease_observacoes WHERE lease = ? ORDER BY data DESC', array($ls)), $lim),
        'planos_ep_docd' => cap_list(q_all('SELECT controle, tipo, recebido_em, empresa, decisao, decisao_em, nepa FROM lease_planos WHERE lease = ? ORDER BY recebido_em DESC', array($ls)), $lim),
        'apm_por_ano' => q_all('SELECT ano, operacao, quantidade FROM lease_apm_ano WHERE lease = ? ORDER BY ano, operacao', array($ls)),
        'apm_recentes' => q_all('SELECT data, api, poco, operacao, suboperacoes, empresa FROM lease_apm_recentes WHERE lease = ? ORDER BY data DESC', array($ls)),
        'war_por_ano' => q_all('SELECT ano, relatorios FROM lease_war_ano WHERE lease = ? ORDER BY ano', array($ls)),
        'pressoes_fundo_bhp' => q_all('SELECT data, reservatorio, api, pressao_psi, prof_tvd_ft, temperatura_f, campo, estacoes FROM lease_bhp WHERE lease = ? ORDER BY data DESC', array($ls)),
    );
}

function wells_block($ls, $lim)
{
    return cap_list(q_all('SELECT api, poco, area_fundo, bloco_fundo, operador, spud_em, status, status_desde, tipo, lamina_ft, md_ft, abandono_p50, abandono_p70, abandono_p90 FROM pocos WHERE lease = ? ORDER BY status, poco', array($ls)), $lim, 'poços');
}

function pipes_block($ar, $bk, $ls, $lim)
{
    $rows = q_all('SELECT * FROM dutos WHERE (origem_area = ? AND origem_bloco = ?) OR (? <> \'\' AND origem_lease = ?) ORDER BY status, segmento', array($ar, $bk, (string)$ls, (string)$ls));
    $cnt = array();
    foreach ($rows as $r) {
        $cnt[$r['status']] = ($cnt[$r['status']] ?? 0) + 1;
    }
    return array('total' => count($rows), 'por_status' => $cnt, 'lista' => cap_list(array_map('strip_nulls', $rows), $lim, 'dutos'));
}

function incidents_block($ar, $bk, $ls, $lim)
{
    $rows = q_all('SELECT * FROM incidentes WHERE (? <> \'\' AND lease = ?) OR (area = ? AND bloco = ?) ORDER BY data DESC', array((string)$ls, (string)$ls, $ar, $bk));
    $sum = array('incidentes' => count($rows));
    foreach (array('fatalidades', 'feridos', 'incendio', 'explosao', 'perda_controle_poco', 'liberacao_gas', 'colisao', 'vazamento') as $k) {
        $sum[$k] = array_sum(array_column($rows, $k));
    }
    $list = array_map(function ($r) {
        return array_filter($r, function ($v) {
            return $v !== null && $v !== '' && $v !== 0 && $v !== '0';
        });
    }, $rows);
    return array('resumo' => $sum, 'lista' => cap_list($list, $lim, 'incidentes'));
}

function incs_block($cid, $lim)
{
    $rows = q_all('SELECT i.estrutura_n, i.codigo, i.medida, i.emitido_em, i.operador_num, p.pergunta, p.cfr FROM incs i LEFT JOIN pinc p ON p.codigo = i.codigo WHERE i.complex_id = ? ORDER BY i.emitido_em DESC', array($cid));
    $years = array();
    $codes = array();
    foreach ($rows as $r) {
        $y = intdiv((int)$r['emitido_em'], 10000);
        $years[$y][$r['medida']] = ($years[$y][$r['medida']] ?? 0) + 1;
        $c = &$codes[$r['codigo']];
        if (!$c) {
            $c = array('codigo' => $r['codigo'], 'n' => 0, 'ultimo' => 0, 'W' => 0, 'C' => 0, 'S' => 0, 'requisito' => $r['pergunta'], 'cfr' => json_list($r['cfr']));
        }
        $c['n']++;
        $c[$r['medida']] = ($c[$r['medida']] ?? 0) + 1;
        $c['ultimo'] = max($c['ultimo'], (int)$r['emitido_em']);
        unset($c);
    }
    ksort($years);
    usort($codes, function ($a, $b) {
        return $b['n'] - $a['n'] ?: $b['ultimo'] - $a['ultimo'];
    });
    return array(
        'total' => count($rows),
        'por_ano' => $years,
        'codigos_mais_autuados' => array_slice($codes, 0, 15),
        'recentes' => array_slice(array_map(function ($r) {
            return array('emitido_em' => $r['emitido_em'], 'estrutura_n' => $r['estrutura_n'], 'codigo' => $r['codigo'], 'medida' => $r['medida'], 'requisito' => $r['pergunta']);
        }, $rows), 0, $lim),
        'legenda_medida' => 'W = advertência; C = interdição de componente; S = interdição da instalação',
    );
}

function approvals_block($cid, $ls, $lim)
{
    $rows = q_all("SELECT escopo, data, tipo, regulamento, descricao, empresa, categoria FROM aprovacoes WHERE (escopo = 'complexo' AND chave = ?) OR (escopo = 'lease' AND chave = ?) ORDER BY data DESC", array((string)$cid, (string)$ls));
    $seen = array();
    $out = array();
    foreach ($rows as $r) {
        $k = $r['data'] . '|' . $r['descricao'];
        if (isset($seen[$k])) {
            continue;
        }
        $seen[$k] = 1;
        $out[] = $r;
    }
    $tot = (int)q_val("SELECT COALESCE(SUM(MAX(total,0)),0) FROM aprovacoes_total WHERE (escopo='complexo' AND chave=?) OR (escopo='lease' AND chave=?)", array((string)$cid, (string)$ls));
    return array('total_registrado' => $tot, 'lista' => cap_list($out, $lim, 'aprovações'));
}

/* Sinais de atenção (mesma lógica do app). */
function asset_flags($s, $L, $wells, $pipes, $incs, $incid, $extra)
{
    $f = array();
    $T = today_int();
    $y2 = $T - 20000;
    $sRecent = array_filter($incs, function ($r) use ($y2) {
        return $r['medida'] === 'S' && $r['emitido_em'] >= $y2;
    });
    if ($sRecent) {
        $f[] = count($sRecent) . ' interdição(ões) da instalação (S) nos últimos 24 meses.';
    }
    if (empty($s['removida_em']) && !($s['boed_media_12m'] > 0)) {
        $f[] = 'Sem produção registrada nos últimos 12 meses' . ($s['ultima_producao_em'] ? ' (última em ' . $s['ultima_producao_em'] . ')' : '') . ': candidata a idle iron, prazo de abandono e custo sem receita.';
    }
    if (empty($s['removida_em']) && $L && !in_array($L['status'], LIVE_LEASE, true)) {
        $f[] = 'Estrutura instalada em lease com status ' . $L['status'] . ': obrigação de remoção pode já estar vencida (30 CFR 250.1725).';
    }
    $ta = count(array_filter($wells, function ($w) {
        return $w['status'] === 'TA';
    }));
    if ($ta) {
        $f[] = "$ta poço(s) temporariamente abandonado(s) no lease; verificar barreiras e prazos (250.1721).";
    }
    if ($incid['perda_controle_poco']) {
        $f[] = $incid['perda_controle_poco'] . ' evento(s) de perda de controle de poço no lease/bloco desde 2012.';
    }
    if ($incid['incendio'] + $incid['explosao']) {
        $f[] = 'Incêndios/explosões reportados no lease/bloco desde 2012: ' . $incid['incendio'] . ' incêndio(s), ' . $incid['explosao'] . ' explosão(ões).';
    }
    if ($incid['fatalidades']) {
        $f[] = $incid['fatalidades'] . ' fatalidade(s) em incidentes no lease/bloco.';
    }
    $age = $s['instalada_em'] ? (int)date('Y') - intdiv((int)$s['instalada_em'], 10000) : 0;
    if (empty($s['removida_em']) && $age >= 30) {
        $f[] = "$age anos de operação: exigir avaliação estrutural e de fadiga (API RP 2SIM) e histórico de inspeções nível II–IV.";
    }
    if (!empty($pipes['por_status']['OUT'])) {
        $f[] = $pipes['por_status']['OUT'] . ' duto(s) fora de serviço com origem no bloco: passivo de abandono (250.1750–1754).';
    }
    if (empty($s['removida_em']) && $s['lease'] && $L && empty($L['osfr_empresa'])) {
        $f[] = 'Lease sem registro OSFR localizado na base pública.';
    }
    if ($L && $L['n_cessoes'] > 8) {
        $f[] = $L['n_cessoes'] . ' cessões na cadeia de titularidade: mapear antecessores responsáveis pelo abandono.';
    }
    return array_merge($f, $extra);
}

/* ======================================================================= ferramentas */

function tool_visao_geral($a)
{
    $info = array();
    foreach (q_all('SELECT chave, valor FROM info') as $r) {
        $info[$r['chave']] = $r['chave'] === 'contagens' ? json_decode($r['valor'], true) : $r['valor'];
    }
    $inst = q_one("SELECT COUNT(*) instaladas, SUM(situacao='ociosa') ociosas, SUM(situacao='produzindo') produzindo, SUM(abandono_p50) p50, SUM(abandono_p70) p70, SUM(abandono_p90) p90, SUM(CASE WHEN situacao='ociosa' THEN abandono_p70 END) p70_ociosas FROM estruturas WHERE removida_em IS NULL");
    $cart = content_app('carteiras') ?: array();
    $carteiras = array();
    foreach ($cart as $c) {
        $carteiras[] = array('id' => $c['id'], 'nome' => $c['l'], 'termos' => $c['q'] ?? null, 'grupos_operador' => $c['ops'] ?? null, 'situacao' => $c['st'] ?? null, 'descricao' => $c['tip'] ?? null);
    }
    $alvos = array();
    foreach (find_structs('Baldpate, Petronius, Gulfstar 1, Lobster, Cognac, Auger TLP, Salsa, Enchilada', array('situacao' => 'instalada')) as $s) {
        $alvos[] = struct_brief($s);
    }
    return array(
        'sobre' => 'Base de due diligence de ativos offshore do Golfo da América (EUA): dados públicos do BSEE, BOEM e eCFR processados pelo app GoA. Ferramenta de triagem: não substitui auditoria, inspeção física nem parecer jurídico.',
        'datas' => array('dados_processados_em' => $info['dados_processados_em'] ?? null, 'producao_plataforma_ate' => $info['ultima_producao_plataforma'] ?? null, 'producao_lease_ate_AAAAMM' => $info['ultima_producao_lease'] ?? null, 'base_mcp_gerada_em' => $info['base_gerada_em'] ?? null),
        'contagens' => $info['contagens'] ?? null,
        'panorama_estruturas_instaladas' => $inst,
        'carteiras_de_interesse' => $carteiras,
        'ativos_das_carteiras' => $alvos,
        'convencoes' => 'Datas AAAAMMDD inteiras; produção de lease em bbl (óleo/água) e Mcf (gás); estruturas em BOE/d; custos de abandono BSEE em US$ (P50/P70/P90); lâmina em pés. INCs: W advertência, C interdição de componente, S interdição da instalação.',
        'como_usar' => array(
            'buscar_ativos -> ficha_ativo' => 'localizar uma plataforma e ver o dossiê completo',
            'consultar_lease / consultar_campo / consultar_operador' => 'aprofundar por lease, campo ou empresa',
            'buscar_incidentes / buscar_incs / consultar_pinc / buscar_penalidades / buscar_cfr' => 'segurança e fiscalização',
            'matriz_risco' => 'notas sugeridas da matriz de exposição (aba GRIS)',
            'conteudo_referencia' => 'textos regulatórios, checklist do data room, normas, estudos técnicos',
            'esquema + consulta_sql' => 'qualquer pergunta que as outras ferramentas não cubram (SQL somente leitura sobre todas as tabelas)',
            'dados_brutos' => 'registro original de qualquer conjunto de dados do app',
        ),
        'dicionarios' => content_app('dicionarios'),
    );
}

function tool_buscar_ativos($a)
{
    $opts = array('situacao' => arg($a, 'situacao', 'todas'));
    foreach (array('operador', 'tipo', 'lamina_min', 'lamina_max', 'apenas_principais') as $k) {
        if (arg($a, $k) !== null) {
            $opts[$k] = $a[$k];
        }
    }
    $terms = (string)arg($a, 'busca', '');
    if ($c = arg($a, 'carteira')) {
        foreach (content_app('carteiras') ?: array() as $p) {
            if ($p['id'] === $c) {
                $terms = trim($terms . ',' . ($p['q'] ?? ''), ',');
                if (!empty($p['ops'])) {
                    $opts['grupos_operador'] = $p['ops'];
                }
                if (arg($a, 'situacao') === null && !empty($p['st'])) {
                    $opts['situacao'] = array('inst' => 'instalada', 'prod' => 'produzindo', 'rem' => 'removida', 'idle' => 'ociosa')[$p['st']] ?? 'todas';
                }
            }
        }
    }
    $rows = find_structs($terms, $opts);
    $ord = arg($a, 'ordenar_por', 'relevancia');
    $keys = array('producao' => 'boed_media_12m', 'lamina' => 'lamina_ft', 'abandono' => 'abandono_p70', 'incs' => 'incs_5a', 'idade' => 'instalada_em');
    usort($rows, function ($x, $y) use ($ord, $keys) {
        if (isset($keys[$ord])) {
            $k = $keys[$ord];
            return $ord === 'idade' ? ((int)$x[$k] <=> (int)$y[$k]) : ($y[$k] <=> $x[$k]);
        }
        return (empty($x['removida_em']) ? 0 : 1) - (empty($y['removida_em']) ? 0 : 1) ?: ((int)$y['principal'] - (int)$x['principal']) ?: ($y['boed_media_12m'] <=> $x['boed_media_12m']);
    });
    $lim = arg_int($a, 'limite', 30, 1, 500);
    $tot = array('estruturas' => count($rows), 'boed_media_12m' => array_sum(array_column($rows, 'boed_media_12m')), 'abandono_p70' => array_sum(array_column($rows, 'abandono_p70')));
    return array('total' => $tot, 'filtros' => array_merge($opts, array('busca' => $terms)), 'resultados' => array_map('struct_brief', array_slice($rows, 0, $lim)), 'observacao' => count($rows) > $lim ? "Mostrando $lim de " . count($rows) . '. Aumente limite ou refine.' : null);
}

function tool_ficha_ativo($a)
{
    list($s, $others) = resolve_struct(arg($a, 'ativo', ''));
    $lim = arg_int($a, 'limite_itens', 40, 5, 500);
    $want = arg($a, 'secoes');
    $want = $want ? array_flip((array)$want) : null;
    $on = function ($k) use ($want) {
        return $want === null || isset($want[$k]);
    };
    $cid = $s['complex_id'];
    $ls = (string)$s['lease'];
    $T = today_int();
    $out = array();
    $clean = $s;
    unset($clean['_h']);
    $out['estrutura'] = strip_nulls($clean);
    $types = (content_app('dicionarios') ?: array())['TYPE'] ?? array();
    $out['estrutura']['tipo_descricao'] = $types[$s['tipo']] ?? $s['tipo'];
    $out['mesmo_complexo'] = array_map('struct_brief', array_values(array_filter(all_structs(), function ($x) use ($s) {
        return $x['complex_id'] === $s['complex_id'] && $x['estrutura_n'] !== $s['estrutura_n'];
    })));
    if ($others) {
        $out['outras_correspondencias_da_busca'] = array_map('struct_brief', array_slice($others, 0, 10));
    }
    $L = $ls !== '' ? q_one('SELECT * FROM leases WHERE lease = ?', array($ls)) : null;
    $wells = $ls !== '' ? q_all('SELECT status FROM pocos WHERE lease = ?', array($ls)) : array();
    $pipes = pipes_block($s['area'], $s['bloco'], $ls, $lim);
    $incidB = incidents_block($s['area'], $s['bloco'], $ls, $lim);
    $incsRaw = q_all('SELECT medida, emitido_em FROM incs WHERE complex_id = ?', array($cid));
    list($fc, $near) = field_of($s);
    $F = $fc ? field_decode(q_one('SELECT * FROM campos WHERE campo = ?', array($fc))) : null;
    $appr = approvals_block($cid, $ls, $lim);
    $extra = array();
    if ($F && $F['boe_original'] && $F['boe_produzido'] / $F['boe_original'] >= .9) {
        $extra[] = "Campo $fc com " . round(100 * $F['boe_produzido'] / $F['boe_original']) . '% do volume recuperável já produzido: horizonte de reservas curto frente ao custo de abandono.';
    }
    $ext = count(array_filter($appr['lista'], function ($r) use ($T) {
        return isset($r['data']) && $r['data'] >= $T - 20000;
    }));
    if ($ext >= 5) {
        $extra[] = "$ext pedidos de desvio, conformidade alternativa ou prorrogação aprovados em 24 meses; verificar se refletem atraso de testes de segurança (250.880, 250.520).";
    }
    $lastPlan = $ls !== '' ? q_val('SELECT MAX(recebido_em) FROM lease_planos WHERE lease = ?', array($ls)) : null;
    if ($lastPlan && $lastPlan < $T - 100000 && empty($s['removida_em'])) {
        $extra[] = "Último plano EP/DOCD no lease recebido em $lastPlan: novos poços ou instalações exigirão plano revisado e análise NEPA.";
    }
    if ($on('sinais_atencao')) {
        $out['sinais_atencao'] = asset_flags($s, $L, $wells, $pipes, $incsRaw, $incidB['resumo'], $extra) ?: array('Nenhum sinal automático nos dados públicos. Não dispensa a verificação documental.');
    }
    if ($on('lease') && $ls !== '') {
        $out['lease'] = lease_block($ls, $lim) ?: "Lease $ls fora da base de leases (pode ser RUE).";
    }
    if ($on('incs')) {
        $out['incs'] = incs_block($cid, $lim);
    }
    if ($on('producao')) {
        $out['producao_complexo_boed_media_anual'] = q_all('SELECT ano, boed FROM producao_complexo_ano WHERE complex_id = ? ORDER BY ano', array($cid));
    }
    if ($on('pocos') && $ls !== '') {
        $out['pocos_ativos_ta_suspensos_do_lease'] = wells_block($ls, $lim);
    }
    if ($on('dutos')) {
        $out['dutos_com_origem_no_bloco_ou_lease'] = $pipes;
    }
    if ($on('incidentes')) {
        $out['incidentes_no_lease_ou_bloco'] = $incidB;
    }
    if ($on('investigacoes')) {
        $out['investigacoes_no_lease_ou_bloco'] = q_all('SELECT data, hora, lease, tipo, nivel, situacao FROM investigacoes WHERE (? <> \'\' AND lease = ?) OR (area = ? AND bloco = ?) ORDER BY data DESC', array($ls, $ls, $s['area'], $s['bloco']));
    }
    if ($on('especificacoes')) {
        $m = q_one('SELECT * FROM plataforma_cadastro WHERE complex_id = ?', array($cid));
        $out['especificacoes_platform_masters'] = $m ? array(
            'complexo' => strip_nulls($m),
            'estruturas' => q_all('SELECT * FROM plataforma_estrutura_cadastro WHERE complex_id = ? ORDER BY CAST(estrutura_n AS INTEGER)', array($cid)),
            'legenda' => 'Y/N = sim/não; alojamento P permanente, T temporário; geracao_tipo G gás, D diesel, B ambos, E elétrica; injecao G gás, W água, B ambos. Capacidades de processo e pesos não são públicos: pedir no data room.',
        ) : 'Sem cadastro técnico no Platform Masters.';
    }
    if ($on('campo')) {
        $out['campo'] = $F ? array_merge(strip_nulls($F), array('observacao' => $near ? 'campo mais próximo da estrutura (sem vínculo direto por lease/bloco)' : null)) : 'Campo ' . ($s['campo'] ?: '-') . ' sem registro no Atlas de reservas' . ($s['campo'] === 'WILD' ? ' (bloco wildcat, sem campo designado).' : '.');
    }
    if ($on('registro_lease') && $ls !== '') {
        $out['registro_lease'] = lease_register_block($ls, $lim);
    }
    if ($on('aprovacoes')) {
        $out['aprovacoes_desvios_prorrogacoes'] = $appr;
    }
    if ($on('pedidos_plataforma')) {
        $out['pedidos_plataforma_no_lease_ou_bloco'] = q_all('SELECT * FROM plataforma_pedidos WHERE (? <> \'\' AND lease = ?) OR (area = ? AND bloco = ?) ORDER BY pedido_em DESC', array($ls, $ls, $s['area'], $s['bloco']));
    }
    if ($on('foto')) {
        $ph = (content_app('fotos') ?: array())[$cid] ?? null;
        if ($ph) {
            $out['foto'] = $ph;
        }
    }
    $out['links_bsee'] = array(
        'documentos_do_lease' => 'https://www.data.bsee.gov/Other/FileRequestSystem/ (consultar pelo lease ' . $ls . ')',
        'cfr' => 'https://www.ecfr.gov/current/title-30/chapter-II/subchapter-B/part-250',
    );
    return $out;
}

function tool_consultar_lease($a)
{
    $ls = strtoupper(trim((string)arg($a, 'lease', '')));
    if ($ls === '') {
        throw new GoaToolError('Informe o número do lease (ex.: G12119 ou 00697).');
    }
    if (preg_match('/^\d{1,5}$/', $ls)) {
        $ls = str_pad($ls, 5, '0', STR_PAD_LEFT);
    }
    $lim = arg_int($a, 'limite_itens', 40, 5, 500);
    $base = lease_block($ls, $lim);
    if (!$base && !q_val('SELECT 1 FROM lease_registro WHERE lease = ?', array($ls))) {
        $sim = q_all('SELECT lease, area, bloco, status FROM leases WHERE lease LIKE ? LIMIT 10', array('%' . $ls . '%'));
        throw new GoaToolError("Lease $ls não encontrado." . ($sim ? ' Parecidos: ' . json_encode($sim) : ''));
    }
    $L = $base['cadastro'] ?? array();
    $ar = $L['area'] ?? '';
    $bk = $L['bloco'] ?? '';
    return array(
        'lease' => $base,
        'registro' => lease_register_block($ls, $lim),
        'campos' => q_all('SELECT c.campo, c.nome, c.status, c.boe_reserva, c.pct_produzido FROM campo_leases cl JOIN campos c ON c.campo = cl.campo WHERE cl.lease = ?', array($ls)),
        'estruturas' => array_map('struct_brief', array_values(array_filter(all_structs(), function ($s) use ($ls, $ar, $bk) {
            return $s['lease'] === $ls || ($ar !== '' && $s['area'] === $ar && $s['bloco'] === $bk);
        }))),
        'pocos' => wells_block($ls, $lim),
        'dutos' => pipes_block($ar, $bk, $ls, $lim),
        'incidentes' => incidents_block($ar, $bk, $ls, $lim),
        'investigacoes' => q_all('SELECT data, hora, area, bloco, tipo, nivel, situacao FROM investigacoes WHERE lease = ? OR (area = ? AND bloco = ?) ORDER BY data DESC', array($ls, $ar, $bk)),
        'aprovacoes' => q_all("SELECT data, tipo, regulamento, descricao, empresa, categoria FROM aprovacoes WHERE escopo = 'lease' AND chave = ? ORDER BY data DESC", array($ls)),
        'pedidos_plataforma' => q_all('SELECT * FROM plataforma_pedidos WHERE lease = ? OR (area = ? AND bloco = ?) ORDER BY pedido_em DESC', array($ls, $ar, $bk)),
    );
}

function tool_consultar_campo($a)
{
    $q = trim((string)arg($a, 'campo', ''));
    if ($q === '') {
        throw new GoaToolError('Informe o código (ex.: GB260) ou o nome do campo (ex.: Baldpate).');
    }
    $F = q_one('SELECT * FROM campos WHERE campo = ?', array(strtoupper(preg_replace('/\s+/', '', $q))));
    if (!$F) {
        $c = q_all('SELECT * FROM campos WHERE nome LIKE ? ORDER BY boe_original DESC', array('%' . $q . '%'));
        if (!$c) {
            throw new GoaToolError("Campo '$q' não encontrado no Atlas.");
        }
        $F = $c[0];
        $alt = array_map(function ($r) {
            return $r['campo'] . ' ' . $r['nome'];
        }, array_slice($c, 1, 10));
    }
    $fc = $F['campo'];
    $leases = q_all('SELECT l.lease, l.area, l.bloco, l.status, l.vigente, l.fim_em FROM campo_leases cl LEFT JOIN leases l ON l.lease = cl.lease WHERE cl.campo = ?', array($fc));
    $lsSet = array_flip(array_column(q_all('SELECT lease FROM campo_leases WHERE campo = ?', array($fc)), 'lease'));
    $structs = array_map('struct_brief', array_values(array_filter(all_structs(), function ($s) use ($fc, $lsSet) {
        return $s['campo'] === $fc || isset($lsSet[$s['lease']]);
    })));
    $prod = q_all('SELECT p.ano, SUM(p.oleo_bbl) oleo_bbl, SUM(p.gas_mcf) gas_mcf, SUM(p.agua_bbl) agua_bbl FROM producao_lease_ano p JOIN campo_leases cl ON cl.lease = p.lease WHERE cl.campo = ? GROUP BY p.ano ORDER BY p.ano', array($fc));
    $F = field_decode($F);
    return array(
        'campo' => strip_nulls($F),
        'legenda' => 'classe PDP desenvolvido produzindo, PDN desenvolvido sem produção, PU não desenvolvido; status A ativo, E esgotado; tipo O óleo, G gás, B ambos; volumes originais/produzidos/reservas do Atlas BOEM.',
        'outros_campos_com_nome_parecido' => $alt ?? null,
        'leases' => $leases,
        'estruturas' => $structs,
        'producao_anual_dos_leases' => $prod,
    );
}

function tool_consultar_operador($a)
{
    $q = trim((string)arg($a, 'operador', ''));
    if ($q === '') {
        throw new GoaToolError('Informe o nome (ex.: Talos) ou o número do operador.');
    }
    $y0 = (int)arg($a, 'ano_inicial', (int)date('Y') - 5);
    $lim = arg_int($a, 'limite_itens', 40, 5, 500);
    $like = '%' . $q . '%';
    $nums = preg_match('/^\d+$/', $q) ? q_all('SELECT * FROM operadores WHERE operador_num = ? OR operador_num = ?', array($q, str_pad($q, 5, '0', STR_PAD_LEFT))) : q_all('SELECT * FROM operadores WHERE operador LIKE ?', array($like));
    $numList = array_column($nums, 'operador_num');
    $names = array_column($nums, 'operador');
    $ph = $numList ? implode(',', array_fill(0, count($numList), '?')) : "''";
    $incy = $numList ? q_all("SELECT ano, SUM(incs_w) w, SUM(incs_c) c, SUM(incs_s) s, SUM(inspecoes) inspecoes FROM operadores_ano WHERE operador_num IN ($ph) GROUP BY ano ORDER BY ano", $numList) : array();
    $nameLike = preg_match('/^\d+$/', $q) && $names ? '%' . $names[0] . '%' : $like;
    $st = array_values(array_filter(all_structs(), function ($s) use ($nameLike) {
        return stripos($s['operador'], trim($nameLike, '%')) !== false;
    }));
    $inst = array_filter($st, function ($s) {
        return empty($s['removida_em']);
    });
    usort($inst, function ($x, $y) {
        return $y['boed_media_12m'] <=> $x['boed_media_12m'];
    });
    $sit = array();
    foreach ($st as $s) {
        $sit[$s['situacao']] = ($sit[$s['situacao']] ?? 0) + 1;
    }
    return array(
        'nomes_e_numeros_encontrados' => $nums,
        'observacao' => 'A busca usa trecho do nome: confira se todas as entidades listadas são da mesma empresa.',
        'incs_e_inspecoes_por_ano' => $incy,
        'estruturas' => array(
            'por_situacao' => $sit,
            'instaladas_boed_12m_total' => array_sum(array_column($inst, 'boed_media_12m')),
            'instaladas_abandono_p50_p70_p90' => array(array_sum(array_column($inst, 'abandono_p50')), array_sum(array_column($inst, 'abandono_p70')), array_sum(array_column($inst, 'abandono_p90'))),
            'instaladas' => cap_list(array_map('struct_brief', $inst), $lim, 'estruturas'),
        ),
        'pocos_por_status' => q_all('SELECT status, COUNT(*) n, SUM(abandono_p70) abandono_p70 FROM pocos WHERE operador LIKE ? GROUP BY status', array($nameLike)),
        'dutos_por_status' => q_all('SELECT status, COUNT(*) n, SUM(extensao_ft) extensao_ft FROM dutos WHERE operador LIKE ? GROUP BY status', array($nameLike)),
        'incidentes_por_ano' => q_all('SELECT data/10000 ano, COUNT(*) incidentes, SUM(fatalidades) fatalidades, SUM(feridos) feridos, SUM(incendio) incendios, SUM(explosao) explosoes, SUM(perda_controle_poco) perda_controle_poco, SUM(liberacao_gas) liberacao_gas FROM incidentes WHERE operador LIKE ? AND data/10000 >= ? GROUP BY ano ORDER BY ano', array($nameLike, $y0)),
        'penalidades_civis' => q_all('SELECT ano_fiscal, operador, caso, valor_usd, pago_em, descricao, incs, cfr FROM penalidades WHERE operador LIKE ? ORDER BY ano_fiscal DESC', array($nameLike)),
        'leases_como_titular_atual' => array(
            'quantidade' => (int)q_val("SELECT COUNT(DISTINCT lease) FROM lease_titulares WHERE situacao = 'atual' AND empresa LIKE ?", array($nameLike)),
            'lista' => cap_list(q_all("SELECT t.lease, t.empresa, t.participacao_pct, l.area, l.bloco, l.status FROM lease_titulares t LEFT JOIN leases l ON l.lease = t.lease WHERE t.situacao = 'atual' AND t.empresa LIKE ? ORDER BY t.participacao_pct DESC", array($nameLike)), $lim, 'leases'),
        ),
        'osfr_como_responsavel' => (int)q_val('SELECT COUNT(*) FROM leases WHERE osfr_empresa LIKE ?', array($nameLike)),
        'ranking_producao' => q_all('SELECT lista, posicao, operador, oleo_bbl, gas_mcf FROM ranking_producao WHERE operador LIKE ?', array($nameLike)),
    );
}

const INCID_TIPOS = array('fatalidades', 'feridos', 'afastamento_3d', 'explosao', 'incendio', 'perda_controle_poco', 'colisao', 'guindaste', 'h2s', 'liberacao_gas', 'muster', 'falha_equipamento', 'erro_humano', 'vazamento', 'perda_fluido', 'clima');

function tool_buscar_incidentes($a)
{
    $w = array('1=1');
    $p = array();
    if ($t = arg($a, 'texto')) {
        $w[] = 'descricao LIKE ?';
        $p[] = '%' . $t . '%';
    }
    if ($t = arg($a, 'operador')) {
        $w[] = 'operador LIKE ?';
        $p[] = '%' . $t . '%';
    }
    if ($t = arg($a, 'ano')) {
        $w[] = 'data/10000 = ?';
        $p[] = (int)$t;
    }
    if ($t = arg($a, 'desde')) {
        $w[] = 'data >= ?';
        $p[] = (int)$t;
    }
    if ($t = arg($a, 'ate')) {
        $w[] = 'data <= ?';
        $p[] = (int)$t;
    }
    if ($t = arg($a, 'area')) {
        $w[] = 'area = ?';
        $p[] = strtoupper($t);
    }
    if ($t = arg($a, 'bloco')) {
        $w[] = 'bloco = ?';
        $p[] = strtoupper($t);
    }
    if ($t = arg($a, 'lease')) {
        $w[] = 'lease = ?';
        $p[] = strtoupper($t);
    }
    foreach ((array)arg($a, 'tipo_evento', array()) as $k) {
        if (!in_array($k, INCID_TIPOS, true)) {
            throw new GoaToolError('tipo_evento inválido: ' . $k . '. Use: ' . implode(', ', INCID_TIPOS));
        }
        $w[] = "$k > 0";
    }
    $where = implode(' AND ', $w);
    $sum = q_one("SELECT COUNT(*) incidentes, SUM(fatalidades) fatalidades, SUM(feridos) feridos, SUM(incendio) incendios, SUM(explosao) explosoes, SUM(perda_controle_poco) perda_controle_poco, SUM(liberacao_gas) liberacao_gas, SUM(colisao) colisoes, SUM(vazamento) vazamentos FROM incidentes WHERE $where", $p);
    $lim = arg_int($a, 'limite', 25, 1, 300);
    $off = arg_int($a, 'offset', 0, 0, 100000);
    $rows = q_all("SELECT * FROM incidentes WHERE $where ORDER BY data DESC LIMIT $lim OFFSET $off", $p);
    $rows = array_map(function ($r) {
        return array_filter($r, function ($v) {
            return $v !== null && $v !== '' && $v !== 0 && $v !== '0';
        });
    }, $rows);
    return array('resumo' => $sum, 'cobertura' => 'out/2012 a dez/2024 (2019 não publicado pelo BSEE)', 'incidentes' => $rows, 'paginacao' => array('offset' => $off, 'limite' => $lim));
}

function tool_buscar_incs($a)
{
    $w = array('1=1');
    $p = array();
    if ($t = arg($a, 'ativo')) {
        list($s) = resolve_struct($t);
        $w[] = 'i.complex_id = ?';
        $p[] = $s['complex_id'];
        $ativo = struct_brief($s);
    }
    if ($t = arg($a, 'complex_id')) {
        $w[] = 'i.complex_id = ?';
        $p[] = (string)$t;
    }
    if ($t = arg($a, 'codigo')) {
        $w[] = 'i.codigo LIKE ?';
        $p[] = strtoupper($t) . '%';
    }
    if ($t = arg($a, 'medida')) {
        $w[] = 'i.medida = ?';
        $p[] = strtoupper($t);
    }
    if ($t = arg($a, 'desde')) {
        $w[] = 'i.emitido_em >= ?';
        $p[] = (int)$t;
    }
    if ($t = arg($a, 'ate')) {
        $w[] = 'i.emitido_em <= ?';
        $p[] = (int)$t;
    }
    if ($t = arg($a, 'operador')) {
        $w[] = 'i.operador_num IN (SELECT operador_num FROM operadores WHERE operador LIKE ?)';
        $p[] = '%' . $t . '%';
    }
    $where = implode(' AND ', $w);
    $lim = arg_int($a, 'limite', 50, 1, 1000);
    $g = arg($a, 'agrupar_por', 'codigo');
    $groups = array(
        'codigo' => array('i.codigo', 'i.codigo, p.pergunta, p.cfr'),
        'ano' => array('i.emitido_em/10000', 'i.emitido_em/10000 AS ano'),
        'complexo' => array('i.complex_id', 'i.complex_id, (SELECT nome || \' · \' || area || \' \' || bloco || \' · \' || operador FROM estruturas e WHERE e.complex_id = i.complex_id ORDER BY principal DESC LIMIT 1) AS estrutura'),
        'medida' => array('i.medida', 'i.medida'),
        'categoria' => array('substr(i.codigo,1,1)', 'substr(i.codigo,1,1) AS categoria, (SELECT descricao FROM categorias_inc c WHERE c.letra = substr(i.codigo,1,1)) AS descricao'),
    );
    $res = array('total' => (int)q_val("SELECT COUNT(*) FROM incs i WHERE $where", $p), 'ativo' => $ativo ?? null);
    if ($g !== 'nenhum') {
        if (!isset($groups[$g])) {
            throw new GoaToolError('agrupar_por inválido. Use codigo, ano, complexo, medida, categoria ou nenhum.');
        }
        $order = $g === 'ano' ? 'ano' : 'n DESC';
        $res['agrupado_por_' . $g] = q_all("SELECT {$groups[$g][1]}, COUNT(*) n, SUM(i.medida='W') w, SUM(i.medida='C') c, SUM(i.medida='S') s, MAX(i.emitido_em) ultimo FROM incs i LEFT JOIN pinc p ON p.codigo = i.codigo WHERE $where GROUP BY {$groups[$g][0]} ORDER BY $order LIMIT $lim", $p);
    }
    $res['registros_recentes'] = q_all("SELECT i.complex_id, i.estrutura_n, i.codigo, i.medida, i.emitido_em, i.operador_num, p.pergunta FROM incs i LEFT JOIN pinc p ON p.codigo = i.codigo WHERE $where ORDER BY i.emitido_em DESC LIMIT " . ($g === 'nenhum' ? $lim : min($lim, 20)), $p);
    $res['legenda'] = 'W advertência, C interdição de componente, S interdição da instalação. INCs vinculados a estruturas (inspeções de plataforma) desde ~1986.';
    return $res;
}

function tool_consultar_pinc($a)
{
    if ($c = arg($a, 'codigo')) {
        $r = q_one('SELECT * FROM pinc WHERE codigo = ?', array(strtoupper($c)));
        if (!$r) {
            throw new GoaToolError("Código PINC $c não encontrado (pode ser código histórico fora das listas disponíveis).");
        }
        $r['cfr'] = json_list($r['cfr']);
        $r['categoria_descricao'] = q_val('SELECT descricao FROM categorias_inc WHERE letra = ?', array($r['categoria']));
        $r['incs_emitidos'] = q_one('SELECT COUNT(*) n, SUM(medida=\'W\') w, SUM(medida=\'C\') c, SUM(medida=\'S\') s, MIN(emitido_em) primeiro, MAX(emitido_em) ultimo FROM incs WHERE codigo = ?', array($r['codigo']));
        $r['penalidades_relacionadas'] = q_all('SELECT ano_fiscal, operador, caso, valor_usd FROM penalidades WHERE incs LIKE ?', array('%"' . $r['codigo'] . '"%'));
        return $r;
    }
    $q = (string)arg($a, 'busca', '');
    $lim = arg_int($a, 'limite', 30, 1, 900);
    $rows = q_all('SELECT p.codigo, p.pergunta, p.cfr, p.medida_tipica, p.lista_2016, (SELECT COUNT(*) FROM incs i WHERE i.codigo = p.codigo) incs_emitidos FROM pinc p WHERE p.pergunta LIKE ? OR p.cfr LIKE ? OR p.codigo LIKE ? ORDER BY incs_emitidos DESC LIMIT ' . $lim, array('%' . $q . '%', '%' . $q . '%', strtoupper($q) . '%'));
    return array('categorias' => q_all('SELECT * FROM categorias_inc'), 'resultados' => $rows);
}

function tool_buscar_penalidades($a)
{
    $w = array('1=1');
    $p = array();
    if ($t = arg($a, 'busca')) {
        $w[] = '(descricao LIKE ? OR caso LIKE ? OR incs LIKE ? OR cfr LIKE ?)';
        array_push($p, '%' . $t . '%', '%' . $t . '%', '%' . $t . '%', '%' . $t . '%');
    }
    if ($t = arg($a, 'operador')) {
        $w[] = 'operador LIKE ?';
        $p[] = '%' . $t . '%';
    }
    if ($t = arg($a, 'ano_fiscal')) {
        $w[] = 'ano_fiscal = ?';
        $p[] = (int)$t;
    }
    $where = implode(' AND ', $w);
    $lim = arg_int($a, 'limite', 50, 1, 200);
    return array(
        'resumo' => q_one("SELECT COUNT(*) casos, SUM(valor_usd) total_usd FROM penalidades WHERE $where", $p),
        'totais_oficiais_por_ano_fiscal' => q_all('SELECT * FROM penalidades_ano ORDER BY ano_fiscal'),
        'por_operador' => q_all("SELECT operador, COUNT(*) casos, SUM(valor_usd) total_usd FROM penalidades WHERE $where GROUP BY operador ORDER BY total_usd DESC LIMIT 20", $p),
        'casos' => q_all("SELECT * FROM penalidades WHERE $where ORDER BY valor_usd DESC LIMIT $lim", $p),
        'observacao' => 'Penalidades civis pagas FY2017–FY2025, extraídas dos relatórios do BSEE (98% do valor oficial reconciliado).',
    );
}

function tool_buscar_cfr($a)
{
    $w = array('reservada = 0');
    $p = array();
    if ($t = arg($a, 'busca')) {
        $w[] = '(secao LIKE ? OR titulo LIKE ? OR subparte LIKE ?)';
        array_push($p, $t . '%', '%' . $t . '%', '%' . $t . '%');
    }
    if ($t = arg($a, 'parte')) {
        $w[] = 'parte LIKE ?';
        $p[] = '%' . $t;
    }
    $lim = arg_int($a, 'limite', 60, 1, 600);
    $rows = q_all('SELECT parte, secao, titulo, subparte FROM cfr_secoes WHERE ' . implode(' AND ', $w) . " LIMIT $lim", $p);
    foreach ($rows as &$r) {
        if (preg_match('/^(\d+) CFR/', $r['parte'], $m)) {
            $r['link'] = 'https://www.ecfr.gov/current/title-' . $m[1] . '/section-' . $r['secao'];
        }
    }
    unset($r);
    return array('partes_disponiveis' => q_all('SELECT parte, parte_titulo, COUNT(*) secoes FROM cfr_secoes GROUP BY parte'), 'secoes' => $rows, 'observacao' => 'Só a estrutura (número, título, subparte) do eCFR vigente; o texto integral está no link.');
}

function tool_matriz_risco($a)
{
    list($s) = resolve_struct(arg($a, 'ativo', ''));
    $ls = (string)$s['lease'];
    $T = today_int();
    $y5 = $T - 50000;
    $r5 = q_all('SELECT codigo, medida, emitido_em FROM incs WHERE complex_id = ? AND emitido_em >= ?', array($s['complex_id'], $y5));
    $cnt = function ($letters) use ($r5) {
        return count(array_filter($r5, function ($r) use ($letters) {
            return strpos($letters, $r['codigo'][0]) !== false;
        }));
    };
    $by = function ($m) use ($r5) {
        return count(array_filter($r5, function ($r) use ($m) {
            return $r['medida'] === $m;
        }));
    };
    $g111 = count(array_filter($r5, function ($r) {
        return $r['codigo'] === 'G111';
    }));
    $inc = incidents_block($s['area'], $s['bloco'], $ls, 1)['resumo'];
    $sumq = q_one('SELECT SUM(guindaste) cr, SUM(vazamento) lk, SUM(perda_fluido) ob FROM incidentes WHERE (? <> \'\' AND lease = ?) OR (area = ? AND bloco = ?)', array($ls, $ls, $s['area'], $s['bloco']));
    $ta = $ls !== '' ? (int)q_val("SELECT COUNT(*) FROM pocos WHERE lease = ? AND status = 'TA'", array($ls)) : 0;
    $out = (int)q_val("SELECT COUNT(*) FROM dutos WHERE status = 'OUT' AND ((origem_area = ? AND origem_bloco = ?) OR (? <> '' AND origem_lease = ?))", array($s['area'], $s['bloco'], $ls, $ls));
    $L = $ls !== '' ? q_one('SELECT status FROM leases WHERE lease = ?', array($ls)) : null;
    $deadLease = $L && !in_array($L['status'], LIVE_LEASE, true) && empty($s['removida_em']);
    $age = $s['instalada_em'] ? (int)date('Y') - intdiv((int)$s['instalada_em'], 10000) : 0;
    $idle = empty($s['removida_em']) && !($s['boed_media_12m'] > 0);
    $c = function ($x) {
        return max(0, min(100, (int)(round($x / 5) * 5)));
    };
    $sc = array(
        'ps' => $c($cnt('PFH') * 3 + $inc['incendio'] * 8 + $inc['explosao'] * 15 + $inc['liberacao_gas'] * 6 + $inc['perda_controle_poco'] * 20 + 10),
        'rc' => $c(count($r5) * 3 + $by('C') * 2 + $by('S') * 20 + 10),
        'wi' => $c($ta * 8 + $inc['perda_controle_poco'] * 30 + $cnt('BDCW') * 4 + 15),
        'mi' => $c(($age >= 40 ? 60 : ($age >= 30 ? 45 : ($age >= 20 ? 30 : 15))) + $g111 * 4 + $cnt('I') * 3),
        'dc' => $c(($idle ? 45 : 0) + ($s['abandono_p70'] ? min(30, $s['abandono_p70'] / 1e6 * 1.5) : 15) + $ta * 4 + $out * 5 + ($deadLease ? 25 : 0)),
        'en' => $c($cnt('EQ') * 8 + (int)$sumq['lk'] * 6 + (int)$sumq['ob'] * 6 + 10),
        'oc' => $c($inc['feridos'] * 5 + $inc['fatalidades'] * 50 + (int)$sumq['cr'] * 4 + 10),
    );
    $notes = array(
        'ps' => $cnt('PFH') . ' INCs de produção/elétrica/H2S em 5 anos; ' . $inc['incendio'] . ' incêndios, ' . $inc['liberacao_gas'] . ' liberações de gás',
        'rc' => count($r5) . ' INCs em 5 anos (' . $by('S') . ' S, ' . $by('C') . ' C)',
        'wi' => "$ta poços TA; " . $inc['perda_controle_poco'] . ' perdas de controle',
        'mi' => "$age anos; $g111 INCs G-111 (manutenção)",
        'dc' => ($idle ? 'sem produção 12m; ' : '') . 'P70 ' . usd_txt($s['abandono_p70']) . "; $out dutos fora de serviço" . ($deadLease ? '; lease não vigente' : ''),
        'en' => $cnt('EQ') . ' INCs de poluição/ambiental; ' . (int)$sumq['lk'] . ' vazamentos',
        'oc' => $inc['feridos'] . ' feridos, ' . $inc['fatalidades'] . ' fatalidades no lease/bloco',
    );
    $dims = (content_app('matriz_risco') ?: array())['dimensoes']['linhas'] ?? array(array('ps', 'Segurança de processo', 20), array('rc', 'Conformidade regulatória', 20), array('wi', 'Integridade de poços', 15), array('mi', 'Integridade mecânica e estrutural', 15), array('dc', 'Descomissionamento', 15), array('en', 'Meio ambiente', 10), array('oc', 'Segurança ocupacional', 5));
    $rows = array();
    $tw = 0;
    $tv = 0;
    foreach ($dims as $d) {
        $rows[] = array('dimensao' => $d[1], 'codigo' => $d[0], 'nota' => $sc[$d[0]], 'peso' => $d[2], 'base' => $notes[$d[0]]);
        $tw += $d[2];
        $tv += $sc[$d[0]] * $d[2];
    }
    $v = round($tv / max(1, $tw), 1);
    $band = $v >= 75 ? 'crítica' : ($v >= 50 ? 'alta' : ($v >= 25 ? 'moderada' : 'baixa'));
    $rfList = (content_app('matriz_risco') ?: array())['condicoes_criticas'] ?? array();
    $auto = array();
    if (q_val("SELECT 1 FROM incs WHERE complex_id = ? AND medida = 'S' AND emitido_em >= ?", array($s['complex_id'], $T - 10000))) {
        $auto[] = $rfList[0] ?? 'Facility shut-in (S) vigente';
    }
    if ($deadLease) {
        $auto[] = $rfList[5] ?? 'Descomissionamento vencido';
    }
    return array(
        'ativo' => struct_brief($s),
        'indice_exposicao' => $v,
        'faixa' => $band,
        'dimensoes' => $rows,
        'condicoes_criticas_detectadas_automaticamente' => $auto,
        'condicoes_criticas_a_verificar_no_data_room' => $rfList,
        'metodo' => 'Notas sugeridas (0 = sem deficiência, 100 = muito desfavorável) calculadas dos dados públicos com a mesma fórmula da aba GRIS do app; ajustar com evidências do data room. Informação desconhecida não deve receber nota favorável. Pesos propostos pela ferramenta, não pelo BSEE/BOEM.',
    );
}

function tool_conteudo_referencia($a)
{
    $all = array();
    foreach (q_all("SELECT chave FROM bruto WHERE conjunto = 'conteudo_app'") as $r) {
        $all[] = $r['chave'];
    }
    $sec = arg($a, 'secao');
    if (!$sec) {
        return array('secoes_disponiveis' => $all, 'dica' => 'textos_abas traz o texto de cada aba do app (regulatório, fontes, limitações etc.).');
    }
    if (!in_array($sec, $all, true)) {
        throw new GoaToolError('Seção inexistente. Disponíveis: ' . implode(', ', $all));
    }
    return array($sec => content_app($sec));
}

/* ---------------- esquema e SQL */

function schema_docs()
{
    return array(
        'estruturas' => array('Plataformas e estruturas (BSEE Platform Structures + produção + INCs + custo de abandono). Uma linha por estrutura; complex_id agrupa as estruturas de um complexo.', array(
            'principal' => '1 = estrutura principal do complexo', 'tipo' => 'FIXED, CAIS, WP, SEMI, SPAR, TLP, MTLP, MOPU, CT (torre complacente), FPSO, UNK', 'situacao' => 'produzindo | ociosa (instalada sem produção 12m) | removida',
            'incs_total' => 'INCs desde 1986 (incs_w/c/s por medida)', 'incs_5a' => 'INCs nos últimos 5 anos', 'boed_media_12m' => 'BOE/d médio 12 meses (complexo)', 'boed_ultimo_mes' => 'BOE/d no último mês (inferido)', 'pocos_produzindo' => 'poços produzindo no último mês (inferido)',
            'abandono_p50' => 'estimativa BSEE de custo de abandono (US$); NULL = sem estimativa', 'distrito' => 'distrito BSEE'
        )),
        'leases' => array('Leases (concessões) com status e vigência.', array('status' => 'PRIMRY, PROD, UNIT, SOP, DSO, OPERNS, CONSOL (vigentes) | EXPIR, RELINQ, TERMIN, ...', 'vigente' => '1 se status vigente', 'osfr_empresa' => 'responsável OSFR (30 CFR 553)')),
        'lease_titulares' => array('Titulares (record title) do lease.', array('situacao' => 'atual | anterior')),
        'lease_cessoes' => array('Cadeia de cessões.', array('tipo' => 'RT record title, OR operating rights, P outro')),
        'producao_lease_ano' => array('Produção anual por lease (OGOR).', array('agua_bbl' => 'terceiro valor da série; provavelmente água produzida (inferido)')),
        'producao_complexo_ano' => array('Produção média anual do complexo em BOE/d.', array()),
        'lease_registro' => array('Serial Register (BOEM) e atividade de poços: leilão, royalty, bônus, contagens de APM/APD/EOR/WAR/BHP e documentos escaneados.', array()),
        'lease_planos' => array('Planos EP/DOCD (BOEM).', array('decisao' => 'A aprovado, D reprovado, C cancelado, X retirado, M modificação, V revisão', 'nepa' => 'CER/CERA exclusão categórica; SEA avaliação ambiental')),
        'lease_apm_ano' => array('Licenças de modificação (APM) por ano e operação (ABANDON, COMP, ENHANCE, INFORM, OTHER, UTIL, WORKOVER).', array()),
        'pocos' => array('Poços com status ativo, TA ou suspenso (eWell / Boreholes).', array('status' => 'COM completado, TA abandono temporário, DSI perfuração suspensa, ST, PA, ...', 'tipo' => 'código E/D do cadastro (inferido: exploratório/desenvolvimento)', 'abandono_p70' => 'estimativa BSEE (US$)')),
        'dutos' => array('Segmentos de duto (Pipeline Masters).', array('status' => 'ACT ativo, OUT fora de serviço, DECP abandonado no local, DECR/REM removido, PABN abandono proposto, PREM remoção proposta, ...', 'lamina_ft' => 'inferido', 'data_18' => 'data sem rótulo no app (inferido: aprovação de abandono/situação)', 'abandono_custo_a' => 'estimativa de abandono do segmento (rótulo inferido)')),
        'incidentes' => array('Incidentes reportados ao BSEE (out/2012 a dez/2024; 2019 ausente). Colunas numéricas = contagem/indicador do evento.', array('perda_fluido' => 'rótulo inferido', 'erro_humano' => 'causa humana', 'falha_equipamento' => 'causa de equipamento', 'clima' => 'clima como fator')),
        'incs' => array('INCs (notificações de não conformidade) emitidos em inspeções de plataforma.', array('medida' => 'W advertência, C interdição de componente, S interdição da instalação', 'operador_num' => 'número BSEE da empresa (tabela operadores)')),
        'pinc' => array('Lista PINC: o que o inspetor verifica em cada código.', array('cfr' => 'JSON com seções do CFR', 'lista_2016' => '1 = código só da lista de 2016')),
        'operadores_ano' => array('INCs e inspeções por operador e ano.', array('inspecoes_2' => 'segunda contagem de inspeção da fonte (inferido)')),
        'campos' => array('Atlas de campos e reservas (BOEM).', array('classe' => 'PDP, PDN, PU', 'status' => 'A ativo, E esgotado', 'mecanismo' => 'PAR, WTR, DEP, COM, SLG, GCP, UNK', 'pct_produzido' => '% do BOE original recuperável já produzido')),
        'aprovacoes' => array('Aprovações de conformidade alternativa, desvios e prorrogações (escopo complexo ou lease).', array()),
        'plataforma_cadastro' => array('Platform Masters (complexo): equipamentos e operação na última revisão.', array()),
        'plataforma_estrutura_cadastro' => array('Platform Structures (estrutura): conveses, slots, completações submarinas, autorização.', array()),
        'bruto' => array('Registros originais em JSON: conjunto meta, lease2 (por lease) e conteudo_app.', array()),
        'mapa_linhas' => array('Camadas do mapa: prot (proteção), fed (limite federal), plan (área de planejamento), pipe (dutos simplificados).', array()),
    );
}

function tool_esquema($a)
{
    $docs = schema_docs();
    $t = arg($a, 'tabela');
    $tables = array_column(q_all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"), 'name');
    if ($t) {
        if (!in_array($t, $tables, true)) {
            throw new GoaToolError('Tabela inexistente. Tabelas: ' . implode(', ', $tables));
        }
        $cols = array();
        foreach (q_all('PRAGMA table_info(' . $t . ')') as $c) {
            $cols[] = array('coluna' => $c['name'], 'tipo' => $c['type'], 'nota' => $docs[$t][1][$c['name']] ?? null);
        }
        return array('tabela' => $t, 'descricao' => $docs[$t][0] ?? null, 'linhas' => (int)q_val("SELECT COUNT(*) FROM \"$t\""), 'colunas' => array_map('strip_nulls', $cols), 'exemplo' => q_all("SELECT * FROM \"$t\" LIMIT 2"));
    }
    $out = array();
    foreach ($tables as $name) {
        $out[] = array('tabela' => $name, 'descricao' => $docs[$name][0] ?? null, 'colunas' => implode(', ', array_column(q_all('PRAGMA table_info(' . $name . ')'), 'name')));
    }
    return array('tabelas' => array_map('strip_nulls', $out), 'convencoes' => 'Datas inteiras AAAAMMDD (ano = data/10000). Chaves de ligação: complex_id (estruturas, incs, producao_complexo_ano, plataforma_*), lease (leases, lease_*, pocos, dutos.origem_lease, incidentes, estruturas), area+bloco, campo. Função extra: norm_emp(nome) normaliza nomes de empresa.');
}

function tool_consulta_sql($a)
{
    $sql = trim((string)arg($a, 'sql', ''));
    $sql = rtrim($sql, "; \n\t");
    if ($sql === '') {
        throw new GoaToolError('Informe a consulta SQL (SELECT ou WITH).');
    }
    if (!preg_match('/^\s*(SELECT|WITH)\b/i', $sql) || strpos($sql, ';') !== false && preg_match('/;\s*\S/', $sql)) {
        throw new GoaToolError('Apenas uma consulta SELECT/WITH por vez (somente leitura).');
    }
    if (preg_match('/\b(ATTACH|DETACH|PRAGMA|VACUUM|load_extension)\b/i', preg_replace("/'[^']*'/", "''", $sql))) {
        throw new GoaToolError('Comando não permitido: a base é somente leitura.');
    }
    $lim = arg_int($a, 'limite', 200, 1, 5000);
    @set_time_limit(30);
    $t0 = microtime(true);
    try {
        $st = goa_db()->query($sql);
    } catch (PDOException $e) {
        throw new GoaToolError('Erro SQL: ' . $e->getMessage() . '. Use a ferramenta esquema para ver tabelas e colunas.');
    }
    $rows = array();
    $more = false;
    while ($r = $st->fetch(PDO::FETCH_ASSOC)) {
        if (count($rows) >= $lim) {
            $more = true;
            break;
        }
        $rows[] = $r;
    }
    return array('linhas' => count($rows), 'truncado' => $more ? "sim: mais de $lim linhas; use LIMIT/agregação ou aumente limite" : 'não', 'tempo_ms' => (int)((microtime(true) - $t0) * 1000), 'resultado' => $rows);
}

function tool_dados_brutos($a)
{
    $set = (string)arg($a, 'conjunto', '');
    $key = arg($a, 'chave');
    $dir = goa_data_dir();
    $files = array_map(function ($f) {
        return basename($f, '.js');
    }, glob($dir . '/*.js'));
    if ($set === '') {
        $list = array();
        foreach ($files as $f) {
            $list[$f] = round(filesize("$dir/$f.js") / 1048576, 2) . ' MB';
        }
        return array('conjuntos' => $list, 'extras' => array('conteudo_app'), 'uso' => 'conjunto + chave (caminho separado por pontos, ex.: lease2 + G12119, meta + counts, prodarea + rank.oil, catalog + 0.g). Conjuntos acima de 3 MB só por chave de primeiro nível quando indexados (lease2) ou via consulta_sql.');
    }
    if ($set === 'conteudo_app' || $set === 'lease2' || $set === 'meta') {
        $parts = $key === null ? array() : explode('.', (string)$key);
        if ($set === 'lease2' && !$parts) {
            throw new GoaToolError('lease2 é grande: informe a chave (número do lease).');
        }
        if (!$parts) {
            return array('chaves' => array_column(q_all('SELECT chave FROM bruto WHERE conjunto = ?', array($set)), 'chave'));
        }
        $v = brute($set, array_shift($parts));
    } else {
        if (!in_array($set, $files, true)) {
            throw new GoaToolError('Conjunto inexistente. Disponíveis: ' . implode(', ', $files) . ', conteudo_app');
        }
        if (filesize("$dir/$set.js") > 3 * 1048576) {
            throw new GoaToolError("O conjunto $set é grande demais para leitura bruta; ele está normalizado nas tabelas SQL (use esquema e consulta_sql).");
        }
        @ini_set('memory_limit', '512M');
        $v = goa_load_js($dir, $set);
        $parts = $key === null ? array() : explode('.', (string)$key);
    }
    foreach ($parts as $p) {
        if (!is_array($v) || !array_key_exists($p, $v)) {
            throw new GoaToolError("Chave '$p' não encontrada." . (is_array($v) ? ' Algumas chaves: ' . implode(', ', array_slice(array_keys($v), 0, 30)) : ''));
        }
        $v = $v[$p];
    }
    if (is_array($v) && strlen(json_encode($v)) > 60000) {
        $keys = array_keys($v);
        return array('aviso' => 'Conteúdo grande; mostrando a estrutura. Aprofunde com chave mais específica.', 'n_itens' => count($v), 'primeiras_chaves' => array_slice($keys, 0, 100), 'exemplo' => $v[$keys[0]]);
    }
    return array('conjunto' => $set, 'chave' => $key, 'valor' => $v);
}

/* ======================================================================= registro das ferramentas */

function goa_tools()
{
    $s = function ($props, $req = array()) {
        return array('type' => 'object', 'properties' => $props ?: new stdClass(), 'required' => $req, 'additionalProperties' => false);
    };
    $str = function ($d) {
        return array('type' => 'string', 'description' => $d);
    };
    $int = function ($d) {
        return array('type' => 'integer', 'description' => $d);
    };
    $lim = $int('Máximo de itens nas listas (padrão 40).');
    return array(
        'visao_geral' => array('Visão geral da base GoA: datas de atualização, contagens, panorama das estruturas, carteiras de ativos de interesse (alvos e non-op), dicionários de códigos e guia de qual ferramenta usar. Chame primeiro numa conversa nova.', $s(array())),
        'buscar_ativos' => array('Busca plataformas/estruturas do Golfo da América por nome, área/bloco (ex.: "GC 640"), lease, Complex ID, campo ou operador. Vários termos separados por vírgula (OU). Retorna Complex ID, operador, produção, INCs e custo de abandono.', $s(array(
            'busca' => $str('Termos separados por vírgula, ex.: "Baldpate, Petronius, MC 724".'),
            'carteira' => array('type' => 'string', 'enum' => array('alvos', 'nonop', 'todos8', 'ts'), 'description' => 'Lista pronta do app: alvos (Baldpate, Petronius, Gulfstar 1), nonop (Lobster, Cognac, Auger TLP, Salsa, Enchilada), todos8, ts (produzindo, operadas por Talos ou Shell).'),
            'situacao' => array('type' => 'string', 'enum' => array('todas', 'instalada', 'produzindo', 'ociosa', 'removida'), 'description' => 'Padrão: todas.'),
            'operador' => $str('Trecho do nome do operador.'),
            'tipo' => array('type' => 'array', 'items' => array('type' => 'string'), 'description' => 'Tipos: FIXED, CAIS, WP, SEMI, SPAR, TLP, MTLP, MOPU, CT, FPSO.'),
            'lamina_min' => $int('Lâmina d\'água mínima (pés).'), 'lamina_max' => $int('Lâmina d\'água máxima (pés).'),
            'apenas_principais' => array('type' => 'boolean', 'description' => 'Só a estrutura principal de cada complexo.'),
            'ordenar_por' => array('type' => 'string', 'enum' => array('relevancia', 'producao', 'lamina', 'abandono', 'incs', 'idade')),
            'limite' => $int('Máximo de resultados (padrão 30).'),
        ))),
        'ficha_ativo' => array('Dossiê completo de due diligence de uma plataforma (como a ficha do app): dados da estrutura, sinais de atenção, lease (titulares, cessões, OSFR, abandono, produção), INCs e códigos PINC mais autuados, produção do complexo, poços, dutos, incidentes, investigações, especificações técnicas, campo e reservas, Serial Register (leilão, planos, APM, BHP), aprovações/desvios e pedidos de plataforma.', $s(array(
            'ativo' => $str('Complex ID (ex.: 70012), "id-n" (70012-1), área/bloco (VK 786) ou nome (Petronius).'),
            'secoes' => array('type' => 'array', 'items' => array('type' => 'string', 'enum' => array('sinais_atencao', 'lease', 'incs', 'producao', 'pocos', 'dutos', 'incidentes', 'investigacoes', 'especificacoes', 'campo', 'registro_lease', 'aprovacoes', 'pedidos_plataforma', 'foto')), 'description' => 'Opcional: limitar às seções pedidas (padrão: todas).'),
            'limite_itens' => $lim,
        ), array('ativo'))),
        'consultar_lease' => array('Tudo sobre um lease (concessão): status, vigência, titulares atuais e anteriores, cessões, gravames, OSFR, estimativas de abandono, produção anual, Serial Register, planos EP/DOCD, APM, BHP, poços, estruturas, dutos, incidentes, investigações e aprovações.', $s(array('lease' => $str('Número do lease, ex.: G12119.'), 'limite_itens' => $lim), array('lease'))),
        'consultar_campo' => array('Campo do Atlas de reservas do BOEM: volumes originais, produzidos e remanescentes, mecanismo, leases, estruturas e produção anual somada dos leases.', $s(array('campo' => $str('Código (ex.: VK786) ou nome (ex.: Petronius).')), array('campo'))),
        'consultar_operador' => array('Perfil regulatório e de exposição de uma empresa: INCs e inspeções por ano, estruturas operadas, custo de abandono, poços, dutos, incidentes, penalidades civis, leases como titular, OSFR e ranking de produção.', $s(array('operador' => $str('Trecho do nome (ex.: Talos, Hess, Chevron) ou número BSEE.'), 'ano_inicial' => $int('Ano inicial para incidentes (padrão: 5 anos atrás).'), 'limite_itens' => $lim), array('operador'))),
        'buscar_incidentes' => array('Busca incidentes offshore reportados ao BSEE (out/2012–dez/2024) com totais de fatalidades, feridos, incêndios, explosões etc.', $s(array(
            'texto' => $str('Trecho da descrição.'), 'operador' => $str('Trecho do operador.'), 'ano' => $int('Ano.'), 'desde' => $int('Data inicial AAAAMMDD.'), 'ate' => $int('Data final AAAAMMDD.'),
            'area' => $str('Área (ex.: GC).'), 'bloco' => $str('Bloco.'), 'lease' => $str('Lease.'),
            'tipo_evento' => array('type' => 'array', 'items' => array('type' => 'string', 'enum' => INCID_TIPOS), 'description' => 'Só incidentes com esses eventos.'),
            'limite' => $int('Padrão 25.'), 'offset' => $int('Paginação.'),
        ))),
        'buscar_incs' => array('INCs (notificações de não conformidade) de inspeções de plataforma, filtráveis por ativo, operador, código PINC, medida (W/C/S) e período, com agrupamento.', $s(array(
            'ativo' => $str('Ativo (Complex ID, área/bloco ou nome).'), 'complex_id' => $str('Complex ID.'), 'operador' => $str('Trecho do nome da empresa autuada (operador na data do INC).'),
            'codigo' => $str('Código PINC ou prefixo (ex.: P, G111).'), 'medida' => array('type' => 'string', 'enum' => array('W', 'C', 'S')),
            'desde' => $int('AAAAMMDD.'), 'ate' => $int('AAAAMMDD.'),
            'agrupar_por' => array('type' => 'string', 'enum' => array('codigo', 'ano', 'complexo', 'medida', 'categoria', 'nenhum'), 'description' => 'Padrão: codigo.'),
            'limite' => $int('Padrão 50.'),
        ))),
        'consultar_pinc' => array('Lista PINC do BSEE: o que o inspetor verifica em cada código, seções do CFR, quantos INCs foram emitidos e penalidades relacionadas.', $s(array('codigo' => $str('Código exato (ex.: P280).'), 'busca' => $str('Texto, seção do CFR ou prefixo.'), 'limite' => $int('Padrão 30.')))),
        'buscar_penalidades' => array('Penalidades civis pagas ao BSEE (FY2017–FY2025): casos, valores, descrição da violação, INCs e CFR.', $s(array('busca' => $str('Texto, caso, código INC ou CFR.'), 'operador' => $str('Trecho do operador.'), 'ano_fiscal' => $int('Ano fiscal.'), 'limite' => $int('Padrão 50.')))),
        'buscar_cfr' => array('Seções dos regulamentos aplicáveis (30 CFR 250/254/550/551/553/556/560/1202/1206, 33 CFR 140–147, 40 CFR, 49 CFR 192/195, 29 CFR 1910) com link para o eCFR.', $s(array('busca' => $str('Número (ex.: 250.1703) ou palavras do título (ex.: decommission).'), 'parte' => $str('Ex.: 250, 556.'), 'limite' => $int('Padrão 60.')))),
        'matriz_risco' => array('Matriz de exposição do ativo (aba GRIS): notas sugeridas por dimensão (segurança de processo, conformidade, poços, integridade, descomissionamento, meio ambiente, ocupacional), índice ponderado e condições críticas.', $s(array('ativo' => $str('Complex ID, área/bloco ou nome.')), array('ativo'))),
        'conteudo_referencia' => array('Conteúdo de referência do app: órgãos reguladores, etapas de transferência, meio ambiente, legislação, SEMS x SGSO, estudos técnicos, normas, matriz de risco, checklist do data room (VDR), carteiras, dicionários, fotos e textos das abas. Sem secao, lista as seções.', $s(array('secao' => $str('Nome da seção.')))),
        'esquema' => array('Tabelas e colunas da base SQL (com notas de significado). Use antes de consulta_sql.', $s(array('tabela' => $str('Opcional: detalhar uma tabela.')))),
        'consulta_sql' => array('Consulta SQL somente leitura (SQLite, SELECT/WITH) sobre TODAS as tabelas da base GoA: estruturas, leases, titulares, cessões, produção, poços, dutos, incidentes, INCs, PINC, penalidades, campos, aprovações, especificações, CFR etc. Para análises e cruzamentos que as outras ferramentas não cobrem.', $s(array('sql' => $str('Uma consulta SELECT ou WITH.'), 'limite' => $int('Máximo de linhas devolvidas (padrão 200, até 5000).')), array('sql'))),
        'dados_brutos' => array('Registro original (JSON) de qualquer conjunto de dados do app, por caminho de chaves. Sem argumentos, lista os conjuntos.', $s(array('conjunto' => $str('Ex.: lease2, meta, prodarea, catalog, fields, pinc, geo, conteudo_app.'), 'chave' => $str('Caminho separado por pontos, ex.: G12119 ou rank.oil.')))),
    );
}

function goa_call_tool($name, $args)
{
    $fn = 'tool_' . $name;
    if (!array_key_exists($name, goa_tools()) || !function_exists($fn)) {
        throw new GoaToolError("Ferramenta desconhecida: $name");
    }
    return $fn(is_array($args) ? $args : array());
}
