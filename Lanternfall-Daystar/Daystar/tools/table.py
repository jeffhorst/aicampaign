"""Lanternfall conversational save tool. Standard library, Python 3.10+."""
import argparse, json, os, re, secrets, sqlite3, sys
from contextlib import closing
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
def check(ok, msg):
    if not ok: raise ValueError(msg)
def ident(s):
    check(isinstance(s,str) and re.fullmatch('[a-z][a-z0-9-]{0,47}',s), 'invalid identifier')
    return s
def integer(n): return type(n) is int
def dump(v): return json.dumps(v, ensure_ascii=True, sort_keys=True, allow_nan=False)
def load(path):
    def unique(pairs):
        obj = dict(pairs)
        check(len(obj)==len(pairs),'duplicate JSON key')
        return obj
    return json.loads(Path(path).read_text(encoding='utf-8-sig'),object_pairs_hook=unique)
def validate(p,g):
    check(isinstance(p,dict) and isinstance(g,dict),'two objects required')
    check(set(p)==set('scene next elapsedSeconds party lots pending receipts journal'.split()),'player fields')
    for k in ['scene','next']:check(isinstance(p[k],str) and p[k].strip(),'empty '+k)
    check(integer(p['elapsedSeconds']) and p['elapsedSeconds']>=0,'invalid elapsed time')
    for k in ['party','lots','receipts','journal']:check(type(p[k]) is list,'expected array')
    ids=set()
    for a in p['party']:
        i=ident(a['id'])
        check(i not in ids and a['role'] in ['hero','ally'] and isinstance(a['name'],str) and a['name'].strip(),'invalid actor')
        check(integer(a['hp']) and integer(a['maxHp']) and a['maxHp']>0 and integer(a['xp']) and a['xp']>=0,'invalid stats')
        ids.add(i)
    check(sum(a['role']=='hero' for a in p['party'])==1,'exactly one hero')
    lots=set()
    for item in p['lots']:
        i=ident(item['id'])
        check(i not in lots and item['owner'] in ids|{'shared'} and integer(item['count']) and item['count']>=0 and isinstance(item['unit'],str) and item['unit'].strip(),'invalid lot')
        lots.add(i)
    r=p['pending']
    if r is not None:
        ident(r['id'])
        check(r['actor'] in ids and isinstance(r['dice'],list) and r['dice'] and all(integer(d) and 2<=d<=100 for d in r['dice']) and isinstance(r['stakes'],str) and r['stakes'].strip(),'invalid pending roll')
    check(all(isinstance(x,str) for x in p['journal']+p['receipts']),'text rows only')
    check(all(type(g.get(k)) is list for k in ['truths','clocks','threads','awards']) and isinstance(g.get('handoff'),str),'private fields')
    check(all(type(k) is str for k in g['awards']) and len(set(g['awards']))==len(g['awards']),'duplicate award')
def run(a):
    base=ROOT/'saves'
    base.mkdir(exist_ok=True)
    f=base/(ident(a.slot)+'.sqlite3')
    check(a.op=='init' or f.is_file(),'unknown slot')
    with closing(sqlite3.connect(f,timeout=4,isolation_level=None)) as c:
        c.execute('BEGIN IMMEDIATE')
        if a.op=='init':
            c.execute('CREATE TABLE IF NOT EXISTS saves(rev INTEGER PRIMARY KEY, token TEXT UNIQUE, public TEXT, private TEXT)')
            c.execute('CREATE TABLE IF NOT EXISTS dice(id TEXT PRIMARY KEY, rev INTEGER, sides TEXT, faces TEXT)')
        last=c.execute('SELECT * FROM saves ORDER BY rev DESC LIMIT 1').fetchone()
        if a.op in ['init','commit']:
            t=load(a.file)
            check(set(t)=={'baseRevision','token','player','gm'} and integer(t['baseRevision']),'transaction fields')
            token=ident(t['token'])
            p,g=t['player'],t['gm']
            validate(p,g)
            row=(t['baseRevision']+1,token,dump(p),dump(g))
            prev=c.execute('SELECT * FROM saves WHERE token=?',(token,)).fetchone()
            if prev:
                check(prev==row,'token already used for different data')
                return {'savedRevision':prev[0],'currentRevision':last[0],'duplicate':True}
            check((a.op=='init')==(last is None),'wrong operation for slot')
            check(t['baseRevision']==(last[0] if last else -1),'stale revision')
            if last:
                old=json.loads(last[2])
                check(p['elapsedSeconds']>=old['elapsedSeconds'],'time reversal requires new slot')
                for k in ['receipts','journal']:
                    check(p[k][:len(old[k])]==old[k],'append a correction instead of rewriting history')
            c.execute('INSERT INTO saves VALUES(?,?,?,?)',row)
            out={'savedRevision':row[0]}
        elif a.op=='roll':
            check(last and a.revision==last[0],'stale revision')
            ident(a.id)
            check(1<=len(a.sides)<=100 and all(2<=n<=100 for n in a.sides),'invalid dice')
            prev=c.execute('SELECT * FROM dice WHERE id=?',(a.id,)).fetchone()
            if prev:
                check((a.revision,dump(a.sides))==prev[1:3],'roll ID already used')
                faces=json.loads(prev[3])
            else:
                faces=[secrets.randbelow(n)+1 for n in a.sides]
                c.execute('INSERT INTO dice VALUES(?,?,?,?)',(a.id,a.revision,dump(a.sides),dump(faces)))
            out={'request':a.id,'faces':faces,'sides':a.sides}
        else:
            row=last if a.revision is None else c.execute('SELECT * FROM saves WHERE rev=?',(a.revision,)).fetchone()
            check(row,'unknown revision')
            out={'revision':row[0],'player':json.loads(row[2])}
            if a.op=='review':
                out['gm']=json.loads(row[3])
                out['rollsThisRevision']=[{'id':i,'sides':json.loads(s),'faces':json.loads(v)} for i,s,v in c.execute('SELECT id,sides,faces FROM dice WHERE rev=?',(row[0],))]
        c.execute('COMMIT')
        return out
def main():
    parser=argparse.ArgumentParser()
    sp=parser.add_subparsers(dest='op',required=True)
    for op in ['init','commit','show','review','roll']:
        s=sp.add_parser(op)
        s.add_argument('slot')
        if op in ['init','commit']:s.add_argument('file')
        elif op=='roll':
            s.add_argument('revision',type=int)
            s.add_argument('id')
            s.add_argument('sides',nargs='+',type=int)
        else:s.add_argument('revision',nargs='?',type=int)
    try: print(dump(run(parser.parse_args())))
    except (ValueError,OSError,sqlite3.Error,KeyError,TypeError) as e:
        sys.exit('Stopped without committing. '+str(e))
if __name__=='__main__': main()
