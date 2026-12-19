"""Build the chapter index from the printed pages, retaining equation artwork."""
import json, re, sys, pathlib, hashlib
ROOT=pathlib.Path(__file__).resolve().parent
SDK=ROOT/'engine'
sys.path[:0]=[str(SDK/'Page54'/'libs'),str(SDK/'Page54')]
import pymupdf as pdf

def sections(doc):
    groups=[]
    for page in doc:
        text=page.get_text().strip()
        num=re.match(r'^(\d+)\s*\n',text)
        if not num: continue
        if re.search(r'^\s*附录[：:]',text,re.M): break
        heads=re.findall(r'^([1-9](?:\.\d+){2,3})\*?\s+([^\n]+)',text[:190],re.M)
        if heads:
            code,title=heads[-1]
            title=title.split('参考答案')[0].strip()
            serial=1+sum(c['code']==code for c in groups)
            groups.append(dict(code=code,title=title,id=code+('-'+str(serial) if serial>1 else ''),pages=[]))
        if groups:
            groups[-1]['pages'].append((int(num[1]),page.number+1))
    return groups

def questions(page):
    for block in page.get_text('dict',flags=0)['blocks']:
      for line in block.get('lines',[]):
        x,y=line['bbox'][:2]
        s=''.join(t['text'] for t in line['spans']).strip()
        m=re.match(r'^(\d{1,2})\s*[．.]',s)
        if 80<x<108 and m and int(m[1]) and not re.match(r'^\d{2}\.\d+(?:℃\)|\s+\d+\.)',s) and not re.match(r'^[1-5]\.\d\.\d(?:\.\d)?[\s*]',s):
            yield int(m[1]),round(y/page.rect.height,4)

def build(base):
    book=pdf.open(base/'0.pdf')
    answers=pdf.open(base/'1.pdf')
    refs={c['id']:c for c in sections(answers)}
    verified=source_version(base)=='8def3b091350b597' and all((SDK/f).is_file() for f in ['rubric.txt','Page54/context.json','Page54/ref.png','Page54/ref55.png','Page54/ref56.png'])
    rules=[s.split('|') for s in (SDK/'rubric.txt').read_text(encoding='utf-8-sig').splitlines()] if verified else []
    catalog=[]
    for c in sections(book):
        paired=refs.get(c['id'])
        if not paired or re.sub(r'\s','',paired['title'])!=re.sub(r'\s','',c['title']):
            raise ValueError('答案章节不匹配 '+c['id']+' '+c['title']+' '+str(paired))
        rows=[]
        for p,k in c['pages']:
            for q,y in questions(book[k-1]):
                rows.append(dict(id=q,page=p,y=y,max=1,rule='参照答案原页，等价表述可得分'))
        c['sheets']=[k for _,k in c['pages']]
        c['pages']=[p for p,_ in c['pages']]
        c['answers']=[k for _,k in paired['pages']]
        c['special']=verified and c['id']=='2.2.1.3' and c['pages']==[54,55,56] and len(rows)==len(rules)
        if c['special']:
            for row,r in zip(rows,rules):
                if row['id']!=int(r[0]):raise ValueError('题号异常')
                row.update(max=int(r[1]),rule=r[2]+' · '+r[3])
        c['questions']=rows
        c['issues']=sorted(set(range(1,max([r['id'] for r in rows],default=0)+1))-{r['id'] for r in rows})
        if [r['id'] for r in rows]!=sorted(set(r['id'] for r in rows)):raise ValueError(c['id']+'题号重复或倒序')
        if not rows:c['issues']=['缺少题号']
        catalog.append(c)
    if not catalog or len(refs)!=len(catalog):raise ValueError('目录未完整配对')
    return catalog

def source_version(base):
    return hashlib.sha256(b''.join((base/f'{i}.docx').read_bytes() for i in range(2))).hexdigest()[:16]

def publish(base):
    chapters=build(base)
    out=ROOT/'material'
    out.mkdir(exist_ok=True)
    version=source_version(base)
    for i in range(2):
        (out/f'{version}-{i}.pdf').write_bytes((base/f'{i}.pdf').read_bytes())
    data=dict(version=version,chapters=chapters)
    temp=out/'catalog.tmp'
    temp.write_text('window.libraryData='+json.dumps(data,ensure_ascii=False),encoding='utf8')
    temp.replace(out/'catalog.js')
    return data
if __name__=='__main__':
    for c in json.loads((ROOT/'material'/'catalog.js').read_text(encoding='utf8').split('=',1)[1])['chapters']:
        print(c['id'],c['pages'],[r['id'] for r in c['questions']] if c['issues'] else len(c['questions']))