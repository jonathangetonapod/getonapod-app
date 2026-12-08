/** The hero illustration: two microphones facing each other over five guest slots. */
export const SprintHeroArt = () => (
  <svg viewBox="0 0 586 522" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="recording-graphic-title">
  <title id="recording-graphic-title">Two microphones facing each other, with five slots for guest recordings</title>
  <defs>
   <pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#c5a589" strokeOpacity=".15" strokeWidth="1"/></pattern>
   <pattern id="mesh" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M-2 2L2-2m-1 6L5 0M3 7L7 3M0 0l5 5m-7-2l4 4m1-9l4 4" fill="none" stroke="#ded0b5" strokeOpacity=".43" strokeWidth=".65"/></pattern>
   <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0l4 4" stroke="#2e211b" strokeOpacity=".5" strokeWidth=".6"/></pattern>
   <linearGradient id="gBody" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#6d6252"/><stop offset=".19" stopColor="#35312a"/><stop offset=".55" stopColor="#24211c"/><stop offset=".87" stopColor="#13110f"/><stop offset="1" stopColor="#665043"/></linearGradient>
   <linearGradient id="gHead" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#c2ae8f"/><stop offset=".31" stopColor="#574b3e"/><stop offset=".56" stopColor="#342d25"/><stop offset="1" stopColor="#15130f"/></linearGradient>
   <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".64" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
   <clipPath id="disc"><circle cx="293" cy="261" r="170"/></clipPath>
   <g id="mic">
     <path d="M-122 8h35v-16h-35q-5 0-5 5v6q0 5 5 5Z" fill="#161411" stroke="#98816a" strokeWidth="1.2"/>
     <path d="M-93 14l89 9 20 1 1-48-21 1-89 9q-6 1-6 7V7q0 6 6 7Z" fill="url(#gBody)" stroke="#b7a88c" strokeWidth="1.8"/>
     <path d="M-91-10l82-8m-81 27 81 8" stroke="#8e7c66" opacity=".55" fill="none"/>
     <path d="M-83-15v30m4-30v30m55-36v42" fill="none" stroke="#171613" strokeWidth="2"/>
     <path d="M-42 22v16q0 14 14 19l13 4q5 2 5 8v24h14V66q0-11-11-16l-13-4q-8-3-8-11V22z" fill="#1b1916" stroke="#b7a88c" strokeWidth="1.4"/>
     <rect x="-17" y="78" width="29" height="14" rx="3" fill="#2c2820" stroke="#aa9375" strokeWidth="1.2"/>
     <path d="M-13-24q4-8 15-10h64q30 1 30 33v2q0 32-30 33H2q-11-2-15-10z" fill="url(#gHead)" stroke="#c4ad8e" strokeWidth="1.9"/>
     <path d="M-11-24q4-7 14-9h62q29 1 29 32v2q0 31-29 32H3q-10-2-14-9z" fill="url(#mesh)"/>
     <path d="M2-34v68m12-68v68m43-68v68m14-67q7 33 0 66" fill="none" stroke="#d0b797" strokeOpacity=".54" strokeWidth="1"/>
     <path d="M-11-17h91m-91 33h91" fill="none" stroke="#ceba99" strokeOpacity=".30"/>
     <path d="M-10 0h104" stroke="#211b17" strokeOpacity=".66" strokeWidth="2"/>
     <path d="M-15-23v46m4-43v40" stroke="#241f19" strokeWidth="2"/><path d="M-48-2h11" stroke="#ee8151" strokeWidth="1.5"/>
   </g>
  </defs>
  <rect width="586" height="522" fill="#211e19"/>
  <rect x="1" y="1" width="584" height="520" fill="url(#grid)" stroke="#382e26"/>
  <path d="M22 65H564M22 455H564" stroke="#ad9680" strokeOpacity=".52"/>
  <path d="M22 65V455m542-390v390" stroke="#ad9680" strokeOpacity=".27"/>
  <circle cx="293" cy="261" r="189" fill="none" stroke="#a97156" strokeOpacity=".64" strokeDasharray="1 7"/>
  <circle cx="293" cy="261" r="181" fill="none" stroke="#a97156" strokeOpacity=".62"/>
  <circle cx="293" cy="261" r="170" fill="#ff6739"/>
  <circle cx="293" cy="261" r="164" fill="none" stroke="#2f2921" strokeOpacity=".65"/>
  <g clipPath="url(#disc)">
   <path d="M80 323h421v82H80z" fill="url(#hatch)" opacity=".26"/>
   <g fill="none" stroke="#44271d" opacity=".46"><ellipse cx="293" cy="261" rx="145" ry="170"/><ellipse cx="293" cy="261" rx="108" ry="170"/><ellipse cx="293" cy="261" rx="60" ry="170"/><path d="M293 91v340m-176-85h352m-352-42h352m-352-43h352m-352-43h352m-352-42h352"/><path d="M80 143h426m-426 236h426" strokeDasharray="3 4"/></g>
   <path d="M110 261h56l12-22 12 42 12-28 13 8h32l12-19 11 37 12-67 12 97 12-81 12 56 12-38 12 15h17l12-27 12 53 12-34 12 8h69" fill="none" stroke="#ffe4ca" opacity=".64" strokeWidth="2"/>
  </g>
  <path d="M22 261H564M293 66v389" stroke="#ddc3a5" strokeOpacity=".45" strokeDasharray="2 7"/>
  <path d="M40 426c23-19 34-67 62-77l24-9" transform="translate(-1 8)" fill="none" stroke="#100e0c" strokeWidth="9"/><path d="M40 426c23-19 34-67 62-77l24-9" transform="translate(-1 8)" fill="none" stroke="#66503c" strokeWidth="2"/>
  <path d="M546 110c-18 15-22 53-52 68l-21 12" fill="none" stroke="#100e0c" strokeWidth="8"/><path d="M546 110c-18 15-22 53-52 68l-21 12" fill="none" stroke="#66503c" strokeWidth="2"/>
  <g opacity=".35"><use href="#mic" transform="translate(167 333) rotate(-29) scale(1.18)" fill="black"/><use href="#mic" transform="translate(425 221) rotate(151) scale(1.16)" fill="black"/></g>
  <use href="#mic" transform="translate(161 322) rotate(-29) scale(1.18)"/>
  <use href="#mic" transform="translate(420 210) rotate(151) scale(1.16)"/>
  <path d="M118 171h29l35 29m254 165h-32l-35-30" fill="none" stroke="#fbe1be" strokeWidth="1" strokeOpacity=".87"/>
  <circle cx="182" cy="200" r="2.5" fill="#fbe1be"/><circle cx="369" cy="335" r="2.5" fill="#fbe1be"/>
  <g fontFamily="ui-monospace,Consolas,monospace" fill="#fff2d8" fontSize="12" fontWeight="600" letterSpacing="1.1">
   <text x="23" y="41">THE RECORDING ROOM</text><circle cx="497" cy="36" r="4" fill="#ff6739"/><text x="510" y="41">ON MIC</text>
   <text x="30" y="175">CH.1 / HOST</text><text x="448" y="369">CH.2 / GUEST</text>
   <text x="23" y="492">SPRINT TARGET</text>
   <g fill="#ff6739"><rect x="309" y="472" width="43" height="29"/><rect x="362" y="472" width="43" height="29"/><rect x="415" y="472" width="43" height="29"/><rect x="468" y="472" width="43" height="29"/><rect x="521" y="472" width="43" height="29"/></g>
   <g fill="#201a15" textAnchor="middle"><text x="330.5" y="491">01</text><text x="383.5" y="491">02</text><text x="436.5" y="491">03</text><text x="489.5" y="491">04</text><text x="542.5" y="491">05</text></g>
  </g>
  <rect x="1" y="1" width="584" height="520" filter="url(#grain)" opacity=".13" style={{ mixBlendMode: 'soft-light', pointerEvents: 'none' }}/>
  </svg>
)
