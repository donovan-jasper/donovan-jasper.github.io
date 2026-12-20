// Run after the Astro build so the check uses the actual links and media.
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {splitLibrary,stream} from '../src/scripts/galleryMix.ts';

const dist = new URL('../dist/', import.meta.url);
const html = readFileSync(new URL('index.html', dist), 'utf8');
function tiles(fragment) {
  return Array.from(fragment.matchAll(/<a\b[^>]*\bclass="ribbon-photo"[^>]*>/g), ([tag]) => {
    const attrs = Object.fromEntries(Array.from(tag.matchAll(/([\w-]+)="([^"]*)"/g), m => [m[1],m[2]]));
    const {href,'data-field':field,'data-subject':subject,'data-scene':scene,'data-movie':movie} = attrs;
    assert(href && field && subject && scene, 'Incomplete gallery tile: '+tag);
    for (const path of [href,movie].filter(Boolean)) {
      assert(statSync(new URL('.'+path,dist)).size>0, 'Empty media file: '+path);
    }
    return {href,dataset:{field,subject,scene,movie,pose:attrs['data-pose']}};
  });
}
const rows = Array.from(html.matchAll(/<div class="ribbon-group">([\s\S]*?)<\/div>/g), m=>tiles(m[1]));
assert.equal(rows.length,2);
const library=rows.flat();
assert(library.every(t=>['solo','partner','group'].includes(t.dataset.subject)), 'Unexpected subject label');
const films=library.filter(t=>t.dataset.movie);
assert.equal(new Set(library.map(t=>t.href)).size,library.length,'Duplicate photograph');
assert.equal(new Set(films.map(t=>t.dataset.movie)).size,films.length,'Duplicate clip');
assert(!html.includes('/AFT.webp'),'Retired Main Quad photo');
assert(!html.includes('IR-turn'),'Retired turn');

for(const id of ['ON','ADC','ABM','ADA','AA']){
  const tile=library.find(t=>t.href.endsWith('/'+id+'.webp'));
  assert(tile && !tile.dataset.movie,'Still-only choice missing: '+id);
}
assert(!html.includes('/AA-grin.mp4'));
const approved=['NJ','CG','GX','KF','KG','HH','HJ','HI','OJ','ACL','ACW','P','YH','ZJ','AEO','CW','AFH','GH','GG','AFE','DO','EN','ABP'].map(id=>'/images/selected/'+id+'-motion.mp4');
assert.deepEqual(films.map(t=>t.dataset.movie).sort(),approved.sort());
const galleries=JSON.parse(readFileSync(new URL('../src/data/galleries.json',import.meta.url),'utf8'));
// Check the rendered covers independently of the rotation's exclusion list.
const cropSources=new Map([
  ['/images/selected/server-aisle.webp','/images/selected/074.webp'],
  ['/images/selected/leap.webp','/images/selected/128.webp'],
  ['/images/selected/curtain.webp','/images/selected/AFN.webp'],
  ['/images/editorial/ballet-courtyard-1440.webp','/images/selected/004.webp'],
]);
const homeCovers=Array.from(html.matchAll(/<a class="gallery-tile"[^>]*>\s*<div[^>]*><picture><img src="([^"]+)"/g),m=>m[1]);
assert.equal(homeCovers.length,2,'Expected Tech and Arts covers');
const coverPaths=[...homeCovers,...galleries.arts.items.map(item=>item.image)];
const coverSources=new Set(coverPaths.map(path=>cropSources.get(path)??path));
assert.equal(coverSources.size,coverPaths.length,'Duplicate cover photo');
for(const tile of library)assert(!coverSources.has(tile.href),'Cover repeated in ribbon: '+tile.href);
for(const g of Object.values(galleries))for(const t of g.items||[]){
  if(t.movie)assert(approved.includes(t.movie),'Unapproved inline clip '+t.movie);
}
assert(library.length>=90);
let seed=125;
Math.random=()=>((seed=16807*seed%2147483647)/2147483647);
const openers=new Set();
for(let visit=0;visit<100;visit++){
  const lanes=splitLibrary(rows);
  assert.deepEqual(new Set(lanes.flat()),new Set(library));
  const sources=new Set(lanes[0].map(t=>t.dataset.scene));
  for(const t of lanes[1])assert(!sources.has(t.dataset.scene));
  const previous=approved[visit%approved.length];
  const orders=lanes.map((tiles,lane)=>{
    const picker=stream(tiles,previous);
    const clips=tiles.filter(t=>t.dataset.movie);
    const photos=tiles.filter(t=>!t.dataset.movie);
    const sequence=[],videos=[],still=[];
    assert.equal(clips.length,Math.floor((films.length+lane)/2));
    assert(photos.some(t=>t.dataset.field==='tech'));
    for(let i=0;i<clips.length*8;i++){
      const next=picker.next(sequence.at(-1));
      assert(next.at(-1).dataset.movie);
      if(i)assert([2,3].includes(next.length));
      for(const t of next){
        const last=sequence.at(-1);
        assert.notEqual(last?.dataset.scene,t.dataset.scene);
        assert.notEqual(last?.dataset.pose,t.dataset.pose);
        assert(!sequence.slice(-12).includes(t),'recent repeat');
        sequence.push(t);
        if(t.dataset.movie)videos.push(t);
        else still.push(t);
      }
    }
    assert.notEqual(videos[0].dataset.movie,previous);
    for(let i=0;i<videos.length;i+=clips.length){
      const pass=videos.slice(i,i+clips.length);
      assert.deepEqual(new Set(pass),new Set(clips));
      if(i)assert.notDeepEqual(pass,videos.slice(i-clips.length,i));
    }
    assert.deepEqual(new Set(still),new Set(photos));
    return videos;
  });
  const [upper,lower]=orders;
  let j=0;
  const order=lower.flatMap((t,i)=>(i+1)%Math.ceil(films.length/2)===0?[t]:[t,upper[j++]]);
  for(let i=0;i<order.length;i++){
    assert.notEqual(order[i],order[i-1]);
    assert.notEqual(order[i].dataset.scene,order[i-1]?.dataset.scene);
  }
  openers.add(order[0]);
}
assert(openers.size>1);
console.log('Checked continuous selection across 100 sessions and 800 passes of all '+films.length+' clips.');
