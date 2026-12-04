const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const path=require('node:path');

function fakeElement(tag='div') {
  const children=[];
  const cls=new Set();
  return {tag,children,options:children,style:{}, value:'', innerText:'',textContent:'',disabled:false,required:false,hidden:false,checked:false,
    classList:{add:c=>cls.add(c),remove:c=>cls.delete(c),contains:c=>cls.has(c),toggle(c,on){if(on??!cls.has(c))cls.add(c);else cls.delete(c)}},
    add(x){children.push(x)},append(...xs){children.push(...xs)},replaceChildren(...xs){children.splice(0,children.length,...xs)},
    addEventListener(k,f){this['on'+k]=f},
    querySelector(q){return this[q]??=fakeElement()},
    scrollIntoView(){},focus(){},reset(){},setAttribute(){}
  };
}
function load(filename) {
  const html=readFileSync(path.join(__dirname,filename),'utf8');
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
  const els={};
  const document={getElementById(id){return els[id]??=fakeElement()},createElement:fakeElement,createTextNode(t){return {textContent:t}}};
  const mock={document,console,window:{},URL,URLSearchParams,setTimeout,clearTimeout,confirm:()=>true,Option:class{constructor(text,value){this.textContent=text;this.value=value}}};
  const c=vm.createContext(mock);
  const scriptLocal=filename==='portal.html'?script.slice(0,script.lastIndexOf('(async()=>{try{')):script;
  // Compile all the real page code; run with an isolated DOM and without the live login bootstrap.
  new vm.Script(script);
  new vm.Script(scriptLocal).runInContext(c);
  return {run:s=>vm.runInContext(s,c),el:id=>document.getElementById(id)};
}
const eq=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b);

