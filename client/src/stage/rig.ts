/* The cast, and how they sit.
   Ported verbatim from the approved prototypes (proto-v5 art, proto-v7 poses).
   Fourteen animals, each recognisable by silhouette and accessory rather than
   colour, and six seated poses chosen by the place. */

export type PoseKey = 'crossed' | 'kneel' | 'legsOut' | 'chair' | 'kneeUp' | 'lounge'
export type Char = {
  /** stable key */ k: string
  /** display name */ n: string
  /** accent colour for nameplate dots and chat borders */ c: string
  /** coat colour, also drives the arms and legs */ coat: string
  /** paw/skin colour for hands and feet */ paw: string
  /** personality — drives which reaction fires and how often */ p: string
  head: () => string
  body: () => string
}

const EYE=(x:number,y:number,r=4)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="#241C15"/><circle cx="${x+1.5}" cy="${y-1.5}" r="1.4" fill="#fff"/>`;
const EYES=(r=4)=>`<g class="eyes">${EYE(39,34,r)}${EYE(61,34,r)}</g>`;
const SLY=()=>`<g class="eyes"><ellipse cx="39" cy="34" rx="4" ry="2.8" fill="#241C15"/><ellipse cx="61" cy="34" rx="4" ry="2.8" fill="#241C15"/><circle cx="40.5" cy="33" r="1.1" fill="#fff"/><circle cx="62.5" cy="33" r="1.1" fill="#fff"/></g>`;
const SLEEPY=()=>`<g class="eyes"><path d="M35 33 a4 4 0 0 0 8 0 z" fill="#241C15"/><path d="M57 33 a4 4 0 0 0 8 0 z" fill="#241C15"/><path d="M34 32 h10 M56 32 h10" stroke="#241C15" stroke-width="1.6" stroke-linecap="round"/></g>`;
const MUZ=(c='rgba(255,255,255,.55)')=>`<ellipse cx="50" cy="46" rx="7" ry="5" fill="${c}"/>`;
const NOSE=()=>`<circle cx="50" cy="43.5" r="2" fill="#241C15"/>`;
const SMILE=()=>`<path d="M47 45 Q50 48 53 45" stroke="#241C15" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
const SMIRK=()=>`<path d="M46 46 Q51 49 56 45" stroke="#241C15" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
const WHISK=(c='rgba(36,28,21,.55)')=>`<g stroke="${c}" stroke-width="1.2" stroke-linecap="round" fill="none"><path d="M30 42 l-9 -1 M30 45 l-9 2"/><path d="M70 42 l9 -1 M70 45 l9 2"/></g>`;
const GLASS=()=>`<g fill="rgba(255,222,160,.14)" stroke="#241C15" stroke-width="2"><circle cx="39" cy="34" r="7.5"/><circle cx="61" cy="34" r="7.5"/><path d="M46.5 34 h7 M31.5 33 l-6 -2 M68.5 33 l6 -2" fill="none"/></g>`;
const FED=(b:string,a='#1E2438',c='#252C45')=>`<g transform="rotate(-6 50 12)"><path d="M18 18 C18 12 82 12 82 18 C82 22 18 22 18 18 Z" fill="${a}"/><path d="M32 16 C32 2 68 2 68 16 Z" fill="${c}"/><rect x="32" y="10" width="36" height="4.5" rx="2" fill="${b}"/></g>`;
const DEER=()=>`<g transform="rotate(-4 50 12)"><path d="M20 19 C26 10 32 12 34 18 L28 22 Z" fill="#4A3B2C"/><path d="M80 19 C74 10 68 12 66 18 L72 22 Z" fill="#4A3B2C"/><path d="M27 17 C27 1 73 1 73 17 Z" fill="#6B5B45"/><ellipse cx="50" cy="2" rx="4" ry="2.6" fill="#4A3B2C"/></g>`;
const BEAN=(c:string,b:string,p:string)=>`<path d="M29 17 C29 3 71 3 71 17 Z" fill="${c}"/><path d="M28 17 C28 12.5 72 12.5 72 17 C72 21.5 28 21.5 28 17 Z" fill="${b}"/><circle cx="50" cy="2" r="4.6" fill="${p}"/>`;
const NEWS=()=>`<g transform="rotate(-4 50 13)"><path d="M26 16 C26 3 74 3 74 16 Z" fill="#57493A"/><path d="M28 15 C42 11 58 11 72 15 L73 19 C58 15 42 15 27 19 Z" fill="#3A2F26"/></g>`;
const TRENCH=(s:string|null,c='#2A3352',l='#333E63',i='#1E2438')=>`<path d="M22 128 C20 92 30 74 50 74 C70 74 80 92 78 128 Z" fill="${c}"/><path d="M50 76 L38 96 L50 122 L62 96 Z" fill="${i}"/><circle cx="50" cy="102" r="2.4" fill="#C4A055"/><path d="M30 80 C36 72 44 70 50 74 L44 88 Z" fill="${l}"/><path d="M70 80 C64 72 56 70 50 74 L56 88 Z" fill="${l}"/>${s?`<path d="M32 78 C40 70 60 70 68 78 L68 88 C56 80 44 80 32 88 Z" fill="${s}"/>`:''}`;
const HOOD=(c:string,d:string)=>`<path d="M24 128 C22 92 32 72 50 72 C68 72 78 92 76 128 Z" fill="${c}"/><path d="M32 82 C36 66 64 66 68 82 C60 74 40 74 32 82 Z" fill="${d}"/>`;
const VEST=(s:string,v:string)=>`<path d="M24 128 C22 92 32 72 50 72 C68 72 78 92 76 128 Z" fill="${s}"/><path d="M40 76 C40 69 60 69 60 76 C60 81 40 81 40 76 Z" fill="rgba(0,0,0,.28)"/><path d="M27 128 C26 96 34 80 43 77 L50 92 L57 77 C66 80 74 96 73 128 Z" fill="${v}"/>`;
const BOW=(c:string,d:string)=>`<path d="M49 80 L37 74 L38 87 Z" fill="${c}"/><path d="M51 80 L63 74 L62 87 Z" fill="${c}"/><circle cx="50" cy="80" r="3.2" fill="${d}"/>`;
const TAIL=(f:string,r:string)=>`<g transform="rotate(13 82 107)"><ellipse cx="82" cy="105" rx="8.5" ry="19" fill="${f}"/><path d="M74 95 h16 M73.5 103 h17 M74 111 h16" stroke="${r}" stroke-width="4.4"/></g>`;

export const CHARACTERS: Char[] = [
 {k:'fox',n:'Cáo',c:'#FF8A5B',coat:'#2A3352',paw:'#E8703A',p:'mischievous',
  head:()=>`<path d="M24 30 L30 2 L48 20 Z" fill="#E8703A"/><path d="M76 30 L70 2 L52 20 Z" fill="#E8703A"/><path d="M27 24 L31 7 L42 19 Z" fill="#3A2B22"/><path d="M73 24 L69 7 L58 19 Z" fill="#3A2B22"/><circle cx="50" cy="36" r="26" fill="#E8703A"/><ellipse cx="50" cy="46.5" rx="12" ry="6.5" fill="#FFF3E2"/>${SLY()}${GLASS()}<circle cx="50" cy="43.5" r="2.2" fill="#241C15"/>${SMIRK()}`,body:()=>TRENCH('#C2521F')},
 {k:'panda',n:'Trúc',c:'#3DDC97',coat:'#4A3B2C',paw:'#F0EBE0',p:'serious',
  head:()=>`<circle cx="30" cy="15" r="10" fill="#241C15"/><circle cx="70" cy="15" r="10" fill="#241C15"/><circle cx="50" cy="36" r="26" fill="#F0EBE0"/><ellipse cx="38" cy="34" rx="8.5" ry="10.5" fill="#241C15" transform="rotate(-14 38 34)"/><ellipse cx="62" cy="34" rx="8.5" ry="10.5" fill="#241C15" transform="rotate(14 62 34)"/><g class="eyes"><circle cx="39" cy="34" r="3.2" fill="#fff"/><circle cx="61" cy="34" r="3.2" fill="#fff"/><circle cx="40" cy="33" r="1.2" fill="#241C15"/><circle cx="62" cy="33" r="1.2" fill="#241C15"/></g>${MUZ()}${NOSE()}${SMILE()}${DEER()}`,body:()=>TRENCH('#2E4A3C','#4A3B2C','#5A493A','#31261C')},
 {k:'rabbit',n:'Thỏ',c:'#FF9EC4',coat:'#4E7A55',paw:'#EDE3E8',p:'nervous',
  head:()=>`<ellipse cx="37" cy="2" rx="8" ry="21" fill="#EDE3E8"/><ellipse cx="37" cy="4" rx="4" ry="14" fill="#F7C8CE" opacity=".75"/><g transform="rotate(30 63 16)"><ellipse cx="63" cy="-2" rx="8" ry="21" fill="#EDE3E8"/><ellipse cx="63" cy="0" rx="4" ry="14" fill="#F7C8CE" opacity=".75"/></g><circle cx="50" cy="36" r="26" fill="#EDE3E8"/>${EYES(4.6)}<ellipse cx="50" cy="43" rx="2.4" ry="2" fill="#E58AA8"/><rect x="46.6" y="46.5" width="3.2" height="4.6" rx="1.1" fill="#fff"/><rect x="50.2" y="46.5" width="3.2" height="4.6" rx="1.1" fill="#fff"/>${BEAN('#3DDC97','#BFF5DC','#F2E7C9')}`,body:()=>HOOD('#4E7A55','#38593F')},
 {k:'cat',n:'Mèo',c:'#FFB454',coat:'#2A3352',paw:'#E8A25C',p:'sarcastic',
  head:()=>`<path d="M28 26 L34 8 L46 22 Z" fill="#E8A25C"/><path d="M72 26 L66 8 L54 22 Z" fill="#E8A25C"/><path d="M31 23 L35 12 L43 21 Z" fill="#F7C8CE" opacity=".7"/><circle cx="50" cy="36" r="26" fill="#E8A25C"/>${SLY()}${MUZ()}${NOSE()}${SMIRK()}${WHISK()}${FED('#FFB454')}`,body:()=>TRENCH('#FFB454')},
 {k:'tiger',n:'Hổ',c:'#F5D76E',coat:'#2E3654',paw:'#F09A45',p:'chaotic',
  head:()=>`<path d="M28 26 L34 8 L46 22 Z" fill="#F09A45"/><path d="M72 26 L66 8 L54 22 Z" fill="#F09A45"/><path d="M31 22 L35 12 L42 20 Z" fill="#241C15"/><path d="M69 22 L65 12 L58 20 Z" fill="#241C15"/><circle cx="50" cy="36" r="26" fill="#F09A45"/><path d="M44 11 C45 15 45 19 44 22 L40 21 C41 17 41 14 41 11 Z" fill="#241C15"/><path d="M56 11 C55 15 55 19 56 22 L60 21 C59 17 59 14 59 11 Z" fill="#241C15"/><path d="M25 31 L34 33 L26 37 Z" fill="#241C15"/><path d="M75 31 L66 33 L74 37 Z" fill="#241C15"/>${EYES(3.8)}<ellipse cx="50" cy="46" rx="7" ry="5" fill="#FFE9C9"/>${NOSE()}<path d="M46.5 47.2 l1.6 3 1.6 -2.6 z" fill="#fff"/>${WHISK()}`,body:()=>`<path d="M24 128 C22 92 32 72 50 72 C68 72 78 92 76 128 Z" fill="#2E3654"/><path d="M38 78 C38 67 62 67 62 78 C62 84 38 84 38 78 Z" fill="#1E2438"/>`},
 {k:'raccoon',n:'Gấu Mèo',c:'#9AA3C0',coat:'#2A3352',paw:'#B9B4C4',p:'suspicious',
  head:()=>`<path d="M26 28 L32 8 L46 21 Z" fill="#B9B4C4"/><path d="M74 28 L68 8 L54 21 Z" fill="#B9B4C4"/><circle cx="50" cy="36" r="26" fill="#B9B4C4"/><path d="M25 33 C33 26 45 28 50 32 C55 28 67 26 75 33 C73 40 61 42 50 37.5 C39 42 27 40 25 33 Z" fill="#2A2430"/><g class="eyes"><circle cx="39" cy="33.5" r="3.4" fill="#fff"/><circle cx="61" cy="33.5" r="3.4" fill="#fff"/><circle cx="40" cy="33" r="1.3" fill="#241C15"/><circle cx="62" cy="33" r="1.3" fill="#241C15"/></g><ellipse cx="50" cy="47" rx="9" ry="5.5" fill="#EDE9F2"/><ellipse cx="50" cy="44" rx="2.6" ry="2.1" fill="#241C15"/>${NEWS()}`,body:()=>TAIL('#B9B4C4','#2A2430')+TRENCH('#8F86A0')},
 {k:'frog',n:'Ếch',c:'#8FD06F',coat:'#4E7A55',paw:'#6BBF6E',p:'dramatic',
  head:()=>`<circle cx="33" cy="10" r="11" fill="#6BBF6E"/><circle cx="67" cy="10" r="11" fill="#6BBF6E"/><g class="eyes"><circle cx="33" cy="9" r="5" fill="#241C15"/><circle cx="67" cy="9" r="5" fill="#241C15"/><circle cx="34.5" cy="7.5" r="1.6" fill="#fff"/><circle cx="68.5" cy="7.5" r="1.6" fill="#fff"/></g><circle cx="50" cy="36" r="26" fill="#6BBF6E"/><path d="M36 44 Q50 53 64 44" stroke="#241C15" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="31" cy="42" r="3" fill="#4E9E63"/><circle cx="69" cy="42" r="3" fill="#4E9E63"/>`,body:()=>VEST('#F2E7C9','#4E7A55')+BOW('#B48CFF','#8F62E8')},
 {k:'otter',n:'Rái Cá',c:'#4DD6FF',coat:'#3E5A75',paw:'#8A5A3C',p:'innocent',
  head:()=>`<circle cx="31" cy="15" r="7.5" fill="#8A5A3C"/><circle cx="69" cy="15" r="7.5" fill="#8A5A3C"/><circle cx="50" cy="36" r="26" fill="#8A5A3C"/><ellipse cx="50" cy="46" rx="13" ry="8.5" fill="#D9B98F"/>${EYES(4)}<ellipse cx="50" cy="42.5" rx="3.2" ry="2.4" fill="#241C15"/>${WHISK('rgba(60,40,25,.6)')}`,body:()=>TRENCH(null,'#3E5A75','#4A6B88','#2C4258')+`<path d="M34 76 C42 66 58 66 66 76 L66 90 C55 82 45 82 34 90 Z" fill="#F5D76E"/><path d="M40 79 l20 -3.4 M37 85 l24 -4" stroke="#C2521F" stroke-width="3"/>`},
 {k:'bear',n:'Gấu',c:'#C2913F',coat:'#C2913F',paw:'#9A6B42',p:'sleepy',
  head:()=>`<circle cx="31" cy="16" r="10" fill="#9A6B42"/><circle cx="69" cy="16" r="10" fill="#9A6B42"/><circle cx="31" cy="16" r="5" fill="rgba(0,0,0,.25)"/><circle cx="69" cy="16" r="5" fill="rgba(0,0,0,.25)"/><circle cx="50" cy="36" r="26" fill="#9A6B42"/>${SLEEPY()}<ellipse cx="50" cy="46.5" rx="10" ry="7" fill="#C99B67"/><ellipse cx="50" cy="43" rx="3" ry="2.3" fill="#241C15"/>`,body:()=>VEST('#57493A','#C2913F')},
 {k:'penguin',n:'Cụt',c:'#6EC1FF',coat:'#242B45',paw:'#E8944A',p:'chill',
  head:()=>`<circle cx="50" cy="36" r="26" fill="#2E3654"/><ellipse cx="50" cy="39" rx="17" ry="14.5" fill="#F2EFE6"/>${EYES(3.8)}<path d="M44 41 L56 41 L50 49 Z" fill="#E8944A"/><circle cx="61" cy="34" r="8" fill="rgba(214,230,255,.15)" stroke="#C4A055" stroke-width="2"/>`,body:()=>`<path d="M27 128 C23 88 33 66 50 66 C67 66 77 88 73 128 Z" fill="#2E3654"/><path d="M38 128 C36 92 42 74 50 74 C58 74 64 92 62 128 Z" fill="#F2EFE6"/>${BOW('#C2521F','#8A2C1B')}`},
 {k:'owl',n:'Cú',c:'#B48CFF',coat:'#3A3252',paw:'#B08BD9',p:'analyst',
  head:()=>`<path d="M30 16 L26 2 L40 11 Z" fill="#B08BD9"/><path d="M70 16 L74 2 L60 11 Z" fill="#B08BD9"/><circle cx="50" cy="36" r="26" fill="#B08BD9"/><circle cx="39" cy="34" r="9" fill="#EFE8FA" opacity=".9"/><circle cx="61" cy="34" r="9" fill="#EFE8FA" opacity=".9"/><g class="eyes"><circle cx="39" cy="34" r="5.4" fill="#241C15"/><circle cx="61" cy="34" r="5.4" fill="#241C15"/><circle cx="41" cy="32" r="1.8" fill="#fff"/><circle cx="63" cy="32" r="1.8" fill="#fff"/></g><path d="M46.5 42 L53.5 42 L50 48.5 Z" fill="#E8B04A"/>`,body:()=>`<path d="M22 128 C20 92 30 74 50 74 C70 74 80 92 78 128 Z" fill="#3A3252"/><path d="M30 78 C38 68 62 68 70 78 L66 87 C56 79 44 79 34 87 Z" fill="#2A2440"/>`},
 {k:'dog',n:'Cún',c:'#FF4D5E',coat:'#6B5B45',paw:'#D9A066',p:'eager',
  head:()=>`<circle cx="50" cy="36" r="26" fill="#D9A066"/>
   <path d="M27 20 C18 24 17 44 25 53 C31 51 33 36 31 22 Z" fill="#B9803F"/>
   <path d="M73 20 C82 24 83 44 75 53 C69 51 67 36 69 22 Z" fill="#B9803F"/>
   ${EYES(4.2)}<ellipse cx="50" cy="46" rx="11" ry="7.5" fill="#EFCB9E"/>
   <ellipse cx="50" cy="42.5" rx="3.2" ry="2.5" fill="#241C15"/>
   <path d="M45 46 Q50 50 55 46" stroke="#241C15" stroke-width="1.6" fill="none" stroke-linecap="round"/>
   <path d="M53 48 q3 6 -2 7.5 q-5 -.5 -3 -6" fill="#FF8A9B"/>
   ${FED('#C2521F','#57493A','#6B5B45')}
   <g transform="rotate(-6 50 12)"><rect x="56" y="3" width="9.5" height="7.5" rx="1" fill="#F2E7C9"/><path d="M58 5.4 h5.5 M58 7.6 h5.5" stroke="#8A7A5E" stroke-width=".9"/></g>`,
  body:()=>TRENCH(null,'#6B5B45','#7A6952','#57493A')+`<path d="M42 72 L50 79 L58 72 L58 67 L42 67 Z" fill="#F2E7C9"/><path d="M50 74 L45.5 79 L48 101 L53 96 Z" fill="#C2521F"/><path d="M45.5 79 L50 74 L54 78 L50 82 Z" fill="#A8431B"/>`},
 {k:'redpanda',n:'Gấu Đỏ',c:'#E8B04A',coat:'#4A2E28',paw:'#C25036',p:'dramatic',
  head:()=>`<path d="M26 27 L33 7 L47 21 Z" fill="#C25036"/><path d="M74 27 L67 7 L53 21 Z" fill="#C25036"/>
   <path d="M29 23 L34 11 L42 19 Z" fill="#F5E9DA"/><path d="M71 23 L66 11 L58 19 Z" fill="#F5E9DA"/>
   <circle cx="50" cy="36" r="26" fill="#C25036"/>
   <path d="M25 36 C28 30 36 30 39 35 C37 44 29 46 24 41 Z" fill="#F5E9DA"/>
   <path d="M75 36 C72 30 64 30 61 35 C63 44 71 46 76 41 Z" fill="#F5E9DA"/>
   <ellipse cx="37" cy="25.5" rx="4" ry="2.2" fill="#F5E9DA"/><ellipse cx="63" cy="25.5" rx="4" ry="2.2" fill="#F5E9DA"/>
   <path d="M36 39 L33 46" stroke="#5A2A20" stroke-width="2.6" stroke-linecap="round"/>
   <path d="M64 39 L67 46" stroke="#5A2A20" stroke-width="2.6" stroke-linecap="round"/>
   ${EYES(3.8)}<ellipse cx="50" cy="46.5" rx="9" ry="6" fill="#F5E9DA"/><ellipse cx="50" cy="43.5" rx="2.6" ry="2.1" fill="#241C15"/>
   ${SMILE()}<g transform="rotate(-10 46 10)"><ellipse cx="46" cy="10" rx="20" ry="8" fill="#8F62E8"/><path d="M46 3 l4 -4.5" stroke="#8F62E8" stroke-width="2.6" stroke-linecap="round"/></g>`,
  body:()=>TAIL('#C25036','#F5E9DA')+TRENCH('#E8B04A','#4A2E28','#5C3A32','#33201B')},
 {k:'mouse',n:'Chuột',c:'#C9CFFF',coat:'#6E7BA8',paw:'#C9C1D9',p:'nervous',
  head:()=>`<circle cx="29" cy="13" r="13" fill="#C9C1D9"/><circle cx="29" cy="13" r="7.5" fill="#F7C8CE"/><circle cx="71" cy="13" r="13" fill="#C9C1D9"/><circle cx="71" cy="13" r="7.5" fill="#F7C8CE"/><circle cx="50" cy="36" r="26" fill="#C9C1D9"/>${EYES(4.4)}<ellipse cx="50" cy="44" rx="2.3" ry="2" fill="#E58AA8"/><ellipse cx="50" cy="48.5" rx="2.6" ry="3" fill="#241C15"/>${WHISK('rgba(90,80,100,.7)')}`,body:()=>HOOD('#6E7BA8','#4E587E')},
];

const ARMS=(c:string,p:string)=>`<g class="arms"><g class="arm arm-l"><rect x="16.5" y="80" width="11" height="26" rx="5.5" fill="${c}" stroke="rgba(0,0,0,.28)" stroke-width="1.2"/><circle cx="22" cy="106" r="6.2" fill="${p}" stroke="rgba(0,0,0,.22)" stroke-width="1"/></g><g class="arm arm-r"><rect x="72.5" y="80" width="11" height="26" rx="5.5" fill="${c}" stroke="rgba(0,0,0,.28)" stroke-width="1.2"/><circle cx="78" cy="106" r="6.2" fill="${p}" stroke="rgba(0,0,0,.22)" stroke-width="1"/></g></g>`;

export const POSES: Record<PoseKey,{label:string;arm:[number,number];tilt:number;legs:(c:string,p:string,d:string)=>string}> = {
 /* Cross-legged: the mass reads WIDE and LOW — knees splayed out, shins
    crossing in front, feet tucked. Never a tall column. */
 crossed:{label:'Cross-legged',arm:[20,-20],tilt:0,
  legs:(c:string,p:string,d:string)=>`<g class="legs"><ellipse cx="50" cy="126" rx="30" ry="7" fill="rgba(0,0,0,.16)"/>
    <ellipse cx="50" cy="139" rx="37" ry="18" fill="${d}"/>
    <ellipse cx="17" cy="136" rx="13" ry="11.5" fill="${c}"/><ellipse cx="83" cy="136" rx="13" ry="11.5" fill="${c}"/>
    <ellipse cx="17" cy="134" rx="7" ry="5" fill="${d}" opacity=".45"/><ellipse cx="83" cy="134" rx="7" ry="5" fill="${d}" opacity=".45"/>
    <path d="M25 145 q25 13 50 -3" stroke="${d}" stroke-width="11" fill="none" stroke-linecap="round"/>
    <path d="M75 143 q-25 14 -50 -1" stroke="${c}" stroke-width="10" fill="none" stroke-linecap="round"/>
    <ellipse cx="31" cy="151" rx="9.5" ry="6" fill="${p}" stroke="rgba(0,0,0,.18)" stroke-width="1"/>
    <ellipse cx="69" cy="149" rx="9.5" ry="6" fill="${p}" stroke="rgba(0,0,0,.18)" stroke-width="1"/></g>`},
 /* Kneeling on a cushion — knees forward as two bumps, feet behind */
 kneel:{label:'Kneeling',arm:[17,-17],tilt:0,
  legs:(c:string,p:string,d:string)=>`<g class="legs"><ellipse cx="50" cy="126" rx="30" ry="7" fill="rgba(0,0,0,.16)"/>
    <ellipse cx="50" cy="134" rx="30" ry="16" fill="${d}"/>
    <ellipse cx="33" cy="145" rx="15" ry="12" fill="${c}"/><ellipse cx="67" cy="145" rx="15" ry="12" fill="${c}"/>
    <ellipse cx="33" cy="143" rx="8" ry="5.5" fill="${d}" opacity=".45"/><ellipse cx="67" cy="143" rx="8" ry="5.5" fill="${d}" opacity=".45"/>
    <ellipse cx="20" cy="151" rx="8" ry="5" fill="${p}"/><ellipse cx="80" cy="151" rx="8" ry="5" fill="${p}"/></g>`},
 /* Perched on a log — thighs forward, shins hanging, feet on the ground */
 legsOut:{label:'Legs forward',arm:[13,-13],tilt:0,
  legs:(c:string,p:string,d:string)=>`<g class="legs"><ellipse cx="50" cy="126" rx="30" ry="7" fill="rgba(0,0,0,.16)"/>
    <path d="M30 120 q-4 14 -2 22 q1 8 1 14 h18 q-1 -10 0 -18 q1 -10 3 -18z" fill="${d}"/>
    <path d="M70 120 q4 14 2 22 q-1 8 -1 14 h-18 q1 -10 0 -18 q-1 -10 -3 -18z" fill="${d}"/>
    <ellipse cx="34" cy="140" rx="10" ry="8" fill="${c}"/><ellipse cx="66" cy="140" rx="10" ry="8" fill="${c}"/>
    <ellipse cx="34" cy="139" rx="5.5" ry="4" fill="${d}" opacity=".4"/><ellipse cx="66" cy="139" rx="5.5" ry="4" fill="${d}" opacity=".4"/>
    <ellipse cx="36" cy="157" rx="12" ry="6.5" fill="${p}" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
    <ellipse cx="64" cy="157" rx="12" ry="6.5" fill="${p}" stroke="rgba(0,0,0,.2)" stroke-width="1"/></g>`},
 /* Camp chair — knees a touch higher, sitting back into it */
 chair:{label:'Camp chair',arm:[-15,15],tilt:-3,
  legs:(c:string,p:string,d:string)=>`<g class="legs"><ellipse cx="50" cy="126" rx="30" ry="7" fill="rgba(0,0,0,.16)"/>
    <path d="M28 122 q-5 12 -3 20 q1 9 2 16 h18 q-2 -12 -1 -20 q1 -9 3 -16z" fill="${d}"/>
    <path d="M72 122 q5 12 3 20 q-1 9 -2 16 h-18 q2 -12 1 -20 q-1 -9 -3 -16z" fill="${d}"/>
    <ellipse cx="32" cy="138" rx="11" ry="9" fill="${c}"/><ellipse cx="68" cy="138" rx="11" ry="9" fill="${c}"/>
    <ellipse cx="34" cy="158" rx="12.5" ry="6.5" fill="${p}" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
    <ellipse cx="66" cy="158" rx="12.5" ry="6.5" fill="${p}" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
    <path d="M24 128 q26 9 52 0" stroke="${d}" stroke-width="3" fill="none" opacity=".4"/></g>`},
 /* On a rock — one leg folded flat, the other knee up with an arm over it */
 kneeUp:{label:'One knee up',arm:[12,-52],tilt:-2,
  legs:(c:string,p:string,d:string)=>`<g class="legs"><ellipse cx="50" cy="126" rx="30" ry="7" fill="rgba(0,0,0,.16)"/>
    <ellipse cx="38" cy="143" rx="28" ry="15" fill="${d}"/>
    <ellipse cx="16" cy="141" rx="11" ry="9.5" fill="${c}"/>
    <ellipse cx="28" cy="151" rx="9" ry="5.5" fill="${p}"/>
    <path d="M60 120 q16 2 18 18 q2 12 -4 20 l-15 -3 q7 -16 1 -35z" fill="${d}"/>
    <ellipse cx="72" cy="124" rx="11" ry="9" fill="${c}"/>
    <ellipse cx="70" cy="157" rx="11.5" ry="6.5" fill="${p}" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
    <path d="M66 130 q11 7 10 18" stroke="${d}" stroke-width="3" fill="none" opacity=".45"/></g>`},
 /* Stretched out on a towel — hip down, legs off to one side, propped back */
 lounge:{label:'Lounging',arm:[116,-10],tilt:-8,
  legs:(c:string,p:string,d:string)=>`<g class="legs"><ellipse cx="50" cy="126" rx="30" ry="7" fill="rgba(0,0,0,.16)"/>
    <ellipse cx="46" cy="136" rx="26" ry="15" fill="${d}"/>
    <path d="M52 126 q22 6 30 18 q6 9 2 16 l-14 2 q2 -10 -4 -16 q-8 -8 -22 -8z" fill="${d}"/>
    <ellipse cx="74" cy="140" rx="11" ry="9" fill="${c}"/>
    <ellipse cx="86" cy="156" rx="11" ry="6.5" fill="${p}" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
    <ellipse cx="72" cy="152" rx="10" ry="6" fill="${p}"/>
    <path d="M56 132 q20 6 26 16" stroke="${d}" stroke-width="3" fill="none" opacity=".45"/></g>`},
};

/* The place decides how everyone sits. */
export const SEAT_POSE: Record<string, PoseKey> = {
  towel: 'lounge', cushion: 'kneel', log: 'legsOut',
  chair: 'chair', stone: 'kneeUp', mat: 'crossed',
}

/* Legs must read darker than the coat or the whole figure looks like a sack. */
const darker=(h:string)=>{const n=parseInt(h.slice(1),16);const r=Math.max(0,(n>>16)-38),g=Math.max(0,((n>>8)&255)-34),b=Math.max(0,(n&255)-30);
 return '#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('')};

const wrap = (i: number) => ((i % CHARACTERS.length) + CHARACTERS.length) % CHARACTERS.length
export const charOf = (idx: number): Char => CHARACTERS[wrap(idx)]
export const agentColor = (idx: number) => charOf(idx).c
export const personaOf = (idx: number) => charOf(idx).p

/** how a personality behaves: a = attention (how readily they react and look),
    l = laughter (how readily a joke lands). Drives reactions and idle life. */
export const TRAITS: Record<string, { a: number; l: number }> = {
  mischievous: { a: 0.9, l: 0.85 },
  sleepy: { a: 0.25, l: 0.25 },
  dramatic: { a: 0.85, l: 0.5 },
  nervous: { a: 0.8, l: 0.2 },
  serious: { a: 0.6, l: 0.1 },
  chaotic: { a: 0.95, l: 0.9 },
  sarcastic: { a: 0.7, l: 0.7 },
  innocent: { a: 0.7, l: 0.8 },
  suspicious: { a: 1, l: 0.15 },
  chill: { a: 0.35, l: 0.4 },
}
export const traitsOf = (idx: number) => TRAITS[personaOf(idx)] ?? TRAITS.chill

/** `coat:false` renders the head alone, for chat avatars and the picker grid. */
export function agentSVG(idx: number, { coat = true, pose = 'crossed' as PoseKey } = {}) {
  const c = charOf(idx)
  if (!coat) return `<svg viewBox="0 0 100 128" style="overflow:visible;width:100%"><g class="head-g">${c.head()}</g></svg>`
  const P = POSES[pose] ?? POSES.crossed
  return `<svg viewBox="0 0 100 166" style="overflow:visible;width:100%">
    <g class="tilt-g"><g class="body-g">${P.legs(c.coat, c.paw, darker(c.coat))}${c.body()}${ARMS(c.coat, c.paw)}</g>
    <g class="head-g">${c.head()}</g></g></svg>`
}
