{
/* ---------------------------------------------------------------- helpers */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf = (n, d = 0) => (n == null || isNaN(n)) ? '–' : Number(n).toLocaleString('pt-BR', {maximumFractionDigits: d, minimumFractionDigits: d});
const usd = x => { if (!x) return '–'; const a = Math.abs(x); return a >= 1e9 ? 'US$ ' + nf(x / 1e9, 2) + ' bi' : a >= 1e6 ? 'US$ ' + nf(x / 1e6, 1) + ' mi' : a >= 1e3 ? 'US$ ' + nf(x / 1e3, 0) + ' mil' : 'US$ ' + nf(x); };
const dt = d => d ? String(d % 100).padStart(2, '0') + '/' + String(Math.floor(d / 100) % 100).padStart(2, '0') + '/' + Math.floor(d / 10000) : '–';
const yr = d => Math.floor(d / 10000);
const now = new Date();
const TODAY = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
const norm = n => String(n || '').toLowerCase().replace(/[.,&()]/g, ' ').replace(/\b(inc|llc|l l c|lp|l p|corporation|corp|company|co|ltd|limited|the|usa|u s a|operating|offshore|energy|oil|gas|exploration|production|e p|petroleum|of|and)\b/g, ' ').replace(/\s+/g, ' ').trim();
const cfrLink = c => { const m = String(c).match(/^(\d+)\.(\d+)/); return m ? `<a href="https://www.ecfr.gov/current/title-30/section-${m[1]}.${m[2]}" target="_blank" rel="noopener">${esc(c)}</a>` : esc(c); };
const tip = $('#tip');
document.addEventListener('mousemove', e => { if (tip.style.display === 'block') { tip.style.left = Math.min(e.clientX + 14, innerWidth - 290) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; } });
document.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (t) { tip.textContent = t.dataset.tip; tip.style.display = 'block'; } else tip.style.display = 'none'; });
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('gomdd.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('gomdd.' + k, JSON.stringify(v)); } catch (e) {} } };
async function copy(text, btn) { try { await navigator.clipboard.writeText(text); flash(btn, 'Copiado'); } catch (e) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); flash(btn, 'Copiado'); } catch (_) { flash(btn, 'Cópia bloqueada'); } ta.remove(); } }
function flash(b, t) { if (!b) return; const o = b.textContent; b.textContent = t; setTimeout(() => b.textContent = o, 1500); }
const csv = (head, rows) => [head, ...rows].map(r => r.map(v => { v = String(v ?? ''); return /[",;\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n');

/* ---------------------------------------------------------------- data loading */
window.D = window.D || {};
const loaded = {};
const SIZES = {meta: 3, structs: 2600, oper: 170, pinc: 190, cp: 60, ecfr: 190, incs: 3700, prody: 1100, leases: 8000, wells: 820, pipes: 2700, inv: 170, incid: 6600, decomtot: 85, fields: 515, lease2: 7500, platappr: 490, prodarea: 8, geo: 230, apprv: 1340, catalog: 60, platspec: 1380};
function load(names, msgEl) {
  const need = names.filter(n => !loaded[n]);
  if (!need.length) return Promise.all(names.map(n => loaded[n]));
  let done = 0; const tot = need.reduce((a, n) => a + (SIZES[n] || 100), 0);
  const show = () => { if (msgEl) msgEl.innerHTML = `<div class="loading">Carregando dados públicos: ${nf(done / 1024, 1)} de ${nf(tot / 1024, 1)} MB…</div>`; };
  show();
  need.forEach(n => loaded[n] = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'data/' + n + '.js'; s.onload = () => { done += SIZES[n] || 100; show(); ok(); }; s.onerror = () => { delete loaded[n]; ko(new Error(n)); }; document.head.appendChild(s); }));
  return Promise.all(names.map(n => loaded[n]));
}

/* ---------------------------------------------------------------- small charts */
function stackChart(box, rows, cols, opt = {}) {
  const svg = box.querySelector('svg');
  const draw = () => {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    const max = Math.max(1, ...rows.map(r => r.v.reduce((a, b) => a + b, 0)));
    const step = niceStep(max), top = Math.ceil(max / step) * step;
    const m = {l: Math.max(36, 12 + 7 * nf(top).length), r: 8, t: 12, b: 26}, iw = W - m.l - m.r, ih = H - m.t - m.b;
    const bw = iw / rows.length, g = Math.min(2, bw * .15);
    let o = '';
    for (let v = 0; v <= top; v += step) { const y = m.t + ih - v / top * ih; o += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="var(--rule)"/><text x="${m.l - 6}" y="${y + 4}" text-anchor="end">${nf(v)}</text>`; }
    const every = Math.ceil(rows.length / Math.max(2, Math.floor(iw / (W < 520 ? 56 : 44))));
    rows.forEach((r, i) => {
      let y = m.t + ih; const x = m.l + i * bw + g / 2, w = Math.max(1, bw - g);
      r.v.forEach((v, j) => { if (!v) return; const h = v / top * ih; y -= h; o += `<rect x="${x}" y="${y}" width="${w}" height="${Math.max(h - (j < r.v.length - 1 ? 1 : 0), .5)}" fill="${cols[j]}" ${j === r.v.length - 1 || r.v.slice(j + 1).every(z => !z) ? 'rx="2"' : ''}/>`; });
      const tt = (opt.tip ? opt.tip(r) : r.x + ': ' + nf(r.v.reduce((a, b) => a + b, 0))).replace(/"/g, '');
      o += `<rect x="${m.l + i * bw}" y="${m.t}" width="${bw}" height="${ih}" fill="transparent" data-tip="${esc(tt)}"/>`;
      if (i % every === 0) o += `<text x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${esc(W < 520 ? String(r.x).slice(-2) : r.x)}</text>`;
    });
    svg.innerHTML = o;
  };
  if (box._ro) box._ro.disconnect();
  box._ro = new ResizeObserver(draw); box._ro.observe(svg); draw();
}
function niceStep(max) { const r = max / 5, p = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= r) || p * 10; }
const hbars = (el, rows, fmt = nf, hl) => { const mx = Math.max(1, ...rows.map(r => r[1])); el.innerHTML = rows.map(r => `<div class="r ${hl && hl(r) ? 'hl' : ''}" ${r[2] ? `data-tip="${esc(r[2])}"` : ''}><span class="l" title="${esc(r[0])}">${esc(r[0])}</span><span><div class="t" style="width:${Math.max(.5, r[1] / mx * 100)}%"></div></span><span class="v">${fmt(r[1])}</span></div>`).join('') || '<p class="muted">Sem dados.</p>'; };

/* ---------------------------------------------------------------- generic table */
function table(tab, pg, cols, rows, opt = {}) {
  const st = {k: opt.sort != null ? String(opt.sort) : null, d: opt.dir || -1, p: 0}; const per = opt.per || 50;
  const render = () => {
    let r = rows;
    const sorted = () => { if (st.k == null) return rows; const c = cols.find(c => String(c.k) === st.k); const f = c.v || (x => x[c.k]); return [...rows].sort((a, b) => { const A = f(a), B = f(b); return (A > B ? 1 : A < B ? -1 : 0) * st.d; }); };
    r = sorted();
    const n = r.length, pages = Math.max(1, Math.ceil(n / per)); st.p = Math.min(st.p, pages - 1);
    const sl = r.slice(st.p * per, st.p * per + per);
    tab.innerHTML = `<thead><tr>${cols.map(c => `<th class="${c.n ? 'n' : ''}" ${c.k != null ? `data-k="${c.k}"` : ''}>${esc(c.l)}${st.k === String(c.k) ? (st.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${sl.map((x, i) => `<tr class="${opt.click ? 'clk' : ''}" data-i="${st.p * per + i}">${cols.map(c => `<td class="${c.n ? 'n' : ''}" data-l="${esc(c.l)}">${c.f ? c.f(x) : esc(x[c.k])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="muted">Nenhum registro.</td></tr>`}</tbody>`;
    tab.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => { st.d = st.k === th.dataset.k ? -st.d : -1; st.k = th.dataset.k; render(); });
    if (opt.click) tab.querySelectorAll('tr.clk').forEach(tr => tr.onclick = () => opt.click(r[+tr.dataset.i]));
    if (pg) pg.innerHTML = n > per ? `<button data-p="-1">Anterior</button><span>${nf(st.p * per + 1)}–${nf(Math.min(n, st.p * per + per))} de ${nf(n)}</span><button data-p="1">Próxima</button>` : `<span>${nf(n)} registro(s)</span>`;
    if (pg) pg.querySelectorAll('button').forEach(b => b.onclick = () => { st.p = Math.max(0, Math.min(pages - 1, st.p + +b.dataset.p)); render(); });
  };
  render(); return {set(r) { rows = r; st.p = 0; render(); }};
}

/* ---------------------------------------------------------------- dictionaries */
const TYPE = {FIXED: 'Jaqueta fixa', CAIS: 'Caisson', WP: 'Well protector', SEMI: 'Semissub. (FPS)', SPAR: 'Spar', TLP: 'TLP', MTLP: 'Mini-TLP', MOPU: 'Unid. móvel de produção', CT: 'Torre complacente', FPSO: 'FPSO', UNK: 'Não informado'};
const WST = {PA: 'Abandono permanente', ST: 'Sidetrack', COM: 'Completado', TA: 'Abandono temporário', CNL: 'Cancelado', DSI: 'Perfuração suspensa', DRL: 'Perfurando', APD: 'Permissão aprovada', AST: 'Sidetrack aprovado', VCW: 'Volume chamber'};
const PST = {ACT: 'Ativo', OUT: 'Fora de serviço', DECP: 'Abandonado no local', DECR: 'Removido', CNCL: 'Cancelado', COMB: 'Combinado', PROP: 'Proposto', PABN: 'Abandono proposto', PREM: 'Remoção proposta', OPMO: 'Modificação', APMO: 'Modificação aprovada', REM: 'Removido'};
const LST = {PRIMRY: 'Termo primário', PROD: 'Produzindo', UNIT: 'Unitizado', SOP: 'Suspensão de produção', DSO: 'Suspensão determinada', OPERNS: 'Mantido por operações', CONSOL: 'Consolidado', EXPIR: 'Expirado', RELINQ: 'Renunciado', TERMIN: 'Encerrado', REJECT: 'Rejeitado', CANCEL: 'Cancelado', 'NO-ISS': 'Não emitido', 'NO-EXE': 'Não executado'};
const ASG = {RT: 'Record title', OR: 'Operating rights', P: 'Outro'};
const ENF = {W: 'Advertência', C: 'Interdição de componente', S: 'Interdição da instalação'};
const pill = e => `<span class="pill p${esc(e)}" title="${esc(ENF[e] || e)}">${esc(e)}</span>`;
const LIVE = new Set(['PRIMRY', 'PROD', 'UNIT', 'SOP', 'DSO', 'OPERNS', 'CONSOL']);

/* ---------------------------------------------------------------- router */
const inited = {};
const VIEWS = ['painel', 'ativos', 'operadores', 'incidentes', 'fiscalizacao', 'descom', 'regulatorio', 'cfr', 'gris', 'vdr', 'fontes', 'campos', 'mapa', 'datacenter'];
function route() {
  const h = location.hash.slice(1); const v = VIEWS.includes(h) ? h : (h.startsWith('ativo-') ? 'ativos' : h.startsWith('campo-') ? 'campos' : 'painel');
  document.querySelectorAll('section.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + v));
  const a = $(`#nav a[href="#${v}"]`); if (a) a.scrollIntoView({block: 'nearest', inline: 'nearest'});
  if (!inited[v] && INIT[v]) { inited[v] = 1; INIT[v]().catch(e => { $('#v-' + v + ' .wrap').insertAdjacentHTML('beforeend', `<p class="flag">Falha ao carregar dados (${esc(e.message)}).</p>`); }); }
  if (h.startsWith('ativo-')) openAsset(h.slice(6));
  if (h.startsWith('campo-') && inited.campos && D.fields) openField(h.slice(6));
}
addEventListener('hashchange', route);

/* ---------------------------------------------------------------- shared derived */
let S = [], inst = [], ops = {};
const isIdle = s => !s.rm && !s.p12;
function prep() {
  S = D.structs; inst = S.filter(s => !s.rm);
  const m = D.meta;
  $('#lede').textContent = `Base independente com ${nf(m.counts.structures)} estruturas, ${nf(m.counts.incs)} INCs de plataformas, ${nf(m.counts.incidents)} incidentes e ${nf(m.counts.pinc)} códigos PINC, lidos dos arquivos oficiais do BSEE e do eCFR. Dados processados em ${m.built.split('-').reverse().join('/')}; produção até ${String(m.latestLeaseProd).slice(4)}/${String(m.latestLeaseProd).slice(0, 4)}.`;
}

/* ================================================================ VIEWS */
const INIT = {};

INIT.painel = async () => {
  await load(['meta', 'structs', 'oper'], $('#p-kpis'));
  const idle = inst.filter(isIdle), m = D.meta;
  const p70 = inst.reduce((a, s) => a + (s.dc ? s.dc[1] : 0), 0);
  const p70i = idle.reduce((a, s) => a + (s.dc ? s.dc[1] : 0), 0);
  const ys = {}; Object.values(D.oper).forEach(o => Object.entries(o.y).forEach(([y, v]) => { const a = ys[y] = ys[y] || [0, 0, 0, 0]; a[0] += v[0]; a[1] += v[1]; a[2] += v[2]; a[3] += v[3]; }));
  const oy = (m.ocsprod['ocsprod_oilyear.txt'] || []).map(r => [+r.PROD_YEAR, +r.GULF_PROD]).sort((a, b) => a[0] - b[0]);
  const fullY = oy.filter(r => r[0] < now.getFullYear()).pop();
  const iy = m.incy, f5 = Object.entries(iy).filter(([y]) => y >= 2020).reduce((a, [, v]) => a + v[1], 0);
  const ly = Math.max(...Object.keys(ys).map(Number).filter(y => y < now.getFullYear()));
  $('#p-title').textContent = `${nf(idle.length)} das ${nf(inst.length)} estruturas instaladas no Golfo não produzem há 12 meses`;
  $('#p-kpis').innerHTML = [
    [fullY ? nf(fullY[1] / 365 / 1e6, 2) + ' mi' : '–', `barris/dia de óleo no Golfo (OCS) em ${fullY ? fullY[0] : ''}`],
    [nf(inst.length), 'estruturas instaladas'],
    [nf(idle.length), 'sem produção em 12 meses', 1],
    [usd(p70), `abandono estimado (P70) das estruturas instaladas; ${usd(p70i)} nas ociosas`],
    [nf(ys[ly] ? ys[ly][0] + ys[ly][1] + ys[ly][2] : 0), `INCs emitidos em ${ly} (${nf(ys[ly] ? ys[ly][3] : 0)} registros de inspeção)`],
    [nf(f5), 'fatalidades em incidentes 2020–2024', 1],
  ].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
  const rows = Object.entries(ys).filter(([y]) => y >= 1986).map(([y, v]) => ({x: y, v: [v[0], v[1], v[2]], i: v[3]}));
  stackChart($('#p-inc'), rows, ['var(--w)', 'var(--c)', 'var(--s)'], {tip: r => `${r.x}: ${nf(r.v[0])} W, ${nf(r.v[1])} C, ${nf(r.v[2])} S · ${nf(r.i)} inspeções`});
  const ir = Object.entries(iy).map(([y, v]) => ({x: y, v: [v[0] - v[3], v[3]], o: v}));
  stackChart($('#p-incy'), ir, ['var(--sl)', 'var(--red)'], {tip: r => `${r.x}: ${nf(r.o[0])} incidentes, ${nf(r.o[3])} incêndios, ${nf(r.o[4])} explosões, ${nf(r.o[5])} perda de controle de poço, ${nf(r.o[1])} fatalidades, ${nf(r.o[2])} feridos`});
  const t = {}; inst.forEach(s => t[s.ty] = (t[s.ty] || 0) + 1);
  hbars($('#p-types'), Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => [TYPE[k] || k, v]));
  const io = {}; idle.forEach(s => io[s.op] = (io[s.op] || 0) + 1);
  hbars($('#p-idle'), Object.entries(io).sort((a, b) => b[1] - a[1]).slice(0, 12));
};

/* ---------------------------------------------------------------- ativos */
/* Listas rápidas. Edite aqui para incluir novas carteiras (q = termos de busca; ops = grupos de operador). */
const PRESETS = [
  {id: 'alvos', l: 'Alvos de interesse (3)', q: 'Baldpate, Petronius, Gulfstar 1', st: 'inst', tip: 'Baldpate, Petronius e Gulfstar One'},
  {id: 'nonop', l: 'Non-op que impactam produção (5)', q: 'Lobster, Cognac, Auger TLP, Salsa, Enchilada', st: 'inst', tip: 'Operadas por Talos ou Shell'},
  {id: 'todos8', l: 'Alvos + non-op (8)', q: 'Baldpate, Petronius, Gulfstar 1, Lobster, Cognac, Auger TLP, Salsa, Enchilada', st: 'inst', tip: 'Os 3 alvos e os 5 non-op que impactam produção'},
  {id: 'ts', l: 'Operadas por Talos ou Shell', ops: ['talos', 'shell'], st: 'prod', tip: 'Todas as estruturas produzindo operadas por Talos ou Shell'},
];
/* Agrupa entidades da mesma empresa (Talos Energy Ventures + Talos ERT…) pela 1ª palavra; nomes comuns a empresas distintas usam 2 palavras. */
const OP_SPLIT = new Set(['white', 'union', 'high', 'gulf', 'houston', 'general', 'century', 'blue', 'marathon', 'santa', 'prime', 'el']);
const opGroup = op => { const t = norm(op).split(' '); const k = t[0] || '?'; return OP_SPLIT.has(k) ? t.slice(0, 2).join(' ') : k; };
const F0 = () => ({q: '', st: 'inst', ops: [], tys: [], wmin: '', wmax: '', ymin: '', ymax: '', pmin: '', imin: '', dmin: '', maj: false, s5: false, pre: ''});
let F = F0(), aTab, fA = [], opGroups = {};
const aTerms = () => F.q.split(/[,;\n]+/).map(t => t.trim().toUpperCase()).filter(Boolean);
const termHit = (s, t) => {
  const tt = t.replace(/\s+/g, '');
  if (s.ar + s.bk === tt || s.id === t || s.ls === t || (/^[A-Z]{2}$/.test(tt) && s.ar === tt)) return true;
  return t.split(/\s+/).every(w => s._h.includes(w) || (w === 'ONE' && / 1(\s|$)/.test(s._h)));
};
const customPre = () => store.get('apre', []);
/* Preparação e filtro reutilizáveis (aba Ativos e destaque no Mapa). */
function prepStructs() { S.forEach(s => { if (s._h) return; s._g = opGroup(s.op); s._h = [s.nm, s.op, s.ty, TYPE[s.ty] || '', s.ar, s.bk, s.fld || '', s.ls || ''].join(' ').toUpperCase(); }); }
const presetF = p => p.f ? Object.assign(F0(), p.f, {pre: p.id}) : Object.assign(F0(), {q: p.q || '', st: p.st || 'inst', ops: p.ops || [], pre: p.id});
const curAtivosFilter = () => inited.ativos ? F : Object.assign(F0(), store.get('afilt2', {}));
function makeMatcher(f) {
  const T = f.q.split(/[,;\n]+/).map(t => t.trim().toUpperCase()).filter(Boolean);
  const n = k => f[k] === '' ? null : +f[k];
  const wmin = n('wmin'), wmax = n('wmax'), ymin = n('ymin'), ymax = n('ymax'), pmin = n('pmin'), imin = n('imin'), dmin = n('dmin');
  return s => {
    if (!(f.st === 'all' || (f.st === 'inst' && !s.rm) || (f.st === 'rem' && s.rm) || (f.st === 'idle' && isIdle(s)) || (f.st === 'prod' && !s.rm && s.p12 > 0))) return false;
    if (f.tys.length && !f.tys.includes(s.ty)) return false;
    if (f.ops.length && !f.ops.includes(s._g)) return false;
    if (wmin != null && s.wd < wmin) return false; if (wmax != null && s.wd > wmax) return false;
    if (ymin != null || ymax != null) { if (!s.in) return false; const y = yr(s.in); if (ymin != null && y < ymin) return false; if (ymax != null && y > ymax) return false; }
    if (pmin != null && !(s.p12 >= pmin)) return false;
    if (imin != null && !(s.i5 >= imin)) return false;
    if (dmin != null && !((s.dc ? s.dc[1] : 0) >= dmin * 1e6)) return false;
    if (f.maj && !s.mj) return false;
    if (f.s5 && !(s.i5s > 0)) return false;
    if (T.length && !T.some(t => termHit(s, t))) return false;
    return true;
  };
}

INIT.ativos = async () => {
  await load(['meta', 'structs'], $('#a-tab'));
  prepStructs();
  opGroups = {};
  S.forEach(s => { const g = opGroups[s._g] = opGroups[s._g] || {k: s._g, n: 0, ents: new Set(), lab: ''}; if (!s.rm) g.n++; g.ents.add(s.op); });
  Object.values(opGroups).forEach(g => {
    const es = [...g.ents].sort((a, b) => a.length - b.length), w = es.map(e => e.replace(/,/g, '').split(/\s+/)); let n = 0;
    while (n < w[0].length && w.every(x => x[n] && x[n].toLowerCase() === w[0][n].toLowerCase())) n++;
    g.lab = (es.length > 1 && n ? w[0].slice(0, n).join(' ') + ' (' + es.length + ' entidades)' : es[0]).replace(/,?\s*(LLC|L\.L\.C\.|Inc\.?|LP|L\.P\.|Corporation|Company)\s*$/i, '');
  });
  const ogs = Object.values(opGroups).sort((a, b) => b.n - a.n || a.lab.localeCompare(b.lab));
  $('#a-opl').innerHTML = ogs.map(g => `<label title="${esc([...g.ents].join('; '))}"><input type="checkbox" data-op="${esc(g.k)}"> ${esc(g.lab)}<span class="c">${nf(g.n)}</span></label>`).join('');
  const tys = [...new Set(S.map(s => s.ty))].sort((a, b) => (TYPE[a] || a).localeCompare(TYPE[b] || b));
  $('#a-tyl').innerHTML = tys.map(t => `<label><input type="checkbox" data-ty="${esc(t)}"> ${esc(TYPE[t] || t)}<span class="c">${nf(inst.filter(s => s.ty === t).length)}</span></label>`).join('');
  const cols = [
    {k: 'ab', l: 'Área/bloco', v: s => s.ar + s.bk.padStart(5, '0'), f: s => `<b>${esc(s.ar)} ${esc(s.bk)}</b>`},
    {k: 'nm', l: 'Estrutura', f: s => esc(s.nm) + (s.mj ? '' : ' <span class="muted sm">(sec.)</span>')},
    {k: 'id', l: 'Complex ID', n: 1, v: s => +s.id},
    {k: 'op', l: 'Operador'},
    {k: 'ty', l: 'Tipo', f: s => esc(TYPE[s.ty] || s.ty)},
    {k: 'wd', l: 'Lâmina (ft)', n: 1, f: s => nf(s.wd)},
    {k: 'in', l: 'Instalação', n: 1, f: s => s.in ? yr(s.in) : '–'},
    {k: 'p12', l: 'BOE/d (12m)', n: 1, f: s => s.rm ? '<span class="muted">removida</span>' : s.p12 ? nf(s.p12) : '<span class="pill pR">0</span>'},
    {k: 'i5', l: 'INCs 5 anos', n: 1, f: s => nf(s.i5) + (s.i5s ? ' ' + pill('S') : '')},
    {k: 'dcv', l: 'Abandono P70', n: 1, v: s => s.dc ? s.dc[1] : 0, f: s => s.dc ? usd(s.dc[1]) : '–'},
  ];
  aTab = table($('#a-tab'), $('#a-pg'), cols, [], {sort: 'i5', per: 100, click: s => { location.hash = 'ativo-' + s.id + '-' + s.sn; }});
  /* eventos */
  const num = id => $(id).value.trim();
  const read = () => {
    F.q = $('#a-q').value; F.st = $('#a-st').value;
    F.wmin = num('#a-wmin'); F.wmax = num('#a-wmax'); F.ymin = num('#a-ymin'); F.ymax = num('#a-ymax'); F.pmin = num('#a-pmin'); F.imin = num('#a-imin'); F.dmin = num('#a-dmin');
    F.maj = $('#a-maj').checked; F.s5 = $('#a-s5').checked;
    F.ops = [...document.querySelectorAll('#a-opl input:checked')].map(i => i.dataset.op);
    F.tys = [...document.querySelectorAll('#a-tyl input:checked')].map(i => i.dataset.ty);
    F.pre = '';
  };
  ['#a-q', '#a-st', '#a-wmin', '#a-wmax', '#a-ymin', '#a-ymax', '#a-pmin', '#a-imin', '#a-dmin', '#a-maj', '#a-s5'].forEach(id => $(id).addEventListener('input', () => { read(); filterA(); }));
  $('#a-opl').addEventListener('change', () => { read(); filterA(); });
  $('#a-tyl').addEventListener('change', () => { read(); filterA(); });
  $('#a-opq').addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('#a-opl label').forEach(l => l.style.display = !q || l.textContent.toLowerCase().includes(q) || l.title.toLowerCase().includes(q) ? '' : 'none'); });
  $('#a-clear').onclick = () => { F = F0(); filterA(true); };
  $('#a-save').onclick = () => {
    const nm = (prompt('Nome da lista (fica salva neste navegador):') || '').trim(); if (!nm) return;
    const l = customPre().filter(p => p.l !== nm); l.push({id: 'c' + Date.now(), l: nm, f: {...F, pre: ''}}); store.set('apre', l); filterA();
  };
  $('#a-pre').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.del) { store.set('apre', customPre().filter(p => p.id !== b.dataset.del)); return filterA(); }
    if (F.pre === b.dataset.pre) { F = F0(); return filterA(true); }
    const p = PRESETS.find(x => x.id === b.dataset.pre); const c = customPre().find(x => x.id === b.dataset.pre);
    F = Object.assign(F0(), p ? {q: p.q || '', st: p.st || 'inst', ops: p.ops || []} : c.f, {pre: b.dataset.pre}); filterA(true);
  });
  $('#a-act').addEventListener('click', e => { const b = e.target.closest('button[data-rm]'); if (b) { activeChips()[+b.dataset.rm].rm(); filterA(true); } });
  const saved = store.get('afilt2', null); if (saved) F = Object.assign(F0(), saved);
  filterA(true);
  $('#a-csv').onclick = e => copy(csv(['complex_id', 'structure_no', 'area', 'block', 'name', 'operator', 'type', 'water_depth_ft', 'install', 'removal', 'lease', 'boepd_12m', 'last_prod', 'incs_total', 'incs_5y', 'facility_shutins_5y', 'decom_p50', 'decom_p70', 'decom_p90', 'lat', 'lon'], fA.map(s => [s.id, s.sn, s.ar, s.bk, s.nm, s.op, s.ty, s.wd, dt(s.in), dt(s.rm), s.ls, s.p12, dt(s.pd), s.it, s.i5, s.i5s, ...(s.dc || ['', '', '']), s.lat, s.lon])), e.target);
  const h = location.hash.slice(1); if (h.startsWith('ativo-')) openAsset(h.slice(6));
};
function syncUI() {
  $('#a-q').value = F.q; $('#a-st').value = F.st;
  [['wmin'], ['wmax'], ['ymin'], ['ymax'], ['pmin'], ['imin'], ['dmin']].forEach(([k]) => $('#a-' + k).value = F[k]);
  $('#a-maj').checked = F.maj; $('#a-s5').checked = F.s5;
  document.querySelectorAll('#a-opl input').forEach(i => i.checked = F.ops.includes(i.dataset.op));
  document.querySelectorAll('#a-tyl input').forEach(i => i.checked = F.tys.includes(i.dataset.ty));
}
function activeChips() {
  const c = [], set = (k, v) => () => { F[k] = v; F.pre = ''; };
  const T = F.q.split(/[,;\n]+/).map(t => t.trim()).filter(Boolean); if (T.length) c.push({l: 'Busca: ' + T.join(', '), rm: set('q', '')});
  if (F.st !== 'inst') c.push({l: 'Situação: ' + $('#a-st').selectedOptions[0].textContent, rm: set('st', 'inst')});
  F.ops.forEach(o => c.push({l: 'Operador: ' + (opGroups[o] ? opGroups[o].lab : o), rm: () => { F.ops = F.ops.filter(x => x !== o); F.pre = ''; }}));
  F.tys.forEach(t => c.push({l: 'Tipo: ' + (TYPE[t] || t), rm: () => { F.tys = F.tys.filter(x => x !== t); F.pre = ''; }}));
  const rng = (a, b, lab, u) => { if (F[a] !== '' || F[b] !== '') c.push({l: `${lab}: ${F[a] !== '' ? F[a] : '…'} a ${F[b] !== '' ? F[b] : '…'}${u}`, rm: () => { F[a] = ''; F[b] = ''; F.pre = ''; }}); };
  rng('wmin', 'wmax', 'Lâmina', ' ft'); rng('ymin', 'ymax', 'Instalação', '');
  if (F.pmin !== '') c.push({l: `BOE/d ≥ ${F.pmin}`, rm: set('pmin', '')});
  if (F.imin !== '') c.push({l: `INCs 5a ≥ ${F.imin}`, rm: set('imin', '')});
  if (F.dmin !== '') c.push({l: `Abandono P70 ≥ US$ ${F.dmin} mi`, rm: set('dmin', '')});
  if (F.maj) c.push({l: 'Só principais', rm: set('maj', false)});
  if (F.s5) c.push({l: 'Interdição S em 5 anos', rm: set('s5', false)});
  return c;
}
function filterA(sync) {
  if (sync) syncUI();
  store.set('afilt2', F);
  fA = S.filter(makeMatcher(F));
  aTab.set(fA);
  /* resumo (BOE/d somado uma vez por complexo) */
  const cx = new Set(); let boe = 0, p70 = 0, i5 = 0, idle = 0;
  fA.forEach(s => { if (!s.rm) { if (!cx.has(s.id)) { cx.add(s.id); boe += s.p12 || 0; } if (isIdle(s)) idle++; } p70 += s.dc ? s.dc[1] : 0; i5 += s.i5 || 0; });
  $('#a-sum').innerHTML = [[nf(fA.length), 'estruturas no filtro'], [nf(boe), 'BOE/d (12m, por complexo)'], [nf(idle), 'sem produção em 12 meses', idle > 0], [usd(p70), 'abandono P70 somado'], [nf(i5), 'INCs em 5 anos']].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
  const ch = activeChips();
  $('#a-act').innerHTML = ch.length ? ch.map((c, i) => `<button class="chip act" data-rm="${i}" title="Remover filtro">${esc(c.l)}</button>`).join('') + '<button class="lnk" id="a-clear2">Limpar tudo</button>' : '<span class="sm muted">Nenhum filtro além de “Instaladas”. Use as listas rápidas ou o painel à esquerda.</span>';
  const c2 = $('#a-clear2'); if (c2) c2.onclick = () => { F = F0(); filterA(true); };
  $('#a-pre').innerHTML = PRESETS.map(p => `<button class="chip ${F.pre === p.id ? 'on' : ''}" data-pre="${p.id}" title="${esc(p.tip || '')}">${esc(p.l)}</button>`).join('')
    + customPre().map(p => `<span style="display:inline-flex"><button class="chip ${F.pre === p.id ? 'on' : ''}" data-pre="${esc(p.id)}">${esc(p.l)}</button><button class="chip del" data-del="${esc(p.id)}" title="Excluir lista" aria-label="Excluir lista ${esc(p.l)}">×</button></span>`).join('');
}

async function openAsset(key) {
  const box = $('#detail'); if (!box) return;
  await load(['meta', 'structs'], box);
  const [id, sn] = key.split('-'); const s = S.find(x => x.id === id && (!sn || x.sn === sn)) || S.find(x => x.id === id);
  if (!s) { box.innerHTML = '<p class="flag">Estrutura não encontrada.</p>'; return; }
  await load(['incs', 'pinc', 'prody', 'leases', 'wells', 'pipes', 'incid', 'inv', 'meta'], box);
  const L = D.leases[s.ls] || {};
  const incs = (D.incs[s.id] || []).slice().sort((a, b) => b[3] - a[3]);
  const sib = S.filter(x => x.id === s.id && x !== s);
  const wells = D.wells.filter(w => w[2] === s.ls);
  const pipes = D.pipes.filter(p => (p[2] === s.ar && p[3] === s.bk) || (s.ls && p[4] === s.ls));
  const inc = D.incid.filter(i => (s.ls && i.ls === s.ls) || (i.ar === s.ar && i.bk === s.bk));
  const inv = D.inv.filter(i => (s.ls && i[2] === s.ls) || (i[3] === s.ar && i[4] === s.bk));
  const flags = assetFlags(s, L, wells, pipes, incs, inc);
  const ow = (L.ow || []).filter(o => o[2] === 'C');
  const age = s.in ? (s.rm ? yr(s.rm) : now.getFullYear()) - yr(s.in) : null;
  box.innerHTML = `<div class="panel" style="margin-top:24px;background:transparent;border-top:2px solid var(--ink);padding-left:0;padding-right:0">
  <div class="ctl" style="justify-content:space-between;margin-top:0"><h2 style="margin:0">${esc(s.ar)} ${esc(s.bk)} · ${esc(s.nm)} <span class="muted" style="font-size:.6em">Complex ${esc(s.id)}/${esc(s.sn)}</span></h2>
  <span><a class="sm" href="#gris" id="to-gris">Avaliar na matriz de risco</a></span></div>
  <div class="kpis">${[
    [esc(TYPE[s.ty] || s.ty), `${nf(s.wd)} ft de lâmina · ${s.mn ? 'tripulada 24h' : 'não tripulada'}`],
    [age != null ? age + ' anos' : '–', `${s.rm ? 'de vida útil · ' : ''}instalada em ${dt(s.in)}${s.rm ? ' · removida ' + dt(s.rm) : ''}`],
    [s.p12 ? nf(s.p12) : (s.rm ? '–' : '0'), `BOE/d médio 12 meses · última produção ${s.pd ? dt(s.pd).slice(3) : 'sem registro'}`, !s.rm && !s.p12],
    [nf(s.it), `INCs desde 1986 · ${nf(s.i5)} em 5 anos (${nf(s.i5c)} C, ${nf(s.i5s)} S)`, s.i5s > 0],
    [s.dc ? usd(s.dc[1]) : '–', s.dc ? `abandono P70 (P50 ${usd(s.dc[0])}, P90 ${usd(s.dc[2])})` : 'sem estimativa BSEE'],
    [nf(inc.length), `incidentes no lease/bloco desde 2012 · ${nf(inc.reduce((a, i) => a + i.fat, 0))} fatalidades`],
  ].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>
  <div class="g2">
   <div>
    <h3 style="margin-top:0">INCs por ano nesta instalação</h3><div class="leg"><span><i style="background:var(--w)"></i>W</span><span><i style="background:var(--c)"></i>C</span><span><i style="background:var(--s)"></i>S</span></div><div class="fig sm" id="d-inc"><svg></svg></div>
    <h3>Produção média anual do complexo (BOE/d)</h3><div class="fig sm" id="d-prod"><svg></svg></div>
   </div>
   <div>${photoBlock(s)}<h3 style="margin-top:0">Sinais de atenção</h3>${flags.map(f => `<div class="flag ${f[1]}">${f[0]}</div>`).join('') || '<div class="flag okk">Nenhum sinal automático nos dados públicos. Não dispensa a verificação documental.</div>'}
    <h3>Ficha</h3><dl class="kv">
     <dt>Operador</dt><dd>${esc(s.op)}</dd><dt>Campo</dt><dd>${esc(s.fld || '–')}</dd><dt>Lease</dt><dd>${esc(s.ls || '–')} · ${esc(LST[L.st] || L.st || '–')}</dd>
     <dt>Vigência</dt><dd>${dt(L.ef)} a ${dt(L.ex)}</dd><dt>Coordenadas</dt><dd>${nf(s.lat, 4)}, ${nf(s.lon, 4)}</dd><dt>Distrito BSEE</dt><dd>${esc(s.ds)}</dd>
     <dt>Heliponto</dt><dd>${s.hp ? 'sim' : 'não'}</dd><dt>Destino na remoção</dt><dd>${esc(s.rd || '–')}</dd>
     <dt>OSFR</dt><dd>${L.of ? esc(L.of[0]) + ' até ' + dt(L.of[2]) : 'não localizado'}</dd>
     ${sib.length ? `<dt>Mesmo complexo</dt><dd>${sib.map(x => `<a href="#ativo-${esc(x.id)}-${esc(x.sn)}">${esc(x.nm)}</a>`).join(', ')}</dd>` : ''}
    </dl></div>
  </div>
  <h3>Titularidade atual do lease ${esc(s.ls)}</h3>
  <div class="scroll"><table><thead><tr><th>Empresa</th><th class="n">Participação %</th><th class="n">Desde</th></tr></thead><tbody>${ow.map(o => `<tr><td>${esc(o[0])}</td><td class="n">${nf(o[1], 2)}</td><td class="n">${dt(o[3])}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Sem registro de titulares correntes.</td></tr>'}</tbody></table></div>
  <details><summary>Cadeia de titularidade: ${nf((L.as || []).length)} cessões registradas (antecessores podem reter responsabilidade)</summary><div class="scroll"><table><thead><tr><th class="n">Aprovação</th><th>Tipo</th><th>Cedente</th><th>Cessionário</th></tr></thead><tbody>${(L.as || []).slice().reverse().map(a => `<tr><td class="n">${dt(a[0])}</td><td>${esc(ASG[a[1]] || a[1])}</td><td>${esc(a[2])}</td><td>${esc(a[3])}</td></tr>`).join('')}</tbody></table></div></details>
  ${L.nr ? `<details><summary>Registros não obrigatórios (hipotecas, garantias, financiamentos): ${L.nr.length}</summary><ul>${L.nr.map(n => `<li>${dt(n[0])}: ${esc(n[1])}</li>`).join('')}</ul></details>` : ''}
  <details><summary>Estimativas BSEE de abandono do lease</summary><div class="scroll"><table><thead><tr><th>Item</th><th class="n">Qtde</th><th class="n">P50</th><th class="n">P70</th><th class="n">P90</th></tr></thead><tbody>${(L.dc || []).map(d => `<tr><td>${esc(d[0])}</td><td class="n">${nf(d[1])}</td><td class="n">${usd(d[2])}</td><td class="n">${usd(d[3])}</td><td class="n">${usd(d[4])}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sem estimativa.</td></tr>'}</tbody></table></div></details>
  <details open><summary>Códigos PINC mais autuados nesta instalação</summary><div class="scroll"><table class="stack"><thead><tr><th>Código</th><th class="n">INCs</th><th class="n">Último</th><th>Requisito verificado</th><th>CFR</th></tr></thead><tbody>${topCodes(incs).slice(0, 12).map(([c, n, l]) => { const p = D.pinc[c] || {}; return `<tr><td data-l="Código"><b>${esc(c)}</b></td><td class="n" data-l="INCs">${nf(n)}</td><td class="n" data-l="Último">${dt(l)}</td><td data-l="Requisito">${esc(p.q || 'Código histórico fora das listas PINC disponíveis')}${p.h ? ' <span class="muted sm">(lista 2016)</span>' : ''}</td><td data-l="CFR">${(p.a || []).map(cfrLink).join(', ')}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">Sem INCs vinculados.</td></tr>'}</tbody></table></div></details>
  <details><summary>Últimos INCs (${nf(incs.length)})</summary><div class="scroll"><table><thead><tr><th class="n">Emissão</th><th>Código</th><th>Medida</th><th>Requisito</th></tr></thead><tbody>${incs.slice(0, 60).map(r => `<tr><td class="n">${dt(r[3])}</td><td>${esc(r[1])}</td><td>${pill(r[2])}</td><td class="sm">${esc((D.pinc[r[1]] || {}).q || '')}</td></tr>`).join('')}</tbody></table></div></details>
  <details><summary>Poços do lease com status ativo, TA ou suspenso: ${nf(wells.length)} · contagem total por status: ${Object.entries(L.wc || {}).map(([k, v]) => esc(k) + ' ' + v).join(', ') || '–'}</summary><div class="scroll"><table><thead><tr><th>API</th><th>Poço</th><th>Status</th><th class="n">Desde</th><th class="n">Spud</th><th class="n">MD (ft)</th><th class="n">Abandono P70</th></tr></thead><tbody>${wells.map(w => `<tr><td>${esc(w[0])}</td><td>${esc(w[1])}</td><td>${esc(WST[w[8]] || w[8])}</td><td class="n">${dt(w[7])}</td><td class="n">${dt(w[6])}</td><td class="n">${nf(w[11])}</td><td class="n">${w[12] ? usd(w[12][1]) : '–'}</td></tr>`).join('')}</tbody></table></div></details>
  <details><summary>Dutos com origem neste bloco/lease: ${nf(pipes.length)} (${nf(pipes.filter(p => p[8] === 'ACT').length)} ativos, ${nf(pipes.filter(p => p[8] === 'OUT').length)} fora de serviço)</summary><div class="scroll"><table><thead><tr><th>Segmento</th><th>Origem → destino</th><th>Produto</th><th class="n">Diâm.</th><th class="n">Extensão (ft)</th><th class="n">MAOP (psi)</th><th>Status</th><th class="n">Instalação</th><th>Operador</th></tr></thead><tbody>${pipes.map(p => `<tr><td>${esc(p[0])}</td><td>${esc(p[1])} ${esc(p[2])} ${esc(p[3])} → ${esc(p[5])} ${esc(p[6])} ${esc(p[7])}</td><td>${esc(p[10])}</td><td class="n">${esc(p[9])}"</td><td class="n">${nf(p[14])}</td><td class="n">${nf(p[13])}</td><td>${esc(PST[p[8]] || p[8])}</td><td class="n">${dt(p[16])}</td><td>${esc(p[11])}</td></tr>`).join('')}</tbody></table></div></details>
  <details ${inc.length ? 'open' : ''}><summary>Incidentes reportados no lease ou bloco: ${nf(inc.length)}</summary>${incList(inc.slice().reverse().slice(0, 40))}</details>
  <details><summary>Investigações BSEE no lease ou bloco: ${nf(inv.length)}</summary><ul>${inv.map(i => `<li>${dt(i[0])} · ${esc(i[5])} · ${esc(i[6])} · ${esc(i[7])}</li>`).join('')}</ul></details>
  <div id="d-extra"></div>
  </div>`;
  const ys = {}; incs.forEach(r => { const y = yr(r[3]); const a = ys[y] = ys[y] || [0, 0, 0]; a['WCS'.indexOf(r[2])] += 1; });
  const y0 = Math.max(1986, Math.min(...Object.keys(ys).map(Number), yr(s.in) || 1986)), y1 = s.rm ? yr(s.rm) : now.getFullYear();
  const rows = []; for (let y = y0; y <= y1; y++) rows.push({x: String(y), v: ys[y] || [0, 0, 0]});
  stackChart($('#d-inc'), rows, ['var(--w)', 'var(--c)', 'var(--s)'], {tip: r => `${r.x}: ${r.v[0]} W, ${r.v[1]} C, ${r.v[2]} S`});
  const py = D.prody[s.id] || {}; const pk = Object.keys(py).map(Number);
  const pr = []; if (pk.length) for (let y = Math.min(...pk); y <= Math.max(...pk); y++) pr.push({x: String(y), v: [py[y] || 0]});
  if (pr.length) stackChart($('#d-prod'), pr, ['var(--sl)'], {tip: r => `${r.x}: ${nf(r.v[0])} BOE/d (média do ano)`}); else $('#d-prod').innerHTML = '<p class="muted">Sem produção registrada para o complexo.</p>';
  $('#to-gris').onclick = () => { store.set('gcur', s.id + '-' + s.sn); };
  assetExtra(s).catch(e => { $('#d-extra').innerHTML = `<p class="flag">Falha ao carregar dados complementares (${esc(e.message)}).</p>`; });
  box.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
}
/* Foto da plataforma: cadastro em photos/fotos.js (window.PHOTOS); sem cadastro, atalhos de busca. */
function photoBlock(s) {
  const p = (window.PHOTOS || {})[s.id];
  if (p && p.f) {
    const when = p.d ? 'foto de ' + esc(p.d) : 'data da foto não informada';
    return `<figure class="ph"><img src="${esc(p.f)}" alt="Foto de ${esc(s.nm)}" loading="lazy"><figcaption>${esc(s.nm)} · ${when} · fonte: ${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.src || 'origem')}</a>` : esc(p.src || 'não informada')}. Confirme que é o mesmo ativo e a configuração atual antes de usar em material externo.</figcaption></figure>`;
  }
  const m = s.nm.match(/\(([^)]+)\)/), q = [m ? m[1] : s.ar + ' ' + s.bk, TYPE[s.ty] || '', 'offshore platform Gulf of Mexico'].join(' ').trim(), e = encodeURIComponent(q);
  return `<div class="ph none"><b>Foto</b> · nenhuma cadastrada para o Complex ${esc(s.id)}.<div class="lk"><a href="https://www.google.com/search?tbm=isch&q=${e}&tbs=qdr:y" target="_blank" rel="noopener">Google Imagens (último ano)</a><a href="https://www.bing.com/images/search?q=${e}&qft=+filterui:age-lt525600" target="_blank" rel="noopener">Bing Imagens (último ano)</a><a href="https://commons.wikimedia.org/w/index.php?search=${e}&ns6=1" target="_blank" rel="noopener">Wikimedia Commons</a></div>${p && p.cand && p.cand.length ? `<div class="sm" style="margin-top:8px"><b>Páginas com imagens (não verificadas; anos antigos):</b><ul style="margin:4px 0 0;padding-left:18px">${p.cand.map(c => `<li><a href="${esc(c.u)}" target="_blank" rel="noopener">${esc(c.t)}</a></li>`).join('')}</ul></div>` : ''}<div class="sm muted" style="margin-top:6px">Para fixar a foto: salve em <code>photos/${esc(s.id)}.jpg</code> e registre data e fonte em <code>photos/fotos.js</code>.</div></div>`;
}
function topCodes(incs) { const c = {}; incs.forEach(r => { const a = c[r[1]] = c[r[1]] || [r[1], 0, 0]; a[1]++; a[2] = Math.max(a[2], r[3]); }); return Object.values(c).sort((a, b) => b[1] - a[1]); }
function assetFlags(s, L, wells, pipes, incs, inc) {
  const f = []; const y2 = TODAY - 20000;
  const sRecent = incs.filter(r => r[2] === 'S' && r[3] >= y2);
  if (sRecent.length) f.push([`${sRecent.length} interdição(ões) da instalação (S) nos últimos 24 meses; última em ${dt(sRecent[0][3])}.`, '']);
  if (!s.rm && !s.p12) f.push([`Sem produção registrada nos últimos 12 meses${s.pd ? ' (última em ' + dt(s.pd).slice(3) + ')' : ''}: candidata a idle iron, prazo de abandono e custo sem receita.`, '']);
  if (!s.rm && L.st && !LIVE.has(L.st)) f.push([`Estrutura instalada em lease ${esc(LST[L.st] || L.st)}: obrigação de remoção pode já estar vencida (30 CFR 250.1725).`, '']);
  const ta = wells.filter(w => w[8] === 'TA'); if (ta.length) f.push([`${ta.length} poço(s) temporariamente abandonado(s) no lease; verificar barreiras e prazos (250.1721).`, 'am']);
  const lwc = inc.filter(i => i.lwc); if (lwc.length) f.push([`${lwc.length} evento(s) de perda de controle de poço no lease/bloco desde 2012.`, '']);
  const fx = inc.filter(i => i.fi || i.ex); if (fx.length) f.push([`${fx.length} incêndio(s) ou explosão(ões) reportados no lease/bloco desde 2012.`, 'am']);
  const fat = inc.reduce((a, i) => a + i.fat, 0); if (fat) f.push([`${fat} fatalidade(s) em incidentes no lease/bloco.`, '']);
  const age = s.in ? now.getFullYear() - yr(s.in) : 0; if (!s.rm && age >= 30) f.push([`${age} anos de operação: exigir avaliação estrutural e de fadiga (API RP 2SIM) e histórico de inspeções nível II–IV.`, 'am']);
  const out = pipes.filter(p => p[8] === 'OUT'); if (out.length) f.push([`${out.length} duto(s) fora de serviço com origem no bloco: passivo de abandono (250.1750–1754).`, 'am']);
  if (!s.rm && s.ls && !L.of) f.push(['Lease sem registro OSFR localizado na base pública.', 'am']);
  const old = (L.as || []).length; if (old > 8) f.push([`${old} cessões na cadeia de titularidade: mapear antecessores responsáveis pelo abandono.`, 'am']);
  return f;
}
function incList(rows) {
  return rows.map(i => `<div style="border-bottom:1px solid var(--rule);padding:8px 0"><div class="sm"><b>${dt(i.d)}</b> · ${esc(i.op)} · ${esc(i.ar || i.an)} ${esc(i.bk)} ${i.sn ? '· ' + esc(i.sn) : ''} ${i.rig ? '· sonda ' + esc(i.rig) : ''} ${i.fat ? '<span class="pill pR">fatalidade</span>' : ''} ${i.fi ? '<span class="pill pC">incêndio</span>' : ''} ${i.ex ? '<span class="pill pS">explosão</span>' : ''} ${i.lwc ? '<span class="pill pS">perda de controle de poço</span>' : ''} ${i.gas ? '<span class="pill pW">liberação de gás</span>' : ''} ${i.col ? '<span class="pill pW">colisão</span>' : ''} ${i.inj ? '<span class="pill pG">' + i.inj + ' ferido(s)</span>' : ''}</div><div>${esc(i.s)}</div></div>`).join('') || '<p class="muted">Nenhum.</p>';
}

