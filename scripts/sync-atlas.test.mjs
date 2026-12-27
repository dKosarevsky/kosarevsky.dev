import { isStub, sourceFiles } from './atlas-sources.mjs';
import { galaxies } from '../assets/atlas-space.js';
import { story } from '../assets/atlas-story.js';
import { camera, flight } from '../assets/atlas-flight.js';
import { cost, route, routesFrom, unexpected } from '../assets/atlas-explore.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changes, activityMonths, candidate, cloudflare, githubIndex, githubReader, pages, repoRows, serialize } from './sync-atlas.mjs';
import { makeAtlas, connections, groups, explain, snapshot } from '../assets/atlas-data.js';
import { owners } from '../assets/atlas-index.js';
import { projects } from '../assets/projects.js';

const repo = (i,name,extra={}) => ({name,owner:{login:owners[i]},fork:false,private:false,visibility:'public',...extra});
const record = (slug,extra={}) => ({name:slug+'.kosarevsky.dev',type:'CNAME',content:'example.pages.dev',...extra});
const zone = '1'.repeat(32);

test('GitHub pagination covers all pages and fails closed on truncated searches',async () => {
  const fake = url => new URL(url).searchParams.get('page') === '1' ? Array(100).fill(1) : [2];
  assert.equal((await pages('/repos',fake)).length,101);
  await assert.rejects(pages('/search',()=>({incomplete_results:true,items:[]})),/Incomplete/);
  await assert.rejects(pages('/search',()=>({incomplete_results:false,items:[],total_count:3})),/Truncated/);
});

test('only public owner repos, public gists and external activity reach the module',async () => {
  const data = await githubIndex(['new-game'],url => {
    const {pathname} = new URL(url);
    const i = owners.indexOf(pathname.split('/')[2]);
    if (pathname.endsWith('/repos')) return [
      repo(i,'new-game',{created_at:'2022-05-19',pushed_at:'2025-03-12',homepage:'https://new-game.kosarevsky.dev',topics:['game']}),
      repo(i,'hidden',{private:true}),repo(i,'internal',{visibility:'internal'}),
      repo((i+1)%owners.length,'wrong-owner'),repo(i,'fork',{fork:true,homepage:'javascript:invalid'}),
    ];
    if (pathname.endsWith('/gists')) return [true,false].map(pub => ({
      owner:{login:owners[0]},public:pub,id:pub?'abcd':'beef',files:{['file"\\.js']:{}},
    }));
    return {total_count:2,incomplete_results:false,items:pathname.endsWith('/issues')
      ? ['org/only-pr','org/both'].map(n => ({repository_url:'https://api.github.com/repos/'+n}))
      : [{repository:{private:false,full_name:'org/both'}},{repository:{private:true,full_name:'org/hidden'}}]};
  });
  const source = serialize(data);
  assert.doesNotMatch(source,/hidden|internal|wrong-owner|javascript:|beef/);
  assert.equal(data.repos.length,6);
  assert.equal(data.snippets.length,1);
  assert.deepEqual(data.dates[1],['2022-05','2025-03']);
  assert.deepEqual(data.prOnly,['org/only-pr']);
  assert.deepEqual(data.activity,['org/both','org/only-pr']);
  const module = await import('data:text/javascript,'+encodeURIComponent(source));
  const topics = Object.fromEntries(owners.map(o=>['repo:'+o+'/new-game',1]));
  const nodes = makeAtlas([],{...module,knowledge:{topics}});
  assert.equal(new Set(nodes.map(n=>n.id)).size,nodes.length);
  assert.ok(nodes.filter(n=>n.name==='new-game').every(n => n.group===1));
  assert.equal(nodes.filter(n=>n.kind==='Fork').length,3);
  assert.ok(nodes.find(n=>n.repo==='org/only-pr').links[1][1].includes('/pulls?'));
});

test('service hosts, unrelated zones, unsafe URLs and unpublished DNS records stay out', () => {
  for (const slug of ['www','_dmarc','mail','smtp','api-test','private','*.x','staging-app','a.b','x@z','../x']) {
    assert.equal(candidate(record(slug,{proxied:true})),undefined);
  }
  for (const extra of [{name:'demo.kosarevsky.dev.example.org'},{type:'TXT'},{type:'MX'},{comment:'atlas:hide'},{content:'internal.example.org'}]) {
    assert.equal(candidate(record('new-example',extra)),undefined);
  }
  const rows = repoRows([repo(0,'game',{homepage:'https://someone:secret@game.kosarevsky.dev/'}),
    repo(0,'other',{homepage:'https://unreviewed.kosarevsky.dev/'})],0,['game']);
  assert.doesNotMatch(JSON.stringify(rows), /secret|unreviewed/);
});

test('Cloudflare pages deduplicate domains and publish only slugs for eligible live sites',async () => {
  const sites = await cloudflare(zone,url => {
    const page = Number(new URL(url).searchParams.get('page'));
    return {success:true,result_info:{page,total_pages:2},result:page===1 ?
      [record('new-demo'),record('new-demo'),record('not-ready'),record('hidden',{comment:'atlas:hide'})] :
      [record('new-worker',{type:'Worker'}),record('new-host',{type:'A',content:'192.0.2.1',comment:'atlas:public'})]};
  },async slug => slug!=='not-ready');
  assert.deepEqual(sites,['new-demo','new-host','new-worker']);
  await assert.rejects(cloudflare(zone,()=>({success:false})),/Incomplete/);
  await assert.rejects(cloudflare(zone,()=>({success:true,result:[],result_info:{page:1,total_pages:0}})),/Incomplete/);
});

