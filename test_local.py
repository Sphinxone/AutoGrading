import base64,json,tempfile,threading,urllib.request,os
from pathlib import Path
import local
from catalog import ROOT
os.chdir(ROOT)
data=json.loads(Path('material/catalog.js').read_text(encoding='utf8').split('=',1)[1])
class Fake:
    stats=[]
    def __call__(self,phase,ids,prompt,images):
        assert all(p.exists() for p in images)
        assert ('TEACHER_ONLY' in prompt)==(phase!='独立识别')
        return [dict(id=i,score=0,note='空白',answer='空白',review=False) for i in ids]
assert len(data['chapters'])==31
assert [p for c in data['chapters'] for p in c['pages']]==list(range(1,119))
with local.pdf.open('material/'+data['version']+'-0.pdf') as doc:
    for c in data['chapters']:
        if c['id'] not in ['2.2.1.3','1.2.1']:continue
        photos=[base64.b64encode(doc[k-1].get_pixmap(matrix=local.pdf.Matrix(3,3)).tobytes('jpeg')).decode() for k in c['sheets']]
        with tempfile.TemporaryDirectory() as tmp:
            result=local.mark(dict(guidance='TEACHER_ONLY',chapter=c['id'],version=data['version'],rules=c['questions'],photos=photos),Path(tmp),Fake())
            assert len(result['marks'])==len(c['questions'])
            print('OK',c['id'],len(result['marks']))
http=local.ThreadingHTTPServer(('127.0.0.1',0),local.Handler)
http.host='127.0.0.1:'+str(http.server_port)
threading.Thread(target=http.serve_forever,daemon=True).start()
for path in ['/','/material/catalog.js','/js/station.js','/js/work.js','/css/work.css']:
    with urllib.request.urlopen('http://'+http.host+path) as f:assert f.status==200
http.shutdown()