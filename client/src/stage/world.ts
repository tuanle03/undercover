/* The world: a layered diorama built around the circle of players.
   Data and art ported verbatim from the approved prototype (proto-v7).
   The table is gone — the centre is a flat social surface that cannot
   occlude a character, and weather is one lighting model the whole scene
   answers to. */
import type { Place, WeatherTheme } from '../../../shared/types'
import { SEAT_POSE, type PoseKey } from './rig'
import { bird, chime, clack, fire, pop } from './sound'

export type PlaceDef = {
  label: string; out: boolean; forceWx?: string
  sky: [string, string]
  far?: () => string; farH: number
  mid?: () => string; midH: number
  ground: [string, string]; tex: string; horizon: number
  surface: string; seat: string
  set?: Array<[string, number, string, number, string?]>
  fore?: Array<[string, number, number]>
  life?: string[]
}
export type WeatherDef = {
  label: string; key: string; kx: string; ky: string; ki: number
  fill: string; fi: number
  sh: { dx: number; dy: number; blur: number; a: number; len: number }
  fog: string; fogi: number; grade: string; blend: string
  sat: number; con: number; wind: number
  stars?: boolean; parts?: string; heavy?: boolean; wet?: boolean
  accum?: boolean; lightning?: boolean; clouds?: number
}

const SIL: Record<string, (...a: Array<string | boolean>) => string> ={
 palms:(c1,c2)=>`<svg viewBox="0 0 1200 300" preserveAspectRatio="none" style="width:100%;height:100%">
   <g fill="${c2}"><path d="M0 300 L0 210 Q80 190 150 214 L150 300z"/><path d="M1050 300 L1050 200 Q1130 182 1200 206 L1200 300z"/></g>
   <g fill="${c1}"><ellipse cx="140" cy="238" rx="180" ry="26"/><ellipse cx="1080" cy="248" rx="200" ry="24"/></g></svg>`,
 sea:(a,b,c)=>`<svg viewBox="0 0 1200 320" preserveAspectRatio="none" style="width:100%;height:100%">
   <rect y="0" width="1200" height="120" fill="${a}"/><rect y="118" width="1200" height="202" fill="${b}"/>
   <g fill="${c}" opacity=".55"><path d="M0 150 q60 10 120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 v10 H0z"/>
   <path d="M0 186 q60 12 120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 v10 H0z" opacity=".7"/>
   <path d="M0 226 q60 12 120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 t120 0 v12 H0z" opacity=".5"/></g></svg>`,
 hills:(a,b)=>`<svg viewBox="0 0 1200 260" preserveAspectRatio="none" style="width:100%;height:100%">
   <path d="M0 260 V150 Q160 80 330 138 T650 120 T980 150 T1200 118 V260z" fill="${b}"/>
   <path d="M0 260 V196 Q200 140 420 190 T820 176 T1200 200 V260z" fill="${a}"/></svg>`,
 ridge:(a,b,snow)=>`<svg viewBox="0 0 1200 320" preserveAspectRatio="none" style="width:100%;height:100%">
   <path d="M0 320 L0 190 L170 60 L300 170 L430 90 L560 200 L700 110 L860 210 L1010 120 L1200 230 V320z" fill="${b}"/>
   ${snow?`<path d="M170 60 L124 105 L152 100 L176 118 L204 96 L232 106z M430 90 L392 128 L418 122 L440 138 L466 118z M1010 120 L972 156 L996 150 L1018 164 L1044 146z" fill="rgba(245,250,255,.9)"/>`:''}
   <path d="M0 320 L0 250 L220 170 L420 246 L640 186 L880 258 L1080 200 L1200 262 V320z" fill="${a}"/></svg>`,
 trees:(a,b)=>`<svg viewBox="0 0 1200 300" preserveAspectRatio="none" style="width:100%;height:100%">
   <g fill="${b}">${Array.from({length:22},(_,i)=>{const x=i*56+10,h=120+((i*37)%90);return `<path d="M${x} 300 L${x+26} ${300-h} L${x+52} 300z"/>`}).join('')}</g>
   <g fill="${a}">${Array.from({length:16},(_,i)=>{const x=i*78+30,h=150+((i*53)%110);return `<path d="M${x} 300 L${x+32} ${300-h} L${x+64} 300z"/>`}).join('')}</g></svg>`,
 dunes:(a,b)=>`<svg viewBox="0 0 1200 260" preserveAspectRatio="none" style="width:100%;height:100%">
   <path d="M0 260 V170 Q220 96 460 160 T900 140 T1200 172 V260z" fill="${b}"/>
   <path d="M0 260 V214 Q260 158 520 206 T980 190 T1200 220 V260z" fill="${a}"/></svg>`,
 city:(a,b)=>`<svg viewBox="0 0 1200 300" preserveAspectRatio="none" style="width:100%;height:100%">
   <g fill="${b}">${Array.from({length:18},(_,i)=>{const w=40+((i*29)%46),h=90+((i*67)%150),x=i*68;return `<rect x="${x}" y="${300-h}" width="${w}" height="${h}"/>`}).join('')}</g>
   <g fill="${a}">${Array.from({length:12},(_,i)=>{const w=54+((i*41)%50),h=60+((i*83)%110),x=i*104+20;return `<rect x="${x}" y="${300-h}" width="${w}" height="${h}"/>`}).join('')}</g>
   <g fill="rgba(255,214,140,.75)">${Array.from({length:90},(_,i)=>`<rect x="${(i*97)%1180+6}" y="${160+((i*53)%120)}" width="4" height="5"/>`).join('')}</g></svg>`,
 lake:(a,b)=>`<svg viewBox="0 0 1200 300" preserveAspectRatio="none" style="width:100%;height:100%">
   <rect width="1200" height="300" fill="${a}"/>
   <g fill="${b}" opacity=".5">${Array.from({length:14},(_,i)=>`<rect x="${(i*151)%1100}" y="${40+i*17}" width="${90+((i*63)%180)}" height="4" rx="2"/>`).join('')}</g></svg>`,
 room:(a,b)=>`<svg viewBox="0 0 1200 300" preserveAspectRatio="none" style="width:100%;height:100%"><rect width="1200" height="300" fill="${a}"/>
   <rect x="80" y="40" width="220" height="180" rx="6" fill="${b}"/><rect x="880" y="60" width="200" height="150" rx="6" fill="${b}"/></svg>`,
};