(async()=>{
 const a=load('painel-professor-definitivo.html');
 const uid=i=>'00000000-0000-4000-8000-'+(''+i).padStart(12,'0');
 a.run(`session={};role='admin';cfg={url:'https://teste.supabase.co',key:'publica-ficticia'};window.requests=[];
 disciplines=[{id:'m',nome:'Matemática'}];
 topics=[{id:'${uid(1001)}',disciplina_id:'m',nome:'Geometria Plana'},{id:'${uid(1002)}',disciplina_id:'f',nome:'Cinemática'}];
 window.catalog=Array.from({length:211},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),assunto_id:i%2?'${uid(1001)}':'${uid(1002)}',enunciado:i===209?'Única questão sobre arco antigo':'Questão '+(i+1),fonte:'REF-'+(i+1),status:i%2?'rascunho':'publicada',acesso:'premium'}));
 fetch=async(raw,options)=>{
  const u=new URL(raw),p=u.searchParams, off=Number(p.get('offset')||0),lim=Number(p.get('limit')||50);
  window.requests.push({path:u.pathname,parameters:Object.fromEntries(p),prefer:options?.headers?.Prefer});
  if(u.pathname.endsWith('gabaritos')){
   const ids=p.get('questao_id').slice(4,-1).split(',');
   return {ok:true,headers:{get:()=>null},json:async()=>ids.map(questao_id=>({questao_id,resposta:'D',resolucao:'Comentário '+questao_id}))};
  }
  let data=window.catalog;
  if(p.get('select')==='enunciado') {
   const result=data.slice(off,off+Math.min(lim,200)).map(x=>({enunciado:x.enunciado}));
   return {ok:true,headers:{get:()=>null},json:async()=>result};
  }
  const term=p.get('or');
  if(term?.includes('REF-210'))data=data.filter(q=>q.fonte==='REF-210');
  else if(term?.includes('sem resultado'))data=[];
  else if(term?.includes('resposta lenta')){await new Promise(r=>setTimeout(r,30));data=[]}
  const id=p.get('assunto_id');
  if(id)data=data.filter(x=>id.startsWith('eq.')?x.assunto_id===id.slice(3):id.slice(4,-1).split(',').includes(x.assunto_id));
  if(p.get('status'))data=data.filter(x=>x.status===p.get('status').slice(3));
  const n=data.length;
  return {ok:true,headers:{get:()=>n?'0-'+(Math.min(lim,n)-1)+'/'+n:'*/0'},json:async()=>data.slice(off,off+lim)};
 };
 fillFilters();`);
 await a.run('loadQuestions(0)');
 assert.equal(a.el('count').textContent,'211');
 assert.equal(a.el('pageInfo').textContent,'Página 1 de 5');
 assert.equal(a.el('list').children.length,50);
 eq(a.run('rows[0].resposta'),'D');
 assert.equal(a.el('prevPage').disabled,true);
 await a.el('nextPage').onclick();
 assert.equal(a.el('pageInfo').textContent,'Página 2 de 5');
 assert.equal(a.el('list').children.length,50);
 eq(a.run('window.requests.filter(x=>x.path.endsWith("gabaritos")).map(x=>x.parameters.questao_id.slice(4,-1).split(",").length)'),[50,50]);
 await a.run('loadQuestions(4)');
 assert.equal(a.el('list').children.length,11);
 assert.equal(a.el('nextPage').disabled,true);
 assert.equal(a.el('prevPage').disabled,false);
 await a.run("queryText='REF-210';loadQuestions(0)");
 assert.equal(a.el('count').textContent,'1');
 eq(a.run('rows[0].fonte'),'REF-210');
 await a.run("queryText='';$('fd').value='m';fillFilters();loadQuestions(0)");
 assert.equal(a.el('count').textContent,'105');
 assert.equal(a.run("new URLSearchParams(listingUrl(0,'').split('?')[1]).get('assunto_id')"),`in.(${uid(1001)})`);
 a.el('all').checked=true;a.el('all').onchange();
 assert.equal(a.run('selected.size'),50);
 await a.el('nextPage').onclick();
 assert.equal(a.run('selected.size'),0);
 await a.run("queryText='sem resultado';loadQuestions(0)");
 assert.equal(a.el('list').children.length,0);
 assert.match(a.el('listStatus').textContent,/Nenhuma/);
 const concat=a.run(`textFilter('50% (A), "B" e C_D')`);
 assert.equal(concat.startsWith('"'),true);
 assert.equal(concat.endsWith('"'),true);
 assert.equal(concat.includes('C\\\\_D'),true);
 assert.equal(concat.includes('\\"B\\"'),true);
 assert.match(a.run(`new URLSearchParams(listingUrl(0,'${uid(210)}').split('?')[1]).get('or')`),/id\.eq\./);
 const l=a.run("queryText='resposta lenta';loadQuestions(0)");
 const f=a.run("queryText='REF-210';loadQuestions(0)");
 await Promise.all([l,f]);eq(a.run('rows[0].fonte'),'REF-210');
 a.run(`$('batch').value=JSON.stringify([{disciplina:'Matemática',assunto:'Geometria Plana',enunciado:'Unica questão sobre arco antigo',alternativas:['a','b','c','d'],gabarito:'D',resolucao:'Texto'}]);`);
 await a.el('validateBatch').onclick();
 assert.match(a.el('batchStatus').textContent,/já cadastrado no banco/);
 assert.equal(a.el('saveBatch').disabled,true);
 eq(a.run('window.requests.filter(x=>x.parameters.select==="enunciado").map(x=>x.parameters.offset)'),['0','200']);
 const search404=a.run("reqWithMeta=async()=>{throw Error('rede')};loadQuestions(0)");
 await assert.rejects(search404,/rede/);
 assert.equal(a.el('list').children.length,0);
 assert.match(a.el('listStatus').textContent,/rede/);
 console.log('OK: 211 registros paginados, busca em página antiga, filtros, gabaritos por página, seleção local, busca concorrente e duplicatas além da primeira página.');
})().catch(e=>{console.error(e);process.exitCode=1});
