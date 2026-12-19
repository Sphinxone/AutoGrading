'use strict';
const viewer=$('viewer'), photo=$('photo'), stage=$('photoStage');
let session=null, photoUrl='', zoom=1;
function startRetake(n,p){
  if($('done').open){
    $('done').close();
    for(const el of document.querySelectorAll('.sidebar,.page-header select,.panel,main nav,main>aside'))el.inert=true;
  }
  if($('capture')?.hidden)route('capture');
  retake(n,p);
}
function releasePhoto(){
  photo.hidden=true;
  photo.removeAttribute('src');
  if(photoUrl)URL.revokeObjectURL(photoUrl);
  photoUrl='';
}
function resizePhoto(scale,x=stage.clientWidth/2,y=stage.clientHeight/2){
  if(photo.hidden||!photo.naturalWidth)return;
  const rect=photo.getBoundingClientRect(),box=stage.getBoundingClientRect();
  const fx=(box.left+x-rect.left)/rect.width,fy=(box.top+y-rect.top)/rect.height;
  zoom=Math.max(1,Math.min(8,scale));
  const fit=Math.min(stage.clientWidth/photo.naturalWidth,stage.clientHeight/photo.naturalHeight);
  photo.style.width=photo.naturalWidth*fit*zoom+'px';
  photo.style.height=photo.naturalHeight*fit*zoom+'px';
  stage.scrollLeft=photo.clientWidth*fx-x;
  stage.scrollTop=photo.clientHeight*fy-y;
  photo.style.cursor=zoom===1?'zoom-in':'zoom-out';
  $('smaller').disabled=zoom===1;
  $('larger').disabled=zoom===8;
}
// Limit resident images to a few pages, including when a batch contains hundreds of books.
const corrections=new Map();
let processing=Promise.resolve(),checkId=0;
function corrected(handle,page){
  if(corrections.has(handle))return corrections.get(handle);
  const id=chapter.id, rev=version;
  const task=processing.then(async()=>{
    const photo=await encode(await handle.getFile());
    const data=await post('/correct',{chapter:id,version:rev,page,photo});
    return 'data:image/jpeg;base64,'+data.image;
  });
  processing=task.catch(()=>corrections.delete(handle));
  corrections.set(handle,task);
  if(corrections.size>6)corrections.delete(corrections.keys().next().value);
  return task;
}
function available(){return !!$('aligned')&&location.protocol!=='file:'&&!!window.libraryData}
async function checkBook(n,p){
  if(!$('inspect'))return;
  const id=++checkId,status=$('checkStatus');
  $('inspect').onclick=()=>openPage(n,p);
  if(!available()){
    status.textContent='当前为原图。请通过启动批改助手.cmd 打开本地矫正服务。';
    $('inspect').textContent='查看原图';
    return;
  }
  status.textContent='当前显示原图，正在本机矫正 P'+p+'…';
  const failed=[];
  let count=0;
  for(const page of [p,...plans.all.filter(q=>q!==p)]){
    if(id!==checkId||!$('done').open)return;
    try{
      const src=await corrected(photoFiles.get(key(n,page)),page);
      if(id!==checkId||!$('done').open)return;
      if(page===p)$('preview').src=src;
      count++;
    }catch{failed.push('P'+page)}
    if(id!==checkId||!$('done').open)return;
    status.textContent=(failed.includes('P'+p)?'原图':'矫正图')+' P'+p+' · 已矫正 '+count+'/'+plans.all.length+
      (failed.length?' · '+failed.join('、')+' 未能矫正，请检查原图或重拍':'');
    status.classList.toggle('error',!!failed.length);
  }
}
async function openPage(n,p,record,align=available()){
  if(!saved.has(key(n,p)))return startRetake(n,p);
  const pages=plans.all.filter(page=>saved.has(key(n,page)));
  const current=session={n,p,pages,record,align};
  if($('aligned')){
    $('aligned').setAttribute('aria-current',String(align));
    $('original').setAttribute('aria-current',String(!align));
    $('aligned').onclick=()=>openPage(n,p,record,true);
    $('original').onclick=()=>openPage(n,p,record,false);
  }
  releasePhoto();
  $('photoTitle').textContent='S'+key(n,p);
  $('reshoot').textContent='重拍 P'+p;
  $('photoInfo').textContent='';
  $('photoPages').replaceChildren();
  for(const page of pages){
    action($('photoPages'),'P'+page,()=>openPage(n,page,undefined,align));
    $('photoPages').lastChild.setAttribute('aria-current',String(page===p));
  }
  $('photoStatus').hidden=false;
  $('photoStatus').textContent=align?'正在本机矫正 P'+p+'…':'正在读取本机照片…';
  if(!viewer.open)viewer.showModal();
  try{
    const latest=photoFiles.get(key(n,p));
    const handle=record||latest;
    if(align){
      const src=await corrected(handle,p);
      if(current!==session)return;
      photo.src=src;
    }else{
      const file=await handle.getFile();
      if(current!==session)return;
      photoUrl=URL.createObjectURL(file);
      photo.src=photoUrl;
    }
    await photo.decode();
    if(current!==session)return;
    $('photoStatus').hidden=true;
    photo.hidden=false;
    $('photoInfo').textContent=(record&&record!==latest?'历史照片 · ':'')+photo.naturalWidth+' × '+photo.naturalHeight+(align?' · 矫正图':' · 原图')+'　滚轮缩放 · ← → 切页';
    resizePhoto(1);
  }catch(err){
    if(current!==session)return;
    releasePhoto();
    $('photoStatus').textContent=align?'矫正未完成。'+err.message+'　可切换原图查看。':'照片读取失败，请检查原文件是否已移动或重新选择批次文件夹。';
  }
}
function closePhoto(){
  session=null;
  releasePhoto();
  viewer.close();
}
$('closePhoto').onclick=closePhoto;
viewer.oncancel=e=>{e.preventDefault();closePhoto()};
$('reshoot').onclick=()=>{
  const {n,p}=session;
  closePhoto();
  startRetake(n,p);
};
$('larger').onclick=()=>resizePhoto(zoom*1.5);
$('smaller').onclick=()=>resizePhoto(zoom/1.5);
$('fit').onclick=()=>resizePhoto(1);
stage.onwheel=e=>{
  e.preventDefault();
  const r=stage.getBoundingClientRect();
  resizePhoto(zoom*(e.deltaY<0?1.2:1/1.2),e.clientX-r.left,e.clientY-r.top);
};
photo.onclick=e=>{
  const r=stage.getBoundingClientRect();
  resizePhoto(zoom===1?2:1,e.clientX-r.left,e.clientY-r.top);
};
window.addEventListener('resize',()=>{if(viewer.open)resizePhoto(zoom)});
viewer.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  const {n,p,pages}=session;
  const nextPage=pages[pages.indexOf(p)+(e.key==='ArrowLeft'?-1:1)];
  if(nextPage!==undefined)openPage(n,nextPage,undefined,session.align);
};
$('preview').onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();$('preview').click()}
};