const PROP: Record<string,(w?:number)=>string> ={
 palm:(w?:number)=>`<svg viewBox="0 0 120 200"><path d="M62 200 C56 140 52 96 58 56" stroke="#6B4A32" stroke-width="9" fill="none" stroke-linecap="round"/>
   <path d="M60 60 q-8 -8 -18 -10" stroke="#5A3E28" stroke-width="4" fill="none"/>
   <g fill="#2E7D52"><path d="M58 54 C32 38 14 44 4 58 C24 52 42 58 58 66z"/><path d="M58 54 C84 38 102 44 112 58 C92 52 74 58 58 66z"/>
   <path d="M58 52 C46 26 28 14 12 12 C30 24 44 40 56 62z"/><path d="M58 52 C70 26 88 14 104 12 C86 24 72 40 60 62z"/>
   <path d="M58 50 C58 24 62 8 70 0 C66 20 64 36 62 58z"/></g>
   <circle cx="52" cy="66" r="5" fill="#B98A3A"/><circle cx="66" cy="70" r="5" fill="#A87C33"/><circle cx="59" cy="76" r="4.6" fill="#C4933F"/></svg>`,
 parasol:(w?:number)=>`<svg viewBox="0 0 140 190"><path d="M70 188 V56" stroke="#C9B08A" stroke-width="6" stroke-linecap="round"/>
   <path d="M4 58 C4 16 136 16 136 58 Z" fill="#FF8A5B"/>
   <path d="M70 18 V58 M36 22 C30 34 28 48 30 58 M104 22 C110 34 112 48 110 58" stroke="#F7ECD8" stroke-width="7" fill="none"/>
   <ellipse cx="70" cy="58" rx="66" ry="7" fill="rgba(0,0,0,.12)"/></svg>`,
 towel:(w?:number)=>`<svg viewBox="0 0 120 40"><rect x="4" y="8" width="112" height="26" rx="6" fill="#FF9EC4"/><rect x="4" y="8" width="112" height="9" rx="4" fill="#FFD3E4"/></svg>`,
 ball:(w?:number)=>`<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="26" fill="#F7ECD8"/>
   <path d="M30 4 a26 26 0 0 1 0 52 a34 34 0 0 0 0-52z" fill="#FF6B6B"/><path d="M30 4 a26 26 0 0 0 0 52 a34 34 0 0 1 0-52z" fill="#4DB8E8"/>
   <circle cx="30" cy="30" r="26" fill="none" stroke="rgba(0,0,0,.14)" stroke-width="2"/><circle cx="22" cy="20" r="6" fill="rgba(255,255,255,.5)"/></svg>`,
 cooler:(w?:number)=>`<svg viewBox="0 0 90 66"><rect x="4" y="20" width="82" height="44" rx="7" fill="#4DA6D6"/><rect x="0" y="10" width="90" height="16" rx="6" fill="#EDF6FB"/>
   <rect x="36" y="2" width="18" height="10" rx="4" fill="#2E6E8E"/><rect x="12" y="34" width="20" height="14" rx="3" fill="rgba(255,255,255,.28)"/></svg>`,
 shells:(w?:number)=>`<svg viewBox="0 0 90 30"><path d="M14 26 q-10 -18 8 -22 q18 4 8 22z" fill="#F7E3D0"/><path d="M14 6 v20 M8 10 l6 14 M20 10 l-6 14" stroke="rgba(0,0,0,.14)" stroke-width="1.4"/>
   <path d="M50 27 q-8 -14 6 -17 q14 3 6 17z" fill="#FFD9DD"/><ellipse cx="76" cy="24" rx="9" ry="5" fill="#EFDCC4"/></svg>`,
 flag:(w?:number)=>`<svg viewBox="0 0 70 150"><path d="M12 150 V6" stroke="#C9B08A" stroke-width="5" stroke-linecap="round"/>
   <path d="M14 10 q26 8 52 2 q-24 12 0 26 q-30 6 -52 -2z" fill="#FF6B6B"><animate attributeName="d" dur="2.6s" repeatCount="indefinite"
    values="M14 10 q26 8 52 2 q-24 12 0 26 q-30 6 -52 -2z;M14 10 q26 -4 52 4 q-26 10 0 24 q-28 10 -52 0z;M14 10 q26 8 52 2 q-24 12 0 26 q-30 6 -52 -2z"/></path></svg>`,
 firepit:(w?:number)=>`<svg viewBox="0 0 140 90"><ellipse cx="70" cy="70" rx="60" ry="18" fill="#4A3B2C"/>
   <g fill="#6B6660"><ellipse cx="18" cy="68" rx="14" ry="8"/><ellipse cx="52" cy="76" rx="15" ry="8"/><ellipse cx="90" cy="76" rx="15" ry="8"/><ellipse cx="122" cy="68" rx="14" ry="8"/></g>
   <g fill="#6B4A32"><rect x="34" y="52" width="72" height="9" rx="4" transform="rotate(-8 70 56)"/><rect x="34" y="58" width="72" height="9" rx="4" transform="rotate(9 70 62)"/></g>
   <g class="fl"><path d="M70 58 q-14 -12 -6 -26 q4 8 9 5 q-4 -13 8 -19 q-3 14 8 20 q7 10 -2 20z" fill="#FFB454">
     <animate attributeName="opacity" values="1;.72;1;.85;1" dur="1.05s" repeatCount="indefinite"/>
     <animateTransform attributeName="transform" type="scale" values="1 1;1.05 .93;1 1" additive="sum" dur=".7s" repeatCount="indefinite"/></path>
   <path d="M70 58 q-8 -8 -3 -16 q2 5 5 3 q-2 -8 5 -12 q-2 9 4 13 q5 6 -1 12z" fill="#FFE08A">
     <animate attributeName="opacity" values="1;.6;1" dur=".62s" repeatCount="indefinite"/></path></g></svg>`,
 lantern:(w?:number)=>`<svg viewBox="0 0 50 90"><path d="M25 0 V16" stroke="#3A2B22" stroke-width="3"/>
   <path d="M10 22 h30 l-4 40 h-22z" fill="#FFC46E" opacity=".92"/><path d="M8 18 h34 v6 h-34z" fill="#3A2B22"/><path d="M12 62 h26 v6 h-26z" fill="#3A2B22"/>
   <ellipse cx="25" cy="44" rx="9" ry="14" fill="#FFF0C0" opacity=".7"/></svg>`,
 crate:(w?:number)=>`<svg viewBox="0 0 110 70"><rect x="4" y="16" width="102" height="48" rx="5" fill="#8A6642"/>
   <rect x="4" y="16" width="102" height="10" rx="4" fill="#A87F52"/><path d="M4 40 h102 M38 16 v48 M72 16 v48" stroke="rgba(0,0,0,.2)" stroke-width="3"/></svg>`,
 basket:(w?:number)=>`<svg viewBox="0 0 100 70"><path d="M10 24 h80 l-8 40 h-64z" fill="#C89A5E"/><path d="M10 24 h80 l-2 8 h-76z" fill="#A87C43"/>
   <path d="M28 24 q22 -26 44 0" stroke="#A87C43" stroke-width="6" fill="none"/>
   <path d="M18 34 h64 M20 46 h60" stroke="rgba(0,0,0,.14)" stroke-width="3"/></svg>`,
 stump:(w?:number)=>`<svg viewBox="0 0 120 70"><ellipse cx="60" cy="52" rx="52" ry="16" fill="#5A3F28"/><ellipse cx="60" cy="44" rx="52" ry="17" fill="#8A6642"/>
   <ellipse cx="60" cy="44" rx="38" ry="12" fill="#A6804F"/><ellipse cx="60" cy="44" rx="22" ry="7" fill="#8A6642"/><ellipse cx="60" cy="44" rx="9" ry="3" fill="#A6804F"/></svg>`,
 tent:(w?:number)=>`<svg viewBox="0 0 180 120"><path d="M90 8 L168 112 H12 Z" fill="#C2703A"/><path d="M90 8 L130 112 H50 Z" fill="#8A4A24"/>
   <path d="M90 28 L112 112 H68 Z" fill="#2A1F18"/><path d="M90 8 L168 112 M90 8 L12 112" stroke="#5A3419" stroke-width="4"/>
   <path d="M90 4 v-10" stroke="#5A3419" stroke-width="3"/></svg>`,
 pine:(w?:number)=>`<svg viewBox="0 0 90 180"><path d="M45 180 V128" stroke="#4A3320" stroke-width="9"/>
   <path d="M45 4 L74 60 H16Z" fill="#2E6B45"/><path d="M45 36 L82 100 H8Z" fill="#356F4C"/><path d="M45 74 L88 144 H2Z" fill="#2A5E3E"/></svg>`,
 oak:(w?:number)=>`<svg viewBox="0 0 200 200"><path d="M100 200 V120" stroke="#5A3F28" stroke-width="16" stroke-linecap="round"/>
   <path d="M100 140 L60 106 M100 150 L142 112" stroke="#5A3F28" stroke-width="9" stroke-linecap="round"/>
   <g fill="#3E7A46"><circle cx="100" cy="70" r="56"/><circle cx="52" cy="98" r="38"/><circle cx="150" cy="96" r="40"/></g>
   <g fill="#4E9455" opacity=".8"><circle cx="86" cy="52" r="30"/><circle cx="132" cy="72" r="26"/></g></svg>`,
 bush:(w?:number)=>`<svg viewBox="0 0 120 70"><g fill="#3E7A46"><circle cx="34" cy="42" r="26"/><circle cx="70" cy="34" r="30"/><circle cx="100" cy="46" r="22"/></g>
   <g fill="#4E9455" opacity=".7"><circle cx="56" cy="30" r="16"/><circle cx="88" cy="38" r="12"/></g></svg>`,
 grass:(w?:number)=>`<svg viewBox="0 0 140 60"><g stroke="#4E8A47" stroke-width="4" stroke-linecap="round" fill="none">
   <path d="M14 60 q-6 -26 2 -40"/><path d="M32 60 q4 -30 14 -42"/><path d="M52 60 q-4 -24 4 -36"/><path d="M74 60 q8 -28 18 -38"/>
   <path d="M96 60 q-4 -26 6 -38"/><path d="M118 60 q6 -22 14 -32"/></g></svg>`,
 flowers:(w?:number)=>`<svg viewBox="0 0 120 60"><g stroke="#4E9E63" stroke-width="3" fill="none"><path d="M16 60 V32M40 60 V24M66 60 V34M92 60 V26M112 60 V36"/></g>
   <g><circle cx="16" cy="28" r="7" fill="#FF9EC4"/><circle cx="40" cy="20" r="7" fill="#F5D76E"/><circle cx="66" cy="30" r="7" fill="#B48CFF"/>
   <circle cx="92" cy="22" r="7" fill="#FF8A5B"/><circle cx="112" cy="32" r="6" fill="#FFF3DC"/>
   <circle cx="16" cy="28" r="2.6" fill="#fff"/><circle cx="40" cy="20" r="2.6" fill="#fff"/><circle cx="66" cy="30" r="2.6" fill="#fff"/></g></svg>`,
 rock:(w?:number)=>`<svg viewBox="0 0 120 60"><path d="M6 58 L22 18 L58 6 L92 22 L114 58Z" fill="#7A7E8C"/><path d="M22 18 L54 34 L92 22" stroke="rgba(0,0,0,.22)" stroke-width="4" fill="none"/>
   <path d="M6 58 L40 44 L74 56" stroke="rgba(255,255,255,.14)" stroke-width="3" fill="none"/></svg>`,
 cactus:(w?:number)=>`<svg viewBox="0 0 90 150"><path d="M36 150 V44 a9 9 0 0 1 18 0 V150z" fill="#4E8A55"/>
   <path d="M36 96 H20 a9 9 0 0 1 0-18 h16" fill="#4E8A55"/><path d="M54 84 h16 a9 9 0 0 0 0-18 H54" fill="#43794A"/>
   <g stroke="#2F5C36" stroke-width="2"><path d="M45 60 v70M28 88 h8M62 74 h8"/></g></svg>`,
 rug:(w?:number)=>`<svg viewBox="0 0 200 60"><rect x="4" y="6" width="192" height="48" rx="4" fill="#8A4A46"/>
   <rect x="14" y="14" width="172" height="32" rx="3" fill="#B8654F"/><path d="M30 14 v32M60 14 v32M90 14 v32M120 14 v32M150 14 v32M180 14 v32" stroke="rgba(255,240,220,.3)" stroke-width="4"/></svg>`,
 chairFold:(w?:number)=>`<svg viewBox="0 0 90 110"><path d="M18 108 L34 44 M72 108 L56 44" stroke="#3A4A5C" stroke-width="7" stroke-linecap="round"/>
   <rect x="22" y="36" width="46" height="40" rx="6" fill="#4A7A8C"/><rect x="22" y="24" width="46" height="18" rx="6" fill="#5A8FA3"/></svg>`,
 bird:()=>`<svg viewBox="0 0 40 20"><path d="M2 12 q9 -10 18 0 q9 -10 18 0" stroke="#2A2E3A" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`,
 gull:()=>`<svg viewBox="0 0 44 22"><path d="M2 14 q10 -12 20 -1 q10 -11 20 1" stroke="#F2EFE6" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`,
 butterfly:()=>`<svg viewBox="0 0 28 24"><g><ellipse cx="9" cy="11" rx="8" ry="6" fill="#FFB454" opacity=".95" transform="rotate(-18 9 11)"/>
   <ellipse cx="19" cy="11" rx="8" ry="6" fill="#FF9EC4" opacity=".95" transform="rotate(18 19 11)"/><rect x="13" y="6" width="2.4" height="13" rx="1.2" fill="#3A2B22"/></g></svg>`,
 leaf:()=>`<svg viewBox="0 0 22 18"><path d="M2 9 q9 -12 18 -6 q-2 12 -18 6z" fill="#C2703A"/><path d="M3 9 q9 -3 16 -5" stroke="rgba(0,0,0,.2)" stroke-width="1.4" fill="none"/></svg>`,
 cloud:(o=.9 as any)=>`<svg viewBox="0 0 220 80"><g fill="rgba(255,255,255,${o})"><ellipse cx="60" cy="52" rx="52" ry="24"/><ellipse cx="108" cy="40" rx="46" ry="30"/><ellipse cx="158" cy="54" rx="44" ry="22"/></g></svg>`,
 stringlights:(w?:number)=>`<svg viewBox="0 0 400 60"><path d="M0 8 Q100 46 200 16 T400 10" stroke="#2A2118" stroke-width="2.4" fill="none"/>
   ${[40,90,140,190,240,290,340].map((x,i)=>`<g><line x1="${x}" y1="${18+((i%2)*6)}" x2="${x}" y2="${26+((i%2)*6)}" stroke="#2A2118" stroke-width="1.6"/>
   <circle cx="${x}" cy="${32+((i%2)*6)}" r="6" fill="${['#FFB454','#FF8A5B','#F5D76E','#FF9EC4','#8FD06F','#6EC1FF','#FFD3A0'][i]}"/></g>`).join('')}</svg>`,
 bunting:(w?:number)=>`<svg viewBox="0 0 400 50"><path d="M0 6 Q100 40 200 14 T400 8" stroke="#C9B08A" stroke-width="2.4" fill="none"/>
   ${Array.from({length:11},(_,i)=>{const x=i*36+12,y=12+Math.sin(i)*7;return `<path d="M${x} ${y} l16 0 l-8 20z" fill="${['#FF8A5B','#F5D76E','#8FD06F','#6EC1FF','#FF9EC4'][i%5]}"/>`}).join('')}</svg>`,
 deck:(w?:number)=>`<svg viewBox="0 0 300 80"><rect width="300" height="80" fill="#8A6642"/>
   ${Array.from({length:10},(_,i)=>`<rect x="${i*30}" y="0" width="26" height="80" fill="${i%2?'#7A5836':'#96714B'}"/>`).join('')}</svg>`,
 railing:(w?:number)=>`<svg viewBox="0 0 400 90"><g stroke="#4A5060" stroke-width="6" fill="none"><path d="M0 14 H400M0 44 H400"/>
   ${Array.from({length:9},(_,i)=>`<path d="M${i*50+14} 14 V88"/>`).join('')}</g></svg>`,
};