test('new sites join matching repos, missing repos retain curated cards without stale links',() => {
  const sites = ['orbit','new-agent','new-standalone'];
  const repos = repoRows([repo(0,'new-agent'),repo(0,'activity'),repo(0,'__proto__')],0,sites);
  const nodes = makeAtlas(projects,{owners,sites,repos,activity:[],snippets:[],prOnly:[]});
  assert.equal(new Set(nodes.map(n=>n.id)).size,nodes.length);
  assert.ok(nodes.every(n=>groups[n.group] && n.links.length));
  assert.deepEqual(nodes.find(n=>n.id==='anvil').links,[['Project card','#project-anvil']]);
  assert.ok(nodes.find(n=>n.name==='new-agent').links[0][1].includes('new-agent.kosarevsky.dev'));
  assert.equal(nodes.filter(n=>n.kind==='Website' && n.name==='new-standalone').length,1);
  assert.ok(connections(nodes).every(([a,b])=>nodes.some(n=>n.id===a) && nodes.some(n=>n.id===b)));
  assert.doesNotMatch(JSON.stringify(nodes), /chess\.kosarevsky\.dev|github\.com\/agent-axiom\/agent-anvil/);
});

test('only Gist requests omit the repository token, including subsequent pages', () => {
  const get = githubReader('test-token', (url, token) => token);
  assert.equal(get('https://api.github.com/users/example/gists?page=2'), undefined);
  assert.equal(get('https://api.github.com/users/example/repos?page=2'), 'test-token');
});

test('semantic sections apply to new websites and owner-qualified repositories only', () => {
  const sites=['starlight'];
  const repos=repoRows([repo(0,'mosaic'),repo(0,'fork',{fork:true})],0,sites);
  const topics={'site:starlight':2,'repo:dKosarevsky/mosaic':4,'repo:dKosarevsky/fork':1};
  const nodes=makeAtlas([],{owners,sites,repos,activity:[],snippets:[],prOnly:[],knowledge:{topics}});
  assert.equal(nodes.find(n=>n.name==='starlight').group,2);
  assert.equal(nodes.find(n=>n.name==='mosaic').group,4);
  assert.equal(nodes.find(n=>n.name==='fork').group,7);
});

test('paths use real edges in either direction and explain direction from the selected node', () => {
  const nodes=['a','b','c','d','agent-anvil','agent-arch'].map(id=>({id}));
  const edges=connections(nodes,{edges:[['a','b','ref',96],['b','c','similar',70],['a','d','stack',75,'numpy'],
    ['c','d','depends',100],['c','missing','uses',100],['agent-arch','agent-anvil','ref',96]]});
  assert.equal(edges.length,5);
  assert.equal(route(edges,'a','c').length,3);
  assert.deepEqual(route(edges,'c','a').slice(0,1),['c']);
  assert.deepEqual(route(edges,'c','agent-arch'),[]);
  assert.equal(explain(edges[0],'d'),'Required by');
  assert.equal(explain(edges[0],'c'),'Depends on');
});

test('workflow discovery is bounded and cannot follow arbitrary paths',()=>{
  const files=sourceFiles(['README.md','action.yml','private.txt','.github/workflows/../../bad.yml',
    ...Array.from({length:20},(_,i)=>'.github/workflows/ci-'+i+'.yaml')]);
  assert.equal(files.length,14);
  assert.ok(files.every(p=>!p.includes('..') && !p.includes('private')));
});

test('shared concepts are traversable but families and future projects cannot shortcut a path',()=>{
  const nodes=['a','b','c','d'].map((id,i)=>({id,group:0,dates:i===3?[]:['202'+i+'-01']}));
  const data={edges:[['a','c','ref',96]],concepts:{Voice:['a','b']},systems:{Studio:['a','c','d']}};
  const past=snapshot(nodes,'2021-01',data);
  assert.deepEqual(route(past.edges,'a','b'),['a','Concept:Voice','b']);
  assert.equal(past.systems.length,0);
  assert.deepEqual(route(past.edges,'a','c'),[]);
  assert.equal(past.byId.has('d'),false);
  const present=snapshot(nodes,null,data);
  assert.equal(present.systems[0].children.length,3);
  assert.deepEqual(route(present.edges,'a','d'),[]);
});

test('activity counts only months since creation and ignores invalid dates', () => {
  assert.deepEqual(activityMonths('2025-04',['2020-06','2025-04-08','2025-04-21','2025-13',null]),{'2025-04':2});
  assert.deepEqual(activityMonths('', ['2025-07']),{});
});

test('static sampling prioritizes entry points and skips unsafe paths, tests and dependencies', () => {
  const paths=['src/main.rs','src/index.js','cli.py','foo.py','bar.js','baz.mjs','README.md',
    '../lib.rs','node_modules/pkg/main.js','tests/app.py','a?b.py','vendor/lib.js'];
  const chosen=sourceFiles(paths);
  assert.equal(chosen.length,6);
  for (const file of paths.slice(0,3)) assert.ok(chosen.includes(file));
  assert.ok(chosen.every(p=>paths.indexOf(p)<7));
  assert.ok(isStub(['LICENSE','.github/ISSUE_TEMPLATE.md']));
  assert.ok(!isStub(['LICENSE','README.md']));
});

test('two directions preserve both sources in one connection, with empty projects excluded', () => {
  const items=['a','b','c'].map(id=>({id,group:0,stub:id==='c'}));
  const proof=['b','a','ref',95,'README.md',7];
  const g=snapshot(items,null,{edges:[['a','b','imports',99,'cli.py',2],['b','c','ref',95]],proofs:[proof],
    concepts:{one:['b','c']},systems:{two:['a','b','c']}});
  assert.equal(g.edges.length,1);
  assert.equal(g.edges[0].both,true);
  assert.deepEqual(g.edges[0].proofs,[proof]);
  assert.equal(g.topics[0].systems[0].children.length,2);
  assert.equal(g.concepts.length,0);
});

test('weighted routes prefer reliable evidence and discovery only walks real edges', () => {
  const edges=[['a','b','ref',100],['b','c','ref',100],['a','c','similar',40]];
  assert.deepEqual(routesFrom(edges,'a').get('c'),['a','b','c']);
  const graph=snapshot(makeAtlas(projects));
  for (let i=0;i<10;i++) {
    const path=unexpected(graph,i);
    assert.ok(path.length>=3 && path.length<=7);
    for (const [j,a] of path.slice(1).entries()) {
      const b=path[j];
      assert.ok(graph.edges.some(([x,y])=>x===a && y===b || x===b && y===a));
    }
  }
  assert.deepEqual(unexpected(graph,0,{id:'isolated'}),[]);
});

