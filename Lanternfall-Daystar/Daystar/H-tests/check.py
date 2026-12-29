"""Run from any directory with Python 3.10+. Never opens actual session files."""
import json,re,shutil,sqlite3,subprocess,sys,tempfile,unittest
from pathlib import Path
from contextlib import closing
R=Path(__file__).resolve().parents[1]
def read(f):
    return (R/f).read_text(encoding='utf-8')
def doc(f):
    return json.loads(read(f))
class Workspace(unittest.TestCase):
    def test_documents(self):
        files=[R/'AGENTS.md',R/'START-HERE.md']
        for d in ['.agents/agents','A-play','B-memory','C-pathfinder','D-tabletop','E-immersion','F-architecture','G-build','H-tests','I-guides','Party','Campaign']:
            files+=list((R/d).rglob('*.md'))
        for p in files:
            body=read(p)
            self.assertEqual(body.count('```')%2,0,p)
            for link in re.findall(r'\]\(([^)]+)\)',body):
                if link.startswith(('https://','#')):continue
                self.assertTrue((p.parent/link).resolve().is_file(),(p,link))
    def test_roles(self):
        roles=list((R/'.agents/agents').glob('*.md'))
        self.assertEqual(len(roles),25)
        for f in roles:
            head=read(f).split('---')[1]
            self.assertIn('name: '+f.stem+'\n',head)
            self.assertIn('description: ',head)
            self.assertIn(f.name,read('A-play/INDEX.md'))
            if f.stem!='pf-gm':self.assertIn('tools: [send_message]',head)
    def test_prompts(self):
        prompts=sorted((R/'G-build/phases').glob('*.md'))
        self.assertEqual(len(prompts),17)
        for i,f in enumerate(prompts,1):
            self.assertTrue(f.name.startswith(f'{i:02}-'))
            self.assertIn(f.name,read('G-build/ROADMAP.md'))
            self.assertIn('## Prove it',read(f))
    def test_config(self):
        v=doc('config/table.json')
        self.assertEqual(v,doc('B-memory/templates/new-game.json')['gm']['settings'])
        self.assertFalse(v['runtime']['cloudEnabled'])
        self.assertEqual(v['runtime']['monthlyLimitCents'],0)
        for f in (R/'B-memory').rglob('*.json'):doc(f)
    def test_sql(self):
        with closing(sqlite3.connect(':memory:')) as c:
            c.executescript(read('F-architecture/schema.sql'))
            c.execute("INSERT INTO campaigns VALUES('c','Trial',1)")
            c.execute("INSERT INTO branches(campaign,id) VALUES('c','b')")
            c.execute("INSERT INTO awards VALUES('c','b','bridge',200)")
            with self.assertRaises(sqlite3.IntegrityError):c.execute("INSERT INTO awards VALUES('c','b','bridge',200)")
            with self.assertRaises(sqlite3.IntegrityError):c.execute("INSERT INTO awards VALUES('c','unknown','gate',200)")