export const ENV: Record<string, PlaceDef> ={
 beach:{label:'Tropical beach',out:true,
  sky:['#7FC8F0','#CFEAFF'],far:()=>SIL.sea('#2E86A8','#1E6B8C','#BFEAF6'),farH:.30,
  mid:()=>SIL.palms('rgba(20,60,50,.22)','rgba(20,60,50,.3)'),midH:.16,
  ground:['#F0D9A8','#D8B87E'],tex:'sand',horizon:.52,surface:'mat',seat:'towel',
  set:[['palm',2,'g',16,'sway'],['palm',86,'g',14,'sway'],['parasol',72,'g',13,'tap'],['cooler',20,'g',8,'tap'],['shells',44,'g',7,'tap'],['ball',62,'g',5,'tap']],
  fore:[['grass',-2,10],['shells',88,6]],
  life:['gulls','clouds','waves','ballroll']},
 sunsetBeach:{label:'Sunset beach',out:true,forceWx:'sunset',
  sky:['#FF8A5B','#FFD9A0'],far:()=>SIL.sea('#C25A5A','#7A3A5C','#FFC9A0'),farH:.30,
  mid:()=>SIL.palms('rgba(40,20,40,.4)','rgba(40,20,40,.5)'),midH:.16,
  ground:['#E0B888','#B98A62'],tex:'sand',horizon:.52,surface:'mat',seat:'towel',
  set:[['palm',4,'g',15,'sway'],['parasol',78,'g',12,'tap'],['lantern',24,'h',6,'tap'],['shells',48,'g',6,'tap']],
  fore:[['grass',-2,11]],life:['gulls','waves','lanternglow']},
 meadow:{label:'Open meadow',out:true,
  sky:['#7FB6E8','#CFE6F5'],far:()=>SIL.hills('#6FA05A','#87B86E'),farH:.26,
  mid:()=>SIL.trees('rgba(40,80,50,.3)','rgba(40,80,50,.22)'),midH:.14,
  ground:['#7FB25E','#5C8C46'],tex:'grass',horizon:.5,surface:'blanket',seat:'cushion',
  set:[['oak',6,'g',20,'sway'],['flowers',26,'g',10,'tap'],['flowers',76,'g',9,'tap'],['basket',60,'g',8,'tap'],['bush',88,'g',11]],
  fore:[['grass',-4,14],['flowers',82,10],['grass',70,12]],
  life:['butterflies','clouds','birds','pollen']},
 flowerField:{label:'Flower field',out:true,
  sky:['#89C4EE','#E4F0F8'],far:()=>SIL.hills('#87A85E','#A6C077'),farH:.24,
  mid:()=>SIL.trees('rgba(60,90,50,.24)','rgba(60,90,50,.18)'),midH:.12,
  ground:['#9CBE6A','#7FA352'],tex:'flowers',horizon:.5,surface:'blanket',seat:'cushion',
  set:[['flowers',10,'g',12,'tap'],['flowers',34,'g',11,'tap'],['flowers',66,'g',12,'tap'],['flowers',90,'g',10,'tap'],['basket',52,'g',7,'tap']],
  fore:[['flowers',-2,16],['flowers',78,15],['grass',40,12]],
  life:['butterflies','clouds','pollen','birds']},
 forest:{label:'Forest clearing',out:true,
  sky:['#8FC0D8','#CFE4EE'],far:()=>SIL.trees('rgba(24,52,36,.9)','rgba(18,42,30,.95)'),farH:.4,
  mid:()=>SIL.trees('rgba(30,64,44,.85)','rgba(24,54,38,.9)'),midH:.3,
  ground:['#5C7A4A','#3E5A34'],tex:'moss',horizon:.46,surface:'stump',seat:'log',
  set:[['pine',2,'g',15,'sway'],['pine',88,'g',17,'sway'],['bush',20,'g',12],['rock',72,'g',10,'tap'],['bush',62,'g',10]],
  fore:[['grass',-4,14],['bush',80,16],['grass',34,11]],
  life:['leaves','birds','shafts','fireflies']},
 autumn:{label:'Autumn forest',out:true,
  sky:['#E8B87A','#F5DCC0'],far:()=>SIL.trees('rgba(120,60,30,.85)','rgba(90,44,24,.9)'),farH:.4,
  mid:()=>SIL.trees('rgba(150,86,40,.8)','rgba(120,64,30,.85)'),midH:.28,
  ground:['#B8823E','#8A5E2E'],tex:'leaves',horizon:.46,surface:'blanket',seat:'log',
  set:[['oak',4,'g',22,'sway'],['stump',76,'g',11,'tap'],['bush',26,'g',11],['rock',64,'g',9,'tap']],
  fore:[['grass',-4,13],['bush',84,15]],
  life:['leaves','birds','shafts']},
 campsite:{label:'Campsite',out:true,
  sky:['#3E5A82','#7FA3C4'],far:()=>SIL.ridge('#3A5068','#2A3C52'),farH:.3,
  mid:()=>SIL.trees('rgba(28,50,40,.85)','rgba(22,42,34,.9)'),midH:.22,
  ground:['#6B6046','#4A4231'],tex:'dirt',horizon:.48,surface:'fire',seat:'log',
  set:[['tent',4,'g',22,'tap'],['pine',84,'g',16,'sway'],['crate',72,'g',9,'tap'],['lantern',24,'h',6,'tap'],['stringlights',30,'h',44,'sway']],
  fore:[['grass',-3,12],['rock',86,10]],
  life:['smoke','sparks','fireflies','stars']},
 lakeside:{label:'Lakeside',out:true,
  sky:['#8FC4E8','#D6EBF6'],far:()=>SIL.ridge('#5A7A8C','#43606E'),farH:.26,
  mid:()=>SIL.lake('#4E8CA8','#BFE4F0'),midH:.2,
  ground:['#8A9A6A','#6B7C4E'],tex:'grass',horizon:.54,surface:'deck',seat:'chair',
  set:[['pine',3,'g',15,'sway'],['pine',92,'g',13,'sway'],['chairFold',20,'g',9,'tap'],['cooler',74,'g',8,'tap'],['bush',60,'g',9]],
  fore:[['grass',-4,13],['grass',76,11]],
  life:['shimmer','birds','clouds','ripple']},
 mountain:{label:'Mountain viewpoint',out:true,
  sky:['#6FA8D8','#CFE4F2'],far:()=>SIL.ridge('#6B7E96','#4A5C76',true),farH:.42,
  mid:()=>SIL.ridge('rgba(70,90,110,.7)','rgba(50,68,88,.8)'),midH:.24,
  ground:['#8A8676','#63604F'],tex:'stone',horizon:.5,surface:'stone',seat:'stone',
  set:[['rock',6,'g',14,'tap'],['rock',84,'g',16,'tap'],['pine',22,'g',11,'sway'],['crate',68,'g',8,'tap']],
  fore:[['rock',-4,18],['rock',82,16]],
  life:['clouds','birds','wind']},
 desert:{label:'Desert camp',out:true,
  sky:['#E8A868','#F7D9A8'],far:()=>SIL.dunes('#D9A868','#C4884E'),farH:.28,
  mid:()=>SIL.dunes('rgba(180,120,70,.5)','rgba(160,100,60,.6)'),midH:.18,
  ground:['#E8C48A','#C99A62'],tex:'sand',horizon:.5,surface:'kilim',seat:'cushion',
  set:[['cactus',6,'g',11,'tap'],['cactus',90,'g',9,'tap'],['crate',72,'g',9,'tap'],['rock',26,'g',9,'tap'],['lantern',40,'h',6,'tap']],
  fore:[['rock',-3,14],['cactus',86,13]],
  life:['dust','clouds','heat']},
 rooftop:{label:'City rooftop',out:true,
  sky:['#3E5A82','#8FA8C4'],far:()=>SIL.city('#2A3550','#1E2740'),farH:.44,
  mid:()=>SIL.city('rgba(30,40,64,.9)','rgba(22,30,50,.95)'),midH:.24,
  ground:['#585C68','#3E424C'],tex:'concrete',horizon:.54,surface:'rug',seat:'cushion',
  set:[['railing',0,'g',100],['bush',10,'g',10],['crate',80,'g',9,'tap'],['stringlights',20,'h',60,'sway'],['lantern',66,'h',6,'tap']],
  fore:[['bush',-3,13]],
  life:['clouds','citylights','birds']},
 office:{label:'Detective office',out:false,
  sky:['#1A2C52','#0E1730'],far:()=>SIL.city('#141E38','#0E1628'),farH:.34,
  mid:()=>SIL.room('rgba(20,26,46,.96)','rgba(30,38,64,.9)'),midH:.6,
  ground:['#2A3048','#1E2234'],tex:'wood',horizon:.56,surface:'meeting',seat:'chair',
  set:[['crate',78,'g',9],['bush',8,'g',9],['lantern',34,'h',6,'tap']],
  fore:[],life:['dust']},
 living:{label:'Living room',out:false,
  sky:['#2A2436','#3C3450'],far:()=>SIL.room('rgba(44,38,60,.98)','rgba(60,52,80,.9)'),farH:.6,
  mid:()=>'',midH:0,
  ground:['#4A3D5C','#33293F'],tex:'carpet',horizon:.56,surface:'carpet',seat:'cushion',
  set:[['bush',6,'g',10],['crate',84,'g',9,'tap'],['lantern',30,'h',6,'tap'],['stringlights',40,'h',40,'sway']],
  fore:[],life:['dust']},
};

