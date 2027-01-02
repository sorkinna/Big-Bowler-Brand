import "server-only";
import type { NextRequest } from "next/server";
import { createAuth } from "./auth.server";
import { createBbbServiceClient } from "./supabase.server";
import { cleanImages, extractOpenAI, VisionError } from "./vision.server";
import type { NightSnapshot } from "./competition.server";

const attempts=new Map<string,number[]>();
function allowed(id:string){
  const cutoff=Date.now()-600000;
  const times=(attempts.get(id)??[]).filter(t=>t>cutoff);
  if(times.length>=12) return false;
  attempts.set(id,[...times,Date.now()]);
  return true;
}

export async function photoRequest(request:NextRequest, night:string, body:unknown, remember:boolean){
  const auth=createAuth(request);
  const fail=(error:string,status=400)=>auth.reply({error},status);
  try {
    if(process.env.BBB_HISTORY_PROVIDER!=="supabase") return fail("Competition unavailable.",503);
    const member=await auth.authorize("member");
    if(member instanceof Response) return member;
    const actor=member.userId;
    const db=createBbbServiceClient();
    const {data,error}=await db.rpc("load_competition",{actor,night});
    if(error||data?.state!=="in_progress") return fail("An active night is required.",403);
    const roster=(data as NightSnapshot).participants;
    if(!body||typeof body!=="object") return fail("Invalid request.");
    if(remember){
      if(Object.keys(body).length!==2||!("label" in body)||!("player" in body)||
        typeof body.label!=="string"||!/^[a-z0-9]{1,80}$/.test(body.label)||
        !roster.some(p=>p.playerId===body.player)) return fail("Check the alias and player.");
      const saved=await db.rpc("confirm_scoreboard_alias",{actor,night,label:body.label,player:body.player});
      if(saved.error||!saved.data) return fail("Alias unavailable or already assigned.",409);
      return auth.reply({result:true});
    }
    if(!process.env.OPENAI_API_KEY?.trim()) return fail("Photo service is not configured. Enter scores manually.",503);
    if(!("images" in body)||Object.keys(body).length!==1) return fail("Select photos.");
    if(!allowed(actor)) return fail("Photo limit reached. Try again in ten minutes.",429);
    let images;
    try {images=await cleanImages(body.images);}
    catch {return fail("Check image format, dimensions and duplicate photos.");}
    const aliases=await db.rpc("roster_aliases",{actor,night});
    if(aliases.error) return fail("Scoreboard aliases unavailable. Check migration 005.",503);
    const scan=await extractOpenAI(images,roster.map(p=>p.displayName));
    return auth.reply({result:{...scan,aliases:aliases.data}});
  }catch(e){
    return fail(e instanceof VisionError?e.message:e instanceof Error && e.name==="TimeoutError"?
      "Extraction timed out. Retry this photo.":"Could not read results. Retry or enter manually.",502);
  }
}
