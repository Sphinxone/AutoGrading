const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const page=await browser.newPage({viewport:{width:1366,height:768}});
page.on('pageerror',e=>console.error(e));
await page.goto(require('url').pathToFileURL(__dirname+'/index.html').href);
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
await page.evaluate(()=>{while(at(position)) finish(...at(position),'已保存')});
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
  for(const p of plans.all)saved.add(key(1,p));
  post=async(url,payload)=>({marks:payload.rules.map(r=>({id:r.id,score:0,note:'复核',answer:'A',review:true}))});
});
page.on('dialog',d=>d.accept());
await page.click('nav [data-tab="grading"]');
await page.fill('#secret','offline');
await page.click('#grade');
await page.waitForFunction(()=>!!window.record);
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
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})