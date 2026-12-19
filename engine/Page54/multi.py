import sys,pathlib,os,json
base=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(base/'libs'))
import numpy as np,cv2 as cv
cv.setNumThreads(4)
def load(p):
 return cv.imdecode(np.fromfile(p,np.uint8),cv.IMREAD_COLOR)
def save(name,a):
 cv.imencode(name[-4:],a)[1].tofile(out/name)
def gray(a):
 g=cv.cvtColor(a,cv.COLOR_BGR2GRAY)
 return cv.divide(g,cv.GaussianBlur(g,(0,0),9),scale=242)
W,H=1620,2280
pg=int(pathlib.Path(sys.argv[1]).name[1:3])
ref=cv.resize(load(base/('ref%d.png'%pg)),(W,H),interpolation=cv.INTER_AREA)
raw=load(sys.argv[1])
out=pathlib.Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)
sift=cv.SIFT_create(nfeatures=13500,contrastThreshold=.035)
r=gray(ref)
a,da=sift.detectAndCompute(r,None)
b,db=sift.detectAndCompute(gray(raw),None)
if db is None:raise ValueError('No features')
M=cv.FlannBasedMatcher(dict(algorithm=1,trees=5),dict(checks=72)).knnMatch(da,db,k=2)
pairs=[(a[m.queryIdx].pt,b[m.trainIdx].pt) for m,n in M if m.distance<.73*n.distance]
print('pairs',len(pairs))
if len(pairs)<35:raise ValueError('Insufficient matches')
x,y=np.float32(pairs).transpose(1,0,2)
mat,inliers=cv.findHomography(y,x,cv.RANSAC,10)
if mat is None:raise ValueError('Mismatch')
q=cv.perspectiveTransform(y[:,None],mat)[:,0]
good=np.linalg.norm(q-x,axis=1)<16
print('matches',good.sum(),np.ptp(x[good],axis=0))
if good.sum()<32 or np.any(np.ptp(x[good],axis=0)<[640,1150]):raise ValueError('Unreliable alignment')
x,q=x[good],q[good]
# Smooth residuals from matching printed features, then sample the source only once.
dy,dx=np.mgrid[0:H:60j,0:W:45j].astype(np.float32)
grid=np.stack([dx,dy],axis=-1)
weights=np.exp(-np.sum((grid[:,:,None,:]-x)**2,axis=3)/(2*185**2))
delta=(weights@(q-x))/(weights.sum(2,keepdims=True)+.02)
iy,ix=np.indices((H,W),dtype=np.float32)
uv=cv.perspectiveTransform(np.stack([ix,iy],axis=2)+cv.resize(delta,(W,H)),np.linalg.inv(mat))
aligned=cv.remap(raw,uv,None,cv.INTER_CUBIC,borderValue=(255,255,255))
save('aligned.jpg',aligned)
save('preview.jpg',cv.resize(aligned,(810,1140),interpolation=cv.INTER_AREA))
# Page-specific answer bands in half-size template coordinates.
layout={
55:[(8,595,118,707,163),(9,592,286,709,326),(10,590,518,709,550),
(11,110,628,614,731),(12,174,827,552,886),(13,304,883,508,914),
(14,364,911,606,940),(15,355,936,611,969),(16,109,971,620,1024)],
56:[(17,110,406,714,495),(18,111,526,712,590),(19,108,630,713,679),
(20,104,670,715,744),(21,515,749,696,784),(22,402,861,713,924),(23,330,940,702,981)]}
if pg not in layout:raise ValueError('page')
overlay=aligned.copy()
g=gray(aligned)
ink=((g<148)&(cv.erode(r,np.ones((9,9),np.uint8))>180)).astype(np.uint8)
tiles={}; results=[]
for num,l,t,h,bottom in layout[pg]:
 l,t,h,bottom=[2*v for v in (l,t,h,bottom)]
 pad=32
 patch=ink[t-pad:bottom+pad,l-pad:h+pad]
 n,labels,stats,_=cv.connectedComponentsWithStats(cv.dilate(patch,np.ones((3,3),np.uint8)))
 ext=np.zeros(4,int);edge=False;count=0
 for xx,yy,ww,hh,area in stats[1:]:
  if area<48 or xx+ww<=pad+3 or yy+hh<=pad+3 or xx>=patch.shape[1]-pad-3 or yy>=patch.shape[0]-pad-3:continue
  count+=1
  ext=np.maximum(ext,[pad-xx+5,pad-yy+5,xx+ww+pad+5-patch.shape[1],yy+hh+pad+5-patch.shape[0]])
 edge=max(ext)>=pad
 # Avoid borrowing strokes from neighboring answers. Keep extra space for Q20 corrections.
 caps={11:(5,3),12:(2,1),14:(2,-3),15:(0,0),16:(0,0),17:(4,3),18:(1,0),19:(0,-6),20:(2,4),21:(0,-1),23:(0,0)}
 if num in caps:
  topcap,botcap=caps[num]
  ext[1]=min(ext[1],topcap*2);ext[3]=min(ext[3],botcap*2)
 L,T,R,B=map(int,[l-ext[0],t-ext[1],h+ext[2],bottom+ext[3]])
 pos=uv[T:B,L:R]
 if (pos<0).any() or (pos[:,:,0]>=raw.shape[1]-1).any() or (pos[:,:,1]>=raw.shape[0]-1).any():raise ValueError('Page incomplete Q'+str(num))
 crop=aligned[T:B,L:R]
 tiles[num]=crop;save('Q%d.png'%num,crop)
 flag='CHECK' if edge or not count or num in (9,17,19,20) else ('EXPAND' if max(ext)>0 else 'OK')
 color={'CHECK':(42,45,200),'OK':(74,134,0),'EXPAND':(0,132,218)}[flag]
 cv.rectangle(overlay,(L,T),(R,B),color,3)
 cv.rectangle(overlay,(L-81,T),(L,T+36),color,-1)
 cv.putText(overlay,'Q'+str(num),(L-73,T+26),0,.75,(255,255,255),2,cv.LINE_AA)
 results.append(dict(question=num,box=[L,T,R,B],status=flag))
rows=[[8,9,10],[11],[12],[13,14],[15],[16]] if pg==55 else [[i] for i in range(17,24)]
bands=[]
for row in rows:
 band=np.full((max(tiles[i].shape[0] for i in row)+16,1360,3),255,np.uint8)
 start=8
 for i in row:
  tile=tiles[i];height,width=tile.shape[:2]
  col=next(z['status'] for z in results if z['question']==i)
  cv.putText(band,'Q'+str(i),(start,42),0,1,(160,70,28) if col!='CHECK' else (46,50,178),2,cv.LINE_AA)
  start+=86
  band[8:height+8,start:start+width]=tile
  start+=width+25
 bands.extend([band,np.full((4,1360,3),232,np.uint8)])
board=np.vstack(bands)
save('sheet.png',board);save('regions.jpg',overlay)
save('overview.jpg',cv.resize(overlay,(810,1140),interpolation=cv.INTER_AREA))
save('summary.png',cv.resize(board,None,fx=.61,fy=.61,interpolation=cv.INTER_AREA))
(out/'boxes.json').write_text(json.dumps(results,indent=2))
print(' '.join('%d:%s'%(e['question'],e['status']) for e in results))


