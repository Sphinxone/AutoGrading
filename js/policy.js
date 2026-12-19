'use strict';
const defaultGuidance='区分右上角电荷与右下角数字、离子与单质。检查横线下补写和涂改，分数的分子分母分开读。允许化学意义等价的表述。同一采分点不重复给分。有多种合理读法且影响得分时标记人工复核。';
const ledger=[];
const policyCache=new Map();
let draft=null;
function measure(rows,field){
  if(!rows.length)return '—';
  const known=rows.map(r=>r[field]).filter(Number.isFinite);
  return known.length?known.reduce((a,b)=>a+b,0).toLocaleString('zh-CN')+(known.length<rows.length?' *':''):'—';
}
function usageLine(rows){
  if(!rows?.length)return '未记录 Token';
  return measure(rows,'tokens')+' Token · 输入 '+measure(rows,'input')+' · 输出 '+measure(rows,'output')+' · 缓存命中 '+measure(rows,'cached')+' · '+rows.length+' 次请求';
}
function renderMeter(){
  const totals=$('totals');totals.replaceChildren();
  const grades=ledger.filter(r=>!r.drafting),drafts=ledger.filter(r=>r.drafting);
  for(const [label,num] of [['总 Token',measure(ledger,'tokens')],['输入',measure(ledger,'input')],['输出',measure(ledger,'output')],['输入缓存命中',measure(ledger,'cached')],['批改',measure(grades,'tokens')],['约束生成',measure(drafts,'tokens')]]){
    tag(tag(totals,'div',label),'strong',num);
  }
  $('usageSummary').textContent='请求明细 · '+ledger.length+' 次记录　仅统计服务商返回的数据，— 未提供，* 部分缺失';
  $('calls').replaceChildren();
  for(const r of ledger.slice(-60).reverse())tag($('calls'),'p',r.label+' · '+r.phase+' · '+usageLine([r]));
  if(ledger.length>60)tag($('calls'),'small','仅显示最近 60 次，汇总包含全部记录');
}
function account(rows,label,drafting=false){
  for(const r of rows||[])ledger.push({...r,label,drafting});
  renderMeter();
}
function policySnapshot(){
  return {chapter:chapter.id,version,guidance:$('guidance').value.trim(),rules:structuredClone(rules)};
}
function validRules(list){
  return list.every(r=>Number.isInteger(r.max)&&r.max>0&&r.max<=100&&r.rule.trim());
}
function updateScope(){
  const cut=chapter.special&&JSON.stringify(rules)===JSON.stringify(chapter.questions);
  $('scope').textContent=cut?'局部切题 · 仅修改通用要求可保留切题，修改逐题规则或分值将切换整页模式。':'整页批改 · 结合参考答案原页，请核对各题分值与要求。';
  $('fixedPolicy').textContent=cut?'切题流程会另行独立识别疑难笔迹，该轮不提供答案或评分要求。第 19 题必复核，第 20、23 题多轮分数不一致时待复核。':'区分角标、电荷、离子和单质。页码不符或参考缺失时标记复核。';
}
function policyChanged(){
  updateScope();
  $('policyState').textContent='已修改 · 未保存';
  policyCache.set(chapter.id,{...policySnapshot(),state:$('policyState').textContent});
}
function applySettings(data,state){
  rules=structuredClone(data.rules||chapter.questions);
  $('guidance').value=data.guidance??defaultGuidance;
  $('policyState').textContent=state;
  drawRules();updateScope();
}
async function initPolicy(){
  const id=chapter.id,gen=generation;
  const cached=policyCache.get(id);
  applySettings(cached||{},cached?.state||'默认设置');
  if(cached||location.protocol==='file:')return;
  try{
    const data=await post('/policy',{chapter:id,version});
    if(generation===gen&&!policyCache.has(id)&&!grading&&!$('draftDialog').open&&data.rules)applySettings(data,'已加载本机设置');
  }catch(e){if(gen===generation)$('policyState').textContent='读取失败，正在使用默认设置'}
}
$('guidance').oninput=policyChanged;
$('rules').addEventListener('input',policyChanged);
$('defaults').onclick=()=>{
  if(!confirm('恢复本章默认要求和逐题标准？保存后才会覆盖本机设置。'))return;
  applySettings({},'默认设置');policyChanged();
};
$('savePolicy').onclick=async()=>{
  if(!validRules(rules))return message('请检查分值和评分标准',true);
  const snapshot=policySnapshot();
  $('savePolicy').disabled=true;
  try{
    await post('/policy',snapshot);
    if(JSON.stringify(snapshot)===JSON.stringify(policySnapshot())){
      $('policyState').textContent='已保存到本机';
      policyCache.set(chapter.id,{...snapshot,state:$('policyState').textContent});
    }
  }catch(e){message(e.message,true)}
  finally{$('savePolicy').disabled=false}
};
$('suggest').onclick=()=>{
  if(!validRules(rules))return message('请先检查分值和逐题规则',true);
  draft=null;
  $('draftContent').replaceChildren();
  $('onlyGuidance').hidden=$('adopt').hidden=true;
  $('draftKey').value='';$('wish').value='';
  $('draftStatus').textContent=$('provider').value==='deepseek'&&$('secret').value?'留空可使用上方 DeepSeek 密钥':'请填写 DeepSeek 密钥。';
  $('draftDialog').showModal();
};
$('dismissDraft').onclick=()=>$('draftDialog').close();
$('draftDialog').onclose=()=>{$('draftKey').value=''};
$('draftDialog').oncancel=e=>{if($('requestDraft').disabled)e.preventDefault()};
$('requestDraft').onclick=async()=>{
  const token=$('draftKey').value.trim()||($('provider').value==='deepseek'?$('secret').value.trim():'');
  if(!token){$('draftStatus').textContent='请填写 DeepSeek API 密钥';return}
  const label=chapter.id+' · DeepSeek';
  $('requestDraft').disabled=$('dismissDraft').disabled=true;
  $('draftStatus').textContent='正在生成，请稍候…';
  $('draftKey').value='';$('onlyGuidance').hidden=$('adopt').hidden=true;$('draftContent').replaceChildren();
  try{
    const data=await post('/suggest',{...policySnapshot(),wish:$('wish').value,key:token});
    account(data.usage,label,true);
    draft=data;
    $('draftStatus').textContent=usageLine(data.usage)+'。可修改后采用。';
    function line(title,item,field){
      const area=tag(tag($('draftContent'),'label',title),'textarea','');
      area.rows=3;area.value=item[field];area.oninput=()=>item[field]=area.value;
      if(field==='guidance')area.maxLength=4000;
    }
    line('通用约束',draft,'guidance');
    for(const r of draft.rules)line('题 '+r.id+' · '+r.max+' 分',r,'rule');
    $('onlyGuidance').hidden=$('adopt').hidden=false;
  }catch(e){account(e.usage,label,true);$('draftStatus').textContent=e.message}
  finally{$('requestDraft').disabled=$('dismissDraft').disabled=false}
};
$('onlyGuidance').onclick=()=>{
  $('guidance').value=draft.guidance;policyChanged();$('draftDialog').close();
};
$('adopt').onclick=()=>{
  if(!validRules(draft.rules))return $('draftStatus').textContent='请填写完整的逐题标准';
  applySettings(draft,'草稿');policyChanged();$('draftDialog').close();
};
