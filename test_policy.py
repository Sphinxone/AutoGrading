import json,tempfile
from pathlib import Path
from unittest.mock import patch
import local
data=json.loads((local.material/'catalog.js').read_text(encoding='utf8').split('=',1)[1])
c=next(x for x in data['chapters'] if x['id']=='1.2.1')
req=dict(version=data['version'],chapter=c['id'],rules=c['questions'],guidance='按点给分',key='unused')
class Mock:
    stats=[dict(tokens=33)]
    def __call__(self,phase,ids,prompt,images):
        assert '按点给分' in prompt and all(p.exists() for p in images)
        assert len(images)==len(c['pages'])+len(c['answers'])
        return [dict(id=i,rule='draft') for i in [0,*ids]]
with tempfile.TemporaryDirectory() as tmp:
    base=Path(tmp)
    draft=local.suggest(req,base,Mock())
    assert draft['guidance']=='draft' and draft['usage'][0]['tokens']==33
    with patch.object(local,'material',base),patch.object(local,'lookup',return_value=(c,None)):
        local.preferences(req)
        stored=local.preferences(dict(version=req['version'],chapter=c['id']))
        assert stored['guidance']==req['guidance'] and 'key' not in stored
print('PASS local policy and offline generation')
