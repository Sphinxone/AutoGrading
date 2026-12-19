import base64,json,re,urllib.request,time

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None

class Gemini:
    def __init__(self,key,model):
        if not re.fullmatch(r'gemini-[a-zA-Z0-9._-]+',model):
            raise ValueError('Gemini 模型 ID 无效')
        self.model=model
        self.key=key
        self.stats=[]

    def __call__(self,phase,ids,prompt,images):
        parts=[{'text':prompt}]
        for path in images:
            mime='image/png' if path.suffix.lower()=='.png' else 'image/jpeg'
            parts.append({'inlineData':{'mimeType':mime,'data':base64.b64encode(path.read_bytes()).decode('ascii')}})
        body=json.dumps({'contents':[{'role':'user','parts':parts}],
                         'generationConfig':{'responseMimeType':'application/json'}}).encode()
        url='https://generativelanguage.googleapis.com/v1beta/models/'+self.model+':generateContent'
        req=urllib.request.Request(url,body,headers={'x-goog-api-key':self.key,'Content-Type':'application/json'})
        start=time.monotonic()
        with urllib.request.build_opener(NoRedirect).open(req,timeout=150) as response:
            result=json.load(response)
        usage=result.get('usageMetadata',{})
        self.stats.append(dict(phase=phase,ids=ids,tokens=usage.get('totalTokenCount'),
            input=usage.get('promptTokenCount'),output=usage.get('candidatesTokenCount'),
            cached=usage.get('cachedContentTokenCount'),seconds=round(time.monotonic()-start,2)))
        candidates=result.get('candidates',[])
        if not candidates or candidates[0].get('finishReason')!='STOP':
            raise RuntimeError('Gemini 未返回完整评分')
        text=''.join(p.get('text','') for p in candidates[0]['content']['parts'] if not p.get('thought'))
        return json.loads(text)['marks']