export const WX: Record<string, WeatherDef> ={
 sunny:{label:'☀️ Sunny',key:'#FFF6DC',kx:'70%',ky:'6%',ki:.34,fill:'#BFE0F5',fi:.2,
   sh:{dx:-14,dy:14,blur:9,a:.34,len:1},fog:'#CFE4F2',fogi:.05,grade:'rgba(255,240,200,.10)',blend:'soft-light',sat:1.06,con:1.02,wind:.35},
 partly:{label:'🌤️ Partly cloudy',key:'#FFF2D8',kx:'62%',ky:'8%',ki:.26,fill:'#C6D8E8',fi:.2,
   sh:{dx:-10,dy:13,blur:12,a:.26,len:1},fog:'#D2DFE8',fogi:.1,grade:'rgba(230,238,246,.06)',blend:'soft-light',sat:1,con:1,wind:.6,clouds:2},
 golden:{label:'🌇 Golden hour',key:'#FFC46E',kx:'86%',ky:'26%',ki:.34,fill:'#F5C9A0',fi:.18,
   sh:{dx:-40,dy:12,blur:14,a:.3,len:2.1},fog:'#F0C9A0',fogi:.07,grade:'rgba(255,180,90,.10)',blend:'soft-light',sat:1.12,con:1.02,wind:.3},
 sunset:{label:'🌅 Sunset',key:'#FF9A56',kx:'20%',ky:'34%',ki:.36,fill:'#C97ABF',fi:.18,
   sh:{dx:46,dy:10,blur:16,a:.32,len:2.4},fog:'#E8A08A',fogi:.1,grade:'rgba(255,120,70,.13)',blend:'soft-light',sat:1.14,con:1.03,wind:.3},
 night:{label:'🌙 Night',key:'#BFD4FF',kx:'30%',ky:'8%',ki:.14,fill:'#3A4E7A',fi:.28,
   sh:{dx:8,dy:8,blur:16,a:.4,len:1.2},fog:'#2A3450',fogi:.16,grade:'rgba(30,50,110,.30)',blend:'multiply',sat:.82,con:1.06,wind:.2,stars:true},
 rain:{label:'🌧️ Rain',key:'#C6D8E8',kx:'50%',ky:'4%',ki:.1,fill:'#7E93A8',fi:.26,
   sh:{dx:0,dy:8,blur:20,a:.2,len:.8},fog:'#8FA3B4',fogi:.3,grade:'rgba(60,90,130,.24)',blend:'multiply',sat:.78,con:.98,wind:.8,parts:'rain',wet:true},
 storm:{label:'⛈️ Thunderstorm',key:'#A8BCD6',kx:'50%',ky:'4%',ki:.07,fill:'#5A6E88',fi:.3,
   sh:{dx:6,dy:7,blur:24,a:.18,len:.7},fog:'#6E8098',fogi:.4,grade:'rgba(28,42,70,.4)',blend:'multiply',sat:.68,con:1.05,wind:1.5,parts:'rain',heavy:true,wet:true,lightning:true},
 snow:{label:'❄️ Snow',key:'#EAF4FF',kx:'54%',ky:'8%',ki:.2,fill:'#AFC6DC',fi:.3,
   sh:{dx:-6,dy:9,blur:18,a:.16,len:.9},fog:'#CBDCEA',fogi:.28,grade:'rgba(190,215,240,.18)',blend:'soft-light',sat:.86,con:.98,wind:.5,parts:'snow',accum:true},
 fog:{label:'🌫️ Fog',key:'#DCE6EC',kx:'50%',ky:'10%',ki:.14,fill:'#B4C2CC',fi:.3,
   sh:{dx:0,dy:8,blur:26,a:.12,len:.8},fog:'#C8D4DC',fogi:.62,grade:'rgba(200,212,220,.2)',blend:'soft-light',sat:.7,con:.94,wind:.25},
 windy:{label:'💨 Windy',key:'#FFF0D0',kx:'66%',ky:'8%',ki:.28,fill:'#C6DCEC',fi:.2,
   sh:{dx:-12,dy:12,blur:12,a:.28,len:1.1},fog:'#D6E4EE',fogi:.1,grade:'rgba(225,238,248,.08)',blend:'soft-light',sat:1.02,con:1,wind:1.8,parts:'leaf',clouds:3},
};

