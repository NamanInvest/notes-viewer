/* ICICI Live Book: the firm's ICICI direct-equity portfolio as one live working book.
   Data comes from the book's own server (engine/server.py): positions, prices, company figures, news, results dates,
   and your calls (data/book.json). Live prices every minute while NSE is open. Saving needs no button.
   The "Screen" is a rule-based check on reported figures and prices; your "Call" (HOLD or EXIT) is the decision. */
(function(){
"use strict";
/* Cloud copy: when the login has expired the server answers 401; go back to the sign-in page. */
(function(f){ window.fetch = function(){ return f.apply(this, arguments).then(function(r){ if(r.status===401) location.href='/login'; return r; }); }; })(window.fetch);
var IN0 = new Intl.NumberFormat('en-IN', {maximumFractionDigits:0});
var IN2 = new Intl.NumberFormat('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2});
var CALLS = ['Hold','Exit'];                         // two calls only: HOLD (blue) or EXIT (red)
var CALLCLS = {Hold:'new', Exit:'exit'};
function callPill(c){ return c ? '<span class="pill call '+(CALLCLS[c]||'q')+'">'+esc(String(c).toUpperCase())+'</span>' : ''; }
/* Big news: material developments in the companies' exchange filings (last 3 days), labelled by kind. */
var BIGKIND = [
  ['Deal', /open offer|acqui|takeover|merger|amalgamat|demerg|scheme of arrangement|stake (sale|purchase|in)|divest|slump sale|joint venture|\bJV\b/i],
  ['Management', /resign|steps? down|appoint\w* .{0,30}(ceo|cfo|md|managing director|chairman|whole[- ]time director)|\b(ceo|cfo|managing director|chairman)\b.{0,30}(exit|depart|quit|leave|success)|passes away|passed away|demise/i],
  ['Order', /\border(s)? (win|worth|of|from|received)|bags? .{0,25}order|wins? .{0,25}(order|contract)|letter of award|\bLoA\b|contract (worth|from|win)|receives? .{0,20}order/i],
  ['Results', /\bQ[1-4]\s?(FY)?\d{2}\b.{0,20}results|quarterly results|financial results|profit (jumps|surges|falls|drops|rises|up|down)|revenue (surges|jumps|falls|up|down)/i],
  ['Fund-raise', /\bQIP\b|preferential (issue|allot)|rights issue|fund ?rais|raises? ₹|raises? rs|\bNCD\b|allots? .{0,40}(TPG|investor|warrant)|investment of|tranche/i],
  ['Regulator', /USFDA|US FDA|warning letter|import alert|form 483|observations|\bEIR\b|SEBI (order|notice|penalty)|show[- ]cause|penalt|tax demand|GST (notice|demand)|raid|search operation|NCLT|insolvency|default|credit rating|\b(CRISIL|ICRA|CARE|India Ratings)\b/i],
  ['Corporate action', /buyback|bonus (issue|shares)|stock split|share split|\d:\d (split|bonus)|special dividend/i],
  ['Expansion', /new (plant|facility|unit)|capacity (expansion|addition)|commission(s|ed|ing)|capex|subsidy|incentive|greenfield|brownfield|MoU|tie[- ]up|partnership|launch(es)? .{0,20}(plant|facility)|revenue target|guidance/i],
  ['Hazard', /fire at|fire breaks|explosion|accident|shut ?down|strike at|lockout|flood/i]];
var BIGNOISE = /(upgraded|downgraded) to (buy|sell|hold|strong)|technical|momentum|stock analysis|share price target|price target|insider ownership|options chain|company profile|income statement|latest stock news|52[- ]week|all-time high|RSI|marubozu|top traded|shareholder reminder|physical securities|website|analyst meet|investor meet|stocks? showing|time to buy|should you buy/i;
function bigKind(s){ if(!s || BIGNOISE.test(s)) return null; for(var i=0;i<BIGKIND.length;i++) if(BIGKIND[i][1].test(s)) return BIGKIND[i][0]; return null; }
var MATERIAL = {test: function(s){ return !!bigKind(s); }};
function bigNews(code, F, N, t){
  var out = [], seen = {};
  ((F[code]||{}).filings||[]).forEach(function(n){ var s = (n.summary||'')+' '+(n.title||''), k;
    if(n.date && days(t, n.date)<=3 && !ROUTINE.test((n.title||'')+' '+(n.summary||'')) && (k = bigKind(s))) out.push({kind:k, text:(n.summary||n.title).replace(/''/g, "'"), url:n.url, src:'Exchange filing', date:n.date}); });
  // Press headlines are NOT used here: news sites re-post old stories and Google News then dates them today. Exchange filings carry
  // the company's own filing date, and SEBI's disclosure rule (LODR Reg. 30) makes companies file material events within a day.
  out = out.filter(function(x){ var key = x.kind+'|'+x.date; if(seen[key]) return false; seen[key] = 1; return true; });   // one per kind per day: the same story from many outlets
  var RANK = ['Hazard','Management','Regulator','Deal','Order','Fund-raise','Results','Corporate action','Expansion'];
  return out.sort(function(a, b){ return (a.date<b.date ? 1 : a.date>b.date ? -1 : 0) || (RANK.indexOf(a.kind) - RANK.indexOf(b.kind))
    || ((a.src==='Exchange filing' ? 0 : 1) - (b.src==='Exchange filing' ? 0 : 1)); }); }   // newest first; same day: the weightier kind, then the company's own filing
/* Stale headlines: some sites re-post old stories, and Google News then shows them with today's date. A headline is treated as
   old when its own words say so: (1) it names a day and month more than a month in the past ("sets Sept 1 as effective date"
   read in December); or (2) it reports a quarter whose results season is over (Q4 results read in December). Exchange filings
   are not checked: they carry the company's own date. */
var MONTHS = {jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, sept:8, oct:9, nov:10, dec:11};
var MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
var DATE_DM = new RegExp('\\b(\\d{1,2})(?!\\s*%)(?:st|nd|rd|th)?\\s+'+MON+'\\.?(?:,?\\s+(20\\d\\d))?\\b', 'gi');
var DATE_MD = new RegExp('\\b'+MON+'\\.?\\s+(\\d{1,2})(?![\\d%])(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d\\d))?', 'gi');
function monIdx(s){ s = s.toLowerCase(); return MONTHS[s.slice(0,4)==='sept' ? 'sept' : s.slice(0,3)]; }
function staleHead(title, today){
  if(!title) return false;
  var now = new Date(today+'T00:00:00'), DAY = 86400000, old = false;
  function check(d, m, y){ d = +d; if(!(d>=1 && d<=31) || m==null) return;
    var c = new Date(y ? +y : now.getFullYear(), m, d);
    if(!y){ [-1, 1].forEach(function(k){ var a = new Date(now.getFullYear()+k, m, d); if(Math.abs(a - now) < Math.abs(c - now)) c = a; }); }   // no year: the nearest one ("Jan 20" read in December is next month)
    if(now - c > 31*DAY) old = true; }
  var x; DATE_DM.lastIndex = 0; while((x = DATE_DM.exec(title))) check(x[1], monIdx(x[2]), x[3]);
  DATE_MD.lastIndex = 0; while((x = DATE_MD.exec(title))) check(x[2], monIdx(x[1]), x[3]);
  if(old) return true;
  // Indian financial year: Q1 ends 30 Jun, Q2 30 Sep, Q3 31 Dec (all in the year before FY end), Q4 31 Mar of the FY year
  var q = /\bQ([1-4])\s*(?:FY\s*'?(\d{2}|\d{4}))?\b/i.exec(title); if(!q) return false;
  var n = +q[1], END = [null, [5,30], [8,30], [11,31], [2,31]];
  function qEnd(fy){ return new Date(n===4 ? fy : fy-1, END[n][0], END[n][1]); }
  var e;
  if(q[2]){ var fy = +q[2]; e = qEnd(fy < 100 ? 2000+fy : fy); }
  else { var fy0 = now.getMonth()>=3 ? now.getFullYear()+1 : now.getFullYear();     // the FY we are in
    var cands = [fy0-1, fy0, fy0+1].map(qEnd), past = cands.filter(function(d){ return d<=now; }).pop(), next = cands.filter(function(d){ return d>now; })[0];
    e = next && next - now <= 45*DAY ? next : past; }                                 // a quarter ending within 45 days is "upcoming", else the last one
  return !!e && now - e > 100*DAY;                                                    // results come within ~60 days; 100 allows late reporters
}
var ROUTINE =/newspaper|loss of|duplicate certificate|trading window|investor meet|analyst.*meet|compliance|certificate|reg\. ?74|closure of trading|esop|esps|iepf|124\s?\(6\)|corrigendum|demateriali|scrutinizer|voting result|con\. call|general updates|submi\w*.{0,60}transcript|released transcript|audio record|registered office|find attached/i;

/* ---------- helpers ---------- */
function esc(s){ return s==null ? '' : String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function num(v){ return typeof v==='number' && isFinite(v); }
function L(v){ return num(v) ? IN2.format(v/1e5) : '—'; }
function px(v){ return num(v) ? IN2.format(v) : '—'; }
function pc(v, d){ return num(v) ? (v*100).toFixed(d==null?1:d)+'%' : '—'; }
function spc(v, d){ if(!num(v)) return '<span class="dim">—</span>'; var c = v>0?'up':v<0?'down':'dim';
  return '<span class="'+c+'">'+(v>0?'+':'')+(v*100).toFixed(d==null?1:d)+'%</span>'; }
function sL(v){ if(!num(v)) return '<span class="dim">—</span>'; var c = v>0?'up':v<0?'down':'dim';
  return '<span class="'+c+'">'+(v>0?'+':v<0?'−':'')+IN2.format(Math.abs(v)/1e5)+'</span>'; }
function sLtxt(v){ return num(v) ? (v>=0?'+':'−')+'₹'+L(Math.abs(v))+' L' : '—'; }
function istNow(){ return new Date(Date.now() + 330*60000); }
function todayISO(){ return istNow().toISOString().slice(0,10); }
function days(a, b){ return Math.round((new Date(a) - new Date(b))/86400000); }
function dshort(iso){ if(!iso) return '—'; var d = new Date(String(iso).slice(0,10)+'T00:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-GB', {day:'2-digit', month:'short'}); }
function dlong(iso){ if(!iso) return '—'; var d = new Date(String(iso).slice(0,10)+'T00:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric'}); }
function marketOpen(){ var n = istNow(), wd = n.getUTCDay(), m = n.getUTCHours()*60 + n.getUTCMinutes(); return wd>=1 && wd<=5 && m>=555 && m<=935; }
function lsGet(k, d){ try{ var v = localStorage.getItem(k); return v==null ? d : JSON.parse(v); }catch(_){ return d; } }
function lsSet(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(_){} }
function $(id){ return document.getElementById(id); }
/* Outline icons (Lucide shapes), decorative: every button that carries one also has a visible label or an aria-label. */
var ICONS = {refresh:'<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>', download:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  theme:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>', close:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'};
function icon(n){ return '<svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICONS[n]+'</svg>'; }
function nameBtn(code, name){ return '<button class="lnk strong" data-open="'+esc(code)+'">'+esc(name)+'</button>'; }

/* ---------- state ---------- */
/* Section links: a jump lands just below the sticky header (taller on phones), and the section in view is marked. */
(function(){
  var top = document.querySelector('.top'), nav = document.querySelector('.jump'); if(!top || !nav) return;
  function pad(){ document.documentElement.style.scrollPaddingTop = (top.offsetHeight + 10) + 'px'; }
  function mark(){
    var links = nav.querySelectorAll('a'), y = top.offsetHeight + 24, cur = null;
    links.forEach(function(a){ var s = document.querySelector(a.getAttribute('href')); if(s && s.getBoundingClientRect().top <= y) cur = a; });
    links.forEach(function(a){ var on = a === cur; if(a.classList.contains('on') !== on){ a.classList.toggle('on', on); if(on && nav.scrollWidth > nav.clientWidth) nav.scrollTo({left: a.offsetLeft - 24, behavior: 'smooth'}); } });
  }
  var t = null; function soon(){ if(!t) t = requestAnimationFrame(function(){ t = null; mark(); }); }
  window.addEventListener('resize', function(){ pad(); soon(); }); window.addEventListener('scroll', soon, {passive: true});
  if(window.ResizeObserver) new ResizeObserver(pad).observe(top);
  pad();
})();
var SNAP = window.ICLB_SNAPSHOT || null;   /* set only on the read-only phone copy (engine/publish.py) */
var D = {}, book = null, live = {}, liveAt = null, liveErr = null, stampNow = null, rf = null;
var saveState = 'saved', saveTimer = null, openCode = null, lastFocus = null;
var ui = lsGet('iclb.ui.v1', null) || {sort:'w', dir:-1, call:'all', sector:'all', q:'', hide:[]};
var app = $('app');

function norm(x){ x = x && typeof x==='object' ? JSON.parse(JSON.stringify(x)) : {};
  x.version = 1; x.stocks = x.stocks || {}; x.watch = Array.isArray(x.watch) ? x.watch : []; x.trades = Array.isArray(x.trades) ? x.trades : [];
  x.settings = x.settings || {}; return x; }
function rec(code){ return book.stocks[code] || (book.stocks[code] = {}); }

/* ---------- positions: the imported holding plus every trade recorded in the book (average-cost method) ---------- */
function positions(){
  var P = {}, base = (D.positions||{}).stocks || [];
  base.forEach(function(s){ P[s.code] = {code:s.code, name:s.name, sector:s.sector, biz:s.business, qty:s.qty, cost:s.cost, realised:0, note:s.note||'', since:null}; });
  book.trades.slice().sort(function(a, b){ return a.d<b.d ? -1 : a.d>b.d ? 1 : 0; }).forEach(function(t){
    var p = P[t.code] || (P[t.code] = {code:t.code, name:t.name||t.code, sector:t.sector||'Other', biz:'', qty:0, cost:0, realised:0, note:'', since:t.d});
    var q = +t.qty, pr = +t.price, ch = +(t.charges||0);
    if(t.side==='Buy'){ p.qty += q; p.cost += q*pr + ch; }
    else { var avg = p.qty ? p.cost/p.qty : 0, sq = Math.min(q, p.qty); p.realised += sq*(pr-avg) - ch; p.cost -= avg*sq; p.qty -= sq; if(p.qty<=0){ p.qty = 0; p.cost = 0; }
      p.sQ = (p.sQ||0) + sq; p.sV = (p.sV||0) + sq*pr; p.sC = (p.sC||0) + avg*sq; p.sCh = (p.sCh||0) + ch; p.sD = t.d; }   // for History
  });
  return P;
}
function others(){ return (D.positions||{}).others || []; }

/* ---------- prices ---------- */
var M = function(){ return (D.market||{}).stocks || {}; };
function price(code, fallback){ var q = live[code]; if(q && num(q.price)) return q.price;
  var m = M()[code]; if(m && num(m.last)) return m.last; return fallback; }
function priceSrc(code){ return live[code] && num(live[code].price) ? 'live' : (M()[code] && num(M()[code].last)) ? 'close' : 'statement'; }

function rows(){
  var P = positions(), F = (D.fundamentals||{}).stocks || {}, CAL = (D.calendar||{}).stocks || {}, base = {};
  ((D.positions||{}).stocks||[]).forEach(function(s){ base[s.code] = s; });
  var oth = 0; others().forEach(function(o){ oth += o.qty * (price(o.code, o.statementPrice)||0); });
  var list = Object.keys(P).map(function(k){ return P[k]; }).filter(function(p){ return p.qty>0; });
  var eqv = 0; list.forEach(function(p){ p.p = price(p.code, (base[p.code]||{}).statementPrice); p.val = p.qty*(p.p||0); eqv += p.val; });
  var icici = eqv + oth;
  var out = list.map(function(p){
    var m = M()[p.code]||{}, f = F[p.code]||{}, r = book.stocks[p.code]||{}, q = live[p.code];
    var o = {code:p.code, name:p.name, sector:p.sector||'Other', biz:p.biz||f.about||'', qty:p.qty, p:p.p, src:priceSrc(p.code),
      chg: q && num(q.chg) ? q.chg : null, avg: p.qty ? p.cost/p.qty : null, cost:p.cost, val:p.val, realised:p.realised,
      gl: p.cost ? p.val-p.cost : null, glp: p.cost ? p.val/p.cost-1 : null, w: icici ? p.val/icici : null, we: eqv ? p.val/eqv : null,
      r1m:m.r1m, r3m:m.r3m, r1y:m.r1y, vs200:m.vs200, vs50:m.vs50, rsi:m.rsi, // 52-week range from the (split/demerger-adjusted) history, widened by today's price; Yahoo's live range is not adjusted
      hi: num(m.hi52) ? Math.max(m.hi52, p.p||0) : (q&&q.hi52), lo: num(m.lo52) ? Math.min(m.lo52, p.p||Infinity) : (q&&q.lo52),
      pe:f.pe, roce:f.roce, pg:f.profitGrowthTTM, qp:f.qProfitYoY, mcap:f.mcap, res:(CAL[p.code]||{}).date,
      call:r.call||'', conv:r.conv||null, stop:num(r.stop)?r.stop:null, target:num(r.target)?r.target:null,
      reviewBy:r.reviewBy||null, reviewed:r.reviewed||null, note:p.note, pledge:((D.pledges||{}).stocks||{})[p.code]||null};
    o.dayPL = num(o.chg) ? o.val - o.val/(1+o.chg) : null;
    o.sc = scorecard(o, f, o.pledge); o.score = o.sc.total;
    o.ol = outlook(r.outlook, f); o.plan = o.ol ? o.ol.plan : '';
    return o; });
  return {rows:out, icici:icici, eq:eqv, oth:oth, P:P};
}

/* ---------- the scorecard (0-100): six pillars on reported numbers ---------- */
// Each input earns points on fixed bands. A missing input is left out of its pillar and the pillar's other inputs are scaled up;
// a pillar with no inputs at all is left out of the total. Below 60% data coverage the stock gets no grade.
var LENDERS = {JMFINANCIL:1};   // lenders: ROE instead of ROCE; debt/equity and cash conversion mean little for a lender, so that pillar is left out
var PILLARS = [
  {k:'q', l:'Quality', w:20, t:'Is it a good business? Return on capital, and whether margins are holding.'},
  {k:'g', l:'Growth', w:20, t:'Has it grown? Profit and sales over 3 years and the last 12 months.'},
  {k:'b', l:'Balance sheet & cash', w:20, t:'Is it safe, and is profit real cash? Debt/equity, and operating cash flow against profit.'},
  {k:'r', l:'Latest quarter', w:10, t:'Is it still delivering? Last quarter\'s sales and profit against the same quarter a year earlier.'},
  {k:'v', l:'Valuation', w:15, t:'Is the price fair for the growth? P/E against 3-year profit growth (PEG), and P/E itself.'},
  {k:'p', l:'Promoters', w:15, t:'Are the owners committed? Promoter holding, its change over a year, and pledged shares.'}];
var GRADES = [[80,'A','Strong','add'],[65,'B','Good','add'],[50,'C','Average','q'],[35,'D','Weak','warn'],[0,'E','Poor','exit']];
function band(v, steps){ for(var i=0;i<steps.length;i++){ if(v>=steps[i][0]) return steps[i][1]; } return 0; }
function bandLo(v, steps){ for(var i=0;i<steps.length;i++){ if(v<=steps[i][0]) return steps[i][1]; } return 0; }
function scorecard(o, f, pl){
  f = f || {}; var lender = !!(LENDERS[o.code] || f.isFinancial), loss = num(f.netProfitTTM) && f.netProfitTTM<0;
  var I = {q:[], g:[], b:[], r:[], v:[], p:[]}, flags = [];
  var add = function(k, l, v, max, pts, rule){ I[k].push({l:l, v:v, max:max, pts:pts, rule:rule}); };      // pts null = no data
  var pct = function(x, d){ return num(x) ? (+x).toFixed(d==null?0:d)+'%' : '—'; };
  // Quality
  var rc = lender ? f.roe : f.roce, rl = lender ? 'ROE' : 'ROCE';
  if(num(rc)) add('q', rl, pct(rc,1), 14, band(rc, [[25,14],[18,11],[12,7],[8,3]]), '25%+ 14 · 18%+ 11 · 12%+ 7 · 8%+ 3');
  else if(loss) add('q', rl, 'negative', 14, 0, 'loss-making: 0');
  else add('q', rl, '—', 14, null);
  var fy = f.fy || {};
  if(num(fy.opm) && num(fy.opmPrev)) add('q', 'Operating margin', fy.opm+'% vs '+fy.opmPrev+'%', 6, fy.opm>=fy.opmPrev ? 6 : fy.opm>=fy.opmPrev-2 ? 3 : 0, 'held or rose 6 · fell up to 2 pts 3 · fell more 0');
  else add('q', 'Operating margin', '—', 6, null);
  // Growth
  if(num(f.profitGrowth3y)) add('g', 'Profit, 3-yr CAGR', pct(f.profitGrowth3y), 7, band(f.profitGrowth3y, [[20,7],[10,5],[0,2]]), '20%+ 7 · 10%+ 5 · 0%+ 2'); else add('g', 'Profit, 3-yr CAGR', '—', 7, null);
  if(num(f.salesGrowth3y)) add('g', 'Sales, 3-yr CAGR', pct(f.salesGrowth3y), 5, band(f.salesGrowth3y, [[15,5],[8,3],[0,1]]), '15%+ 5 · 8%+ 3 · 0%+ 1'); else add('g', 'Sales, 3-yr CAGR', '—', 5, null);
  if(num(f.profitGrowthTTM)) add('g', 'Profit, last 12 months', pct(f.profitGrowthTTM), 5, band(f.profitGrowthTTM, [[20,5],[0,3]]), '20%+ 5 · 0%+ 3'); else add('g', 'Profit, last 12 months', loss?'loss':'—', 5, loss?0:null, 'loss-making: 0');
  if(num(f.salesGrowthTTM)) add('g', 'Sales, last 12 months', pct(f.salesGrowthTTM), 3, band(f.salesGrowthTTM, [[10,3],[0,1]]), '10%+ 3 · 0%+ 1'); else add('g', 'Sales, last 12 months', '—', 3, null);
  // Balance sheet and cash (not for lenders)
  if(!lender){
    if(num(f.debtEquity)) add('b', 'Debt / equity', (+f.debtEquity).toFixed(2), 10, bandLo(f.debtEquity, [[0.3,10],[0.8,6],[1.5,3]]), '0.3 or less 10 · 0.8 6 · 1.5 3 · above 0'); else add('b', 'Debt / equity', '—', 10, null);
    var np = fy.netProfit, cfo = f.cfo;
    if(num(cfo) && num(np) && np>0){ var cc = cfo/np; add('b', 'Cash from operations / profit', Math.round(cc*100)+'%', 10, cc>=0.8?10 : cc>=0.5?6 : cc>0?3 : 0, '80%+ 10 · 50%+ 6 · positive 3 · negative 0'); if(cc<0) flags.push('cash from operations negative while profitable'); else if(cc<0.5) flags.push('cash from operations only '+Math.round(cc*100)+'% of profit'); }
    else if(num(cfo) && num(np)) add('b', 'Cash from operations / profit', cfo>0?'cash +, loss':'cash −, loss', 10, cfo>0?3:0, 'loss year: positive cash 3, else 0');
    else add('b', 'Cash from operations / profit', '—', 10, null);
    if(num(f.debtEquity) && f.debtEquity>1.5) flags.push('debt/equity '+(+f.debtEquity).toFixed(2));
  }
  // Latest quarter vs a year earlier
  if(num(f.qSalesYoY)) add('r', 'Sales vs year-ago qtr', (f.qSalesYoY>=0?'+':'')+Math.round(f.qSalesYoY*100)+'%', 4, f.qSalesYoY>=0.10?4 : f.qSalesYoY>=0?2 : 0, '+10%+ 4 · flat or up 2 · down 0'); else add('r', 'Sales vs year-ago qtr', '—', 4, null);
  if(num(f.qProfitYoY)) add('r', 'Profit vs year-ago qtr', (f.qProfitYoY>=0?'+':'')+Math.round(f.qProfitYoY*100)+'%', 6, f.qProfitYoY>=0.15?6 : f.qProfitYoY>=0?3 : 0, '+15%+ 6 · flat or up 3 · down 0'); else add('r', 'Profit vs year-ago qtr', '—', 6, null);
  if(num(f.qProfitYoY) && f.qProfitYoY<=-0.2) flags.push('last quarter profit '+Math.round(f.qProfitYoY*100)+'% YoY');
  // Valuation
  if(num(f.pe) && f.pe>0){
    add('v', 'P/E', (+f.pe).toFixed(1), 7, bandLo(f.pe, [[15,7],[25,5],[40,3],[60,1]]), '15 or less 7 · 25 5 · 40 3 · 60 1 · above 0');
    if(num(f.profitGrowth3y)){ if(f.profitGrowth3y>0){ var peg = f.pe/f.profitGrowth3y; add('v', 'PEG (P/E ÷ 3-yr profit growth)', peg.toFixed(1), 8, bandLo(peg, [[1,8],[1.5,6],[2.5,3]]), '1 or less 8 · 1.5 6 · 2.5 3 · above 0'); }
      else add('v', 'PEG (P/E ÷ 3-yr profit growth)', 'profit not growing', 8, 0, 'no 3-yr profit growth: 0'); }
    else add('v', 'PEG (P/E ÷ 3-yr profit growth)', '—', 8, null);
    if(f.pe>60) flags.push('P/E '+Math.round(f.pe));
  } else if(loss){ add('v', 'P/E', 'loss-making', 7, 0, 'loss-making: 0'); add('v', 'PEG (P/E ÷ 3-yr profit growth)', 'n/m', 8, 0, 'loss-making: 0'); flags.push('loss-making over the last 12 months'); }
  else { add('v', 'P/E', '—', 7, null); add('v', 'PEG (P/E ÷ 3-yr profit growth)', '—', 8, null); }
  // Promoters
  if(num(f.promoter)) add('p', 'Promoter holding', pct(f.promoter,1), 6, band(f.promoter, [[50,6],[35,4],[20,2]]), '50%+ 6 · 35%+ 4 · 20%+ 2'); else add('p', 'Promoter holding', '—', 6, null);
  if(num(f.promoterChange1y)) add('p', 'Change in 1 year', (f.promoterChange1y>0?'+':'')+f.promoterChange1y+' pts', 4, f.promoterChange1y>=0?4 : f.promoterChange1y>=-2?2 : 0, 'same or up 4 · down up to 2 pts 2 · down more 0'); else add('p', 'Change in 1 year', '—', 4, null);
  if(num(f.promoterChange1y) && f.promoterChange1y<-2) flags.push('promoters sold '+(-f.promoterChange1y)+' pts in a year');
  if(pl && num(pl.pct)) add('p', pl.kind==='encumbrance'?'Encumbered':'Pledged', (+pl.pct).toFixed(pl.pct%1?1:0)+'% of promoter stake', 5, pl.pct===0?5 : pl.pct<10?3 : 0, 'none 5 · under 10% 3 · 10%+ 0');
  else add('p', 'Pledged', 'not recorded', 5, null);
  if(pl && num(pl.pct) && pl.pct>=10) flags.push((+pl.pct).toFixed(0)+'% of promoter stake '+(pl.kind==='encumbrance'?'encumbered':'pledged'));
  // Roll up
  var P = {}, got = 0, wsum = 0, have = 0;
  PILLARS.forEach(function(p){ var xs = I[p.k], mx = 0, pt = 0; xs.forEach(function(x){ if(x.pts!=null){ mx += x.max; pt += x.pts; } });
    var all = 0; xs.forEach(function(x){ all += x.max; }); have += all ? mx/all*p.w : 0;
    P[p.k] = {inputs:xs, score: mx ? pt/mx*p.w : null, w:p.w, na: lender && p.k==='b'};
    if(mx){ got += pt/mx*p.w; wsum += p.w; } });
  var cover = lender ? have/80 : have/100;                                  // share of the possible inputs that had data
  var total = wsum ? Math.round(got/wsum*100) : null, g = null;
  if(total!=null && cover>=0.6) GRADES.some(function(x){ if(total>=x[0]){ g = x; return true; } });
  if(g && g[1]==='A' && flags.length) g = GRADES[1];                       // a red flag caps the grade at B, whatever the score
  return {total:total, grade:g?g[1]:null, word:g?g[2]:'Not enough data', cls:g?g[3]:'q', cover:cover, P:P, flags:flags, lender:lender};
}

/* ---------- the outlook (0-100): what we expect from here, built from our thesis and research ---------- */
// Track record (above) reads only reported numbers. The outlook reads the review in data/book.json (stocks[code].outlook):
// the plan, each "Sell if" condition with its status, management's record against guidance, earnings visibility and the
// cycle; one pillar (direction of change) is worked out from the latest figures. Exits are not scored: the thesis is broken.
var OPILLARS = [
  {k:'t', l:'Thesis health', w:30, t:'Is any "Sell if" condition happening? Each condition: holding 1, watch ½, triggered 0.'},
  {k:'m', l:'Management delivery', w:20, t:'Has management done what it said? Beat or raised 20 · met 15 · no guidance 10 · mixed 8 · missed 4 · cut 0.'},
  {k:'v', l:'Earnings visibility', w:20, t:'Is there evidence for the next 12 months (orders, contracts, guidance)? Strong 20 · moderate 12 · weak 4.'},
  {k:'c', l:'Cycle position', w:15, t:'Where profits sit in their cycle. Early upturn 15 · not cyclical 12 · mid-cycle 9 · at a peak 3.'},
  {k:'d', l:'Direction of change', w:15, t:'Is the business getting better now? Latest quarter sales and profit against a year earlier, margin trend and promoter holding.'}];
var OG = {beat:[20,'Beat guidance'], raised:[20,'Raised guidance'], met:[15,'Met guidance'], none:[10,'No guidance given'], mixed:[8,'Mixed record'], missed:[4,'Missed guidance'], cut:[0,'Cut guidance']};
var OV = {strong:[20,'Strong'], moderate:[12,'Moderate'], weak:[4,'Weak']};
var OC = {early:[15,'Early upturn'], structural:[12,'Not cyclical'], mid:[9,'Mid-cycle'], trough:[9,'Near the bottom'], peak:[3,'At a peak']};
var OCHK = {ok:[1,'Holding'], watch:[0.5,'Watch'], hit:[0,'Triggered']};
var PLANS = [['Add now','add','var(--up)'], ['Add on conditions','warn','var(--warn)'], ['Do not average down','exit','var(--down)'],
  ['Do not add yet','new','var(--accent)'], ['Hold','q','var(--muted)'], ['Exit','exit','var(--down)']];
function planOf(p){ for(var i=0;i<PLANS.length;i++) if(PLANS[i][0]===p) return {l:p, cls:PLANS[i][1], col:PLANS[i][2], i:i}; return {l:p||'Not set', cls:'q', col:'var(--muted)', i:9}; }
var OBANDS = [[75,'Strong','add'],[60,'Good','add'],[45,'Mixed','warn'],[0,'Weak','exit']];
function outlook(x, f){
  if(!x || !x.plan) return null;
  if(x.plan==='Exit') return {plan:'Exit', exit:true, total:null, verdict:x.verdict||'', reviewed:x.reviewed};
  f = f || {}; var fy = f.fy || {}, P = {}, tot = 0;
  var chk = x.checks || [], s = 0; chk.forEach(function(c){ s += (OCHK[c.s]||[0.5])[0]; });
  P.t = {score: chk.length ? s/chk.length*30 : 15, v: chk.length ? chk.filter(function(c){ return c.s==='ok'; }).length+' of '+chk.length+' holding' : 'no conditions written'};
  var g = OG[x.guide] || OG.none, v = OV[x.vis] || OV.moderate, c = OC[x.cycle] || OC.mid;
  P.m = {score:g[0], v:g[1]}; P.v = {score:v[0], v:v[1]}; P.c = {score:c[0], v:c[1]};
  var dp = 0, dm = 0, dv = [];      // direction of change, from the latest figures; an input with no data is left out and the rest scaled up
  if(num(f.qSalesYoY)){ dm += 4; dp += f.qSalesYoY>=0.10?4 : f.qSalesYoY>=0?2 : 0; dv.push('sales '+(f.qSalesYoY>=0?'+':'')+Math.round(f.qSalesYoY*100)+'%'); }
  if(num(f.qProfitYoY)){ dm += 5; dp += f.qProfitYoY>=0.15?5 : f.qProfitYoY>=0?2 : 0; dv.push('profit '+(f.qProfitYoY>=0?'+':'')+Math.round(f.qProfitYoY*100)+'%'); }
  if(num(fy.opm) && num(fy.opmPrev)){ dm += 3; dp += fy.opm>=fy.opmPrev?3 : fy.opm>=fy.opmPrev-2?1 : 0; dv.push('margin '+fy.opm+'% vs '+fy.opmPrev+'%'); }
  if(num(f.promoterChange1y)){ dm += 3; dp += f.promoterChange1y>=0?3 : f.promoterChange1y>=-2?1 : 0; dv.push('promoters '+(f.promoterChange1y>0?'+':'')+f.promoterChange1y+' pts'); }
  P.d = {score: dm ? dp/dm*15 : 7.5, v: dv.length ? dv.join(', ') : 'no recent figures'};
  OPILLARS.forEach(function(p){ tot += P[p.k].score; });
  var t = Math.round(tot), band = OBANDS.filter(function(b){ return t>=b[0]; })[0];
  return {plan:x.plan, total:t, word:band[1], cls:band[2], P:P, checks:chk, verdict:x.verdict||'', reviewed:x.reviewed};
}
// Our call against the outlook: a disagreement is shown, so each keeps the other honest
function olFlag(o){ var ol = o.ol; if(!ol || ol.exit) return '';
  if(/^Add/.test(ol.plan) && ol.total<55) return 'Outlook does not support adding';
  if((ol.plan==='Do not average down' || ol.plan==='Hold') && ol.total>=75 && !(o.we>0.15)) return 'Outlook strong: recheck the call';   // a position already this large is held back by its size, not its outlook
  if(ol.checks.some(function(c){ return c.s==='hit'; }) && ol.plan==='Add now') return 'A "Sell if" condition is triggered';
  return ''; }

/* ---------- today's board ---------- */
function board(R){
  var act = [], news = [], watch = [], house = [], fresh = [], t = todayISO(), F = (D.fundamentals||{}).stocks || {}, N = (D.news||{}).stocks || {};
  R.rows.forEach(function(o){
    var nm = nameBtn(o.code, o.name);
    if(num(o.stop) && o.p<=o.stop) act.push({k:'Stop hit', h:nm+' at ₹'+px(o.p)+', at or below your stop of ₹'+px(o.stop)+'.', c:'exit'});
    if(num(o.target) && o.p>=o.target) act.push({k:'Target hit', h:nm+' at ₹'+px(o.p)+' has reached your target of ₹'+px(o.target)+'. Book, trail or raise it.', c:'add'});
    var big = bigNews(o.code, F, N, t);
    if(big.length){ var b0 = big[0];
      news.push({k:b0.kind, h:nm+': <a href="'+esc(b0.url)+'" target="_blank" rel="noopener">'+esc(b0.text.slice(0,140))+'</a> <span class="dim small">'+esc(b0.src)+' · '+dshort(b0.date)+'</span>'
        +(big.length>1?' <button class="lnk small" data-open="'+o.code+'">+'+(big.length-1)+' more</button>':''), c:'new', d:b0.date}); }
    var en = '<b class="evn">'+esc(o.name)+'</b>';     // Watch today items open an event card (evBox), so the name is plain text here
    if(num(o.chg) && Math.abs(o.chg)>=0.04){ var mv = lastMove(o.code);
      watch.push({k:'Big move', ev:'move|'+o.code, h:en+' '+(o.chg>0?'up ':'down ')+pc(Math.abs(o.chg))+' today ('+sLtxt(o.dayPL)+')'+'. '+(mv && mv.why ? '<span class="dim">'+esc(mv.why.kind==='none' ? 'No credible reason found.' : (mv.read.length>130 ? mv.read.slice(0,127)+'…' : mv.read))+'</span>' : ''), c:o.chg>0?'add':'exit'}); }
    if(num(o.hi) && o.p>=o.hi*0.97) watch.push({k:'Near 52-week high', ev:'hi|'+o.code, h:en+' at ₹'+px(o.p)+' vs a high of ₹'+px(o.hi)+'.', c:'add'});
    else if(num(o.lo) && o.p<=o.lo*1.03) watch.push({k:'Near 52-week low', ev:'lo|'+o.code, h:en+' at ₹'+px(o.p)+' vs a low of ₹'+px(o.lo)+'.', c:'exit'});
    if(o.res){ var dd = days(o.res, t);
      if(dd>=0 && dd<=10) watch.push({k:'Results '+(dd===0?'today':'in '+dd+' day'+(dd>1?'s':'')), ev:'res|'+o.code, h:en+' reports on '+dshort(o.res)+'.', c:'new'});
      else if(dd<0 && dd>=-5) watch.push({k:'Results just out', ev:'res|'+o.code, h:en+' reported on '+dshort(o.res)+'. Check the numbers against your thesis.', c:'new'}); }
    var fl = ((F[o.code]||{}).filings||[]).filter(function(n){ return n.date && days(t, n.date)<=2 && !ROUTINE.test((n.title||'')+' '+(n.summary||'')) && !MATERIAL.test((n.summary||'')+' '+(n.title||'')); });   // material ones are under Big news
    fl.sort(function(a, b){ return (b.summary?1:0) - (a.summary?1:0); });          // lead with one that says something
    if(fl.length) watch.push({k:'Filing', ev:'filing|'+o.code, h:en+': '+esc((fl[0].summary||fl[0].title||'').slice(0,110))+(fl.length>1?' <span class="dim">+'+(fl.length-1)+' more</span>':''), c:'q'});
    if(!o.call) house.push({k:'Not reviewed', code:o.code, name:o.name});
    else if(o.reviewBy && o.reviewBy<t) house.push({k:'Review due', code:o.code, name:o.name, extra:'due '+dshort(o.reviewBy)});
    if(num(o.w) && o.w < 0.001) house.push({k:'Too small', code:o.code, name:o.name, extra:'₹'+L(o.val)+' L'});
  });
  book.watch.forEach(function(w){ var q = live[w.sym]; if(q && num(q.price) && num(w.buy) && q.price<=w.buy) act.push({k:'Buy zone', h:'<b>'+esc(w.name||w.sym)+'</b> (watchlist) at ₹'+px(q.price)+', at or below your buy level of ₹'+px(w.buy)+'.', c:'add'}); });
  news.sort(function(a, b){ return a.d<b.d ? 1 : a.d>b.d ? -1 : 0; }); act = act.concat(news);   // after stops, targets and pending calls; newest first
  var ORD = {'Big move':0, 'Results today':1, 'Results just out':2, 'Near 52-week high':4, 'Near 52-week low':4, 'Filing':5};
  var ord = function(k){ return ORD[k]!=null ? ORD[k] : /^Results/.test(k) ? 3 : 6; };
  watch.sort(function(a, b){ return ord(a.k) - ord(b.k); });
  return {act:act, watch:watch, house:house};
}

/* ---------- page ---------- */
function paint(){
  var R = rows(), B = board(R), tot = {val:0, cost:0, day:0, base:0, win:0, lose:0, rev:0, real:0};
  R.rows.forEach(function(o){ tot.val += o.val; tot.cost += o.cost||0; tot.real += o.realised||0;
    if(num(o.dayPL)){ tot.day += o.dayPL; tot.base += o.val - o.dayPL; }
    if(num(o.gl)){ if(o.gl>0) tot.win++; else if(o.gl<0) tot.lose++; } if(o.call) tot.rev++; });
  var nf = (live.NIFTY50||{}).chg, sc = (live.SMALLCAP||{}).chg;
  var h = '<div class="head"><div><h1>Direct equity, ICICI account</h1><div class="sub">'+R.rows.length+' stocks · prices '+statusTxt()+'. '+(RO ? 'Click any stock to read its review and news. This is a view-only copy.' : 'Click any stock to review it or read its news. Changes save by themselves.')+'</div></div></div>';
  h += '<div class="kpis">'
    + kpi('Equity value', '₹'+L(tot.val)+' <small>L</small>', '')
    + kpi('Today', tot.base ? sL(tot.day)+' <small>L</small>' : '<span class="dim">—</span>', tot.base ? 'Book '+spc(tot.day/tot.base,2)+' · Nifty '+spc(nf,2)+' · Smallcap 250 '+spc(sc,2) : 'shows once live prices load')
    + kpi('Unrealised gain', sL(tot.val-tot.cost)+' <small>L</small>', spc(tot.cost?tot.val/tot.cost-1:null,2)+' on ₹'+L(tot.cost)+' L cost')
    + kpi('Winners / losers', '<span class="up">'+tot.win+'</span> <small>/</small> <span class="down">'+tot.lose+'</span>', 'stocks above / below cost'+(tot.real?' · realised '+sLtxt(tot.real):''))
    + kpi('Reviewed', tot.rev+' <small>of '+R.rows.length+'</small>', tot.rev===R.rows.length ? 'every stock has a call' : (R.rows.length-tot.rev)+' still to review')
    + kpi('News',B.act.length ? '<span class="down">'+B.act.length+'</span>' : '0', B.watch.length+' to watch')
    + '</div>';
  h += '<h2 id="s-today">Today</h2><div class="board">'
    + col('NEWS', 'Stops and targets hit, watchlist stocks in your buy zone, and big news from the companies\' own exchange filings (last 3 days): deals, management changes, orders, fund-raises, regulator action and expansions.', B.act, 'act')
    + col('Watch today', 'Big moves, 52-week extremes, results due or just out, and new exchange filings. (Press headlines are not used here: news sites can re-date old stories.)', B.watch, 'watch')
    + '</div>';
  h += sheet(R) + thesisSec(R) + scoreSec(R) + mix(R) + watchlist() + history(R);
  var wf = {}, wfoc = document.activeElement && /^w-/.test(document.activeElement.id||'') ? document.activeElement.id : null;
  ['w-sym','w-sec','w-buy','w-why'].forEach(function(id){ var el = $(id); if(el) wf[id] = el.value; });   // the one-minute repaint must not wipe a half-typed idea
  app.innerHTML = h; tools(); tape();
  Object.keys(wf).forEach(function(id){ var el = $(id); if(el) el.value = wf[id]; }); if(wfoc && $(wfoc)) $(wfoc).focus();
  if(openCode) drawer(openCode, true);
  document.title = (B.act.length ? '('+B.act.length+') ' : '') + 'ICICI Live Book';
}
function kpi(l, v, s){ return '<div class="kpi"><div class="kl">'+l+'</div><div class="kv">'+v+'</div><div class="ks">'+s+'</div></div>'; }
var colOpen = {};                                   // Act now / Watch today lists opened past their first 15 items
function col(title, sub, items, cls){
  var all = !!colOpen[cls], shown = all ? items : items.slice(0,15);
  return '<div class="col '+cls+'"><div class="ct">'+title+' <span class="c">'+items.length+'</span></div>'
    + (items.length ? '<ul>'+shown.map(function(x){ return x.ev
        ? '<li class="evi" data-ev="'+esc(x.ev)+'" tabindex="0" role="button" title="Show the details"><span class="pill '+(x.c||'q')+'">'+esc(x.k)+'</span> '+x.h+'<span class="evc" aria-hidden="true">›</span></li>'
        : '<li><span class="pill '+(x.c||'q')+'">'+esc(x.k)+'</span> '+x.h+'</li>'; }).join('')
      + (items.length>15?'<li><button class="lnk small" data-colmore="'+cls+'" aria-expanded="'+all+'">'+(all?'Show fewer':'… and '+(items.length-15)+' more: show all')+'</button></li>':'')+'</ul>'
      : '<p class="dim small">Nothing here. '+sub+'</p>') + '</div>'; }
function statusTxt(){
  if(liveErr && !liveAt) return '<span class="down">could not be fetched live</span>, showing the last close';
  if(!liveAt) return 'loading…';
  var t = liveAt.toLocaleTimeString('en-GB', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
  if(SNAP) return 'as of '+dshort(SNAP.at)+', '+String(SNAP.at).slice(11,16)+' (phone copy: last update from the laptop)';
  return marketOpen() ? '<span class="dot"></span>live, updated '+t+' (every minute while NSE is open)' : 'at the last trade (market closed), fetched '+t; }
function tools(){
  var r = rf || {}, run = r.running;
  var lr = D.lastRefresh, m, cls, tip = '';
  if(saveState === 'saving'){ m = 'Saving…'; cls = 'saving'; }
  else if(saveState === 'err'){ m = 'Not saved: kept in this browser'; cls = 'err'; }
  else if(lr && lr.at){
    m = 'Refreshed '+dshort(lr.at)+', '+String(lr.at).slice(11,16)+(lr.ok ? '' : ' (partly)'); cls = lr.ok ? 'saved' : 'saving';
    tip = 'Last data refresh ('+lr.mode+' run)'+(lr.ok ? (lr.note ? ': '+lr.note : '') : ': '+lr.note.replace(/^FAILED:\s*/,'')+' could not be updated; everything else was')
      +(book.updated ? '. Your edits last saved '+dshort(book.updated)+', '+String(book.updated).slice(11,16) : '');
  } else { m = 'Not refreshed yet'; cls = ''; }
  var dataAs = (D.market||{}).asOf, fAs = (D.fundamentals||{}).asOf;
  if(RO){ m = 'View only' + ((lr && lr.at) ? ' · refreshed '+dshort(lr.at)+', '+String(lr.at).slice(11,16) : ''); cls = 'saved'; tip = 'View-only copy: Refresh fetches the latest data; calls and notes cannot be changed here'; }
  if(SNAP){ m = 'Phone copy · updated '+dshort(SNAP.at)+', '+String(SNAP.at).slice(11,16); cls = 'saved'; tip = 'Read-only copy uploaded by the laptop. It updates when the laptop is on; nothing can be changed or refreshed here.'; }
  $('tools').innerHTML = '<span class="save '+cls+'"'+(tip?' title="'+esc(tip)+'"':'')+'>'+esc(m)+'</span>'
    + (SNAP ? '' : '<button class="btn ghost rf'+(run?' busy':'')+'" data-act="refresh" '+(run?'disabled aria-busy="true"':'')+' title="Fetch closing prices, trends, results dates and news now (company figures refresh every morning at 08:45). Last data: prices '+esc(dataAs||'—')+', company figures '+esc(fAs||'—')+'">'+icon('refresh')+(run?'Refreshing…':'Refresh')+'</button>')
    + '<button class="btn ghost" data-act="csv" title="Download the sheet for Excel">'+icon('download')+'CSV</button>'
    + '<button class="btn ghost icon-only" data-act="theme" title="Switch dark or light" aria-label="Switch dark or light theme">'+icon('theme')+'</button>';
  $('foot').innerHTML = '<p>Positions: '+esc((D.positions||{}).source||'')+', plus trades recorded in this book. Prices: Yahoo Finance (live while NSE is open; daily closes to '+esc(dataAs||'—')+'). '
    + 'Company figures and filings: Screener.in ('+esc(fAs||'—')+'). Results dates: NSE. News: Google News. Your calls and notes: data\\book.json, with a copy of each day\'s previous version in data\\book-history. '
    + 'The screen is a rule-based aid, not investment advice.</p>';
}

/* ---------- live index strip (top of the page) ---------- */
var TAPE = [['NIFTY50','Nifty 50',1],['SENSEX','Sensex',1],['BANKNIFTY','Bank Nifty',1],['FINNIFTY','Fin Nifty',1],['NEXT50','Nifty Next 50',1],
  ['MIDCAP100','Midcap 100',1],['SMALLCAP','Smallcap 250',1],['INDIAVIX','India VIX',1],
  ['IX_IT','IT',0],['IX_PHARMA','Pharma',0],['IX_AUTO','Auto',0],['IX_METAL','Metal',0],['IX_FMCG','FMCG',0],['IX_ENERGY','Energy',0],
  ['IX_INFRA','Infra',0],['IX_REALTY','Realty',0],['IX_PSUBANK','PSU Bank',0],['IX_CPSE','CPSE',0]];
var tapePaused = lsGet('iclb.tape.paused', false);
function tape(){
  var el = $('tape'); if(!el) return;
  if(!el.querySelector('.tape-track')){        // built once, so refreshing the quotes never restarts the scroll
    var arrow = function(d){ return '<button class="tk-nav" type="button" data-tape="'+d+'" aria-label="Scroll the indices '+(d<0?'left':'right')+'" title="Scroll '+(d<0?'back':'on')+'">'
      + '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(d<0?'m15 18-6-6 6-6':'m9 18 6-6-6-6')+'"/></svg></button>'; };
    el.innerHTML = '<span class="tk-st"></span>' + arrow(-1)
      + '<div class="tape-view" tabindex="0" aria-label="Indices: scroll with the mouse wheel, by dragging the bar, or with the arrow keys"><div class="tape-track"><div class="tape-half"></div><div class="tape-half" aria-hidden="true"></div></div></div>'
      + arrow(1) + '<button class="tk-pause" type="button"></button>';
    tapeWire(el); }
  var open = marketOpen(), st = el.querySelector('.tk-st');
  st.className = 'tk-st'+(open?' open':''); st.innerHTML = open ? '<span class="dot"></span>NSE open' : 'Market closed';
  var pb = el.querySelector('.tk-pause'); el.classList.toggle('paused', !!tapePaused);
  pb.setAttribute('aria-pressed', String(!!tapePaused)); pb.setAttribute('aria-label', tapePaused ? 'Start the index ticker' : 'Pause the index ticker');
  pb.title = tapePaused ? 'Start the ticker' : 'Pause the ticker (it also pauses while you hover over it or scroll it)';
  pb.innerHTML = tapePaused ? '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 4v16l13-8z" fill="currentColor"/></svg>'
                            : '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor"/></svg>';
  var halves = el.querySelectorAll('.tape-half'), items = tapeItems();
  halves[0].innerHTML = items; halves[1].innerHTML = items;
}
/* Ticker motion: the strip scrolls itself (about 45 px a second) and loops endlessly, while staying an ordinary scroll area,
   so the wheel, the scrollbar, a swipe, the arrow buttons or the arrow keys take you straight to any index. Any of those
   holds the motion for 5 seconds; hovering holds it too. Reduced motion or the pause button: it only moves when you move it. */
var tapeT = {pos:0, last:0, set:-1, hold:0, hover:false};
function tapeWire(el){
  var v = el.querySelector('.tape-view'), reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var half = function(){ return el.querySelector('.tape-half').offsetWidth; };
  var hold = function(ms){ tapeT.hold = Date.now() + (ms||5000); };
  var wrap = function(){ var hw = half(); if(!hw) return;          // keep the view inside the first copy: endless in both directions
    if(v.scrollLeft >= hw){ v.scrollLeft -= hw; } else if(v.scrollLeft <= 0 && tapeT.dirBack){ v.scrollLeft += hw; } tapeT.pos = v.scrollLeft; tapeT.set = v.scrollLeft; };
  v.addEventListener('mouseenter', function(){ tapeT.hover = true; }); v.addEventListener('mouseleave', function(){ tapeT.hover = false; hold(1500); });
  v.addEventListener('wheel', function(e){ var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if(!d) return;
    e.preventDefault(); tapeT.dirBack = d < 0; v.scrollLeft += d; hold(); }, {passive:false});
  v.addEventListener('scroll', function(){ if(Math.abs(v.scrollLeft - tapeT.set) > 1.5){ tapeT.dirBack = v.scrollLeft < tapeT.pos; hold(); } wrap(); }, {passive:true});
  v.addEventListener('pointerdown', function(){ hold(8000); }); v.addEventListener('touchstart', function(){ hold(8000); }, {passive:true});
  v.addEventListener('keydown', function(e){ var k = e.key==='ArrowRight' ? 1 : e.key==='ArrowLeft' ? -1 : 0; if(!k) return;
    e.preventDefault(); tapeT.dirBack = k < 0; v.scrollBy({left:k*220, behavior:reduce?'auto':'smooth'}); hold(); });
  el.addEventListener('click', function(e){ var b = e.target.closest('[data-tape]'); if(!b) return; var k = +b.dataset.tape;
    if(k<0 && v.scrollLeft < v.clientWidth){ v.scrollLeft += half(); }     // room to go back past the start
    tapeT.dirBack = k < 0; v.scrollBy({left:k*Math.max(200, v.clientWidth*0.8), behavior:reduce?'auto':'smooth'}); hold(); });
  function step(ts){
    var dt = tapeT.last ? Math.min(100, ts - tapeT.last) : 0; tapeT.last = ts;
    if(!reduce && !tapePaused && !tapeT.hover && Date.now() > tapeT.hold && document.visibilityState==='visible' && !v.matches(':focus-visible')){
      tapeT.pos = (Math.abs(v.scrollLeft - tapeT.pos) > 2 ? v.scrollLeft : tapeT.pos) + 45*dt/1000;     // fractional pixels kept here, not lost to rounding
      tapeT.dirBack = false; v.scrollLeft = tapeT.pos; tapeT.set = v.scrollLeft;
      var hw = half(); if(hw && tapeT.pos >= hw){ tapeT.pos -= hw; v.scrollLeft = tapeT.pos; tapeT.set = v.scrollLeft; }
    } else tapeT.pos = v.scrollLeft;
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function tapeItems(){
  var any = TAPE.some(function(t){ return live[t[0]]; }), h = '';
  var sectorStarted = false;
  TAPE.forEach(function(t){
    var q = live[t[0]], vix = t[0]==='INDIAVIX';
    if(!t[2] && !sectorStarted){ sectorStarted = true; h += '<span class="tk-sep" aria-hidden="true"></span><span class="tk-grp">Sectors</span>'; }
    if(!q){ h += '<span class="tk'+(t[2]?' hd':'')+'"><span class="tn">'+t[1]+'</span><span class="tv dim">'+(any?'—':'…')+'</span></span>'; return; }
    var pts = num(q.prev) ? q.price - q.prev : null, c = q.chg, dir = !num(c) || c===0 ? 'dim' : (c>0) !== vix ? 'up' : 'down';
    var tip = t[1]+': '+IN2.format(q.price)+(num(pts)?', '+(pts>=0?'+':'−')+IN2.format(Math.abs(pts))+' today':'')+(num(q.prev)?'. Previous close '+IN2.format(q.prev):'')
      + (num(q.low)&&num(q.high)?'. Day range '+IN2.format(q.low)+' – '+IN2.format(q.high):'') + (vix?'. A rising VIX means the market expects bigger swings, so it shows red.':'');
    h += '<span class="tk'+(t[2]?' hd':'')+'" title="'+esc(tip)+'"><span class="tn">'+t[1]+'</span>'
      + '<span class="tv">'+(q.price>=1000?IN2.format(q.price).replace(/\.\d\d$/, function(m){ return '<small>'+m+'</small>'; }):IN2.format(q.price))+'</span>'
      + '<span class="tc '+dir+'">'+(num(c)?(c>0?'▲ ':c<0?'▼ ':'')+(t[2]&&num(pts)?(pts>=0?'+':'−')+IN2.format(Math.abs(pts))+' ':'')+'<b>'+(c>0?'+':'')+(c*100).toFixed(2)+'%</b>':'—')+'</span>'
      + (t[2] && q.intraday && q.intraday.length>3 ? spark(q.intraday, q.prev, 46, 16) : '') + '</span>';
  });
  return h;
}
document.addEventListener('click', function(e){ if(e.target.closest('.tk-pause')){ tapePaused = !tapePaused; lsSet('iclb.tape.paused', tapePaused); tape(); } });

/* ---------- live sheet ---------- */
var COLS = [
  {k:'name', l:'Stock'}, {k:'qty', l:'Units', n:1, t:'Number of shares held'}, {k:'p', l:'Price ₹', n:1}, {k:'avg', l:'Avg cost ₹', n:1, t:'Our average buy price'}, {k:'chg', l:'Today', n:1},
  {k:'w', l:'Weight', n:1, t:'Share of the whole ICICI account (REITs, InvITs and ETFs included)'},
  {k:'val', l:'Value ₹ L', g:'pos', n:1},
  {k:'gl', l:'G/L ₹ L', n:1}, {k:'glp', l:'G/L %', n:1},
  {k:'r1m', l:'1M', g:'ret', n:1}, {k:'r3m', l:'3M', g:'ret', n:1}, {k:'r1y', l:'1Y', g:'ret', n:1},
  {k:'vs200', l:'vs 200-day', g:'trend', n:1}, {k:'rng', l:'52-week range', g:'trend'}, {k:'rsi', l:'RSI', g:'trend', n:1},
  {k:'pe', l:'P/E', g:'fund', n:1}, {k:'roce', l:'ROCE', g:'fund', n:1}, {k:'pg', l:'Profit TTM', g:'fund', n:1}, {k:'qp', l:'Last Q profit', g:'fund', n:1}, {k:'res', l:'Results', g:'fund'},
  {k:'call', l:'Call'},
  {k:'stop', l:'Stop / target ₹', g:'plan', n:1}];
var GRP = [['pos','Position'],['ret','Returns'],['trend','Trend'],['fund','Fundamentals'],['plan','Plan']];
function rangePos(o){ return num(o.hi) && num(o.lo) && o.hi>o.lo ? (o.p-o.lo)/(o.hi-o.lo) : null; }
function sheet(R){
  var sectors = {}; R.rows.forEach(function(o){ sectors[o.sector] = 1; });
  var list = R.rows.filter(function(o){
    if(ui.sector!=='all' && o.sector!==ui.sector) return false;
    if(ui.call==='none' && o.call) return false;
    if(ui.call!=='all' && ui.call!=='none' && o.call!==ui.call) return false;
    if(ui.q && (o.name+' '+o.code+' '+o.sector).toLowerCase().indexOf(ui.q.toLowerCase())<0) return false;
    return true; });
  var k = ui.sort, dir = ui.dir;
  list.sort(function(a, b){ var x = k==='rng' ? rangePos(a) : a[k], y = k==='rng' ? rangePos(b) : b[k];
    if(x==null || x==='') return 1; if(y==null || y==='') return -1; return (typeof x==='string' ? x.localeCompare(y) : x-y) * dir; });
  var hide = ui.hide || [];
  var h = '<h2 id="s-sheet">Live sheet</h2><div class="controls">'
    + '<input type="search" data-f="q" placeholder="Search stock or sector" value="'+esc(ui.q)+'" aria-label="Search the sheet">'
    + '<select data-f="call" aria-label="Filter by your call"><option value="all">All calls</option><option value="none"'+(ui.call==='none'?' selected':'')+'>Not reviewed</option>'
    + CALLS.map(function(c){ return '<option value="'+c+'"'+(ui.call===c?' selected':'')+'>'+c.toUpperCase()+'</option>'; }).join('')+'</select>'
    + '<select data-f="sector" aria-label="Filter by sector"><option value="all">All sectors</option>'+Object.keys(sectors).sort().map(function(s){ return '<option'+(ui.sector===s?' selected':'')+'>'+esc(s)+'</option>'; }).join('')+'</select>'
    + GRP.map(function(g){ return '<button class="chip" data-grp="'+g[0]+'" aria-pressed="'+(hide.indexOf(g[0])<0)+'">'+g[1]+'</button>'; }).join('')
    + '<span class="count">'+list.length+' of '+R.rows.length+'</span></div>';
  h += '<div class="scroll sheet"><table data-hide="'+hide.join(' ')+'"><thead><tr>'
    + COLS.map(function(c){ var on = ui.sort===c.k;
      return '<th class="'+(c.n?'n':'')+'" data-g="'+(c.g||'')+'"'+(c.t?' title="'+esc(c.t)+'"':'')+'><button class="sort" data-sort="'+c.k+'" aria-sort="'+(on?(dir>0?'ascending':'descending'):'none')+'">'+c.l+(on?(dir>0?' ▲':' ▼'):'')+'</button></th>'; }).join('')
    + '</tr></thead><tbody>';
  var tv = 0, tc = 0, td = 0, tw = 0;
  list.forEach(function(o){ tv += o.val; tc += o.cost||0; tw += o.w||0; if(num(o.dayPL)) td += o.dayPL; var q = live[o.code];
    h += '<tr data-open="'+o.code+'" class="'+(o.code===openCode?'on':'')+'">'
      + '<td class="sec"><button class="lnk nm" data-open="'+o.code+'">'+esc(o.name)+'</button><span class="code">'+esc(o.code)+' · '+esc(o.sector)+'</span></td>'
      + '<td class="n">'+IN0.format(o.qty)+'</td>'
      + '<td class="n">'+px(o.p)+(o.src==='live'?'':'<span class="src">'+(o.src==='statement'?'statement':'last close')+'</span>')+'</td>'
      + '<td class="n">'+px(o.avg)+'</td>'
      + '<td class="n">'+spc(o.chg,2)+(q && q.intraday && q.intraday.length>3 ? spark(q.intraday, q.prev, 54, 16) : '')+'</td>'
      + '<td class="n">'+pc(o.w,2)+'<span class="wbar" style="width:'+Math.min(60,(o.w||0)/0.02*60)+'px"></span></td>'
      + '<td class="n" data-g="pos">'+L(o.val)+'</td>'
      + '<td class="n">'+sL(o.gl)+'</td><td class="n">'+spc(o.glp,1)+'</td>'
      + '<td class="n" data-g="ret">'+spc(o.r1m,0)+'</td><td class="n" data-g="ret">'+spc(o.r3m,0)+'</td><td class="n" data-g="ret">'+spc(o.r1y,0)+'</td>'
      + '<td class="n" data-g="trend">'+spc(o.vs200,0)+'</td><td data-g="trend">'+rangeBar(o)+'</td><td class="n" data-g="trend">'+(num(o.rsi)?Math.round(o.rsi):'—')+'</td>'
      + '<td class="n" data-g="fund">'+(num(o.pe)?o.pe.toFixed(1):'—')+'</td><td class="n" data-g="fund">'+(num(o.roce)?o.roce+'%':'—')+'</td>'
      + '<td class="n" data-g="fund">'+(num(o.pg)?spc(o.pg/100,0):'—')+'</td><td class="n" data-g="fund">'+spc(o.qp,0)+'</td>'
      + '<td data-g="fund" class="nowrap">'+(o.res?dshort(o.res):'—')+'</td>'
      + '<td>'+(o.call?callPill(o.call)+(o.conv?' <span class="dim small">'+'●'.repeat(o.conv)+'</span>':''):'<span class="dim small">to review</span>')+'</td>'
      + '<td class="n" data-g="plan">'+(num(o.stop)||num(o.target) ? (num(o.stop)?'<span class="down">'+px(o.stop)+'</span>':'—')+' / '+(num(o.target)?'<span class="up">'+px(o.target)+'</span>':'—') : '')+'</td></tr>'; });   // left blank until a plan is set for the stock
  h += '<tr class="tot"><td>Total ('+list.length+')</td><td></td><td></td><td></td><td class="n">'+sL(td)+'</td><td class="n">'+pc(tw,2)+'</td><td class="n" data-g="pos">'+L(tv)+'</td>'
    + '<td class="n">'+sL(tv-tc)+'</td><td class="n">'+spc(tc?tv/tc-1:null,1)+'</td><td colspan="13"></td></tr>';
  return h + '</tbody></table></div><p class="sub small">₹ figures in lakh. "last close" marks a price from the latest refresh, shown until the live quote arrives.</p>';
}
/* ---------- thesis: why each stock is held (the same thesis / sell-if fields as the stock review) ---------- */
// Display only: a thesis that already opens with "Exit:" or "Hold:" drops that word, since the EXIT/HOLD tag now leads it
function thesisBody(t){ var s = String(t).replace(/^\s*(exit|hold)\s*:\s*/i, ''); return s.charAt(0).toUpperCase() + s.slice(1); }
// A stock bought fresh and not yet reviewed (no call, thesis or outlook): its Thesis cells stay blank
function unreviewed(o){ var r = book.stocks[o.code]||{}; return !r.call && !(r.thesis||'').trim() && !r.outlook; }
function unscored(o){ var r = book.stocks[o.code]||{}; return !r.outlook; }   // no outlook worked out yet: stays out of the Scorecard
function notYet(R){ var u = R.rows.filter(unscored); return u.length ? ' Not yet scored, so not listed: '+u.map(function(o){ return esc(o.name); }).join(', ')+'.' : ''; }
function thesisSec(R){
  var rows = R.rows.slice().sort(function(a, b){ return a.name.localeCompare(b.name); });   // an unreviewed stock is listed with its cells left blank
  var n = rows.filter(function(o){ return ((book.stocks[o.code]||{}).thesis||'').trim(); }).length;
  return '<h2 id="s-thesis">Thesis</h2><p class="sub">The latest reason for holding each stock, and what would prove it wrong. '
    + n+' of '+rows.length+' written. Click a stock to open its review.</p>'
    + '<div class="scroll"><table class="thesis"><thead><tr><th>Stock</th><th>Thesis: why we own it</th><th>Sell if…</th></tr></thead><tbody>'
    + rows.map(function(o){ var r = book.stocks[o.code]||{};
      return '<tr><td class="sec"><button class="lnk nm" data-open="'+o.code+'">'+esc(o.name)+'</button><span class="code">'+esc(o.code)+' · '+esc(o.sector)+'</span></td>'
        + '<td class="th-t">'+(r.thesis ? (r.call?callPill(r.call)+' ':'')+esc(thesisBody(r.thesis)) : unreviewed(o) ? '' : '<span class="dim small">not written yet</span>')+'</td>'
        + '<td class="th-t">'+(r.kill?esc(r.kill):'')+'</td></tr>'; }).join('')
    + '</tbody></table></div>';
}
/* ---------- scorecard section ---------- */
var scSort = {k:'total', d:-1};
var SCSHORT = {'Operating margin':'OPM', 'Profit, 3-yr CAGR':'Profit 3y', 'Sales, 3-yr CAGR':'Sales 3y', 'Profit, last 12 months':'Profit TTM', 'Sales, last 12 months':'Sales TTM',
  'Debt / equity':'D/E', 'Cash from operations / profit':'Cash/profit', 'Sales vs year-ago qtr':'Sales', 'Profit vs year-ago qtr':'Profit', 'PEG (P/E ÷ 3-yr profit growth)':'PEG',
  'Promoter holding':'Holding', 'Change in 1 year':'1y change'};
function gradePill(s){ return '<span class="pill '+s.cls+'">'+(s.grade?s.grade+' · '+s.word:s.word)+'</span>'; }
function scTip(p){ return p.inputs.map(function(x){ return x.l+': '+x.v+(x.pts==null?' (no data, left out)':' → '+x.pts+' of '+x.max+(x.rule?'  ['+x.rule+']':'')); }).join('\n'); }
function scCls(v, w){ return v==null ? 'dim' : v/w>=0.7 ? 'up' : v/w<0.4 ? 'down' : ''; }
function scParts(s){
  return '<div class="scparts">' + PILLARS.map(function(pp){ var p = s.P[pp.k];
    if(p.na) return '<div class="scp"><div class="hd"><span>'+pp.l+'</span><b class="dim">n/a</b></div><div class="small dim">not used for a lender</div></div>';
    return '<div class="scp"><div class="hd"><span>'+pp.l+'</span><b class="'+scCls(p.score, pp.w)+'">'+(p.score==null?'—':Math.round(p.score))+'<small>/'+pp.w+'</small></b></div>'
      + '<i class="scb" style="width:'+(p.score==null?0:p.score/pp.w*100).toFixed(0)+'%"></i>'
      + '<ul>'+p.inputs.map(function(x){ return '<li class="'+(x.pts==null?'dim':'')+'"><span>'+esc(x.l)+'</span> <b>'+esc(x.v)+'</b> <small class="dim">'+(x.pts==null?'no data':x.pts+'/'+x.max)+'</small></li>'; }).join('')+'</ul></div>'; }).join('')
    + '</div>' + (s.flags.length ? '<p class="small"><b class="down">Red flags:</b> '+s.flags.map(esc).join(' · ')+'</p>' : '')
    + '<p class="small dim">Data coverage '+Math.round(s.cover*100)+'%. Inputs with no data are left out and the rest scaled up.</p>'; }
/* Scorecard: a bird's-eye board. Every stock sits in the column of our plan; the number is its outlook (our thesis and research).
   The full picture (outlook pillars, each "Sell if" check, the six-pillar track record) is in the stock's review panel. */
var scOpen = {};                                    // scorecard tiles opened to show their breakdown (kept across the one-minute repaint)
// How one stock's outlook is worked out: each pillar's points, what it was scored on, and each "Sell if" check
function sc1(x){ return String(Math.round(x*10)/10); }
function scBreak(o){
  var ol = o.ol, h = '<div class="sbx" role="region" aria-label="'+esc(o.name)+': how the score is worked out">';
  if(!ol || ol.exit) return h + '<p class="small">Not scored: the thesis is broken, so the call is EXIT.</p><button class="lnk small" data-open="'+o.code+'">Open the stock panel</button></div>';
  h += '<div class="sbx-sum"><b>'+ol.total+'</b><span>= '+OPILLARS.map(function(p){ return sc1(ol.P[p.k].score)+' '+p.l.toLowerCase(); }).join(' + ')+'</span></div>';
  h += '<div class="sbx-p">'+OPILLARS.map(function(p){ var x = ol.P[p.k], f = x.score/p.w;
    return '<button class="sbx-r pil" data-pill="'+o.code+'|'+p.k+'" title="Show the details behind '+p.l.toLowerCase()+'"><div class="hd"><span>'+p.l+'</span><b class="'+scCls(x.score, p.w)+'">'+sc1(x.score)+'<small>/'+p.w+'</small></b></div>'
      + '<i class="bar"><i style="width:'+(f*100).toFixed(0)+'%"></i></i>'
      + '<div class="v">'+esc(x.v)+'</div><div class="rule">'+esc(p.t)+'</div><div class="more">Details ›</div></button>'; }).join('')+'</div>';
  if(ol.checks.length) h += '<div class="sbx-c"><div class="hd">"Sell if" checks behind thesis health</div><ul class="olchk">'+ol.checks.map(function(c){ var s = OCHK[c.s] ? c.s : 'watch';
    return '<li><span class="pill '+(s==='ok'?'add':s==='hit'?'exit':'warn')+'">'+OCHK[s][1]+'</span><span><b>'+esc(c.t)+'</b>'+(c.n?'<small class="dim">'+esc(c.n)+'</small>':'')+'</span></li>'; }).join('')+'</ul></div>';
  return h + '<p class="small dim">Inputs reviewed '+dlong(ol.reviewed)+'. Direction of change updates with each data refresh. <button class="lnk small" data-open="'+o.code+'">Open the stock panel</button></p></div>'; }
function olTone(v){ return v>=75 ? 'hi' : v>=60 ? 'ok' : v>=45 ? 'mid' : 'lo'; }
/* Pillar details: clicking a pillar tile opens a box with what sits behind that pillar's score. The written evidence
   (guidance given and what happened, what supports visibility, why the cycle reads as it does) lives in
   stocks[code].outlook.ev = {m:[{d, said, result, src}], v:[{t, src}], c:[{t, src}]}; the rest is worked out from the figures. */
var pilLast = null;
function pilRungs(map, cur){ return '<ol class="pb-rungs">'+Object.keys(map).map(function(k){ return '<li'+(k===cur?' class="on"':'')+'><b>'+map[k][0]+'</b> '+esc(map[k][1])+(k===cur?' <span class="pill add">this stock</span>':'')+'</li>'; }).join('')+'</ol>'; }
function pilSrc(s, u){ if(!s) return ''; var ok = u && /^https?:\/\//i.test(u);
  return '<div class="pb-src">Source: '+(ok ? '<a href="'+esc(u)+'" target="_blank" rel="noopener">'+esc(s)+'</a>' : esc(s))+'</div>'; }
function pilNone(what){ return '<p class="small dim pb-none">No '+what+' written for this stock yet. The rating above is our review\'s judgement.</p>'; }
function pillarBox(code, k){
  var R = rows(), o = R.rows.filter(function(x){ return x.code===code; })[0] || {}, P = R.P[code] || {};
  var r = rec(code), f = ((D.fundamentals||{}).stocks||{})[code]||{}, x = r.outlook || {}, ol = outlook(x, f);
  var p = OPILLARS.filter(function(q){ return q.k===k; })[0]; if(!ol || ol.exit || !p) return;
  var s = ol.P[k], ev = x.ev || {}, name = o.name || P.name || code, h = '';
  h += '<div class="pb-hd"><div><div class="pb-k">'+esc(name)+' · outlook '+ol.total+'/100</div><h2>'+p.l+' <b class="'+scCls(s.score, p.w)+'">'+sc1(s.score)+'<small>/'+p.w+'</small></b></h2></div>'
    + '<button class="x" data-pbclose aria-label="Close the details">'+icon('close')+'</button></div>'
    + '<i class="pb-bar"><i style="width:'+(s.score/p.w*100).toFixed(0)+'%"></i></i><p class="pb-q">'+esc(p.t)+'</p>';
  if(k==='t'){
    var ck = ol.checks, tot = 0;
    h += '<h3>Our "Sell if" conditions, one check each</h3>';
    if(!ck.length) h += '<p class="small dim">No conditions written: the pillar is set at half marks (15).</p>';
    else { h += '<table class="pb-t"><thead><tr><th>Condition</th><th>Status</th><th class="n">Points</th></tr></thead><tbody>'+ck.map(function(c){ var st = OCHK[c.s] ? c.s : 'watch', pt = OCHK[st][0]; tot += pt;
        return '<tr><td><b>'+esc(c.t)+'</b>'+(c.n?'<div class="small dim">'+esc(c.n)+'</div>':'')+'</td><td><span class="pill '+(st==='ok'?'add':st==='hit'?'exit':'warn')+'">'+OCHK[st][1]+'</span></td><td class="n">'+pt+'</td></tr>'; }).join('')
        + '</tbody></table><p class="pb-sum">'+tot+' of '+ck.length+' points × 30 = <b>'+sc1(s.score)+'</b></p>'; }
    if(r.kill) h += '<h3>Sell if, as written</h3><p class="small">'+esc(r.kill)+'</p>';
    h += '<p class="small dim">Holding 1 · watch ½ · triggered 0. A triggered check is a reason to revisit the call.</p>';
  } else if(k==='m'){
    var em = ev.m || [];
    h += '<h3>What management said, and what happened</h3>';
    h += em.length ? '<table class="pb-t pb-m"><colgroup><col style="width:22%"><col style="width:42%"><col style="width:36%"></colgroup><thead><tr><th>When</th><th>What management said</th><th>What happened</th></tr></thead><tbody>'+em.map(function(e){
        return '<tr><td class="pb-when">'+esc(e.d||'')+'</td><td>'+esc(e.said||'')+pilSrc(e.src, e.url)+'</td><td>'+esc(e.result||'')+'</td></tr>'; }).join('')+'</tbody></table>' : pilNone('guidance record');
    if(ev.mWhy) h += '<p class="small"><b>What the record shows:</b> '+esc(ev.mWhy)+'</p>';
    if(em.length && ev.srcNote) h += '<p class="small dim">'+esc(ev.srcNote)+'</p>';
    h += '<h3>Rating scale</h3>'+pilRungs(OG, OG[x.guide] ? x.guide : 'none');
  } else if(k==='v'){
    var evv = ev.v || [], cal = ((D.calendar||{}).stocks||{})[code];
    h += '<h3>Evidence for the next 12 months</h3>';
    h += evv.length ? '<ul class="pb-l">'+evv.map(function(e){ return '<li>'+esc(e.t)+pilSrc(e.src, e.url)+'</li>'; }).join('')+'</ul>' : pilNone('visibility evidence');
    if(cal && cal.date) h += '<p class="small"><b>Next results:</b> '+dlong(cal.date)+' ('+esc(cal.status||'')+')</p>';
    h += '<h3>Rating scale</h3>'+pilRungs(OV, OV[x.vis] ? x.vis : 'moderate');
  } else if(k==='c'){
    var evc = ev.c || [], qs = (f.quarters||[]).slice(-6);
    h += '<h3>Why it sits here in the cycle</h3>';
    h += evc.length ? '<ul class="pb-l">'+evc.map(function(e){ return '<li>'+esc(e.t)+pilSrc(e.src, e.url)+'</li>'; }).join('')+'</ul>' : pilNone('cycle notes');
    if(qs.length) h += '<h3>Operating margin, last '+qs.length+' quarters <span class="dim small">Screener</span></h3><div class="pb-q6">'+qs.map(function(q){ return '<div><span>'+esc(q.q)+'</span><b>'+(num(q.opm)?q.opm+'%':'—')+'</b></div>'; }).join('')+'</div>';
    if(num(f.salesGrowth3y) || num(f.profitGrowth3y)) h += '<p class="small">3-year growth: sales '+(num(f.salesGrowth3y)?f.salesGrowth3y+'%':'—')+' a year, profit '+(num(f.profitGrowth3y)?f.profitGrowth3y+'%':'—')+' a year.</p>';
    h += '<h3>Rating scale</h3>'+pilRungs(OC, OC[x.cycle] ? x.cycle : 'mid');
  } else if(k==='d'){
    var fy = f.fy || {}, rowsD = [], dp = 0, dm = 0;
    function add(l, has, val, rule, got, max){ if(has){ dp += got; dm += max; } rowsD.push('<tr'+(has?'':' class="dim"')+'><td><b>'+l+'</b><div class="small dim">'+rule+'</div></td><td class="n">'+(has?val:'no data')+'</td><td class="n">'+(has?got+' / '+max:'left out')+'</td></tr>'); }
    add('Sales, latest quarter vs a year earlier', num(f.qSalesYoY), num(f.qSalesYoY)?spc(f.qSalesYoY,0):'', '+10% or more 4 · 0 to 10% 2 · falling 0', num(f.qSalesYoY)?(f.qSalesYoY>=0.10?4:f.qSalesYoY>=0?2:0):0, 4);
    add('Profit, latest quarter vs a year earlier', num(f.qProfitYoY), num(f.qProfitYoY)?spc(f.qProfitYoY,0):'', '+15% or more 5 · 0 to 15% 2 · falling 0', num(f.qProfitYoY)?(f.qProfitYoY>=0.15?5:f.qProfitYoY>=0?2:0):0, 5);
    var hm = num(fy.opm) && num(fy.opmPrev);
    add('Operating margin, last full year vs the year before', hm, hm?fy.opm+'% vs '+fy.opmPrev+'%':'', 'Same or higher 3 · down up to 2 pts 1 · down more 0', hm?(fy.opm>=fy.opmPrev?3:fy.opm>=fy.opmPrev-2?1:0):0, 3);
    add('Promoter holding, change over 1 year', num(f.promoterChange1y), num(f.promoterChange1y)?(f.promoterChange1y>0?'+':'')+f.promoterChange1y+' pts':'', 'Same or higher 3 · down up to 2 pts 1 · down more 0', num(f.promoterChange1y)?(f.promoterChange1y>=0?3:f.promoterChange1y>=-2?1:0):0, 3);
    h += '<h3>Worked out from the latest figures'+(f.latestQuarter?' <span class="dim small">quarter to '+esc(f.latestQuarter)+'</span>':'')+'</h3>'
      + '<table class="pb-t"><thead><tr><th>Input</th><th class="n">Figure</th><th class="n">Points</th></tr></thead><tbody>'+rowsD.join('')+'</tbody></table>'
      + '<p class="pb-sum">'+(dm ? dp+' of '+dm+' points, scaled to 15 = <b>'+sc1(s.score)+'</b>' : 'No figures: set at half marks (7.5)')+'</p>';
    var qd = (f.quarters||[]).slice(-6);
    if(qd.length) h += '<h3>Last '+qd.length+' quarters <span class="dim small">Screener, ₹ cr</span></h3><table class="pb-t"><thead><tr><th>Quarter</th><th class="n">Sales</th><th class="n">Net profit</th><th class="n">OPM</th></tr></thead><tbody>'
      + qd.map(function(q){ return '<tr><td>'+esc(q.q)+'</td><td class="n">'+(num(q.sales)?IN0.format(q.sales):'—')+'</td><td class="n'+(num(q.netProfit)&&q.netProfit<0?' down':'')+'">'+(num(q.netProfit)?IN0.format(q.netProfit):'—')+'</td><td class="n">'+(num(q.opm)?q.opm+'%':'—')+'</td></tr>'; }).join('')+'</tbody></table>';
    h += '<p class="small dim">This pillar updates by itself with each data refresh; it is not set by hand.</p>';
  }
  h += '<p class="small dim pb-ft">'+(ol.reviewed?'Inputs reviewed '+dlong(ol.reviewed)+'. ':'')+'<button class="lnk small" data-pbopen="'+code+'">Open the stock panel</button></p>';
  var bg = pbHost();
  if(!bg.hidden && bg.innerHTML) {} else pilLast = document.activeElement;
  var nav = '<div class="pb-nav" role="tablist">'+OPILLARS.map(function(q){ return '<button class="'+(q.k===k?'on':'')+'" data-pill="'+code+'|'+q.k+'" aria-selected="'+(q.k===k)+'">'+q.l+' <small>'+Math.round(ol.P[q.k].score)+'</small></button>'; }).join('')+'</div>';
  bg.innerHTML = '<div class="pb" role="dialog" aria-modal="true" aria-label="'+esc(name)+': '+p.l+'">'+h.replace('</div><i class="pb-bar">', '</div>'+nav+'<i class="pb-bar">')+'</div>';
  bg.hidden = false; var cl = bg.querySelector('[data-pbclose]'); if(cl) cl.focus({preventScroll:true}); }
/* The pop-up layer shared by the outlook details (pillarBox) and the Watch today event cards (evBox). */
function pbHost(){
  var bg = $('pbox'); if(bg) return bg;
  bg = document.createElement('div'); bg.id = 'pbox'; bg.className = 'pb-bg'; bg.hidden = true; document.body.appendChild(bg);
  bg.addEventListener('click', function(e){ var t = e.target;
    if(t===bg || t.closest('[data-pbclose]')){ closePillar(); return; }
    var op = t.closest('[data-pbopen]'); if(op){ closePillar(); drawer(op.dataset.pbopen); return; }
    var pl = t.closest('[data-pill]'); if(pl){ var a = pl.dataset.pill.split('|'); pillarBox(a[0], a[1]); } });
  return bg; }

/* ---------- Watch today event cards: what happened, why, what it means for the position, and our view ---------- */
function movesFor(code){ return ((D.moves||{}).items||[]).filter(function(m){ return m.code===code; }); }   // newest first
function lastMove(code){ var q = live[code], d = q && q.t ? new Date((q.t+19800)*1000).toISOString().slice(0,10) : todayISO();
  return movesFor(code).filter(function(m){ return m.date===d; })[0] || null; }
var WHEN = {'before the open':'new', 'during market hours':'new', 'after the previous close':'new', 'previous day':'q', 'after the close':'warn', 'after this day':'warn'};
function evTime(t, day){ return !t ? '' : t.slice(0,10)===day ? t.slice(11,16) : dshort(t.slice(0,10))+' '+t.slice(11,16); }
function pxOn(code, date){   // closing price on or before a date, from the one-year history (which holds every other session)
  var y = ((D.trends||{}).stocks||{})[code]; if(!y || !y.t) return null; var k = -1;
  for(var i=0;i<y.t.length;i++){ if(y.t[i]<=date) k = i; else break; }
  return k<0 || !num(y.px[k]) ? null : {d:y.t[k], p:y.px[k]}; }
/* Why it moved: one sourced answer, labelled by how well it is supported, or a plain "no credible reason found". */
var WHYK = {reported:['add','Reason reported'], possible:['warn','Possible reason'], sector:['new','Sector move'], none:['q','No credible reason found']};
function whyBox(m, o){
  if(!m || !m.why) return '<h3>Why it moved</h3><p class="small dim">Not checked yet. Filings and news are read every 10 minutes on weekdays, 09:20 to 19:00.</p>';
  var w = m.why, k = WHYK[w.kind] || WHYK.none, h = '<h3>Why it moved</h3><div class="ev-why '+k[0]+'"><span class="pill '+k[0]+'">'+k[1]+'</span>';
  if(w.kind==='none') h += '<p>No filing, large deal or story from a recognised news outlet explains this move'+(m.missing && m.missing.length ? ' so far. Could not reach: '+esc(m.missing.join(', '))+'.' : '.')+'</p>';
  else h += '<p class="ev-big">'+(w.url?'<a href="'+esc(w.url)+'" target="_blank" rel="noopener">'+esc(w.text)+'</a>':esc(w.text))+'</p><p class="small dim">'+esc(w.src)+(w.t && w.by!=='index' && w.by!=='exchange' ? ' · '+dshort(w.t.slice(0,10))+', '+w.t.slice(11,16) : '')+'</p>'
    + (w.kind==='possible' ? '<p class="small">'+(w.theme ? 'This story is about the sector and does not name '+esc(o.name)+' in its headline.' : 'It came out close to the move, but no source we found says it was the cause.')+'</p>' : '');
  h += '</div>';
  var fl = m.filings.filter(function(x){ return !ROUTINE.test(x.title+' '+(x.text||'')) && x.url!==w.url; }), nw = m.news.filter(function(x){ return x.url!==w.url && !x.stale; }).slice(0,4);
  if(fl.length) h += '<h3>Company filings <span class="dim small">NSE</span></h3><ul class="ev-l">'+fl.map(function(x){ var late = x.when==='after the close';
      return '<li><span class="ev-t">'+evTime(x.t, m.date)+'</span> <a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.sum||(x.text && x.text.length>60 ? x.text : x.title))+'</a>'+(late?'<div class="small dim">Filed after trading ended that day.</div>':'')+'</li>'; }).join('')+'</ul>';
  if(nw.length) h += '<h3>'+(w.kind==='none' ? 'News around that day <span class="dim small">does not explain the move</span>' : 'More coverage')+'</h3><ul class="ev-l">'+nw.map(function(x){
      return '<li><span class="ev-t">'+evTime(x.t, m.date)+'</span> <a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.title)+'</a> <span class="dim small">'+esc(x.source||'')+'</span></li>'; }).join('')+'</ul>';
  if(m.deals && m.deals.length) h += '<h3>Large deals that day <span class="dim small">NSE, net of same-day trading</span></h3><ul class="ev-l">'+m.deals.map(function(x){
      return '<li><span class="pill '+(x.side==='BUY'?'add':'exit')+'">'+(x.side==='BUY'?'Bought':'Sold')+'</span> '+esc(x.client)+': '+IN0.format(x.qty)+' shares at ₹'+px(x.price)+'</li>'; }).join('')+'</ul>';
  h += '<h3>How it compares</h3><div class="cells ev-cells">'+cell('Shares traded', num(m.volX)?m.volX.toFixed(1)+'× <small>its 20-day average</small>':'—')
    + cell(m.sector?esc(m.sector.name):'Sector index', m.sector?spc(m.sector.chg,2):'—')+cell('Nifty 50', spc(m.nifty,2))+cell('Smallcap 250', spc(m.smallcap,2))+'</div>'
    + '<p class="small dim">Last checked '+dshort(String(m.at||'').slice(0,10))+', '+String(m.at||'').slice(11,16)+'.</p>';
  return h; }
/* The company's latest real news, for context: exchange filings with a summary and stories from recognised outlets, last 45 days. */
function sameNews(a, b){ var w = function(s){ return (String(s).toLowerCase().match(/[a-z0-9]{4,}/g)||[]); }, x = w(a), y = w(b), n = x.filter(function(k){ return y.indexOf(k)>=0; }).length; return n >= 3 && n >= 0.5*Math.min(x.length, y.length); }
function recentNews(code, f, skip, shown){
  var t = todayISO(), kept = (shown||[]).map(function(s){ return {t:s}; }), L1 = (f.filings||[]).filter(function(x){ return x.date && x.summary && days(t, x.date)<=45 && !ROUTINE.test((x.title||'')+' '+x.summary); }).map(function(x){ return {d:x.date, t:x.summary, u:x.url, s:'Company filing'}; });
  var L2 = ((((D.news||{}).stocks||{})[code]||{}).items||[]).filter(function(x){ return x.date && days(t, x.date)<=45; }).map(function(x){ return {d:x.date, t:x.title, u:x.url, s:x.source}; });
  var all = L1.concat(L2).sort(function(a, b){ return a.d<b.d ? 1 : a.d>b.d ? -1 : 0; }).filter(function(x){ if(skip[x.u] || kept.some(function(k){ return (!k.d || days(k.d, x.d)<=3) && sameNews(k.t, x.t); })) return false; kept.push(x); return true; }).slice(0,5);
  return all.length ? '<h3>Latest company news <span class="dim small">for context, not given as the reason</span></h3><ul class="ev-l">'+all.map(function(x){
    return '<li><span class="ev-t">'+dshort(x.d)+'</span> <a href="'+esc(x.u)+'" target="_blank" rel="noopener">'+esc(x.t)+'</a> <span class="dim small">'+esc(x.s||'')+'</span></li>'; }).join('')+'</ul>' : ''; }
function evBox(spec){
  var a = spec.split('|'), type = a[0], code = a[1], R = rows(), o = R.rows.filter(function(x){ return x.code===code; })[0]; if(!o) return;
  var q = live[code] || {}, f = ((D.fundamentals||{}).stocks||{})[code] || {}, r = rec(code), m = M()[code] || {};
  var LBL = {move:'Big move', hi:'Near 52-week high', lo:'Near 52-week low', res:'Results', filing:'Filing'};
  var tone = type==='move' ? (o.chg>0?'add':'exit') : type==='hi' ? 'add' : type==='lo' ? 'exit' : type==='filing' ? 'q' : 'new';
  var dayPts = num(q.prev) && num(o.p) ? o.p - q.prev : null;
  var h = '<div class="pb-hd"><div><div class="ev-tags"><span class="pill '+tone+'">'+LBL[type]+'</span> '+callPill(r.call)+'</div>'
    + '<h2>'+esc(o.name)+'</h2><div class="pb-k">'+esc(code)+' · '+esc(o.sector)+'</div></div>'
    + '<div class="ev-px"><b>₹'+px(o.p)+'</b><div>'+(num(dayPts)?'<span class="'+(dayPts>=0?'up':'down')+'">'+(dayPts>=0?'▲ +':'▼ −')+px(Math.abs(dayPts))+'</span> · ':'')+spc(o.chg,2)+'</div>'
    + '<button class="x" data-pbclose aria-label="Close">'+icon('close')+'</button></div></div>';
  if(q.intraday && q.intraday.length>3) h += '<div class="ev-ch">'+spark(q.intraday, q.prev, 600, 64, 'chart')+'<div class="small dim">'+(SNAP?'As of '+String(SNAP.at).slice(11,16):'Today')
    +' · day ₹'+px(q.low)+' – ₹'+px(q.high)+(num(q.prev)?' · previous close ₹'+px(q.prev)+' (dashed)':'')+'</div></div>';

  if(type==='move'){
    h += whyBox(lastMove(code), o);
  } else if(type==='res'){
    var cal = ((D.calendar||{}).stocks||{})[code] || {}, rd = cal.date || o.res, past = rd && rd<=todayISO();
    h += '<h3>Results '+(past?'out on ':'due on ')+dlong(rd)+'</h3>';
    if(past){ var bp = pxOn(code, rd), nb = f.latestQuarter;
      h += '<div class="cells ev-cells">'+cell('Latest quarter', esc(nb||'—'))+cell('Sales vs a year ago', num(f.qSalesYoY)?spc(f.qSalesYoY,0):'—')
        + cell('Profit vs a year ago', num(f.qProfitYoY)?spc(f.qProfitYoY,0):'—') + cell('Price since', bp && num(o.p) ? spc(o.p/bp.p-1,1)+' <small>from ₹'+px(bp.p)+' on '+dshort(bp.d)+'</small>' : '—')+'</div>'
        + '<p class="small dim">Quarter figures are from Screener ('+(f.fetchedAt?'read '+dshort(f.fetchedAt):'not yet read')+'); if the latest quarter is older than these results, Screener has not updated yet.</p>'; }
    else h += '<p class="small">'+esc(cal.status||'Board meeting scheduled')+'. The last reported quarter is below.</p>';
    h += quarters(f);
    var rf = (f.filings||[]).filter(function(x){ return /result/i.test((x.title||'')+' '+(x.summary||'')); }).slice(0,3);
    if(rf.length) h += '<ul class="ev-l">'+rf.map(function(x){ return '<li><span class="ev-t">'+dshort(x.date)+'</span> <a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.summary||x.title)+'</a></li>'; }).join('')+'</ul>';
  } else if(type==='hi' || type==='lo'){
    var gap = type==='hi' ? (num(o.hi)?o.p/o.hi-1:null) : (num(o.lo)?o.p/o.lo-1:null);
    h += '<h3>'+(type==='hi'?'Close to its 52-week high':'Close to its 52-week low')+'</h3><div class="cells ev-cells">'
      + cell(type==='hi'?'From the high':'From the low', spc(gap,1)) + cell('vs 200-day avg', spc(m.vs200,0)) + cell('RSI', num(m.rsi)?Math.round(m.rsi):'—')
      + cell('1 month', spc(o.r1m,0)) + cell('3 months', spc(o.r3m,0)) + cell('1 year', spc(o.r1y,0)) + '</div>'
      + '';
  } else if(type==='filing'){
    var fl = (f.filings||[]).filter(function(n){ return n.date && days(todayISO(), n.date)<=2 && !ROUTINE.test((n.title||'')+' '+(n.summary||'')); });
    h += '<h3>New filings <span class="dim small">exchange, last 2 days</span></h3><ul class="ev-l">'+fl.map(function(x){ var bp = pxOn(code, x.date);
      return '<li><span class="ev-t">'+dshort(x.date)+'</span> <b>'+esc(x.summary||x.title)+'</b>'+(x.summary?'<div class="small dim">'+esc(String(x.title).replace(/^Announcement under Regulation 30 \(LODR\)-/i,''))+'</div>':'')
        + '<a class="small" href="'+esc(x.url)+'" target="_blank" rel="noopener">Filing</a>'+(bp && num(o.p) && bp.d<todayISO()?' <span class="small dim">· price since '+dshort(bp.d)+': </span>'+spc(o.p/bp.p-1,1):'')+'</li>'; }).join('')+'</ul>';
  }

  var skip = {}, lm = type==='move' ? lastMove(code) : null; if(lm){ if(lm.why && lm.why.url) skip[lm.why.url] = 1; lm.filings.concat(lm.news).forEach(function(x){ skip[x.url] = 1; }); }
  if(type!=='filing') h += recentNews(code, f, skip, lm ? [(lm.why||{}).text||''].concat(lm.filings.map(function(x){ return x.sum||x.text||x.title; })) : []);
  var past2 = movesFor(code).filter(function(x){ return !(type==='move' && x===lastMove(code)); }).slice(0,5);
  if(past2.length) h += '<h3>Earlier big moves <span class="dim small">last 120 days</span></h3><ul class="ev-l">'+past2.map(function(x){
    return '<li><span class="ev-t">'+dshort(x.date)+'</span>'+spc(x.chg,1)+' <span class="small">'+esc(x.read)+'</span></li>'; }).join('')+'</ul>';
  h += '<h3>Your position</h3><div class="cells ev-cells">'+cell('Units', IN0.format(o.qty))+cell('Avg cost', '₹'+px(o.avg))
    + cell('Today', o.dayPL!=null?sL(o.dayPL)+' <small>L</small>':'—')+cell('Gain / loss', sL(o.gl)+' <small>L</small> · '+spc(o.glp,1))+'</div>';
  if(num(o.hi) && num(o.lo)) h +='<div class="ev-rng"><span class="small dim">52-week</span>'+rangeBar(o)+'<span class="small dim">₹'+px(o.lo)+' – ₹'+px(o.hi)+'</span></div>';
  if(spec.split('|')[0]==='res') h += preResBox(r);
  if(r.thesis) h += '<h3>Your thesis '+callPill(r.call)+'</h3><p class="small">'+esc(thesisBody(r.thesis))+'</p>';
  h += '<div class="ev-ft"><button class="btn ghost" data-pbopen="'+code+'">Open full review ›</button></div>';
  var bg = pbHost(); if(bg.hidden || !bg.innerHTML) pilLast = document.activeElement;
  bg.innerHTML = '<div class="pb ev" role="dialog" aria-modal="true" aria-label="'+esc(o.name)+': '+LBL[type]+'">'+h+'</div>';
  bg.hidden = false; var cl = bg.querySelector('[data-pbclose]'); if(cl) cl.focus({preventScroll:true}); }

function closePillar(){ var b = $('pbox'); if(!b || b.hidden) return false; b.hidden = true; b.innerHTML = '';
  if(pilLast && document.contains(pilLast)) try{ pilLast.focus({preventScroll:true}); }catch(_){} return true; }
function scoreSec(R){
  var list = R.rows.filter(function(o){ return !unscored(o); }).sort(function(x, y){ var a = x.ol && num(x.ol.total) ? x.ol.total : -1, b = y.ol && num(y.ol.total) ? y.ol.total : -1; return b - a || y.val - x.val; });
  var lastRev = R.rows.map(function(o){ return o.ol && o.ol.reviewed || ''; }).sort().pop();
  var h = '<h2 id="s-score">Scorecard</h2><p class="sub">Every stock ranked by its <b>outlook</b> out of 100: what we expect from here, from our thesis and research'
    + (lastRev?' (reviewed '+dlong(lastRev)+')':'')+'. Click a stock to see how its score is worked out.'+notYet(R)+'</p>';
  h += '<div class="sbgrid">' + list.map(function(o, i){ var v = o.ol && num(o.ol.total) ? o.ol.total : null, on = !!scOpen[o.code];
      return '<button class="sbt '+(v==null?'na':olTone(v))+(on?' on':'')+'" data-scx="'+o.code+'" aria-expanded="'+on+'" title="'+(on?'Hide':'Show')+' how the score is worked out">'
        + '<span class="nm"><small class="rk">'+(i+1)+'</small>'+esc(o.name.length>28 ? o.name.replace(/\s*\(.*\)$/, '') : o.name)+'</span>'
        + '<b class="sc">'+(v==null?'—':v)+'<i class="cv" aria-hidden="true">'+(on?'▴':'▾')+'</i></b>'
        + '<span class="mt">'+pc(o.we,1)+' of equity · '+spc(o.glp,0)+'</span></button>'
        + (on ? scBreak(o) : ''); }).join('') + '</div>';
  h += '<details class="how"><summary>How the outlook is scored</summary><p>'+OPILLARS.map(function(p){ return '<b>'+p.l+'</b> ('+p.w+'): '+esc(p.t); }).join(' ')
    + '</p><p>The edge colour follows the score: green 75+, light green 60–74, amber 45–59, red under 45. Exit stocks are not scored and show —. The six-pillar track record from reported numbers is in each stock\'s panel.</p></details>';
  return h; }
function rangeBar(o){ var r = rangePos(o); if(r==null) return '<span class="dim">—</span>'; r = Math.max(0, Math.min(1, r));
  return '<span class="rng" title="Low ₹'+px(o.lo)+' · High ₹'+px(o.hi)+'"><i style="left:'+(r*100).toFixed(0)+'%"></i></span>'; }
function spark(a, prev, w, hh, cls){ var all = a.concat(prev||a[0]), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
  var y = function(v){ return hi===lo ? hh/2 : 1 + (hh-2) - (v-lo)/(hi-lo)*(hh-2); };
  var d = a.map(function(v, i){ return (i?'L':'M')+(i/(a.length-1)*w).toFixed(1)+' '+y(v).toFixed(1); }).join('');
  var c = a[a.length-1] >= (prev||a[0]) ? 'var(--up)' : 'var(--down)';
  return '<svg class="'+(cls||'spk')+'" viewBox="0 0 '+w+' '+hh+'" '+(cls?'preserveAspectRatio="none" style="width:100%;height:'+hh+'px"':'width="'+w+'" height="'+hh+'"')+' aria-hidden="true">'
    + (prev?'<line x1="0" x2="'+w+'" y1="'+y(prev).toFixed(1)+'" y2="'+y(prev).toFixed(1)+'" stroke="var(--rule-hi)" stroke-dasharray="2 2"/>':'')
    + '<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="1.3" vector-effect="non-scaling-stroke"/></svg>'; }

/* ---------- mix: sectors and where the gains and losses are ---------- */
var mixOpen = {};                                   // sectors opened to show their companies (kept across the one-minute repaint)
function mix(R){
  var s = {}; R.rows.forEach(function(o){ var x = s[o.sector] || (s[o.sector] = {v:0, c:0, n:0, list:[]}); x.v += o.val; x.c += o.cost||0; x.n++; x.list.push(o); });
  var ks = Object.keys(s).sort(function(a, b){ return s[b].v - s[a].v; }), mx = Math.max.apply(null, ks.map(function(k){ return s[k].v; }).concat(1));
  var g = R.rows.filter(function(o){ return num(o.gl); }).sort(function(a, b){ return b.gl - a.gl; });
  var top = g.slice(0,5).concat(g.slice(-5).filter(function(o){ return g.indexOf(o)>=5; })), gm = Math.max.apply(null, top.map(function(o){ return Math.abs(o.gl); }).concat(1));
  return '<h2 id="s-mix">Mix</h2><div class="mix"><div class="card"><h3>By sector, share of the book\'s equity</h3><div class="bars">'
    + ks.map(function(k){ var x = s[k], on = !!mixOpen[k];
      return '<button class="lnk sect" data-sect="'+esc(k)+'" aria-expanded="'+on+'" title="Show the companies in '+esc(k)+'"><span class="car">'+(on?'▾':'▸')+'</span> '+esc(k)+' <span class="dim small">'+x.n+'</span></button>'
        + '<span class="b" style="width:'+(x.v/mx*100).toFixed(1)+'%"></span><span class="v">'+pc(R.eq?x.v/R.eq:null)+' · '+spc(x.c?x.v/x.c-1:null,0)+'</span>'
        + (on ? '<div class="sect-list">'+x.list.sort(function(a, b){ return b.val - a.val; }).map(function(o){
            return '<div><button class="lnk" data-open="'+o.code+'">'+esc(o.name)+'</button><span class="v">'+pc(R.eq?o.val/R.eq:null)+' · '+spc(o.glp,0)+'</span></div>'; }).join('')+'</div>' : ''); }).join('')
    + '</div><p class="sub small">Click a sector to see its companies. Figures: share of the book\'s equity · gain or loss on cost.</p></div><div class="card"><h3>Biggest gains and losses, ₹ lakh</h3><div class="bars">'
    + top.map(function(o){ return '<button class="lnk" data-open="'+o.code+'">'+esc(o.name)+'</button><span class="b '+(o.gl<0?'neg':'pos')+'" style="width:'+(Math.abs(o.gl)/gm*100).toFixed(1)+'%"></span><span class="v">'+sL(o.gl)+'</span>'; }).join('')
    + '</div></div></div>'; }

/* ---------- history: stocks held and now fully sold (from the sells recorded in the book) ---------- */
function history(R){
  var H = Object.keys(R.P).map(function(k){ return R.P[k]; }).filter(function(p){ return p.qty<=0 && p.sQ>0; })
    .sort(function(a, b){ return a.sD<b.sD ? 1 : a.sD>b.sD ? -1 : a.name.localeCompare(b.name); });
  var h = '<h2 id="s-hist">History: stocks sold</h2><p class="sub">Stocks we held and have now sold in full. Average buy is the book\'s average cost; gain or loss is after the selling charges on the contract notes.</p>';
  if(!H.length) return h + '<p class="dim small">No stock sold in full yet.</p>';
  var tc = 0, tg = 0, tch = 0;
  h += '<div class="scroll"><table class="sheet hist"><thead><tr><th>Stock</th><th>Sold on</th><th class="n">Units sold</th><th class="n">Avg buy price (₹/share)</th><th class="n">Avg sell price (₹/share)</th><th class="n">G/L (₹ L)</th><th class="n">G/L %</th><th class="n">CMP (₹/share)</th><th class="n">Change since sold %</th></tr></thead><tbody>'
    + H.map(function(p){ var g = p.sV - p.sC - p.sCh, cmp = price(p.code), sp = p.sV/p.sQ; tc += p.sC; tg += g; tch += p.sCh;
      return '<tr><td class="sec"><b class="nm">'+esc(p.name)+'</b><span class="code">'+esc(p.code)+' · '+esc(p.sector||'')+'</span></td><td class="nowrap">'+dshort(p.sD)+'</td>'
        + '<td class="n">'+IN0.format(p.sQ)+'</td><td class="n">'+px(p.sC/p.sQ)+'</td><td class="n">'+px(p.sV/p.sQ)+'</td>'
        + '<td class="n">'+sL(g)+'</td><td class="n">'+spc(p.sC ? g/p.sC : null, 1)+'</td>'
        + '<td class="n">'+px(cmp)+'</td><td class="n">'+spc(num(cmp) && sp ? cmp/sp-1 : null, 1)+'</td></tr>'; }).join('')
    + '<tr class="tot"><td>Total ('+H.length+')</td><td></td><td></td><td></td><td></td><td class="n">'+sL(tg)+'</td><td class="n">'+spc(tc ? tg/tc : null, 1)+'</td><td></td><td></td></tr>';
  return h + '</tbody></table></div><p class="sub small">G/L = units × (avg sell price − avg buy price) − selling charges (₹'+IN0.format(tch)+' in all). CMP = current market price, live while NSE is open. Change since sold = CMP against your avg sell price: green means the price has risen since you sold, red means it has fallen.</p>';
}

/* ---------- before results: what this quarter has to show, written before the numbers (book.stocks[code].preRes) ---------- */
function preResBox(r){
  var p = r && r.preRes; if(!p || !(p.checks||[]).length) return '';
  return '<div class="prr"><h3>Before '+esc(p.q||'results')+' <span class="dim small">written '+dlong(p.asOf)+', before the numbers</span></h3>'
    + (p.base ? '<p class="small"><b>Year-ago base:</b> '+esc(p.base)+(p.baseSrc?' <span class="dim">('+esc(p.baseSrc)+')</span>':'')+'</p>' : '')
    + '<ol class="prr-l">'+p.checks.map(function(c){ return '<li><b>'+esc(c.t)+'.</b> '+esc(c.n||'')+(c.src?' <span class="dim small">'+esc(c.src)+'</span>':'')+'</li>'; }).join('')+'</ol>'
    + (p.price ? '<p class="small"><b>Price going in:</b> '+esc(p.price)+'</p>' : '')
    + (p.confirm ? '<p class="small"><span class="up">Confirms the thesis:</span> '+esc(p.confirm)+'</p>' : '')
    + (p.breaks ? '<p class="small"><span class="down">Breaks it:</span> '+esc(p.breaks)+'</p>' : '') + '</div>';
}

/* ---------- review drawer ---------- */
function drawer(code, keep){
  var R = rows(), o = R.rows.filter(function(x){ return x.code===code; })[0];
  var P = R.P[code];
  if(!o && !(P)){ closeDrawer(); return; }
  if(!o){ o = {code:code, name:P.name, sector:P.sector, qty:0, p:price(code), val:0, cost:0, avg:null, gl:null, glp:null, w:0, we:0, call:'', note:'', realised:P.realised}; }
  openCode = code;
  var r = rec(code), f = ((D.fundamentals||{}).stocks||{})[code]||{}, m = M()[code]||{}, pl = ((D.pledges||{}).stocks||{})[code];
  var box = $('drawer');
  if(!box){ box = document.createElement('div'); box.id = 'drawer'; box.className = 'drawer'; box.setAttribute('role','dialog'); box.setAttribute('aria-label','Stock review');
    document.body.appendChild(box); box.addEventListener('click', drawerClick); box.addEventListener('input', drawerInput); box.addEventListener('change', drawerInput); }
  if(keep && box.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){ paintHead(box, o); return; }
  var news = ((((D.news||{}).stocks||{})[code]||{}).items||[]).filter(function(n){ return !staleHead(n.title, todayISO()); }).slice(0,8), fil = (f.filings||[]).filter(function(x){ return !ROUTINE.test(x.title||''); }).slice(0,8);
  var heg = (code==='HEG' || code==='HEGRAPHITE') ? hegBlock(R) : '';
  var h = '<div class="dh"><div><div class="dn">'+esc(o.name)+'</div><div class="code">'+esc(code)+' · '+esc(o.sector)+(num(f.mcap)?' · ₹'+IN0.format(f.mcap)+' cr market cap':'')+'</div></div>'
    + '<button class="x" data-close aria-label="Close the review">'+icon('close')+'</button></div><div class="px" id="dpx"></div>'
    + '<div class="cells">' + cell('Holding', IN0.format(o.qty)+' sh') + cell('Value', '₹'+L(o.val)+' L') + cell('Weight', pc(o.w,2)+' <small>of ICICI</small>')
    + cell('Avg cost', '₹'+px(o.avg)) + cell('Gain', sL(o.gl)+' <small>L</small>') + cell('Gain %', spc(o.glp,1)) + '</div>'
    + (o.realised ? '<p class="small">Realised on trades recorded here: '+sLtxt(o.realised)+'</p>' : '')
    + (o.note ? '<p class="note">'+esc(o.note)+'</p>' : '') + heg;
  if(r.intro || o.biz || f.about) h += '<h3>About the company</h3><p class="intro">'+esc(r.intro || o.biz || f.about)+'</p>';
  h += '<h3>Call</h3>'
    + '<div class="calls" role="group" aria-label="Call">'+CALLS.map(function(c){ return '<button class="sbtn call-'+c.toLowerCase()+'" data-call="'+c+'" aria-pressed="'+(r.call===c)+'">'+c.toUpperCase()+'</button>'; }).join('')+'</div>'
    + fld('Thesis: why we own it', '<textarea data-k="thesis"'+(RO?' readonly':'')+' rows="3" placeholder="What has to go right, and by when">'+esc(r.thesis||'')+'</textarea>', 1)
    + fld('Sell if… (what would prove the thesis wrong)', '<textarea data-k="kill"'+(RO?' readonly':'')+' rows="2" placeholder="e.g. two quarters of falling margins; promoter selling; price below ₹…">'+esc(r.kill||'')+'</textarea>', 1);
  h += preResBox(r);
  var ol = o.ol || outlook(r.outlook, f);
  if(ol && ol.exit) h += '<h3>Outlook</h3><p class="small">Not scored: the thesis is broken.'+(ol.reviewed?' <span class="dim">Reviewed '+dlong(ol.reviewed)+'</span>':'')+'</p>';
  else if(ol){
    h += '<h3>Outlook '+ol.total+'<small class="dim">/100</small> <span class="pill '+ol.cls+'">'+ol.word+'</span></h3>'
      + (ol.reviewed?'<p class="small dim">Inputs reviewed '+dlong(ol.reviewed)+'</p>':'')
      + '<div class="scparts">'+OPILLARS.map(function(p){ var x = ol.P[p.k];
        return '<button class="scp pil" data-pill="'+code+'|'+p.k+'" title="Show the details behind '+p.l.toLowerCase()+'"><div class="hd"><span>'+p.l+'</span><b class="'+scCls(x.score, p.w)+'">'+Math.round(x.score)+'<small>/'+p.w+'</small></b></div><i class="scb" style="width:'+(x.score/p.w*100).toFixed(0)+'%"></i><div class="small">'+esc(x.v)+'</div><div class="more">Details ›</div></button>'; }).join('')+'</div>'
      + (ol.checks.length ? '<ul class="olchk">'+ol.checks.map(function(c){ var s = OCHK[c.s] ? c.s : 'watch';
          return '<li><span class="pill '+(s==='ok'?'add':s==='hit'?'exit':'warn')+'">'+OCHK[s][1]+'</span><span><b>'+esc(c.t)+'</b>'+(c.n?'<small class="dim">'+esc(c.n)+'</small>':'')+'</span></li>'; }).join('')+'</ul>' : ''); }
  if(o.sc) h += '<h3>Track record '+(o.sc.grade?o.sc.total+'<small class="dim">/100</small> ':'')+gradePill(o.sc)+' <span class="dim small">reported numbers</span></h3>' + scParts(o.sc);
  h += '<h3>Price, 1 year</h3>' + chart(code, o, r);
  h += '<h3>Numbers <span class="dim small">'+esc(f.basis||'')+(f.fetchedAt?' · Screener '+dshort(f.fetchedAt):'')+'</span></h3><div class="cells">'
    + cell('P/E', num(f.pe)?f.pe.toFixed(1):'—') + cell('P/B', num(f.pb)?f.pb.toFixed(1):'—') + cell('ROCE', num(f.roce)?f.roce+'%':'—')
    + cell('ROE', num(f.roe)?f.roe+'%':'—') + cell('Debt/equity', num(f.debtEquity)?f.debtEquity:'—') + cell('OPM', num(f.opm)?f.opm+'%':'—')
    + cell('Sales TTM', num(f.salesGrowthTTM)?spc(f.salesGrowthTTM/100,0):'—') + cell('Profit TTM', num(f.profitGrowthTTM)?spc(f.profitGrowthTTM/100,0):'—')
    + cell('Profit 3y CAGR', num(f.profitGrowth3y)?f.profitGrowth3y+'%':'—') + cell('vs 200-day', spc(m.vs200,0)) + cell('RSI', num(m.rsi)?Math.round(m.rsi):'—') + cell('Beta', num(m.beta)?m.beta:'—')
    + cell('Promoters', num(f.promoter)?f.promoter+'%'+(num(f.promoterChange1y)&&f.promoterChange1y?' <small>('+(f.promoterChange1y>0?'+':'')+f.promoterChange1y+' in 1y)</small>':''):'—')
    + cell(pl && pl.kind==='encumbrance' ? 'Encumbered' : 'Pledged', !pl || !num(pl.pct) ? '<span class="dim">not recorded</span>'
        : '<span class="'+(pl.pct>=25?'down':'')+'">'+(pl.pct ? (+pl.pct).toFixed(pl.pct<10?2:pl.pct%1?1:0)+'%' : 'none')+'</span>'+(pl.pct?' <small>of promoter stake</small>':''))
    + cell('FII / DII', (num(f.fii)?f.fii+'%':'—')+' / '+(num(f.dii)?f.dii+'%':'—')) + cell('Div. yield', num(f.divYield)?f.divYield+'%':'—')
    + '</div>' + (pl && pl.pct ? '<p class="small"><b class="'+(pl.pct>=25?'down':'')+'">'+(pl.kind==='encumbrance'?'Encumbrance':'Pledge')+':</b> '+esc(pl.note||'')
        +' <span class="dim">'+esc(pl.source||'')+(pl.asOf?', as of '+dshort(pl.asOf):'')+(pl.check?'; check against the shareholding filing':'')+'</span></p>' : '') + quarters(f);
  var cal = ((D.calendar||{}).stocks||{})[code];
  if(cal && cal.date) h += '<p class="small"><b>Results:</b> '+dlong(cal.date)+' ('+esc(cal.status||'')+')</p>';
  if(fil.length) h += '<h3>Filings</h3><ul class="list">'+fil.map(function(x){ return '<li><span class="dim">'+dshort(x.date)+'</span> <a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.title)+'</a>'+(x.summary?'<div class="small dim">'+esc(x.summary)+'</div>':'')+'</li>'; }).join('')+'</ul>';
  if(news.length) h += '<h3>News</h3><ul class="list">'+news.map(function(x){ return '<li><span class="dim">'+dshort(x.date)+'</span> <a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.title)+'</a> <span class="dim small">'+esc(x.source||'')+'</span></li>'; }).join('')+'</ul>';
  var opening = box.hidden || !box.innerHTML;
  box.innerHTML = h; box.hidden = false; paintHead(box, o);
  if(opening){ lastFocus = document.activeElement; box.setAttribute('tabindex','-1'); box.focus({preventScroll:true}); }   // keyboard users land in the review; Esc returns them
  document.querySelectorAll('.sheet tr[data-open]').forEach(function(x){ x.classList.toggle('on', x.dataset.open===code); });
}
function paintHead(box, o){ var q = live[o.code], el = box.querySelector('#dpx'); if(!el) return;
  el.innerHTML = '<span class="big">₹'+px(o.p)+'</span> '+spc(o.chg,2)+' <span class="dim small">'+(q?(SNAP?'as of '+String(SNAP.at).slice(11,16):'live')+' · day ₹'+px(q.low)+' – ₹'+px(q.high):'last close')+'</span>'
    + (num(o.stop)?' <span class="pill exit">stop ₹'+px(o.stop)+(o.p?' ('+pc(o.stop/o.p-1,0)+')':'')+'</span>':'')
    + (num(o.target)?' <span class="pill add">target ₹'+px(o.target)+(o.p?' (+'+pc(o.target/o.p-1,0)+')':'')+'</span>':''); }
function cell(l, v){ return '<div><span>'+l+'</span><b>'+v+'</b></div>'; }
function fld(l, inner, wide){ return '<label class="f'+(wide?' wide':'')+'"><span class="fl">'+l+'</span>'+inner+'</label>'; }
function hegBlock(R){
  var a = R.rows.filter(function(x){ return x.code==='HEG'; })[0], b = R.rows.filter(function(x){ return x.code==='HEGRAPHITE'; })[0]; if(!a || !b) return '';
  var v = a.val+b.val, c = (a.cost||0)+(b.cost||0);
  return '<p class="note"><b>HEG, both companies together</b> (demerger, record date 7-Sep-2026): HEG Advanced Materials ₹'+L(a.val)+' L + HEG Ltd (graphite) ₹'+L(b.val)+' L = <b>₹'+L(v)+' L</b> on ₹'+L(c)+' L cost, '+sLtxt(v-c)+' ('+(c?((v/c-1)*100).toFixed(1)+'%':'—')+').</p>'; }
function quarters(f){
  var q = (f.quarters||[]).slice(-6); if(!q.length) return '';
  var mx = Math.max.apply(null, q.map(function(x){ return Math.abs(x.netProfit||0); }).concat(1)), ms = Math.max.apply(null, q.map(function(x){ return Math.abs(x.sales||0); }).concat(1));
  return '<div class="scroll" style="margin-top:8px"><table><thead><tr><th>Quarter</th><th class="n">Sales ₹ cr</th><th></th><th class="n">Profit ₹ cr</th><th></th><th class="n">OPM</th></tr></thead><tbody>'
    + q.map(function(x){ return '<tr><td>'+esc(x.q)+'</td><td class="n">'+(num(x.sales)?IN0.format(x.sales):'—')+'</td><td><span class="qb" style="width:'+(Math.abs(x.sales||0)/ms*70)+'px"></span></td>'
      + '<td class="n '+((x.netProfit||0)<0?'down':'')+'">'+(num(x.netProfit)?IN0.format(x.netProfit):'—')+'</td><td><span class="qb '+((x.netProfit||0)<0?'neg':'')+'" style="width:'+(Math.abs(x.netProfit||0)/mx*70)+'px"></span></td>'
      + '<td class="n">'+(num(x.opm)?x.opm+'%':'—')+'</td></tr>'; }).join('') + '</tbody></table></div>'; }
function chart(code, o, r){
  var y = ((D.trends||{}).stocks||{})[code], q = live[code];
  if(!y || !y.px || y.px.length<5){
    var why = code==='HEGRAPHITE' ? 'listed only days ago' : M()[code] && M()[code].days<=1 ? 'Yahoo keeps no history for NSE SME stocks' : 'not yet fetched';
    return '<p class="dim small">No year of price history ('+why+').'+(q && q.intraday && q.intraday.length>3 ? ' Today so far:</p>'+spark(q.intraday, q.prev, 300, 60, 'chart') : '</p>'); }
  var W = 560, H = 190, pl = 6, pr = 54, pt = 8, pb = 18, n = y.px.length;
  var vals = y.px.concat(y.d50||[], y.d200||[], [o.avg, r.stop, r.target].filter(num)).filter(num), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = (hi-lo)*0.06; lo -= pad; hi += pad;
  var X = function(i){ return pl + i/(n-1)*(W-pl-pr); }, Y = function(v){ return pt + (hi-v)/(hi-lo)*(H-pt-pb); };
  var path = function(a){ var d = '', on = false; (a||[]).forEach(function(v, i){ if(!num(v)){ on = false; return; } d += (on?'L':'M')+X(i).toFixed(1)+' '+Y(v).toFixed(1); on = true; }); return d; };
  var hl = function(v, c, lab){ if(!num(v)) return ''; var yy = Y(v).toFixed(1); return '<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+yy+'" y2="'+yy+'" stroke="'+c+'" stroke-dasharray="4 3"/><text x="'+(W-pr+4)+'" y="'+(+yy+3.5)+'" fill="'+c+'" font-size="10.5">'+lab+'</text>'; };
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(o.name)+' price over one year with 50- and 200-day averages">'
    + '<path d="'+path(y.d200)+'" fill="none" stroke="var(--warn)" stroke-width="1.2" opacity=".85"/><path d="'+path(y.d50)+'" fill="none" stroke="var(--muted)" stroke-width="1.2"/>'
    + '<path d="'+path(y.px)+'" fill="none" stroke="var(--accent)" stroke-width="1.8"/>' + hl(o.avg, 'var(--ink-2)', 'cost') + hl(r.stop, 'var(--down)', 'stop') + hl(r.target, 'var(--up)', 'target')
    + '<text x="'+pl+'" y="'+(H-4)+'" fill="var(--muted)" font-size="10.5">'+esc(dlong(y.t[0]))+'</text><text x="'+(W-pr)+'" y="'+(H-4)+'" fill="var(--muted)" font-size="10.5" text-anchor="end">'+esc(dlong(y.t[n-1]))+'</text>'
    + '<text x="'+(W-pr+4)+'" y="'+(pt+8)+'" fill="var(--muted)" font-size="10.5">₹'+IN0.format(hi)+'</text><text x="'+(W-pr+4)+'" y="'+(H-pb)+'" fill="var(--muted)" font-size="10.5">₹'+IN0.format(lo)+'</text></svg>'
    + '<div class="leg"><span><i style="background:var(--accent)"></i>Price</span><span><i style="background:var(--muted)"></i>50-day</span><span><i style="background:var(--warn)"></i>200-day</span><span><i class="dash"></i>cost, stop, target</span></div>'; }
function closeDrawer(){ openCode = null; var b = $('drawer'), had = b && !b.hidden; if(b){ b.hidden = true; b.innerHTML = ''; }
  if(had && lastFocus && document.contains(lastFocus)) try{ lastFocus.focus({preventScroll:true}); }catch(_){}
  document.querySelectorAll('.sheet tr.on').forEach(function(x){ x.classList.remove('on'); }); }
function drawerClick(e){
  var t = e.target, r = openCode && rec(openCode);
  if(t.closest('[data-close]')){ closeDrawer(); return; }
  var cb = t.closest('[data-call]'); if(cb){ if(RO || r.call===cb.dataset.call) return; r.call = cb.dataset.call; r.reviewed = todayISO(); changed(true); paint(); drawer(openCode); return; }
}
function drawerInput(e){
  var t = e.target, k = t.dataset && t.dataset.k; if(!k || RO) return;
  if(e.type==='input' && t.tagName==='SELECT') return;
  var r = rec(openCode), v = t.value;
  if(k==='stop' || k==='target') r[k] = v==='' ? null : parseFloat(v);
  else if(k==='conv') r.conv = v ? +v : null;
  else r[k] = v;
  r.reviewed = todayISO(); changed(e.type==='change');
  if(e.type==='change' && /^(stop|target|conv|reviewBy)$/.test(k)) paint();
}

/* ---------- watchlist ---------- */
var wSugg = [], wPick = null, wTimer = null, wSeq = 0;
function lookup(q){ return fetch('/api/lookup?q='+encodeURIComponent(q), {cache:'no-store'}).then(function(r){ return r.json(); }).then(function(j){ return j.matches||[]; }); }
function wListFill(){ var dl = $('w-list'); if(dl) dl.innerHTML = wSugg.map(function(m){ return '<option value="'+esc(m.name+' ('+m.sym+')')+'"></option>'; }).join(''); }
document.addEventListener('input', function(e){ if(e.target.id!=='w-sym') return;
  var v = e.target.value.trim(); clearTimeout(wTimer);
  if(v.length<2 || /\(([A-Z0-9&._-]+)\)$/.test(v)) return;
  wTimer = setTimeout(function(){ var n = ++wSeq; lookup(v).then(function(m){ if(n===wSeq){ wSugg = m; wListFill(); } }).catch(function(){}); }, 300); });
function wAdd(m){
  if(book.watch.some(function(w){ return w.sym===m.sym; })){ alert((m.name||m.sym)+' is already on the watchlist.'); return; }
  var b = parseFloat($('w-buy').value);
  book.watch.push({sym:m.sym, name:m.name||'', sector:($('w-sec').value||'').trim(), buy:num(b)?b:null, why:($('w-why').value||'').trim(), added:todayISO()});
  ['w-sym','w-sec','w-buy','w-why'].forEach(function(id){ $(id).value = ''; }); wPick = null; wSugg = [];
  changed(true); paint(); pull(); }
function wResolve(v){
  var pm = v.match(/^(.*)\s\(([A-Z0-9&._-]+)\)$/);                 // picked from the suggestions: "Polycab India Limited (POLYCAB)"
  if(pm){ var hit = wSugg.filter(function(m){ return m.sym===pm[2]; })[0]; wAdd(hit || {sym:pm[2], name:pm[1]}); return; }
  var up = v.toUpperCase().replace(/\.NS$/,'');
  lookup(v).then(function(ms){
    var exact = ms.filter(function(m){ return m.sym===up; })[0];
    if(exact){ wAdd(exact); return; }
    if(ms.length===1){ wAdd(ms[0]); return; }
    if(!ms.length && /^[A-Z0-9][A-Z0-9&._-]{0,24}$/.test(up) && v===v.toUpperCase()){ wAdd({sym:up, name:''}); return; }   // a symbol the search does not know (e.g. some SME stocks)
    wPick = ms; paint();
  }).catch(function(){                                              // lookup unavailable: accept a plain symbol as before
    if(/^[A-Z0-9][A-Z0-9&._-]{0,24}$/.test(up)) wAdd({sym:up, name:''}); else alert('Could not look the name up just now. Enter the NSE symbol, e.g. POLYCAB.'); }); }
function watchlist(){
  var W = book.watch;
  var h = '<h2 id="s-watch">Watchlist: ideas to add</h2><p class="sub">Candidates you are tracking before buying, with live prices; they appear under NEWS when they reach your buy level. Type the stock\'s name or its NSE symbol and pick from the suggestions (an NSE SME symbol ends in -SM, e.g. QLINE-SM). Record the first buy from the row to bring a stock into the book.</p>'
    + '<div class="controls"><input type="text" id="w-sym" list="w-list" autocomplete="off" placeholder="Stock name or NSE symbol, e.g. Polycab" style="width:260px"><datalist id="w-list">'
    + wSugg.map(function(m){ return '<option value="'+esc(m.name+' ('+m.sym+')')+'"></option>'; }).join('')+'</datalist>'
    + '<input type="text" id="w-sec" placeholder="Sector (optional)" style="width:150px"><input type="number" id="w-buy" placeholder="Buy below ₹" style="width:120px">'
    + '<input type="text" id="w-why" placeholder="Why it could earn a place" style="flex:1;min-width:180px"><button class="btn" data-wadd>Add</button></div>'
    + (wPick ? '<div class="controls"><span class="small">'+(wPick.length ? 'Which one did you mean?' : 'No listed stock matches that name. Check the spelling or use the NSE symbol.')+'</span> '
      + wPick.map(function(m, i){ return '<button class="btn ghost sm" data-wpick="'+i+'">'+esc(m.name)+' <span class="dim">'+esc(m.sym)+'</span></button>'; }).join(' ')+'</div>' : '');
  if(!W.length) return h + '<p class="empty">Nothing on the watchlist yet.</p>';
  return h + '<div class="scroll"><table><thead><tr><th>Stock</th><th class="n">Price ₹</th><th class="n">Today</th><th class="n">Buy below ₹</th><th class="n">Gap</th><th class="n">52-week</th><th>Why</th><th>Added</th><th></th></tr></thead><tbody>'
    + W.map(function(w, i){ var q = live[w.sym] || {}, p = q.price, gap = num(p) && num(w.buy) ? p/w.buy-1 : null;
      return '<tr><td class="sec">'+esc(w.name || q.name || w.sym)+'<span class="code">'+esc(w.sym)+(w.sector?' · '+esc(w.sector):'')+'</span></td><td class="n">'+px(p)+'</td><td class="n">'+spc(q.chg,2)+'</td>'
        + '<td class="n">'+(num(w.buy)?px(w.buy):'—')+'</td><td class="n">'+(gap==null?'—':gap<=0?'<span class="pill add">in zone</span>':pc(gap,1)+' above')+'</td>'
        + '<td class="n">'+(num(q.lo52)?px(q.lo52)+' – '+px(q.hi52):'—')+'</td><td class="small">'+esc(w.why||'')+'</td><td class="nowrap small dim">'+dshort(w.added)+'</td>'
        + '<td class="nowrap"><button class="btn ghost sm" data-wbuy="'+i+'">Bought</button> <button class="lnk small" data-wdel="'+i+'">remove</button></td></tr>'; }).join('')
    + '</tbody></table></div>'; }

/* ---------- events ---------- */
document.addEventListener('click', function(e){
  var t = e.target;
  if(t.closest('#pbox')) return;
  var pil = t.closest('[data-pill]'); if(pil){ var pa = pil.dataset.pill.split('|'); pillarBox(pa[0], pa[1]); return; }
  if(t.closest('#drawer')) return;
  var a = t.closest('[data-act]'); if(a){ var k = a.dataset.act;
    if(k==='refresh') startRefresh(); else if(k==='csv') csv();
    else if(k==='theme'){ var l = document.documentElement.getAttribute('data-theme')!=='light'; document.documentElement.setAttribute('data-theme', l?'light':'dark'); try{ localStorage.setItem('iclb.theme', l?'light':'dark'); }catch(_){} }
    return; }
  if(!app.contains(t)) return;
  var s = t.closest('[data-sort]'); if(s){ var key = s.dataset.sort; ui.dir = ui.sort===key ? -ui.dir : (/^(name|call|res)$/.test(key) ? 1 : -1); ui.sort = key; lsSet('iclb.ui.v1', ui); paint(); return; }
  var sx = t.closest('[data-scx]'); if(sx){ var sxc = sx.dataset.scx; if(scOpen[sxc]) delete scOpen[sxc]; else scOpen[sxc] = 1; paint();
    var b2 = document.querySelector('[data-scx="'+sxc+'"]'); if(b2) b2.focus({preventScroll:true}); return; }
  var cm = t.closest('[data-colmore]'); if(cm){ var ck = cm.dataset.colmore; if(colOpen[ck]) delete colOpen[ck]; else colOpen[ck] = 1; paint(); return; }
  var ss = t.closest('[data-scsort]'); if(ss){ var sk2 = ss.dataset.scsort; scSort = {k:sk2, d: scSort.k===sk2 ? -scSort.d : (sk2==='name'?1:-1)}; paint(); return; }
  var sc = t.closest('[data-sect]'); if(sc){ var sk = sc.dataset.sect; if(mixOpen[sk]) delete mixOpen[sk]; else mixOpen[sk] = 1; paint(); return; }
  var g = t.closest('[data-grp]'); if(g){ var hd = ui.hide || (ui.hide = []), i = hd.indexOf(g.dataset.grp); if(i<0) hd.push(g.dataset.grp); else hd.splice(i,1); lsSet('iclb.ui.v1', ui); paint(); return; }
  if(t.closest('input,select,textarea,a')) return;
  var evi = t.closest('[data-ev]'); if(evi){ evBox(evi.dataset.ev); return; }
  if(RO &&t.closest('[data-wadd],[data-wpick],[data-wdel],[data-wbuy]')) return;
  if(t.closest('[data-wadd]')){ var v = ($('w-sym').value||'').trim();
    if(v.length<2){ alert('Type the stock\'s name or NSE symbol, e.g. Polycab.'); return; }
    wResolve(v); return; }
  var wp = t.closest('[data-wpick]'); if(wp){ wAdd(wPick[+wp.dataset.wpick]); return; }
  var wd = t.closest('[data-wdel]'); if(wd){ book.watch.splice(+wd.dataset.wdel, 1); changed(true); paint(); return; }
  var wb = t.closest('[data-wbuy]'); if(wb){ var w = book.watch[+wb.dataset.wbuy], q = live[w.sym]||{};
    var qty = parseFloat(prompt('Shares of '+w.sym+' bought:', '')); if(!(qty>0)) return;
    var pr = parseFloat(prompt('Price paid per share (₹):', q.price||'')); if(!(pr>0)) return;
    book.trades.push({d:todayISO(), code:w.sym, name:w.name||q.name||w.sym, sector:w.sector||'Other', side:'Buy', qty:qty, price:pr, charges:0});
    rec(w.sym).call = 'Hold'; rec(w.sym).thesis = rec(w.sym).thesis || w.why || ''; rec(w.sym).reviewed = todayISO();
    (rec(w.sym).journal = rec(w.sym).journal || []).push({d:todayISO(), t:'First buy: '+IN0.format(qty)+' @ ₹'+px(pr)+'. From the watchlist (added '+dlong(w.added)+').'});
    book.watch.splice(+wb.dataset.wbuy, 1); changed(true); paint(); drawer(w.sym); return; }
  var o = t.closest('[data-open]'); if(o){ drawer(o.dataset.open); }
});
app.addEventListener('input', function(e){ if(e.target.dataset.f==='q'){ ui.q = e.target.value; lsSet('iclb.ui.v1', ui); var pos = e.target.selectionStart; paint();
  var i = app.querySelector('[data-f="q"]'); if(i){ i.focus(); try{ i.setSelectionRange(pos,pos); }catch(_){} } } });
app.addEventListener('change', function(e){ var t = e.target;
  if(t.dataset.f && t.dataset.f!=='q'){ ui[t.dataset.f] = t.value; lsSet('iclb.ui.v1', ui); paint(); return; }
  });
document.addEventListener('keydown', function(e){
  if(e.key==='Escape'){ if(closePillar()) return; if(openCode) closeDrawer(); }
  if((e.key==='Enter' || e.key===' ') && e.target.dataset && e.target.dataset.ev){ e.preventDefault(); evBox(e.target.dataset.ev); return; }
  if(e.key==='Enter' && e.target.id==='w-sym'){ e.preventDefault(); var wb2 = document.querySelector('[data-wadd]'); if(wb2) wb2.click(); }
  if(e.key==='Enter' && e.target.id==='jin'){ e.preventDefault(); var b = document.querySelector('[data-jadd]'); if(b) b.click(); } });

/* ---------- saving ---------- */
var RO = false;                                     // read-only copy opened through a share link: nothing is saved or refreshed
function changed(now){ if(RO) return; saveState = 'saving'; tools(); clearTimeout(saveTimer); saveTimer = setTimeout(save, now ? 50 : 700); }
function save(){
  fetch('/api/book', {method:'POST', headers:{'Content-Type':'application/json', 'X-Book':'1'}, body:JSON.stringify(book)})
    .then(function(r){ return r.json().then(function(j){ if(!r.ok || !j.ok) throw new Error(j.error||('HTTP '+r.status)); return j; }); })
    .then(function(j){ book.updated = j.updated; saveState = 'saved'; try{ localStorage.removeItem('iclb.draft'); }catch(_){} tools(); })
    .catch(function(){ var d = JSON.parse(JSON.stringify(book)); d.updatedLocal = new Date().toISOString(); lsSet('iclb.draft', d); saveState = 'err'; tools(); });
}

/* ---------- live prices, refresh, data ---------- */
function liveCodes(){ var R = rows(); return R.rows.map(function(o){ return o.code; }).concat(Object.keys(R.P).filter(function(k){ return R.P[k].qty<=0 && R.P[k].sQ>0; }), others().map(function(o){ return o.code; }), TAPE.map(function(t){ return t[0]; }), book.watch.map(function(w){ return w.sym; })); }
function pull(){
  fetch('/api/live?codes='+encodeURIComponent(liveCodes().join(',')), {cache:'no-store'}).then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
    .then(function(j){ var q = j.quotes||{}, n = 0; Object.keys(q).forEach(function(k){ if(q[k]){ live[k] = q[k]; n++; } }); liveAt = new Date(); liveErr = n ? null : 'none'; paint(); })
    .catch(function(e){ liveErr = String(e); paint(); });
}
function loadData(first){
  return fetch('/api/data', {cache:'no-store'}).then(function(r){ return r.json(); }).then(function(j){
    D = j; stampNow = j.stamp; RO = !!j.readonly; document.documentElement.classList.toggle('ro', RO);
    if(first){ book = norm(j.book);
      var dr = RO ? null : lsGet('iclb.draft', null);
      if(dr && dr.updatedLocal && (!book.updated || dr.updatedLocal > book.updated) && confirm('Some changes made on '+new Date(dr.updatedLocal).toLocaleString()+' were not saved to the book. Save them now?')){ book = norm(dr); changed(true); }
    }
    paint(); });
}
function startRefresh(){
  fetch('/api/refresh', {method:'POST', headers:{'Content-Type':'application/json','X-Book':'1'}, body:JSON.stringify({mode:'quick'})})
    .then(function(r){ return r.json(); }).then(function(j){ rf = j.refresh; tools(); }).catch(function(){});
}
function status(){
  fetch('/api/status', {cache:'no-store'}).then(function(r){ return r.json(); }).then(function(j){
    var was = rf && rf.running, lrWas = JSON.stringify(D.lastRefresh); rf = j.refresh; D.lastRefresh = j.lastRefresh;
    if(j.stamp !== stampNow && !rf.running) loadData(false);
    else if(was !== rf.running || lrWas !== JSON.stringify(j.lastRefresh)) tools();
  }).catch(function(){});
}
function csv(){
  var R = rows(), cq = function(v){ v = v==null ? '' : String(v); return /[",\n]/.test(v) ? '"'+v.replace(/"/g,'""')+'"' : v; }, p2 = function(v){ return num(v) ? (v*100).toFixed(2) : ''; };
  var lines = [['Code','Stock','Sector','Qty','Price','Today %','Weight % ICICI','Value Rs','Avg cost','Cost Rs','G/L Rs','G/L %','1M %','3M %','1Y %','vs 200-day %','P/E','ROCE %','Track record','Grade','Outlook','Call','Conviction','Stop','Target','Review by','Thesis','Sell if'].join(',')]
    .concat(R.rows.map(function(o){ var r = book.stocks[o.code]||{};
      return [o.code,o.name,o.sector,o.qty,o.p,p2(o.chg),p2(o.w),Math.round(o.val),o.avg&&o.avg.toFixed(2),Math.round(o.cost||0),Math.round(o.gl||0),p2(o.glp),p2(o.r1m),p2(o.r3m),p2(o.r1y),p2(o.vs200),o.pe,o.roce,o.score,o.sc&&o.sc.grade,o.ol&&o.ol.total,o.call&&o.call.toUpperCase(),o.conv,o.stop,o.target,r.reviewBy,r.thesis,r.kill].map(cq).join(','); }));
  dl('icici-live-book-'+todayISO()+'.csv', lines.join('\r\n')); }
function dl(name, text){ var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿'+text], {type:'text/csv;charset=utf-8'})); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 500); }

/* ---------- boot ---------- */
loadData(true).then(function(){ pull(); status(); })
  .catch(function(e){ console.error(e);
    app.innerHTML = e instanceof TypeError && /fetch/i.test(e.message)
      ? '<div class="empty" style="margin-top:40px">The book\'s server is not running. Double-click <b>Start ICICI Live Book.bat</b> in the book\'s folder, then reload this page.</div>'
      : '<div class="empty" style="margin-top:40px">The book could not be drawn: '+esc(e && e.message)+'. Reload the page; if it persists, the details are in the browser console.</div>'; });
setInterval(function(){ if(document.visibilityState==='visible' && marketOpen()) pull(); }, 60000);
setInterval(function(){ if(document.visibilityState==='visible') status(); }, 8000);
document.addEventListener('visibilitychange', function(){ if(document.visibilityState==='visible' && book && (!liveAt || Date.now()-liveAt>55000)) pull(); });
})();
