<?php
/*
 * Constrói a base SQLite do MCP a partir de app/data/*.js (os mesmos arquivos que o app usa).
 * Cada arquivo tem a forma  window.D=window.D||{};D.<nome>=<JSON>;
 * A base é refeita automaticamente quando os arquivos de dados mudam (ver goa_db()).
 * Compatível com PHP 7.4+ (extensões pdo_sqlite e json).
 */

const GOA_SCHEMA_VERSION = 3;

/* Assinatura dos dados: muda quando qualquer arquivo de dados muda de tamanho ou de data de build. */
function goa_data_signature($dataDir)
{
    $parts = array('v' . GOA_SCHEMA_VERSION);
    $files = glob($dataDir . '/*.js');
    sort($files);
    foreach ($files as $f) {
        $parts[] = basename($f) . ':' . filesize($f);
    }
    $meta = @file_get_contents($dataDir . '/meta.js', false, null, 0, 200);
    if ($meta !== false && preg_match('/"built":"([^"]+)"/', $meta, $m)) {
        $parts[] = 'built:' . $m[1];
    }
    $extra = dirname(__DIR__) . '/conteudo_app.json';
    if (is_file($extra)) {
        $parts[] = 'conteudo:' . filesize($extra);
    }
    return sha1(implode('|', $parts));
}

function goa_load_js($dataDir, $name)
{
    $raw = file_get_contents($dataDir . '/' . $name . '.js');
    if ($raw === false) {
        throw new RuntimeException("Arquivo de dados ausente: $name.js");
    }
    $needle = 'D.' . $name . '=';
    $p = strpos($raw, $needle);
    if ($p === false) {
        throw new RuntimeException("Formato inesperado em $name.js");
    }
    $json = rtrim(substr($raw, $p + strlen($needle)), " \t\r\n;");
    unset($raw);
    $data = json_decode($json, true, 512, JSON_BIGINT_AS_STRING);
    if ($data === null && json_last_error() !== JSON_ERROR_NONE) {
        throw new RuntimeException("JSON inválido em $name.js: " . json_last_error_msg());
    }
    return $data;
}

