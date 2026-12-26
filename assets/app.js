import { projects } from './projects.js';
import { initMultiverse, destinations } from './multiverse.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* Private mode works without persistence. */ } },
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let motionEnabled = storage.get('kosarevsky-motion') !== 'off' && !reduced.matches;
let multiverse;
let atlas;

// The complete catalog is rendered at build time and works without JavaScript.
const grid = $('#project-grid');
const cards = [...grid.children];
const filters = $$('[data-filter]');
const allProjects = $('#show-all');
$('.project-toolbar').hidden = false;
function browse() {
  const params = new URLSearchParams(location.search);
  const id = location.hash.slice(1);
  const target = id.startsWith('project-') && document.getElementById(id);
  const card = target && target.closest('[data-project]');
  let mode = filters.find(b=>b.dataset.filter===params.get('category'))?.dataset.filter || 'picks';
  const matches = item => mode==='all' || (mode==='picks' ? item.hasAttribute('data-pick') : item.dataset.category===mode);
  if (card && !matches(card)) mode='all';
  grid.dataset.filter = mode;
  for (const item of cards) item.hidden=!matches(item);
  for (const button of filters) button.setAttribute('aria-pressed',String(mode===button.dataset.filter));
  $('#project-count').textContent = cards.filter(matches).length+' PROJECTS';
  allProjects.hidden = mode==='all';
  allProjects.textContent = 'All '+cards.length+' projects ↑';
  if (card) {
    target.focus({preventScroll:true});
    card.scrollIntoView({block:'start',behavior:'instant'});
  }
}
function filter(mode) {
  const url = new URL(location.href);
  for (const key of ['map','at','via','tour','category']) url.searchParams.delete(key);
  if (mode!=='picks') url.searchParams.set('category',mode);
  url.hash='projects';
  if (url.href!==location.href) history.pushState(null,'',url);
  browse();
}
for (const button of filters) button.onclick=()=>filter(button.dataset.filter);
allProjects.onclick = () => {
  filter('all');
  $('[data-filter=all]').focus({preventScroll:true});
  $('.project-toolbar').scrollIntoView({block:'start'});
};
browse();
addEventListener('popstate', browse);
addEventListener('hashchange', browse);

function renderMotion() {
  document.body.classList.toggle('motion-off', !motionEnabled);
  document.documentElement.classList.toggle('motion-off', !motionEnabled);
  $('#motion-toggle').setAttribute('aria-pressed', String(motionEnabled));
  $('#motion-label').textContent = motionEnabled ? 'MOTION ON' : 'MOTION OFF';
  $('#node-motion').setAttribute('aria-pressed', String(motionEnabled));
  $('#node-motion').setAttribute('aria-label', motionEnabled ? 'Pause motion' : 'Resume motion');
  $('#node-motion-label').textContent = motionEnabled ? 'Pause' : 'Resume';
  $('#node-motion-icon').textContent = motionEnabled ? 'Ⅱ' : '▷';
  multiverse?.setMotion(motionEnabled);
  atlas?.setMotion(motionEnabled);
}

