// Offline integration check: render a blank exercise page, then use the actual local correction endpoint.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');

const assert=require('node:assert/strict');
(async()=>{
const server=spawn(process.env.PYTHON||'python',['-c',`
import local,base64,json
data=json.loads((local.material/'catalog.js').read_text(encoding='utf8').split('=',1)[1])
c=next(c for c in data['chapters'] if c['id']=='2.2.1.3')
with local.pdf.open(local.material/(data['version']+'-0.pdf')) as doc:
    jpg=doc[c['sheets'][0]-1].get_pixmap(matrix=local.pdf.Matrix(2,2)).tobytes('jpeg')
http=local.ThreadingHTTPServer(('127.0.0.1',0),local.Handler)
http.host='127.0.0.1:'+str(http.server_port)
print(http.host,base64.b64encode(jpg).decode(),flush=True)
http.serve_forever()
`],{stdio:['ignore','pipe','inherit']});
let browser;
try{
let buffer='';
for await(const chunk of server.stdout){buffer+=chunk;if(buffer.includes('\n'))break}
const [host,data]=buffer.trim().split(' ');
browser=await chromium.launch({channel:'msedge',headless:true});
const page=await browser.newPage();
await page.goto('http://'+host+'/');
await page.fill('#size','1');
await page.click('#batchForm .primary');
await page.evaluate(data=>{
 const image=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'});
 lastUrl=URL.createObjectURL(image);
 plans.all=[54];
 photoFiles.set(key(1,54),{getFile:async()=>image});
 finish(1,54,'已保存');
},data);
await page.waitForFunction(()=>$('checkStatus').textContent.includes('已矫正 1/1'),null,{timeout:20000});
await page.click('#inspect');
await page.waitForSelector('#photo:visible');
const corrected=await page.locator('#photo').evaluate(el=>el.naturalHeight);
assert(corrected>=2000);
await page.click('#original');
await page.waitForFunction(()=>$('photoInfo').textContent.includes('原图'));
assert.notEqual(await page.locator('#photo').evaluate(el=>el.naturalHeight),corrected);
console.log('PASS local preview',corrected);
}finally{server.kill();if(browser)await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
