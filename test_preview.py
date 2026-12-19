import base64, json, tempfile, io
from pathlib import Path
from unittest.mock import patch
import local,cv2 as cv,numpy as np
from gemini import Gemini

data=json.loads((local.material/'catalog.js').read_text(encoding='utf8').split('=',1)[1])
c=next(c for c in data['chapters'] if c['id']=='2.2.1.3')
with local.pdf.open(local.material/(data['version']+'-0.pdf')) as doc:
    pix=doc[c['sheets'][0]-1].get_pixmap(matrix=local.pdf.Matrix(2,2))
    a=np.frombuffer(pix.samples,np.uint8).reshape(pix.height,pix.width,3)
h,w=a.shape[:2]
H=cv.getPerspectiveTransform(np.float32([[0,0],[w,0],[0,h],[w,h]]),np.float32([[60,45],[w-10,105],[5,h-80],[w-30,h-10]]))
photo=cv.imencode('.jpg',cv.warpPerspective(a,H,(w,h)))[1].tobytes()
req=dict(version=data['version'],chapter=c['id'],page=54,photo=base64.b64encode(photo).decode())
with tempfile.TemporaryDirectory() as tmp:
    result=local.inspect_page(req,Path(tmp))
    jpg=base64.b64decode(result['image'])
    aligned=cv.imdecode(np.frombuffer(jpg,np.uint8),0)
    assert aligned.shape[0]>=2000
    print('P54 aligned',aligned.shape)
    req['page']=55
    try:local.inspect_page(req,Path(tmp))
    except local.PageError:print('wrong page rejected')
    else:raise AssertionError('accepted wrong page')
    def answer(request,timeout):
        assert request.get_header('X-goog-api-key')=='test-only'
        assert 'test-only' not in request.full_url
        body=json.loads(request.data)
        assert body['contents'][0]['parts'][1]['inlineData']['mimeType']=='image/jpeg'
        return io.BytesIO(json.dumps({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':'{"marks":[{"id":1}]}'}]}}],'usageMetadata':{'totalTokenCount':21}}).encode())
    with patch('urllib.request.OpenerDirector.open',side_effect=answer):
        client=Gemini('test-only','gemini-3.5-flash-lite')
        assert client('demo',[1],'test',[Path(tmp)/'P54_input.jpg'])==[{'id':1}]
        assert client.stats[0]['tokens']==21
    print('Gemini simulated request OK')
