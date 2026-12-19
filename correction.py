import sys,subprocess
from catalog import pdf,SDK
import cv2 as cv
import numpy as np

class PageError(Exception):
    pass

def correct(source,c,page,book):
    if page not in c['pages']:
        raise PageError('页码不属于当前章节')
    dest=source.parent/str(page)
    output=dest/'aligned.jpg'
    if c['special']:
        script=SDK/'Page54'/('align.py' if page==54 else 'multi.py')
        result=subprocess.run([sys.executable,'-B',str(script),str(source),str(dest)],
            capture_output=True,timeout=75,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if result.returncode or not output.is_file():
            raise PageError(f'P{page} 定位失败，请检查错页、模糊或缺角后重拍')
        return output
    dest.mkdir(exist_ok=True)
    with pdf.open(book) as doc:
        sheet=doc[c['sheets'][c['pages'].index(page)]-1]
        pix=sheet.get_pixmap(matrix=pdf.Matrix(2,2),colorspace=pdf.csGRAY)
        template=np.frombuffer(pix.samples,np.uint8).reshape(pix.height,pix.width)
    raw=cv.imdecode(np.fromfile(source,np.uint8),cv.IMREAD_COLOR)
    if raw is None:raise PageError('无法读取照片')
    scale=min(1,2200/max(raw.shape[:2]))
    gray=cv.resize(cv.cvtColor(raw,cv.COLOR_BGR2GRAY),None,fx=scale,fy=scale,interpolation=cv.INTER_AREA)
    sift=cv.SIFT_create(nfeatures=8500)
    a,desc=sift.detectAndCompute(template,None)
    b,frame=sift.detectAndCompute(gray,None)
    error=PageError(f'P{page} 与教材匹配不足，请核对页码、清晰度和拍摄范围')
    if desc is None or frame is None or len(frame)<2:raise error
    matches=cv.FlannBasedMatcher(dict(algorithm=1,trees=5),dict(checks=64)).knnMatch(desc,frame,k=2)
    pairs=[(a[m.queryIdx].pt,b[m.trainIdx].pt) for m,n in matches if m.distance<.72*n.distance]
    if len(pairs)<32:raise error
    ref,src=np.float32(pairs).transpose(1,0,2)
    matrix,inliers=cv.findHomography(src/scale,ref,cv.RANSAC,5)
    if matrix is None:raise error
    points=ref[inliers.ravel()!=0]
    h,w=template.shape
    if len(points)<28 or np.any(np.ptp(points,axis=0)<[w*.36,h*.48]):raise error
    size=(round(2100*w/h),2100)
    transform=np.diag([size[0]/w,size[1]/h,1])@matrix
    aligned=cv.warpPerspective(raw,transform,size,flags=cv.INTER_CUBIC,borderValue=(220,220,220))
    cv.imencode('.jpg',aligned,[cv.IMWRITE_JPEG_QUALITY,94])[1].tofile(output)
    return output
