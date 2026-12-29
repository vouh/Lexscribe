"use client";
import { useRef, useState } from "react";
import { SegmentEditor } from "@/features/editor/segment-editor";
import { MediaPlayer, type PlayerHandle } from "@/features/editor/media-player";
import type { Media, Segment, SegmentPatch, TranscriptType } from "@/lib/api/worker-types";
import { Button } from "@/components/ui/primitives";

export function practicalSegment(text:string,index:number,start:number,end:number):Segment {
  return {id:crypto.randomUUID(),segment_index:index,start_ms:start,end_ms:end,speaker_id:'A',text,segment_type:'dialogue',action_category:null,dialogue_role:null,source:'manual',timing_estimated:false,confidence:null,review_status:'pending',flagged:false,critical:false,flag_note:null,version:1};
}
/** Uses the production editor controls, saving exclusively to the assessment attempt. */
export function PracticalWorkspace({media,format,initial,onChange,disabled}:{media:Media;format:string|null;initial:Segment[];onChange:(segments:Segment[])=>void;disabled:boolean}) {
  const segments=initial; const [time,setTime]=useState(0);
  const player=useRef<PlayerHandle>(null);
  const speakers=['A','B','C','D'].map(label=>({id:label,label,display_name:`Speaker ${label}`}));
  function change(next:Segment[]){onChange(next);}
  async function save(id:string,patch:SegmentPatch){const old=segments.find(s=>s.id===id);if(!old)throw new Error('Segment not found');const {verified,...fields}=patch;const next={...old,...fields,version:old.version+1,...(verified!==undefined?{review_status:verified?'verified' as const:'pending' as const}:{})};change(segments.map(s=>s.id===id?next:s));return next;}
  return <div className="space-y-3"><MediaPlayer ref={player} media={media} onTime={setTime}/><div className="flex justify-end"><Button variant="secondary" disabled={disabled} onClick={()=>{const start=player.current?.currentMs()??time;change([...segments,practicalSegment('',segments.length,start,Math.max(start+1,(media.duration_seconds??0)*1000))]);}}>Add segment</Button></div>{segments.map(s=><SegmentEditor key={s.id} segment={s} speakers={speakers} editable={!disabled} playing={time>=s.start_ms&&time<s.end_ms} threshold={0.85} transcriptType={(format??'texas_ufm') as TranscriptType} media={media} onSeek={ms=>player.current?.seek(ms)} onPauseMain={()=>player.current?.pause()} onFocusEditor={()=>undefined} save={save} onSaved={()=>undefined} onSaveState={()=>undefined} onDelete={id=>change(segments.filter(item=>item.id!==id))}/>)}</div>;
}
