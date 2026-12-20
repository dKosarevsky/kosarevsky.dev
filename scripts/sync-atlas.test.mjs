import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidate, cloudflare, githubIndex, githubReader, pages, repoRows, serialize } from './sync-atlas.mjs';
import { makeAtlas, connections, groups, route, explain, snapshot } from '../assets/atlas-data.js';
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

import { sourceFiles } from './atlas-sources.mjs';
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