const SURFACES: Record<string,{label:string;art:()=>string;centre?:()=>string;glow?:boolean}> ={
 mat:{label:'Woven mat',art:()=>`<div class="surf" style="background:
   repeating-linear-gradient(38deg,#E8D2A0 0 9px,#D9BE86 9px 18px),radial-gradient(closest-side,#E8D2A0,#C9A96E)"></div>
   <div class="surf-fringe"></div>`},
 blanket:{label:'Picnic blanket',art:()=>`<div class="surf" style="background:
   repeating-linear-gradient(0deg,rgba(200,60,60,.85) 0 16px,transparent 16px 32px),
   repeating-linear-gradient(90deg,rgba(200,60,60,.85) 0 16px,rgba(245,235,215,.95) 16px 32px)"></div>
   <div class="surf-fringe"></div>`},
 kilim:{label:'Patterned rug',art:()=>`<div class="surf" style="background:
   repeating-linear-gradient(90deg,#B8654F 0 14px,#8A4A46 14px 22px,#D9A868 22px 30px,#6B4A32 30px 40px)"></div>
   <div class="surf-fringe"></div>`},
 rug:{label:'Outdoor rug',art:()=>`<div class="surf" style="background:
   repeating-conic-gradient(from 0deg,#4A6B7A 0 8deg,#3E5A68 8deg 16deg)"></div><div class="surf-fringe"></div>`},
 carpet:{label:'Carpet',art:()=>`<div class="surf" style="background:radial-gradient(closest-side,#7A6A96,#4A3D5C)"></div>`},
 deck:{label:'Wooden deck',art:()=>`<div class="surf" style="background:
   repeating-linear-gradient(90deg,#96714B 0 22px,#8A6642 22px 26px)"></div>`},
 stump:{label:'Stump slab',art:()=>`<div class="surf" style="background:
   radial-gradient(closest-side,#A6804F,#8A6642 62%,#6B4A32)"></div>
   <div class="surf" style="inset:14%;border:2px solid rgba(90,60,35,.4);background:none"></div>
   <div class="surf" style="inset:30%;border:2px solid rgba(90,60,35,.35);background:none"></div>`},
 stone:{label:'Stone circle',art:()=>`<div class="surf" style="background:radial-gradient(closest-side,#9A968A,#6E6A5E)"></div>
   <div class="surf" style="inset:8%;background:repeating-conic-gradient(from 10deg,rgba(0,0,0,.14) 0 10deg,transparent 10deg 22deg)"></div>`},
 fire:{label:'Campfire circle',art:()=>`<div class="surf" style="background:radial-gradient(closest-side,#6B5B42,#4A3F2E)"></div>`,
   centre:()=>`<div style="width:120px">${PROP.firepit()}</div>`,glow:true},
 meeting:{label:'Meeting carpet',art:()=>`<div class="surf" style="background:radial-gradient(closest-side,#2F3A52,#232B3E)"></div>
   <div class="surf" style="inset:12%;border:2px dashed rgba(255,196,110,.2);background:none"></div>`},
 evidence:{label:'Evidence mat',art:()=>`<div class="surf" style="background:radial-gradient(closest-side,#2E3A4E,#1F2838)"></div>`,
   centre:()=>`<div style="display:flex;gap:6px">${[0,1,2].map(i=>`<div style="width:26px;height:36px;border-radius:4px;background:#F2E7C9;
     box-shadow:0 3px 8px rgba(0,0,0,.5);transform:rotate(${(i-1)*7}deg)"></div>`).join('')}</div>`},
 open:{label:'Open ground',art:()=>``},
};

const SEATPROP: Record<string,(c:string)=>string> ={
 cushion:(c:string)=>`<svg viewBox="0 0 80 34"><ellipse cx="40" cy="20" rx="36" ry="13" fill="${c}"/><ellipse cx="40" cy="16" rx="36" ry="13" fill="${c}" opacity=".8"/>
   <ellipse cx="40" cy="15" rx="24" ry="7" fill="rgba(255,255,255,.14)"/></svg>`,
 log:(_c:string)=>`<svg viewBox="0 0 90 32"><rect x="2" y="8" width="86" height="20" rx="10" fill="#6B4A32"/>
   <ellipse cx="86" cy="18" rx="6" ry="10" fill="#A6804F"/><path d="M10 14 h60 M14 22 h56" stroke="rgba(0,0,0,.2)" stroke-width="2"/></svg>`,
 stone:(_c:string)=>`<svg viewBox="0 0 84 30"><path d="M6 28 L14 10 L44 4 L72 12 L78 28z" fill="#8A8676"/><path d="M14 10 L42 18 L72 12" stroke="rgba(0,0,0,.18)" stroke-width="3" fill="none"/></svg>`,
 towel:(c:string)=>`<svg viewBox="0 0 90 26"><rect x="3" y="4" width="84" height="18" rx="5" fill="${c}"/><rect x="3" y="4" width="84" height="7" rx="3" fill="rgba(255,255,255,.4)"/></svg>`,
 chair:(_c:string)=>`<svg viewBox="0 0 70 40"><rect x="8" y="14" width="54" height="12" rx="5" fill="#4A7A8C"/>
   <path d="M14 38 L18 24 M56 38 L52 24" stroke="#3A4A5C" stroke-width="5" stroke-linecap="round"/></svg>`,
};

export const SURFACE_OF = (p: PlaceDef) => SURFACES[p.surface] ?? SURFACES.mat
export const SEATPROP_OF = (seat: string, colour: string) => (SEATPROP[seat] ? SEATPROP[seat](colour) : '')
export { SIL, PROP, SURFACES, SEATPROP }
export const PLACE_IDS = Object.keys(ENV) as Place[]
export const WX_IDS = Object.keys(WX) as WeatherTheme[]

/* =====================================================================
   COMPOSITION — the circle of players is the anchor.
   Pure maths, no DOM, so it can be tested directly.
   ===================================================================== */
export type Insets = { t: number; r: number; b: number; l: number }
export type Comp = {
  cx: number; cy: number; rx: number; ry: number
  seatW: number; ratio: number
  band: { t: number; b: number }
  phone: boolean
  /** where the ground plane meets the backdrop — derived from the circle */
  groundY: number
}
export type Slot = { x: number; y: number; near: number; sc: number; self: boolean }

/** Ramanujan-free: sample the ellipse so seats can be spaced by real arc length.
    Equal ANGLES bunch characters at the sides of a squashed ellipse. */
function arcTable(rx: number, ry: number, n = 480) {
  const cum = [0]
  let px = rx, py = 0
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * 2 * Math.PI
    const x = rx * Math.cos(t), y = ry * Math.sin(t)
    cum.push(cum[i - 1] + Math.hypot(x - px, y - py))
    px = x; py = y
  }
  return { cum, total: cum[n], n }
}
const tAtArc = (tb: ReturnType<typeof arcTable>, s: number) => {
  const x = ((s % tb.total) + tb.total) % tb.total
  let lo = 0, hi = tb.n
  while (hi - lo > 1) { const m = (lo + hi) >> 1; tb.cum[m] < x ? (lo = m) : (hi = m) }
  return (lo / tb.n) * 2 * Math.PI
}
const arcAtDeg = (tb: ReturnType<typeof arcTable>, deg: number) =>
  tb.cum[Math.round((((deg % 360) + 360) % 360 / 360) * tb.n)]