test('technology evidence has a low route priority and never leaks from the future',()=>{
  const nodes=['a','b','c'].map((id,i)=>({id,group:0,role:'Project',dates:['202'+i+'-01']}));
  const k={edges:[['a','b','uses',99],['b','c','ref',95]],tech:{Streamlit:[['a','import','app.py',3],['c','language']]}};
  const past=snapshot(nodes,'2021-01',k);
  assert.equal(past.tech[0].children.length,1);
  assert.equal(past.edges.at(-1).source[2],3);
  assert.deepEqual(route(snapshot(nodes,null,k).edges,'a','c'),['a','b','c']);
  assert.ok(cost(['a','b','course',96])>cost(['a','b','uses',96]));
});

test('each star has one home and every time slice contains only existing connections',()=>{
  const nodes=makeAtlas(projects);
  const months=new Set(nodes.flatMap(({dates:[a,b,c={}]=[]})=>[a,b,...Object.keys(c)]).filter(Boolean));
  for (const month of [...months,null]) {
    const g=galaxies(snapshot(nodes,month),month);
    const ids=g.sky.flatMap(h=>h.stars.map(s=>s.n.id));
    assert.equal(ids.length,new Set(ids).size);
    assert.ok(g.roots.filter(n=>n.role).every(n=>ids.includes(n.id)));
    assert.ok(g.edges.every(([a,b])=>g.byId.has(a)&&g.byId.has(b)));
    assert.ok(g.bridges.every(([a,b])=>a!==b && g.sky.includes(a)&&g.sky.includes(b)));
    for (const h of story(g)) if (h.date && month) assert.ok(h.date<=month);
  }
});

test('manual flight does not advance without input, supports stopping and snaps to the correct plane',()=>{
  assert.deepEqual(camera([[0,0],[1,1]],.5).slice(0,2),[.5,.5]);
  const ui={caption:{},detail:{},next:{},prev:{},pause:{},refresh(){}};
  const trip=flight([{name:'A'},{name:'B'}],()=> 'shared concept',()=>[],ui,()=>{},false);
  assert.equal(trip.playing,false);
  assert.equal(ui.pause.hidden,true);
  ui.next.onclick();
  assert.equal(ui.next.textContent,'Finish');
  assert.match(ui.caption.textContent,/2 .* B/);
  ui.prev.onclick();
  trip.setMotion(true);ui.pause.onclick();
  assert.equal(trip.playing,true);
  trip.setMotion(false);
  assert.equal(trip.playing,false);
});

test('summary measures the change in links without counting a score change as a new pair',()=>{
  const before={topics:{a:1},edges:[['a','b','uses',92]],concepts:{},systems:{}};
  const after={...before,edges:[['a','b','uses',95]],tech:{Go:[['a','language']]}};
  assert.deepEqual(changes(before,after)[1],[1,0,0]);
  assert.deepEqual(changes(before,after)[4],[1,1,0]);
});

test('TSX and nested manifests are bounded and exclude dependencies',()=>{
  const files=sourceFiles(['native/Cargo.toml','src/app.tsx','src/core.ts','src/../package.json',
    'node_modules/ui/package.json',...Array.from({length:10},(_,i)=>'web/'+i+'/package.json')]);
  assert.equal(files.length,7);
  assert.ok(files.includes('native/Cargo.toml') && files.includes('src/app.tsx'));
  assert.ok(files.every(p=>!p.includes('..') && !p.includes('node_modules')));
});

test('wormholes include every pair of homes, all reasons and traversable steps',()=>{
  const nodes=['a','b','c'].map((id,i)=>({id,name:id,role:'Project',group:[0,3,6][i]}));
  for(const ids of [['a','b','c'],['c','b','a']]) {
    const g=galaxies(snapshot(nodes,null,{edges:[],concepts:{Theme:ids,Other:['a','b']}}));
    assert.equal(g.bridges.length,3);
    assert.deepEqual(g.bridges[0][2],['Theme','Other']);
    for(const [x,y,,path] of g.bridges) {
      assert.ok(x.children.includes(g.byId.get(path[0])) && y.children.includes(g.byId.get(path.at(-1))));
      assert.deepEqual(route(g.edges,path[0],path.at(-1)),path);
    }
  }
});

test('monthly observations restore removed links and discard private endpoints',async()=>{
  const {history}=await import('./sync-atlas.mjs');
  const nodes=['a','b','c'].map(id=>({id,group:0,dates:['2024-01']}));
  const old={topics:{a:0,b:0,c:0},edges:[['a','b','uses',90]],stubs:[]};
  old.history=history(null,old,'2025-01');
  const next={...old,edges:[['a','c','uses',90]]};
  next.history=history(old,next,'2025-03');
  assert.deepEqual(snapshot(nodes,'2025-02',next).edges.map(e=>e.slice(0,2)),[['a','b']]);
  assert.deepEqual(snapshot(nodes,'2025-03',next).edges.map(e=>e.slice(0,2)),[['a','c']]);
  assert.deepEqual(history(next,next,'2025-04'),next.history);
  assert.equal(history(next,{...old,topics:{a:0},edges:[]},'2025-04')[1].length,0);
  assert.deepEqual(history(next,next,'2027-12'),['2026-01',[]]);
});

test('the verified book mirror shares a star only while its domain is public',()=>{
  const book=sites=>makeAtlas(projects,{owners,sites,repos:[[1,'agent-patterns-site','HTML',0]],activity:[],snippets:[],prOnly:[]});
  const live=book(['agent-patterns']);
  assert.ok(!live.some(n=>n.id==='site:agent-patterns'));
  const urls=live.find(n=>n.id==='agent-patterns-site').links.map(([,href])=>href);
  assert.deepEqual(urls,['https://agent-patterns.kosarevsky.dev/','https://agent-axiom.github.io/agent-patterns-site/','https://github.com/agent-axiom/agent-patterns-site']);
  assert.doesNotMatch(JSON.stringify(book([])),/agent-patterns\.kosarevsky\.dev/);
});