/* ---------------------------------------------------------------- operadores */
INIT.operadores = async () => {
  await load(['meta', 'structs', 'oper', 'incid', 'cp'], $('#o-tab'));
  const build = () => {
    const per = +$('#o-per').value, y0 = now.getFullYear() - per;
    const by = {};
    const get = n => { const k = norm(n) || n; return by[k] = by[k] || {k, n, inst: 0, idle: 0, p70: 0, boe: 0, W: 0, C: 0, S: 0, ins: 0, inc: 0, fat: 0, inj: 0, fire: 0, cp: 0, cpn: 0, num: []}; };
    inst.forEach(s => { const o = get(s.op); o.inst++; if (isIdle(s)) o.idle++; o.p70 += s.dc ? s.dc[1] : 0; o.boe += s.p12; });
    Object.entries(D.oper).forEach(([num, o]) => { const r = get(o.n); r.num.push(num); Object.entries(o.y).forEach(([y, v]) => { if (+y > y0) { r.W += v[0]; r.C += v[1]; r.S += v[2]; r.ins += v[3]; } }); });
    D.incid.forEach(i => { if (yr(i.d) >= 2020) { const o = get(i.op); o.inc++; o.fat += i.fat; o.inj += i.inj; o.fire += i.fi; } });
    D.cp.forEach(c => { const o = get(c.op); o.cp += c.amt; o.cpn++; });
    return Object.values(by).filter(o => o.inst || o.ins > 20 || o.inc);
  };
  const cols = [
    {k: 'n', l: 'Operador', f: o => esc(o.n)},
    {k: 'inst', l: 'Estruturas', n: 1, f: o => nf(o.inst)},
    {k: 'idle', l: 'Sem prod. 12m', n: 1, f: o => o.idle ? `<b>${nf(o.idle)}</b>` : '0'},
    {k: 'boe', l: 'BOE/d', n: 1, f: o => nf(o.boe)},
    {k: 'p70', l: 'Abandono P70', n: 1, f: o => usd(o.p70)},
    {k: 'tot', l: 'INCs', n: 1, v: o => o.W + o.C + o.S, f: o => nf(o.W + o.C + o.S)},
    {k: 'rate', l: 'INCs/100 reg. insp.', n: 1, v: o => o.ins ? (o.W + o.C + o.S) / o.ins : 0, f: o => o.ins ? nf((o.W + o.C + o.S) / o.ins * 100, 1) : '–'},
    {k: 'S', l: 'Interdições S', n: 1, f: o => o.S ? `<span class="pill pS">${nf(o.S)}</span>` : '0'},
    {k: 'inc', l: 'Incidentes 20–24', n: 1, f: o => nf(o.inc)},
    {k: 'fat', l: 'Fatal.', n: 1, f: o => o.fat ? `<b style="color:var(--red)">${o.fat}</b>` : '0'},
    {k: 'cp', l: 'Multas pagas', n: 1, f: o => o.cp ? usd(o.cp) : '–'},
  ];
  let rows = build();
  const t = table($('#o-tab'), $('#o-pg'), cols, rows, {sort: 'inst', click: o => operDetail(o)});
  const f = () => { const q = norm($('#o-q').value); t.set(rows.filter(o => !q || norm(o.n).includes(q))); };
  $('#o-q').oninput = f; $('#o-per').oninput = () => { rows = build(); f(); };
  $('#o-csv').onclick = e => copy(csv(['operator', 'installed_structures', 'idle_12m', 'boepd_12m', 'decom_p70_usd', 'incs', 'inspections', 'incs_per_100_insp', 'facility_shutins', 'incidents_2020_24', 'fatalities', 'injuries', 'fires', 'civil_penalties_usd'], rows.map(o => [o.n, o.inst, o.idle, o.boe, o.p70, o.W + o.C + o.S, o.ins, o.ins ? ((o.W + o.C + o.S) / o.ins * 100).toFixed(1) : '', o.S, o.inc, o.fat, o.inj, o.fire, o.cp])), e.target);
};
function operDetail(o) {
  const box = $('#o-det'); const ys = {};
  o.num.forEach(n => Object.entries(D.oper[n].y).forEach(([y, v]) => { const a = ys[y] = ys[y] || [0, 0, 0, 0]; for (let i = 0; i < 4; i++) a[i] += v[i]; }));
  const st = inst.filter(s => norm(s.op) === o.k).sort((a, b) => b.i5 - a.i5);
  const cps = D.cp.filter(c => norm(c.op) === o.k);
  box.innerHTML = `<div style="border-top:2px solid var(--ink);margin-top:24px;padding-top:10px"><h2 style="margin-top:0">${esc(o.n)}</h2>
  <div class="g2"><div><h3 style="margin-top:0">INCs por ano (todas as instalações e atividades)</h3><div class="leg"><span><i style="background:var(--w)"></i>W</span><span><i style="background:var(--c)"></i>C</span><span><i style="background:var(--s)"></i>S</span></div><div class="fig sm" id="od-c"><svg></svg></div></div>
  <div><h3 style="margin-top:0">Instalações com mais INCs em 5 anos</h3><div class="bars" id="od-b"></div></div></div>
  ${cps.length ? `<h3>Penalidades civis</h3>${cps.map(c => `<div class="flag am"><b>${usd(c.amt)}</b> · FY${c.fy} · ${esc(c.case)} · ${esc(c.v)}</div>`).join('')}` : ''}</div>`;
  const rows = Object.entries(ys).map(([y, v]) => ({x: y, v: v.slice(0, 3), i: v[3]}));
  if (rows.length) stackChart($('#od-c'), rows, ['var(--w)', 'var(--c)', 'var(--s)'], {tip: r => `${r.x}: ${r.v[0]} W, ${r.v[1]} C, ${r.v[2]} S · ${nf(r.i)} inspeções`});
  hbars($('#od-b'), st.slice(0, 10).map(s => [`${s.ar} ${s.bk} ${s.nm}`, s.i5, s.op]));
  box.scrollIntoView({behavior: 'auto'});
}