/** How much of the circle is reserved for you at the near edge. */
export const NEAR_GAP = 44

/** `reserve` is the measured height of the chrome docked at the bottom (thumb
    dock, and the lobby stack above it). Guessing it covered characters. */
export function compose(W: number, H: number, n: number, phone: boolean, sa: Insets, reserve = 0): Comp {
  const short = H - sa.t - sa.b < 520                       // landscape phone
  const band = {
    t: sa.t + (short ? 58 : phone ? 56 : 66),
    b: H - sa.b - Math.max(reserve, short ? 60 : phone ? 96 : 110),
  }
  const bandH = band.b - band.t
  const cx = W / 2
  const tall = bandH / W
  const aspect = Math.max(0.55, Math.min(1.35, tall / 0.5))
  /* a short wide stage gets a flatter circle so it still spans the screen;
     a tall narrow one gets a rounder, deeper one so there is no dead ground */
  const ratioMax = tall > 1.3 ? 0.76 : 0.62
  const ratio = Math.max(0.24, Math.min(ratioMax, ((phone ? 0.46 : 0.38) + Math.max(0, n - 5) * 0.024) * aspect))
  const seatMax = phone ? 86 : 116, seatMin = phone ? 46 : 56

  let rx = Math.min(W * 0.44, bandH * 1.5)
  let ry = rx * ratio
  if (ry > bandH * 0.34) { ry = bandH * 0.34; rx = ry / ratio }
  let tb = arcTable(rx, ry, 240)
  let seatW = Math.min(seatMax, tb.total / (n * 1.38), ry * 1.42)
  const rxFit = W / 2 - seatW * 0.55 * 1.12 - 6
  if (rx > rxFit) {
    rx = rxFit; ry = rx * ratio
    tb = arcTable(rx, ry, 240)
    seatW = Math.max(seatMin, Math.min(seatMax, tb.total / (n * 1.38), ry * 1.42))
  }
  let cy = band.t + bandH * (0.55 + Math.max(0, Math.min(0.16, (tall - 0.9) * 0.16)))
  cy = Math.min(cy, band.b - ry - seatW * 0.26)
  const groundY = Math.max(H * 0.18, cy - ry * 1.5)
  return { cx, cy, rx, ry, seatW, ratio, band, phone, groundY }
}

/** You sit at the near edge closest to the camera; everyone else is spread by
    equal arc length across the far arc only. */
export function seatSlots(c: Comp, n: number): Slot[] {
  const tb = arcTable(c.rx, c.ry)
  const sA = arcAtDeg(tb, 90 + NEAR_GAP)
  const sB = arcAtDeg(tb, 90 - NEAR_GAP) + tb.total
  const others = n - 1
  const out: Slot[] = [{
    x: c.cx,
    y: Math.min(c.cy + c.ry * 1.34, c.band.b - c.seatW * 0.22),
    near: 1, sc: 1.34, self: true,
  }]
  for (let i = 0; i < others; i++) {
    const t = tAtArc(tb, sA + (i + 0.5) * ((sB - sA) / others))
    const near = (Math.sin(t) + 1) / 2
    out.push({
      x: c.cx + c.rx * Math.cos(t),
      y: c.cy + c.ry * Math.sin(t),
      near, sc: 0.7 + near * 0.34, self: false,
    })
  }
  return out
}


/* =====================================================================
   THE DIORAMA — sky › far › mid › ground › set › surface › cast › air ›
   light › foreground. One lighting model, driven by the weather dial,
   relights every layer at once. Ported from proto-v7-seating.html.
   ===================================================================== */
const el = (tag: string, cls = '') => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  return n
}
const rnd = (n = 1) => Math.random() * n
const pick = <T,>(a: T[]): T | undefined => a[Math.floor(Math.random() * a.length)]
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/* Portrait AND landscape phones get the handheld treatment: smaller figures,
   fewer particles, no backdrop blur. Lives here so the engine and the
   interaction layer can both ask without importing each other. */
export const handheld = () => {
  const t = document.documentElement.dataset.vw
  return t === 'phone' || t === 'land'
}

function mixHex(h1: string, h2: string, t: number) {
  const parse = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [r1, g1, b1] = parse(h1), [r2, g2, b2] = parse(h2)
  const m = (a: number, b: number) => Math.round(a + (b - a) * t).toString(16).padStart(2, '0')
  return `#${m(r1, r2)}${m(g1, g2)}${m(b1, b2)}`
}

export type DioramaOpts = {
  /** the interactions layer hooks in here so the nearest character can look over */
  onPropTap?: (kind: string, x: number, y: number) => void
}

export class Diorama {
  place: Place = 'office'
  wx: WeatherTheme = 'sunny'
  /** ambient life pauses when the tab is hidden or the round needs the focus */
  live = true
  /** horizon line in px — set dressing and ambient life anchor to it */
  gy = 0
  private w = 0
  private h = 0
  private lifeTimers: number[] = []
  private comp: Comp | null = null

  constructor(private root: HTMLElement, private opts: DioramaOpts = {}) {}

  private q(sel: string) {
    return this.root.querySelector(sel) as HTMLElement
  }

  setPlace(id: Place) {
    if (!ENV[id]) return
    this.place = id
    this.root.dataset.env = id
    this.root.dataset.indoor = ENV[id].out ? '' : 'yes'
  }
  setWeather(id: WeatherTheme) {
    if (!WX[id]) return
    this.wx = id
    this.root.dataset.weather = id
    this.applyWx()
  }
  /** calm mode / tab hidden: stop and restart the ambient life systems */
  setLive(on: boolean) {
    this.live = on
    if (on) this.startLife()
    else this.clearLife()
  }
  poseKey(): PoseKey {
    return (SEAT_POSE[ENV[this.place].seat] || 'crossed') as PoseKey
  }
  /** the thing you are sitting on — towel, cushion, log, chair, stone */
  seatProp(color: string) {
    const f = SEATPROP[ENV[this.place].seat]
    return f ? f(color) : ''
  }