import { alternative, validWalk } from '../assets/atlas-explore.js';
import { knowledge } from '../assets/atlas-index.js';
import { delivery,compact,details } from './atlas-delivery.mjs';

test('ranked paths and all portal alternatives are invariant to member order in every month',()=>{
  const nodes=makeAtlas(projects);
  const reversed={...knowledge,concepts:Object.fromEntries(Object.entries(knowledge.concepts)
    .map(([label,ids])=>[label,ids.slice().reverse()])),evidence:knowledge.evidence.map(s=>[...s].reverse().join(''))};
  const months=new Set(nodes.flatMap(({dates:[a,b,c={}]=[]})=>[a,b,...Object.keys(c)]).filter(Boolean));
  for (const month of [...months,null]) {
    const paths=k=>{
      const graph=galaxies(snapshot(nodes,month,k),month);
      return graph.sky.flatMap(a=>a.portals.map(([b,options,strength])=>{
        for (const {path} of options) {
          assert(validWalk(graph.edges,path));
          assert(a.children.some(n=>n.id===path[0]) && b.children.some(n=>n.id===path.at(-1)));
        }
        return [a.id,b.id,options,strength];
      }));
    };
    assert.deepEqual(paths(knowledge),paths(reversed));
  }
});

test('route validation rejects absent or repeated steps and alternatives follow actual edges',()=>{
  const edges=[['a','b','uses',95],['b','c','uses',95],['a','c','similar',65]];
  assert.deepEqual(alternative(edges,['a','c']),['a','b','c']);
  for (const path of [['a','x'],['a','b','a'],['a'],[]]) assert(!validWalk(edges,path));
  assert(validWalk(edges,['c','b','a']));
});

test('source detail is deferred, ordered by technology membership and revision bound',()=>{
  const pack=sha=>delivery(serialize({knowledge:{...knowledge,revisions:{a:sha}}}));
  const {index,evidence}=pack('a'.repeat(40));
  const [digest,details]=JSON.parse(evidence);
  assert(!index.includes('a'.repeat(40)));
  assert(index.includes(digest));
  for (const [name,rows] of Object.entries(knowledge.tech)) {
    for (const [i,[,signal,file,line]] of rows.entries()) {
      assert.deepEqual(details.tech[name][i],file?[signal,file,line??null]:[signal]);
    }
  }
  assert.notEqual(index,pack('b'.repeat(40)).index);
});

import {observations,releases} from './sync-atlas.mjs';
import {ask,expedition} from '../assets/atlas-explore.js';
import {web} from './atlas-web.mjs';

test('keep first observed months and original blind predictions only for public repositories',()=>{
  const docs=[{id:'repo:o/a',repo:'o/a'}];
  const k={topics:{'repo:o/a':1},raw:{'o/a':2},concepts:{A:['x']}};
  observations(null,k,docs,'2026-02');
  const next={concepts:{A:['x','y']}};
  observations(k,next,[{id:'a',repo:'o/a',label:3}],'2026-03');
  assert.deepEqual(next.seen,['2026-02',{'A|y':'2026-03'}]);
  assert.deepEqual(next.predictions,{'o/a':['2026-02',2,1]});
  const revised={concepts:{}};
  observations(next,revised,[{id:'a',repo:'o/a',label:2}],'2026-04');
  assert.deepEqual(revised.reviews,{'o/a':['2026-03',3]});
  const removed={concepts:{}};
  observations(next,removed,[],'2026-04');
  assert.deepEqual(removed.predictions,{});
  assert.deepEqual(removed.seen,['2026-02',{}]);
  const r={published_at:'2026-01-02'};
  assert.deepEqual(releases('2025-10',[r,r,{...r,published_at:'2026-02-10',draft:true},
    {published_at:'2026-03-12',prerelease:true},{published_at:null}]),['2026-01']);
});

test('expeditions and question answers use the selected graph only',()=>{
  const nodes=makeAtlas(projects);
  const graph=snapshot(nodes);
  for (const key of ['theory','voice','art','school','horizon']) {
    assert(validWalk(graph.edges,expedition(graph,key).path));
    assert.deepEqual(expedition(snapshot(nodes,'2010-01'),key).path,[]);
  }
  const {walk}=ask(graph,'what connects computer vision and agent evaluation?');
  assert(validWalk(graph.edges,walk));
  assert(walk.includes('albu-mcp'));
  assert(validWalk(graph.edges,ask(graph,'how are my books connected to real software?').walk));
  const items=ask(graph,'show me projects where ai agents interact with humans').items;
  assert(items.some(n=>n.id==='agent-alibi'));
  assert.deepEqual(ask(graph,'xzqwf').items,[]);
});

test('precomputed map covers every galaxy and ignores image availability',()=>{
  const nodes=makeAtlas(projects);
  const k=web(knowledge);
  const paths=()=>galaxies(snapshot(nodes)).bridges.map(([a,b,,path,score])=>[a.id,b.id,path,score]);
  const before=paths();
  for (const n of nodes) n.preview=!n.preview;
  assert.deepEqual(paths(),before);
  for(const h of galaxies(snapshot(nodes)).sky) {
    assert.equal(k[h.id].length,4);
    assert(k[h.id].every(v=>v>=0 && v<=1000));
  }
});

import {project} from '../assets/atlas-layers.js';
import {assess,stabilize} from './atlas-quality.mjs';

test('layer changes keep project identity and only offer real walks in each snapshot',()=>{
  const nodes=makeAtlas(projects);
  for (const month of ['2010-01','2023-05',null]) {
    const graph=snapshot(nodes,month);
    const home=galaxies({...graph},month);
    const members=g=>g.sky.flatMap(h=>h.children);
    for (const name of ['Ideas','Technology','Evolution','Research']) {
      const view=project(graph,name,data=>galaxies(data,month));
      const stars=members(view);
      assert.equal(stars.length,new Set(stars).size);
      assert.deepEqual(new Set(stars.map(n=>n.id)),new Set(members(home).map(n=>n.id)));
      assert(stars.every(n=>graph.byId.get(n.id)===n));
      for (const h of view.sky) {
        assert(view.web[h.id].every(v=>v>=0 && v<=1000));
        for(const [,paths] of h.portals) for(const {path} of paths) assert(validWalk(graph.edges,path));
      }
    }
  }
});

