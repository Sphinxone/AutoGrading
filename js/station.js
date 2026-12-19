'use strict';
const $ = id => document.getElementById(id);
const video = document.querySelector('video'), dialog = document.querySelector('dialog');
const pad = n => String(n).padStart(3,'0');
const key = (n,p) => pad(n)+' · P'+p;
let limit=200;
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
    action($('pages'),'P'+p+(done?' ✓':skipped.has(id)?' 缺':''),()=>retake(n,p),
      (done?'saved ':'')+(display?.[1]===p?'active':''));
  }
  let complete=0;
  for(let i=1;i<=limit;i++) if(plans.all.every(p=>saved.has(key(i,p)))) complete++;
  $('count').textContent=saved.size+' / '+limit*plans.all.length;
  $('books').textContent=complete+' / '+limit;
  document.querySelector('progress').max=limit*plans.all.length;
  if($('summary')) $('summary').textContent='已保存 '+saved.size+' 页 · 拍齐 '+complete+' 人';
  document.querySelector('progress').value=saved.size;
  $('missing').textContent=showSkipped?'返回最近':'本次跳过 '+skipped.size;
  $('list').replaceChildren();
  const rows=showSkipped?[...skipped].map(id=>[Number(id.slice(0,3)),Number(id.split("P")[1]),'待补']):history;
  if(!rows.length) $('list').textContent=showSkipped?'没有跳过的页面':'拍摄后点击记录可重拍';
  for(const [s,p,status] of rows) action($('list'),key(s,p)+'　　 '+status+'　↻',()=>retake(s,p));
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
  if(at(j)?.[0]!==n) return retake(n,plans[plan][0]);
  reset(j);
  message('已定位至 '+key(...at(position)));
};
$('missing').onclick=()=>{showSkipped=!showSkipped; render();};
$('cancel').onclick=()=>{target=null; render();message('已取消补拍');};
function finish(n,p,status){
  const id=key(n,p);
  if(status==='跳过') skipped.add(id);
  else { saved.add(id); skipped.delete(id); }
  history.unshift([n,p,status]);
  history.length=Math.min(history.length,20);
  reset(position+(target?0:1));
  message(id+'　'+status+(at(position)?'':'　·　本轮结束，请核对进度'));
}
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
  const found=new Set();
  message('正在读取批次照片…');
  for await(const entry of dir.values()){
    if(entry.kind!=='directory'||!/^匿名-\d{3}$/.test(entry.name)) continue;
    const n=Number(entry.name.slice(-3));
    if(n<1||n>limit) continue;
    for await(const f of entry.values()){
      const match=/^P(\d+)_.+\.jpg$/i.exec(f.name);
      if(match&&plans.all.includes(+match[1])&&f.kind==='file'&&(await f.getFile()).size) found.add(key(n,+match[1]));
    }
  }
  folder=dir; saved=found; skipped.clear(); history=[]; showSkipped=false;
  $('path').textContent='本机 · '+dir.name+'　仅保存照片';
  reset();
  message('已读取 '+found.size+' 页，重新打开批次时跳过记录会重置');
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
  return run(async()=>{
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
    try{await stream.write(blob);await stream.close();}
    catch(e){await stream.abort().catch(()=>{});throw e;}
    finish(n,p,target?'已补拍':'已保存');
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