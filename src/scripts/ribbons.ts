import {splitLibrary,stream} from './galleryMix';

type Tile=HTMLAnchorElement;
type Item={tile:Tile;start:number;end:number};

// Positions increase in travel order on both strips. Only the offscreen
// ends change. The visible centers stay fixed as new photos are chosen.
function strip(group:HTMLElement,direction:number,previousMovie:string) {
  const tiles=Array.from(group.querySelectorAll<Tile>('.ribbon-photo'));
  const picker=stream(tiles,previousMovie);
  const layout=new Map<Tile,{left:number;width:number;height:number}>();
  const visible=new Set<Tile>();
  const near=new Set<Tile>();
  const queue:Item[]=[];
  let middle=0,offset=0,travel=0,remaining=0,balance=0;
  let destination:Item|undefined;
  const center=(item:Item)=>(item.start+item.end)/2;
  const width=(tile:Tile)=>layout.get(tile)!.width;
  function landing(tile:Tile,bias:number){
    const room=Math.max(0,middle-width(tile)*1.035/2-12);
    return bias*Math.min(room,middle*.52,layout.get(tile)!.height*.85);
  }
  function measure(viewport:number){
    if(!viewport || !group.offsetWidth)return;
    const anchor=destination??queue.find(item=>item.end>=offset);
    const oldWidth=anchor && width(anchor.tile);
    const delta=anchor?offset-center(anchor):0;
    middle=viewport/2;
    for(const tile of tiles)layout.set(tile,{left:tile.offsetLeft,width:tile.offsetWidth,height:tile.offsetHeight});
    let cursor=0;
    for(const item of queue){
      item.start=cursor;
      cursor=item.end=cursor+width(item.tile);
    }
    if(anchor && oldWidth){
      const scale=width(anchor.tile)/oldWidth;
      travel*=scale;
      offset=center(anchor)+(destination?direction*landing(anchor.tile,balance)-travel*remaining:delta*scale);
    }
  }
  function append(){
    for(const tile of picker.next(queue.at(-1)?.tile)){
      const start=queue.at(-1)?.end??0;
      queue.push({tile,start,end:start+width(tile)});
    }
  }
  function paint(){
    if(!queue.length || !middle)return;
    const edge=middle+Math.max(360,middle);
    while(queue.at(-1)!.end<offset+edge)append();
    while(queue[0].start>offset-edge){
      const end=queue[0].start;
      const tile=picker.before(queue[0].tile,queue.slice(0,12).map(i=>i.tile));
      queue.unshift({tile,start:end-width(tile),end});
    }
    // Keep some history for reversing a drag. Don't discard the next
    // scheduled clip when the user is simply moving forward.
    while(queue.length>24 && queue[1].end<offset-edge)queue.shift();
    while(queue.length>32 && queue.at(-2)!.start>offset+edge)queue.pop();
    near.clear();
    for(const item of queue){
      if(item.end<offset-edge || item.start>offset+edge)continue;
      const tile=item.tile;
      near.add(tile);
      if(!visible.has(tile)){
        tile.querySelector('img')!.loading='eager';
        tile.querySelector('source')?.remove();
        tile.classList.add('in-range');
      }
      const left=middle-direction*(center(item)-offset)-width(tile)/2;
      tile.style.translate=(left-layout.get(tile)!.left)+'px 0';
    }
    for(const tile of visible)if(!near.has(tile))tile.classList.remove('in-range');
    visible.clear();
    for(const tile of near)visible.add(tile);
  }
  function plan(bias:number,lead:number,skip:string){
    if(!queue.length)append();
    const gap=(item:Item)=>center(item)+direction*landing(item.tile,bias)-offset;
    const eligible=(item:Item)=>item.tile.dataset.movie && item.tile.dataset.movie!==skip && gap(item)>1;
    let item=lead?queue[0]:queue.find(eligible);
    while(!item){
      append();
      item=queue.find(eligible);
    }
    travel=lead||gap(item);
    balance=bias;
    destination=item;
    remaining=1;
    if(lead)offset+=gap(item)-lead;
    paint();
    return item.tile;
  }
  function clear(){
    queue.length=0;destination=undefined;offset=0;
    visible.clear();
    for(const tile of tiles){
      tile.style.removeProperty('translate');
      tile.classList.remove('in-range');
    }
  }
  return {
    group,measure,paint,plan,clear,
    advance(fraction:number){remaining-=fraction;offset+=travel*fraction;paint();},
    centerOn(tile:Tile){
      destination=undefined;
      const item=queue.find(i=>i.tile===tile);
      if(item)offset=center(item);
      else{
        queue.splice(0,queue.length,{tile,start:0,end:width(tile)});
        offset=width(tile)/2;
      }
      paint();
    },
    move(dx:number){destination=undefined;offset+=direction*dx;paint();},
    distance:()=>travel,
  };
}

