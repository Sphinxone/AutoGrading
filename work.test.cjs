const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const page=await browser.newPage({viewport:{width:1366,height:768}});
page.on('pageerror',e=>console.error(e));
await page.goto(require('url').pathToFileURL(__dirname+'/index.html').href);
await page.fill('#size','237');
await page.click('#batchForm .primary');
assert.equal(await page.textContent('#count'),'0 / 711');
await page.click('#resize');
await page.fill('#size','200');
await page.click('#batchForm .primary');
await page.click('#shoot');
assert.match(await page.textContent('#feedback'),/文件夹/);
assert(await page.evaluate(()=>document.body.scrollHeight<=768 && document.body.scrollWidth<=1366));
page.setDefaultTimeout(3500);
await page.screenshot({path:'work-test.png'});
await page.click('[data-tab="library"]');
assert.equal(await page.locator('#catalog article').count(),31);
await page.fill('#search','3.2.2');
assert.equal(await page.locator('#catalog article').count(),2);
await page.locator('#catalog .use').last().click();
assert.equal(await page.textContent('#page'),'P111');
await page.selectOption('#chapter','1.1.1');
assert.equal(await page.textContent('#count'),'0 / 800');
await page.click('nav [data-tab="grading"]');
assert.equal(await page.locator('#rules textarea').count(),21);
await page.click('nav [data-tab="capture"]');
await page.selectOption('#chapter','2.2.1.3');
await page.selectOption('#mode','even');
await page.click('#skip');
await page.click('#pages button');
await page.evaluate(()=>{
  folder={getDirectoryHandle:async()=>({getFileHandle:async name=>({
    getFile:async()=>({size:0}),createWritable:async()=>({write:async()=>{window.filename=name},close:async()=>{}})
  })})};
  Object.defineProperties(video,{readyState:{value:3},videoWidth:{value:32},videoHeight:{value:32},srcObject:{value:{getVideoTracks:()=>[{readyState:'live'}]}}});
  CanvasRenderingContext2D.prototype.drawImage=()=>{};
});
await page.keyboard.press('F8');
await page.waitForFunction(()=>saved.size===1,null,{timeout:3000});
assert.match(await page.evaluate(()=>window.filename),/^P54_\d{8}_\d{6}_\d{3}.jpg$/);
assert.equal(await page.textContent('#page'),'P56');
await page.evaluate(async()=>{
  folder.getDirectoryHandle=async()=>{throw Error('failed')};
  await shoot();
  if(position!==1||saved.size!==1||!document.querySelector('output').classList.contains('error')) throw Error('write failure');
  window.dispatchEvent(new KeyboardEvent('keydown',{key:'F8',repeat:true}));
  if(busy) throw Error('repeat');
  while(at(position)) finish(...at(position),'已保存');
});
assert.equal(await page.textContent('#count'),'400 / 600');
assert.equal(await page.textContent('#books'),'0 / 200');
await page.selectOption('#mode','odd');
assert.equal(await page.textContent('#student'),'S200');
await page.evaluate(()=>finish(...at(position),'已保存'));
await page.keyboard.press('F8');
assert(await page.isVisible('#done'));
assert.equal(await page.textContent('#student'),'S200');
assert.equal(await page.textContent('#books'),'0 / 200');
await page.click('#redo button');
assert.equal(await page.textContent('#page'),'P54');
await page.click('#cancel');
await page.click('#confirmBook');
assert.equal(await page.textContent('#student'),'S199');
await page.evaluate(()=>{for(let i=0;i<199;i++){finish(...at(position),'已保存');$('confirmBook').click()}});
assert.equal(await page.textContent('#books'),'200 / 200');
assert(await page.isDisabled('#shoot'));
console.log('PASS 600 pages');
await page.selectOption('#chapter','1.2.1');
await page.evaluate(()=>{
  const photos=[9,10].map(p=>({name:'P'+p+'_001.jpg',kind:'file',getFile:async()=>new File(['test'],'image.jpg')}));
  const dir={async *values(){yield* photos},getFileHandle:async(name,opts)=>{
    if(!opts&&!window.record)throw new DOMException('missing','NotFoundError');
    return {getFile:async()=>new File([window.record],name),createWritable:async()=>({write:async s=>window.record=s,close:async()=>{}})}
  }};
  folder={getDirectoryHandle:async()=>dir};
  for(const p of plans.all)saved.add(key(1,p));confirmed.add(1);
  post=async(url,payload)=>({provider:payload.provider,model:payload.model,marks:payload.rules.map(r=>({id:r.id,score:0,note:'复核',answer:'A',review:true}))});
});
page.on('dialog',d=>d.accept());
await page.click('nav [data-tab="grading"]');
await page.fill('#secret','offline');
await page.selectOption('#provider','gemini');
assert.equal(await page.inputValue('#secret'),'');
assert(await page.isVisible('#model'));
await page.fill('#secret','offline-google');
await page.evaluate(()=>{
 const gradePost=post;
 post=async(url,payload)=>{
   if(url==='/suggest'){
     if(payload.key!=='test-deepseek'||payload.photos)throw Error('wrong credentials');
     return {guidance:'test generated',rules:payload.rules,usage:[{tokens:100,input:85,output:15,phase:'生成'}]};
   }
   if(payload.guidance!=='changed by teacher')throw Error('missing guidance');
   return {...await gradePost(url,payload),usage:[{tokens:200,input:160,output:40,phase:'评分'}]};
 };
});
await page.click('#suggest');
await page.click('#requestDraft');
assert.match(await page.textContent('#draftStatus'),/请填写/);
await page.fill('#draftKey','test-deepseek');
await page.click('#requestDraft');
await page.click('#adopt');
assert.equal(await page.inputValue('#guidance'),'test generated');
await page.fill('#guidance','changed by teacher');
await page.click('#grade');
await page.waitForFunction(()=>!!window.record);
assert.equal(await page.evaluate(()=>JSON.parse(window.record).provider),'gemini');
assert.equal(await page.locator('#totals strong').first().textContent(),'300');
assert.equal(await page.evaluate(()=>JSON.parse(window.record).guidance),'changed by teacher');
assert(!(await page.evaluate(()=>window.record)).includes('offline-google'));
await page.click('nav [data-tab="results"]');
await page.click('#marks summary');
await page.locator('#marks input').first().fill('1');
await page.getByText('确认复核',{exact:true}).first().click();
await page.waitForFunction(()=>JSON.parse(window.record).marks[0].manual);
await page.click('nav [data-tab="capture"]');
await page.click('nav [data-tab="results"]');
await page.waitForSelector('#marks summary');
assert.match(await page.textContent('#marks summary'),/1 \/ 16/);
console.log('PASS review');
await page.click('nav [data-tab="capture"]');
await page.selectOption('#chapter','2.2.1.3');
await page.click('#resize');
await page.fill('#size','2');
await page.click('#batchForm .primary');
await page.evaluate(()=>{
  const data=new Map();
  const student={kind:'directory',name:'匿名-001',
    async *values(){yield* data.values()},
    removeEntry:async name=>data.delete(name),
    getFileHandle:async name=>{
      let blob=new Blob();
      const handle={name,kind:'file',getFile:async()=>blob,
        createWritable:async()=>({write:async content=>blob=content,close:async()=>{}})};
      data.set(name,handle);return handle;
    }};
  window.showDirectoryPicker=async()=>({name:chapter.id,async *values(){yield student},getDirectoryHandle:async()=>student});
});
await page.click('#folder');
for(let i=1;i<=3;i++){
  await page.click('#shoot');
  await page.waitForFunction(n=>saved.size===n,i);
  if(i===2){
    await page.click('#pages button:first-child');
    await page.waitForSelector('#photo:visible');
    assert.equal(await page.textContent('#photoTitle'),'S001 · P54');
    await page.evaluate(()=>{post=async(url,payload)=>{if(url!=='/correct'||payload.key)throw Error('unexpected data');return {image:payload.photo}}});
    await page.click('#aligned');
    await page.waitForFunction(()=>$('photoInfo').textContent.includes('矫正图'));
    await page.click('#original');
    await page.waitForFunction(()=>$('photoInfo').textContent.includes('原图'));
    await page.click('#larger');
    assert(await page.evaluate(()=>zoom>1));
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('#photo:visible');
    assert.equal(await page.textContent('#photoTitle'),'S001 · P55');
    await page.keyboard.press('F8');
    await page.keyboard.press('Escape');
    assert.equal(await page.textContent('#page'),'P56');
    assert.equal(await page.evaluate(()=>saved.size),2);
  }
}
assert(await page.isVisible('#done'));
assert(await page.isVisible('#preview'));
await page.click('#preview');
await page.waitForSelector('#photo:visible');
await page.click('#photoPages button:first-child');
await page.waitForSelector('#photo:visible');
await page.click('#closePhoto');
assert(await page.isVisible('#done'));
assert.equal(await page.textContent('#books'),'0 / 2');
await page.click('#redo button');
await page.click('#shoot');
await page.waitForSelector('#done[open]');
await page.click('#confirmBook');
await page.waitForFunction(()=>confirmed.has(1));
await page.locator('#list button').last().click();
await page.waitForSelector('#photo:visible');
assert.match(await page.textContent('#photoInfo'),/历史照片/);
await page.click('#reshoot');
assert.equal(await page.textContent('#label'),'单次补拍');
await page.click('#shoot');
await page.waitForSelector('#done[open]');
await page.evaluate(()=>{$('done').close();pending=null;target=null;$('folder').onclick()});
await page.waitForSelector('#done[open]');
await page.click('#confirmBook');
await page.waitForFunction(()=>confirmed.has(1));
assert.equal(await page.textContent('#student'),'S002');
assert.equal(await page.textContent('#books'),'1 / 2');
await page.click('nav [data-tab="matrix"]');
await page.click('#grid button.saved');
await page.waitForSelector('#photo:visible');
await page.keyboard.press('Escape');
assert(await page.isVisible('#grid'));
console.log('PASS shutter, preview, retake and resume');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})