  /** paint every layer for this composition; returns the horizon line */
  layout(c: Comp, W: number, H: number) {
    this.w = W
    this.h = H
    this.comp = c
    const env = ENV[this.place]
    /* the horizon is a scene decision, but always well above the circle */
    const gy = Math.max(H * 0.2, Math.min(c.cy - c.ry * 1.5, H * env.horizon))
    this.gy = gy
    const g = this.q('#ground')
    g.style.top = gy + 'px'
    g.style.background = `linear-gradient(180deg,${env.ground[0]},${env.ground[1]})`
    this.q('#l-far').style.setProperty('--gy', gy + 'px')
    const far = this.q('#far'), mid = this.q('#mid')
    far.style.cssText = `position:absolute;left:0;right:0;bottom:${H - gy}px;height:${H * env.farH}px`
    mid.style.cssText = `position:absolute;left:0;right:0;bottom:${H - gy - 2}px;height:${H * env.midH}px`
    far.innerHTML = env.far ? env.far() : ''
    mid.innerHTML = env.mid ? env.mid() : ''
    /* the social surface: inside the ring, never big enough to hide anyone */
    const S = SURFACES[env.surface] || SURFACES.mat
    const sx = c.rx * 0.64, sy = c.ry * 0.62
    const su = this.q('#surface')
    su.style.cssText = `position:absolute;left:${c.cx}px;top:${c.cy + c.ry * 0.06}px;width:${sx * 2}px;height:${sy * 2}px;transform:translate(-50%,-50%)`
    /* the art is its own child: cups, ballots and splats live in sibling layers
       inside #surface and must survive a re-layout */
    const art = this.q('#surfaceart')
    art.innerHTML =
      `<div class="surf-shadow"></div>${S.art ? S.art() : ''}` +
      (S.centre
        ? `<div id="centre" style="transform:translate(-50%,-50%) scale(${Math.max(0.5, Math.min(1.4, sx / 110))})">${S.centre()}</div>`
        : '')
    this.renderSet(gy, c)
    return gy
  }

  /** one flat shadow per character, all cast by the same key light */
  castShadows(slots: Slot[], c: Comp) {
    const cast = this.q('#l-cast')
    cast.innerHTML = ''
    for (const s of slots) {
      const w = c.seatW * s.sc
      const sh = el('div', 'cast')
      sh.style.cssText =
        `left:${s.x}px;top:${s.y + w * 0.02}px;width:${w * 0.78}px;height:${w * 0.17}px;opacity:var(--sh-a);` +
        `transform:translate(calc(-50% + var(--sh-dx)*.5),-50%) scaleX(var(--sh-len));filter:blur(var(--sh-blur))`
      cast.appendChild(sh)
    }
  }

  /* set dressing + foreground framing */
  private renderSet(gy: number, c: Comp) {

 const env=ENV[this.place],W=this.w,H=this.h;
 const set=this.q('#l-set'),fore=this.q('#l-fore');
 const phone=c.phone;
 set.innerHTML='';fore.innerHTML='';
 (env.set||[]).forEach(([kind,x,anchor,w,flag])=>{
  if(phone&&w<8&&flag!=='tap')return;
  /* nothing decorative sits directly above the circle of players */
  if(x>34&&x<66&&anchor==='g'&&kind!=='stringlights')x=x<50?x-22:x+22;                 /* thin decoration drops on phones */
  const art=PROP[kind];if(!art)return;
  const d=el('div','prop'+(flag==='sway'?' swaying':'')+(flag==='tap'?' tappable':''));
  const wpx=W*(w/100);
  d.style.cssText=`left:${x}%;width:${wpx}px;`+
   (anchor==='h'?`top:${Math.max(6,gy*.3)}px;`:`top:${gy-wpx*(kind==='stringlights'||kind==='railing'?0:1.05)}px;`);
  if(anchor==='g'){d.style.top='';d.style.bottom=(H-gy-2)+'px'}
  d.innerHTML=art(wpx);
  if(flag==='tap'){d.dataset.kind=kind;d.onclick=(ev)=>{ev.stopPropagation();this.tapProp(d,kind)}}
  set.appendChild(d);
 });
 (env.fore||[]).forEach(([kind,x,w])=>{
  const art=PROP[kind];if(!art)return;
  const d=el('div','prop');
  const wpx=W*(w/100)*(phone?1.35:1);
  d.style.cssText=`left:${x}%;width:${wpx}px;bottom:${-wpx*.34}px`;
  d.innerHTML=art(wpx);fore.appendChild(d);
 });
  }

  /* ============ apply weather = relight the whole scene ============ */
  applyWx() {

 const w=WX[this.wx],env=ENV[this.place],st=this.root;
 const s=st.style;
 s.setProperty('--key',w.key);s.setProperty('--key-x',w.kx);s.setProperty('--key-y',w.ky);
 s.setProperty('--key-i',String(env.out?w.ki:w.ki*.6));
 s.setProperty('--fill',w.fill);s.setProperty('--fill-i',String(w.fi));
 s.setProperty('--sh-dx',w.sh.dx+'px');s.setProperty('--sh-dy',w.sh.dy+'px');
 s.setProperty('--sh-blur',w.sh.blur+'px');s.setProperty('--sh-a',String(w.sh.a));
 s.setProperty('--sh-len',String(w.sh.len));
 s.setProperty('--fog',w.fog);s.setProperty('--fog-i',String(env.out?w.fogi:w.fogi*.4));
 s.setProperty('--grade',w.grade);s.setProperty('--grade-blend',w.blend);
 s.setProperty('--sat',String(w.sat));s.setProperty('--con',String(w.con));
 s.setProperty('--wind',String(w.wind));
 /* sky reads BOTH the place and the hour */
 const sky=this.q('#sky');
 const a=mixHex(env.sky[0],w.key,this.wx==='night'?.55:.28);
 const b=mixHex(env.sky[1],w.fog,this.wx==='fog'?.7:.22);
 sky.style.background=`linear-gradient(180deg,${a},${b})`;
 this.q('#stars').style.opacity=(w.stars&&env.out)?'1':'0';
 this.q('#wet').style.opacity=w.wet?'1':'0';
 this.q('#snowlay').style.opacity=w.accum?'.85':'0';
 this.q('#shafts').style.opacity=
   (env.life||[]).includes('shafts')&&['sunny','golden','partly'].includes(this.wx)?'.5':'0';
 /* the sun / moon */
 const sun=this.q('#sun');
 const night=this.wx==='night';
 const dim=['rain','storm','fog'].includes(this.wx);
 sun.style.cssText=`position:absolute;border-radius:50%;transition:1.2s ease;`+
  (dim?'opacity:0':night
   ?`left:26%;top:8%;width:9%;aspect-ratio:1;background:radial-gradient(circle at 38% 36%,#FFF6DE,#E8EEF8 62%,#C6D2E4);box-shadow:0 0 40px 12px rgba(220,235,255,.3)`
   :`left:${w.kx};top:${w.ky};width:${this.wx==='sunset'||this.wx==='golden'?14:10}%;aspect-ratio:1;transform:translate(-50%,0);
     background:radial-gradient(circle,#FFF9E4,${this.wx==='sunset'?'#FF8A4A':'#FFC96B'} 58%,rgba(255,160,80,0) 72%);
     box-shadow:0 0 80px 30px ${this.wx==='sunset'?'rgba(255,120,70,.4)':'rgba(255,190,110,.34)'}`);
 this.startLife();
  }