function goa_build($dataDir, $dbPath)
{
    @set_time_limit(0);
    $lim = ini_get('memory_limit');
    if ($lim !== '-1') {
        @ini_set('memory_limit', '1024M');
    }
    $tmp = $dbPath . '.tmp-' . getmypid();
    @unlink($tmp);
    $db = new PDO('sqlite:' . $tmp);
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->exec('PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA page_size=4096;');
    $db->exec(goa_schema_sql());
    $db->beginTransaction();

    $ins = function ($table, $cols) use ($db) {
        $sql = 'INSERT INTO ' . $table . ' (' . implode(',', $cols) . ') VALUES (' . rtrim(str_repeat('?,', count($cols)), ',') . ')';
        return $db->prepare($sql);
    };
    $raw = $ins('bruto', array('conjunto', 'chave', 'json'));
    $putRaw = function ($set, $key, $val) use ($raw) {
        $raw->execute(array($set, (string)$key, json_encode($val, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)));
    };
    $d0 = function ($v) {
        return ($v === null || $v === '' || $v === 0 || $v === '0') ? null : (int)$v;
    };
    $nz = function ($v) {
        return ($v === '' ? null : $v);
    };
    $b = function ($v) {
        return $v ? 1 : 0;
    };
    $js = function ($v) {
        return ($v === null || $v === array()) ? null : json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    };

    /* ---------------- meta */
    $meta = goa_load_js($dataDir, 'meta');
    foreach ($meta as $k => $v) {
        $putRaw('meta', $k, $v);
    }
    $st = $ins('info', array('chave', 'valor'));
    $st->execute(array('dados_processados_em', $meta['built'] ?? null));
    $st->execute(array('ultima_producao_plataforma', (string)($meta['latestPlatformProd'] ?? '')));
    $st->execute(array('ultima_producao_lease', (string)($meta['latestLeaseProd'] ?? '')));
    $st->execute(array('contagens', json_encode($meta['counts'] ?? array())));
    $st = $ins('producao_ocs_ano', array('produto', 'ano', 'golfo', 'pacifico', 'alasca'));
    foreach (array('ocsprod_oilyear.txt' => 'oleo_bbl', 'ocsprod_gasyear.txt' => 'gas_mcf') as $f => $prod) {
        foreach (($meta['ocsprod'][$f] ?? array()) as $r) {
            $st->execute(array($prod, (int)$r['PROD_YEAR'], (float)$r['GULF_PROD'], (float)$r['PACIFIC_PROD'], (float)$r['ALASKA_PROD']));
        }
    }
    $st = $ins('categorias_inc', array('letra', 'descricao'));
    foreach (($meta['catname'] ?? array()) as $k => $v) {
        $st->execute(array($k, $v));
    }
    $st = $ins('penalidades_ano', array('ano_fiscal', 'quantidade', 'valor_usd'));
    foreach (($meta['cptot'] ?? array()) as $y => $v) {
        $st->execute(array((int)$y, $v[0], $v[1]));
    }
    $st = $ins('incidentes_ano', array('ano', 'incidentes', 'fatalidades', 'feridos', 'incendios', 'explosoes', 'perda_controle_poco', 'liberacao_gas', 'colisoes'));
    foreach (($meta['incy'] ?? array()) as $y => $v) {
        $st->execute(array_merge(array((int)$y), array_pad(array_slice($v, 0, 8), 8, null)));
    }
    unset($meta);

    /* ---------------- estruturas */
    $S = goa_load_js($dataDir, 'structs');
    $st = $ins('estruturas', array('complex_id', 'estrutura_n', 'area', 'bloco', 'nome', 'tipo', 'operador', 'campo', 'principal', 'instalada_em', 'removida_em', 'site_clearance_em', 'distrito', 'lease', 'lamina_ft', 'lat', 'lon', 'tripulada', 'heliponto', 'destino_remocao', 'incs_total', 'incs_w', 'incs_c', 'incs_s', 'incs_5a', 'incs_5a_c', 'incs_5a_s', 'ultimo_inc_em', 'ultima_producao_em', 'boed_ultimo_mes', 'pocos_produzindo', 'boed_media_12m', 'abandono_p50', 'abandono_p70', 'abandono_p90', 'situacao'));
    foreach ($S as $s) {
        $dc = (is_array($s['dc'] ?? null) && array_sum($s['dc']) > 0) ? $s['dc'] : array(null, null, null); /* [0,0,0] = sem estimativa */
        $sit = !empty($s['rm']) ? 'removida' : ((($s['p12'] ?? 0) > 0) ? 'produzindo' : 'ociosa');
        $st->execute(array($s['id'], $s['sn'], $s['ar'], $s['bk'], $s['nm'], $s['ty'], $s['op'], $nz($s['fld'] ?? ''), $b($s['mj'] ?? 0), $d0($s['in'] ?? 0), $d0($s['rm'] ?? 0), $d0($s['sc'] ?? 0), $nz($s['ds'] ?? ''), $nz($s['ls'] ?? ''), $s['wd'] ?? null, $s['lat'] ?? null, $s['lon'] ?? null, $b($s['mn'] ?? 0), $b($s['hp'] ?? 0), $nz($s['rd'] ?? ''), $s['it'] ?? 0, $s['iw'] ?? 0, $s['ic'] ?? 0, $s['is'] ?? 0, $s['i5'] ?? 0, $s['i5c'] ?? 0, $s['i5s'] ?? 0, $d0($s['il'] ?? 0), $d0($s['pd'] ?? 0), $s['pb'] ?? null, $s['pw'] ?? null, $s['p12'] ?? 0, $dc[0], $dc[1], $dc[2], $sit));
    }
    unset($S);

    /* ---------------- operadores (INCs e inspeções por ano) */
    $O = goa_load_js($dataDir, 'oper');
    $st = $ins('operadores_ano', array('operador_num', 'operador', 'ano', 'incs_w', 'incs_c', 'incs_s', 'inspecoes', 'inspecoes_2'));
    $st2 = $ins('operadores', array('operador_num', 'operador'));
    foreach ($O as $num => $o) {
        $st2->execute(array((string)$num, $o['n']));
        foreach ($o['y'] as $y => $v) {
            $v = array_pad($v, 5, null);
            $st->execute(array((string)$num, $o['n'], (int)$y, $v[0], $v[1], $v[2], $v[3], $v[4]));
        }
    }
    unset($O);

    /* ---------------- PINC */
    $P = goa_load_js($dataDir, 'pinc');
    $st = $ins('pinc', array('codigo', 'categoria', 'pergunta', 'cfr', 'medida_tipica', 'lista_2016'));
    foreach ($P as $code => $p) {
        $st->execute(array((string)$code, substr((string)$code, 0, 1), $p['q'] ?? null, $js($p['a'] ?? null), $p['e'] ?? null, isset($p['h']) ? 1 : 0));
    }
    unset($P);

    /* ---------------- penalidades civis */
    $C = goa_load_js($dataDir, 'cp');
    $st = $ins('penalidades', array('ano_fiscal', 'operador', 'caso', 'valor_usd', 'pago_em', 'descricao', 'incs', 'cfr'));
    foreach ($C as $c) {
        $st->execute(array($c['fy'], $c['op'], $c['case'], $c['amt'], $c['paid'], $c['v'], $js($c['inc'] ?? null), $js($c['cfr'] ?? null)));
    }
    unset($C);

    /* ---------------- eCFR */
    $E = goa_load_js($dataDir, 'ecfr');
    $st = $ins('cfr_secoes', array('parte', 'parte_titulo', 'secao', 'titulo', 'subparte', 'reservada'));
    foreach ($E as $part => $pp) {
        foreach ($pp['s'] as $s) {
            $st->execute(array($part, $pp['label'] ?? null, $s[0], $s[1], $nz($s[2]), $b($s[3])));
        }
    }
    unset($E);

    /* ---------------- INCs por complexo */
    $I = goa_load_js($dataDir, 'incs');
    $st = $ins('incs', array('complex_id', 'estrutura_n', 'codigo', 'medida', 'emitido_em', 'operador_num'));
    foreach ($I as $cid => $rows) {
        foreach ($rows as $r) {
            $st->execute(array((string)$cid, $r[0], $r[1], $r[2], $d0($r[3]), $r[4] ?? null));
        }
    }
    unset($I);

    /* ---------------- produção anual por complexo */
    $PY = goa_load_js($dataDir, 'prody');
    $st = $ins('producao_complexo_ano', array('complex_id', 'ano', 'boed'));
    foreach ($PY as $cid => $ys) {
        foreach ($ys as $y => $v) {
            $st->execute(array((string)$cid, (int)$y, $v));
        }
    }
    unset($PY);

    /* ---------------- leases (titularidade, cessões, produção, abandono) */
    $L = goa_load_js($dataDir, 'leases');
    $st = $ins('leases', array('lease', 'area', 'bloco', 'status', 'vigente', 'inicio_em', 'fim_em', 'lamina_ft', 'osfr_empresa', 'osfr_inicio_em', 'osfr_fim_em', 'n_cessoes', 'n_titulares_atuais'));
    $sOw = $ins('lease_titulares', array('lease', 'empresa', 'participacao_pct', 'situacao', 'desde_em'));
    $sAs = $ins('lease_cessoes', array('lease', 'aprovada_em', 'tipo', 'cedente', 'cessionario'));
    $sPr = $ins('producao_lease_ano', array('lease', 'ano', 'oleo_bbl', 'gas_mcf', 'agua_bbl'));
    $sWc = $ins('lease_pocos_por_status', array('lease', 'status', 'quantidade'));
    $sDc = $ins('lease_abandono', array('lease', 'item', 'quantidade', 'p50', 'p70', 'p90'));
    $sNr = $ins('lease_registros_nao_obrigatorios', array('lease', 'data', 'texto'));
    $live = array('PRIMRY' => 1, 'PROD' => 1, 'UNIT' => 1, 'SOP' => 1, 'DSO' => 1, 'OPERNS' => 1, 'CONSOL' => 1);
    foreach ($L as $ls => $l) {
        $ls = (string)$ls;
        $of = $l['of'] ?? null;
        $cur = 0;
        foreach (($l['ow'] ?? array()) as $o) {
            $sOw->execute(array($ls, $o[0], $o[1], $o[2] === 'C' ? 'atual' : 'anterior', $d0($o[3] ?? 0)));
            if ($o[2] === 'C') {
                $cur++;
            }
        }
        $st->execute(array($ls, $l['ar'] ?? null, $l['bk'] ?? null, $l['st'] ?? null, isset($live[$l['st'] ?? '']) ? 1 : 0, $d0($l['ef'] ?? 0), $d0($l['ex'] ?? 0), $l['wd'] ?? null, $of ? $of[0] : null, $of ? $d0($of[1] ?? 0) : null, $of ? $d0($of[2] ?? 0) : null, count($l['as'] ?? array()), $cur));
        foreach (($l['as'] ?? array()) as $a) {
            $sAs->execute(array($ls, $d0($a[0]), $a[1], $a[2], $a[3]));
        }
        foreach (($l['pr'] ?? array()) as $y => $v) {
            $v = array_pad($v, 3, null);
            $sPr->execute(array($ls, (int)$y, $v[0], $v[1], $v[2]));
        }
        foreach (($l['wc'] ?? array()) as $k => $v) {
            $sWc->execute(array($ls, $k, $v));
        }
        foreach (($l['dc'] ?? array()) as $d) {
            $sDc->execute(array($ls, $d[0], $d[1], $d[2], $d[3], $d[4]));
        }
        foreach (($l['nr'] ?? array()) as $n) {
            $sNr->execute(array($ls, $d0($n[0]), $n[1]));
        }
    }
    unset($L);

    /* ---------------- lease2: Serial Register, planos, APM, WAR, BHP, documentos */
    $L2 = goa_load_js($dataDir, 'lease2');
    $st = $ins('lease_registro', array('lease', 'leilao_em', 'leilao', 'royalty_pct', 'bonus_usd', 'area_acres', 'aluguel_usd_acre', 'regiao', 'apm_total', 'apd_total', 'apd_ultima_em', 'eor_total', 'eor_ultimo_em', 'war_ultimo_em', 'war_ultima_sonda', 'war_ultimo_api', 'bhp_estacoes', 'relatorios_paleo', 'pocos_direcional', 'docs_poco', 'docs_plano', 'docs_lease', 'docs_sop', 'docs_wpt'));
    $sRm = $ins('lease_observacoes', array('lease', 'data', 'texto'));
    $sPl = $ins('lease_planos', array('lease', 'controle', 'tipo', 'recebido_em', 'empresa', 'decisao', 'decisao_em', 'nepa'));
    $sAy = $ins('lease_apm_ano', array('lease', 'ano', 'operacao', 'quantidade'));
    $sAl = $ins('lease_apm_recentes', array('lease', 'data', 'api', 'poco', 'operacao', 'suboperacoes', 'empresa'));
    $sWy = $ins('lease_war_ano', array('lease', 'ano', 'relatorios'));
    $sBh = $ins('lease_bhp', array('lease', 'data', 'reservatorio', 'api', 'pressao_psi', 'prof_tvd_ft', 'temperatura_f', 'campo', 'estacoes'));
    foreach ($L2 as $ls => $e) {
        $ls = (string)$ls;
        $s = $e['sale'] ?? null;
        $sc = $e['scan'] ?? array();
        $war = $e['war'] ?? null;
        $roy = $s ? ($s[2] > 1 ? $s[2] : $s[2] * 100) : null;
        $st->execute(array($ls, $s ? $d0($s[0]) : null, $s ? $s[1] : null, $roy, $s ? $s[3] : null, $s ? $s[4] : null, $s ? $s[5] : null, $s ? $s[6] : null, isset($e['apm']) ? $e['apm']['n'] : null, isset($e['apd']) ? $e['apd'][0] : null, isset($e['apd']) ? $d0($e['apd'][1]) : null, isset($e['eor']) ? $e['eor'][0] : null, isset($e['eor']) ? $d0($e['eor'][1]) : null, $war ? $d0($war['last'][0] ?? 0) : null, $war ? ($war['last'][1] ?? null) : null, $war ? ($war['last'][2] ?? null) : null, $e['bhpn'] ?? null, $e['pal'] ?? null, $e['dsv'] ?? null, $sc['well'] ?? null, $sc['plan'] ?? null, $sc['lease'] ?? null, $sc['sop'] ?? null, $sc['wpt'] ?? null));
        foreach (($e['rmk'] ?? array()) as $r) {
            $sRm->execute(array($ls, $d0($r[0]), $r[1]));
        }
        foreach (($e['plans'] ?? array()) as $p) {
            $p = array_pad($p, 7, null);
            $sPl->execute(array($ls, $p[0], $p[1], $d0($p[2]), $p[3], $nz($p[4]), $d0($p[5]), $nz($p[6])));
        }
        if (isset($e['apm'])) {
            foreach ($e['apm']['y'] as $y => $c) {
                foreach ($c as $k => $n) {
                    $sAy->execute(array($ls, (int)$y, $k, $n));
                }
            }
            foreach (($e['apm']['last'] ?? array()) as $r) {
                $sAl->execute(array($ls, $d0($r[0]), $r[1], $r[2], $r[3], $r[4], $r[5]));
            }
        }
        if ($war) {
            foreach ($war['y'] as $y => $n) {
                $sWy->execute(array($ls, (int)$y, $n));
            }
        }
        foreach (($e['bhp'] ?? array()) as $r) {
            $r = array_pad($r, 8, null);
            $sBh->execute(array($ls, $d0($r[0]), $r[1], $r[2], $r[3], $r[4], ($r[5] !== null && $r[5] < 999) ? $r[5] : null, $r[6], $r[7]));
        }
        $putRaw('lease2', $ls, $e);
    }
    unset($L2);

    /* ---------------- campos (Atlas de reservas) */
    $F = goa_load_js($dataDir, 'fields');
    $st = $ins('campos', array('campo', 'nome', 'regiao', 'classe', 'status', 'descoberto_em_ano', 'lamina_ft', 'n_areias', 'plays', 'cronozonas', 'mecanismo', 'tipo', 'oleo_original_bbl', 'gas_original_mcf', 'boe_original', 'oleo_produzido_bbl', 'gas_produzido_mcf', 'boe_produzido', 'oleo_reserva_bbl', 'gas_reserva_mcf', 'boe_reserva', 'pct_produzido', 'porosidade', 'permeabilidade_md', 'lat', 'lon', 'blocos', 'operadores', 'n_leases'));
    $sFl = $ins('campo_leases', array('campo', 'lease'));
    foreach ($F as $fc => $f) {
        $fc = (string)$fc;
        $pct = (!empty($f['ob'])) ? round(100 * ($f['cb'] ?? 0) / $f['ob'], 2) : null;
        $st->execute(array($fc, $f['nm'] ?? null, $f['pa'] ?? null, $f['cl'] ?? null, $f['st'] ?? null, $f['dy'] ?? null, $f['wd'] ?? null, $f['ns'] ?? null, $js($f['pl'] ?? null), $js($f['ch'] ?? null), $f['drv'] ?? null, $f['ty'] ?? null, $f['oo'] ?? null, $f['og'] ?? null, $f['ob'] ?? null, $f['co'] ?? null, $f['cg'] ?? null, $f['cb'] ?? null, $f['ro'] ?? null, $f['rg'] ?? null, $f['rb'] ?? null, $pct, $f['por'] ?? null, $f['perm'] ?? null, $f['lat'] ?? null, $f['lon'] ?? null, $js($f['bk'] ?? null), $js($f['op'] ?? null), count($f['ls'] ?? array())));
        foreach (($f['ls'] ?? array()) as $l) {
            $sFl->execute(array($fc, (string)$l));
        }
    }
    unset($F);

    /* ---------------- poços */
    $W = goa_load_js($dataDir, 'wells');
    $st = $ins('pocos', array('api', 'poco', 'lease', 'area_fundo', 'bloco_fundo', 'operador', 'spud_em', 'status_desde', 'status', 'tipo', 'lamina_ft', 'md_ft', 'abandono_p50', 'abandono_p70', 'abandono_p90'));
    foreach ($W as $w) {
        $c = is_array($w[12] ?? null) ? $w[12] : array(null, null, null);
        $st->execute(array($w[0], $w[1], $nz($w[2]), $w[3], $w[4], $w[5], $d0($w[6]), $d0($w[7]), $w[8], $w[9], $w[10], $w[11], $c[0], $c[1], $c[2]));
    }
    unset($W);

    /* ---------------- dutos */
    $PP = goa_load_js($dataDir, 'pipes');
    $st = $ins('dutos', array('segmento', 'origem_nome', 'origem_area', 'origem_bloco', 'origem_lease', 'destino_nome', 'destino_area', 'destino_bloco', 'status', 'diametro_pol', 'produto', 'operador', 'lamina_ft', 'maop_psi', 'extensao_ft', 'aprovado_em', 'instalado_em', 'fora_servico_em', 'data_18', 'abandonado_em', 'row_numero', 'jurisdicao', 'abandono_custo_a', 'abandono_custo_b'));
    foreach ($PP as $p) {
        $c = is_array($p[22] ?? null) ? $p[22] : array(null, null);
        $st->execute(array($p[0], $p[1], $p[2], $p[3], $nz($p[4]), $p[5], $p[6], $p[7], $p[8], $p[9], $p[10], $nz($p[11]), $p[12], $p[13], $p[14], $d0($p[15]), $d0($p[16]), $d0($p[17]), $d0($p[18]), $d0($p[19]), $nz($p[20]), $p[21], $c[0] ?? null, $c[1] ?? null));
    }
    unset($PP);

    /* ---------------- incidentes */
    $IN = goa_load_js($dataDir, 'incid');
    $map = array('d' => 'data', 'op' => 'operador', 'dist' => 'distrito', 'ar' => 'area', 'an' => 'area_nome', 'bk' => 'bloco', 'ls' => 'lease', 'wd' => 'lamina_ft', 'sn' => 'estrutura', 'stt' => 'tipo_estrutura', 'rig' => 'sonda', 'pl' => 'duto', 's' => 'descricao', 'fat' => 'fatalidades', 'inj' => 'feridos', 'lt3' => 'afastamento_3d', 'ex' => 'explosao', 'fi' => 'incendio', 'lwc' => 'perda_controle_poco', 'col' => 'colisao', 'cr' => 'guindaste', 'h2s' => 'h2s', 'gas' => 'liberacao_gas', 'mu' => 'muster', 'ef' => 'falha_equipamento', 'he' => 'erro_humano', 'lk' => 'vazamento', 'ob' => 'perda_fluido', 'we' => 'clima', 'opn' => 'operacoes', 'src' => 'fonte');
    $st = $ins('incidentes', array_values($map));
    foreach ($IN as $i) {
        $row = array();
        foreach ($map as $k => $c) {
            $v = $i[$k] ?? null;
            $row[] = ($k === 'd') ? $d0($v) : $nz($v);
        }
        $st->execute($row);
    }
    unset($IN);

    /* ---------------- investigações */
    $IV = goa_load_js($dataDir, 'inv');
    $st = $ins('investigacoes', array('data', 'hora', 'lease', 'area', 'bloco', 'tipo', 'nivel', 'situacao'));
    foreach ($IV as $r) {
        $st->execute(array($d0($r[0]), $nz($r[1]), $nz($r[2]), $r[3], $r[4], $r[5], $r[6], $r[7]));
    }
    unset($IV);

    /* ---------------- aprovações (desvios, conformidade alternativa, prorrogações) */
    $A = goa_load_js($dataDir, 'apprv');
    $st = $ins('aprovacoes', array('escopo', 'chave', 'data', 'tipo', 'regulamento', 'descricao', 'empresa', 'categoria'));
    $stT = $ins('aprovacoes_total', array('escopo', 'chave', 'total'));
    foreach (array('c' => 'complexo', 'l' => 'lease') as $k => $esc) {
        foreach (($A[$k] ?? array()) as $key => $rows) {
            $stT->execute(array($esc, (string)$key, $rows[0]));
            foreach (array_slice($rows, 1) as $r) {
                $r = array_pad($r, 6, null);
                $st->execute(array($esc, (string)$key, $d0($r[0]), $r[1], $r[2], $r[3], $r[4], $r[5]));
            }
        }
    }
    unset($A);

    /* ---------------- pedidos de plataforma */
    $PA = goa_load_js($dataDir, 'platappr');
    $st = $ins('plataforma_pedidos', array('pedido_em', 'numero', 'empresa', 'lease', 'area', 'bloco', 'estrutura', 'lamina_ft', 'aprovado_em', 'flag'));
    foreach ($PA as $p) {
        $st->execute(array($d0($p[0]), $p[1], $p[2], $nz($p[3]), $p[4], $p[5], $p[6], $p[7], $d0($p[8]), $p[9]));
    }
    unset($PA);

    /* ---------------- Platform Masters / Structures (especificações) */
    $PS = goa_load_js($dataDir, 'platspec');
    $psk = array('remocao_programada', 'medidor_alocacao', 'atendida_8h', 'produz_condensado', 'distancia_costa_nm', 'perfurando', 'vasos_a_chama', 'produz_gas', 'queima_flare', 'tripulada_24h', 'lact', 'injecao', 'heliponto', 'workover', 'produz_agua', 'lamina_ft', 'medicao_tanque', 'enxofre', 'armazenagem', 'sondas', 'alojamento', 'equip_producao', 'produz', 'geracao_tipo', 'geracao_energia', 'produz_oleo', 'medidor_venda_gas', 'guindastes', 'compressores', 'commingling', 'leitos', 'prover', 'revisado_em');
    $ssk = array('conveses', 'slots_inclinados', 'slots', 'slots_usados', 'satelites', 'submarinas', 'autorizacao_tipo', 'autorizacao_numero', 'autorizacao_situacao', 'revisado_em');
    $st = $ins('plataforma_cadastro', array_merge(array('complex_id'), $psk));
    $st2 = $ins('plataforma_estrutura_cadastro', array_merge(array('complex_id', 'estrutura_n'), $ssk));
    foreach ($PS as $cid => $p) {
        $m = array_pad(array_slice($p['m'] ?? array(), 0, count($psk)), count($psk), null);
        $m = array_map($nz, $m);
        $m[count($psk) - 1] = $d0($m[count($psk) - 1]);
        $st->execute(array_merge(array((string)$cid), $m));
        foreach (($p['s'] ?? array()) as $sn => $r) {
            $r = array_map($nz, array_pad(array_slice($r, 0, count($ssk)), count($ssk), null));
            $r[count($ssk) - 1] = $d0($r[count($ssk) - 1]);
            $st2->execute(array_merge(array((string)$cid, (string)$sn), $r));
        }
    }
    unset($PS);

    /* ---------------- produção por área e ranking */
    $PR = goa_load_js($dataDir, 'prodarea');
    $st = $ins('producao_area_ano', array('area', 'ano', 'oleo_bbl', 'gas_mcf'));
    foreach (($PR['pa'] ?? array()) as $a => $ys) {
        foreach ($ys as $y => $v) {
            $st->execute(array($a, (int)$y, $v[0], $v[1] ?? null));
        }
    }
    $st = $ins('ranking_producao', array('lista', 'posicao', 'operador', 'oleo_bbl', 'gas_mcf'));
    foreach (($PR['rank'] ?? array()) as $k => $rows) {
        foreach ($rows as $i => $r) {
            $st->execute(array($k, $i + 1, $r[0], $r[1], $r[2] ?? null));
        }
    }
    unset($PR);

    /* ---------------- catálogo de fontes do BSEE */
    $CT = goa_load_js($dataDir, 'catalog');
    $st = $ins('fontes', array('secao', 'secao_url', 'grupo', 'nome', 'url', 'no_app', 'onde_no_app'));
    foreach ($CT as $sec) {
        foreach (($sec['g'] ?? array()) as $g) {
            foreach (($g['i'] ?? array()) as $it) {
                $it = array_pad($it, 4, null);
                $st->execute(array($sec['s'], $sec['u'] ?? null, $g['g'] ?? null, $it[0], $it[1], $nz($it[2]), $nz($it[3])));
            }
        }
    }
    unset($CT);

    /* ---------------- camadas do mapa */
    $G = goa_load_js($dataDir, 'geo');
    $st = $ins('mapa_linhas', array('camada', 'indice', 'rotulo', 'n_pontos', 'coordenadas_lonlat'));
    foreach ($G as $layer => $items) {
        foreach ($items as $i => $it) {
            $st->execute(array($layer, $i, $nz($it['l'] ?? ''), (int)(count($it['p'] ?? array()) / 2), json_encode($it['p'] ?? array())));
        }
    }
    unset($G);

    /* ---------------- conteúdo fixo do app (textos regulatórios, checklists, carteiras, fotos) */
    $extra = dirname(__DIR__) . '/conteudo_app.json';
    if (is_file($extra)) {
        $X = json_decode((string)file_get_contents($extra), true);
        foreach (($X ?: array()) as $k => $v) {
            $putRaw('conteudo_app', $k, $v);
        }
    }

    $db->exec(goa_index_sql());
    $st = $ins('info', array('chave', 'valor'));
    $st->execute(array('assinatura', goa_data_signature($dataDir)));
    $st->execute(array('base_gerada_em', gmdate('c')));
    $db->commit();
    $db->exec('ANALYZE');
    $db = null;
    if (!@rename($tmp, $dbPath)) {
        @unlink($dbPath);
        if (!rename($tmp, $dbPath)) {
            throw new RuntimeException('Não foi possível gravar a base em ' . $dbPath);
        }
    }
    return true;
}