/* ---------------------------------------------------------------- incidentes */
INIT.incidentes = async () => {
  await load(['incid', 'inv', 'meta'], $('#i-list'));
  const ys = [...new Set(D.incid.map(i => yr(i.d)))].sort((a, b) => b - a);
  $('#i-y').innerHTML += ys.map(y => `<option>${y}</option>`).join('');
  let page = 0, cur = [];
  const per = 25;
  const render = () => {
    const pages = Math.max(1, Math.ceil(cur.length / per)); page = Math.min(page, pages - 1);
    $('#i-list').innerHTML = incList(cur.slice(page * per, page * per + per));
    $('#i-pg').innerHTML = `<button data-p="-1">Anterior</button><span>${nf(page * per + 1)}–${nf(Math.min(cur.length, page * per + per))} de ${nf(cur.length)}</span><button data-p="1">Próxima</button>`;
    $('#i-pg').querySelectorAll('button').forEach(b => b.onclick = () => { page = Math.max(0, Math.min(pages - 1, page + +b.dataset.p)); render(); });
  };
  const f = () => {
    const q = $('#i-q').value.trim().toLowerCase(), op = $('#i-op').value.trim().toLowerCase(), c = $('#i-cat').value, y = +$('#i-y').value, ar = $('#i-ar').value.trim().toUpperCase();
    cur = D.incid.filter(i => (!q || i.s.toLowerCase().includes(q)) && (!op || i.op.toLowerCase().includes(op)) && (!c || i[c] > 0) && (!y || yr(i.d) === y) && (!ar || i.ar === ar)).reverse();
    const sum = k => cur.reduce((a, i) => a + (i[k] || 0), 0);
    $('#i-kpis').innerHTML = [[nf(cur.length), 'incidentes'], [nf(sum('fat')), 'fatalidades', 1], [nf(sum('inj')), 'feridos'], [nf(sum('fi')), 'incêndios'], [nf(sum('ex')), 'explosões'], [nf(sum('lwc')), 'perdas de controle de poço'], [nf(sum('gas')), 'liberações de gás']].map(k => `<div class="kpi ${k[2] && k[0] !== '0' ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
    page = 0; render();
  };
  ['#i-q', '#i-op', '#i-cat', '#i-y', '#i-ar'].forEach(id => $(id).addEventListener('input', f));
  f();
  $('#i-csv').onclick = e => copy(csv(['date', 'operator', 'district', 'area', 'block', 'lease', 'structure', 'rig', 'fatalities', 'injuries', 'fire', 'explosion', 'loss_well_control', 'gas_release', 'h2s', 'major_collision', 'crane', 'summary'], cur.map(i => [dt(i.d), i.op, i.dist, i.ar || i.an, i.bk, i.ls, i.sn, i.rig, i.fat, i.inj, i.fi, i.ex, i.lwc, i.gas, i.h2s, i.col, i.cr, i.s])), e.target);
  table($('#i-inv'), $('#i-ipg'), [
    {k: 0, l: 'Data', n: 1, f: r => dt(r[0])}, {k: 3, l: 'Área', f: r => esc(r[3] + ' ' + r[4])}, {k: 2, l: 'Lease'}, {k: 5, l: 'Tipo de evento', f: r => esc(r[5])}, {k: 6, l: 'Investigação', f: r => r[6] === 'PANEL' ? '<span class="pill pR">Painel</span>' : 'Distrital'}, {k: 7, l: 'Status'}
  ], D.inv.slice(), {sort: 0, per: 15});
};

/* ---------------------------------------------------------------- fiscalização */
INIT.fiscalizacao = async () => {
  await load(['incs', 'pinc', 'cp', 'meta'], $('#f-top'));
  const all = []; Object.values(D.incs).forEach(v => v.forEach(r => all.push(r)));
  const draw = () => {
    const y0 = (now.getFullYear() - +$('#f-per').value) * 10000 + (now.getMonth() + 1) * 100;
    const sel = all.filter(r => r[3] >= y0);
    const c = {}; sel.forEach(r => { const a = c[r[1]] = c[r[1]] || {n: 0, W: 0, C: 0, S: 0}; a.n++; a[r[2]] = (a[r[2]] || 0) + 1; });
    const top = Object.entries(c).sort((a, b) => b[1].n - a[1].n).slice(0, 20);
    $('#f-top').innerHTML = `<div class="scroll"><table class="stack"><thead><tr><th>Código</th><th class="n">INCs</th><th class="n">% C/S</th><th>O que o inspetor verifica</th><th>CFR</th></tr></thead><tbody>${top.map(([k, v]) => { const p = D.pinc[k] || {}; return `<tr><td data-l="Código"><b>${esc(k)}</b></td><td class="n" data-l="INCs">${nf(v.n)}</td><td class="n" data-l="% C/S">${nf((v.C + v.S) / v.n * 100)}%</td><td data-l="Requisito">${esc(p.q || 'Código histórico')}${p.h ? ' <span class="muted sm">(lista 2016)</span>' : ''}</td><td data-l="CFR">${(p.a || []).slice(0, 3).map(cfrLink).join(', ')}</td></tr>`; }).join('')}</tbody></table></div><p class="cap">${nf(sel.length)} INCs de plataformas no período. G-110/G-111/G-112 (§250.107, operação segura e manutenção) são o enquadramento usado para condições inseguras não cobertas por requisito específico.</p>`;
    const cat = {}; sel.forEach(r => { const l = r[1][0]; cat[l] = (cat[l] || 0) + 1; });
    hbars($('#f-cat'), Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k + ' · ' + (D.meta.catname[k] || 'outros'), v]));
  };
  $('#f-per').oninput = draw; draw();
  const tot = D.meta.cptot || {};
  const sumO = Object.values(tot).reduce((a, v) => a + v[1], 0), nO = Object.values(tot).reduce((a, v) => a + v[0], 0);
  $('#f-cpk').innerHTML = [[usd(sumO), `pagos em ${nf(nO)} casos encerrados FY2017–FY2025 (totais oficiais)`], ...Object.entries(tot).slice(-4).map(([y, v]) => [usd(v[1]), `FY${y} · ${v[0]} casos`]), ['US$ 55.764', 'teto diário por violação (2025)']].map(k => `<div class="kpi"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
  const cols = [{k: 'fy', l: 'FY', n: 1}, {k: 'op', l: 'Operador'}, {k: 'amt', l: 'Valor', n: 1, f: c => usd(c.amt)}, {k: 'v', l: 'Violação', f: c => `<span class="sm">${esc(c.v)}</span>`}, {k: 'inc', l: 'PINC', f: c => esc(c.inc.join(', '))}, {k: 'case', l: 'Caso'}];
  const t = table($('#f-cp'), null, cols, D.cp, {sort: 'amt', per: 400});
  $('#f-q').oninput = e => { const q = e.target.value.toLowerCase(); t.set(D.cp.filter(c => !q || (c.op + c.v + c.inc.join(' ') + c.case).toLowerCase().includes(q))); };
};

/* ---------------------------------------------------------------- descomissionamento */
INIT.descom = async () => {
  await load(['meta', 'structs', 'wells', 'pipes'], $('#d-kpis'));
  const idle = inst.filter(isIdle);
  const p = i => inst.reduce((a, s) => a + (s.dc ? s.dc[i] : 0), 0);
  const ta = D.wells.filter(w => w[8] === 'TA');
  const wp70 = D.wells.reduce((a, w) => a + (w[12] ? w[12][1] : 0), 0);
  const outp = D.pipes.filter(x => ['OUT', 'PABN', 'PREM'].includes(x[8]));
  $('#d-title').textContent = `Abandono das estruturas instaladas: ${usd(p(1))} no P70 pela estimativa do BSEE`;
  $('#d-kpis').innerHTML = [[usd(p(0)), 'P50 estruturas instaladas'], [usd(p(2)), 'P90 estruturas instaladas', 1], [nf(idle.length), 'estruturas instaladas sem produção 12m', 1], [nf(ta.length), 'poços em abandono temporário (TA)'], [usd(wp70), 'P70 dos poços ativos/TA/suspensos com estimativa'], [nf(outp.length), 'dutos fora de serviço ou com abandono proposto']].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
  const op = {}; inst.forEach(s => { if (s.dc) op[s.op] = (op[s.op] || 0) + s.dc[1]; });
  hbars($('#d-op'), Object.entries(op).sort((a, b) => b[1] - a[1]).slice(0, 15), usd);
  const ag = {}; inst.forEach(s => { if (s.in) { const b = Math.min(70, Math.floor((now.getFullYear() - yr(s.in)) / 5) * 5); ag[b] = (ag[b] || 0) + 1; } });
  stackChart($('#d-age'), Object.keys(ag).map(Number).sort((a, b) => a - b).map(b => ({x: b >= 70 ? '70+' : b + '–' + (b + 4), v: [ag[b]]})), ['var(--sl)'], {tip: r => `${r.x} anos: ${nf(r.v[0])} estruturas`});
  const wcols = [{k: 1, l: 'Poço', f: w => esc(w[1]) + ' <span class="muted sm">' + esc(w[0]) + '</span>'}, {k: 2, l: 'Lease'}, {k: 3, l: 'Fundo', f: w => esc(w[3] + ' ' + w[4])}, {k: 5, l: 'Operador'}, {k: 7, l: 'Status desde', n: 1, f: w => dt(w[7])}, {k: 10, l: 'Lâmina', n: 1, f: w => nf(w[10])}, {k: 12, l: 'Abandono P70', n: 1, v: w => w[12] ? w[12][1] : 0, f: w => w[12] ? usd(w[12][1]) : '–'}];
  const wt = table($('#d-wells'), $('#d-wpg'), wcols, [], {sort: 7, dir: 1, per: 20});
  const wf = () => { const st = $('#d-ws').value, q = $('#d-wq').value.toLowerCase(); wt.set(D.wells.filter(w => w[8] === st && (!q || w[5].toLowerCase().includes(q)))); };
  $('#d-ws').oninput = wf; $('#d-wq').oninput = wf; wf();
  table($('#d-pipes'), $('#d-ppg'), [{k: 0, l: 'Segmento'}, {k: 1, l: 'Origem', f: x => esc(`${x[1]} ${x[2]} ${x[3]}`)}, {k: 5, l: 'Destino', f: x => esc(`${x[5]} ${x[6]} ${x[7]}`)}, {k: 10, l: 'Produto'}, {k: 8, l: 'Status', f: x => esc(PST[x[8]] || x[8])}, {k: 17, l: 'Fora de serviço', n: 1, f: x => dt(x[17])}, {k: 14, l: 'Ext. (ft)', n: 1, f: x => nf(x[14])}, {k: 11, l: 'Operador'}], outp, {sort: 17, dir: 1, per: 20});
};

/* ---------------------------------------------------------------- regulatório (static content) */
const AG = [
  ['BSEE', 'Departamento do Interior', 'Segurança operacional, poços, sistemas de segurança, integridade, SEMS, inspeções, INCs, incidentes, descomissionamento', '30 CFR 250, 254', 'ANP – Segurança Operacional'],
  ['BOEM', 'Departamento do Interior', 'Leilões e leases, planos EP/DOCD, NEPA, qualificação de empresas, cessões, garantias financeiras, OSFR, qualidade do ar no Golfo central e oeste', '30 CFR 550, 551, 553, 556', 'ANP (contratos) / IBAMA'],
  ['ONRR', 'Departamento do Interior', 'Royalties, rentals, relatórios de produção e auditoria de receitas', '30 CFR 1202, 1206, 1210', 'ANP – Participações Governamentais'],
  ['USCG', 'Dept. of Homeland Security', 'Segurança marítima, salvatagem, combate a incêndio, MODUs e unidades flutuantes, acomodações, MTSA, resposta a derramamento (FOSC)', '33 CFR 140–147; 46 CFR', 'Marinha do Brasil (DPC)'],
  ['EPA', 'Agência independente', 'Descartes (NPDES, permissão geral GMG290000 no Golfo oeste e central), qualidade do ar a leste de 87,5° O, resíduos', '40 CFR 122, 435, 55', 'IBAMA'],
  ['PHMSA', 'Dept. of Transportation', 'Dutos de transportadores (após o ponto de transferência) e trechos de transporte até a costa', '49 CFR 192, 195', 'ANP (dutos)'],
  ['OSHA', 'Dept. of Labor', 'Saúde e segurança ocupacional onde nenhuma outra agência regula a condição de trabalho; atividades em terra e embarcações em certos casos', '29 CFR 1910, 1926', 'MTE (NRs)'],
  ['NOAA / NMFS', 'Dept. of Commerce', 'Espécies marinhas protegidas (ESA, MMPA), opinião biológica de 2020 para o programa de óleo e gás do Golfo, Rice’s whale', 'ESA §7; MMPA', 'IBAMA / ICMBio'],
  ['USFWS', 'Departamento do Interior', 'Espécies terrestres e costeiras protegidas, aves migratórias', 'ESA; MBTA', 'ICMBio'],
  ['Estados (LA, TX, MS, AL)', 'Governos estaduais', 'Águas estaduais (até 3 mi; 9 mi no Texas), consistência costeira (CZMA), dutos em terra', 'leis estaduais', 'Órgãos estaduais'],
];
const TR = [
  ['1. Qualificação', 'Constituir entidade americana e obter qualificação no BOEM (company number); cadastrar usuários em eWell/TIMS/ONRR.', 'BOEM', '30 CFR 556 Subpart D'],
  ['2. Avaliação financeira', 'BOEM avalia capacidade financeira do cessionário; pode exigir garantia suplementar antes de aprovar a cessão.', 'BOEM', '30 CFR 556 Subpart I'],
  ['3. Cessão', 'Cessão de record title (form BOEM-0150) e/ou operating rights (BOEM-0151); aprovação é condição de eficácia perante o governo.', 'BOEM', '30 CFR 556 Subpart H'],
  ['4. Operador', 'Designação de operador (BOEM-1123) e atualização dos planos, OSRP e responsáveis.', 'BOEM / BSEE', '30 CFR 550.143; 254'],
  ['5. OSFR', 'Demonstração de responsabilidade financeira por derramamento para as instalações cobertas.', 'BOEM', '30 CFR 553'],
  ['6. Dutos e servidões', 'Transferência de ROW de dutos e RUE; registros de operador de duto.', 'BSEE', '30 CFR 250 Subpart J'],
  ['7. Permissões ambientais', 'Cobertura NPDES (notice of intent na permissão geral), registros de ar, planos de resposta.', 'EPA / BOEM', '40 CFR 122; 30 CFR 550 Subpart C'],
  ['8. SEMS', 'Programa SEMS do novo operador aplicável às instalações; contratadas; auditoria no ciclo de 3 anos.', 'BSEE', '30 CFR 250 Subpart S'],
  ['9. Ordens pendentes', 'INCs abertos, incidentes em investigação, ordens de descomissionamento e penalidades em curso.', 'BSEE', '30 CFR 250 Subpart N, Q'],
  ['10. JOA e contratos', 'Consentimentos dos sócios, preferência (ROFR), contratos de processamento/transporte e de terceiros.', 'Privado', 'JOA'],
];
const ENV = [
  ['NEPA', 'EIS programática e multisale para leilões; EA ou exclusão categórica para planos EP/DOCD e permissões', 'BOEM / BSEE', 'Equivalente ao EIA/RIMA, mas por decisão federal e não por empreendimento'],
  ['CZMA', 'Certificação de consistência costeira junto aos estados afetados para planos de exploração e desenvolvimento', 'Estados', 'Sem equivalente direto'],
  ['Clean Water Act', 'NPDES: limites de água produzida, cascalho, fluidos; permissão geral GMG290000 (EPA Região 6)', 'EPA', 'CONAMA 393/2007 (água produzida)'],
  ['Clean Air Act', 'Golfo central e oeste: BOEM (30 CFR 550 Subpart C); leste de 87,5° O: EPA (40 CFR 55)', 'BOEM / EPA', 'Licença ambiental IBAMA'],
  ['OPA 90', 'Responsabilidade objetiva por derramamento, OSRP (30 CFR 254), OSFR (30 CFR 553), Oil Spill Liability Trust Fund', 'BSEE / BOEM / USCG', 'Lei 9.966/2000; PEI'],
  ['ESA / MMPA', 'Consulta Seção 7, opinião biológica NMFS 2020, regras de captura incidental para levantamentos geofísicos', 'NMFS / USFWS', 'Lei 9.605/98; IN IBAMA'],
  ['CERCLA / RCRA', 'Resíduos perigosos e contaminação em instalações de apoio em terra', 'EPA / estados', 'Política Nacional de Resíduos Sólidos'],
];
const LAW = [
  ['OCSLA', '43 U.S.C. 1331 e seguintes', 'Base de toda a atividade no OCS: leasing, segurança, penalidades (43 U.S.C. 1350)'],
  ['Oil Pollution Act (OPA 90)', '33 U.S.C. 2701 e seguintes', 'Responsabilidade por derramamento de óleo e capacidade financeira'],
  ['Clean Water Act', '33 U.S.C. 1251 e seguintes', 'Descartes e proteção das águas'],
  ['Clean Air Act', '42 U.S.C. 7401 e seguintes; §328', 'Emissões de fontes no OCS'],
  ['NEPA', '42 U.S.C. 4321 e seguintes', 'Avaliação ambiental de decisões federais'],
  ['Endangered Species Act', '16 U.S.C. 1531 e seguintes', 'Espécies ameaçadas, consulta Seção 7'],
  ['Coastal Zone Management Act', '16 U.S.C. 1451 e seguintes', 'Consistência com programas costeiros estaduais'],
  ['FOGRMA', '30 U.S.C. 1701 e seguintes', 'Gestão de royalties federais (ONRR)'],
  ['Pipeline Safety Act', '49 U.S.C. 60101 e seguintes', 'Segurança de dutos (PHMSA)'],
  ['OSH Act', '29 U.S.C. 651 e seguintes', 'Segurança e saúde no trabalho (OSHA)'],
];
const SGSO = {1900: '1 · Cultura de segurança e responsabilidade gerencial', 1901: '1 · Cultura de segurança e responsabilidade gerencial', 1902: '6 · Monitoramento e melhoria contínua', 1903: '8 · Gestão da informação e documentação', 1909: '1 · Cultura de segurança e responsabilidade gerencial', 1910: '8 · Gestão da informação e documentação', 1911: '12 · Identificação e análise de riscos', 1912: '16 · Gestão de mudanças', 1913: '15 · Procedimentos operacionais', 1914: '17 · Práticas de trabalho seguro', 1915: '3 · Qualificação, treinamento e desempenho', 1916: '13 · Integridade mecânica', 1917: '10 · Projeto, construção, instalação e desativação', 1918: '14 · Planejamento e gerenciamento de grandes emergências', 1919: '9 · Investigação de incidentes', 1920: '7 · Auditorias', 1921: '7 · Auditorias', 1922: '7 · Auditorias', 1924: '7 · Auditorias', 1925: '7 · Auditorias', 1926: '7 · Auditorias', 1927: '7 · Auditorias', 1928: '8 · Gestão da informação e documentação', 1929: '6 · Monitoramento e melhoria contínua', 1930: '17 · Práticas de trabalho seguro', 1931: '2 · Envolvimento do pessoal', 1932: '1 · Cultura de segurança e responsabilidade gerencial', 1933: '2 · Envolvimento do pessoal'};
const ST = [['Process Hazard Analysis (PHA/HAZOP)', 'R', 'Identificação e avaliação de perigos (250.1911)'], ['HAZID', 'D', 'Validação das análises existentes'], ['LOPA', 'D', 'Suficiência das camadas de proteção'], ['QRA', 'D', 'Quantificação de risco a pessoas e ativos'], ['SIL Assessment', 'C/D', 'Confiabilidade das funções instrumentadas (IEC 61511)'], ['SAFE Chart, SAC, Safety Analysis Flow Diagram', 'R/C', 'Sistemas de segurança de produção (API RP 14C; 250.842)'], ['Fire & Gas Mapping', 'C/D', 'Cobertura de detecção'], ['Fire and Explosion Risk Assessment', 'C/D', 'Vulnerabilidade a incêndio e explosão'], ['Flare Radiation / Gas Dispersion', 'C/D', 'Radiação térmica e dispersão de inflamáveis/tóxicos'], ['Relief and Blowdown', 'C/D', 'Capacidade de alívio e despressurização (API 520/521)'], ['H2S Contingency Plan', 'C', 'Áreas classificadas H2S (250.490)'], ['Escape, Evacuation and Rescue', 'C/D', 'Rotas, meios de abandono (USCG)'], ['Structural Integrity / Assessment', 'R/C', 'Inspeções e avaliação de plataformas (250.901–921; API RP 2SIM)'], ['Fatigue / Remaining Life', 'C/D', 'Vida útil remanescente'], ['Hurricane and Metocean', 'C/D', 'Eventos extremos; histórico NOAA'], ['Pipeline Integrity', 'R/C', 'Inspeção, proteção catódica, pigagem (Subpart J)'], ['Well Integrity / SCP', 'R/C', 'Barreiras, pressão anular (API RP 90; 250.519–530)'], ['Subsea Integrity', 'C/D', 'Risers, jumpers, umbilicais (API RP 17 series)'], ['Oil Spill Response Plan', 'R', '30 CFR 254'], ['Worst Case Discharge', 'R/C', 'Base do OSRP e do OSFR'], ['Environmental Assessment / EIS', 'C', 'NEPA conforme a autorização'], ['Decommissioning Assessment', 'R/D', 'Inventário, custos P50/P90, prazos (Subpart Q)']];
const STD = [['API RP 75', 'SEMS'], ['API RP 14C', 'Sistemas de segurança de produção'], ['API RP 14F / 14FZ', 'Sistemas elétricos offshore'], ['API RP 14G', 'Prevenção e controle de incêndio'], ['API RP 14J', 'Projeto e análise de perigos de instalações'], ['API RP 500 / 505', 'Classificação de áreas'], ['API Std 520 / 521', 'Alívio e despressurização'], ['API RP 2A-WSD', 'Projeto de plataformas fixas'], ['API RP 2SIM', 'Gestão de integridade estrutural'], ['API RP 2D', 'Operação e manutenção de guindastes'], ['API RP 90', 'Pressão anular de poços'], ['API RP 17 series', 'Sistemas submarinos'], ['API RP 580 / 581', 'Inspeção baseada em risco'], ['API Std 53', 'Equipamentos de BOP'], ['IEC 61508 / 61511', 'Segurança funcional'], ['NFPA 15 / 25', 'Sistemas de água de combate a incêndio']];
function rows(el, head, data) { el.innerHTML = `<thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${data.map(r => `<tr>${r.map((c, i) => `<td data-l="${esc(head[i])}">${i === 0 ? '<b>' + esc(c) + '</b>' : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>`; }
INIT.regulatorio = async () => {
  rows($('#r-ag'), ['Órgão', 'Vinculação', 'Competência no OCS', 'Base', 'Referência no Brasil'], AG);
  rows($('#r-tr'), ['Etapa', 'O que acontece', 'Órgão', 'Base'], TR);
  rows($('#r-env'), ['Lei', 'Aplicação ao E&P offshore', 'Órgão', 'Paralelo brasileiro'], ENV);
  rows($('#r-law'), ['Lei', 'Citação', 'Papel'], LAW);
  rows($('#r-st'), ['Estudo', 'Classe', 'Objetivo e base'], ST);
  rows($('#r-std'), ['Norma', 'Aplicação'], STD);
  const fl = $('#r-flow'); const steps = [['Leilão', 'BOEM · NEPA'], ['Lease', 'BOEM · 30 CFR 556'], ['Planos EP/DOCD', 'BOEM · CZMA · 550'], ['Permissões', 'BSEE · APD/APM · DWOP'], ['Produção', 'BSEE Subpart H/K · ONRR'], ['Abandono', 'BSEE Subpart Q · garantias']];
  fl.innerHTML = `<line x1="60" y1="60" x2="940" y2="60" stroke="var(--rule)" stroke-width="6"/>` + steps.map((s, i) => { const x = 80 + i * 168; return `<circle cx="${x}" cy="60" r="${i === 5 ? 16 : 12}" fill="${i === 5 ? 'var(--red)' : 'var(--sl)'}"/><text x="${x}" y="104" text-anchor="middle" style="font-weight:600;fill:var(--ink);font-size:15px">${esc(s[0])}</text><text x="${x}" y="126" text-anchor="middle">${esc(s[1])}</text>`; }).join('') + `<text x="80" y="24">Inspeções, INCs e relatórios de incidentes acompanham todas as fases (BSEE); USCG, EPA e PHMSA conforme o sistema</text>`;
  await load(['ecfr'], null);
  const sems = (D.ecfr['30 CFR 250'] || {s: []}).s.filter(x => /^250\.19\d\d$/.test(x[0]) && !x[3]);
  rows($('#r-sems'), ['Seção', 'Título (eCFR vigente)', 'Prática SGSO mais próxima'], sems.map(x => [x[0], x[1], SGSO[+x[0].split('.')[1]] || '–']));
};

/* ---------------------------------------------------------------- eCFR */
INIT.cfr = async () => {
  await load(['ecfr'], $('#c-out'));
  const parts = Object.keys(D.ecfr);
  $('#c-part').innerHTML = `<option value="">Todas (${parts.length})</option>` + parts.map(p => `<option ${p === '30 CFR 250' ? 'selected' : ''}>${esc(p)}</option>`).join('');
  const url = (p, s) => { const t = p.split(' ')[0]; return `https://www.ecfr.gov/current/title-${t}/section-${s}`; };
  let cur = [];
  const f = () => {
    const pp = $('#c-part').value, q = $('#c-q').value.trim().toLowerCase();
    cur = []; let h = '';
    (pp ? [pp] : parts).forEach(p => {
      const P = D.ecfr[p]; const ss = P.s.filter(s => !s[3] && (!q || (s[0] + ' ' + s[1] + ' ' + s[2]).toLowerCase().includes(q)));
      if (!ss.length) return;
      h += `<h3>${esc(p)} · ${esc(P.label.replace(/^Part \d+—/, ''))}</h3>`;
      let sub = null;
      ss.forEach(s => { cur.push([p, s[0], s[1], s[2]]); if (s[2] !== sub) { if (sub !== null) h += '</ul>'; sub = s[2]; h += `<p style="margin:12px 0 4px;font-weight:600">${esc(sub || 'Disposições')}</p><ul style="margin:0;padding-left:20px">`; } h += `<li><a href="${url(p, s[0])}" target="_blank" rel="noopener">§ ${esc(s[0])}</a> ${esc(s[1])}</li>`; });
      h += '</ul>';
    });
    $('#c-out').innerHTML = h || '<p class="muted">Nada encontrado.</p>';
  };
  $('#c-part').oninput = f; $('#c-q').oninput = f; f();
  $('#c-csv').onclick = e => copy(csv(['part', 'section', 'title', 'subpart', 'applicable(Y/N/C)', 'evidence_required', 'status', 'owner'], cur.map(r => [...r, '', '', '', ''])), e.target);
};

/* ---------------------------------------------------------------- matriz de risco */
const DIM = [['ps', 'Segurança de processo', 20], ['rc', 'Conformidade regulatória', 20], ['wi', 'Integridade de poços', 15], ['mi', 'Integridade mecânica e estrutural', 15], ['dc', 'Descomissionamento', 15], ['en', 'Meio ambiente', 10], ['oc', 'Segurança ocupacional', 5]];
const RF = ['Facility shut-in (S) vigente', 'Perda de integridade de barreiras de poço', 'Inibição sistemática de sistemas críticos', 'Comprometimento estrutural', 'Sem evidência de integridade de risers', 'Descomissionamento vencido', 'Licenças ou autorizações inválidas', 'Garantias financeiras insuficientes', 'Derramamento sem resolução', 'Investigação relevante em aberto', 'Divergência entre documentação e instalação', 'Sem capacidade de resposta a emergências'];
let G = {sc: Object.fromEntries(DIM.map(d => [d[0], 50])), w: Object.fromEntries(DIM.map(d => [d[0], d[2]])), rf: {}, name: '', note: {}};
INIT.gris = async () => {
  const draw = () => {
    $('#g-rows').innerHTML = `<div class="sc sm muted"><span>Dimensão</span><span>Nota 0–100</span><span class="n">Peso</span><span></span></div>` + DIM.map(([k, l]) => `<div class="sc"><label for="g-${k}"><b>${esc(l)}</b>${G.note[k] ? `<br><span class="sm muted">${esc(G.note[k])}</span>` : ''}</label><input type="range" id="g-${k}" min="0" max="100" step="5" value="${G.sc[k]}"><input id="gw-${k}" type="number" min="0" max="100" value="${G.w[k]}" style="width:3.6em;min-height:36px;padding:4px" aria-label="peso ${esc(l)}"><b class="n" style="text-align:right">${G.sc[k]}</b></div>`).join('');
    $('#g-flags').innerHTML = RF.map((r, i) => `<label class="chk"><input type="checkbox" data-i="${i}" ${G.rf[i] ? 'checked' : ''}><span>${esc(r)}${G.rf[i] === 'auto' ? ' <span class="pill pR">dados públicos</span>' : ''}</span></label>`).join('');
    DIM.forEach(([k]) => { $('#g-' + k).oninput = e => { G.sc[k] = +e.target.value; draw(); $('#g-' + k).focus(); }; $('#gw-' + k).onchange = e => { G.w[k] = Math.max(0, +e.target.value || 0); draw(); }; });
    $('#g-flags').querySelectorAll('input').forEach(c => c.onchange = () => { G.rf[c.dataset.i] = c.checked ? 1 : 0; draw(); });
    const tw = DIM.reduce((a, [k]) => a + G.w[k], 0) || 1, v = DIM.reduce((a, [k]) => a + G.sc[k] * G.w[k], 0) / tw;
    const nrf = Object.values(G.rf).filter(Boolean).length;
    const band = v >= 75 ? ['Crítica', 'var(--s)'] : v >= 50 ? ['Alta', 'var(--c)'] : v >= 25 ? ['Moderada', 'var(--w)'] : ['Baixa', 'var(--ok)'];
    $('#g-val').textContent = nf(v, 1); $('#g-val').style.color = band[1];
    $('#g-band').textContent = `Exposição ${band[0].toLowerCase()}${nrf ? ` · ${nrf} condição(ões) crítica(s)` : ''}`;
    $('#g-name').textContent = G.name || 'Simulação sem ativo';
    $('#g-txt').textContent = nrf ? 'Há condição crítica: tratar como possível deal breaker, quantificar impacto e definir responsabilidade (preço, indenização, condição precedente) antes do fechamento.' : v >= 50 ? 'Exposição alta: plano de mitigação, quantificação financeira e condições de fechamento.' : v >= 25 ? 'Exposição moderada: confirmar evidências no data room e na visita offshore.' : 'Exposição baixa nos dados disponíveis: validar que a nota não decorre de falta de informação.';
    store.set('gcurG', G);
  };
  const saved = store.get('gcurG', null); if (saved) G = saved;
  draw();
  load(['meta', 'structs'], null).then(() => { $('#g-dl').innerHTML = inst.filter(x => x.mj).map(x => `<option value="${esc(x.id + '-' + x.sn)}">${esc(x.ar + ' ' + x.bk + ' ' + x.nm + ' · ' + x.op)}</option>`).join(''); });
  const loadAsset = async key => {
    await load(['meta', 'structs', 'incs', 'leases', 'wells', 'incid', 'pipes'], $('#g-name'));
    const q = String(key || '').trim().toUpperCase().replace(/\s+/g, '');
    const s = S.find(x => x.id + '-' + x.sn === key) || S.find(x => x.id === q && x.mj) || S.find(x => (x.ar + x.bk) === q && !x.rm && x.mj) || S.find(x => (x.ar + x.bk) === q);
    if (!s) { $('#g-name').textContent = 'Ativo não encontrado: escolha um item da lista ou use o Complex ID mostrado no Explorador de ativos'; return; }
    const L = D.leases[s.ls] || {}; const incs = D.incs[s.id] || [];
    const wells = D.wells.filter(w => w[2] === s.ls); const inc = D.incid.filter(i => (s.ls && i.ls === s.ls) || (i.ar === s.ar && i.bk === s.bk));
    const pipes = D.pipes.filter(p => (p[2] === s.ar && p[3] === s.bk) || (s.ls && p[4] === s.ls));
    const y5 = TODAY - 50000, r5 = incs.filter(r => r[3] >= y5); const cnt = l => r5.filter(r => l.includes(r[1][0])).length;
    const age = s.in ? now.getFullYear() - yr(s.in) : 0; const ta = wells.filter(w => w[8] === 'TA').length;
    const sum = k => inc.reduce((a, i) => a + (i[k] || 0), 0); const c = (x) => Math.max(0, Math.min(100, Math.round(x / 5) * 5));
    G.sc = {ps: c(cnt('PFH') * 3 + sum('fi') * 8 + sum('ex') * 15 + sum('gas') * 6 + sum('lwc') * 20 + 10), rc: c(r5.length * 3 + r5.filter(r => r[2] === 'C').length * 2 + r5.filter(r => r[2] === 'S').length * 20 + 10), wi: c(ta * 8 + sum('lwc') * 30 + cnt('BDCW') * 4 + 15), mi: c((age >= 40 ? 60 : age >= 30 ? 45 : age >= 20 ? 30 : 15) + r5.filter(r => r[1] === 'G111').length * 4 + cnt('I') * 3), dc: c((isIdle(s) ? 45 : 0) + (s.dc ? Math.min(30, s.dc[1] / 1e6 * 1.5) : 15) + ta * 4 + pipes.filter(p => p[8] === 'OUT').length * 5 + (L.st && !LIVE.has(L.st) && !s.rm ? 25 : 0)), en: c(cnt('EQ') * 8 + sum('lk') * 6 + sum('ob') * 6 + 10), oc: c(sum('inj') * 5 + sum('fat') * 50 + sum('cr') * 4 + 10)};
    G.note = {ps: `${cnt('PFH')} INCs de produção/elétrica/H2S em 5 anos; ${sum('fi')} incêndios, ${sum('gas')} liberações de gás`, rc: `${r5.length} INCs em 5 anos (${r5.filter(r => r[2] === 'S').length} S)`, wi: `${ta} poços TA; ${sum('lwc')} perdas de controle`, mi: `${age} anos; ${r5.filter(r => r[1] === 'G111').length} INCs G-111 (manutenção)`, dc: `${isIdle(s) ? 'sem produção 12m; ' : ''}P70 ${usd(s.dc ? s.dc[1] : 0)}`, en: `${cnt('EQ')} INCs de poluição/ambiental; ${sum('lk')} vazamentos`, oc: `${sum('inj')} feridos, ${sum('fat')} fatalidades no lease/bloco`};
    G.rf = {}; if (incs.some(r => r[2] === 'S' && r[3] >= TODAY - 10000)) G.rf[0] = 'auto'; if (!s.rm && L.st && !LIVE.has(L.st)) G.rf[5] = 'auto';
    G.name = `${s.ar} ${s.bk} ${s.nm} · ${s.op} (Complex ${s.id})`; G.key = s.id + '-' + s.sn;
    draw();
  };
  $('#g-load').onclick = () => loadAsset($('#g-q').value);
  $('#g-q').onkeydown = e => { if (e.key === 'Enter') loadAsset(e.target.value); };
  $('#g-reset').onclick = () => { G = {sc: Object.fromEntries(DIM.map(d => [d[0], 50])), w: Object.fromEntries(DIM.map(d => [d[0], d[2]])), rf: {}, name: '', note: {}}; draw(); };
  const showSaved = () => { const l = store.get('gsaved', []); $('#g-saved').innerHTML = `<thead><tr><th>Ativo</th><th class="n">Índice</th><th class="n">Red flags</th><th class="n">Data</th><th></th></tr></thead><tbody>${l.map((x, i) => `<tr><td>${esc(x.name)}</td><td class="n">${nf(x.v, 1)}</td><td class="n">${x.rf}</td><td class="n">${esc(x.d)}</td><td><button data-i="${i}">Abrir</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhuma avaliação salva.</td></tr>'}</tbody>`; $('#g-saved').querySelectorAll('button').forEach(b => b.onclick = () => { G = JSON.parse(JSON.stringify(l[b.dataset.i].g)); draw(); }); };
  $('#g-save').onclick = e => { const l = store.get('gsaved', []); const tw = DIM.reduce((a, [k]) => a + G.w[k], 0) || 1; l.unshift({name: G.name || 'Simulação', v: DIM.reduce((a, [k]) => a + G.sc[k] * G.w[k], 0) / tw, rf: Object.values(G.rf).filter(Boolean).length, d: now.toLocaleDateString('pt-BR'), g: G}); store.set('gsaved', l.slice(0, 50)); showSaved(); flash(e.target, 'Salvo'); };
  showSaved();
  const cur = store.get('gcur', null); if (cur) { store.set('gcur', null); $('#g-q').value = cur.split('-')[0]; loadAsset(cur); }
};

/* ---------------------------------------------------------------- VDR */
const VDR = [['01', 'Regulatório', 'Leases, cessões, designação de operador, permissões, INCs, correspondências com BSEE/BOEM, ordens'], ['02', 'SEMS', 'Manual, auditorias de 3 anos, CAPs e evidências, form BSEE-0131, MOC, PSSR, SWA/UWA, contratadas'], ['03', 'Segurança de processo', 'HAZOP, LOPA, QRA, FERA, F&G mapping, SIL, recomendações em aberto'], ['04', 'Sistemas de segurança', 'SAFE charts, ESD, SIS, PSV, blowdown, matriz causa e efeito, testes de 250.880'], ['05', 'Integridade mecânica', 'RBI, inspeções, corrosão, equipamentos estáticos, backlog'], ['06', 'Integridade estrutural', 'Inspeções nível I–IV, avaliação 250.901–921, fadiga, reparos, danos de furacão'], ['07', 'Integridade de poços', 'Barreiras, SCSSV/SSV, pressão anular (SCP), testes, intervenções, poços TA'], ['08', 'Submarino', 'Risers, flowlines, jumpers, umbilicais, inspeções ROV'], ['09', 'Dutos', 'Inspeções, pigagem, proteção catódica, vazamentos, ROW, status OUT'], ['10', 'Segurança ocupacional', 'Acidentes, TRIR/LTIR, exposição, permissão de trabalho'], ['11', 'Emergência', 'OSRP, WCD, simulados, EER, H2S contingency, plano de furacão'], ['12', 'Meio ambiente', 'NPDES, ar, resíduos, derramamentos, passivos'], ['13', 'Manutenção', 'Backlog, elementos críticos, testes vencidos, inibições/bypass'], ['14', 'Descomissionamento', 'Inventário, estimativas P50/P90, ordens, cronograma, garantias'], ['15', 'Documentação', 'As-built, certificados, rastreabilidade, P&IDs atualizados']];
const VST = ['–', 'Solicitado', 'Recebido', 'Avaliado sem pendência', 'Avaliado com pendência', 'Não aplicável'];
INIT.vdr = async () => {
  const st = store.get('vdr', {});
  const draw = () => {
    const all = []; VDR.forEach(p => p[2].split(', ').forEach(d => all.push(p[0] + '|' + d)));
    const c = s => all.filter(k => (st[k] || 0) === s).length;
    $('#v-k').innerHTML = [[nf(all.length), 'documentos'], [nf(c(1)), 'solicitados'], [nf(c(2)), 'recebidos'], [nf(c(3)), 'avaliados sem pendência'], [nf(c(4)), 'com pendência', 1]].map(k => `<div class="kpi ${k[2] && k[0] !== '0' ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
    $('#v-list').innerHTML = VDR.map(p => `<details ${p[0] === '01' ? 'open' : ''}><summary>${esc(p[0])} · ${esc(p[1])}</summary>${p[2].split(', ').map(d => { const k = p[0] + '|' + d; return `<div class="ctl" style="margin:4px 0;justify-content:space-between"><span>${esc(d)}</span><select data-k="${esc(k)}" aria-label="${esc(d)}">${VST.map((v, i) => `<option value="${i}" ${(st[k] || 0) === i ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`; }).join('')}</details>`).join('');
    $('#v-list').querySelectorAll('select').forEach(s => s.onchange = () => { st[s.dataset.k] = +s.value; store.set('vdr', st); draw(); });
  };
  draw();
  $('#v-copy').onclick = e => copy(csv(['package', 'discipline', 'document', 'status'], VDR.flatMap(p => p[2].split(', ').map(d => [p[0], p[1], d, VST[st[p[0] + '|' + d] || 0]]))), e.target);
};

/* ---------------------------------------------------------------- fontes */
INIT.fontes = async () => {
  await load(['meta'], null);
  const m = D.meta.counts;
  rows($('#s-tab'), ['Fonte', 'Conteúdo usado', 'Cobertura', 'Endereço'], [
    ['BSEE Data Center · Platform/Structures', `${nf(m.structures)} estruturas, INCs por plataforma, remoção`, '1947–2026', 'https://www.data.bsee.gov/Main/RawData.aspx'],
    ['BSEE · Production by Platform / Lease', 'Produção mensal por complexo e por lease', 'até ' + D.meta.latestLeaseProd, 'https://www.data.bsee.gov/Main/Production.aspx'],
    ['BSEE · Boreholes, eWell', `Poços e status; ${nf(m.wellsKept)} com status ativo/TA/suspenso`, 'histórico completo', 'https://www.data.bsee.gov/Main/Well.aspx'],
    ['BSEE · Pipeline Permits', `${nf(m.pipes)} segmentos de duto`, 'histórico completo', 'https://www.data.bsee.gov/Main/Pipeline.aspx'],
    ['BSEE · Leasing (owners, assignments, OSFR, decom estimates)', `${nf(m.leases)} leases relevantes, cessões, titulares, OSFR, P50/P70/P90`, 'vigente', 'https://www.data.bsee.gov/Main/Leasing.aspx'],
    ['BSEE · INCs e inspeções por operador', `${nf(m.incs)} INCs de plataformas e totais anuais`, '1986–2026', 'https://www.data.bsee.gov/Main/Company.aspx'],
    ['BSEE · Offshore Incident Statistics', `${nf(m.incidents)} incidentes no Golfo`, 'out/2012–dez/2024', 'https://www.bsee.gov/stats-facts/offshore-incident-statistics'],
    ['BSEE · Incident Investigations', `${nf(m.investigations)} investigações distritais e de painel`, 'lista vigente', 'https://www.data.bsee.gov/Other/DataTables/IncidentInvestigations.aspx'],
    ['BSEE · Listas PINC', `${nf(m.pinc)} códigos (vigentes 2018–2026 e lista P de 2016)`, '2016–2026', 'https://www.bsee.gov/what-we-do/offshore-regulatory-programs/regulations-standards'],
    ['BSEE · Civil Penalty Paid and Closed Reports', `${nf(m.penalties)} casos extraídos`, 'FY2017–FY2025', 'https://www.bsee.gov/civil-penalties-program'],
    ['eCFR (API oficial)', 'Estrutura vigente: 30 CFR 250, 254, 550, 551, 553, 556, 559, 560, 1202, 1206; 33 CFR 140–147; 40 CFR 55, 122, 435; 49 CFR 192, 195; 29 CFR 1910 (seleção)', 'edição corrente', 'https://www.ecfr.gov'],
    ['BOEM/BSEE · Atlas de areias 2023 e Field & Reserves', 'Volumes originais, acumulados e reservas por areia e campo; mestre de campos e apêndices A–C; campos de águas profundas', 'atualização 2023', 'https://www.data.bsee.gov/Main/GandG.aspx'],
    ['BSEE · Plans, eWell (APD, APM, EOR, WAR), BHPS', 'Planos EP/DOCD, licenças de perfuração e modificação, fim de operação, atividade semanal de sondas, pressões de fundo', 'histórico completo', 'https://www.data.bsee.gov/Main/Well.aspx'],
    ['BSEE · Serial Register, Approvals, Platform Approvals', 'Leilão, bônus, royalty, observações do lease; conformidade alternativa, desvios e prorrogações; pedidos de plataforma', 'vigente', 'https://www.data.bsee.gov/Main/Leasing.aspx'],
    ['BSEE · Production by Planning Area, Rank Operator', 'Produção mensal por área de planejamento desde 1947; ranking de operadores', 'até 2026', 'https://www.data.bsee.gov/Main/Production.aspx'],
    ['BSEE · Mapping, Paleo, Directional Surveys, Scanned Documents', 'Shapefiles (protrações, limite federal/estadual, áreas, dutos), relatórios paleontológicos, levantamentos direcionais, inventário de documentos escaneados', 'vigente', 'https://www.data.bsee.gov/Main/Mapping.aspx'],
    ['BOEM Data Center (consulta manual)', 'Leases, planos, garantias financeiras', '—', 'https://www.data.boem.gov'],
    ['EPA ECHO (consulta manual)', 'Conformidade ambiental, NPDES', '—', 'https://echo.epa.gov'],
    ['PHMSA (consulta manual)', 'Incidentes em dutos sob DOT', '—', 'https://www.phmsa.dot.gov/data-and-statistics/pipeline/source-data'],
    ['USCG (consulta manual)', 'Investigações marítimas', '—', 'https://www.dco.uscg.mil/Our-Organization/Assistant-Commandant-for-Prevention-Policy-CG-5P/Inspections-Compliance-CG-5PC-/Office-of-Investigations-Casualty-Analysis/Marine-Casualty-Reports/'],
    ['GAO-24-106229 (consulta manual)', 'Descomissionamento atrasado', 'jun/2023', 'https://www.gao.gov/products/gao-24-106229'],
    ['CSB (consulta manual)', 'Deepwater Horizon e outros', '—', 'https://www.csb.gov'],
  ]);
  $('#s-tab').querySelectorAll('td:last-child').forEach(td => { const u = td.textContent; td.innerHTML = `<a href="${esc(u)}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${esc(u.replace(/^https:\/\//, ''))}</a>`; });
};

/* ---------------------------------------------------------------- BSEE Data Center extensions: field & reserves, map, catalog, asset extras */
const FST = {A: 'Ativo', E: 'Esgotado/encerrado'};
const FCL = {PDP: 'Desenvolvido produzindo', PDN: 'Desenvolvido sem produção', PU: 'Não desenvolvido'};
const DRV = {PAR: 'Parcial (água + gás)', WTR: 'Influxo de água', DEP: 'Depleção', COM: 'Combinado', SLG: 'Gás em solução', GCP: 'Capa de gás', UNK: 'Desconhecido'};
const FTY = {O: 'Óleo', G: 'Gás', B: 'Óleo e gás'};
const PLA = {CGM: 'Golfo Central', WGM: 'Golfo Ocidental', EGM: 'Golfo Oriental'};
const PFA = {A: 'Aprovado', D: 'Reprovado', C: 'Cancelado', X: 'Retirado/inativo', M: 'Modificação', V: 'Revisão'};
const PTY = {EP: 'Plano de exploração', DOCD: 'Plano de desenvolvimento (DOCD)', POE: 'Plano de exploração (antigo)', POD: 'Plano de desenvolvimento (antigo)', OTHR: 'Outro'};
const APM = {ABANDON: 'Abandono', COMP: 'Completação', ENHANCE: 'Melhoria de produção', INFORM: 'Informação', OTHER: 'Outra', UTIL: 'Utilidade', WORKOVER: 'Workover'};
const pct = (a, b) => b ? nf(a / b * 100, 0) + '%' : '–';
const mmboe = v => v ? nf(v / 1e6, v >= 1e8 ? 0 : 1) + ' MMboe' : '–';
const FRS = 'https://www.data.bsee.gov/Other/FileRequestSystem/';

/* ---------------------------------------------------------------- campos e reservas */
let kTab, fK = [];
INIT.campos = async () => {
  await load(['meta', 'structs', 'fields', 'prodarea'], $('#k-tab'));
  const F = Object.entries(D.fields).map(([fc, f]) => Object.assign({fc}, f));
  const ob = F.reduce((a, f) => a + f.ob, 0), cb = F.reduce((a, f) => a + f.cb, 0), rb = F.reduce((a, f) => a + f.rb, 0);
  const act = F.filter(f => f.st === 'A');
  const big = F.filter(f => f.rb > 0).sort((a, b) => b.rb - a.rb), top10 = big.slice(0, 10).reduce((a, f) => a + f.rb, 0);
  $('#k-title').textContent = `Dez campos guardam ${pct(top10, rb)} das reservas remanescentes do Golfo`;
  $('#k-kpis').innerHTML = [
    [nf(F.length), `campos no Atlas BOEM de areias (${nf(act.length)} ativos)`],
    [nf(ob / 1e9, 1) + ' bi', 'BOE originalmente recuperáveis'],
    [nf(cb / 1e9, 1) + ' bi', `BOE já produzidos (${pct(cb, ob)})`],
    [nf(rb / 1e9, 2) + ' bi', 'BOE de reservas remanescentes'],
    [nf(F.filter(f => f.st === 'A' && f.ob && f.cb / f.ob >= .9).length), 'campos ativos com 90% ou mais já produzido', 1],
  ].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
  const pa = D.prodarea.pa, years = [...new Set(Object.values(pa).flatMap(o => Object.keys(o)))].sort().filter(y => y < now.getFullYear());
  const areas = Object.keys(pa).sort();
  stackChart($('#k-pa'), years.map(y => ({x: y, v: areas.map(a => (pa[a][y] || [0])[0] / 365)})), ['var(--sl)', 'var(--red)', 'var(--w)'], {tip: r => `${r.x}: ${r.v.map((v, i) => areas[i].replace(' Gulf of Mexico', '') + ' ' + nf(v) + ' b/d').join(' · ')}`});
  $('#k-pa-leg').innerHTML = areas.map((a, i) => `<span><i style="background:${['var(--sl)', 'var(--red)', 'var(--w)'][i]}"></i>${esc({'Central Gulf of Mexico': 'Golfo Central', 'Western Gulf of Mexico': 'Golfo Ocidental', 'Eastern Gulf of Mexico': 'Golfo Oriental'}[a] || a)}</span>`).join('');
  hbars($('#k-rank'), D.prodarea.rank.oil.slice().sort((a, b) => b[1] - a[1]).slice(0, 12).map(r => [r[0], r[1] / 365, `${r[0]}: ${nf(r[1] / 365)} b/d de óleo, ${nf(r[2] / 365 / 1000)} MMcf/d de gás`]), v => nf(v));
  const cols = [
    {k: 'fc', l: 'Campo', f: f => `<b>${esc(f.fc)}</b>`},
    {k: 'nm', l: 'Nome'},
    {k: 'pa', l: 'Área', f: f => esc(PLA[f.pa] || f.pa)},
    {k: 'ty', l: 'Tipo', f: f => esc(FTY[f.ty] || f.ty)},
    {k: 'dy', l: 'Descoberta', n: 1, f: f => f.dy || '–'},
    {k: 'wd', l: 'Lâmina (ft)', n: 1, f: f => nf(f.wd)},
    {k: 'st', l: 'Status', f: f => f.st === 'A' ? 'Ativo' : '<span class="muted">Esgotado</span>'},
    {k: 'ob', l: 'Original', n: 1, f: f => mmboe(f.ob)},
    {k: 'rb', l: 'Remanescente', n: 1, f: f => mmboe(f.rb)},
    {k: 'dep', l: '% produzido', n: 1, v: f => f.ob ? f.cb / f.ob : 0, f: f => pct(f.cb, f.ob)},
    {k: 'drv', l: 'Mecanismo', f: f => esc(DRV[f.drv] || f.drv)},
    {k: 'op', l: 'Operador', v: f => f.op[0] || '', f: f => esc(f.op[0] || '–')},
  ];
  kTab = table($('#k-tab'), $('#k-pg'), cols, [], {sort: 'rb', click: f => { location.hash = 'campo-' + f.fc; }});
  ['#k-q', '#k-st', '#k-pa2', '#k-wd'].forEach(id => $(id).addEventListener('input', () => filterK(F)));
  filterK(F);
  $('#k-csv').onclick = e => copy(csv(['field', 'name', 'planning_area', 'type', 'discovery', 'water_depth_ft', 'status', 'class', 'sands', 'orig_oil_bbl', 'orig_gas_mcf', 'orig_boe', 'cum_oil', 'cum_gas', 'cum_boe', 'res_oil', 'res_gas', 'res_boe', 'porosity', 'perm_md', 'drive', 'operators', 'leases', 'lat', 'lon'], fK.map(f => [f.fc, f.nm, f.pa, f.ty, f.dy, f.wd, f.st, f.cl, f.ns, f.oo, f.og, f.ob, f.co, f.cg, f.cb, f.ro, f.rg, f.rb, f.por, f.perm, f.drv, f.op.join(' / '), f.ls.join(' '), f.lat, f.lon])), e.target);
  const h = location.hash.slice(1); if (h.startsWith('campo-')) openField(h.slice(6));
};
function filterK(F) {
  const q = $('#k-q').value.trim().toUpperCase(), st = $('#k-st').value, pa = $('#k-pa2').value, wd = $('#k-wd').value;
  const [w0, w1] = wd ? wd.split('-').map(Number) : [0, 1e9]; const qq = q.replace(/\s+/g, '');
  fK = F.filter(f => (!st || f.st === st) && (!pa || f.pa === pa) && f.wd >= w0 && f.wd < w1
    && (!q || f.fc === qq || f.nm.toUpperCase().includes(q) || f.op.some(o => o.toUpperCase().includes(q)) || f.ls.includes(q) || f.pl.some(p => p.includes(q))));
  kTab.set(fK);
}
async function openField(fc) {
  const box = $('#k-det'); if (!box) return;
  await load(['fields', 'structs', 'leases'], box);
  const f = D.fields[fc]; if (!f) { box.innerHTML = '<p class="flag">Campo não encontrado no Atlas.</p>'; return; }
  const ls = new Set(f.ls), bk = new Set(f.bk || []), st = S.filter(s => ls.has(s.ls) || s.fld === fc || bk.has(s.ar + ' ' + s.bk));
  const live = f.ls.filter(l => D.leases[l] && LIVE.has(D.leases[l].st));
  box.innerHTML = `<div class="panel" style="margin-top:24px;background:transparent;border-top:2px solid var(--ink);padding-left:0;padding-right:0">
  <h2 style="margin-top:0">${esc(fc)} · ${esc(f.nm || 'sem apelido')} <span class="muted" style="font-size:.6em">${esc(PLA[f.pa] || f.pa)} · descoberto em ${f.dy || '–'}</span></h2>
  <div class="kpis">${[
    [mmboe(f.ob), 'BOE originalmente recuperáveis'], [pct(f.cb, f.ob), `já produzido (${mmboe(f.cb)})`, f.ob && f.cb / f.ob >= .9],
    [mmboe(f.rb), `remanescente: ${nf(f.ro / 1e6, 1)} MMbbl óleo, ${nf(f.rg / 1e6, 0)} Bcf gás`], [nf(f.wd) + ' ft', 'lâmina d’água mediana'],
    [f.por != null ? nf(f.por * 100, 0) + '%' : '–', `porosidade mediana · permeabilidade ${f.perm != null ? nf(f.perm) + ' mD' : '–'}`], [nf(f.ns), 'areias (reservatórios) mapeadas'],
  ].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>
  <div class="g2"><div><dl class="kv">
   <dt>Status</dt><dd>${esc(FST[f.st] || f.st)} · ${esc(FCL[f.cl] || f.cl)}</dd><dt>Hidrocarboneto</dt><dd>${esc(FTY[f.ty] || f.ty)}</dd>
   <dt>Mecanismo de produção</dt><dd>${esc(DRV[f.drv] || f.drv)}</dd><dt>Plays</dt><dd>${esc(f.pl.join(', ') || '–')}</dd><dt>Cronozonas</dt><dd>${esc(f.ch.join(', ') || '–')}</dd>
   <dt>Operadores (mestre de campos)</dt><dd>${esc(f.op.join(' · ') || '–')}</dd><dt>Coordenadas</dt><dd>${f.lat ? nf(f.lat, 4) + ', ' + nf(f.lon, 4) + ` · <a href="#mapa" data-fly="${f.lon},${f.lat}">ver no mapa</a>` : '–'}</dd>
  </dl></div><div><h3 style="margin-top:0">Leases do campo: ${nf(f.ls.length)} (${nf(live.length)} vigentes)</h3><p class="sm">${f.ls.map(l => { const L = D.leases[l]; return `<span title="${esc(L ? LST[L.st] || L.st : 'fora da base filtrada')}" class="${L && LIVE.has(L.st) ? '' : 'muted'}">${esc(l)}</span>`; }).join(' · ')}</p></div></div>
  <h3>Estruturas nos leases do campo: ${nf(st.length)}</h3>
  <div class="scroll"><table><thead><tr><th>Área/bloco</th><th>Estrutura</th><th>Operador</th><th>Tipo</th><th class="n">BOE/d (12m)</th><th class="n">Abandono P70</th></tr></thead><tbody>${st.sort((a, b) => (a.rm ? 1 : 0) - (b.rm ? 1 : 0) || b.p12 - a.p12).slice(0, 80).map(s => `<tr class="clk" onclick="location.hash='ativo-${esc(s.id)}-${esc(s.sn)}'"><td>${esc(s.ar)} ${esc(s.bk)}</td><td>${esc(s.nm)}</td><td>${esc(s.op)}</td><td>${esc(TYPE[s.ty] || s.ty)}</td><td class="n">${s.rm ? '<span class="muted">removida</span>' : nf(s.p12)}</td><td class="n">${s.dc ? usd(s.dc[1]) : '–'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhuma estrutura vinculada.</td></tr>'}</tbody></table></div>
  <p class="cap">Volumes: BOEM, Atlas de areias do Golfo (atualização 2023), reservas provadas e prováveis por areia somadas por campo. % produzido = produção acumulada ÷ volume original recuperável.</p></div>`;
  box.querySelectorAll('[data-fly]').forEach(a => a.onclick = () => store.set('fly', a.dataset.fly.split(',').map(Number)));
  box.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
}

/* ---------------------------------------------------------------- mapa */
INIT.mapa = async () => {
  await load(['meta', 'structs', 'geo', 'fields'], $('#m-msg'));
  $('#m-msg').innerHTML = '';
  const svg = $('#m-svg'), K = Math.cos(27 * Math.PI / 180);
  const X = lon => (lon + 98) * K * 100, Y = lat => (31 - lat) * 100;
  const path = p => { let d = ''; for (let i = 0; i < p.length; i += 2) d += (i ? 'L' : 'M') + X(p[i]).toFixed(1) + ' ' + Y(p[i + 1]).toFixed(1); return d; };
  const G = D.geo;
  const base = `<rect x="-1000" y="-1000" width="5000" height="5000" fill="var(--sea)"/>
   <g id="m-plan">${G.plan.map(l => `<path d="${path(l.p)}" fill="none" stroke="var(--sl)" stroke-width="1.4" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`).join('')}</g>
   <g id="m-prot">${G.prot.map(l => `<path d="${path(l.p)}" fill="none" stroke="#b9c8cf" stroke-width=".6" vector-effect="non-scaling-stroke"><title>${esc(l.l)}</title></path>`).join('')}</g>
   <g id="m-fed"><path d="${G.fed.map(l => path(l.p)).join('')}" fill="none" stroke="var(--ink)" stroke-width="1" vector-effect="non-scaling-stroke"/></g>
   <g id="m-pipe"><path d="${G.pipe.map(l => path(l.p)).join('')}" fill="none" stroke="#7b8d96" stroke-opacity=".55" stroke-width=".6" vector-effect="non-scaling-stroke"/></g>
   <g id="m-fld"></g><g id="m-pts"></g>`;
  svg.innerHTML = base;
  const W0 = X(-81) - X(-98), H0 = Y(23.5) - Y(31);
  let vb = [X(-97.8), Y(30.6), W0 * .95, H0];
  const fly = store.get('fly', null); if (fly) { store.set('fly', null); vb = [X(fly[0]) - 60, Y(fly[1]) - 40, 120, 80]; }
  const inst2 = inst.filter(s => s.lat);
  prepStructs();
  let hl = null; const key = s => s.id + '-' + s.sn;
  const shortName = s => { const m = s.nm.match(/\(([^)]+)\)/); return m ? m[1] : s.ar + ' ' + s.bk + ' ' + s.nm; };
  const F = Object.entries(D.fields).filter(([, f]) => f.lat && f.rb > 0);
  const draw = () => {
    if (!svg.clientWidth) return;
    svg.setAttribute('viewBox', vb.join(' '));
    const sc = vb[2] / svg.clientWidth; // svg units per px
    const show = {p: $('#m-l-pts').checked, f: $('#m-l-fld').checked};
    $('#m-pipe').style.display = $('#m-l-pipe').checked ? '' : 'none';
    $('#m-prot').style.display = $('#m-l-prot').checked ? '' : 'none';
    const mode = $('#m-col').value;
    const col = s => mode === 'idle' ? (isIdle(s) ? 'var(--red)' : 'var(--sl)') : mode === 'inc' ? (s.i5s ? 'var(--s)' : s.i5c ? 'var(--c)' : s.i5 ? 'var(--w)' : '#9aa9b0') : (s.wd >= 1000 ? 'var(--red)' : 'var(--sl)');
    const op = $('#m-op').value;
    const vis = inst2.filter(s => !op || s.op === op);
    const dim = $('#m-dim').checked;
    const circ = (s, hi) => `<circle cx="${X(s.lon).toFixed(1)}" cy="${Y(s.lat).toFixed(1)}" r="${(s.mj ? 3.4 : 2.2) * sc * (hi ? 1.9 : 1)}" fill="${col(s)}" stroke="${hi ? 'var(--ink)' : '#fff'}" stroke-width="${(hi ? 1.8 : .6) * sc}" ${hl && dim && !hi ? 'opacity=".22"' : ''} data-k="${esc(key(s))}" data-tip="${esc(`${s.ar} ${s.bk} ${s.nm} · ${s.op} · ${TYPE[s.ty] || s.ty} · ${nf(s.wd)} ft · ${s.p12 ? nf(s.p12) + ' BOE/d' : 'sem produção 12m'} · ${s.i5} INCs 5a`)}" style="cursor:pointer"/>`;
    const top = hl ? vis.filter(s => hl.has(key(s))) : [], rest = hl ? vis.filter(s => !hl.has(key(s))) : vis;
    const lbl = $('#m-lbl').checked && top.length <= 80 ? top.map(s => `<text x="${(X(s.lon) + 9 * sc).toFixed(1)}" y="${(Y(s.lat) - 7 * sc).toFixed(1)}" style="font-size:${12 * sc}px;font-weight:600;fill:var(--ink);stroke:var(--bg);stroke-width:${3 * sc}px;paint-order:stroke;pointer-events:none">${esc(shortName(s))}</text>`).join('') : '';
    $('#m-pts').innerHTML = (show.p ? rest.map(s => circ(s, 0)).join('') : '') + top.map(s => circ(s, 1)).join('') + lbl;
    const mx = Math.max(...F.map(([, f]) => f.rb));
    $('#m-fld').innerHTML = show.f ? F.map(([fc, f]) => `<circle cx="${X(f.lon).toFixed(1)}" cy="${Y(f.lat).toFixed(1)}" r="${(2 + 16 * Math.sqrt(f.rb / mx)) * sc}" fill="var(--w)" fill-opacity=".35" stroke="#b07d00" stroke-width="${.6 * sc}" data-f="${esc(fc)}" data-tip="${esc(`${fc} ${f.nm} · ${mmboe(f.rb)} remanescentes · ${pct(f.cb, f.ob)} produzido`)}" style="cursor:pointer"/>`).join('') : '';
    $('#m-cnt').textContent = `${nf(vis.length)} estruturas instaladas${op ? ' de ' + op : ''} · ${nf(F.length)} campos com reservas${hl ? ' · ' + nf(top.length) + ' destacada(s) de ' + nf(hl.size) + ' da lista' : ''}`;
    $('#m-leg').innerHTML = (mode === 'idle' ? [['var(--sl)', 'produzindo (12 meses)'], ['var(--red)', 'sem produção em 12 meses']] : mode === 'inc' ? [['var(--s)', 'interdição S em 5 anos'], ['var(--c)', 'interdição C'], ['var(--w)', 'só advertências'], ['#9aa9b0', 'sem INC']] : [['var(--sl)', 'águas rasas (< 1.000 ft)'], ['var(--red)', 'águas profundas']]).map(([c, l]) => `<span><i style="background:${c};border-radius:50%"></i>${l}</span>`).join('') + '<span><i style="background:var(--w);opacity:.5;border-radius:50%"></i>campo (área ∝ reservas)</span>' + (hl ? '<span><i style="background:transparent;border:2px solid var(--ink);border-radius:50%"></i>destacado: ' + esc($('#m-hl').selectedOptions[0].textContent) + '</span>' : '');
  };
  const hlOpts = () => [['', 'Sem destaque'], ...PRESETS.map(p => ['p:' + p.id, p.l]), ...customPre().map(p => ['p:' + p.id, p.l + ' (minha lista)']), ['cur', 'Filtro atual da aba Ativos']];
  $('#m-hl').innerHTML = hlOpts().map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  const setHl = () => {
    const v = $('#m-hl').value; store.set('mhl', v); hl = null;
    if (v) {
      const p = v === 'cur' ? {f: curAtivosFilter(), id: 'cur'} : PRESETS.find(x => x.id === v.slice(2)) || customPre().find(x => x.id === v.slice(2));
      if (p) hl = new Set(inst2.filter(makeMatcher(presetF(p))).map(key));
    }
  };
  const fit = () => {
    if (!hl || !hl.size) return;
    const pts = inst2.filter(s => hl.has(key(s))), xs = pts.map(s => X(s.lon)), ys = pts.map(s => Y(s.lat));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), ar = svg.clientHeight / Math.max(1, svg.clientWidth);
    let w = Math.max((x1 - x0) * 1.3, 40), h = Math.max((y1 - y0) * 1.3, 40 * ar); if (h / w > ar) w = h / ar; else h = w * ar;
    vb = [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]; draw();
  };
  { const sv = store.get('mhl', 'p:todos8'); $('#m-hl').value = sv; if ($('#m-hl').value !== sv) $('#m-hl').value = 'p:todos8'; }
  setHl();
  $('#m-hl').addEventListener('change', () => { setHl(); fit(); if (!hl || !hl.size) draw(); });
  $('#m-fit').onclick = fit;
  const opc = {}; inst.forEach(s => opc[s.op] = (opc[s.op] || 0) + 1);
  $('#m-op').innerHTML += Object.keys(opc).sort().map(o => `<option>${esc(o)}</option>`).join('');
  ['#m-l-pts', '#m-l-fld', '#m-l-pipe', '#m-l-prot', '#m-col', '#m-op', '#m-dim', '#m-lbl'].forEach(id => $(id).addEventListener('input', draw));
  const zoom = (f, cx, cy) => { const nw = Math.max(8, Math.min(W0 * 1.5, vb[2] * f)); const k = nw / vb[2]; vb = [cx - (cx - vb[0]) * k, cy - (cy - vb[1]) * k, nw, vb[3] * k]; draw(); };
  const pt = e => { const r = svg.getBoundingClientRect(); return [vb[0] + (e.clientX - r.left) / r.width * vb[2], vb[1] + (e.clientY - r.top) / r.height * vb[3]]; };
  svg.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = pt(e); zoom(e.deltaY > 0 ? 1.25 : .8, x, y); }, {passive: false});
  let drag = null, moved = 0;
  svg.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY, vb[0], vb[1]]; moved = 0; });
  addEventListener('pointermove', e => { if (!drag) return; const r = svg.getBoundingClientRect(); const dx = (e.clientX - drag[0]) / r.width * vb[2], dy = (e.clientY - drag[1]) / r.height * vb[3]; moved = Math.abs(e.clientX - drag[0]) + Math.abs(e.clientY - drag[1]); vb[0] = drag[2] - dx; vb[1] = drag[3] - dy; svg.setAttribute('viewBox', vb.join(' ')); });
  addEventListener('pointerup', () => { drag = null; });
  svg.addEventListener('click', e => { if (moved > 4) return; const c = e.target.closest('circle'); if (!c) return; if (c.dataset.k) location.hash = 'ativo-' + c.dataset.k; else if (c.dataset.f) location.hash = 'campo-' + c.dataset.f; });
  $('#m-in').onclick = () => zoom(.66, vb[0] + vb[2] / 2, vb[1] + vb[3] / 2);
  $('#m-out').onclick = () => zoom(1.5, vb[0] + vb[2] / 2, vb[1] + vb[3] / 2);
  $('#m-reset').onclick = () => { vb = [X(-97.8), Y(30.6), W0 * .95, H0]; draw(); };
  $('#m-q').addEventListener('change', () => {
    const q = $('#m-q').value.trim().toUpperCase(), qq = q.replace(/\s+/g, '');
    const s = inst2.find(s => (s.ar + s.bk) === qq || s.nm.toUpperCase() === q) || inst2.find(s => s.nm.toUpperCase().includes(q));
    const f = !s && Object.entries(D.fields).find(([fc, f]) => f.lat && (fc === qq || f.nm.toUpperCase().includes(q)));
    const a = !s && !f && G.prot.find(p => p.l === qq);
    let c = s ? [s.lon, s.lat] : f ? [f[1].lon, f[1].lat] : null;
    if (a) { const xs = a.p.filter((_, i) => i % 2 === 0), ys = a.p.filter((_, i) => i % 2); c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }
    if (!c) { $('#m-cnt').textContent = 'Não encontrado: tente uma área/bloco (GC 743), um nome de estrutura, um campo ou uma sigla de área (MC).'; return; }
    const w = a ? 160 : 50; vb = [X(c[0]) - w / 2, Y(c[1]) - w / 3, w, w * 2 / 3]; draw();
  });
  const ro = new ResizeObserver(() => { if (!svg.clientWidth) return; vb[3] = vb[2] * svg.clientHeight / Math.max(1, svg.clientWidth); draw(); }); ro.observe(svg);
};

/* ---------------------------------------------------------------- catálogo do Data Center */
INIT.datacenter = async () => {
  await load(['catalog'], $('#x-list'));
  const C = D.catalog, all = C.flatMap(s => s.g.flatMap(g => g.i));
  const n = k => all.filter(i => i[2] === k).length;
  $('#x-kpis').innerHTML = [[nf(all.length), 'itens publicados no BSEE Data Center (Golfo)'], [nf(n('app')), 'integrados nesta ferramenta'], [nf(n('raw')), 'baixados para a pasta de dados brutos'], [nf(n('web')), 'consultas online, PDFs, documentos escaneados ou versões antigas']].map(k => `<div class="kpi"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
  const ST = {app: ['pK', 'no app'], raw: ['pG', 'baixado'], web: ['pW', 'no site']};
  const render = () => {
    const q = $('#x-q').value.trim().toLowerCase(), f = $('#x-st').value;
    $('#x-list').innerHTML = C.map(s => {
      const gs = s.g.map(g => ({g: g.g, i: g.i.filter(i => (!f || i[2] === f) && (!q || (i[0] + ' ' + i[3]).toLowerCase().includes(q)))})).filter(g => g.i.length);
      if (!gs.length) return '';
      const tot = s.g.reduce((a, g) => a + g.i.length, 0), ap = s.g.reduce((a, g) => a + g.i.filter(i => i[2] === 'app').length, 0);
      return `<details ${q || f ? 'open' : ''}><summary><b>${esc(s.s)}</b> <span class="muted sm">· ${ap} de ${tot} itens no app</span></summary>${gs.map(g => `<h4 style="margin:12px 0 4px">${esc(g.g)}</h4><div class="scroll"><table class="stack"><tbody>${g.i.map(i => `<tr><td data-l="Item"><a href="${esc(i[1])}" target="_blank" rel="noopener">${esc(i[0])}</a></td><td data-l="Status"><span class="pill ${ST[i[2]][0]}">${ST[i[2]][1]}</span></td><td data-l="Onde" class="sm">${esc(i[3])}</td></tr>`).join('')}</tbody></table></div>`).join('')}<p class="sm"><a href="${esc(s.u)}" target="_blank" rel="noopener">Abrir a página da seção no BSEE</a></p></details>`;
    }).join('') || '<p class="muted">Nenhum item.</p>';
  };
  ['#x-q', '#x-st'].forEach(id => $(id).addEventListener('input', render)); render();
};

/* ---------------------------------------------------------------- asset detail: Data Center extras */
const PSK = ['ab', 'aloc', 'at8', 'cond', 'dist', 'drl', 'fired', 'gas', 'flare', 'man24', 'lact', 'inj', 'heli', 'wo', 'water', 'wd', 'tankg', 'sulfur', 'store', 'rigs', 'qtr', 'prodeq', 'prod', 'ptype', 'pgen', 'oil', 'gsm', 'cranes', 'comp', 'comgl', 'beds', 'prover', 'rev'];
const SSK = ['decks', 'slant', 'slots', 'used', 'sat', 'subsea', 'authT', 'authN', 'authS', 'rev'];
function specHTML(s) {
  const P = D.platspec[s.id]; if (!P) return '<p class="muted">Sem cadastro técnico no Platform Masters.</p>';
  const m = {}; (P.m || []).forEach((v, i) => m[PSK[i]] = v);
  const st = {}; ((P.s || {})[s.sn] || []).forEach((v, i) => st[SSK[i]] = v);
  const yn = v => v === 'Y' ? 'sim' : v === 'N' ? 'não' : '–';
  const n0 = v => v === '' || v == null ? '–' : nf(v);
  const PW = {G: 'gás', D: 'diesel', B: 'gás e diesel', O: 'outra', N: 'nenhuma', E: 'elétrica'};
  const QT = {P: 'permanente', T: 'temporário', N: 'sem alojamento', Y: 'sim'};
  const INJ = {G: 'gás', W: 'água', B: 'gás e água', N: 'não'};
  const allS = Object.entries(P.s || {}).sort((a, b) => +a[0] - +b[0]);
  const grp = (t, rows) => `<div><h4 style="margin:0 0 4px">${t}</h4><dl class="kv">${rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl></div>`;
  return `<div class="kpis">${[
    [n0(m.beds), `leitos no alojamento (${esc(QT[m.qtr] || '–')})`], [n0(m.cranes), 'guindastes'], [n0(st.decks), 'conveses desta estrutura'],
    [st.slots ? nf(st.used || 0) + ' / ' + nf(st.slots) : '–', `slots usados / de projeto${st.slant ? ' · ' + nf(st.slant) + ' inclinados' : ''}`, st.slots && st.used >= st.slots],
    [n0(m.dist) + (m.dist !== '' ? ' nm' : ''), 'distância até a costa'], [nf((st.subsea || 0) + (st.sat || 0)), `completações submarinas/satélite processadas (${nf(st.subsea || 0)} submarinas, ${nf(st.sat || 0)} satélite)`],
  ].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>
  <div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))">
   ${grp('Processo e utilidades', [['Equipamento de produção', yn(m.prodeq)], ['Compressores', yn(m.comp)], ['Vasos aquecidos a chama', yn(m.fired)], ['Geração de energia', yn(m.pgen) + (PW[m.ptype] ? ' · ' + PW[m.ptype] : '')], ['Tanques de armazenagem', yn(m.store)], ['Injeção', esc(INJ[m.inj] || '–')], ['Commingling de leases', yn(m.comgl)]])}
   ${grp('Medição e transferência', [['LACT (custódia de óleo)', yn(m.lact)], ['Medidor de venda de gás', yn(m.gsm)], ['Medidor de alocação', yn(m.aloc)], ['Aferidor de medidores (prover)', yn(m.prover)], ['Medição por tanque', yn(m.tankg)]])}
   ${grp('Operação no registro', [['Produz óleo', yn(m.oil)], ['Produz gás', yn(m.gas)], ['Produz condensado', yn(m.cond)], ['Produz água', yn(m.water)], ['Queima em flare', yn(m.flare)], ['Perfurando', yn(m.drl)], ['Em workover', yn(m.wo)], ['Sondas na locação', n0(m.rigs)], ['Tripulada 24h', yn(m.man24)], ['Atendida 8h/dia', yn(m.at8)], ['Heliponto', yn(m.heli)], ['Remoção programada', yn(m.ab)]])}
   ${grp('Autorização da estrutura', [['Tipo', esc(st.authT || '–')], ['Número', esc(st.authN || '–')], ['Situação', esc(st.authS || '–')], ['Lâmina (cadastro)', n0(m.wd) + ' ft']])}
  </div>
  ${allS.length > 1 ? `<details><summary>Estruturas do complexo ${esc(s.id)}: ${allS.length}</summary><div class="scroll"><table><thead><tr><th>Nº</th><th class="n">Conveses</th><th class="n">Slots</th><th class="n">Usados</th><th class="n">Submarinas</th><th>Autorização</th></tr></thead><tbody>${allS.map(([sn, r]) => { const x = {}; r.forEach((v, i) => x[SSK[i]] = v); const o = S.find(y => y.id === s.id && y.sn === sn); return `<tr><td>${o ? `<a href="#ativo-${esc(s.id)}-${esc(sn)}">${esc(o.nm)}</a>` : esc(sn)}${o && o.rm ? ' <span class="muted sm">(removida)</span>' : ''}</td><td class="n">${n0(x.decks)}</td><td class="n">${n0(x.slots)}</td><td class="n">${n0(x.used)}</td><td class="n">${n0(x.subsea)}</td><td>${esc([x.authT, x.authN].filter(Boolean).join(' '))}</td></tr>`; }).join('')}</tbody></table></div></details>` : ''}
  <p class="cap">Fonte: BSEE Platform Masters e Platform Structures. Os indicadores de operação refletem a situação na última revisão do cadastro (complexo: ${dt(m.rev)}; estrutura: ${dt(st.rev)}). Capacidades de processamento, pesos e projeto estrutural não são públicos: pedir no data room.</p>`;
}
let FIDX = null;
function fieldOf(s) {
  if (D.fields[s.fld]) return s.fld;
  if (!FIDX) { FIDX = {}; Object.entries(D.fields).forEach(([fc, f]) => { f.ls.forEach(l => FIDX['L' + l] = FIDX['L' + l] || fc); (f.bk || []).forEach(b => FIDX['B' + b] = FIDX['B' + b] || fc); }); }
  const hit = FIDX['L' + s.ls] || FIDX['B' + s.ar + ' ' + s.bk]; if (hit || !s.lat) return hit || null;
  let best = null, bd = .015; // ~12 km: nearest field centroid (hosts on RUE or unassigned blocks)
  Object.entries(D.fields).forEach(([fc, f]) => { if (!f.lat) return; const d = (f.lat - s.lat) ** 2 + ((f.lon - s.lon) * .89) ** 2; if (d < bd) { bd = d; best = fc; } });
  if (best) s._near = 1; return best;
}
async function assetExtra(s) {
  const box = $('#d-extra'); if (!box) return;
  await load(['lease2', 'fields', 'platappr', 'apprv', 'platspec'], box);
  const fc = fieldOf(s), E = D.lease2[s.ls] || {}, f = D.fields[fc];
  const ac = D.apprv.c[s.id] || [0], al = (D.apprv.l[s.ls] || [0]);
  const appr = [...ac.slice(1), ...al.slice(1).filter(r => !ac.slice(1).some(x => x[0] === r[0] && x[3] === r[3]))].sort((a, b) => b[0] - a[0]);
  const pap = D.platappr.filter(p => (s.ls && p[3] === s.ls) || (p[4] === s.ar && p[5] === s.bk));
  const flags = [];
  if (f && f.ob && f.cb / f.ob >= .9) flags.push([`Campo ${esc(fc)} com ${pct(f.cb, f.ob)} do volume recuperável já produzido: horizonte de reservas curto frente ao custo de abandono.`, '']);
  const ext = appr.filter(r => r[0] >= TODAY - 20000);
  if (ext.length >= 5) flags.push([`${ext.length} pedidos de desvio, conformidade alternativa ou prorrogação aprovados em 24 meses; verificar se refletem atraso de testes de segurança (250.880, 250.520).`, 'am']);
  const lastPlan = (E.plans || [])[0]; if (lastPlan && lastPlan[2] < TODAY - 100000 && !s.rm) flags.push([`Último plano EP/DOCD no lease recebido em ${dt(lastPlan[2])}: novos poços ou instalações exigirão plano revisado e análise NEPA.`, 'am']);
  const sale = E.sale;
  const apmY = E.apm ? Object.entries(E.apm.y) : [];
  const warY = E.war ? Object.entries(E.war.y) : [];
  const docs = E.scan || {};
  box.innerHTML = `
  <h3>Especificações técnicas da plataforma</h3>${specHTML(s)}
  ${flags.length ? `<h3>Sinais adicionais (BSEE Data Center)</h3>${flags.map(x => `<div class="flag ${x[1]}">${x[0]}</div>`).join('')}` : ''}
  <h3>Campo e reservas ${f ? `<a class="sm" href="#campo-${esc(fc)}" style="font-weight:400">abrir campo ${esc(fc)}</a>` : ''}</h3>
  ${f ? `<div class="kpis">${[
    [mmboe(f.ob), `${esc(fc)} ${esc(f.nm)}${s._near ? ' (campo mais próximo da estrutura)' : ''} · BOE originalmente recuperáveis`], [pct(f.cb, f.ob), 'do volume já produzido', f.cb / f.ob >= .9],
    [mmboe(f.rb), 'reservas remanescentes do campo'], [esc(DRV[f.drv] || f.drv || '–'), `mecanismo · descoberto em ${f.dy || '–'} · ${esc(FST[f.st] || f.st)}`],
  ].map(k => `<div class="kpi ${k[2] ? 'alert' : ''}"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>` : `<p class="muted">Campo ${esc(s.fld || '–')} sem registro no Atlas de areias${s.fld === 'WILD' ? ' (bloco classificado como wildcat, sem campo designado)' : ''}.</p>`}
  <div class="g2">
   <div><h3>Registro do lease ${esc(s.ls)} (Serial Register)</h3>${sale ? `<dl class="kv"><dt>Leilão</dt><dd>Sale ${esc(sale[1])} · ${dt(sale[0])}</dd><dt>Bônus de assinatura</dt><dd>${usd(sale[3])}</dd><dt>Royalty</dt><dd>${nf(sale[2] > 1 ? sale[2] : sale[2] * 100, 2)}%</dd><dt>Área</dt><dd>${nf(sale[4], 0)} acres · aluguel US$ ${nf(sale[5], 2)}/acre</dd><dt>Região</dt><dd>${esc(sale[6])}</dd></dl>` : '<p class="muted">Sem registro no Serial Register. O número pode ser de uma servidão de uso (RUE) que hospeda a plataforma, não de um lease de produção; nesse caso consulte os leases do campo.</p>'}
   ${(E.rmk || []).length ? `<ul class="sm">${E.rmk.map(r => `<li>${dt(r[0])}: ${esc(r[1])}</li>`).join('')}</ul>` : ''}</div>
   <div><h3>Atividade de poços no lease</h3>
    <div class="kpis" style="grid-template-columns:repeat(2,1fr)">${[
      [nf(E.apm ? E.apm.n : 0), 'licenças de modificação (APM) desde 2005'], [nf(E.apd ? E.apd[0] : 0), `licenças de perfuração (APD)${E.apd ? ' · última ' + dt(E.apd[1]) : ''}`],
      [nf(E.eor ? E.eor[0] : 0), `relatórios de fim de operação${E.eor ? ' · último ' + dt(E.eor[1]) : ''}`], [nf(warY.reduce((a, [, v]) => a + v, 0)), `relatórios semanais de sonda (WAR)${E.war && E.war.last[0] ? ' · último ' + dt(E.war.last[0]) + ' · ' + esc(E.war.last[1]) : ''}`],
    ].map(k => `<div class="kpi"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>
    ${apmY.length ? `<div class="fig sm" id="d-apm"><svg></svg></div><p class="cap">Licenças APM por ano e tipo de operação (eWell). Abandonos em vermelho.</p>` : ''}</div>
  </div>
  ${E.apm ? `<details><summary>Últimas licenças de modificação (APM)</summary><div class="scroll"><table><thead><tr><th class="n">Data</th><th>API</th><th>Poço</th><th>Operação</th><th>Suboperações</th><th>Empresa</th></tr></thead><tbody>${E.apm.last.map(r => `<tr><td class="n">${dt(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(APM[r[3]] || r[3])}</td><td class="sm">${esc(r[4])}</td><td>${esc(r[5])}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
  <details ${(E.plans || []).length ? '' : ''}><summary>Planos de exploração e desenvolvimento (BOEM): ${nf((E.plans || []).length)}</summary><div class="scroll"><table><thead><tr><th>Controle</th><th>Tipo</th><th class="n">Recebido</th><th>Empresa</th><th>Decisão</th><th class="n">Data</th><th>NEPA</th></tr></thead><tbody>${(E.plans || []).map(p => `<tr><td>${esc(p[0])}</td><td>${esc(PTY[p[1]] || p[1])}</td><td class="n">${dt(p[2])}</td><td>${esc(p[3])}</td><td>${esc(PFA[p[4]] || p[4] || 'pendente')}</td><td class="n">${dt(p[5])}</td><td title="CER/CERA: exclusão categórica; SEA: avaliação ambiental específica">${esc(p[6] || '–')}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhum plano vinculado.</td></tr>'}</tbody></table></div></details>
  <details ${appr.length ? 'open' : ''}><summary>Aprovações de conformidade alternativa, desvios e prorrogações: ${nf(Math.max(ac[0], 0) + Math.max(al[0], 0))} (complexo + lease)</summary><div class="scroll"><table><thead><tr><th class="n">Data</th><th>Tipo</th><th>Regulamento</th><th>Descrição</th><th>Empresa</th></tr></thead><tbody>${appr.slice(0, 30).map(r => `<tr><td class="n">${dt(r[0])}</td><td>${esc(r[1])}</td><td>${cfrLink(r[2].replace('30 CFR ', ''))}</td><td class="sm">${esc(r[3])}</td><td>${esc(r[4])}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhuma.</td></tr>'}</tbody></table></div></details>
  <details><summary>Pressões de fundo (BHPS): ${nf(E.bhpn || 0)} estações medidas; último levantamento por reservatório, na estação mais profunda</summary><div class="scroll"><table><thead><tr><th class="n">Data</th><th>Reservatório</th><th>API</th><th class="n">Pressão (psi)</th><th class="n">Prof. TVD (ft)</th><th class="n">Temp. (°F)</th><th class="n">Estações (histórico)</th></tr></thead><tbody>${(E.bhp || []).map(b => `<tr><td class="n">${dt(b[0])}</td><td>${esc(b[1])}</td><td>${esc(b[2])}</td><td class="n">${nf(b[3])}</td><td class="n">${nf(b[4])}</td><td class="n">${b[5] && b[5] < 999 ? nf(b[5]) : '–'}</td><td class="n">${nf(b[7])}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Sem levantamentos.</td></tr>'}</tbody></table></div></details>
  <details><summary>Pedidos e aprovações de plataforma no lease/bloco: ${nf(pap.length)}</summary><div class="scroll"><table><thead><tr><th class="n">Pedido</th><th>Nº</th><th>Empresa</th><th>Estrutura</th><th class="n">Lâmina (ft)</th><th class="n">Aprovação</th></tr></thead><tbody>${pap.sort((a, b) => b[0] - a[0]).map(p => `<tr><td class="n">${dt(p[0])}</td><td>${esc(p[1])}</td><td>${esc(p[2])}</td><td>${esc(p[6])}</td><td class="n">${nf(p[7])}</td><td class="n">${dt(p[8])}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhum.</td></tr>'}</tbody></table></div></details>
  <details><summary>Documentos públicos do lease: ${nf(Object.values(docs).reduce((a, v) => a + v, 0) + (E.pal || 0) + (E.dsv || 0))} itens</summary><div class="scroll"><table><tbody>${[
    ['Arquivos de poços (escaneados)', docs.well, FRS + 'ScanWellFiles.aspx'], ['Planos (escaneados)', docs.plan, FRS + 'ScanPlans.aspx'], ['Documentos do lease (cessões, garantias)', docs.lease, FRS + 'ScanActiveLeases.aspx'],
    ['Suspensões de produção/operação (SOP/SOO)', docs.sop, FRS + 'ScanSOPSOO.aspx'], ['Testes de potencial de poço', docs.wpt, FRS + 'ScanWPTReports.aspx'],
    ['Relatórios paleontológicos liberados', E.pal, 'https://www.data.bsee.gov/Main/Paleo.aspx'], ['Poços com levantamento direcional', E.dsv, 'https://www.data.bsee.gov/Main/DirectionalSurvey.aspx'],
  ].map(r => `<tr><td>${esc(r[0])}</td><td class="n">${nf(r[1] || 0)}</td><td><a href="${r[2]}" target="_blank" rel="noopener">consultar no BSEE</a></td></tr>`).join('')}</tbody></table></div><p class="cap">Os documentos são consultados pelo número do lease ${esc(s.ls)} no File Request System do BSEE.</p></details>`;
  if (apmY.length) {
    const ks = ['ABANDON', 'WORKOVER', 'COMP', 'ENHANCE'], y0 = Math.min(...apmY.map(([y]) => +y)), rows = [];
    for (let y = y0; y <= now.getFullYear(); y++) { const c = E.apm.y[y] || {}; const o = Object.entries(c).filter(([k]) => !ks.includes(k)).reduce((a, [, v]) => a + v, 0); rows.push({x: String(y), v: [c.ABANDON || 0, (c.WORKOVER || 0) + (c.COMP || 0) + (c.ENHANCE || 0), o], c}); }
    stackChart(box.querySelector('#d-apm'), rows, ['var(--red)', 'var(--sl)', '#9aa9b0'], {tip: r => `${r.x}: ` + (Object.entries(r.c).map(([k, v]) => (APM[k] || k) + ' ' + v).join(', ') || 'nenhuma')});
  }
}

/* ---------------------------------------------------------------- boot */
load(['meta', 'structs'], null).then(() => { prep(); route(); }).catch(e => { $('#lede').textContent = 'Não foi possível carregar os dados (' + e.message + '). Abra a pasta app/ com os arquivos data/*.js ao lado.'; });
}
