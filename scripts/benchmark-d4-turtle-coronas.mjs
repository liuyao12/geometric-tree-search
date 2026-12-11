#!/usr/bin/env node
// Experimental first-passage corona curves, same base search for every mode.
import {A2_TILE_LOOPS,NoA2Marking,FixedA2Marking,makeHexBoundary,tileOrientations,solveA2Tiling} from '../assets/a2-tiling-engine.js';
import {D4TurtleMarking,CombinedTurtleMarking} from '../assets/d4-turtle-marking.js';
import {PredictiveD4TurtleMarking,CorrelatedD4TurtleMarking} from '../assets/d4-turtle-predictive.js';
globalThis.requestAnimationFrame ??= f=>setImmediate(f);
const args=Object.fromEntries(process.argv.slice(2).map(x=>x.replace(/^--/,'').split('=')));
const seeds=(args.seeds??'4').split(',').map(Number),limit=Number(args.nodes??1000),target=Number(args.tiles??100),radius=Number(args.radius??100);
const modes={
 baseline:()=>new NoA2Marking(),
 straight:()=>new FixedA2Marking(1),
 d4:()=>new D4TurtleMarking(),
 combined:()=>new CombinedTurtleMarking(new FixedA2Marking(1)),
 predictive:()=>new PredictiveD4TurtleMarking(),
 'combined-predictive':()=>{const m=new CombinedTurtleMarking(new FixedA2Marking(1));m.d4=new PredictiveD4TurtleMarking();return m;},
 correlated:()=>new CorrelatedD4TurtleMarking(),
 'combined-correlated':()=>{const m=new CombinedTurtleMarking(new FixedA2Marking(1));m.d4=new CorrelatedD4TurtleMarking();return m;}
};
const orientation=tileOrientations('turtle',A2_TILE_LOOPS.turtle)[0];
for(const randomSeed of seeds)for(const mode of (args.modes??Object.keys(modes).join(',')).split(',')){
 const marking=modes[mode](),started=performance.now(),growth=[];let best=-1;
 const result=await solveA2Tiling({boundary:makeHexBoundary(radius),seed:{loop:orientation.loop,markingPlacement:{id:'seed',tile:'turtle',orientation,translation:[0,0,0]}},tiles:['turtle'],maximize:true,targetPlacements:target,nodeLimit:limit,randomSeed,requireEdgeSharing:true,marking,onEvent:e=>{
 const n=e.minimumFrontierGeneration;if(n==null||n<=best)return;
 for(let j=best+1;j<=n;j++)growth.push({corona:j,nodes:e.nodes,tiles:e.placed,milliseconds:performance.now()-started});
 best=n;
 }});
 console.log(JSON.stringify({mode,randomSeed,limit,target,radius,result:result.result,tiles:result.placements.length,milliseconds:performance.now()-started,stats:result.stats,predictiveStats:marking.d4?.stats?.()??null,growth}));
}
