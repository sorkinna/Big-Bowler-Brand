import type { Scan } from "./photo-scores";

export const imageLimit = 2_000_000;
export const selectionLimit = 8;
export type CompletedBatch = { photos:string[]; scan:Scan };

export function groupPhotos(photos:string[]) {
  if(new Set(photos).size!==photos.length) throw Error("Duplicate photo.");
  if(photos.some(p=>p.length>imageLimit)) throw Error("Photo too large.");
  return photos.map(photo=>[photo]);
}

// Each request must return a readable observation for its own photo.
// One cache per mounted picker. Only retain whole successful groups whose
// images are still selected, since a response can contain several monitors.
export async function readPhotos(
  photos:string[], cache:CompletedBatch[],
  send:(images:string[])=>Promise<Scan>, progress:(done:number,total:number)=>void,
):Promise<Scan>{
  const done=cache.filter(batch=>batch.photos.every(p=>photos.includes(p)));
  const read=new Set(done.flatMap(b=>b.photos));
  const remaining=groupPhotos(photos.filter(p=>!read.has(p)));
  const total=done.length+remaining.length;
  for(const group of remaining){
    progress(done.length,total);
    const scan=await send(group.map(url=>url.slice(url.indexOf(",")+1)));
    const batch={photos:group,scan};
    cache.push(batch);
    done.push(batch);
  }
  const usage=done.reduce((sum,{scan})=>({
    input_tokens:sum.input_tokens+(scan.usage?.input_tokens??0),
    output_tokens:sum.output_tokens+(scan.usage?.output_tokens??0),
  }),{input_tokens:0,output_tokens:0});
  return {
    monitors:done.flatMap(b=>b.scan.monitors),
    aliases:done.at(-1)!.scan.aliases,
    usage:done.every(b=>b.scan.usage)?usage:null,
  };
}