test('priority and independent support remain bounded and the audit names its denominators',()=>{
  const graph=galaxies(snapshot(makeAtlas(projects)));
  assert.deepEqual(new Set(graph.bridges.map(row=>row[6])),new Set([0,1,2]));
  for(const h of graph.sky) for(const [i,[,paths,weight]] of h.portals.entries()) {
    const best=paths[0];
    assert(weight*100<=best.score+6.001);
    if (i) assert(h.portals[i-1][1][0].tier<=best.tier);
  }
  const audit=assess(knowledge,knowledge);
  assert.match(audit,/P@3 \d+\/\d+ · P@5 \d+\/\d+/);
  assert.match(audit,/Positive fixtures \d\/4 · False links in negative fixtures \d\/5/);
  const fixture={...knowledge,edges:[],proofs:[],systems:{},concepts:{},tech:{},topics:{'agent-alibi':1,streamsplit:5}};
  assert.match(assess(fixture,fixture),/negative fixtures 0\/5/);
  fixture.edges.push(['agent-alibi','streamsplit','ref',95]);
  assert.match(assess(fixture,fixture),/negative fixtures 1\/5/);
  const previous={systems:{'a network':['a','b','c']}};
  const current={systems:{'b network':['a','b','c','d']}};
  stabilize(previous,current);
  assert.deepEqual(current.systems,{'a network':['a','b','c','d']});
  const gone={systems:{'b network':['b','c']}};
  stabilize(previous,gone);
  assert.equal(gone.systems['a network'],undefined);
});

test('navigator uses intersections and never infers historical causality from a path',()=>{
  const graph=snapshot(makeAtlas(projects));
  const items=ask(graph,'Which projects combine Rust and Python?').items;
  assert(items.length);
  for(const label of ['Rust','Python']) assert(items.every(n=>graph.byId.get('Technology:'+label).children.includes(n)));
  for(const [q,re] of [
    ['How did his university projects influence his AI research?',/do not establish/],
    ['What connects music, speech recognition and AI?',/thematic/],
    ['Show me the journey from computer vision to agent evaluation.',/evidence/]
  ]) {
    const answer=ask(graph,q);
    assert.match(answer.note,re);
    assert(validWalk(graph.edges,answer.walk));
  }
});

test('sampling favors domain code and bounds additional languages',()=>{
  const files=sourceFiles(['docs/template.py','src/main.ts','engine.py','lib/a.dart','pubspec.yaml','tests/demo.kt','scene.frag','vendor/x.java','../x.sql','data.sql']);
  assert(files.indexOf('src/main.ts')<files.indexOf('docs/template.py'));
  assert.equal(files.filter(f=>f==='pubspec.yaml').length,1);
  assert(!files.some(f=>/demo|vendor|\.\./.test(f)));
  assert(files.length<=6);
});

import {ranked} from '../assets/atlas-explore.js';
import {rankings} from './atlas-quality.mjs';

test('intent changes routes, never creates new edges, and preserves direct evidence',()=>{
  const nodes=['a','b','c'].map((id,i)=>({id,name:id,group:i,dates:['202'+i+'-01']}));
  const graph=snapshot(nodes,null,{edges:[['a','c','similar',75]],concepts:{Databases:['a','b']},
    evidence:['uu'],tech:{SQLite:[['a'],['b']]}});
  const path=intent=>route(ranked({...graph,intent}),'a','b');
  assert.deepEqual(path('Meaning'),[]);
  assert.deepEqual(path('Engineering'),['a','Technology:SQLite','b']);
  assert.deepEqual(path('Evidence'),[]);
  assert.deepEqual(path('Discovery'),[]);
  const edge=ranked({...graph,intent:'Evolution'})[0];
  assert(edge.forward<edge.backward);
  assert.equal(graph.edges[0].forward,undefined);
  const real=snapshot(makeAtlas(projects));
  for(const intent of ['Meaning','Evidence','Evolution','Engineering','Discovery']){
    const links=ranked({...real,intent});
    const path=route(links,'agent-anvil','albu-mcp');
    assert(validWalk(real.edges,path));
    if(intent==='Evidence')assert(links.every(e=>!['tech','similar','domain','concept'].includes(e[2])));
  }
  const {walk}=ask(real,'How did his university projects influence his AI research?');
  assert(!walk.includes('Concept:Databases'));
  assert(walk.includes('albu-mcp'));
});

test('personal expeditions and fallback lanes only use visible evidence',()=>{
  const nodes=makeAtlas(projects);
  const g=galaxies(snapshot(nodes));
  for(const key of ['roots','vision','gravity','china','music','craft']){
    assert(validWalk(g.edges,expedition(g,key).path),key);
    assert.deepEqual(expedition(snapshot(nodes,'2000-01'),key).path,[]);
  }
  const seen=new Set([g.sky[0]]);
  for(let i=0;i<g.sky.length;i++)for(const [a,b,,, ,key,tier] of g.bridges){
    if(tier && !g.lanes.has(key))continue;
    if(seen.has(a)||seen.has(b)){seen.add(a);seen.add(b);}
  }
  // No disconnected component with an available crossing can remain stranded.
  for(const [a,b] of g.bridges) assert.equal(seen.has(a),seen.has(b));
});

