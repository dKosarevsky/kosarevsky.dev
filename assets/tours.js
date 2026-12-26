// Editorial order only. A stop uses the current public node and creates no graph edge.
export const tours=[
  [
    ['agent-arch','Decide which actions need a check before your agent can run them.','Read the book'],
    ['agent-anvil','Turn that rule into a test. Look for a refund issued before order verification.','Inspect the test harness'],
    ['albu-mcp','Explore a real tool interface. Preview an image transformation before you export it.','Explore the package'],
  ],
  [
    ['blackhole','Start with a mathematical model. How would you describe the mouth of a wormhole?','Open the research'],
    ['zero-corpus','Now step into a fictional building that disappeared ten years ago. Follow your own voice.','Play the horror game'],
    ['a-move-ago','Another missing piece of time. Reconstruct the move that led to this board.','Solve the puzzle'],
  ],
  [
    ['yu','Follow one material from mineralogy into Chinese mythology.','Explore jade'],
    ['cha','Head to Yunnan to see how time and fermentation shape tea. In Russian.','Explore tea'],
    ['anima-dao','Move from the pace of a tea ritual to music I make with AI for quiet work.','Listen on Spotify'],
  ],
];
export function initTours(host,atlas) {
  const box=host.querySelector('#studio-tour'), toggle=host.querySelector('#tour-start');
  const menu=box.querySelector('select'), link=box.querySelector('a');
  const [prev,next]=box.querySelectorAll('button');
  let serial=0,index=0;
  function close(){
    serial++;
    box.hidden=true;
    toggle.setAttribute('aria-expanded','false');
    toggle.textContent='✦ Take a tour';
  }
  async function show(i) {
    const request=++serial;
    index=i;
    const stops=tours[menu.selectedIndex];
    const [id,text,action]=stops[i];
    prev.disabled=!i;
    next.textContent=i===stops.length-1?'Finish':'Next →';
    box.querySelector('small').textContent='Author’s tour · '+(i+1)+' / '+stops.length;
    box.querySelector('p').textContent=text;
    link.hidden=true;
    box.querySelector('strong').textContent='Locating project…';
    const node=await atlas.open('stop',id);
    if (request!==serial) return;
    box.querySelector('strong').textContent=node?.name||'Unavailable in this snapshot';
    if(node?.links.length){
      link.href=node.links[0][1];
      link.textContent=action+' ↗';
      link.hidden=false;
    }
  }
  menu.onchange=()=>show(0);
  prev.onclick=()=>show(index-1);
  next.onclick=()=>index===tours[menu.selectedIndex].length-1?toggle.click():show(index+1);
  toggle.onclick=()=>{
    if(!box.hidden){
      close();
      host.querySelector('[data-map=home]').click();
      toggle.focus({preventScroll:true});
      return;
    }
    box.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    toggle.textContent='Exit tour ×';
    show(0);
  };
  for(const event of ['input','click']) host.addEventListener(event,e=>{
    if(!box.hidden && !box.contains(e.target) && e.target!==toggle && !e.target.closest('.atlas-controls button:not([data-map=home])'))close();
  },true);
  toggle.click();
}
