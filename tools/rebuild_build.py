import json,glob,os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA=os.path.join(os.path.dirname(os.path.abspath(__file__)),'data')
old={}
for fn in [os.path.join(DATA,'bg_remap.json'),os.path.join(DATA,'bg_md5_remap.json')]:
    if os.path.exists(fn): old.update(json.load(open(fn)))
remap3=json.load(open(os.path.join(DATA,'bg_remap3.json')))
name_map=json.load(open(os.path.join(DATA,'cang_bust_map_final.json')))
def bgmap(bg):
    if not bg: return bg
    j=bg[:-4]+'.jpg' if bg.endswith('.png') else bg
    n=old.get(j,j); n=remap3.get(n,n)
    return n[:-4]+'.png'
def load_cur(ch):
    p=os.path.join(ROOT,'build/src/common',ch+'.txt')
    if os.path.exists(p):
        d=json.load(open(p)); return d['scenes'] if isinstance(d,dict) else d
    parts=[]
    for i in range(1,10):
        q=f'build/src/common/{ch}_{i}.txt'
        if not os.path.exists(q): break
        parts+=json.load(open(q))['scenes']
    return parts
for ch in ['b001','b002','b003','b003a','b004','b005','b006']:
    out=json.load(open(f'out/{ch}.json'))
    snaps=[]; snap_index={}; scenes=[]
    for i,s_out in enumerate(out):
        bg=bgmap(s_out.get('background'))
        sc={'background':bg,'dialogues':[]}
        if s_out.get('choices'): sc['choices']=s_out['choices']
        for d_out in s_out.get('dialogues',[]):
            d={'character':d_out.get('character',''),'text':d_out.get('text','')}
            bs=d_out.get('busts') or []
            items=[]; seen_role={}
            for b in bs:
                nm=b.get('name'); src=name_map.get(nm)
                if not src: continue
                role=src[:3]
                fname=src.replace('+','_')+'.png'
                item={'s':fname,'x':b.get('x',0)}
                if b.get('y') is not None: item['y']=b['y']
                seen_role[role]=item
            items=list(seen_role.values())
            if items:
                key=json.dumps(items,sort_keys=True,separators=(',',':'))
                if key not in snap_index:
                    snap_index[key]=len(snaps); snaps.append(items)
                d['b']=snap_index[key]
            sc['dialogues'].append(d)
        scenes.append(sc)
    json.dump({'snaps':snaps,'scenes':scenes},open(os.path.join(ROOT,'build/src/common',ch+'.txt'),'w'),ensure_ascii=False,separators=(',',':'))
    print(ch,'%.0fKB'%(os.path.getsize(os.path.join(ROOT,'build/src/common',ch+'.txt'))/1024))