export function initRibbons() {
  const root=document.querySelector<HTMLElement>('.home-ribbons');
  const button=root?.querySelector('button');
  if (!root || !button || !root.clientWidth) return;
  const groups=Array.from(root.querySelectorAll<HTMLElement>('.ribbon-group'));
  const originals=groups.map(group=>Array.from(group.querySelectorAll<HTMLAnchorElement>('.ribbon-photo')));
  const players=new Map<string,HTMLVideoElement>();
  for(const player of root.querySelectorAll<HTMLVideoElement>('video.living-photo')){
    players.set(player.dataset.src!,player);
    player.remove();
  }
  const arrangement=splitLibrary(originals);
  groups.forEach((group,i)=>group.replaceChildren(...arrangement[i]));
  let previousMovie='';
  try { previousMovie=sessionStorage.getItem('ribbon:last') || ''; } catch {}
  const rows=groups.map((g,i)=>strip(g,i?1:-1,previousMovie));
  const ring=button.querySelector<SVGCircleElement>('.elapsed')!;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const controller=new AbortController();
  const {signal}=controller;
  let frame=0,last=0,time=0,active=1,turns=0;
  type Stop = {
    tile:HTMLAnchorElement; clip:HTMLVideoElement;
    duration:number; elapsed:number; progress:number;
  };
  const stops:Stop[]=[];
  let phase:'drift'|'settle'|'play'|'fade'='drift';
  let lastMediaTime=0;
  // Some mobile browsers grant playback to an element only after a tap.
  // Keep that element for later stops instead of asking on every film.
  let gesturePlayer:HTMLVideoElement|undefined;
  function setPaused(paused:boolean,blocked=false){
    root!.classList.toggle('paused',paused);
    root!.classList.toggle('awaiting-play',blocked);
    button!.setAttribute('aria-pressed',String(paused));
    button!.title=blocked?'Play animation':paused?'Resume motion':'Pause motion';
    button!.setAttribute('aria-label',button!.title);
  }
  function positionPlay(){
    const {tile}=stops[active];
    const box=tile.getBoundingClientRect(),area=root!.getBoundingClientRect();
    button!.style.setProperty('--play-x',box.left-area.left+box.width/2+'px');
    button!.style.setProperty('--play-y',box.top-area.top+box.height/2+'px');
  }
  let onscreen=true, suppressClick=false, needsPlan=false;
  let drag:{x:number;y:number;lastX:number;id:number;active:boolean;row:number}|null=null;

  function measure() {
    if (reduced.matches) return;
    const viewport=root!.clientWidth;
    for (const row of rows) row.measure(viewport);
    for (const row of rows) row.paint();
    if(root!.classList.contains('awaiting-play')) positionPlay();
  }
  function loadClip(tile:HTMLAnchorElement,clip:HTMLVideoElement){
    const src=tile.dataset.movie!;
    if(clip.parentElement!==tile){
      if(clip.isConnected && typeof tile.moveBefore==='function') tile.moveBefore(clip,null);
      else tile.append(clip);
    }
    clip.playsInline=true;
    clip.defaultMuted=clip.muted=true;
    clip.loop=false;
    clip.poster=tile.href;
    if(clip.getAttribute('src')!==src || clip.error){
      clip.preload='auto';
      clip.dataset.src=src;
      clip.src=src;
    }else if(clip.currentTime>0) clip.currentTime=0;
  }
  function cueGesturePlayer(){
    if(!gesturePlayer)return;
    const stop=stops[active];
    if(stop.clip!==gesturePlayer)stop.clip.remove();
    stop.clip=gesturePlayer;
    loadClip(stop.tile,gesturePlayer);
  }
  // Vary the focal point independently of the film cycle.
  const positions=[-.73,.55,.08,-.62,.89,-.24,.68];
  let position=Math.floor(Math.random()*positions.length);
  function prepare(lane:number,first=false) {
    const row=rows[lane];
    const bias=positions[position++%positions.length];
    const lead=first?Math.min(290,root!.clientWidth*.24)*(lane===active?1:2.4):0;
    const tile=row.plan(bias,lead,previousMovie);
    const clip=players.get(tile.dataset.movie!)!;
    // Never change the shared player's source during the other row's turn.
    if(!gesturePlayer)loadClip(tile,clip);
    const speed=Math.min(182,root!.clientWidth*.32);
    const duration=first?(lane===active?3.8:8.5):Math.max(4,row.distance()/speed+1.25);
    stops[lane]={tile,clip,duration,elapsed:0,progress:0};
  }
  function plan(first=false){
    active=1-(turns%players.size)%2;
    needsPlan=false;
    phase='drift';time=0;
    prepare(active,first);
    prepare(1-active,first);
    cueGesturePlayer();
  }
  function release(){
    if(root!.classList.contains('awaiting-play')) setPaused(false);
    root!.classList.remove('spotlight');
    for(const {tile,clip} of stops){
      clip.pause();
      clip.classList.remove('playing');
      tile.classList.remove('featured');
    }
    ring.style.strokeDashoffset='1';
  }
  function finish(){
    const {clip}=stops[active];
    clip.pause();
    clip.classList.remove('playing');
    phase='fade';time=0;
  }
  function requestPlay(){
    stops[active].clip.classList.remove('playing');
    setPaused(true,true);
    positionPlay();
    update();
  }
  function play(){
    const stop=stops[active];
    stop.clip.play().then(()=>{
      if(stop===stops[active] && phase==='play' && !stop.clip.paused) stop.clip.classList.add('playing');
    }).catch(error=>{
      if(stop!==stops[active] || phase!=='play' || !frame || error.name==='AbortError')return;
      if(error.name==='NotAllowedError')requestPlay();
      else finish();
    });
  }
  function drift(lane:number,dt:number){
    const stop=stops[lane];
    // The other strip keeps coasting while the playback slot is occupied.
    // Ease toward its stop without arriving early and parking both strips.
    const left=stop.duration-stop.elapsed;
    const pace=lane===active?1:Math.min(1,left/2.4);
    stop.elapsed=Math.min(stop.duration,stop.elapsed+dt*pace);
    const t=stop.elapsed/stop.duration, ramp=Math.min(.35,1.35/stop.duration);
    const ease=(u:number)=>ramp*u*u*u*(1-u/2);
    const pos=t<ramp?ease(t/ramp)/(1-ramp):t>1-ramp?1-ease((1-t)/ramp)/(1-ramp):(t-ramp/2)/(1-ramp);
    rows[lane].advance(pos-stop.progress);
    stop.progress=pos;
  }
  function tick(now:number) {
    const dt=last?Math.min((now-last)/1000,.04):0;
    last=now;time+=dt;
    frame=requestAnimationFrame(tick);
    const stop=stops[active];
    const {clip,tile}=stop;
    drift(1-active,dt);
    if(phase==='drift'){
      drift(active,dt);
      if(stop.progress===1){
        root!.classList.add('spotlight');
        tile.classList.add('featured');
        phase='settle';time=0;
      }
    }else if(phase==='settle' && time>.65){
      previousMovie=tile.dataset.movie!;
      turns++;
      try {sessionStorage.setItem('ribbon:last',previousMovie);}catch{}
      phase='play';time=lastMediaTime=0;
      play();
    }else if(phase==='play'){
      if(clip.duration)ring.style.strokeDashoffset=String(1-clip.currentTime/clip.duration);
      if(clip.currentTime>lastMediaTime){
        // Some mobile players advance before the play promise settles.
        if(!lastMediaTime && !clip.paused)clip.classList.add('playing');
        lastMediaTime=clip.currentTime;
        time=0;
      }
      if(clip.ended || clip.error) finish();
      else if(time>6){
        // WebKit can leave play() pending without ever presenting a frame.
        if(!lastMediaTime || clip.paused)requestPlay();
        else finish();
      }
    }else if(phase==='fade' && time>.75){
      // The final frame has fully dissolved into the pose before handoff.
      tile.classList.remove('featured');
      root!.classList.remove('spotlight');
      ring.style.strokeDashoffset='1';
      const outgoing=active;
      active=1-(turns%players.size)%2;
      prepare(outgoing);
      cueGesturePlayer();
      phase='drift';time=0;
    }
  }
  function update() {
    const stop=drag?.active || !onscreen || document.hidden || reduced.matches ||
      root!.classList.contains('paused') || document.querySelector('.photo-viewer[open]') ||
      root!.querySelector('.ribbon-photo:focus-visible');
    if (stop) {
      cancelAnimationFrame(frame);frame=last=0;stops[active]?.clip.pause();
    } else if (!frame) {
      if (needsPlan) plan();
      frame=requestAnimationFrame(tick);
      if(phase==='play' && !stops[active].clip.ended) play();
    }
  }
  function reset() {
    release();
    rows.forEach(row=>row.clear());
    root!.classList.toggle('choreographed',!reduced.matches);
    if (!reduced.matches) {
      // Measure once and paint directly at the chosen opening positions.
      // Painting at zero first starts downloads for a second set of tiles.
      for(const row of rows) row.measure(root!.clientWidth);
      plan(true);
    } else {
      // The reduced-motion strips scroll natively, so the browser can
      // schedule their lazy images once the final arrangement is known.
      for(const tile of originals.flat()) tile.querySelector('source')?.remove();
    }
    update();
  }
  button.addEventListener('click',()=>{
    if(root.classList.contains('awaiting-play')){
      gesturePlayer=stops[active].clip;
      time=0;
    }
    setPaused(!root.classList.contains('paused'));
    // Resume synchronously so play() runs inside the trusted tap.
    update();
  },{signal});
  root.addEventListener('pointerdown',event=>{
    suppressClick=false;
    const target=event.target as HTMLElement;
    if (reduced.matches || !event.isPrimary || event.button!==0 || !target.closest('.ribbon-photo')) return;
    drag={x:event.clientX,y:event.clientY,lastX:event.clientX,id:event.pointerId,active:false,row:target.closest('.reverse')?1:0};
  },{signal});
  root.addEventListener('pointermove',event=>{
    if (!drag || drag.id!==event.pointerId) return;
    if (!drag.active) {
      if (Math.abs(event.clientY-drag.y)>Math.abs(event.clientX-drag.x)) { drag=null;return; }
      if (Math.abs(event.clientX-drag.x)<7) return;
      root.setPointerCapture(event.pointerId);
      drag.active=suppressClick=true;
      root.classList.add('dragging');
      update();
      release();
    }
    const dx=event.clientX-drag.lastX;
    drag.lastX=event.clientX;
    rows[drag.row].move(dx);
  },{signal});
  function finishDrag(event:PointerEvent) {
    if (drag?.id!==event.pointerId) return;
    if (drag.active) plan();
    drag=null;
    root!.classList.remove('dragging');
    update();
  }
  window.addEventListener('pointerup',finishDrag,{signal});
  window.addEventListener('pointercancel',finishDrag,{signal});
  root.addEventListener('click',event=>{
    if (suppressClick && event.detail) {event.preventDefault();event.stopPropagation();suppressClick=false;}
  },{capture:true,signal});
  const visibility=new IntersectionObserver(([entry])=>{onscreen=entry.isIntersecting;update()});
  visibility.observe(root);
  const size=new ResizeObserver(measure);
  size.observe(root);
  rows.forEach(row=>size.observe(row.group));
  reduced.addEventListener('change',reset,{signal});
  document.addEventListener('visibilitychange',update,{signal});
  root.addEventListener('focusin',event=>{
    update();
    const tile=event.target;
    if (reduced.matches || !(tile instanceof HTMLElement) || !tile.matches('.ribbon-photo:focus-visible')) return;
    // Translated tiles can be off the left edge, beyond native scroll reach.
    // Center clipped keyboard targets and replan only once on leaving the strip.
    const bounds=root.getBoundingClientRect(), rect=tile.getBoundingClientRect();
    if (rect.left>=bounds.left && rect.right<=bounds.right) return;
    release();
    rows[tile.closest('.reverse') ? 1 : 0].centerOn(tile);
    needsPlan=true;
  },{signal});
  root.addEventListener('focusout',()=>queueMicrotask(update),{signal});
  document.querySelector('dialog')?.addEventListener('toggle',update,{signal});
  document.addEventListener('astro:before-swap', () => {
    controller.abort();visibility.disconnect();size.disconnect();cancelAnimationFrame(frame);release();
  }, {once:true});
  reset();
}