test('first observations include technologies and block future disclosure in tracked months',()=>{
  const k={tech:{Rust:[['a']]},concepts:{},topics:{a:0},edges:[]};
  observations(null,k,[],'2026-02');
  const next={...k,tech:{Rust:[['a']],SQLite:[['a']]}};
  observations(k,next,[],'2026-03');
  assert.deepEqual(next.toolsSeen,['2026-02',{'SQLite|a':'2026-03'}]);
  const nodes=[{id:'a',name:'A',group:0,dates:['2024-02']}];
  assert.deepEqual(snapshot(nodes,'2026-02',next).tech.map(h=>h.name),['Rust']);
  assert.equal(snapshot(nodes,'2026-03',next).tech.length,2);
  const removed={...next,tech:{}};
  observations(next,removed,[],'2026-04');
  assert.deepEqual(removed.toolsSeen,['2026-02',{}]);
});

test('ranking reports unreviewed exposure separately from complete lists',()=>{
  const [three]=rankings([{name:'Agent Anvil',portals:['Albumentations','Agent Architecture','New'].map(name=>[{name}])}]);
  assert.deepEqual(three,{n:3,hits:0,slots:0,judged:2,total:3});
});

test('large evidence sets shed redundant citations without weakening primary evidence',async()=>{
  const {gzipSync}=await import('node:zlib');
  const {createHash}=await import('node:crypto');
  const first='one';
  const k={topics:{one:0},edges:[],proofs:[],tech:{Python:[[first,'import','main.py',1]]},
    detail:{features:{},more:{},roles:{Python:['Runtime + Test']}}};
  const more=k.detail.more;
  more[first]={'Technology:Python':[['test.py',9,'Test']]};
  for(let i=0;i<450;i++){
    more['sample'+i]={'CLI command':[createHash('sha256').update(String(i)).digest('hex')+'.py',1,'Implementation']};
    k.detail.features['sample'+i]={'CLI command':['main.py',1,'Implementation']};
  }
  const {evidence}=delivery(serialize({knowledge:k}));
  const [,pack]=JSON.parse(evidence);
  assert(gzipSync(evidence,{level:9}).length<9*1024);
  assert.deepEqual(pack.detail.features,k.detail.features);
  assert.deepEqual(pack.detail.more[first],more[first]);
  assert.deepEqual(pack.proofs,k.proofs);
  assert(Object.keys(pack.detail.more).length<Object.keys(more).length);
});

import * as routing from '../assets/atlas-explore.js';
import {direct,parallel} from '../assets/atlas-layers.js';

test('Evolution prefers an available chronology even over a much shorter detour',()=>{
  const byId=new Map(['a','b','c','d','e','f','g','h'].map((id,i)=>[id,{id,dates:['202'+i+'-01']}]));
  const edges=['ab','bc','cd','de','ef','fg','ah','hg'].map(([a,b])=>[a,b,'ref',90]);
  const graph={byId,edges,intent:'Evolution'};
  assert.deepEqual(route(ranked(graph),'a','g'),[...'abcdefg']);
  assert.deepEqual(route(ranked(graph),'g','a'),[...'gha']);
  assert.equal(routing.chronological(byId,[...'gha']),false);
});

test('parallel paths can share a mandatory trunk and never invent a jump',()=>{
  const byId=new Map([...'abcdef'].map(id=>[id,{id}]));
  const edges=['ab','bc','bd','be','cf','df','ef'].map(([a,b])=>[a,b,'ref',90]);
  const paths=parallel({byId,edges},[...'abcf'],routing);
  assert.equal(new Set(paths.map(p=>p.join(''))).size,3);
  assert(paths.every(p=>validWalk(edges,p)&&p[0]==='a'&&p.at(-1)==='f'));
});

test('director follows a selected interest and questions identify both named projects',()=>{
  const g=galaxies(snapshot(makeAtlas(projects)));
  const path=ask(g,'How is Agent Anvil related to Agent Architecture?').walk;
  assert.equal(path[0],'agent-anvil');
  assert.equal(path.at(-1),'agent-arch');
  assert(validWalk(g.edges,path));
  const start=g.byId.get('agent-anvil');
  for(const intent of ['Meaning','Discovery','Engineering','Evolution','Evidence']){
    g.intent=intent;
    const edges=ranked(g);
    const tour=direct(g,start,0,routing);
    assert.equal(tour[0],start.id);
    assert(validWalk(edges,tour));
    for(const p of parallel(g,tour,routing)){
      assert(validWalk(edges,p));
      assert.equal(p.at(-1),tour.at(-1));
    }
  }
});

test('compressed runner sample produces exactly the same public assets',()=>{
  const k={...knowledge,detail:details(knowledge.detail)};
  const packed=compact(k);
  assert.deepEqual(details(packed.detail),k.detail);
  assert.deepEqual(delivery(serialize({knowledge:k})),delivery(serialize({knowledge:packed})));
});

import {drift} from './atlas-quality.mjs';

test('arrivals expire next month and drift omits withdrawn projects',()=>{
  const first={topics:{a:1,b:1,c:1},edges:[['a','b','imports']],concepts:{A:['a','c']}};
  observations(null,first,[],'2026-02');
  assert(!first.arrivals);
  const next={topics:{a:1,b:1,d:1},edges:[],concepts:{}};
  observations(first,next,[],'2026-03');
  assert.deepEqual(next.arrivals,['2026-03',['d']]);
  assert.deepEqual(drift(next,first),[['a','imports','b'],['a','concepts','A']]);
  for(const month of ['2026-03','2026-04']){
    const k={topics:next.topics,concepts:{}};
    observations(next,k,[],month);
    assert.deepEqual(k.arrivals,month==='2026-03'?next.arrivals:undefined);
  }
});

test('bounded queries support concepts and tools, respect evidence and explain failures',()=>{
  const g=snapshot(makeAtlas(projects));
  const walk=ask(g,'Music to Fortran within 12 hops').walk;
  assert.equal(walk[0],'Concept:Music');
  assert.equal(walk.at(-1),'fortran');
  assert(validWalk(g.edges,walk));
  assert.match(ask(g,'Music to Fortran within 1 hop').note,/Shortest path/);
  assert.deepEqual(ask(g,'How to reach Python from Agent Anvil?').walk,['agent-anvil','Technology:Python']);
  g.intent='Evidence';
  assert.match(ask(g,'From Agent Anvil to YU').note,/No documented/);
});

