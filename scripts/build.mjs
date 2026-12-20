import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { gzipSync } from 'node:zlib';
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build, transform } from "esbuild";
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
const packed=gzipSync(evidence);
packed[9]=255; // Platform-independent gzip header.
await writeFile(path.join(output,'assets/evidence.bin'),packed);
for (const name of ['app.js','multiverse.js','projects.js']) {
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
  // Compact only indentation and delimiter padding inside literal library shader
  // chunks. Leave directives, unroll loops and the library licence untouched.
  plugins:[{name:'shader-whitespace',setup(builder){
    builder.onLoad({filter:/\/three\/build\/three\.module\.js$/},async ({path:file})=>{
      const text=await readFile(file,'utf8');
      return {contents:text.replace(/^((?:const|var) [\w$]+ = )(".*");$/gm,(row,prefix,literal)=>{
        if (!literal.includes('\\n') || !/vec[234]|#include|float /.test(literal)) return row;
        const compact=JSON.parse(literal).split('\n').map(line=>
          /^\s*(?:#|for\b|\/\/)/.test(line)?line:line.trimStart().replace(/ *([,;(){}]) */g,'$1')).join('\n');
        return prefix+JSON.stringify(compact)+';';
      }),loader:'js'};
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
// The scheduled check compares the same compact index returned by delivery().
await build({
  entryPoints:['atlas.js','atlas-panel.js','atlas-explore.js','atlas-layers.js'].map(file=>path.join(root,'assets',file)),
  outdir:path.join(output,'assets'),
  external:['./atlas-index.js','./atlas-panel.js','./atlas-explore.js','./atlas-layers.js'],
  bundle:true, format:'esm', target:'es2022', minify:true,
});
const sheet=path.join(output,'assets/style.css');
await writeFile(sheet,(await transform(await readFile(sheet,'utf8'),{loader:'css',minify:true})).code);
// One content revision keeps HTML and the complete lazy module graph in sync.
const hash = createHash("sha256");
for (const name of ["app.js", "projects.js", "atlas.js", "atlas-index.js", "atlas-panel.js", "atlas-explore.js", "atlas-layers.js", "multiverse.js", "multiverse-scene.js", "style.css", "hero/multiverse-poster.webp"]) {
  hash.update(name + "\0").update(await readFile(path.join(output, "assets", name)));
}
const revision = hash.digest("hex").slice(0, 12);
const versionedReferences = {
  "index.html": ["./assets/app.js", "./assets/style.css", "./assets/hero/multiverse-poster.webp"],
  "assets/app.js": ["./projects.js", "./multiverse.js", "./atlas.js"],
  "assets/atlas.js": ["./atlas-index.js", "./atlas-panel.js"],
  "assets/atlas-panel.js": ["./atlas-explore.js","./atlas-layers.js"],
  "assets/atlas-explore.js": ["./evidence.bin"],
  "assets/multiverse.js": ["./multiverse-scene.js"],
};
for (const [file, references] of Object.entries(versionedReferences)) {
  const destination = path.join(output, file);
  let source = await readFile(destination, "utf8");
  if (file==='index.html') source=source.replace(/^[ \t]+(?=<)/gm,'');
  for (const reference of references) source = source.replaceAll(reference, `${reference}?v=${revision}`);
  await writeFile(destination, source);
}
console.log(`Built public files and the local Multiverse scene into dist/ (revision ${revision}).`);
