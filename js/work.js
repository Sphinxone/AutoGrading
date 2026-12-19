'use strict';
const {chapters,version}=window.libraryData;
let chapter, rules, tab='capture', grading=false, stopping=false, generation=0;
const routes=[...document.querySelectorAll('nav [data-tab]')];
function tag(parent,name,text,cls=''){
  const el=document.createElement(name);
  el.textContent=text;el.className=cls;parent.append(el);return el;
}
function reference(parent,c){
  for(const [name,idx,page] of [['教材原页',0,c.sheets[0]],['答案原页',1,c.answers[0]]]){
    const link=tag(parent,'a',name);
    link.href='material/'+version+'-'+idx+'.pdf#page='+page;
    link.target='_blank';link.rel='noopener';
  }
}
function catalog(){
  $('catalog').replaceChildren();
  for(const c of chapters){
    if(!(c.code+c.title).includes($('search').value.trim())) continue;
    const card=tag($('catalog'),'article','');
    tag(card,'h3',c.code+'　'+c.title);
    tag(card,'p','第 '+c.pages.join('、')+' 页　·　'+c.questions.length+' 题');
    if(c.issues.length)tag(card,'small','原编号跳过 '+c.issues.join('、')+'，请核对','error');
    const row=tag(card,'div','','row');
    reference(row,c);
    action(row,'选择并录入',()=>{selectChapter(c);route('capture')},'use');
  }
}
function refreshBatch(){
  const c=chapter;
  $('mode').replaceChildren();$('options').replaceChildren();
  for(const [id,name] of [['all','整本'],['even','双页'],['odd','单页']]){
    if(!plans[id].length)continue;
    $('mode').add(new Option(name+' '+plans[id].join(' → '),id));
    for(const d of [1,-1]){
      action($('options'),name+'　P'+plans[id].join(' → P')+'　｜　'+(d===1?'正序 S001 → S'+pad(limit):'反序 S'+pad(limit)+' → S001'),()=>{
        $('mode').value=id;$('order').value=d;apply();route('capture');
      });
    }
  }
  $('number').max=limit;
  $('batch').textContent=c.code+' · '+limit+' 人 × '+c.pages.length+' 页';
  $('quantity').textContent=limit+' 人 · 每人 '+c.pages.length+' 页';
}
function selectChapter(c,force=false){
  if(grading||busy){$('chapter').value=chapter.id;return message('请先等待当前操作完成',true)}
  if(chapter===c&&!force)return;
  generation++;
  chapter=c;$('chapter').value=c.id;
  rules=structuredClone(c.questions);
  folder=null;photoFiles.clear();saved.clear();confirmed.clear();skipped.clear();history=[];showSkipped=false;
  $('path').textContent='请选择批次根目录 · 章节子目录 '+c.id;
  $('secret').value='';$('job').textContent='';
  plans.all=c.pages;plans.even=c.pages.filter(p=>p%2===0);plans.odd=c.pages.filter(p=>p%2);
  refreshBatch();
  $('subtitle').textContent=c.title+'　·　第 '+c.pages.join('、')+' 页　·　'+rules.length+' 题';
  $('mode').value='all';$('order').value=1;apply();initPolicy();
  message('已选择 '+c.code+'，请选择批次文件夹');
  route(tab);
}
function route(id){
  if(busy)return;
  tab=id;
  for(const item of routes){
    const active=item.dataset.tab===id;
    item.classList.toggle('active',active);$(item.dataset.tab).hidden=!active;
    if(active)$('title').textContent=item.textContent.slice(1).trim();
  }
  $('camera').hidden=id!=='capture';
  if(id==='matrix'){
    $('grid').replaceChildren();
    tag($('grid'),'h2','逐页进度 · 点击已拍页查看，未拍页补拍');
    for(let n=1;n<=limit;n++){
      const row=tag($('grid'),'div','','row');
      tag(row,'strong','S'+pad(n));
      for(const p of plans.all){
        const done=saved.has(key(n,p));
        action(row,'P'+p+(done?' ✓':skipped.has(key(n,p))?' 跳过':' 待拍'),()=>openPage(n,p),done?'saved':'');
      }
    }
  }
  if(id==='results')reviews().catch(e=>message(e.message,true));
}
function drawRules(){
  const box=$('rules');box.replaceChildren();
  const row=tag(box,'div','','row');reference(row,chapter);
  tag(row,'b','逐题评分标准');
  if(chapter.issues.length)tag(box,'p','原卷跳号 '+chapter.issues.join('、')+'，请核对原页。该章结果均标为待复核。','error');
  for(const r of rules){
    const line=tag(box,'div','','row');
    tag(line,'strong','P'+r.page+'　题 '+r.id);
    const input=tag(line,'input','');input.type='number';input.min=1;input.max=100;input.value=r.max;
    input.oninput=()=>r.max=input.valueAsNumber;
    tag(line,'small','分');
    const text=tag(line,'textarea','');text.value=r.rule;text.oninput=()=>r.rule=text.value;
  }
}
async function post(url,payload){
  if(location.protocol==='file:')throw Error('请双击项目中的「启动批改助手.cmd」使用本地解析与批改服务');
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!res.ok)throw Error('本地服务不可用');
  const data=await res.json();if(data.error)throw Object.assign(Error(data.error),{usage:data.usage});return data;
}
async function photos(dir){
  const map=new Map();
  for await(const file of dir.values()){
    const match=/^P(\d+)_.*\.jpg$/i.exec(file.name);
    if(match&&file.kind==='file'&&plans.all.includes(+match[1])&&(await file.getFile()).size){
      const p=+match[1];
      if(!map.has(p)||file.name>map.get(p).name)map.set(p,file);
    }
  }
  return plans.all.map(p=>map.get(p));
}
const resultName='章节评阅.json';
async function previous(dir){
  try{return JSON.parse(await (await (await dir.getFileHandle(resultName)).getFile()).text())}
  catch(e){if(e.name!=='NotFoundError')throw e;return null}
}
async function saveResult(dir,data){
  const f=await dir.getFileHandle(resultName,{create:true});
  const out=await f.createWritable();await out.write(JSON.stringify(data,null,2));await out.close();
}
function completeStudents(){
  return [...confirmed].sort((a,b)=>a-b);
}
function encode(file){
  return new Promise((ok,fail)=>{
    const reader=new FileReader();reader.onerror=()=>fail(reader.error);
    reader.onload=()=>ok(reader.result.split(',')[1]);reader.readAsDataURL(file);
  });
}
function same(data,files){
  return data?.version===version&&data.chapter===chapter.id&&JSON.stringify(data.sources)===JSON.stringify(files.map(f=>f?.name));
}
$('provider').onchange=()=>{
  const google=$('provider').value==='gemini';
  $('model').hidden=!google;
  $('secret').value='';
  $('secret').placeholder=google?'Google AI Studio API Key':'DeepSeek API 密钥';
  $('destination').textContent=google?'Google Gemini':'DeepSeek';
};
$('grade').onclick=async()=>{
  if(grading)return;
  const provider=$('provider').value,model=$('model').value.trim();
  if(provider==='gemini'&&!/^gemini-[a-zA-Z0-9._-]+$/.test(model))return message('请填写 Gemini 模型 ID',true);
  const students=completeStudents(),token=$('secret').value.trim();
  if(!folder||!students.length)return message('请先选择批次并确认至少一名学生已录入完成',true);
  if(!token)return message('请填写 API 密钥',true);
  if(rules.some(r=>!Number.isInteger(r.max)||r.max<1||r.max>100||!r.rule.trim()))return message('请检查各题评分标准与分值',true);
  if(!confirm('将按当前标准批改 '+chapter.code+'，最多 '+students.length+' 人。会发送作业图片和评分材料至 '+$('destination').textContent+' 可能产生费用。已评且照片未变的学生将跳过。继续吗？'))return;
  grading=true;stopping=false;$('secret').value='';
  const root=folder;
  const disabled=['provider','model','secret','grade','folder','chapter','resize','parse'];
  for(const id of disabled)$(id).disabled=true;
  $('policy').inert=$('rules').inert=true;
  let done=0,skips=0;
  try{
    for(const n of students){
      if(stopping)break;
      const dir=await root.getDirectoryHandle('匿名-'+pad(n));
      const files=await photos(dir);
      if(files.some(f=>!f))throw Error('缺少照片 S'+pad(n));
      const old=await previous(dir);
      if(same(old,files)){skips++;continue}
      $('job').textContent='正在批改 S'+pad(n)+' · 已完成 '+done+' 人';
      const payload={guidance:$('guidance').value.trim(),provider,model:provider==='gemini'?model:'deepseek-flash',chapter:chapter.id,version,rules,key:token,photos:await Promise.all(files.map(async f=>encode(await f.getFile())))};
      const label=chapter.id+' · S'+pad(n)+' · '+payload.model;
      const result=await post('/grade',payload).catch(e=>{account(e.usage,label);throw e});
      account(result.usage,label);
      const record={...result,guidance:payload.guidance,chapter:chapter.id,version,sources:files.map(f=>f.name),rules};
      if(!same(record,await photos(dir)))throw Error('照片已变更，未保存旧评分');
      if(old){
        const backup=await dir.getFileHandle('历史评阅_'+Date.now()+'.json',{create:true});
        const out=await backup.createWritable();await out.write(JSON.stringify(old));await out.close();
      }
      await saveResult(dir,record);done++;
    }
    $('job').textContent=(stopping?'已暂停':'已完成')+' · 新评 '+done+' 人 · 已有结果 '+skips+' 人';
  }catch(e){$('job').textContent='已暂停 · '+e.message}
  finally{grading=false;$('policy').inert=$('rules').inert=false;for(const id of disabled)$(id).disabled=false;if(tab==='results')route(tab)}
};
$('stop').onclick=()=>{stopping=true};
async function reviews(){
  const box=$('marks');box.replaceChildren();
  const gen=generation, root=folder;
  const head=tag(box,'h2',grading?'批改中，完成或暂停后可复核':'暂未找到本章成绩');
  if(!root||grading)return;
  const batchUsage=[],batch=tag(box,'p','');
  let count=0;
  for(const n of completeStudents()){
    const dir=await root.getDirectoryHandle('匿名-'+pad(n)),record=await previous(dir);
    if(gen!==generation||root!==folder||tab!=='results')return;
    if(!record)continue;
    const files=await photos(dir);
    if(!same(record,files)){tag(box,'p','S'+pad(n)+' 照片或教材已变更，需重新批改');continue}
    head.textContent='本章已评 '+(++count)+' 人';
    const details=tag(box,'details',''),summary=tag(details,'summary','');
    function update(){
      summary.textContent='S'+pad(n)+'　'+record.marks.reduce((s,m)=>s+m.score,0)+' / '+record.rules.reduce((s,r)=>s+r.max,0)+' 分　·　待复核 '+record.marks.filter(m=>m.review).length+' 题　'+(record.model||'');
    }
    update();
    const rows=record.usage||[];
    batchUsage.push(...rows);
    batch.textContent='当前批次有效评阅记录 · '+usageLine(batchUsage);
    const audit=tag(details,'details','','audit');
    tag(audit,'summary','用量与当次评分标准 · '+usageLine(rows));
    for(const r of rows)tag(audit,'p',r.phase+' · '+usageLine([r]));
    tag(audit,'p',record.guidance??'旧记录未保存通用要求');
    for(const r of record.rules)tag(audit,'p','题 '+r.id+' · '+r.max+' 分　'+r.rule);
    const links=tag(details,'div','','row');reference(links,chapter);
    const img=tag(details,'img','');
    files.forEach((f,i)=>action(links,'查看 P'+plans.all[i],async()=>{if(img.src)URL.revokeObjectURL(img.src);img.src=URL.createObjectURL(await f.getFile())}));
    record.marks.forEach((m,i)=>{
      const row=tag(details,'div','','row');tag(row,'b','题 '+m.id);
      const answer=tag(row,'span',m.answer+'　'+m.note);
      if(m.attempts?.length){
        const audit=tag(answer,'details','');
        tag(audit,'summary','查看各轮识别结果');
        for(const a of m.attempts)tag(audit,'p',a.phase+' · '+a.score+' 分　'+a.answer);
      }
      const input=tag(row,'input','');input.type='number';input.value=m.score;input.min=0;input.max=record.rules[i].max;
      tag(row,'small','/ '+input.max);
      action(row,m.review?'确认复核':'保存改分',async e=>{
        const button=e.currentTarget;
        if(!input.value||!input.checkValidity())return message('分值越界',true);
        try{
          if(grading||!same(record,await photos(dir)))throw Error('照片已变更或正在批改');
          m.score=input.valueAsNumber;m.review=false;m.manual=true;
          await saveResult(dir,record);update();button.textContent='已保存';
        }catch(err){message(err.message,true)}
      });
    });
  }
}
$('parse').onclick=()=>run(async()=>{
  message('正在用 Word 重新排版并解析，请稍候…');
  await post('/parse',{});location.reload();
});
$('search').oninput=catalog;
for(const el of document.querySelectorAll('[data-tab]'))el.onclick=()=>route(el.dataset.tab);
for(const c of chapters)$('chapter').add(new Option(c.code+' '+c.title,c.id));
$('chapter').onchange=()=>selectChapter(chapters.find(c=>c.id===$('chapter').value));
$('total').textContent=chapters.length+' 个章节或课时 · '+chapters.reduce((s,c)=>s+c.questions.length,0)+' 题 · 来源为校本答案目录中的习题和答案 DOCX';
renderMeter();catalog();selectChapter(chapters.find(c=>c.id==='2.2.1.3')||chapters[0]);