function goa_schema_sql()
{
    return <<<'SQL'
CREATE TABLE info (chave TEXT, valor TEXT);
CREATE TABLE bruto (conjunto TEXT, chave TEXT, json TEXT);
CREATE TABLE producao_ocs_ano (produto TEXT, ano INTEGER, golfo REAL, pacifico REAL, alasca REAL);
CREATE TABLE categorias_inc (letra TEXT, descricao TEXT);
CREATE TABLE penalidades_ano (ano_fiscal INTEGER, quantidade INTEGER, valor_usd REAL);
CREATE TABLE incidentes_ano (ano INTEGER, incidentes INTEGER, fatalidades INTEGER, feridos INTEGER, incendios INTEGER, explosoes INTEGER, perda_controle_poco INTEGER, liberacao_gas INTEGER, colisoes INTEGER);
CREATE TABLE estruturas (complex_id TEXT, estrutura_n TEXT, area TEXT, bloco TEXT, nome TEXT, tipo TEXT, operador TEXT, campo TEXT, principal INTEGER, instalada_em INTEGER, removida_em INTEGER, site_clearance_em INTEGER, distrito TEXT, lease TEXT, lamina_ft REAL, lat REAL, lon REAL, tripulada INTEGER, heliponto INTEGER, destino_remocao TEXT, incs_total INTEGER, incs_w INTEGER, incs_c INTEGER, incs_s INTEGER, incs_5a INTEGER, incs_5a_c INTEGER, incs_5a_s INTEGER, ultimo_inc_em INTEGER, ultima_producao_em INTEGER, boed_ultimo_mes REAL, pocos_produzindo INTEGER, boed_media_12m REAL, abandono_p50 REAL, abandono_p70 REAL, abandono_p90 REAL, situacao TEXT);
CREATE TABLE operadores (operador_num TEXT, operador TEXT);
CREATE TABLE operadores_ano (operador_num TEXT, operador TEXT, ano INTEGER, incs_w INTEGER, incs_c INTEGER, incs_s INTEGER, inspecoes INTEGER, inspecoes_2 INTEGER);
CREATE TABLE pinc (codigo TEXT, categoria TEXT, pergunta TEXT, cfr TEXT, medida_tipica TEXT, lista_2016 INTEGER);
CREATE TABLE penalidades (ano_fiscal INTEGER, operador TEXT, caso TEXT, valor_usd REAL, pago_em TEXT, descricao TEXT, incs TEXT, cfr TEXT);
CREATE TABLE cfr_secoes (parte TEXT, parte_titulo TEXT, secao TEXT, titulo TEXT, subparte TEXT, reservada INTEGER);
CREATE TABLE incs (complex_id TEXT, estrutura_n TEXT, codigo TEXT, medida TEXT, emitido_em INTEGER, operador_num TEXT);
CREATE TABLE producao_complexo_ano (complex_id TEXT, ano INTEGER, boed REAL);
CREATE TABLE leases (lease TEXT, area TEXT, bloco TEXT, status TEXT, vigente INTEGER, inicio_em INTEGER, fim_em INTEGER, lamina_ft REAL, osfr_empresa TEXT, osfr_inicio_em INTEGER, osfr_fim_em INTEGER, n_cessoes INTEGER, n_titulares_atuais INTEGER);
CREATE TABLE lease_titulares (lease TEXT, empresa TEXT, participacao_pct REAL, situacao TEXT, desde_em INTEGER);
CREATE TABLE lease_cessoes (lease TEXT, aprovada_em INTEGER, tipo TEXT, cedente TEXT, cessionario TEXT);
CREATE TABLE producao_lease_ano (lease TEXT, ano INTEGER, oleo_bbl REAL, gas_mcf REAL, agua_bbl REAL);
CREATE TABLE lease_pocos_por_status (lease TEXT, status TEXT, quantidade INTEGER);
CREATE TABLE lease_abandono (lease TEXT, item TEXT, quantidade INTEGER, p50 REAL, p70 REAL, p90 REAL);
CREATE TABLE lease_registros_nao_obrigatorios (lease TEXT, data INTEGER, texto TEXT);
CREATE TABLE lease_registro (lease TEXT, leilao_em INTEGER, leilao TEXT, royalty_pct REAL, bonus_usd REAL, area_acres REAL, aluguel_usd_acre REAL, regiao TEXT, apm_total INTEGER, apd_total INTEGER, apd_ultima_em INTEGER, eor_total INTEGER, eor_ultimo_em INTEGER, war_ultimo_em INTEGER, war_ultima_sonda TEXT, war_ultimo_api TEXT, bhp_estacoes INTEGER, relatorios_paleo INTEGER, pocos_direcional INTEGER, docs_poco INTEGER, docs_plano INTEGER, docs_lease INTEGER, docs_sop INTEGER, docs_wpt INTEGER);
CREATE TABLE lease_observacoes (lease TEXT, data INTEGER, texto TEXT);
CREATE TABLE lease_planos (lease TEXT, controle TEXT, tipo TEXT, recebido_em INTEGER, empresa TEXT, decisao TEXT, decisao_em INTEGER, nepa TEXT);
CREATE TABLE lease_apm_ano (lease TEXT, ano INTEGER, operacao TEXT, quantidade INTEGER);
CREATE TABLE lease_apm_recentes (lease TEXT, data INTEGER, api TEXT, poco TEXT, operacao TEXT, suboperacoes TEXT, empresa TEXT);
CREATE TABLE lease_war_ano (lease TEXT, ano INTEGER, relatorios INTEGER);
CREATE TABLE lease_bhp (lease TEXT, data INTEGER, reservatorio TEXT, api TEXT, pressao_psi REAL, prof_tvd_ft REAL, temperatura_f REAL, campo TEXT, estacoes INTEGER);
CREATE TABLE campos (campo TEXT, nome TEXT, regiao TEXT, classe TEXT, status TEXT, descoberto_em_ano INTEGER, lamina_ft REAL, n_areias INTEGER, plays TEXT, cronozonas TEXT, mecanismo TEXT, tipo TEXT, oleo_original_bbl REAL, gas_original_mcf REAL, boe_original REAL, oleo_produzido_bbl REAL, gas_produzido_mcf REAL, boe_produzido REAL, oleo_reserva_bbl REAL, gas_reserva_mcf REAL, boe_reserva REAL, pct_produzido REAL, porosidade REAL, permeabilidade_md REAL, lat REAL, lon REAL, blocos TEXT, operadores TEXT, n_leases INTEGER);
CREATE TABLE campo_leases (campo TEXT, lease TEXT);
CREATE TABLE pocos (api TEXT, poco TEXT, lease TEXT, area_fundo TEXT, bloco_fundo TEXT, operador TEXT, spud_em INTEGER, status_desde INTEGER, status TEXT, tipo TEXT, lamina_ft REAL, md_ft REAL, abandono_p50 REAL, abandono_p70 REAL, abandono_p90 REAL);
CREATE TABLE dutos (segmento TEXT, origem_nome TEXT, origem_area TEXT, origem_bloco TEXT, origem_lease TEXT, destino_nome TEXT, destino_area TEXT, destino_bloco TEXT, status TEXT, diametro_pol TEXT, produto TEXT, operador TEXT, lamina_ft REAL, maop_psi REAL, extensao_ft REAL, aprovado_em INTEGER, instalado_em INTEGER, fora_servico_em INTEGER, data_18 INTEGER, abandonado_em INTEGER, row_numero TEXT, jurisdicao TEXT, abandono_custo_a REAL, abandono_custo_b REAL);
CREATE TABLE incidentes (data INTEGER, operador TEXT, distrito TEXT, area TEXT, area_nome TEXT, bloco TEXT, lease TEXT, lamina_ft REAL, estrutura TEXT, tipo_estrutura TEXT, sonda TEXT, duto TEXT, descricao TEXT, fatalidades INTEGER, feridos INTEGER, afastamento_3d INTEGER, explosao INTEGER, incendio INTEGER, perda_controle_poco INTEGER, colisao INTEGER, guindaste INTEGER, h2s INTEGER, liberacao_gas INTEGER, muster INTEGER, falha_equipamento INTEGER, erro_humano INTEGER, vazamento INTEGER, perda_fluido INTEGER, clima INTEGER, operacoes TEXT, fonte TEXT);
CREATE TABLE investigacoes (data INTEGER, hora TEXT, lease TEXT, area TEXT, bloco TEXT, tipo TEXT, nivel TEXT, situacao TEXT);
CREATE TABLE aprovacoes (escopo TEXT, chave TEXT, data INTEGER, tipo TEXT, regulamento TEXT, descricao TEXT, empresa TEXT, categoria TEXT);
CREATE TABLE aprovacoes_total (escopo TEXT, chave TEXT, total INTEGER);
CREATE TABLE plataforma_pedidos (pedido_em INTEGER, numero TEXT, empresa TEXT, lease TEXT, area TEXT, bloco TEXT, estrutura TEXT, lamina_ft REAL, aprovado_em INTEGER, flag TEXT);
CREATE TABLE plataforma_cadastro (complex_id TEXT, remocao_programada TEXT, medidor_alocacao TEXT, atendida_8h TEXT, produz_condensado TEXT, distancia_costa_nm REAL, perfurando TEXT, vasos_a_chama TEXT, produz_gas TEXT, queima_flare TEXT, tripulada_24h TEXT, lact TEXT, injecao TEXT, heliponto TEXT, workover TEXT, produz_agua TEXT, lamina_ft REAL, medicao_tanque TEXT, enxofre TEXT, armazenagem TEXT, sondas INTEGER, alojamento TEXT, equip_producao TEXT, produz TEXT, geracao_tipo TEXT, geracao_energia TEXT, produz_oleo TEXT, medidor_venda_gas TEXT, guindastes INTEGER, compressores TEXT, commingling TEXT, leitos INTEGER, prover TEXT, revisado_em INTEGER);
CREATE TABLE plataforma_estrutura_cadastro (complex_id TEXT, estrutura_n TEXT, conveses INTEGER, slots_inclinados INTEGER, slots INTEGER, slots_usados INTEGER, satelites INTEGER, submarinas INTEGER, autorizacao_tipo TEXT, autorizacao_numero TEXT, autorizacao_situacao TEXT, revisado_em INTEGER);
CREATE TABLE producao_area_ano (area TEXT, ano INTEGER, oleo_bbl REAL, gas_mcf REAL);
CREATE TABLE ranking_producao (lista TEXT, posicao INTEGER, operador TEXT, oleo_bbl REAL, gas_mcf REAL);
CREATE TABLE fontes (secao TEXT, secao_url TEXT, grupo TEXT, nome TEXT, url TEXT, no_app TEXT, onde_no_app TEXT);
CREATE TABLE mapa_linhas (camada TEXT, indice INTEGER, rotulo TEXT, n_pontos INTEGER, coordenadas_lonlat TEXT);
SQL;
}

