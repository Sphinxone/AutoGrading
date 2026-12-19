'use strict';
const $ = id => document.getElementById(id);
const video = document.querySelector('video'), dialog = document.querySelector('dialog');
const pad = n => String(n).padStart(3,'0');
const key = (n,p) => pad(n)+' · P'+p;
let limit=0, pending=null, lastUrl='';
const confirmed=new Set();
const marker='录入待确认.txt';
let restored=[], photoFiles=new Map();
function resumeConfirmation(){
  if(!restored.length)return;
  const {n,p,dir,photo}=restored.shift();
  pending={n,p,dir,resume:position};
  target=[n,p];
  if(lastUrl)URL.revokeObjectURL(lastUrl);
  lastUrl=URL.createObjectURL(photo);
  render();
  showBook(n,p,'已保存');
}
function showSize(){
  $('size').value=limit||'';
  $('dismissSize').hidden=!limit;
  $('size').oninput();
  $('setup').showModal();
}
$('size').oninput=()=>{
  const count=$('size').valueAsNumber;
  $('expected').textContent=Number.isSafeInteger(count)&&count>0?'每人 '+plans.all.length+' 页，预计拍摄 '+(count*plans.all.length)+' 张':'';
};
$('resize').onclick=showSize;
$('dismissSize').onclick=()=>$('setup').close();
$('setup').oncancel=e=>{if(!limit)e.preventDefault()};
$('batchForm').onsubmit=e=>{
  e.preventDefault();
  const input=$('size'), count=input.valueAsNumber;
  if(!Number.isSafeInteger(count)||count<1)return;
  if([...saved].some(id=>Number(id.split(' ')[0])>count)){
    $('expected').textContent='已有超出该人数的照片，请核对学生编号。';
    return;
  }
  $('setup').close();
  if(count===limit)return;
  limit=count;
  $('number').max=count;
  if(window.libraryData){
    refreshBatch();
    $('mode').value=plan;
    $('order').value=direction;
    route(tab);
  }else $('quantity').textContent=count+' 人 · 每人 '+plans.all.length+' 页';
  skipped=new Set([...skipped].filter(id=>Number(id.split(' ')[0])<=limit));
  history=history.filter(([n])=>n<=limit);
  reset();
  message('本批 '+count+' 人 · '+(folder?'按 F8 拍照':'请选择批次文件夹并连接摄像头'));
};
const plans = {all:[54,55,56], even:[54,56], odd:[55]};
let plan='all', direction=1, position=0, target=null, folder=null, busy=false;
let saved=new Set(), skipped=new Set(), history=[], showSkipped=false;
function at(i){
  const pages=plans[plan], offset=Math.floor(i/pages.length);
  return offset>=limit ? null : [direction===1 ? offset+1 : limit-offset,pages[i%pages.length]];
}
function next(i){
  while(at(i) && (saved.has(key(...at(i))) || skipped.has(key(...at(i))))) i++;
  return i;
}
function message(text,error=false){
  const banner=$('feedback');
  banner.textContent=text;
  banner.className=error?'error':text.startsWith('正在')?'wait':'';
  const out=document.querySelector('output');
  out.textContent=text;
  out.className=error?'error':'';
}
function action(parent,text,fn,cls=''){
  const button=document.createElement('button');
  button.className=cls;
  button.textContent=text;
  button.onclick=fn;
  parent.append(button);
}
function retake(n,p){
  target=[n,p];
  render();
  message('单次补拍 '+key(n,p)+'，保留原文件');
}
function render(){
  const current=at(position), display=target||current, upcoming=at(next(position+1));
  const n=display?.[0] || (direction===1?limit:1);
  $('student').textContent=display?'S'+pad(n):'结束';
  $('page').textContent=display?'P'+display[1]:'—';
  $('label').textContent=target?'单次补拍':current?'当前学生':'本轮已结束';
  $('hint').textContent=target?'补拍后自动返回':!current?(plan==='even'?'核对书堆顺序，再开始单页轮':'请核对缺页与整本进度'):
    (display[1]%2?'左侧 · 单页':'右侧 · 双页')+(upcoming?'　下一张 '+key(...upcoming):'　本轮最后一张');
  $('return').textContent=target&&current?'返回 '+key(...current):'';
  $('number').value=n;
  $('skip').disabled=!current||!!target;
  $('cancel').hidden=!target;
  $('shoot').disabled=!display;
  $('pages').replaceChildren();
  for(const p of plans.all){
    const id=key(n,p), done=saved.has(id);
    action($('pages'),'P'+p+(done?' ✓':skipped.has(id)?' 缺':''),()=>openPage(n,p),
      (done?'saved ':'')+(display?.[1]===p?'active':''));
  }
  const complete=confirmed.size;
  $('count').textContent=saved.size+' / '+limit*plans.all.length;
  $('books').textContent=complete+' / '+limit;
  document.querySelector('progress').max=limit*plans.all.length;
  if($('summary')) $('summary').textContent='已保存 '+saved.size+' 页 · 已确认 '+complete+' 人';
  document.querySelector('progress').value=saved.size;
  $('missing').textContent=showSkipped?'返回最近':'本次跳过 '+skipped.size;
  $('list').replaceChildren();
  const rows=showSkipped?[...skipped].map(id=>[Number(id.split(' ')[0]),Number(id.split("P")[1]),'待补']):history;
  if(!rows.length) $('list').textContent=showSkipped?'没有跳过的页面':'拍摄后点击记录可查看原图';
  for(const [s,p,status,file] of rows) action($('list'),key(s,p)+'　　 '+status+(saved.has(key(s,p))?'　查看':'　补拍'),()=>openPage(s,p,file));
}
function reset(i=0){
  position=next(i);
  target=null;
  render();
}
function apply(){
  plan=$('mode').value;
  direction=Number($('order').value);
  reset();
  message('已按所选顺序定位，自动略过已保存及本次跳过的页');
}
$('mode').onchange=()=>{ $('order').value=$('mode').value==='odd'?'-1':'1'; apply(); };
$('order').onchange=$('apply').onclick=apply;
$('jump').onclick=()=>{
  const n=$('number').valueAsNumber;
  if(!Number.isInteger(n)||n<1||n>limit) return message('请输入 1 至 '+limit+' 的整数',true);
  const i=(direction===1?n-1:limit-n)*plans[plan].length;
  const j=next(i);
  if(at(j)?.[0]!==n) return openPage(n,plans[plan][0]);
  reset(j);
  message('已定位至 '+key(...at(position)));
};
$('missing').onclick=()=>{showSkipped=!showSkipped; render();};
$('cancel').onclick=()=>{if(pending){showBook(pending.n,pending.p,'已保存');return} target=null; render();message('已取消补拍');};
function finish(n,p,status,dir=null){
  const id=key(n,p);
  if(status==='跳过') skipped.add(id);
  else { saved.add(id); skipped.delete(id); }
  history.unshift([n,p,status,photoFiles.get(id)]);
  history.length=Math.min(history.length,20);
  const resume=pending?.resume??(position+(target?0:1));
  if(status!=='跳过'&&plans.all.every(page=>saved.has(key(n,page)))){
    confirmed.delete(n);
    pending={n,p,resume,dir};
    render();
    showBook(n,p,status);
    return;
  }
  reset(resume);
  message((status==='跳过'?'':'✓ ')+id+'　'+status+(at(position)?'':'　·　本轮结束，请核对进度'));
}
function showBook(n,p,status){
  const upcoming=at(next(pending.resume));
  $('doneTitle').textContent='S'+pad(n)+' · '+plans.all.length+' 页已拍齐';
  $('lastShot').textContent='✓ 第 '+p+' 页'+status+'，照片已写入本机。';
  $('preview').hidden=!lastUrl;
  if(lastUrl)$('preview').src=lastUrl;
  $('preview').onclick=()=>openPage(n,p);
  $('redo').replaceChildren();
  for(const page of plans.all)action($('redo'),'重拍 P'+page,()=>startRetake(n,page));
  $('confirmBook').textContent='确认完成'+(upcoming?' · 继续 S'+key(...upcoming):' · 结束本轮')+'  ↵';
  message('✓ '+key(n,p)+' '+status+'，请确认该生录入完成');
  if(!$('done').open)$('done').showModal();
  checkBook(n,p);
}
$('done').oncancel=e=>e.preventDefault();
$('confirmBook').onclick=async()=>{
  const {n,resume,dir}=pending;
  if(dir){
    $('done').inert=true;
    try{await dir.removeEntry(marker)}
    catch(e){
      if(e.name!=='NotFoundError'){
        $('lastShot').textContent='确认失败，请检查文件夹写入权限后再试。';
        return;
      }
    }finally{$('done').inert=false}
  }
  confirmed.add(n);
  pending=null;
  $('done').close();
  for(const el of document.querySelectorAll('.sidebar,.page-header select,.panel,main nav,main>aside'))el.inert=false;
  reset(resume);
  message('✓ S'+pad(n)+' 已确认完成'+(at(position)?'，请拍摄 S'+key(...at(position)):' · 本轮结束'));
  resumeConfirmation();
};
$('skip').onclick=()=>finish(...at(position),'跳过');
async function run(fn){
  if(busy) return;
  busy=true;
  document.querySelector('main').inert=true;
  try {await fn();}
  catch(e){if(e.name!=='AbortError') message('操作未完成，请检查设备或文件夹权限。'+e.message,true);}
  finally{busy=false;document.querySelector('main').inert=false;}
}
$('folder').onclick=()=>run(async()=>{
  if(!window.showDirectoryPicker) return message('请使用桌面版 Edge 或 Chrome 打开此页面',true);
  const root=await window.showDirectoryPicker({mode:'readwrite'});
  const dir=window.libraryData && root.name!==chapter.id ? await root.getDirectoryHandle(chapter.id,{create:true}) : root;
  const found=new Set(), waiting=[],ready=[], handles=new Map();
  message('正在读取批次照片…');
  for await(const entry of dir.values()){
    if(entry.kind!=='directory'||!/^匿名-\d{3,}$/.test(entry.name)) continue;
    const n=Number(entry.name.slice(3));
    if(n<1||n>limit) continue;
    const latest=new Map();
    let flag=false;
    for await(const f of entry.values()){
      if(f.name===marker)flag=true;
      const match=/^P(\d+)_.+\.jpg$/i.exec(f.name);
      if(match&&plans.all.includes(+match[1])&&f.kind==='file'&&(await f.getFile()).size){
        const p=+match[1];
        found.add(key(n,p));
        if(!latest.has(p)||latest.get(p).name<f.name)latest.set(p,f);
      }
    }
    for(const [p,file] of latest)handles.set(key(n,p),file);
    if(latest.size===plans.all.length){
      if(!flag)ready.push(n);
      else{
        const p=plans.all.at(-1);
        waiting.push({n,p,dir:entry,photo:await latest.get(p).getFile()});
      }
    }
  }
  folder=dir; saved=found; photoFiles=handles; confirmed.clear();
  restored=waiting;
  ready.forEach(n=>confirmed.add(n));
  skipped.clear(); history=[]; showSkipped=false;
  $('path').textContent='本机 · '+dir.name+'　仅保存照片';
  reset();
  message('已读取 '+found.size+' 页，重新打开批次时跳过记录会重置');
  resumeConfirmation();
});
async function connect(id){
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{
    ...(id?{deviceId:{exact:id}}:{}),width:{ideal:3264},height:{ideal:2448}
  }});
  video.srcObject?.getTracks().forEach(t=>t.stop());
  video.srcObject=stream;
  $('empty').hidden=true;
  const track=stream.getVideoTracks()[0];
  track.onended=()=>{if(video.srcObject===stream){$('empty').hidden=false;message('摄像头已断开',true);}};
  $('camera').textContent='切换设备 · '+track.label;
  message(folder?'按 F8 拍照':'请选择批次文件夹');
}
$('connect').onclick=()=>run(()=>connect());
$('camera').onclick=()=>run(async()=>{
  if(!video.srcObject) await connect();
  $('devices').replaceChildren();
  for(const d of await navigator.mediaDevices.enumerateDevices())
    if(d.kind==='videoinput') $('devices').add(new Option(d.label,d.deviceId));
  dialog.showModal();
});
$('choose').onclick=()=>{dialog.close();run(()=>connect($('devices').value));};
$('back').onclick=()=>dialog.close();
function shoot(){
  if(document.querySelector('dialog[open]')||!limit)return;
  return run(async()=>{
    try{
    const dest=target||at(position);
    if(!dest) return message('本轮结束，请确认下一轮顺序');
    if(!folder) return message('请先选择本机批次文件夹',true);
    if(video.readyState<2||!video.videoWidth||video.srcObject?.getVideoTracks()[0]?.readyState!=='live')
      return message('摄像头尚未就绪，未推进页码',true);
    const [n,p]=dest, canvas=document.createElement('canvas');
    canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    canvas.getContext('2d').drawImage(video,0,0);
    message('正在保存 '+key(n,p));
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.96));
    if(!blob?.size) throw Error('照片编码失败');
    const dir=await folder.getDirectoryHandle('匿名-'+pad(n),{create:true});
    const now=new Date();
    const time=new Date(now-now.getTimezoneOffset()*60000).toISOString().replace(/\D/g,'').replace(/^(\d{8})(\d{6})/, (match,date,clock)=>date+'_'+clock+'_');
    const file=await dir.getFileHandle('P'+p+'_'+time+'.jpg',{create:true});
    if((await file.getFile()).size) throw Error('同名照片已存在，请重拍');
    const stream=await file.createWritable();
    const finalPage=plans.all.every(page=>page===p||saved.has(key(n,page)));
    try{
      await stream.write(blob);
      if(finalPage)await dir.getFileHandle(marker,{create:true});
      await stream.close();
    }
    catch(e){await stream.abort().catch(()=>{});throw e;}
    if(lastUrl)URL.revokeObjectURL(lastUrl);
    lastUrl=URL.createObjectURL(blob);
    photoFiles.set(key(n,p),file);
    finish(n,p,target?'已补拍':'已保存',dir);
    }catch(e){message('拍照保存失败，未推进页码。'+e.message,true);}
  });
}
$('shoot').onclick=shoot;
window.addEventListener('keydown',e=>{
  if(e.key!=='F8'||$('capture')?.hidden) return;
  e.preventDefault();
  if(!e.repeat&&!dialog.open&&!busy&&!$('capture')?.hidden&&!e.target.matches('input,textarea')) shoot();
});
render();
message('选择批次文件夹并连接摄像头，按 F8 连续录入');
queueMicrotask(showSize);
