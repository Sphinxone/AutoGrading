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
ref=cv.resize(load(base/'ref.png'),(W,H),interpolation=cv.INTER_AREA)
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
g=gray(aligned)
overlay=aligned.copy()
board=np.full((314,920,3),245,np.uint8)
results=[]
for i,cy in enumerate([316,541,646,992,1158,1321,1816],1):
 cx=1317 if i==1 else 1303
 # Align both printed parentheses. Ignore the middle where ink is expected.
 scores=[]
 for off in [-37,37]:
  tx=cx+off
  block=r[cy-15:cy+16,tx-8:tx+9]
  area=g[cy-39:cy+40,tx-32+int(off/8):tx+33+int(off/8)]
  scores.append(cv.matchTemplate(cv.GaussianBlur(area,(7,7),1.6),cv.GaussianBlur(block,(7,7),1.6),cv.TM_CCOEFF_NORMED))
 _,score,_,(u,v)=cv.minMaxLoc((scores[0]+scores[1])*.5)
 if score>.35 and abs(v-24)<14 and abs(u-24)<16:cx+=u-24;cy+=v-24
 # Isolate ink absent from printed template, for bounding only.
 roi=g[cy-60:cy+61,cx-110:cx+111]
 paper=r[cy-60:cy+61,cx-110:cx+111]
 mask=((roi<154)&(cv.erode(paper,np.ones((7,7),np.uint8))>178)).astype(np.uint8)
 n,l,stats,_=cv.connectedComponentsWithStats(cv.dilate(mask,np.ones((4,4),np.uint8)))
 left,top,right,bottom=65,30,72,30
 count=0
 for xx,yy,ww,hh,area in stats[1:]:
  if area<45 or xx>155 or xx+ww<65 or yy>83 or yy+hh<38:continue
  left=max(left,118-xx);right=max(right,xx+ww-102)
  top=max(top,68-yy);bottom=max(bottom,yy+hh-54);count+=1
 left,top,right,bottom=map(int,(left,top,right,bottom))
 box=[cx-left,cy-top,cx+right,cy+bottom]
 x1,y1,x2,y2=box
 crop=aligned[y1:y2,x1:x2]
 loc=uv[y1:y2,x1:x2]
 if (loc<0).any() or (loc[:,:,0]>=raw.shape[1]-1).any() or (loc[:,:,1]>=raw.shape[0]-1).any():raise ValueError('Incomplete image Q'+str(i))
 check=score<.40 or not count or max(top,bottom)>=67 or max(left,right)>=117
 flag='CHECK' if check else ('EXPAND' if max(top,bottom)>34 or max(left,right)>72 else 'OK')
 color={'CHECK':(42,45,200),'OK':(74,134,0),'EXPAND':(0,132,218)}[flag]
 cv.rectangle(overlay,(x1,y1),(x2,y2),color,3)
 cv.rectangle(overlay,(x2,y1),(x2+56,y1+36),color,-1)
 cv.putText(overlay,'Q'+str(i),(x2+5,y1+26),0,.75,(255,255,255),2,cv.LINE_AA)
 save('Q%d.png'%i,crop)
 bx,by=((i-1)%4)*230,((i-1)//4)*157
 cv.rectangle(board,(bx+3,by+3),(bx+226,by+153),(255,255,255),-1)
 cv.putText(board,'Q%d'%i,(bx+12,by+28),0,.62,(61,47,26),2,cv.LINE_AA)
 scale=min(202/crop.shape[1],110/crop.shape[0])
 tile=cv.resize(crop,None,fx=scale,fy=scale,interpolation=cv.INTER_CUBIC)
 th,tw=tile.shape[:2];px=bx+(230-tw)//2;py=by+35+(110-th)//2
 board[py:py+th,px:px+tw]=tile
 results.append(dict(question=i,box=box,status=flag,anchor=round(score,2)))
cv.putText(board,'P54 / 01-07',(713,247),0,.77,(95,81,62),2,cv.LINE_AA)
save('sheet.png',board);save('regions.jpg',overlay)
save('overview.jpg',cv.resize(overlay,(810,1140),interpolation=cv.INTER_AREA))
(out/'boxes.json').write_text(json.dumps(results,indent=2))
print(' '.join('%d:%s %.2f'%(e['question'],e['status'],e['anchor']) for e in results))
