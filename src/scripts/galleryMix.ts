type Tile = {dataset:{subject?:string;scene?:string;pose?:string;movie?:string;field?:string}};

function shuffle<T>(items:T[]) {
  for(let i=items.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
}

function genre(scene?:string) {
  if (['ball','ball-2024','ball-2025','ballroom','rotary','garden'].includes(scene!)) return 'social';
  if (['scarborough','grand-pas','corsaire','nutcracker-2024','rehearsal','competition-stage'].includes(scene!)) return 'ballet';
  if (['recital','concert','chorale','figaro'].includes(scene!)) return 'voice';
}

export function splitLibrary<T extends Tile>(rows:T[][]):T[][] {
  const library=rows.flat().map(tile=>{
    const {subject,scene,pose,movie,field}=tile.dataset;
    return {tile,dataset:{subject,scene,pose,movie,field,genre:genre(scene)}};
  });
  const films=library.filter(t=>t.dataset.movie);
  const tech=library.filter(t=>t.dataset.field==='tech' && !t.dataset.movie);
  const art=library.filter(t=>t.dataset.field!=='tech' && !t.dataset.movie);
  // Keep an entire performance or shoot on one strip. Independent scroll
  // speeds make it impossible to predict which two tiles will line up.
  const sources=Array.from(new Set(films.map(t=>t.dataset.scene)));
  const bySource=sources.map(scene=>films.filter(t=>t.dataset.scene===scene));
  const partitions:typeof library[]=[];
  const vocalCount=films.filter(t=>t.dataset.genre==='voice').length;
  let bestBalance=Infinity;
  function divide(i:number,selected:typeof library){
    if(selected.length===Math.floor(films.length/2)){
      const voice=selected.filter(t=>t.dataset.genre==='voice').length;
      const imbalance=Math.abs(voice*2-vocalCount);
      if(imbalance<bestBalance){partitions.length=0;bestBalance=imbalance;}
      if(imbalance===bestBalance) partitions.push(selected);
      return;
    }
    if(i===bySource.length || selected.length>films.length/2)return;
    divide(i+1,selected);
    divide(i+1,selected.concat(bySource[i]));
  }
  divide(0,[]);
  if(!partitions.length)throw new Error('Cannot balance approved clips by source');
  const upperFilms=partitions[Math.floor(Math.random()*partitions.length)];
  const lanes=[upperFilms,films.filter(t=>!upperFilms.includes(t))];
  const owner=new Map<string|undefined,number>();
  lanes.forEach((lane,i)=>lane.forEach(t=>owner.set(t.dataset.scene,i)));
  // Fill the remaining space with whole shoots. Match both strip lengths
  // and distribute tech photos without separating any source.
  const stills=[...tech,...art];
  const free=Array.from(new Set(stills.map(t=>t.dataset.scene))).filter(s=>!owner.has(s));
  shuffle(free);
  const quota=Math.ceil(stills.length/2);
  const upper=stills.filter(t=>owner.get(t.dataset.scene)===0);
  const selections=new Map<string,typeof free>();
  selections.set(upper.length+':'+upper.filter(t=>t.dataset.field==='tech').length,[]);
  for(const scene of free){
    const group=stills.filter(t=>t.dataset.scene===scene);
    const technical=group.filter(t=>t.dataset.field==='tech').length;
    for(const [key,chosen] of [...selections]){
      const [count,n]=key.split(':').map(Number);
      if(count+group.length>quota)continue;
      const next=(count+group.length)+':'+(n+technical);
      if(!selections.has(next)||Math.random()<.5) selections.set(next,[...chosen,scene]);
    }
  }
  const options=[...selections.keys()].filter(k=>k.startsWith(quota+':'));
  const imbalance=(key:string)=>Math.abs(Number(key.split(':')[1])*2-tech.length);
  const selected=selections.get(options.sort((a,b)=>imbalance(a)-imbalance(b))[0]);
  if(!selected)throw new Error('Cannot balance photos by source');
  free.forEach(s=>owner.set(s,selected.includes(s)?0:1));
  return lanes.map((_,lane)=>{
    const tiles=library.filter(t=>owner.get(t.dataset.scene)===lane).map(t=>t.tile);
    shuffle(tiles);
    return tiles;
  });
}

// Pick only as far ahead as the next playback stop. The same DOM nodes
// can return in a different order without cloning the video elements.
export function stream<T extends Tile>(tiles:T[],previousMovie='') {
  const films=tiles.filter(t=>t.dataset.movie);
  const photos=tiles.filter(t=>!t.dataset.movie);
  const recent:T[]=[];
  const played:T[]=[];
  const uses=new Map<T,number>();
  const categories=new Map(tiles.map(t=>[t,genre(t.dataset.scene) ?? t.dataset.field]));
  const techShare=photos.filter(t=>t.dataset.field==='tech').length/photos.length;
  let techDue=Math.random(), gap=0;
  function fits(a:T,b?:T){
    return !b || (a.dataset.scene!==b.dataset.scene && a.dataset.pose!==b.dataset.pose);
  }
  function penalty(t:T,prior:T[]){
    let cost=0;
    for(let i=0;i<Math.min(4,prior.length);i++){
      const a=t.dataset,b=prior[i].dataset;
      if(a.scene===b.scene)cost+=60/(i+1);
      if(a.pose===b.pose)cost+=35/(i+1);
      if(categories.get(t)===categories.get(prior[i]))cost+=20/(i+1);
      if(a.subject===b.subject)cost+=8/(i+1);
    }
    return cost;
  }
  function best(pool:T[],score:(t:T)=>number){
    let choice=pool[0],low=Infinity;
    for(const t of pool){
      const value=score(t)+Math.random()*24;
      if(value<low){choice=t;low=value;}
    }
    return choice;
  }
  function film(){
    const count=played.length%films.length;
    const thisPass=played.slice(0,count);
    const available=films.filter(t=>{
      if(!played.length)return t.dataset.movie!==previousMovie;
      if(count)return !thisPass.includes(t);
      // The lower strip plays twice at the seam of an odd clip count.
      // Change both the last scene and the previous round’s opening clip.
      return t!==played[films.length-1] && t.dataset.scene!==played[0].dataset.scene;
    });
    const choice=best(available,t=>{
      const index=played.indexOf(t);
      const same=available.filter(x=>x.dataset.scene===t.dataset.scene).length;
      // Give crowded shoots room to spread out before the end of a round.
      return (index>=0 && index<6?10000:0)+(t.dataset.scene===played[0]?.dataset.scene?1000:0)
        +penalty(t,played)-same*22;
    });
    played.unshift(choice);
    if(played.length===2*films.length)played.length=films.length;
    return choice;
  }
  function photo(left:T|undefined,right:T|undefined,exclude:T[]=[]){
    techDue+=techShare;
    const options=photos.filter(t=>fits(t,left)&&fits(t,right)&&!exclude.includes(t));
    const choice=best(options,t=>{
      const age=recent.indexOf(t);
      const tech=t.dataset.field==='tech';
      return (uses.get(t)??0)*300+(age>=0?10000:0)+penalty(t,recent)
        +(tech===(techDue>=1)?0:85);
    });
    if(choice.dataset.field==='tech')techDue--;
    uses.set(choice,(uses.get(choice)??0)+1);
    recent.unshift(choice);
    recent.length=Math.min(16,recent.length);
    return choice;
  }
  return {
    next(last?:T){
      const clip=film();
      const result:T[]=[];
      if(last){
        gap+=photos.length/(2*films.length);
        const n=Math.max(1,Math.floor(gap));
        gap-=n;
        for(let i=0;i<n;i++)result.push(photo(result.at(-1)??last,i===n-1?clip:undefined));
      }
      recent.unshift(clip);
      return [...result,clip];
    },
    // Fill the trailing margin on startup or when dragging into the past.
    before(first:T,exclude:T[]){return photo(undefined,first,exclude);}
  };
}
