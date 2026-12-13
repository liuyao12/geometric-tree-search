"""Run from the research directory, with Node, Regina and NumPy."""
import json, random, runpy, subprocess, regina, sys
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
D=runpy.run_path('moon-new-detour.py')
E=D['E']
names=['8_18','6_1','8_1']
cases=json.loads(E['PILOT'].read_bytes())['cases']
refs={r["name"]:regina.Link.fromPD(r["pd"]) for r in cases}
N=1024
heights=[16,18,20,22,24,26,28,30]*(N//8)*3
orders=json.loads(subprocess.check_output(['node','--input-type=module','-e','''
import {selectPointBranch} from "../../../assets/gcts-point-branching.js";
import {rng} from "../grid-exchange/grid.mjs";
import fs from "node:fs";
const draw=rng(6181208);
console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(n=>{
const legal=Array.from({length:n},(_,id)=>({id,support:[0]}));
return selectPointBranch([{introducedAt:0,legal}],draw).moves.map(m=>m.placement.id);
})));
'''],input=json.dumps(heights).encode()))
rng=random.Random(813610)
store={}
for idx,name in enumerate(names):
 seen=set()
 first=store[name]={}
 for i in range(N):
  j=idx*N+i
  g,path=D['grow'](refs[name],heights[j],rng)
  if i%3==2:g=D['replace_bigons'](g,path,rng)
  assert E['sig'](D['replay'](refs[name],path))==E['sig'](g)
  assert sorted(orders[j])==list(range(g.size()))
  for site in orders[j]:
   k=regina.Link(g)
   k.change(k.crossing(site))
   k.simplifyToLocalMinimum()
   for hand in range(2 if idx else 1):
    if hand:k.reflect()
    s=E['sig'](k)
    if s in seen:continue
    seen.add(s)
    t=str(k.jones())
    if t not in first:first[t]=[i,site,hand,s]
  if i%256==255:print(name,i+1,len(seen),len(first),flush=True)
for name in names[1:]:
 common=store[name].keys() & store[names[0]].keys()
 print(name,'common',len(common),list(common)[:2])
for name in ['3_1','4_1']:
 print('control',name,str(refs[name].jones()) in store['8_18'])
assert sum(heights)==70656
assert [len(store[k]) for k in names]==[183,275,386]
assert all(store["8_18"].keys().isdisjoint(store[k]) for k in names[1:])