function goa_index_sql()
{
    return <<<'SQL'
CREATE INDEX ix_bruto ON bruto(conjunto, chave);
CREATE INDEX ix_est_id ON estruturas(complex_id);
CREATE INDEX ix_est_ls ON estruturas(lease);
CREATE INDEX ix_est_ab ON estruturas(area, bloco);
CREATE INDEX ix_est_op ON estruturas(operador);
CREATE INDEX ix_opa ON operadores_ano(operador_num);
CREATE INDEX ix_pinc ON pinc(codigo);
CREATE INDEX ix_incs_id ON incs(complex_id);
CREATE INDEX ix_incs_cod ON incs(codigo);
CREATE INDEX ix_incs_op ON incs(operador_num);
CREATE INDEX ix_pca ON producao_complexo_ano(complex_id);
CREATE INDEX ix_leases ON leases(lease);
CREATE INDEX ix_leases_ab ON leases(area, bloco);
CREATE INDEX ix_lt ON lease_titulares(lease);
CREATE INDEX ix_lt_emp ON lease_titulares(empresa);
CREATE INDEX ix_lc ON lease_cessoes(lease);
CREATE INDEX ix_pla ON producao_lease_ano(lease);
CREATE INDEX ix_lps ON lease_pocos_por_status(lease);
CREATE INDEX ix_la ON lease_abandono(lease);
CREATE INDEX ix_lno ON lease_registros_nao_obrigatorios(lease);
CREATE INDEX ix_lr ON lease_registro(lease);
CREATE INDEX ix_lo ON lease_observacoes(lease);
CREATE INDEX ix_lp ON lease_planos(lease);
CREATE INDEX ix_lay ON lease_apm_ano(lease);
CREATE INDEX ix_lar ON lease_apm_recentes(lease);
CREATE INDEX ix_lwy ON lease_war_ano(lease);
CREATE INDEX ix_lb ON lease_bhp(lease);
CREATE INDEX ix_campos ON campos(campo);
CREATE INDEX ix_cl_c ON campo_leases(campo);
CREATE INDEX ix_cl_l ON campo_leases(lease);
CREATE INDEX ix_pocos_ls ON pocos(lease);
CREATE INDEX ix_pocos_api ON pocos(api);
CREATE INDEX ix_dutos_o ON dutos(origem_area, origem_bloco);
CREATE INDEX ix_dutos_d ON dutos(destino_area, destino_bloco);
CREATE INDEX ix_dutos_ls ON dutos(origem_lease);
CREATE INDEX ix_dutos_seg ON dutos(segmento);
CREATE INDEX ix_inc_ls ON incidentes(lease);
CREATE INDEX ix_inc_ab ON incidentes(area, bloco);
CREATE INDEX ix_inv_ls ON investigacoes(lease);
CREATE INDEX ix_inv_ab ON investigacoes(area, bloco);
CREATE INDEX ix_apr ON aprovacoes(escopo, chave);
CREATE INDEX ix_aprt ON aprovacoes_total(escopo, chave);
CREATE INDEX ix_ppd_ls ON plataforma_pedidos(lease);
CREATE INDEX ix_ppd_ab ON plataforma_pedidos(area, bloco);
CREATE INDEX ix_pcad ON plataforma_cadastro(complex_id);
CREATE INDEX ix_pecad ON plataforma_estrutura_cadastro(complex_id);
CREATE INDEX ix_cfr ON cfr_secoes(secao);
SQL;
}
