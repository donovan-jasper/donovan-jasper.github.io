export function initTileMotion() {
  const page=document.querySelector<HTMLElement>('.gallery-page');
  const button=page?.querySelector<HTMLButtonElement>('.photo-fade-toggle');
  if(!page || !button) return;
  const clips=Array.from(page.querySelectorAll<HTMLVideoElement>('.tile-clip'));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const controller=new AbortController();
  const {signal}=controller;
  const visible=new Set<HTMLVideoElement>();
  const played=new Set<HTMLVideoElement>();
  let current:HTMLVideoElement|undefined;
  let lastPlayed:HTMLVideoElement|undefined;
  let paused=false;
  let stallTimer:number|undefined;
  let holdTimer:number|undefined;

  function cancelHold(){
    window.clearTimeout(holdTimer);
    holdTimer=undefined;
  }

  // A stalled download should not block the rest of the visible tiles.
  function watchProgress(clip:HTMLVideoElement) {
    if (clip!==current || paused || document.hidden || reduced.matches) return;
    window.clearTimeout(stallTimer);
    stallTimer=window.setTimeout(()=>{
      if (current!==clip) return;
      finish(clip);
      update();
    },3000);
  }

  // Give one visible performance the stage, then leave its still in place.
  function finish(clip:HTMLVideoElement) {
    clip.pause();
    clip.classList.remove('playing');
    played.add(clip);
    lastPlayed=clip;
    if(current===clip) {
      window.clearTimeout(stallTimer);
      current=undefined;
    }
  }
  function update() {
    if(current && !visible.has(current)) {
      // A scroll past the poster is not a viewing of the performance.
      if(current.classList.contains('playing')) finish(current);
      else {
        cancelHold();
        window.clearTimeout(stallTimer);
        current.pause();
        current=undefined;
      }
    }
    if(paused || reduced.matches || document.hidden || signal.aborted) {
      cancelHold();
      window.clearTimeout(stallTimer);
      current?.pause();
      return;
    }
    current??=clips.find(clip=>visible.has(clip) && !played.has(clip));
    const clip=current;
    if(!clip || !clip.paused || holdTimer!==undefined) return;
    if(!clip.hasAttribute('src')) clip.src=clip.dataset.src!;
    if(clip.classList.contains('playing')) {
      start(clip);
      return;
    }
    // Match the enlarged viewer. Let the photograph settle before the cut.
    holdTimer=window.setTimeout(()=>{
      holdTimer=undefined;
      if(current===clip && visible.has(clip) && !paused && !document.hidden &&
         !reduced.matches && !signal.aborted) start(clip);
    },750);
  }
  function start(clip:HTMLVideoElement){
    clip.muted=true;
    watchProgress(clip);
    clip.play().catch(error=>{
      if(current!==clip || error.name==='AbortError') return;
      finish(clip);
      update();
    });
  }
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries) {
      const clip=entry.target as HTMLVideoElement;
      if(entry.intersectionRatio>=.45) visible.add(clip);
      else visible.delete(clip);
    }
    update();
  },{threshold:.45});
  for(const clip of clips) {
    observer.observe(clip);
    clip.addEventListener('timeupdate',()=>watchProgress(clip),{signal});
    clip.addEventListener('playing',()=>{if(current===clip) clip.classList.add('playing')},{signal});
    clip.addEventListener('ended',()=>{finish(clip);update()},{signal});
    clip.closest('a')?.addEventListener('pointerenter',event=>{
      if(clip===lastPlayed || event.pointerType!=='mouse' || !played.has(clip) || current || paused || reduced.matches) return;
      played.delete(clip);
      clip.currentTime=0;
      update();
    },{signal});
  }
  button.addEventListener('click',()=>{
    paused=!paused;
    button.setAttribute('aria-pressed',String(paused));
    button.setAttribute('aria-label',paused?'Resume photos':'Pause photos');
    page.classList.toggle('photos-paused',paused);
    update();
  },{signal});
  reduced.addEventListener('change',update,{signal});
  document.addEventListener('visibilitychange',update,{signal});
  document.addEventListener('astro:before-swap',()=>{
    controller.abort();
    cancelHold();
    window.clearTimeout(stallTimer);
    observer.disconnect();
    current?.pause();
  },{once:true});
}
