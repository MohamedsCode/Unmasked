/**
 * Inline copies of public/unmasked.svg and public/trace.svg, split into parts
 * the game hub animates: the mask's eyes glance and blink, the fingerprint's
 * ridges draw in. Decorative only.
 */

export const unmaskedArt = `<svg class="art-svg" viewBox="0 0 420 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs>
    <pattern id="um-lines" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
      <path d="M0 0V6" stroke="#240e08" stroke-width="2"/>
    </pattern>
    <clipPath id="um-eyes"><path d="M108 72Q165 77 185 103Q135 113 108 72M312 72Q255 77 235 103Q285 113 312 72"/></clipPath>
  </defs>
  <rect width="420" height="180" fill="#ff633f"/>
  <path class="art-hatch" fill="url(#um-lines)" d="M0 0h168L0 103zM420 180H253l167-103z"/>
  <g transform="rotate(-9 210 90)">
    <path fill="#161517" d="M-25 16L185 54 210 68 235 54 445 16 353 74 403 67 307 111Q268 150 229 123L210 109 191 123Q152 150 113 111L17 67 67 74Z"/>
    <g class="mask-eyes">
      <path fill="#ffefe1" d="M108 72Q165 77 185 103Q135 113 108 72M312 72Q255 77 235 103Q285 113 312 72"/>
      <g clip-path="url(#um-eyes)">
        <path class="mask-pupils" fill="#161517" d="M138 78a16 16 0 1 0 32 8M250 86a16 16 0 1 0 32-8"/>
      </g>
    </g>
  </g>
</svg>`;

const ridges = [
  'M210 79q0 83-41 127M198 105q-3 57-55 110M197 87C197 56 223 60 223 80Q225 170 183 214',
  'M115 218Q186 161 184 80C184 44 236 42 236 80L235 109M233 130Q229 170 204 210',
  'M103 210Q171 158 171 80C171 23 249 29 249 80Q251 157 221 208',
  'M90 205Q140 174 154 113M158 92C150 2 262 4 262 80Q265 161 238 211',
  'M70 201Q145 160 145 80C145 -10 275 -10 275 80L274 106M273 126Q270 173 253 209',
  'M57 194Q132 158 132 80C132 -26 288 -26 288 80Q292 151 267 211',
  'M42 187Q119 153 119 80C119 -46 301 -46 301 80Q303 153 281 211',
  'M26 180Q106 150 106 80Q106 2 185 -22M268 -12Q316 20 314 90T296 210',
];

export const traceArt = `<svg class="art-svg" viewBox="0 0 420 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs>
    <pattern id="tr-dots" width="6" height="6" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" fill="#173f36"/>
    </pattern>
  </defs>
  <rect width="420" height="180" fill="#82ddbe"/>
  <path class="art-hatch" fill="url(#tr-dots)" d="M0 180V25L137 180zM420 0v155L283 0z"/>
  <g transform="rotate(24 210 90)" fill="none" stroke="#121e1d" stroke-width="7" stroke-linecap="round">
    ${ridges.map((d, i) => `<path class="ridge" pathLength="1" style="--r:${i}" d="${d}"/>`).join('')}
  </g>
</svg>`;
