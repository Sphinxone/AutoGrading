const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const page=await browser.newPage({viewport:{width:1366,height:768}});
page.on('pageerror',e=>console.error(e));
await page.goto(require('url').pathToFileURL(__dirname+'/capture.html').href);
await page.fill('#size','237');
await page.click('#batchForm .primary');
assert.equal(await page.textContent('#count'),'0 / 711');
await page.click('#resize');
await page.fill('#size','200');
await page.click('#batchForm .primary');
await page.click('#shoot');
assert.match(await page.textContent('#feedback'),/文件夹/);
assert(await page.evaluate(()=>document.body.scrollHeight<=768 && document.body.scrollWidth<=1366));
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
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})