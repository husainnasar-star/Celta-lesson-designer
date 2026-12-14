/* ===== TEXTKIT: the shared text library of the Teacher Lesson Studio =====
   RD = reading renderer (the same code as Reading lessons): sentences, chunks, phrases, word types, clauses.
   WR = writing engine: PEEL structure, linking words, mistakes, IELTS checks, quick offline analyser.
   The Writing tool loads this file and every writing lesson file carries a copy, so it works offline. */
/* ===== RD: reading renderer engine ===== */
const RD=(()=>{
 const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const POSG={NOUN:'noun',PROPN:'noun',PRON:'pron',VERB:'verb',AUX:'verb',ADJ:'adj',ADV:'adv',ADP:'prep',DET:'det',CCONJ:'conj',SCONJ:'conj',NUM:'num',PART:'part',INTJ:'other',X:'other',SYM:'other',PUNCT:null,SPACE:null};
 const POSN={noun:['noun','ot'],pron:['pronoun','olmosh'],verb:['verb','fe\'l'],adj:['adjective','sifat'],adv:['adverb','ravish'],prep:['preposition','predlog'],det:['a / the / this…','artikl, aniqlovchi'],conj:['joining word','bog\'lovchi'],num:['number','son'],part:['to / \'s','yuklama'],other:['other','boshqa']};
 const PHN={NP:['noun phrase','ot birikmasi'],VP:['verb','fe\'l'],PP:['preposition phrase','predlogli birikma'],ADJP:['adjective phrase','sifat'],ADVP:['adverb','ravish']};
 const PHS={NP:'N',VP:'V',PP:'P',ADJP:'Adj',ADVP:'Adv'};
 const CLN={coord:['and / but / so + clause','bog\'langan gap'],reason:['reason (because…)','sabab'],time:['time (when…)','vaqt'],condition:['condition (if…)','shart'],relative:['who / which / that…','aniqlovchi ergash gap'],that:['what someone says / thinks','to\'ldiruvchi gap'],contrast:['contrast (but / although)','zidlov'],purpose:['purpose (so that…)','maqsad'],result:['result (so)','natija'],sequence:['order (first, then…)','ketma-ketlik'],add:['adding (and)','qo\'shish'],choice:['choice (or)','tanlov']};
 const CLS={coord:'+ clause',reason:'reason',time:'time',condition:'condition',relative:'describes',that:'says / thinks',contrast:'contrast',purpose:'purpose',result:'result',sequence:'order',add:'adding',choice:'choice'};
 const LAYERS=[['text','Text'],['sent','Sentences'],['chunk','Chunks'],['phrase','Phrases'],['pos','Word types'],['clause','Clauses & links']];
 const HINT={text:'Tap a word to see the Uzbek of its chunk.',sent:'Each sentence starts with a capital letter and ends with . ? or !',chunk:'Read chunk by chunk. Tap a chunk for the Uzbek.',phrase:'Words that belong together. Tap a colour below to show only that kind.',pos:'Every word has a job. Tap a colour below to find all of them.',clause:'Dashed boxes = the parts of a long sentence. Coloured words link them.'};
 function sents(cfg){const out=[];(cfg.paras||[]).forEach((p,pi)=>p.sents.forEach((s,si)=>out.push({pi,si,s,n:out.length})));return out}
 function chunkIdx(s,k){let c=0;for(let j=0;j<s.chunks.length;j++)if(s.chunks[j]<=k)c=j;return c}
 function uzOf(cfg,pi,si,c){return (cfg.uz||{})[pi+'.'+si+'.'+c]||''}
 function tokHTML(s,k,ctx){const t=s.tokens[k];const g=POSG[t.pos];return `<span class="w" data-k="${k}"${g?` data-p="${g}" style="--pc:var(--${g})"`:''}>${esc(t.t)}</span>`}
 function nest(s,spans,open,close,ctx){/* spans: non-crossing [{s,e,...}] → nested HTML */
  const n=s.tokens.length,sorted=spans.slice().sort((a,b)=>a.s-b.s||b.e-a.e);let h='',stack=[],j=0;
  for(let k=0;k<n;k++){while(j<sorted.length&&sorted[j].s===k){h+=open(sorted[j]);stack.push(sorted[j]);j++}
   h+=tokHTML(s,k,ctx);
   while(stack.length&&stack[stack.length-1].e===k+1){stack.pop();h+=close()}
   h+=esc(s.tokens[k].ws)}
  while(stack.length){stack.pop();h+=close()}return h}
 function depth(spans){spans.forEach(a=>{a._d=0});const by=spans.slice().sort((a,b)=>(a.e-a.s)-(b.e-b.s));by.forEach(a=>{by.forEach(b=>{if(b!==a&&b.s<=a.s&&b.e>=a.e&&(b.e-b.s)>(a.e-a.s))b._d=Math.max(b._d,a._d+1)})})}
 function sentHTML(cfg,x,layer,st){const s=x.s,ctx={x};let inner='';
  if(layer==='sent'){let h='';const n=s.tokens.length;let first=s.tokens.findIndex(t=>t.pos!=='PUNCT');
   for(let k=0;k<n;k++){const t=s.tokens[k];let w=tokHTML(s,k);if(k===first)w=`<span class="rd-first">${w}</span>`;if(k===n-1&&/^[.?!]+$/.test(t.t))w=`<span class="rd-end">${esc(t.t)}</span>`;h+=w+esc(t.ws)}
   return `<span class="rd-s rd-sn" data-n="${x.n}"><span class="rd-num">${x.n+1}</span>${h}</span>`}
  if(layer==='chunk'){const b=s.chunks.concat([s.tokens.length]);for(let c=0;c<b.length-1;c++){let h='';for(let k=b[c];k<b[c+1];k++)h+=tokHTML(s,k)+(k<b[c+1]-1?esc(s.tokens[k].ws):'');
    inner+=`<span class="rd-ck ${uzOf(cfg,x.pi,x.si,c)?'uz':''}" data-c="${c}">${h}</span>`+(c<b.length-2?`<span class="rd-slash">/</span>`:'')+' '}}
  else if(layer==='phrase'){const sp=s.phrases.map(p=>({...p}));depth(sp);const f=st.filter;
   inner=nest(s,sp,p=>`<span class="rd-ph ${f&&f===p.type?'keep':''}" data-t="${p.type}" style="--pc:var(--${p.type});--d:${p._d}"><span class="rd-tag">${PHS[p.type]}</span>`,()=>'</span>')}
  else if(layer==='clause'){const L={};(s.links||[]).forEach(l=>L[l.i]=l.role);const f=st.filter;
   const sp=s.clauses.map(c=>({...c}));let h='';const n=s.tokens.length,sorted=sp.sort((a,b)=>a.s-b.s||b.e-a.e);let stack=[],j=0;
   for(let k=0;k<n;k++){while(j<sorted.length&&sorted[j].s===k){const c=sorted[j];h+=`<span class="rd-cl ${f&&f===c.type?'keep':''}" data-t="${c.type}" style="--cc:var(--c-${c.type})"><span class="rd-tag" style="--pc:var(--c-${c.type})">${esc(CLS[c.type]||c.type)}</span>`;stack.push(c);j++}
    let w=tokHTML(s,k);if(L[k])w=`<span class="rd-link ${f&&f===L[k]?'keep':''}" data-t="${L[k]}" style="--cc:var(--c-${L[k]})">${w}</span>`;h+=w;
    while(stack.length&&stack[stack.length-1].e===k+1){stack.pop();h+='</span>'}h+=esc(s.tokens[k].ws)}
   while(stack.length){stack.pop();h+='</span>'}inner=h}
  else{inner=s.tokens.map((t,k)=>tokHTML(s,k)+esc(t.ws)).join('')}
  return `<span class="rd-s" data-n="${x.n}">${inner}</span> `}
 function legend(layer,st,cfg){const chip=(key,col,name,uz)=>`<button class="rd-chip ${st.filter&&st.filter!==key?'off':''}" data-f="${key}" style="--c:${col}"><i></i>${name}<small>${uz}</small></button>`;
  let h='';const used=new Set();const all=sents(cfg);
  if(layer==='pos'){all.forEach(x=>x.s.tokens.forEach(t=>{const g=POSG[t.pos];if(g)used.add(g)}));h=Object.keys(POSN).filter(k=>used.has(k)).map(k=>chip(k,`var(--${k})`,POSN[k][0],POSN[k][1])).join('')}
  else if(layer==='phrase'){all.forEach(x=>x.s.phrases.forEach(p=>used.add(p.type)));h=Object.keys(PHN).filter(k=>used.has(k)).map(k=>chip(k,`var(--${k})`,`${PHS[k]} = ${PHN[k][0]}`,PHN[k][1])).join('')}
  else if(layer==='clause'){all.forEach(x=>{x.s.clauses.forEach(c=>used.add(c.type));(x.s.links||[]).forEach(l=>used.add(l.role))});h=Object.keys(CLN).filter(k=>used.has(k)).map(k=>chip(k,`var(--c-${k})`,CLN[k][0],CLN[k][1])).join('')}
  return `<div class="rd-legend">${h}<span class="rd-hint">${HINT[layer]}</span></div>`}
 function render(textEl,legendEl,cfg,st){const all=sents(cfg);let h='',pi=-1;
  all.forEach(x=>{if(x.pi!==pi){if(pi>=0)h+='</p>';h+='<p>';pi=x.pi}h+=sentHTML(cfg,x,st.layer,st)});h+='</p>';
  textEl.innerHTML=`<div class="rd-text L-${st.layer} ${st.filter?'filt':''}">${h}</div>`;
  if(st.layer==='pos'&&st.filter)textEl.querySelectorAll(`.w[data-p="${st.filter}"]`).forEach(w=>w.classList.add('keep'));
  if(legendEl)legendEl.innerHTML=legend(st.layer,st,cfg);
  textEl.classList.toggle('focus',!!st.focus);textEl.querySelectorAll('.rd-s').forEach(e=>e.classList.toggle('cur',+e.dataset.n===st.cur))}
 /* what to say when a word is tapped */
 function info(cfg,el,layer){const sEl=el.closest('.rd-s');if(!sEl)return'';const x=sents(cfg)[+sEl.dataset.n];const k=+el.dataset.k;const t=x.s.tokens[k];
  const c=chunkIdx(x.s,k),uz=uzOf(cfg,x.pi,x.si,c);const g=POSG[t.pos];let h='';
  if(layer==='pos'&&g)h=`<b>${esc(t.t)}</b> = ${POSN[g][0]} <small>(${POSN[g][1]})</small>`;
  else if(layer==='phrase'){const ph=el.closest('.rd-ph');if(ph)h=`${PHN[ph.dataset.t][0]} <small>(${PHN[ph.dataset.t][1]})</small>`}
  else if(layer==='clause'){const lk=el.closest('.rd-link'),cl=el.closest('.rd-cl');const k2=lk?lk.dataset.t:cl?cl.dataset.t:null;if(k2)h=`${CLN[k2][0]} <small>(${CLN[k2][1]})</small>`}
  if(uz)h+=(h?'<br>':'')+`<span class="uzl">UZ</span> ${esc(uz)}`;return h}
 return{render,info,sents,chunkIdx,uzOf,LAYERS,POSG,POSN,PHN,CLN,CLS,PHS,esc};
})();
/* ===== end RD ===== */
/* ===== WR: writing engine (PEEL, linking words, mistakes, IELTS checks) ===== */
const WR=(()=>{
 const esc=RD.esc;
 const ROLES={thesis:{n:'Thesis',uz:'asosiy fikr',tag:'T'},back:{n:'Background',uz:'kirish',tag:'B'},point:{n:'Point',uz:'fikr',tag:'P'},explain:{n:'Explain',uz:'izoh',tag:'E'},example:{n:'Example',uz:'misol',tag:'Ex'},link:{n:'Link',uz:'bog\'lash',tag:'L'},concl:{n:'Conclusion',uz:'xulosa',tag:'C'},off:{n:'Off-topic',uz:'mavzudan tashqari',tag:'?'}};
 const PR={intro:['Introduction','Kirish'],body:['Body paragraph','Asosiy qism'],conclusion:['Conclusion','Xulosa']};
 const MENU={intro:['back','thesis','off'],body:['point','explain','example','link','off'],conclusion:['concl','thesis','off']};
 const WANT={intro:['thesis'],body:['point','explain','example','link'],conclusion:['concl']};
 const Q={
  thesis:['What is the writer\'s position? Say it in your own words.','Is the position clear in the introduction, or do we have to guess it?','Does every body paragraph support this position?'],
  back:['Does this sentence restate the question in the writer\'s own words?','Is it copied from the task?'],
  point:['What is the one main idea of this paragraph?','Does the P open the paragraph as the topic sentence, so every sentence after it develops it?','Why is this P here? Which part of the thesis does it support?'],
  explain:['Does this explain why or how the point is true?','Does it add something new, or repeat the P in other words?','Which words connect it back to the P?'],
  example:['Is the example related to the point, or to a different idea?','Is it complete? Do we know who, what, and what happened as a result?','Is it specific, or could it fit any essay?'],
  link:['What does this sentence link back to: the point, the thesis, or the question?','Does it close the paragraph, or start a new idea?'],
  concl:['Does the conclusion restate the position from the introduction?','Does it sum up the main reasons?','Does it bring in a new idea? It should not.'],
  off:['Does this sentence support the point of the paragraph?','What happens to the paragraph if we remove it?']};
 const PQ={intro:['Does the introduction restate the question in the writer\'s own words?','Where is the writer\'s position? Can you find the thesis?'],body:['What is the one main idea of this paragraph?','Can you find the P, the E, the Ex and the L? Which part is missing?','Does every sentence belong to the main idea?'],conclusion:['Does the conclusion restate the position?','Does it sum up the main points without new ideas?']};
 const G={thesis:[['pos',['Clear','Unclear']],['task',['Answers the task','Off task']]],back:[['own',['Own words','Copied from the task']]],point:[['clear',['Clear','Unclear']],['rel',['Supports the thesis','Does not support it']],['place',['Opens the paragraph','Buried']]],explain:[['dev',['Develops the point','Repeats the point']],['logic',['Logical','Illogical']]],example:[['rel',['Related','Unrelated']],['comp',['Complete','Incomplete']],['spec',['Specific','Vague']]],link:[['back',['Links back','No link back']],['fresh',['No new idea','Adds a new idea']]],concl:[['rest',['Restates the position','Changes the position']],['fresh',['No new idea','Adds a new idea']]],off:[]};
 const LG=[['use',['Right meaning','Wrong meaning']],['feel',['Natural','Mechanical']]];
 const CATS=['Grammar','Vocabulary','Spelling','Punctuation','Style','Cohesion'];
 const FN={add:['adding','qo\'shish'],contrast:['contrast','zidlov'],result:['result','natija'],reason:['reason','sabab'],example:['example','misol'],sequence:['order','ketma-ketlik'],conclusion:['concluding','xulosa'],opinion:['opinion','fikr'],condition:['condition','shart'],time:['time','vaqt'],purpose:['purpose','maqsad'],emphasis:['emphasis','urg\'u'],compare:['comparing','taqqoslash']};
 /* linking words: phrase | function | b = basic joining word | s = only at the start of a sentence or after a comma */
 const LKL=`and|add|b
also|add
in addition|add
additionally|add|s
furthermore|add
moreover|add
besides|add|s
what is more|add
as well as|add
not only|add
apart from this|add
but|contrast|b
however|contrast
although|contrast
though|contrast|s
even though|contrast
whereas|contrast
on the other hand|contrast
on the one hand|sequence
nevertheless|contrast
nonetheless|contrast
in contrast|contrast
by contrast|contrast
despite|contrast
in spite of|contrast
yet|contrast|s
conversely|contrast
on the contrary|contrast
unlike|contrast|s
so|result|b
therefore|result
thus|result
hence|result
consequently|result
as a result|result
as a consequence|result
for this reason|result
this means that|result
this shows that|result
this means|result
this shows|result
this is why|result
that is why|result
which means that|result
leading to|result
because|reason|b
because of|reason
since|reason|s
due to|reason
owing to|reason
for example|example
for instance|example
such as|example
e.g.|example
to illustrate|example
a good example|example
in particular|example
first|sequence|s
firstly|sequence
first of all|sequence
second|sequence|s
secondly|sequence
third|sequence|s
thirdly|sequence
finally|sequence|s
lastly|sequence
then|sequence|s
next|sequence|s
to begin with|sequence
after that|sequence
in conclusion|conclusion
to conclude|conclusion
to sum up|conclusion
in summary|conclusion
to summarise|conclusion
to summarize|conclusion
overall|conclusion|s
all in all|conclusion
in short|conclusion
in my opinion|opinion
in my view|opinion
from my point of view|opinion
personally|opinion|s
i believe|opinion
i think|opinion
i feel|opinion
i agree|opinion
i disagree|opinion
i would argue|opinion
i am convinced|opinion
i strongly believe|opinion
it seems to me|opinion
if|condition|b
unless|condition
provided that|condition
as long as|condition
otherwise|condition
when|time|b
nowadays|time|s
today|time|s
currently|time|s
in recent years|time
these days|time
in the past|time
meanwhile|time
while|time
in order to|purpose
so that|purpose
so as to|purpose
indeed|emphasis
in fact|emphasis
clearly|emphasis|s
obviously|emphasis|s
certainly|emphasis|s
of course|emphasis
especially|emphasis
particularly|emphasis
above all|emphasis
similarly|compare
likewise|compare
in the same way|compare
compared to|compare
compared with|compare
in comparison|compare`.split('\n').map(r=>{const [p,fn,f]=r.split('|');return{w:p.split(' '),fn,basic:f==='b',start:f==='s'}}).sort((a,b)=>b.w.length-a.w.length);
 const STOP=new Set('a an the and or but so of to in on at for by with from as is are was were be been being am have has had do does did can could will would should may might must shall this that these those it its they them their there here he she his her we our you your i me my not no yes also very really just more most much many some any all each every other others another such than then too only own same which who whom whose what when where why how if because while although though about into over under between through during before after above below up down out off again further once both few nor one two three first second people person thing things way ways time times year years life world today country countries society human nowadays lot lots make makes made get gets got take takes go goes went say says said think thinks believe good bad big small new old important different example examples reason reasons'.split(' '));
 const THES={important:'essential, crucial, significant, vital',good:'beneficial, positive, valuable, effective',bad:'harmful, negative, damaging, detrimental',big:'significant, substantial, major, considerable',think:'believe, argue, consider, maintain',people:'individuals, citizens, the public, society',problem:'issue, challenge, difficulty, drawback',help:'assist, support, enable, benefit',show:'demonstrate, illustrate, reveal, indicate',get:'obtain, gain, receive, acquire',very:'extremely, highly, particularly',thing:'aspect, factor, issue, element',use:'employ, utilise, make use of',many:'numerous, a large number of, a great many',money:'funds, finance, income, resources',job:'career, occupation, profession, employment',increase:'rise, grow, expand, go up',make:'create, produce, cause, lead to',study:'learn, research, examine, explore',easy:'simple, straightforward, effortless',difficult:'challenging, demanding, hard',change:'alter, transform, modify, shift',need:'require, demand, depend on',give:'provide, offer, supply, grant',say:'state, claim, argue, suggest',child:'young people, youngsters, minors',student:'learner, pupil, undergraduate',country:'nation, state, society',way:'method, approach, means',interesting:'engaging, fascinating, stimulating',happy:'content, satisfied, pleased',life:'lifestyle, daily routine, existence',world:'global society, the planet, the international community',work:'employment, labour, career',learn:'acquire, master, develop',choose:'select, opt for, decide on',lot:'a great deal, considerably'};
 /* ---------- basics ---------- */
 let _n=0;const nid=p=>p+Date.now().toString(36).slice(-5)+(++_n).toString(36);
 const isW=t=>/[A-Za-z0-9]/.test(t.t);
 const nWords=s=>s.tokens.filter(t=>t.pos!=='PUNCT'&&/[A-Za-z0-9]/.test(t.t)&&!/^'|^n't$/i.test(t.t)).length;
 const sText=s=>s.tokens.map(t=>t.t+t.ws).join('').trim();
 const spanText=(s,a,b)=>s.tokens.slice(a,b).map((t,i)=>t.t+(a+i<b-1?t.ws:'')).join('');
 function stem(w){w=w.toLowerCase();if(w.length<4)return w;if(/ies$/.test(w))return w.slice(0,-3)+'y';if(/(sses|xes|ches|shes)$/.test(w))return w.slice(0,-2);if(/[^s]s$/.test(w)&&!/(us|is|ss)$/.test(w))return w.slice(0,-1);if(/ing$/.test(w)&&w.length>5)return w.slice(0,-3);if(/ed$/.test(w)&&w.length>4)return w.slice(0,-2);return w}
 const lem=t=>t.lem||stem(t.t);
 function all(cfg){const o=[];cfg.paras.forEach((p,pi)=>p.sents.forEach((s,si)=>o.push({p,pi,s,si,n:o.length})));return o}
 const findS=(cfg,sid)=>all(cfg).find(x=>x.s.id===sid);
 function prep(cfg){cfg.paras=cfg.paras||[];cfg.paras.forEach(p=>{p.id=p.id||nid('p');p.role=p.role||'body';p.sents.forEach(s=>{s.id=s.id||nid('s');s.phrases=s.phrases||[];s.clauses=s.clauses||[];s.links=s.links||[];s.chunks=s.chunks||[0]})});
  ['roles','auto','judge','note','pnote','asks','lk'].forEach(k=>{cfg[k]=cfg[k]||{}});cfg.marks=cfg.marks||[];cfg.sugg=cfg.sugg||[];cfg.crit=cfg.crit||{};['ta','cc','lr','gra'].forEach(k=>{cfg.crit[k]=cfg.crit[k]||{note:'',band:''}});cfg.uz=cfg.uz||{};return cfg}
 /* turn the analyser's issues (pi, si) into suggestions on sentence ids */
 function takeIssues(cfg,issues){const A=all(cfg);(issues||[]).forEach(i=>{const x=A.find(y=>y.pi===i.pi&&y.si===i.si);if(x)cfg.sugg.push({id:nid('g'),sid:x.s.id,s:i.s,e:i.e,cat:i.cat,fix:i.fix,msg:i.msg,rule:i.rule})})}
 /* ---------- linking words ---------- */
 function linkers(s){const T=s.tokens,low=T.map(t=>t.t.toLowerCase()),out=[],RDL=new Set((s.links||[]).map(l=>l.i));
  const first=T.findIndex(t=>t.pos!=='PUNCT');
  for(let k=0;k<T.length;k++){if(T[k].pos==='PUNCT')continue;
   for(const L of LKL){const n=L.w.length;if(k+n>T.length)continue;let ok=true;for(let j=0;j<n;j++)if(low[k+j]!==L.w[j]){ok=false;break}if(!ok)continue;
    const atStart=k===first||(k>0&&/^[,;:(—–-]$/.test(T[k-1].t));
    if(L.start&&!atStart)continue;
    if(L.basic&&n===1&&!atStart&&!RDL.has(k)&&!(s.links&&s.links.length===0&&k>0&&T[k-1].t===','))continue;
    if(low[k]==='so'&&k+1<T.length&&/^(ADJ|ADV)$/.test(T[k+1].pos)&&n===1)continue;
    let fn=L.fn;if(low[k]==='while'&&(atStart||(k>0&&T[k-1].t===',')))fn='contrast';
    out.push({s:k,e:k+n,fn,basic:L.basic,start:k===first,txt:spanText(s,k,k+n)});k+=n-1;break}}
  return out}
 /* ---------- what each sentence probably is ---------- */
 function content(s){return s.tokens.filter(t=>(t.pos&&t.pos!=='X'?/^(NOUN|PROPN|VERB|ADJ)$/.test(t.pos):t.t.length>=4||/^[A-Z]{2,4}$/.test(t.t))&&/^[A-Za-z]/.test(t.t)).map(t=>/^[A-Z]{2,4}$/.test(t.t)?t.t:lem(t)).filter(w=>/^[A-Z]{2,4}$/.test(w)||w.length>2&&!STOP.has(w))}
 const OPIN=/\b(in my (opinion|view)|from my point of view|i (strongly )?(believe|think|feel|agree|disagree)|i would argue|i am convinced|personally|this essay (will )?(argue|discuss)|i will argue)\b/i;
 const EXM=/^(for (example|instance)|such as|to illustrate|a good example|e\.g\.)/i;
 const LNK=/^(therefore|thus|hence|consequently|as a result|this (shows|means|is why|proves|suggests)|that is why|for (this|these) reasons?|overall|in short|so,|clearly,|it is (clear|evident))\b/i;
 function suggest(cfg,opt={}){const A=all(cfg),n=cfg.paras.length,why={};
  if(!opt.keepParas)cfg.paras.forEach((p,pi)=>{const t0=p.sents[0]?sText(p.sents[0]).toLowerCase():'';p.role=n===1?'body':pi===0?'intro':(pi===n-1&&(n>2||/^(in conclusion|to conclude|to sum up|in summary|overall|all in all)/.test(t0)))?'conclusion':'body'});
  const set=(s,r,w)=>{if(cfg.roles[s.id]&&!cfg.auto[s.id]&&!opt.force)return;cfg.roles[s.id]=r;cfg.auto[s.id]=true;why[s.id]=w};
  cfg.paras.forEach(p=>{const S=p.sents,L=S.length;
   if(p.role==='intro'){let th=S.findIndex(s=>OPIN.test(sText(s)));if(th<0)th=L-1;S.forEach((s,i)=>set(s,i===th?'thesis':'back',i===th?(OPIN.test(sText(s))?'It gives the writer\'s opinion.':'The last sentence of the introduction usually gives the position.'):'It introduces the topic.'))}
   else if(p.role==='conclusion'){S.forEach(s=>set(s,'concl','It is in the conclusion.'))}
   else S.forEach((s,i)=>{const t=sText(s);
    if(EXM.test(t)||/\bfor (example|instance)\b/i.test(t))set(s,'example','It starts with an example word.');
    else if(i===0)set(s,'point','The first sentence of a body paragraph is usually the point.');
    else if(i===L-1&&L>=3&&LNK.test(t))set(s,'link','It starts with a result word and closes the paragraph.');
    else set(s,'explain','It develops the point.')})});
  return why}
 /* sentences that share no idea with the point, the thesis, the task or the rest of the paragraph */
 function offHints(cfg){const out={};const kw=new Set((cfg.keywords||[]).map(w=>stem(w)));const th=new Set();all(cfg).forEach(x=>{if(cfg.roles[x.s.id]==='thesis')content(x.s).forEach(w=>th.add(stem(w)))});
  cfg.paras.forEach(p=>{if(p.role!=='body')return;p.sents.forEach(s=>{if(nWords(s)<6)return;const r=cfg.roles[s.id];if(r==='point'||r==='off'||r==='example'||r==='link')return;const mine=new Set(content(s).map(stem));if(!mine.size)return;
   const near=new Set([...kw,...th]);p.sents.forEach(o=>{if(o!==s)content(o).forEach(w=>near.add(stem(w)))});
   if(![...mine].some(w=>near.has(w)))out[s.id]='It shares no key words with the point, the thesis, the task or the rest of the paragraph.'})});return out}
 /* ---------- numbers for the checks ---------- */
 function stype(s){if(s._quick){const t=' '+sText(s).toLowerCase()+' ';if(/\b(because|although|though|while|whereas|if|unless|when|since|which|who|whom|whose|so that|even though)\b/.test(t))return 'complex';if(/[,;] (and|but|so|or|yet) /.test(t))return 'compound';return 'simple'}
  const c=s.clauses||[];return c.some(x=>x.type!=='coord')?'complex':c.some(x=>x.type==='coord')?'compound':'simple'}
 function qtype(task){const t=(task||'').toLowerCase();
  if(/discuss both|both (these )?views/.test(t))return{type:'discuss',name:'Discuss both views'+(/opinion/.test(t)?' + give your opinion':''),opinion:/opinion/.test(t),two:true};
  if(/advantages?.*disadvantages?|benefits?.*drawbacks?/.test(t))return{type:'advdis',name:'Advantages and disadvantages'+(/outweigh/.test(t)?' + your opinion':''),opinion:/outweigh|opinion/.test(t),two:true};
  if(/(causes?|reasons?|why).*(solutions?|measures?|what can be done|solve)/.test(t)||/problems?.*solutions?/.test(t))return{type:'problem',name:'Problem and solution',opinion:false,two:true};
  if(/to what extent|agree or disagree|do you agree/.test(t))return{type:'opinion',name:'Opinion (agree / disagree)',opinion:true,two:false};
  if((t.match(/\?/g)||[]).length>=2)return{type:'two',name:'Two-part question',opinion:/you|your/.test(t),two:true};
  return{type:'general',name:t?'Essay question':'No task question',opinion:/opinion|agree/.test(t),two:false}}
 function stats(cfg){const A=all(cfg);const words=A.reduce((a,x)=>a+nWords(x.s),0);const lks=[];A.forEach(x=>linkers(x.s).forEach(l=>lks.push({...l,sid:x.s.id,pi:x.pi})));
  const real=lks.filter(l=>!l.basic),byFn={},byTxt={};real.forEach(l=>{byFn[l.fn]=(byFn[l.fn]||0)+1;const k=l.txt.toLowerCase();byTxt[k]=(byTxt[k]||0)+1});
  const startN=A.filter(x=>lks.some(l=>l.sid===x.s.id&&l.start&&!l.basic)).length;
  const types={simple:0,compound:0,complex:0};A.forEach(x=>types[stype(x.s)]++);
  const lens=A.map(x=>nWords(x.s));const cnt={},forms={};let cw=0;
  A.forEach(x=>x.s.tokens.forEach(t=>{if(!/^[A-Za-z]/.test(t.t)||(t.pos&&t.pos!=='X'&&!/^(NOUN|PROPN|VERB|ADJ|ADV)$/.test(t.pos)))return;const l=lem(t);if(l.length<3||STOP.has(l))return;cw++;cnt[l]=(cnt[l]||0)+1;(forms[l]=forms[l]||new Set()).add(t.t.toLowerCase())}));
  const kw=new Set((cfg.keywords||[]).map(stem));
  const rep=Object.keys(cnt).filter(l=>cnt[l]>=(kw.has(stem(l))?5:3)).sort((a,b)=>cnt[b]-cnt[a]).slice(0,10).map(l=>({lem:l,n:cnt[l],forms:[...forms[l]],alt:THES[l]||'',topic:kw.has(stem(l))}));
  const used=new Set(A.flatMap(x=>content(x.s).map(stem)));const cover=(cfg.keywords||[]).map(k=>({k,ok:used.has(stem(k))}));
  return{words,sents:A.length,paras:cfg.paras.length,pwords:cfg.paras.map(p=>p.sents.reduce((a,s)=>a+nWords(s),0)),avg:A.length?Math.round(words/A.length):0,longest:Math.max(0,...lens),
   lks,real,byFn,byTxt,startN,startRatio:A.length?startN/A.length:0,types,range:cw?Object.keys(cnt).length/cw:0,rep,cover,q:qtype(cfg.task)}}
 /* ---------- IELTS criteria (automatic evidence) ---------- */
 function crit(cfg,st){st=st||stats(cfg);const A=all(cfg),R=cfg.roles,P=cfg.paras,body=P.filter(p=>p.role==='body');
  const has=(p,r)=>p.sents.some(s=>R[s.id]===r);const J=(r,k)=>A.filter(x=>R[x.s.id]===r&&cfg.judge[x.s.id]&&cfg.judge[x.s.id][k]===1).length;const nR=r=>A.filter(x=>R[x.s.id]===r).length;
  const min=+cfg.minWords||250,M=t=>cfg.marks.filter(m=>m.cat===t).length,opinion=A.some(x=>OPIN.test(sText(x.s)));
  const evAll=(r,l)=>body.length?[l,body.every(p=>has(p,r))?'ok':'bad',`${body.filter(p=>has(p,r)).length} of ${body.length} body paragraphs`]:[l,'na','No body paragraphs'];
  const judged=(r,k,l)=>{const n=nR(r);if(!n)return[l,'na','Not marked'];const b=J(r,k);return[l,b?'bad':'ok',b?`${b} of ${n} marked as a problem`:`${n} checked`]};
  const off=A.filter(x=>R[x.s.id]==='off').length;
  const ta=[[`At least ${min} words`,st.words>=min?'ok':'bad',`${st.words} words`],
   ['A clear position',nR('thesis')&&!J('thesis','pos')?'ok':'bad',nR('thesis')?(J('thesis','pos')?'The thesis is unclear':''):'No thesis found'],
   st.q.opinion?['The writer gives an opinion',opinion?'ok':'bad',opinion?'':'No opinion phrase (I believe…, In my opinion…)']:null,
   st.q.two?['Covers both parts of the question',body.length>=2?'ok':'bad',`${body.length} body paragraphs`]:null,
   evAll('point','Every body paragraph has a point'),evAll('example','Every body paragraph has an example'),
   judged('example','rel','Examples are related'),judged('example','comp','Examples are complete'),
   ['Every sentence is on topic',off?'bad':'ok',off?`${off} off-topic sentence${off>1?'s':''}`:''],
   st.cover.length?['Uses the key words of the task',st.cover.filter(c=>c.ok).length>=Math.ceil(st.cover.length*.6)?'ok':'bad',`${st.cover.filter(c=>c.ok).length} of ${st.cover.length}: `+st.cover.map(c=>(c.ok?'':'✗ ')+c.k).join(', ')]:null].filter(Boolean);
  const opens=body.filter(p=>p.sents[0]&&R[p.sents[0].id]==='point').length,fns=Object.keys(st.byFn).length,over=Object.keys(st.byTxt).filter(k=>st.byTxt[k]>=3);
  const badLk=Object.values(cfg.lk).filter(v=>v.use===1).length,mech=Object.values(cfg.lk).filter(v=>v.feel===1).length;
  const cc=[['Clear paragraphs (4–5)',P.length>=3&&P.length<=6?'ok':'bad',`${P.length} paragraphs`],
   body.length?['Each body paragraph opens with its point',opens===body.length?'ok':'bad',`${opens} of ${body.length}`]:['Each body paragraph opens with its point','na',''],
   evAll('link','Each body paragraph links back'),judged('explain','dev','Explanations develop the point'),
   ['A range of linking words',fns>=4?'ok':'bad',`${st.real.length} linking phrases, ${fns} kinds`],
   ['Linking is not mechanical',st.startRatio<=.6?'ok':'bad',`${Math.round(st.startRatio*100)}% of sentences start with a linking phrase`],
   ['No linking word used too often',over.length?'bad':'ok',over.length?over.map(k=>`‘${k}’ ×${st.byTxt[k]}`).join(', '):''],
   Object.keys(cfg.lk).length?['Linking words used correctly',badLk||mech?'bad':'ok',badLk||mech?`${badLk} wrong, ${mech} mechanical`:'']:null].filter(Boolean);
  const inf=cfg.marks.filter(m=>m.cat==='Style').length;
  const lr=[['Range of vocabulary',st.range>=.55?'ok':'bad',`${Math.round(st.range*100)}% different words`],
   ['Not too much repetition',st.rep.filter(r=>!r.topic).length<=2?'ok':'bad',st.rep.filter(r=>!r.topic).map(r=>`${r.lem} ×${r.n}`).join(', ')],
   ['Formal style (no contractions or slang)',inf?'bad':'ok',inf?`${inf} informal`:''],
   ['Word choice and spelling',M('Vocabulary')+M('Spelling')?'bad':'ok',`${M('Vocabulary')} word choice, ${M('Spelling')} spelling`]];
  const T=st.types,n=st.sents||1;
  const gra=[['Complex sentences (because, which, if…)',T.complex/n>=.35?'ok':'bad',`${T.complex} of ${st.sents} sentences`],
   ['A mix of sentence types',T.simple&&T.complex?'ok':'bad',`${T.simple} simple, ${T.compound} compound, ${T.complex} complex`],
   ['Grammar mistakes',M('Grammar')?'bad':'ok',`${M('Grammar')} marked`],['Punctuation',M('Punctuation')?'bad':'ok',`${M('Punctuation')} marked`],
   ['Sentence length',st.avg>=12&&st.avg<=26?'ok':'bad',`${st.avg} words on average, longest ${st.longest}`]];
  return{ta,cc,lr,gra}}
 const CRIT=[['ta','Task response','Topshiriqqa javob'],['cc','Coherence and cohesion','Izchillik va bog\'lanish'],['lr','Lexical resource','Lug\'at boyligi'],['gra','Grammatical range and accuracy','Grammatika']];
 /* ---------- the essay on screen ---------- */
 const VCOL=['#2563eb','#db2777','#16a34a','#d97706','#9333ea','#0891b2','#be123c','#65a30d','#a21caf','#0369a1'];
 function strip(cfg,p,R){return `<span class="wr-strip">${(WANT[p.role]||[]).map(r=>{const has=p.sents.some(s=>R[s.id]===r),bad=p.sents.some(s=>R[s.id]===r&&cfg.judge[s.id]&&Object.values(cfg.judge[s.id]).includes(1));return `<span class="wr-chip${has?' has':''}${bad?' warn':''}" style="--rc:var(--${r})" title="${ROLES[r].n}${has?'':' missing'}">${ROLES[r].tag}</span>`}).join('')}</span>`}
 function essayHTML(cfg,o={}){const R=o.roles||cfg.roles,view=o.view||'peel';
  const LK={},MK={},SG={},FIX={},REP={},INF={};
  if(view==='link')all(cfg).forEach(x=>linkers(x.s).forEach(l=>{for(let k=l.s;k<l.e;k++)LK[x.s.id+'.'+k]={...l,key:x.s.id+'.'+l.s}}));
  if(view==='mist'){(o.marks||cfg.marks).forEach(m=>{for(let k=m.s;k<m.e;k++)MK[m.sid+'.'+k]=m.id;if(o.showCorr!==false&&(m.fix||m.fix===''))FIX[m.sid+'.'+(m.e-1)]=m.fix});if(o.sugg!==false)cfg.sugg.forEach(g=>{for(let k=g.s;k<g.e;k++)if(!MK[g.sid+'.'+k])SG[g.sid+'.'+k]=g.id})}
  if(view==='vocab'){const st=o.st||stats(cfg);const col={};st.rep.forEach((r,i)=>col[r.lem]=VCOL[i%VCOL.length]);all(cfg).forEach(x=>x.s.tokens.forEach((t,k)=>{const c=col[lem(t)];if(c&&/^[A-Za-z]/.test(t.t))REP[x.s.id+'.'+k]=c}));cfg.marks.concat(cfg.sugg).filter(m=>m.cat==='Style').forEach(m=>{for(let k=m.s;k<m.e;k++)INF[m.sid+'.'+k]=1})}
  let h=`<div class="wr wr-text V-${view}${o.cur?' dimmed':''}">`;
  cfg.paras.forEach((p,pi)=>{h+=`<div class="wr-p${o.curP===p.id||(o.cur&&p.sents.some(s=>s.id===o.cur))?' cur':''}" data-pid="${p.id}">`;
   if(o.heads!==false)h+=`<div class="wr-ph"><span class="wr-pn">¶ ${pi+1}</span><span class="wr-pr">${PR[p.role][0]}</span>${view==='peel'&&!o.noStrip?strip(cfg,p,R):''}${o.pextra?o.pextra(p,pi):''}</div>`;
   h+='<div class="wr-pt">';
   p.sents.forEach(s=>{const r=R[s.id];let cls='wr-s',st='',tag='';
    if(view==='peel'){if(r){st=` data-r="${r}" style="--rc:var(--${r})"`;if(o.tags!==false)tag=`<b class="wr-tag">${ROLES[r].tag}</b>`;if(cfg.auto[s.id]&&!o.roles&&o.autoMark!==false)cls+=' auto'}else if(o.blank){cls+=' blank';tag=`<b class="wr-tag">?</b>`}}
    if(view==='sent'){const ty=stype(s);st=` style="--tc:var(--t-${ty})"`;tag=`<b class="wr-tag" style="--rc:var(--t-${ty})">${{simple:'S',compound:'Co',complex:'Cx'}[ty]}</b>`}
    if(o.sel===s.id)cls+=' sel';if(o.cur===s.id)cls+=' cur';
    h+=`<span class="${cls}" data-sid="${s.id}"${st}>${tag}`;
    s.tokens.forEach((t,k)=>{const key=s.id+'.'+k;let c='w',sty='';
     if(LK[key]){const l=LK[key],j=cfg.lk[l.key]||{};if(l.s===k)h+=`<span class="wr-lk${l.basic?' basic':''}${j.use===1||j.feel===1?' bad':''}" style="--lc:var(--f-${l.fn})" data-lk="${l.key}">`;sty=` data-lk="${l.key}"`}
     if(MK[key])c+=' wr-mk',sty+=` data-mk="${MK[key]}"`;else if(SG[key])c+=' wr-sg',sty+=` data-sg="${SG[key]}"`;
     if(REP[key])c+=' wr-rep',sty+=` style="--vc:${REP[key]}"`;if(INF[key])c+=' wr-inf';
     if(o.hit&&o.hit.sid===s.id&&k>=o.hit.s&&k<o.hit.e)c+=' hit';
     h+=`<span class="${c}" data-k="${k}"${sty}>${esc(t.t)}</span>`;
     if(key in FIX)h+=FIX[key]?`<span class="wr-fix">${esc(FIX[key])}</span>`:`<span class="wr-fix">∅</span>`;
     if(LK[key]&&LK[key].e===k+1)h+='</span>';
     h+=esc(t.ws)});
    if(view==='sent')h+=`<span class="wr-n">${nWords(s)}</span>`;
    h+='</span> '});
   h+='</div></div>'});
  return h+'</div>'}
 function legend(view,cfg,st,o){o=o||{};const chip=(col,name,uz,key)=>`<span class="rd-chip"${key?` data-f="${key}"`:''} style="--c:${col}"><i></i>${name}${uz?`<small>${uz}</small>`:''}</span>`;
  if(view==='peel')return Object.keys(ROLES).map(r=>chip(`var(--${r})`,`${ROLES[r].tag} = ${ROLES[r].n}`,ROLES[r].uz)).join('');
  if(view==='link'){st=st||stats(cfg);const used=new Set(st.lks.map(l=>l.fn));return Object.keys(FN).filter(f=>used.has(f)).map(f=>chip(`var(--f-${f})`,FN[f][0],FN[f][1])).join('')}
  if(view==='sent')return chip('var(--t-simple)','S = simple','sodda')+chip('var(--t-compound)','Co = compound','qo\'shma')+chip('var(--t-complex)','Cx = complex','ergashgan');
  if(view==='mist')return o.sugg===false?chip('var(--mk)','mistake – tap it for the correction',''):chip('var(--mk)','your marks','')+chip('var(--sg)','suggested – check','');
  if(view==='vocab'){st=st||stats(cfg);return st.rep.map((r,i)=>chip(VCOL[i%VCOL.length],`${esc(r.lem)} ×${r.n}`,r.topic?'topic word':'')).join('')+chip('var(--mk)','informal','')}
  return ''}
 /* ---------- paragraph changes (sentences move, nothing is re-analysed) ---------- */
 function splitAt(cfg,sid){const x=findS(cfg,sid);if(!x||x.si===0)return false;const rest=x.p.sents.splice(x.si);cfg.paras.splice(x.pi+1,0,{id:nid('p'),role:'body',sents:rest});return true}
 function mergeNext(cfg,pid){const i=cfg.paras.findIndex(p=>p.id===pid);if(i<0||i>=cfg.paras.length-1)return false;cfg.paras[i].sents.push(...cfg.paras[i+1].sents);cfg.paras.splice(i+1,1);return true}
 /* ---------- quick analyser (no text engine: offline files, students) ---------- */
 const UNC={informations:'information',advices:'advice',knowledges:'knowledge',equipments:'equipment',furnitures:'furniture',homeworks:'homework',evidences:'evidence',luggages:'luggage',feedbacks:'feedback',traffics:'traffic',pollutions:'pollution',softwares:'software',peoples:'people'};
 const NOTPL=new Set('news mathematics physics economics politics series species means athletics ethics statistics this is was has does gas bus process crisis analysis basis campus focus status virus bonus success access address business class glass'.split(' '));
 const CONSON=/^(uni|use|usu|uti|ura|euro|eu|one|once|ubiq|ukr)/,VOWEL=/^(hour|honest|honou?r|heir|herb)/;
 const INF={kids:['children','Formal writing: use ‘children’.'],kid:['child','Formal writing: use ‘child’.'],stuff:['','Too informal for IELTS: name the things.'],gonna:['going to','Too informal: write ‘going to’.'],wanna:['want to','Too informal: write ‘want to’.'],guys:['people','Too informal: use ‘people’.'],ok:['acceptable','Too informal for an essay.'],okay:['acceptable','Too informal for an essay.'],totally:['completely','Informal: ‘completely’ sounds more academic.']};
 const PHR=[['despite of','despite','‘Despite’ has no ‘of’.','Grammar'],['in the other hand','on the other hand','The phrase is ‘on the other hand’.','Vocabulary'],['discuss about','discuss','‘Discuss’ has no ‘about’.','Grammar'],['according to me','in my opinion','Say ‘in my opinion’.','Vocabulary'],['in nowadays','nowadays','‘Nowadays’ has no ‘in’.','Grammar'],['more better','better','‘Better’ is already a comparative.','Grammar'],['more easier','easier','‘Easier’ is already a comparative.','Grammar'],['a lot of','many / a great deal of','‘A lot of’ is informal.','Style'],['lots of','many / a large number of','‘Lots of’ is informal.','Style'],['on my opinion','in my opinion','The phrase is ‘in my opinion’.','Vocabulary'],['as a conclusion','in conclusion','The phrase is ‘in conclusion’.','Vocabulary'],['people who lives','people who live','‘People’ is plural.','Grammar'],['make a research','do research','We ‘do research’.','Vocabulary']].map(r=>[r[0].split(' '),r[1],r[2],r[3]]);
 const INTRO=['however','moreover','furthermore','therefore','nevertheless','consequently','in addition','for example','for instance','on the other hand','on the one hand','in conclusion','to conclude','to sum up','as a result','firstly','secondly','thirdly','in contrast','in my opinion','additionally','in summary','to begin with'].map(x=>x.split(' '));
 const CL={"n't":'not',"'re":'are',"'ve":'have',"'ll":'will',"'m":'am',"'d":'would'};
 const kc=(src,f)=>f&&/^[A-Z]/.test(src)?f[0].toUpperCase()+f.slice(1):f;
 function quickIssues(s,sid){const T=s.tokens,low=T.map(t=>t.t.toLowerCase()),n=T.length,out=[],taken=new Set();
  const add=(a,b,cat,msg,fix,rule,force)=>{if(!force){for(let k=a;k<b;k++)if(taken.has(k))return;for(let k=a;k<b;k++)taken.add(k)}out.push({sid,s:a,e:b,cat,msg,fix,rule})};
  PHR.forEach(([w,fix,msg,cat])=>{for(let k=0;k+w.length<=n;k++)if(w.every((x,j)=>low[k+j]===x))add(k,k+w.length,cat,msg,kc(T[k].t,fix),'phrase')});
  for(let k=0;k<n;k++){const w=low[k],nx=low[k+1]||'';
   if(UNC[w])add(k,k+1,'Grammar',w==='peoples'?'‘People’ is already plural.':`‘${UNC[w]}’ has no plural.`,kc(T[k].t,UNC[w]),'uncount');
   if((w==='a'||w==='an')&&/^[a-z]/i.test(nx)&&nx!=='a'&&nx!=='an'&&T[k+1].t!==T[k+1].t.toUpperCase()){const v=/^[aeiou]/.test(nx)&&!CONSON.test(nx)||VOWEL.test(nx);if(w==='a'&&v)add(k,k+1,'Grammar',`Before a vowel sound use ‘an’.`,kc(T[k].t,'an'),'a-an');else if(w==='an'&&!v)add(k,k+1,'Grammar',`Before a consonant sound use ‘a’.`,kc(T[k].t,'a'),'a-an')}
   if((w==='this'||w==='that')&&/^[a-z]{4,}s$/.test(nx)&&!NOTPL.has(nx)&&!/(ss|us|is|ics)$/.test(nx)&&(T[k+2]?/^(are|were|have|is|was|,|\.|and|in|of|to)$/i.test(T[k+2].t):true)){const f=w==='this'?'these':'those';add(k,k+1,'Grammar',`‘${T[k+1].t}’ looks plural, so use ‘${f}’.`,kc(T[k].t,f),'det')}
   if(CL[w]&&k>0&&!T[k-1].ws){const prev=T[k-1].t,head={ca:'can',wo:'will',sha:'shall'}[prev.toLowerCase()]||prev;add(k-1,k+1,'Style','IELTS essays are formal: write the full form.',kc(prev,prev.toLowerCase()==='ca'?'cannot':head+' '+CL[w]),'contraction')}
   if(w==="'s"&&k>0&&!T[k-1].ws&&/^(it|that|there|he|she|what|who)$/i.test(T[k-1].t))add(k-1,k+1,'Style','IELTS essays are formal: write the full form.',kc(T[k-1].t,T[k-1].t+' is'),'contraction');
   if(INF[w])add(k,k+1,'Style',INF[w][1],kc(T[k].t,INF[w][0]),'informal');
   if(T[k].t==='i')add(k,k+1,'Spelling','‘I’ is always a capital letter.','I','capital');
   if(k>0&&w===low[k-1]&&/^[a-z]+$/.test(w)&&!/^(that|had|is)$/.test(w))add(k,k+1,'Spelling','The same word is written twice.','','double');
   if(w==='there'&&k>0&&/^(on|of|in|about|for|with|and|to)$/.test(low[k-1])&&/^[a-z]+$/.test(nx)&&!/^(is|are|was|were|will|has|have|may|might|can|could|would|should|be|been|seems?|must|and|in|on|at|for|to|of|,|\.)$/.test(nx))add(k,k+1,'Spelling','For ‘belonging to them’ write ‘their’.',kc(T[k].t,'their'),'their');
   if(w==='their'&&/^(is|are|was|were)$/.test(nx))add(k,k+1,'Spelling','To say something exists, write ‘there’.',kc(T[k].t,'there'),'their')}
  const f=T.findIndex(t=>/^[A-Za-z]/.test(t.t));if(f>=0&&/^[a-z]/.test(T[f].t))add(f,f+1,'Spelling','A sentence starts with a capital letter.',T[f].t[0].toUpperCase()+T[f].t.slice(1),'capital');
  for(const w of INTRO){const L=w.length;if(w.every((x,j)=>low[f+j]===x)&&f+L<n&&!/^[,;:.]$/.test(T[f+L].t)){add(f+L-1,f+L,'Punctuation',`Put a comma after ‘${spanText(s,f,f+L)}’ at the start of a sentence.`,T[f+L-1].t+',','comma');break}}
  if(nWords(s)>45)out.push({sid,s:0,e:n,cat:'Style',msg:`A very long sentence (${nWords(s)} words). Split it into two.`,fix:'',rule:'long'});
  return out}
 function quick(text,task){const ABBR=/\b(e\.g|i\.e|etc|Mr|Mrs|Ms|Dr|St|vs|No)\./g;const paras=String(text||'').replace(/\r\n?/g,'\n').trim().split(/\n\s*\n+/).map(p=>p.replace(/\s*\n\s*/g,' ').trim()).filter(Boolean);
  const cfg={paras:[],engine:'quick',task:task||''};
  paras.forEach(p=>{const prot=p.replace(ABBR,m=>m.replace(/\./g,'․'));const S=prot.split(/(?<=[.!?]["')\]]?)\s+(?=\S)/).map(x=>x.replace(/․/g,'.')).filter(x=>x.trim());
   cfg.paras.push({sents:S.map(st=>{const tokens=[];const re=/[A-Za-z]+(?=n't\b)|n't\b|'(?:s|re|ve|ll|m|d)\b|e\.g\.|i\.e\.|etc\.|[A-Za-z0-9]+(?:[-'’][A-Za-z0-9]+)*|[^\sA-Za-z0-9]/g;let m;
    while((m=re.exec(st))){const ws=/^\s/.test(st.slice(m.index+m[0].length))?' ':'';tokens.push({t:m[0],ws,pos:/^[A-Za-z]/.test(m[0])?'X':/^[0-9]/.test(m[0])?'NUM':'PUNCT',lem:stem(m[0])})}
    return{tokens,chunks:[0],phrases:[],clauses:[],links:[],_quick:true}})})});
  prep(cfg);all(cfg).forEach(x=>cfg.sugg.push(...quickIssues(x.s,x.s.id).map(i=>({...i,id:nid('g')}))));
  const T=new Set();(task||'').toLowerCase().match(/[a-z]{4,}/g)?.forEach(w=>{const s=stem(w);if(!STOP.has(s)&&!STOP.has(w)&&!/^(should|would|could|discuss|views?|opinion|agree|disagree|extent|give|your|their|while|others|believe|think|some|whatever|whether|however|what|which|they|them|this|that|these|those|with|from|have|will)$/.test(w))T.add(s)});cfg.keywords=[...T];
  return cfg}
 /* ---------- the analysis prompt and its answer ---------- */
 function prompt(cfg){const A=all(cfg);return `You are an experienced IELTS Writing examiner and teacher. Analyse the student's Task 2 essay below for Task Response, Coherence and Cohesion, Lexical Resource and Grammatical Range and Accuracy, using PEEL (Point, Explain, Example, Link).
Every sentence has a number like [2.3] = paragraph 2, sentence 3. Reply ONLY with lines in this format, inside one code block. Quote the student's exact words for mistakes and linking words.

PARAGRAPH 1: introduction | note: comment on the whole paragraph
1.1 BACKGROUND | own words or copied from the task | note: comment
1.3 THESIS | clear or unclear | answers the task or off task | note: comment
PARAGRAPH 2: body | note: comment
2.1 POINT | clear or unclear | supports the thesis or does not support it | opens the paragraph or buried | note: comment
2.2 EXPLAIN | develops the point or repeats the point | logical or illogical | note: comment
2.3 EXAMPLE | related or unrelated | complete or incomplete | specific or vague | note: comment
2.4 LINK | links back or no link back | no new idea or adds a new idea | note: comment
3.3 OFFTOPIC | note: why it does not belong
4.1 CONCLUSION | restates the position or changes the position | no new idea or adds a new idea | note: comment
LINKER 2.4 "As a result" | right meaning or wrong meaning | natural or mechanical | note: comment
MISTAKE 2.2 "there studies" -> "their studies" | grammar, vocabulary, spelling, punctuation, style or cohesion | note: the rule
ASK 2: a question for the class about paragraph 2
TA: comment | band 6
CC: comment | band 6
LR: comment | band 6
GRA: comment | band 6

Rules: give every sentence one line. Pick one option from each "or" group. Mark every language mistake.

TASK: ${cfg.task||'(not given)'}

ESSAY:
${cfg.paras.map((p,pi)=>p.sents.map((s,si)=>`[${pi+1}.${si+1}] ${sText(s)}`).join('\n')).join('\n\n')}`}
 const RMAP={background:'back',thesis:'thesis',point:'point',explain:'explain',explanation:'explain',example:'example',link:'link',offtopic:'off','off-topic':'off',conclusion:'concl'};
 function findSpan(s,q){const T=s.tokens,norm=x=>x.toLowerCase().replace(/[’‘`]/g,"'").replace(/\s+/g,' ').trim();q=norm(q);if(!q)return null;
  for(let a=0;a<T.length;a++){let txt='';for(let b=a;b<T.length;b++){txt+=(b>a?T[b-1].ws:'')+T[b].t;const n=norm(txt);if(n===q)return[a,b+1];if(n.length>q.length+2)break}}
  for(let a=0;a<T.length;a++){let txt='';for(let b=a;b<T.length;b++){txt+=(b>a?T[b-1].ws:'')+T[b].t;if(norm(txt).includes(q))return[a,b+1]}}return null}
 function opts(r,parts,target){const gi={};(G[r]||LG).forEach(([k,o])=>o.forEach((l,j)=>{gi[l.toLowerCase()]=[k,j];const f=l.toLowerCase().split(' ')[0];gi[f]=gi[f]&&gi[f][0]!==k?'x':(gi[f]||[k,j])}));
  parts.forEach(pt=>{const l=pt.toLowerCase().trim().replace(/[.;]$/,'');if(l.startsWith('note:')){target.note=(target.note?target.note+' ':'')+pt.slice(5).trim();return}const h=gi[l];if(h&&h!=='x')target.v[h[0]]=h[1]})}
 function parseAI(cfg,text){const A=all(cfg),res={ok:0,miss:[]};const S=(a,b)=>A.find(x=>x.pi===a-1&&x.si===b-1);text=String(text||'').replace(/[“”]/g,'"').replace(/```[a-z]*/gi,'');
  for(let l of text.split(/\r?\n/)){l=l.trim().replace(/^[-*•]\s*/,'').replace(/\*\*/g,'');if(!l)continue;let m;
   if((m=l.match(/^PARA(?:GRAPH)?\s*(\d+)\s*[:.]\s*([a-z]+)?\s*(?:\|\s*(.*))?$/i))){const p=cfg.paras[+m[1]-1];if(!p)continue;const r=(m[2]||'').toLowerCase();if(/intro/.test(r))p.role='intro';else if(/conclu/.test(r))p.role='conclusion';else if(/body/.test(r))p.role='body';const nt=(m[3]||'').replace(/^note:\s*/i,'').trim();if(nt)cfg.pnote[p.id]=nt;res.ok++;continue}
   if((m=l.match(/^ASK\s*(\d+)\s*:\s*(.+)$/i))){const p=cfg.paras[+m[1]-1];if(p){(cfg.asks[p.id]=cfg.asks[p.id]||[]).push(m[2].trim());res.ok++}continue}
   if((m=l.match(/^(TA|CC|LR|GRA)\s*:\s*(.+)$/i))){const k=m[1].toLowerCase(),parts=m[2].split('|').map(x=>x.trim());const b=parts.find(x=>/^band\s*[\d.]+$/i.test(x));cfg.crit[k].note=parts.filter(x=>x!==b).join(' ');if(b)cfg.crit[k].band=b.replace(/\D*([\d.]+).*/,'$1');res.ok++;continue}
   if((m=l.match(/^(LINKER|MISTAKE)\s*\[?(\d+)\.(\d+)\]?\s*"([^"]+)"\s*(?:(?:->|→|=>)\s*"([^"]*)")?\s*(.*)$/i))){const x=S(+m[2],+m[3]);if(!x){res.miss.push(l);continue}const sp=findSpan(x.s,m[4]);if(!sp){res.miss.push(l);continue}
    const parts=(m[6]||'').split('|').map(y=>y.trim()).filter(Boolean);
    if(m[1].toUpperCase()==='LINKER'){const t={v:{},note:''};opts('lk',parts,t);const key=x.s.id+'.'+sp[0];cfg.lk[key]={...(cfg.lk[key]||{}),...t.v,note:t.note};res.ok++}
    else{let cat='Grammar',note='';parts.forEach(pt=>{const c=CATS.find(c=>c.toLowerCase()===pt.toLowerCase());if(c)cat=c;else if(/^note:/i.test(pt))note=pt.slice(5).trim()});cfg.marks.push({id:nid('m'),sid:x.s.id,s:sp[0],e:sp[1],cat,fix:m[5]==null?undefined:m[5],msg:note,note,src:'ai'});res.ok++}
    continue}
   if((m=l.match(/^\[?(\d+)\.(\d+)\]?\s*[:.-]?\s*([A-Za-z-]+)\s*(.*)$/))){const r=RMAP[m[3].toLowerCase()];if(!r)continue;const x=S(+m[1],+m[2]);if(!x){res.miss.push(l);continue}
    cfg.roles[x.s.id]=r;delete cfg.auto[x.s.id];const t={v:{},note:''};opts(r,(m[4]||'').split('|').map(y=>y.trim()).filter(Boolean),t);cfg.judge[x.s.id]=t.v;if(t.note)cfg.note[x.s.id]=t.note;res.ok++}}
  const M=new Set(cfg.marks.map(m=>m.sid+'.'+m.s));cfg.sugg=cfg.sugg.filter(g=>!M.has(g.sid+'.'+g.s));return res}
 /* ---------- codes students send to the teacher ---------- */
 const enc=o=>btoa(unescape(encodeURIComponent(JSON.stringify(o))));
 const dec=s=>JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/^PEEL-WORK\s*/,'').replace(/\s+/g,'')))));
 return{ROLES,PR,MENU,WANT,Q,PQ,G,LG,CATS,FN,CRIT,THES,prep,all,findS,sText,spanText,nWords,stem,lem,linkers,suggest,offHints,stype,qtype,stats,crit,essayHTML,legend,strip,splitAt,mergeNext,quick,quickIssues,takeIssues,prompt,parseAI,findSpan,enc,dec,nid,OPIN};
})();
/* ===== end WR ===== */