class Table(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root=Path(t.name)
        (self.root/'tools').mkdir()
        shutil.copy(R/'tools/table.py',self.root/'tools/table.py')
        shutil.copy(R/'tools/daystar.py',self.root/'tools/daystar.py')
        (self.root/'B-memory/templates').mkdir(parents=True,exist_ok=True)
        shutil.copy(R/'B-memory/templates/quick-start.json',self.root/'B-memory/templates/quick-start.json')
        self.tx=doc('B-memory/templates/new-game.json')
        self.tx['gm']['truths']=['canary-secret']
        self.assertEqual(self.save('init')['savedRevision'],0)
        self.tx.update(baseRevision=0,token='turn-a')
    def call(self,*args,ok=True):
        p=subprocess.run([sys.executable,'tools/table.py',*map(str,args)],cwd=self.root,capture_output=True,text=True)
        self.assertEqual(p.returncode==0,ok,(p.stderr,p.stdout))
        if ok:return json.loads(p.stdout)
    def save(self,op='commit',ok=True):
        (self.root/'tx.json').write_text(json.dumps(self.tx),encoding='utf-8')
        return self.call(op,'demo','tx.json',ok=ok)
    def test_resume(self):
        self.tx['player']['pending']=dict(id='rope',actor='nuim',dice=[20],stakes='Lose time')
        self.save()
        player=self.call('show','demo')
        self.assertNotIn('canary-secret',json.dumps(player))
        self.assertEqual(player['player']['pending']['dice'],[20])
        self.assertEqual(self.call('review','demo')['gm']['truths'],['canary-secret'])
        self.assertIsNone(self.call('show','demo',0)['player']['pending'])
        self.tx.update(baseRevision=1,token='turn-b')
        self.tx['player'].update(pending=None,receipts=['d20 13 + 1 = 14 vs 12'])
        self.assertEqual(self.save()['savedRevision'],2)
        self.assertTrue(self.save()['duplicate'])
        self.assertEqual(len(self.call('show','demo')['player']['receipts']),1)
    def test_stale_and_reuse(self):
        self.save()
        self.tx['player']['scene']='changed'
        self.save(ok=False)
        self.tx['token']='turn-b'
        self.save(ok=False)
        self.assertEqual(self.call('show','demo')['revision'],1)
    def test_bad_data(self):
        p=self.tx['player']
        p['lots']=[dict(id='arrows',owner='nuim',unit='arrow',count=-1)]
        self.save(ok=False)
        p['lots'][0]['count']=1
        self.tx['gm']['awards']=['same','same']
        self.save(ok=False)
        self.assertEqual(self.call('show','demo')['revision'],0)
        self.call('show','../demo',ok=False)
    def test_rolls(self):
        result=self.call('roll','demo',0,'attack',20,6)
        self.assertEqual(result,self.call('roll','demo',0,'attack',20,6))
        self.assertTrue(all(1<=f<=s for f,s in zip(result['faces'],[20,6])))
        self.assertEqual(len(self.call('review','demo')['rollsThisRevision']),1)
        self.call('roll','demo',0,'attack',8,ok=False)
        self.call('roll','demo',0,'bad',0,ok=False)
        self.save()
        self.call('roll','demo',0,'stale',20,ok=False)
    def test_starter(self):
        self.tx=doc('B-memory/templates/quick-start.json')
        self.tx['baseRevision']=0
        self.tx['token']='sample'
        self.save()
        p=self.call('show','demo')['player']
        self.assertEqual([a['hp'] for a in p['party']],[24,18,16,18])
        self.assertEqual(sum(t['count']*t['massHundredthsLbEach'] for t in p['lots'] if t['owner']=='nuim'),9200)
    def day(self,*args,ok=True):
        p=subprocess.run([sys.executable,'tools/daystar.py',*map(str,args)],cwd=self.root,capture_output=True,text=True)
        self.assertEqual(p.returncode==0,ok,(p.stderr,p.stdout))
        if ok:return json.loads(p.stdout)
    def test_daystar(self):
        a,b,c,d=self.tx['player']['party']
        self.assertEqual([x['id'] for x in [a,b,c,d]],['nuim','mauve','quinn','sonya'])
        self.assertEqual([x['controller'] for x in [a,b,c,d]],['human','AI','AI','AI'])
        for x in [a,b,c,d]:
            self.assertEqual((x['level'],x['xp']),(2,2000))
            self.assertEqual(x,doc('Party/Sheets/'+x['id'].capitalize()+'.json')['actor'])
            self.assertTrue((R/x['portrait']).is_file())
        self.assertEqual(b['skills']['Disable Device']['ranks'],2)
        self.assertEqual(b['skills']['Disable Device']['total'],12)
        self.assertEqual(b['skills']['Knowledge (dungeoneering)']['ranks'],0)
        self.assertEqual(sum(x['ranks'] for x in b['skills'].values()),24)
        self.assertEqual(c['arcaneSchool'],'Universalist')
        self.assertEqual(c['oppositionSchools'],[])
        self.assertEqual(c['schoolSlots'],0)
        self.assertEqual(c['uses']['Hand of the Apprentice']['left'],7)
        self.assertEqual(len(c['levelOneBook']),9)
    def test_kit(self):
        self.day('kit','demo',0)
        self.assertTrue(self.day('kit','demo',0)['duplicate'])
        self.day('kit','demo',1,ok=False)
        p=self.call('show','demo')['player']
        self.assertEqual([a['currentLoadHundredthsLb'] for a in p['party']],[9300,6320,5062,5050])
        self.assertEqual([a['saves']['Fort'] for a in p['party']],[9,2,4,5])
        self.assertEqual(p['party'][3]['speedFeet'],30)
        self.assertEqual(sum(1 for x in p['lots'] if x.get('inside')),7)
    def test_small_update(self):
        tx=dict(baseRevision=0,token='staff',actors={'quinn':{'uses':{'Hand of the Apprentice':6}}},receipts=['Quinn throws the staff.'],elapsed=6)
        def apply(ok=True):
            (self.root/'s.json').write_text(json.dumps(tx))
            return self.day('update','demo','s.json',ok=ok)
        apply()
        self.assertTrue(apply()['duplicate'])
        tx.update(baseRevision=1,token='invalid')
        tx['actors']['quinn']['uses']['Hand of the Apprentice']=8
        apply(False)
        p=self.call('show','demo')['player']
        self.assertEqual(p['party'][2]['uses']['Hand of the Apprentice']['left'],6)
        self.assertEqual(p['elapsedSeconds'],6)
    def test_append(self):
        self.tx['player'].update(elapsedSeconds=6,journal=self.tx['player']['journal']+['one'])
        self.save()
        self.tx.update(baseRevision=1,token='turn-b')
        self.tx['player']['elapsedSeconds']=0
        self.save(ok=False)
        self.tx['player'].update(elapsedSeconds=10,journal=[])
        self.save(ok=False)
if __name__=='__main__':unittest.main(verbosity=2)
