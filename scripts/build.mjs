import {renderStudio} from './studio.mjs';
import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { gzipSync } from 'node:zlib';
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build, transform } from "esbuild";
import {minify} from "terser";
import {vocabulary} from '../assets/atlas-data.js';
import { delivery } from './atlas-delivery.mjs';
import { destinations } from '../assets/multiverse.js';

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "dist");
const entries = [
  "index.html",
  "404.html",
  "assets",
  "CNAME",
  ".nojekyll",
  "robots.txt",
  "sitemap.xml",
];

// Validate inputs before touching the previous build.
await Promise.all([...entries, "src/multiverse/scene.js"].map((entry) => stat(path.join(root, entry))));
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const entry of entries) {
  await cp(path.join(root, entry), path.join(output, entry), { recursive: true, filter: source => !['.DS_Store','atlas-data.js','atlas-view.js','atlas-space.js','atlas-story.js','atlas-flight.js'].includes(path.basename(source)) });
}
// Only hashed phases enter the hero, never the project index or classifier.
const source = await readFile(path.join(output,'assets/atlas-index.js'),'utf8');
const {index,evidence}=delivery(source);
await writeFile(path.join(output,'assets/atlas-index.js'),index);
const packed=gzipSync(evidence,{level:9});
console.log('Source citations (gzip bytes)',packed.length);
packed[9]=255; // Platform-independent gzip header.
await writeFile(path.join(output,'assets/evidence.bin'),packed);
for (const name of ['app.js','multiverse.js','projects.js','tours.js']) {
  const file=path.join(output,'assets',name);
  await writeFile(file,(await transform(await readFile(file,'utf8'),{loader:'js',minify:true,target:'es2022'})).code);
}
const {systems,edges}=JSON.parse(/^export const knowledge = (.*);$/m.exec(source)[1]);
const phase=id=>createHash('sha256').update(id).digest().readUInt16BE()/65536;
const skies = destinations.map(([name])=>{
  const ids=systems[name]||[];
  return {
    stars:ids.map(phase),
    lines:edges.filter(([a,b])=>ids.includes(a) && ids.includes(b)).map(([a,b])=>[ids.indexOf(a),ids.indexOf(b)]),
    satellites:Object.entries(systems).filter(([label])=>label!==name).map(([label,members])=>[phase(label),members.length])
  };
});
await build({
  // Deduplicate repeated lines in the bundled GLSL. Reconstruct byte-exact
  // shader strings, including preprocessor directives and loop delimiters.
  plugins:[{name:'shader-whitespace',setup(builder){
    builder.onLoad({filter:/\/three\/build\/three\.module\.js$/},async ({path:file})=>{
      const text=await readFile(file,'utf8');
      const shader=/^((?:const|var) [\w$]+ = )(".*");$/gm;
      const counts=new Map(),chunks=new Map();
      for(const [,prefix,literal] of text.matchAll(shader)) {
        if(!literal.includes('\\n') || !/vec[234]|#include|float /.test(literal)) continue;
        const lines=JSON.parse(literal).split('\n');
        chunks.set(prefix,lines);
        for(const line of lines) counts.set(line,(counts.get(line)||0)+1);
      }
      const dictionary=[...counts].filter(([s,n])=>(s.length-3)*(n-1)>8)
        .sort((a,b)=>b[1]-a[1]).map(([s])=>s);
      const ids=new Map(dictionary.map((s,i)=>[s,i]));
      // Encode long, repeated GLSL identifiers as well as whole lines.
      const words=new Map();
      for(const lines of chunks.values())for(const line of lines)if(!ids.has(line))
        for(const word of line.match(/[A-Za-z_]\w{6,}/g)||[])words.set(word,(words.get(word)||0)+1);
      for(const [word,n] of words)if(!ids.has(word)&&(word.length-4)*(n-1)>12){
        ids.set(word,dictionary.length);dictionary.push(word);
      }
      const body=text.replace(shader,(row,prefix,literal)=>{
        if(!chunks.has(prefix)) return row;
        const packed=chunks.get(prefix).map(line=>ids.has(line)?'@'+ids.get(line).toString(36)+'@':line.replace(/[A-Za-z_]\w{6,}/g,w=>ids.has(w)?'@'+ids.get(w).toString(36)+'@':w)).join('\n');
        if(packed.replace(/@([0-9a-z]+)@/g,(_,i)=>dictionary[parseInt(i,36)])!==JSON.parse(literal))
          throw Error('Shader dictionary failed round trip');
        return prefix+'expandShader('+JSON.stringify(packed)+');';
      });
      const preamble='const shaderLines='+JSON.stringify(dictionary)+';function expandShader(s){return s.replace(/@([0-9a-z]+)@/g,(_,i)=>shaderLines[parseInt(i,36)])}';
      return {contents:preamble+'\n'+body,loader:'js'};
    });
  }}],
  define: {__ATLAS_SKIES__:JSON.stringify(skies)},
  entryPoints: [path.join(root, "src/multiverse/scene.js")],
  outfile: path.join(output, "assets/multiverse-scene.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  treeShaking: true,
  legalComments: "linked",
  logLevel: "info",
});
// The inspection lens is fetched only when explicitly selected.
await build({entryPoints:['src/wayfinder.js','src/observatory.js','src/realities.js'],external:['./realities.js'],outdir:path.join(output,'assets'),bundle:true,format:'esm',target:'es2022',minify:true});
// The scheduled check compares the same compact index returned by delivery().
await build({
  entryPoints:['atlas.js','atlas-panel.js','atlas-explore.js','atlas-layers.js'].map(file=>path.join(root,'assets',file)),
  outdir:path.join(output,'assets'),
  define:{__ATLAS_RELATIONS__:JSON.stringify(vocabulary(JSON.parse(/^export const knowledge = (.*);$/m.exec(index)[1])))},
  external:['./wayfinder.js','./realities.js','./observatory.js','./atlas-index.js','./atlas-panel.js','./atlas-explore.js','./atlas-layers.js'],
  bundle:true, format:'esm', target:'es2022', minify:true,
});
// Compress each independently cached entry. Public property names and
// cross-module exports stay unchanged.
for(const entry of ['atlas','atlas-panel','atlas-explore','atlas-layers','wayfinder','observatory','realities']){
  const dest=path.join(output,'assets',entry+'.js');
  const {code}=await minify(await readFile(dest,'utf8'),{module:true,ecma:2022,compress:{passes:3}});
  await writeFile(dest,code);
}
const sheet=path.join(output,'assets/style.css');
await writeFile(sheet,(await transform(await readFile(sheet,'utf8'),{loader:'css',minify:true})).code);
await renderStudio(output);
// Version leaves before their importers so an index refresh can reuse unchanged assets.
const versionedReferences = {
  "index.html": ["./assets/app.js", "./assets/style.css", "./assets/hero/multiverse-poster.webp"],
  "assets/app.js": ["./projects.js", "./multiverse.js", "./atlas.js", "./tours.js"],
  "assets/atlas.js": ["./atlas-index.js", "./atlas-panel.js"],
  "assets/atlas-panel.js": ["./atlas-explore.js","./atlas-layers.js","./observatory.js"],
  "assets/observatory.js": ["./realities.js"],
  "assets/atlas-layers.js": ["./realities.js"],
  "assets/atlas-explore.js": ["./evidence.bin","./wayfinder.js"],
  "assets/multiverse.js": ["./multiverse-scene.js"],
};
const versions = new Map();
async function version(file) {
  if (versions.has(file)) return versions.get(file);
  const destination=path.join(output,file);
  let bytes=await readFile(destination);
  if (versionedReferences[file]) {
    let text=bytes.toString();
    if(file==='index.html') text=text.replace(/^[ \t]+(?=<)/gm,'');
    for(const ref of versionedReferences[file]){
      const child=path.posix.join(path.posix.dirname(file),ref);
      text=text.replaceAll(ref,ref+'?v='+await version(child));
    }
    bytes=Buffer.from(text);
    await writeFile(destination,bytes);
  }
  const digest=createHash('sha256').update(bytes).digest('hex').slice(0,12);
  versions.set(file,digest);
  return digest;
}
console.log('Built site revision',await version('index.html'));