test('parallel compares the same stars without manufacturing edges and Director avoids revisits',()=>{
  const g=snapshot(makeAtlas(projects));
  const view=project(g,'Parallel',galaxies);
  assert.equal(view.edges,g.edges);
  assert.equal(view.bridges.length,0);
  const seen=new Map();
  for(const h of view.sky){
    assert.deepEqual(new Set(h.clusters.flatMap(b=>b.children)),new Set(h.children));
    for(const n of h.children)seen.set(n,1+(seen.get(n)||0));
  }
  assert(seen.size>50 && [...seen.values()].every(n=>n===3));
  const start=g.byId.get('agent-anvil');
  const end=direct(g,start,0,routing).at(-1);
  g.trail=new Set([end]);
  const path=direct(g,start,0,routing);
  assert(validWalk(g.edges,path));
  assert.notEqual(path.at(-1),end);
});

import {feedback,judgment} from './atlas-feedback.mjs';
import {point} from '../assets/atlas-data.js';

test('a replacement witness invalidates the old review in either direction',()=>{
  const reason={type:'case',path:['agent-anvil','albu-mcp']};
  assert.equal(judgment('Agent Anvil','Albumentations',reason),1);
  assert.equal(judgment('Albumentations','Agent Anvil',{...reason,path:[...reason.path].reverse()}),1);
  assert.equal(judgment('Agent Anvil','Albumentations',{...reason,type:'ref'}),undefined);
  assert.equal(judgment('Agent Anvil','Albumentations',{...reason,path:['agent-anvil','albu-tta']}),undefined);
});

test('suggestions count only later public evidence and drop withdrawn projects',()=>{
  const sample=edges=>({topics:{a:1,b:2},tech:{},concepts:{},systems:{},edges});
  const k=sample([['a','b','similar',75]]);
  feedback(k,null,'2026-02');
  assert.deepEqual(k.follow,[['a','b','2026-02',null]]);
  const next=sample([['b','a','imports',99,'code.py',5]]);
  assert.match(feedback(next,k,'2026-03'),/confirmation 1\/1/);
  assert.deepEqual(next.follow,[['a','b','2026-02','2026-03']]);
  const withdrawn=sample([]);
  delete withdrawn.topics.b;
  feedback(withdrawn,next,'2026-04');
  assert.deepEqual(withdrawn.follow,[]);
  assert(!JSON.stringify(withdrawn).includes('"b"'));
});

test('changed crossing reasons survive a repeat sync, expire and appear only for live endpoints',()=>{
  const make=name=>({topics:{a:1,b:5,c:1},systems:{},tech:{},edges:[],
    concepts:{Study:name==='Study'?['a','b']:['a','c'],...(name==='Task'?{Task:['a','b']}:{})}});
  const now=make('Task');
  feedback(now,make('Study'),'2026-06');
  assert.deepEqual(now.shifts[0].slice(2),['Study','Task','2026-06']);
  const again=make('Task');
  feedback(again,now,'2026-06');
  assert.deepEqual(again.shifts,now.shifts);
  const later=make('Task');
  feedback(later,again,'2026-07');
  assert.equal(later.shifts,undefined);
});

test('route explorer compares a goal path with its shorter infrastructure fallback',()=>{
  const nodes=['a','b','c','d'].map(id=>({id,name:id,group:0,role:'Project'}));
  const g=snapshot(nodes,null,{edges:[],concepts:{'Service deployment':['a','b','d'],Capture:['a','c'],Decode:['c','b']},tech:{}});
  g.intent='Meaning';
  const links=ranked(g);
  const path=route(links,'a','b');
  assert.deepEqual(path,['a','Concept:Capture','c','Concept:Decode','b']);
  const options=parallel(g,path,routing);
  assert.deepEqual(options[1],['a','Concept:Service deployment','b']);
  assert.match(options.label(options[1]),/technical shortcut/);
  assert.deepEqual(route(links,'a','d'),['a','Concept:Service deployment','d']);
  assert.deepEqual(route(ranked({...g,intent:'Evidence'}),'a','b'),[]);
});

test('coordinates in the deployed index round-trip without changing galaxy membership',()=>{
  const {index}=delivery(serialize({knowledge}));
  const packed=JSON.parse(/^export const knowledge = (.*);$/m.exec(index)[1]);
  assert(Array.isArray(packed.positions));
  for(const id of Object.keys(knowledge.topics))assert.deepEqual(point(packed,id)??null,point(knowledge,id)??null);
  assert.deepEqual(web(packed),web(knowledge));
});

import {partition} from '../src/realities.js';
import {reach} from './atlas-quality.mjs';

test('reality layers use active projects and never invent a shortcut via a removed hub',()=>{
  const roots=['a','b','c','d','empty'].map(id=>({id,role:'Project',stub:id==='empty'}));
  const edges=[['a','b','imports'],['b','Concept:Databases','concept'],['c','Concept:Databases','concept'],
    ['a','Technology:Python','tech'],['d','Technology:Python','tech'],['c','d','similar'],
    Object.assign(['a','Concept:Theme','concept'],{source:['u']}),['d','Concept:Theme','concept']];
  const g={roots,edges,byId:new Map()};
  const sizes=(...args)=>partition(g,...args).groups.map(row=>row.length);
  assert.deepEqual(sizes('Ideas'),[4]);
  assert.deepEqual(sizes('Stack'),[2,1,1]);
  assert.deepEqual(sizes('Ideas',true),[2,2]);
  assert.deepEqual(sizes('Ideas',true,true),[2,1,1]);
  assert.deepEqual(sizes('Evidence'),[2,1,1]);
  assert.deepEqual(reach(g),[4,12]);
});

test('schema samples are bounded and withdrawn contract suggestions expire',()=>{
  const files=sourceFiles(['../x.schema.json','tests/x.schema.json','a.schema.json','b.schema.json','c.schema.json']);
  assert.deepEqual(files.filter(p=>p.endsWith('.schema.json')),['a.schema.json','b.schema.json']);
  const k={topics:{a:2,b:1},systems:{},tech:{},concepts:{},edges:[]};
  feedback(k,{follow:[['a','b','2026-01',null]]},'2026-04');
  assert.deepEqual(k.follow,[]);
});

