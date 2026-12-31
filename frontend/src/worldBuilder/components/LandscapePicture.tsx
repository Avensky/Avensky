import { useId } from "react";

// Static miniatures keep the catalogue independent of the editor camera.
export function LandscapePicture({scene}:{scene:"alpine"|"lake"|"river"|"hills"|"forest"|"water"|"cut"|"road"|"rail"|"tunnel"|"bridge"|"trolley"}) {
  const id=useId(), fill=(name:string)=>"url(#"+id+name+")";
  const river=scene==="river" || scene==="cut";
  const water=river || scene==="lake" || scene==="water" || scene==="bridge";
  const road=!["alpine","hills","water","forest","cut","bridge"].includes(scene);
  const pine=(x:number,y:number,h:number,key:number)=><g key={key} transform={"translate("+x+" "+y+") scale("+h/100+")"}>
    <path fill="#463930" d="M-3 0V-73H3V0Z"/>
    <path fill="#163c36" d="M0-100L-17-56L-11-58L-25-28L-18-31L-31-8L0-15L30-8L18-32L24-29L11-59L16-55Z"/>
    <path fill="#628048" d="M0-100L-17-56L-5-65L-25-28L-6-40L-31-8L-4-21Z"/>
  </g>;
  return <svg viewBox="0 0 300 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true" width="100%" height="100%">
    <defs>
      <linearGradient id={id+"sky"} x2="0" y2="1"><stop stopColor="#5689a6"/><stop offset=".52" stopColor="#f8dfaa"/></linearGradient>
      <linearGradient id={id+"lake"} x2=".3" y2="1"><stop stopColor="#8bc0bd"/><stop offset="1" stopColor="#174663"/></linearGradient>
      <linearGradient id={id+"hill"} x2=".18" y2="1"><stop stopColor="#9da35a"/><stop offset="1" stopColor="#264735"/></linearGradient>
    </defs>
    <rect width="300" height="210" fill={fill("sky")}/>
    <circle cx="79" cy="45" r="19" fill="#fff2c3"/>
    <path fill="#789498" d="M0 84L57 52 93 79 170 17 240 74 300 51V121H0Z"/>
    <path fill="#d6e4d9" d="M130 49L170 17 205 45 178 35 171 43 164 32Z"/>
    <path fill="#485f56" d="M0 21L35 46 53 44 86 79 126 88 170 77 193 55 222 54 252 9 300 35V166H0Z"/>
    <path fill="#778374" d="M197 94L231 50 252 9 267 18 249 60 256 51 247 88Z"/>
    <path fill={fill("hill")} d="M0 82Q92 108 147 96T300 77V210H0Z"/>
    {Array.from({length:30},(_,i)=>pine(i*11-7,104+Math.sin(i/4)*7,18+(i*13)%26,i))}
    {water && (river ? <path fill={fill("lake")} d="M113 97C241 109 16 130 119 146Q240 159 160 210H25Q150 167 72 153C-10 122 218 109 107 97Z"/> :
      <path fill={fill("lake")} d="M0 104Q145 100 194 118Q86 138 143 167L201 210H0Z"/>)}
    {scene==="alpine" && <g>
      <path fill="#aeb4a9" d="M187 105V90A26 26 0 0 1 239 90V105Z"/>
      <path fill="#13282b" d="M193 105V90A20 20 0 0 1 233 90V105Z"/>
      <path stroke="#ffc473" strokeWidth="3" d="M202 79L208 86M224 79L218 86"/>
      <path fill="#bab7a2" d="M205 99C202 111 58 98 56 128C53 165 231 128 92 210H257C365 119 65 149 83 126C95 112 231 119 221 99Z"/>
      <path fill="#3b434c" d="M208 99C204 112 62 101 61 128C59 161 244 125 106 210H246C351 124 60 151 78 126C91 109 225 118 218 99Z"/>
      <path fill="none" stroke="#efbd59" strokeWidth="3" d="M213 99C214 115 79 105 70 126C60 152 295 124 176 210"/>
      {pine(95,188,48,75)}{pine(54,192,70,76)}{pine(246,134,48,77)}
    </g>}
    {scene==="tunnel" && <g><path fill="#66695f" d="M112 112V85A51 51 0 0 1 214 85V112Z"/>
      <path fill="#172325" stroke="#afb2a2" strokeWidth="5" d="M128 112V87A35 35 0 0 1 198 87V112Z"/>
      <path stroke="#ffc473" strokeWidth="3" d="M144 68L156 80M182 68L170 80"/></g>}
    {road && <g>
      <path fill="#acac9e" d="M155 102C289 126 115 133 101 210H284C158 144 332 129 170 102Z"/>
      <path fill="#384049" d="M157 102C292 128 121 135 110 210H273C152 141 326 129 168 102Z"/>
      <path stroke="#efbd59" strokeWidth="3" fill="none" d="M162 102C299 128 131 139 190 210"/>
      {scene==="trolley" && <path fill="none" stroke="#c7ccca" strokeWidth="4" d="M159 102C296 128 129 139 140 210M165 102C310 128 144 139 239 210"/>}
    </g>}
    {scene==="bridge" && <g stroke="#d2bf9b" fill="none"><path strokeWidth="9" d="M-5 147L302 98M65 136V191M208 113V179"/>
      <path strokeWidth="5" d="M65 136V52M208 113V38"/><path strokeWidth="3" d="M-8 128L65 52Q140 159 208 38L310 91"/></g>}
    {scene==="rail" && <g stroke="#d6dfdd"><path stroke="#747f80" strokeWidth="9" d="M36 132V206M115 123V172M185 117V143"/>
      <path strokeWidth="19" d="M-8 148L199 115"/><path stroke="#84959c" strokeWidth="5" d="M-8 150L199 117"/></g>}
    {scene!=="rail" && scene!=="water" && pine(21,181,144,70)}
    {pine(288,161,scene==="forest"?156:106,71)}
    {scene==="forest" && [51,97,155,213,264].map((x,i)=>pine(x,213-i*4,110+i%3*26,i))}
  </svg>;
}