  /* =====================================================================
     AMBIENT LIFE — the world keeps living when nobody touches it
     ===================================================================== */
  private clearLife() {
    this.lifeTimers.forEach((t) => clearTimeout(t))
    this.lifeTimers = []
    this.q('#critters').innerHTML = ''
    this.q('#clouds').innerHTML = ''
  }
  private every(ms: number, fn: () => void) {
    const tick = () => {
      if (this.live && !RM()) fn()
      this.lifeTimers.push(window.setTimeout(tick, ms * (0.6 + rnd(0.9))))
    }
    this.lifeTimers.push(window.setTimeout(tick, ms * rnd(1)))
  }
  private startLife() {

 this.clearLife();
 if(RM()||!this.live)return;
 const env=ENV[this.place],L=env.life||[],W=this.w,H=this.h,gy=this.gy;
 const cl=this.q('#clouds'),cr=this.q('#critters');
 const w=WX[this.wx];
 /* drifting clouds — the sky is never static */
 if(L.includes('clouds')&&!['fog','storm'].includes(this.wx)){
  const n=(w.clouds||1)+1;
  for(let i=0;i<n;i++){
   const c=el('div','cloud');
   const cw=W*(.22+rnd(.18)),dur=90+rnd(70);
   c.style.cssText=`width:${cw}px;top:${gy*(.08+rnd(.4))}px;left:${-cw}px;opacity:${.45+rnd(.35)};
     animation:drift ${dur}s linear ${-rnd(dur)}s infinite`;
   c.innerHTML=PROP.cloud(this.wx==='night'?.32:.85);
   cl.appendChild(c);
  }
  if(!document.getElementById('driftkf')){
   const st=el('style');st.id='driftkf';
   st.textContent=`@keyframes drift{to{transform:translateX(${W*1.4}px)}}`;
   document.head.appendChild(st);
  }
 }
 /* birds / gulls crossing */
 if(L.includes('birds')||L.includes('gulls')){
  this.every(9000,()=>{
   const n=1+Math.floor(rnd(3));
   for(let i=0;i<n;i++){
    const b=el('div','critter');
    const s=14+rnd(14),up=rnd()<.5;
    const y=gy*(.15+rnd(.5))+i*12;
    b.style.cssText=`width:${s}px;top:${y}px;left:-40px;opacity:.85;
      animation:fly${up?'U':'D'} ${11+rnd(7)}s linear forwards`;
    b.innerHTML=L.includes('gulls')?PROP.gull():PROP.bird();
    cr.appendChild(b);setTimeout(()=>b.remove(),20000);
   }
   if(rnd()<.4)bird();
  });
  if(!document.getElementById('flykf')){
   const st=el('style');st.id='flykf';
   st.textContent=`@keyframes flyU{to{transform:translate(${this.w+80}px,-40px)}}@keyframes flyD{to{transform:translate(${this.w+80}px,30px)}}`;
   document.head.appendChild(st);
  }
 }
 /* butterflies dance near the flowers */
 if(L.includes('butterflies')){
  this.every(5200,()=>{
   const b=el('div','critter');
   const s=16+rnd(10);
   b.style.cssText=`width:${s}px;top:${gy+rnd(H-gy)*.5}px;left:${rnd(this.w)}px;
     animation:flit ${7+rnd(5)}s ease-in-out forwards`;
   b.innerHTML=PROP.butterfly();cr.appendChild(b);setTimeout(()=>b.remove(),13000);
  });
  if(!document.getElementById('flitkf')){
   const st=el('style');st.id='flitkf';
   st.textContent=`@keyframes flit{0%{opacity:0;transform:translate(0,0)}12%{opacity:1}
     35%{transform:translate(60px,-40px) rotate(8deg)}60%{transform:translate(-30px,-70px) rotate(-8deg)}
     100%{opacity:0;transform:translate(90px,-120px)}}`;
   document.head.appendChild(st);
  }
 }
 /* falling leaves */
 if(L.includes('leaves')){
  this.every(1500,()=>{
   const l=el('div','critter');
   const s=12+rnd(10);
   l.style.cssText=`width:${s}px;top:${gy*.3}px;left:${rnd(this.w)}px;animation:fall ${6+rnd(5)}s linear forwards`;
   l.innerHTML=PROP.leaf();this.q('#critters').appendChild(l);
   setTimeout(()=>l.remove(),12000);
  });
  if(!document.getElementById('fallkf')){
   const st=el('style');st.id='fallkf';
   st.textContent=`@keyframes fall{0%{opacity:0;transform:translate(0,0) rotate(0)}10%{opacity:1}
     50%{transform:translate(60px,${this.h*.3}px) rotate(180deg)}100%{opacity:.2;transform:translate(-20px,${this.h*.62}px) rotate(420deg)}}`;
   document.head.appendChild(st);
  }
 }
 /* campfire smoke + sparks */
 if(L.includes('smoke')){
  this.every(900,()=>{
   const c=this.comp;if(!c)return;
   const s=el('div','smoke');
   s.style.cssText=`left:${c.cx-6+rnd(12)}px;top:${c.cy+c.ry*.02}px;width:${18+rnd(16)}px;height:${18+rnd(16)}px;
     --sx:${rnd(50)-25}px;--sd:${4+rnd(3)}s`;
   this.q('#critters').appendChild(s);setTimeout(()=>s.remove(),8000);
  });
 }
 if(L.includes('sparks')){
  this.every(700,()=>{
   const c=this.comp;if(!c)return;
   for(let i=0;i<3;i++){
    const s=el('div','spark');
    s.style.cssText=`left:${c.cx-4+rnd(8)}px;top:${c.cy+c.ry*.02}px;--sx:${rnd(40)-20}px;--sd:${1+rnd(.8)}s`;
    this.q('#critters').appendChild(s);setTimeout(()=>s.remove(),2200);
   }
   if(rnd()<.25)fire();
  });
 }
 /* fireflies at night */
 if(L.includes('fireflies')&&['night'].includes(this.wx)){
  for(let i=0;i<14;i++){
   const f=el('div','firefly');
   f.style.cssText=`left:${rnd(this.w)}px;top:${gy+rnd(H-gy)*.7}px;--fx:${rnd(90)-45}px;--fy:${-rnd(60)}px;
     --fd:${7+rnd(6)}s;animation-delay:${-rnd(9)}s`;
   cr.appendChild(f);
  }
 }
 /* dust motes drifting in the light */
 if(L.includes('pollen')||L.includes('dust')){
  for(let i=0;i<18;i++){
   const d=el('div','firefly');
   d.style.cssText=`left:${rnd(this.w)}px;top:${gy*.6+rnd(H*.4)}px;width:4px;height:4px;background:rgba(255,240,200,.8);
     box-shadow:0 0 6px rgba(255,230,170,.6);--fx:${rnd(60)-30}px;--fy:${-rnd(50)}px;--fd:${9+rnd(7)}s;animation-delay:${-rnd(9)}s`;
   cr.appendChild(d);
  }
 }
 /* a beach ball rolls past now and then */
 if(L.includes('ballroll')){
  this.every(16000,()=>{
   const b=el('div','critter');
   const s=34+rnd(16),gyy=parseFloat(this.q('#ground').style.top)||this.h*.5;
   b.style.cssText=`width:${s}px;left:-60px;top:${gyy+(this.h-gyy)*.22}px;animation:roll ${9+rnd(4)}s linear forwards`;
   b.innerHTML=PROP.ball();cr.appendChild(b);setTimeout(()=>b.remove(),15000);
   setTimeout(()=>this.opts.onPropTap?.('tumbleweed',this.w*.5,gyy),2600);
  });
  if(!document.getElementById('rollkf')){
   const st=el('style');st.id='rollkf';
   st.textContent=`@keyframes roll{to{transform:translateX(${this.w+120}px) rotate(1080deg)}}`;
   document.head.appendChild(st);
  }
 }
 /* water shimmer on the lake */
 if(L.includes('shimmer')){
  const sh=el('div','critter');
  sh.style.cssText=`left:0;right:0;top:${gy-this.h*.2}px;height:${this.h*.2}px;width:100%;
    background:repeating-linear-gradient(90deg,rgba(255,255,255,.16) 0 3px,transparent 3px 12px);
    animation:shim 5s linear infinite;opacity:.5`;
  cr.appendChild(sh);
  if(!document.getElementById('shimkf')){
   const st=el('style');st.id='shimkf';st.textContent=`@keyframes shim{to{background-position:60px 0}}`;
   document.head.appendChild(st);
  }
 }  }

  /* ============ tappable environment toys ============ */
  private tapProp(node: HTMLElement, kind: string) {
    pop()
    const anim = kind === 'lantern' || kind === 'stringlights' ? 'swing' : 'wobble'
    node.classList.remove('wobble', 'swing')
    void node.offsetWidth
    node.classList.add(anim)
    setTimeout(() => node.classList.remove('wobble', 'swing'), 2500)
    const r = node.getBoundingClientRect(), wr = this.root.getBoundingClientRect()
    const px = r.left - wr.left + r.width / 2, py = r.top - wr.top + r.height / 2
    if (kind === 'palm') {
      clack()
      for (let i = 0; i < 3; i++) {
        const c = el('div', 'critter')
        c.style.cssText = `width:14px;left:${px - 10 + rnd(20)}px;top:${py + r.height * 0.3}px;animation:fall 2.4s linear forwards`
        c.innerHTML = PROP.leaf()
        this.q('#critters').appendChild(c)
        setTimeout(() => c.remove(), 3000)
      }
    } else if (kind === 'ball') {
      node.style.transition = 'transform 1.6s cubic-bezier(.2,.7,.4,1)'
      node.style.transform = `translateX(${rnd(200) - 100}px) rotate(${rnd(720) - 360}deg)`
      setTimeout(() => {
        node.style.transition = ''
        node.style.transform = ''
      }, 2400)
    } else if (['flowers', 'shells', 'lantern'].includes(kind)) chime()
    else clack()
    this.opts.onPropTap?.(kind, px, py)
  }

  destroy() {
    this.clearLife()
    this.live = false
  }
}
