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
    scrollIntoView(){},focus(){},reset(){}
  };
}
function load(filename) {
  const html=readFileSync(path.join(__dirname,filename),'utf8');
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
  const els={};
  const document={getElementById(id){return els[id]??=fakeElement()},createElement:fakeElement,createTextNode(t){return {textContent:t}}};
  const mock={document,console,window:{},URL,setTimeout,clearTimeout,confirm:()=>true,Option:class{constructor(text,value){this.textContent=text;this.value=value}}};
  const c=vm.createContext(mock);
  const scriptLocal=filename==='portal.html'?script.slice(0,script.lastIndexOf('(async()=>{try{')):script;
  // Compile all the real page code; run with an isolated DOM and without the live login bootstrap.
  new vm.Script(script);
  new vm.Script(scriptLocal).runInContext(c);
  return {run:s=>vm.runInContext(s,c),el:id=>document.getElementById(id)};
}
const eq=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b);

(async()=>{
  const p=load('portal.html');
  p.run(`window.rpcCalls=[];db={
    auth:{getUser:async()=>({data:{user:{email:'teste@example.test'}}})},
    rpc:async(name,p)=>{window.rpcCalls.push([name,p]);
      if(name==='recuperar_simulado_v8')return {data:{encontrado:true,simulado_id:'s',questoes:window.fixture}};
      if(name==='finalizar_simulado_v8')return {data:{acertos:2,total:2,percentual:100,questoes:[{questao_id:'q4',resposta:'D',gabarito:'D',correta:true},{questao_id:'q5',resposta:'E',gabarito:'E',correta:true}]}};
      throw Error(name)}};
    window.fixture=[{questao_id:'q4',enunciado:'Com quatro',alternativas:['1','2','3','4'],resposta:'E'},{questao_id:'q5',enunciado:'Com cinco',alternativas:['1','2','3','4','5']}];
    loadQuiz({simulado_id:'s',questoes:window.fixture});`);
  eq(p.run('answers'),['','']);
  assert.equal(p.el('options').children.length,4);
  assert.equal(p.el('options').children.at(-1).children[0].value,'D');
  p.el('options').children.at(-1).children[0].onchange();
  p.el('next').onclick();
  assert.equal(p.el('options').children.length,5);
  p.el('options').children.at(-1).children[0].onchange();
  eq(p.run('answers'),['D','E']);
  assert.equal(p.run('validQuestions([{questao_id:"q",enunciado:"x",alternativas:["a","b","c"]}])'),false);
  p.run('answers[0]="E"');
  await p.run('finish()');
  assert.equal(p.run('window.rpcCalls.length'),0);
  p.run('answers[0]="D"');
  await p.run('finish()');
  eq(p.run('window.rpcCalls[0][1].p_respostas.map(x=>x.resposta)'),['D','E']);
  assert.equal(p.el('scoreHits').textContent,'2 de 2');
  assert.equal(p.el('review').children.length,2);
  await p.run('resume()');
  assert.equal(p.el('options').children.length,4);

  const a=load('painel-professor-definitivo.html');
  a.run("req=async()=>[]");
  a.run(`session={};role='admin';disciplines=[{id:'m',nome:'Matemática'}];topics=[{id:'p',nome:'Geometria Plana',disciplina_id:'m'}];
    rows=[{id:'q4',assunto_id:'p',enunciado:'Quatro já gravada',alternativas:['1','2','3','4'],resposta:'D',resolucao:'R',tipo:'multipla_escolha',status:'rascunho',acesso:'premium'}];
    edit('q4')`);
  assert.equal(a.el('choiceCount').value,'4');
  assert.equal(a.el('choiceE').disabled,true);
  assert.equal(a.el('answerChoice').value,'D');
  a.el('choiceCount').value='5';a.el('choiceCount').onchange();
  assert.equal(a.el('choiceE').disabled,false);
  a.el('answerChoice').value='E';
  a.el('choiceCount').value='4';a.el('choiceCount').onchange();
  assert.equal(a.el('answerChoice').value,'');
  a.el('answerChoice').value='D';
  eq(a.run('readChoices()'),['1','2','3','4']);
  a.run(`window.fixture={disciplina:'Matemática',assunto:'Geometria Plana',enunciado:'Quatro no lote',alternativas:['a','b','c','d'],gabarito:'D',resolucao:'OK'};
  $('batch').value=JSON.stringify([window.fixture,{...window.fixture,enunciado:'Cinco no lote',alternativas:['a','b','c','d','e'],gabarito:'E'}]);`);
  await a.el('validateBatch').onclick();
  eq(a.run('validatedBatch.map(x=>[x.alternativas.length,x.resposta,x.status])'),[[4,'D','rascunho'],[5,'E','rascunho']]);
  a.run(`$('batch').value=JSON.stringify([{...window.fixture,gabarito:'E'}])`);
  await a.el('validateBatch').onclick();
  assert.match(a.el('batchStatus').textContent,/gabarito fora/);
  assert.equal(a.el('saveBatch').disabled,true);
  console.log('OK: edição, importação, recusa do gabarito E em A–D e correção simulada de A–D e A–E.');
})().catch(error=>{console.error(error);process.exitCode=1});
