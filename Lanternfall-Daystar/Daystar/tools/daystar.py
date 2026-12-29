"""Small, versioned GM updates for the four-person Daystar party. Python 3.10+."""
import argparse, json, sys, tempfile, sqlite3
from pathlib import Path
from types import SimpleNamespace
from table import run, check, load, dump, ident, integer, ROOT

def validate_party(p):
    expected={'nuim':'hero','quinn':'ally','mauve':'ally','sonya':'ally'}
    party={a['id']:a for a in p['party']}
    check(all(i in party and party[i]['role']==role for i,role in expected.items()),'party mismatch')
    check(party['quinn'].get('arcaneSchool')=='Universalist','Quinn school missing')
    check(party['mauve']['skills']['Disable Device']['ranks']>=2,'Mauve training missing')
    for actor in party.values():
        for ability in actor.get('uses',{}).values():
            check(integer(ability['left']) and 0<=ability['left']<=ability['max'],'invalid ability balance')
    if p.get('pending'):check(p['pending']['actor']=='nuim','physical roll is for Nuim')
    return party

def lot_load(p,actor):
    return sum(lot['count']*lot['massHundredthsLbEach'] for lot in p['lots']
               if lot['owner']==actor and not lot.get('inside'))

def grant(p,g):
    check(g['essentials']['status']=='pending','grant already resolved')
    party=validate_party(p)
    check(p['pending'] is None,'finish pending roll first')
    lots={it['id']:it for it in p['lots']}
    base=load(ROOT/'B-memory/templates/quick-start.json')['player']
    check(len(party)==4,'unexpected party size')
    for orig in base['party']:
        i=orig['id']
        a=party[i]
        check(a['saves']==orig['saves'] and a['level']==2 and not a['conditions'] and not a.get('shoulders'),'resolve changed modifiers manually')
        check(lot_load(p,i)==lot_load(base,i),'load changed, use manual grant')
        key=i+'-cloak-one'
        p['lots'].append(dict(id=key,count=1,owner=i,unit='Cloak of resistance +1',massHundredthsLbEach=100))
        a['shoulders']=key
        a['saves']={k:v+1 for k,v in a['saves'].items()}
    bag='company-mailbag'
    p['lots'].append(dict(id=bag,owner='nuim',unit='Bag of holding I',count=1,massHundredthsLbEach=1500,limitLb=250,limitCuFt=30,ownership='shared'))
    contents=[i+'-'+k for i in ['nuim','sonya'] for k in ['bedroll','blanket-winter','cold-weather-outfit']]+['sonya-trail-rations']
    for k in contents:lots[k]['inside']=bag
    for i,target in dict(nuim=9300,mauve=6320,quinn=5062,sonya=5050).items():
        check(lot_load(p,i)==target,'load changed, use manual grant')
        party[i]['currentLoadHundredthsLb']=target
    a=party['sonya']
    check(a['armorPenalty']==-3,'unexpected armor')
    a.update(speedFeet=30,armorPenalty=-2)
    for k in ['Acrobatics','Climb','Disable Device','Escape Artist','Fly','Ride','Sleight of Hand','Stealth','Swim']:
        a['skills'][k]['total']+=1
    a['skills']['Acrobatics']['conditional']=''
    p['receipts'].append('Bellwater gifts. Four cloaks equipped, +1 resistance to each save. Shared type I bag carried by Nuim, 40 lb stored. Loads in lb: Nuim 93, Mauve 63.2, Quinn 50.62, Sonya 50.5. Sonya speed 30 ft, armor penalty -2. No coins spent.')
    p['journal'].append('The travelers from Morrow Cut gave us four enchanted cloaks and a red mailbag.')
    g['essentials']['status']='claimed'

def mutate(p,g,req):
    check(set(req)<=set('baseRevision token scene next elapsed journal receipts pending actors quantities gm'.split()),'unexpected field')
    party=validate_party(p)
    for key in ['scene','next','pending']:
        if key in req:p[key]=req[key]
    check(integer(req.get('elapsed',0)) and req.get('elapsed',0)>=0,'invalid time')
    p['elapsedSeconds']+=req.get('elapsed',0)
    for k in ('journal','receipts'):
        check(type(req.get(k,[]))==list,'array required')
        p[k].extend(req.get(k,[]))
    for i,delta in req.get('actors',{}).items():
        check(set(delta)<=set('hp xp conditions uses'.split()),'unsupported actor update')
        for field,v in delta.items():
            if field=='uses':
                for name,left in v.items():party[i]['uses'][name]['left']=left
            else:
                if field=='conditions':check(isinstance(v,list),'conditions list required')
                party[i][field]=v
    lots={x['id']:x for x in p['lots']}
    for i,qty in req.get('quantities',{}).items():
        lots[i]['count']=qty
    for a in party.values():a['currentLoadHundredthsLb']=lot_load(p,a['id'])
    for k,v in req.get('gm',{}).items():
        if k in ['truths','awards']:
            check(isinstance(v,list),'append an array')
            g[k].extend(v)
        else:g[k]=v
    validate_party(p)

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('action',choices=['kit','update'])
    cli.add_argument('slot')
    cli.add_argument('input',help='Kit base revision or update file')
    args=cli.parse_args()
    if args.action=='kit':
        rev=int(args.input)
        req={'baseRevision':rev,'token':'bellwater-kit'}
    else:req=load(args.input)
    rev=req['baseRevision']
    check(integer(rev) and rev>=0,'invalid revision')
    ident(req['token'])
    snapshot=run(SimpleNamespace(op='review',slot=args.slot,revision=rev))
    p,g=snapshot['player'],snapshot['gm']
    if args.action=='kit':grant(p,g)
    else:mutate(p,g,req)
    tx=dict(baseRevision=rev,token=req['token'],player=p,gm=g)
    with tempfile.TemporaryDirectory() as folder:
        f=Path(folder)/'change.json'
        f.write_text(dump(tx),encoding='utf-8')
        print(dump(run(SimpleNamespace(op='commit',file=f,slot=args.slot))))
if __name__=='__main__':
    try:main()
    except (ValueError,KeyError,OSError,sqlite3.Error,TypeError,AttributeError) as e:sys.exit('Change rejected. '+str(e))