test('explicit technology destinations always have finite edge costs',()=>{
  const edges=[Object.assign(['a','Technology:X','tech',60],{frequency:1})];
  const byId=new Map([['a',{}],['Technology:X',{name:'X',hub:true}]]);
  for(const intent of ['Meaning','Discovery']){
    const [e]=ranked({intent,byId,edges,ends:['a','Technology:X']});
    assert(Number.isFinite(e.forward)&&Number.isFinite(e.backward));
  }
});

test('what if removes every incidence and preserves the original graph',()=>{
  const roots=['a','b','c'].map(id=>({id,role:'Project'}));
  const graph={roots,edges:[['a','b','imports'],['b','Concept:X','concept'],['c','Concept:X','concept']],byId:new Map()};
  for(const [id,expected] of [['b',[1,1]],['Concept:X',[2,1]],[undefined,[3]]])
    assert.deepEqual(partition(graph,'Ideas',false,false,id).groups.map(g=>g.length),expected);
});

test('a collection needs independent support and stable membership to become a home',()=>{
  const sample=()=>({systems:{},collections:['Task'],concepts:{Task:['a','b','c'],Parent:['a','b','c','d']},
    detail:{parents:{Task:'Parent'}},edges:[]});
  const k=sample();
  stabilize(sample(),k);
  assert.deepEqual(k.homes,[]);
  k.edges.push(['a','b','uses']);
  stabilize(null,k);
  assert.deepEqual(k.homes,[]);
  stabilize(sample(),k);
  assert.deepEqual(k.homes,['Task']);
});

import {scope,paths as comparePaths} from '../src/wayfinder.js';
import {clusters,search} from '../assets/atlas-story.js';
import {qualityReport,topThree} from './atlas-quality.mjs';
import {reviewCategory} from './atlas-feedback.mjs';

test('route comparison preserves endpoints, merges identical walks and separates weak shortcuts',()=>{
  const nodes=['a','b','c','d'].map(id=>({id,name:id,role:'Project',group:0}));
  const g=snapshot(nodes,null,{edges:[['a','b','ref',99],['b','c','domain',80],['c','d','ref',99]],
    tech:{Python:[['a'],['d']]},concepts:{},systems:{}});
  const {options,missing}=comparePaths(g,['a','b','c','d'],routing);
  assert.deepEqual(options.map(r=>r.walk),[['a','b','c','d'],['a','Technology:Python','d']]);
  assert.deepEqual(options[1].stack,['Technology:Python']);
  assert.equal(options[0].delta,1);
  assert(options[0].current);
  assert.deepEqual(missing,['Evidence']);
  for(const row of options)assert(validWalk(g.edges,row.walk));
  const cut={...g,edges:g.edges.filter(e=>e[2]!=='tech' && e[2]!=='domain')};
  assert.deepEqual(comparePaths(cut,['a','d'],routing).options,[]);
});

test('a cut is a unique crossing even after adding contextual and engineering routes',()=>{
  const g=galaxies(snapshot(makeAtlas(projects)));
  for(const [a,b] of g.bridges){
    const seen=new Set([b]);
    for(const h of seen)for(const [next] of h.portals)if(h!==b||next!==a)seen.add(next);
    assert.equal(!!a.cuts?.includes(b),!seen.has(a));
    assert.equal(!!b.cuts?.includes(a),!seen.has(a));
  }
  for(const h of g.sky){
    clusters(h,g);
    assert(h.clusters.every(c=>c.children.length>=2 && c.children.every(n=>h.children.includes(n))));
  }
});

test('distinguish scope, direction, model suggestions and names that sound alike',()=>{
  const sample=['a','b','inspired',95,'docs/case-studies/uncertain-write/README.md',118];
  assert.match(scope(sample),/Case study · uncertain-write/);
  assert.equal(explain(sample,'a'),'Case inspired by');
  assert.equal(explain(sample,'b'),'Inspired a case in');
  assert.match(explain(['a','b','similar',60,'Agent design'],'a'),/Hypothesis/);
  assert.equal(scope(['a','b','uses',99,'.github/workflows/publish.yml']),'CI workflow');
  assert.equal(scope(['a','iu7','ref',96,'README.md']),'Course archive');
  const g=snapshot(makeAtlas(projects));
  g.story=story(g);
  for(const n of g.nodes)n.search=n.name.toLowerCase();
  for(const name of ['anima dao','animadao']){
    const hits=search(g.nodes,g,name);
    assert.equal(hits[0].name.toLowerCase(),name);
    assert.deepEqual(new Set(hits.slice(0,2).map(n=>n.id)),new Set(['anima-dao','AnimaDao']));
  }
});

test('new editorial batch scores exact witnesses only, with per-galaxy denominators',()=>{
  const path=['smtp_client','Concept:SMTP delivery','jun'];
  assert.equal(reviewCategory('Learning','BMSTU',{path:[...path].reverse()}),'task');
  assert.equal(reviewCategory('Learning','BMSTU',{path:['other',...path.slice(1)]}),undefined);
  const g=galaxies(snapshot(makeAtlas(projects)));
  const scores=topThree(g);
  assert.equal(scores.length,g.sky.length);
  assert(scores.every(s=>s.hits<=s.judged&&s.judged<=s.available&&s.available<=3));
  assert.match(qualityReport(g,{}),/Pending \(0 reviewed\)/);
  assert.match(qualityReport(g,{reviews:{x:['2026-03',2]},predictions:{x:['2026-02',1,2]}}),/assisted 100% \(1\/1\)/);
  const k={topics:{a:1},raw:{'o/a':2},concepts:{}};
  observations({predictions:{'o/a':['2026-13',1,1]}},k,[{id:'a',repo:'o/a',label:1}],'2026-03');
  assert.deepEqual(k.predictions,{});
  assert.deepEqual(k.reviews,{});
});