function toggleMotion() {
  motionEnabled = !motionEnabled;
  storage.set('kosarevsky-motion', motionEnabled ? 'on' : 'off');
  renderMotion();
}
$('#motion-toggle').addEventListener('click', toggleMotion);
$('#node-motion').addEventListener('click', toggleMotion);
reduced.addEventListener('change', () => {
  motionEnabled = !reduced.matches && storage.get('kosarevsky-motion') !== 'off';
  renderMotion();
});
$('#back-top').addEventListener('click', (event) => {
  event.preventDefault();
  window.scrollTo({ top: 0, behavior: motionEnabled ? 'smooth' : 'instant' });
});
$('#year').textContent = new Date().getFullYear();
$('#load-player').addEventListener('click', () => {
  if ($('#spotify-player')) return;
  const player = document.createElement('iframe');
  player.id = 'spotify-player';
  player.className = 'spotify-player';
  player.src = 'https://open.spotify.com/embed/artist/4YO7ubezcs9vHJLGZD9omg?utm_source=generator&theme=0';
  player.title = 'Anima Dao on Spotify';
  player.width = '100%';
  player.height = '352';
  player.allow = 'encrypted-media; fullscreen; picture-in-picture';
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  $('#load-player').hidden = true;
  $('#music-player').prepend(player);
  $('#player-status').textContent = 'If the player doesn’t load, use the Spotify or YouTube Music links above.';
  player.focus();
});
let scrollFrame = 0;
function updateProgress() {
  const total = document.documentElement.scrollHeight - innerHeight;
  $('.page-progress').style.width = `${total > 0 ? Math.min(100, scrollY / total * 100) : 0}%`;
  scrollFrame = 0;
}
addEventListener('scroll', () => {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateProgress);
}, { passive: true });
if ('ResizeObserver' in window) new ResizeObserver(updateProgress).observe(document.body);
addEventListener('resize',updateProgress);
renderMotion();
updateProgress();
const gateway = $('#node-atlas');
const current = $('#world-project');
const entries = [['anvil','View on GitHub'],['chess','Play'],['teleport','Explore']];
let landing;
function onArrival(name,system,color) {
  const [id,action] = entries[destinations.findIndex(d=>d[0]===system)];
  const project=projects.find(p=>p.id===id);
  landing = {name,system,color};
  current.href = project.url;
  current.textContent = project.name+' · '+action+' ↗';
  gateway.style.setProperty('--signal',color);
  current.style.color=color;
}
onArrival('Lattice',...destinations[0]);
let pendingArrival;
gateway.onclick = event => {
  event.preventDefault();
  const address=new URL(location.href);
  for(const key of ['map','at','via']) address.searchParams.delete(key);
  address.hash='atlas';
  history.pushState(null,'',address);
  mapHost.scrollIntoView({block:'start'});
  mapHost.focus({preventScroll:true});
  if (atlas) atlas.open('arrival',landing);
  else pendingArrival=landing;
};
multiverse = initMultiverse($('#multiverse'), { motion: motionEnabled, onArrival });

const mapHost = $('#atlas');
async function loadAtlas() {
  try {
    const { initAtlas } = await import('./atlas.js');
    atlas = initAtlas(mapHost, projects, motionEnabled);
    if (pendingArrival) atlas.open('arrival',pendingArrival);
    else followMapLink();
    $('#tour-start').onclick=async () => {
      const start=$('#tour-start');
      start.disabled=true;
      try {
        const {initTours}=await import('./tours.js');
        start.disabled=false;
        initTours(mapHost,atlas);
      } catch {
        start.disabled=false;
        $('.atlas-signal').textContent='Could not load tours. Try again.';
      }
    };
  } catch (error) {
    console.error(error);
    mapHost.querySelector('.atlas-stage').hidden = true;
    $('#atlas-stats').textContent = 'Map unavailable. Explore the projects on GitHub.';
  }
}
if ('IntersectionObserver' in window) {
  const near = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      near.disconnect();
      loadAtlas();
    }
  }, {rootMargin:'450px'});
  near.observe(mapHost);
} else loadAtlas();

function followMapLink() {
  if (location.hash==='#atlas' && new URLSearchParams(location.search).has('map')) atlas?.open('link');
}
addEventListener('popstate',followMapLink);
const views=$('#views-toggle'), options=$('#atlas-options');
function showOptions(show) {
  options.hidden=!show;
  views.textContent=show?'Close ×':'Views ＋';
  views.setAttribute('aria-expanded',show);
}
views.onclick=()=>showOptions(options.hidden);
options.addEventListener('click',e=>{
  if(e.target.closest('[data-layer],[data-view],[data-map=discover],[data-map=trail]')){
    showOptions(false);
    views.focus({preventScroll:true});
  }
});
mapHost.addEventListener('keydown',e=>{
  if (e.key==='Escape' && !options.hidden) {
    e.stopPropagation();
    showOptions(false);
    views.focus();
  }
});
