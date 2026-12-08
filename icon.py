"""Rasterize the Fovea horizon mark and embed its icon group in the application.

The design matches icon.svg: a lowercase f whose crossbar is the horizon line,
running to a vanishing point where two perspective guides meet. Pure Python.
Usage: python icon.py [path\to\fSpy.exe]
"""
import struct,zlib,ctypes as C,sys
from pathlib import Path
root=Path(__file__).resolve().parent
def chunk(name,data):
    return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))
BG=(29,36,40);LIME=(201,243,94);CREAM=(233,231,223);GUIDE=(61,75,80);VP=(54,31)
def quad(a,c,b,n=16):
    return [((1-t)**2*a[0]+2*(1-t)*t*c[0]+t*t*b[0],(1-t)**2*a[1]+2*(1-t)*t*c[1]+t*t*b[1]) for t in (i/n for i in range(n+1))]
# Strokes in painting order: polyline, width in the 64-unit grid, colour. Round caps and joins.
STROKES=[([(10,12),VP],1.4,GUIDE),([(10,52),VP],1.4,GUIDE),
         (quad((41,13.5),(29,9),(27.5,21))+[(27.5,53)],7,LIME),
         ([(12,31),(46,31)],5,CREAM)]
def segd(x,y,a,b):
    dx,dy=b[0]-a[0],b[1]-a[1];t=max(0,min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)))
    return (x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2
BOX=[(min(p[0] for p in pts)-w,min(p[1] for p in pts)-w,max(p[0] for p in pts)+w,max(p[1] for p in pts)+w) for pts,w,_ in STROKES]
def shade(x,y,size):
    if max(abs(x-32)-17,0)**2+max(abs(y-32)-17,0)**2>=14**2:return None
    c=BG
    for (pts,w,col),(x0,y0,x1,y1) in zip(STROKES,BOX):
        if not(x0<=x<=x1 and y0<=y<=y1):continue
        if col==GUIDE:w=max(w,1.4*32/size)  # keep the guides at least half a pixel wide
        r=(w/2)**2
        if any(segd(x,y,a,b)<r for a,b in zip(pts,pts[1:])):c=col
    if (x-VP[0])**2+(y-VP[1])**2<(3.8 if size>=32 else 4.4)**2:c=LIME
    return c
def png(size):
    ss=4 if size<=128 else 3;rows=[]
    for py in range(size):
        row=bytearray(b'\0')
        for px in range(size):
            r=g=b=a=0
            for sy in range(ss):
                for sx in range(ss):
                    c=shade((px+(sx+.5)/ss)*64/size,(py+(sy+.5)/ss)*64/size,size)
                    if c:r+=c[0];g+=c[1];b+=c[2];a+=1
            n=ss*ss;row+=bytes((r//a,g//a,b//a,255*a//n) if a else (0,0,0,0))
        rows.append(bytes(row))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows),9))+chunk(b'IEND',b'')
sizes=[16,24,32,48,64,128,256];images=[png(n) for n in sizes]
(root/'mark.png').write_bytes(images[-2])
header=struct.pack('<HHH',0,1,len(sizes));ico=header;grp=header;offset=6+len(sizes)*16
for i,(n,b) in enumerate(zip(sizes,images)):
    e=struct.pack('<BBBBHHI',n%256,n%256,0,0,1,32,len(b))
    ico+=e+struct.pack('<I',offset);grp+=e+struct.pack('<H',410+i);offset+=len(b)
(root/'Fspy.ico').write_bytes(ico+b''.join(images))
if len(sys.argv)>1:
    k=C.WinDLL('kernel32',use_last_error=True);exe=str(Path(sys.argv[1]).resolve())
    k.LoadLibraryExW.argtypes=[C.c_wchar_p,C.c_void_p,C.c_uint];k.LoadLibraryExW.restype=C.c_void_p
    mod=k.LoadLibraryExW(exe,None,2);names=[]
    cb=C.WINFUNCTYPE(C.c_bool,C.c_void_p,C.c_void_p,C.c_void_p,C.c_void_p)(lambda h,t,n,l: names.append(n if n<65536 else C.wstring_at(n)) or True)
    k.EnumResourceNamesW(C.c_void_p(mod),14,cb,0);k.FreeLibrary(C.c_void_p(mod))
    k.BeginUpdateResourceW.argtypes=[C.c_wchar_p,C.c_bool];k.BeginUpdateResourceW.restype=C.c_void_p
    h=k.BeginUpdateResourceW(exe,False)
    if not h:raise C.WinError(C.get_last_error())
    def update(t,n,b):
        if not k.UpdateResourceW(C.c_void_p(h),t,n,1033,b,len(b)):raise C.WinError(C.get_last_error())
    for i,b in enumerate(images):update(3,410+i,b)
    for n in names or [1]:update(14,n,grp)
    if not k.EndUpdateResourceW(C.c_void_p(h),False):raise C.WinError(C.get_last_error())
    # Version block (Task Manager, file properties, Windows "Open with"): the app's own name, crediting fSpy.
    VERSION=(1,0,1,0);NAME='Fovea'
    def blk(key,value=b'',typ=1,children=(),vlen=0):
        body=(key+'\0').encode('utf-16le');body+=b'\0'*((-(6+len(body)))%4)+value
        if children:body+=b'\0'*((-(6+len(body)))%4)+b''.join(c+b'\0'*((-len(c))%4) for c in children)
        return struct.pack('<HHH',6+len(body),vlen,typ)+body
    def text(k,v):return blk(k,(v+'\0').encode('utf-16le'),1,(),len(v)+1)
    ver='.'.join(map(str,VERSION[:3]))
    strings=[text('CompanyName',NAME),text('FileDescription',NAME),text('FileVersion',ver),text('InternalName',NAME),
             text('LegalCopyright','Fovea, based on fSpy (c) 2018-2019 Per Gantelius. GPL-3.0'),text('OriginalFilename',NAME+'.exe'),
             text('ProductName',NAME),text('ProductVersion',ver)]
    ms,ls=VERSION[0]<<16|VERSION[1],VERSION[2]<<16|VERSION[3]
    fixed=struct.pack('<13I',0xFEEF04BD,0x10000,ms,ls,ms,ls,0x3F,0,0x40004,1,0,0,0)
    info=blk('VS_VERSION_INFO',fixed,0,(blk('StringFileInfo',b'',1,(blk('040904B0',b'',1,strings),)),
             blk('VarFileInfo',b'',1,(blk('Translation',struct.pack('<HH',0x409,0x4B0),0,(),4),))),52)
    h=k.BeginUpdateResourceW(exe,False)
    if not h:raise C.WinError(C.get_last_error())
    update(16,1,info)
    if not k.EndUpdateResourceW(C.c_void_p(h),False):raise C.WinError(C.get_last_error())
