// Original, shared picture cues for the home screen and the studio.
const star = '<path fill="#ffdb51" d="M24 3Q27 3 32 15L43 17Q48 18 44 23L35 31L37 42Q37 47 31 44L24 40L14 45Q9 46 10 40L12 30L4 22Q1 17 7 17L17 15Q21 3 24 3Z"/><path stroke="#fff9bd" d="M11 21L19 20L23 12"/>';
const icons = {
  bucket: '<g transform="rotate(38 21 22)"><path d="M7 13H36L33 37Q22 45 10 37Z" fill="#f4cb56"/><path d="M8 14Q8 7 23 7Q37 7 37 14Q37 19 23 19Q8 19 8 14Z" fill="var(--ink-color,#ff66a5)"/><path d="M18 24Q10-6 26 4Q34 6 34 10M12 23L14 33" stroke-width="2.5"/></g><path d="M40 29C38 35 29 42 39 45C50 45 43 35 40 29" fill="var(--ink-color,#ff66a5)" stroke-width="2"/>',
  cast: star + '<path stroke="#dc8322" d="M32 33L32 37"/>',
  makeup: '<g transform="rotate(24 24 24)"><path fill="#ff4c85" d="M17 23V7C17-2 31 6 31 13V23Z"/><path stroke="#ffadc3" d="M21 9V16"/><path fill="#ffda55" d="M15 18H33V29H15Z"/><rect fill="#9f76ed" x="12" y="25" width="24" height="20" rx="4"/><path stroke="#ddcaff" d="M17 30V39"/><path fill="#fff7c0" stroke-width="1.7" d="M25 32Q31 27 30 34L25 39L20 34Q19 27 25 32Z"/></g>',
  hair: '<g transform="rotate(32 24 24)"><path fill="#51dfcd" d="M12 16C12-1 36-1 36 16V21Q36 28 29 30V40C29 47 19 47 19 40V30Q12 28 12 21Z"/><rect x="16" y="7" width="16" height="20" rx="8" fill="#ff9bca" stroke-width="2"/><path stroke-width="3" d="M21 14h0m6 0h0m-6 6h0m6 0h0"/><path stroke="#fff" d="M23 34V39"/></g><path stroke="#de7087" d="M5 8h8m-4-4v8"/>',
  clothes: '<path fill="#ff79af" d="M14 4H19Q24 13 29 4H34L37 13L31 17L31 21Q40 26 44 39Q24 50 4 39Q8 26 17 21V17L11 13Z"/><path fill="#ffe096" d="M16 17H32V23H16Z"/><path stroke="#fff" d="M16 30L13 36M21 34L20 38"/><circle cx="24" cy="20" r="3.6" fill="#fff2bd" stroke-width="2"/>',
  accs: '<path fill="#ffce4b" d="M8 34L4 11L16 21L24 5L32 21L44 11L40 34Z"/><rect x="7" y="33" width="34" height="8" rx="3" fill="#ffef96"/><path fill="#ff7da7" d="M24 18L29 24L24 30L19 24Z" stroke-width="2"/><g fill="#fff3a1"><circle cx="5" cy="11" r="3"/><circle cx="24" cy="6" r="3"/><circle cx="43" cy="11" r="3"/></g>',
  draw: '<path fill="#ffdc8a" d="M6 29C-1 12 19-2 35 6C47 11 49 30 38 30C29 26 26 32 29 36C34 47 12 46 6 29Z"/><g stroke="none"><circle cx="13" cy="18" r="4.6" fill="#ff507a"/><circle cx="24" cy="11.5" r="4" fill="#9856e8"/><circle cx="13" cy="29" r="4" fill="#17b7bd"/></g><path d="M27 25L40 8Q44 4 46 10L34 30Z" fill="#95f4db"/><path d="M18 36C23 32 20 25 28 24Q36 25 34 31Q31 38 18 36Z" fill="#fc6e9c"/><path stroke="#fff1f6" stroke-width="2" d="M30 30L27 32"/>',
  pets: '<path fill="#fff1d4" d="M6 26Q6 7 24 7Q42 7 42 26Q44 43 24 43Q4 43 6 26Z"/><path fill="#c27a56" d="M17 8Q6 2 3 16Q-1 32 8 28Q15 24 17 8ZM31 8Q42 2 45 16Q49 32 40 28Q33 24 31 8Z"/><path fill="#ff82a8" d="M20 33V36C20 42 28 42 28 36V33Z" stroke-width="2"/><path d="M16 23V25M32 23V25" stroke-width="4.3"/><path d="M22 28H26L24 30ZM17 32Q20 36 24 31Q28 36 31 32" stroke-width="2.5"/><path stroke="#fc9d94" d="M11 30h3m20 0h3"/>',
  home: '<path fill="#ffe59d" d="M8 20V40Q8 43 12 43H36Q40 43 40 40V20L24 6Z"/><path fill="#ff88b3" d="M3 20L22 4Q24 2 27 5L45 20Q47 27 40 26L24 12L8 26Q1 27 3 20Z"/><path fill="#b494ff" d="M18 43V32Q18 23 25 24Q31 24 31 32V43Z"/>',
  undo: '<path fill="#77ddd8" d="M20 14H26C41 14 46 27 39 39Q34 46 30 41Q28 39 32 34C36 24 28 23 20 23V31L4 18L20 5Z"/>',
  more: '<g fill="#9662e1"><circle cx="8" cy="24" r="5"/><circle cx="24" cy="24" r="5"/><circle cx="40" cy="24" r="5"/></g>',
  down: '<path d="M10 17L24 31L38 17" stroke="currentColor" stroke-width="7"/>',
  dice: '<g transform="rotate(14 24 24)"><rect x="6" y="6" width="36" height="36" rx="9" fill="#cdb7ff"/><path stroke="#fff" stroke-width="2" d="M11 20V15Q11 11 16 11H34"/><path stroke-width="6.5" d="M16 16h0M32 16h0M16 32h0M32 32h0M24 24h0"/></g>',
  cup: '<path fill="#ffc749" d="M14 10H4Q4 25 18 26M34 10H44Q44 25 30 26M20 29L19 38H13V44H35V38H29L28 29"/><path fill="#ffdc63" d="M11 5H37C37 21 36 31 24 31S11 21 11 5Z"/><path fill="#ff8f9f" d="M24 14C17 6 12 16 24 23C36 16 31 6 24 14Z" stroke-width="2"/>',
  camera: '<path fill="#b89bfd" d="M4 16Q4 12 8 12H14L17 6H31L34 12H40Q44 12 44 16V36Q44 41 39 41H9Q4 41 4 36Z"/><circle cx="24" cy="26" r="10" fill="#fffcfe"/><circle cx="24" cy="26" r="5" fill="#7adce5" stroke="none"/>',
};
for (const on of [false,true]) {
  icons[on ? "zoomIn" : "zoomOut"] = '<circle cx="20" cy="20" r="15" fill="#f6edff"/><path d="M31 31L42 42" stroke-width="7"/><path d="M13 20h14' + (on ? 'M20 13v14' : '') + '" stroke-width="4"/>';
  icons[on ? "sound" : "muted"] = '<path fill="#c7aeff" d="M5 17H13L25 6V42L13 31H5Z"/>' +
    (on ? '<path d="M32 17Q39 24 32 31M38 11Q50 24 38 37"/>' : '<path d="M33 18L44 30M33 30L44 18" stroke="#d23268" stroke-width="4"/>');
}

export function setIcon(el, id) {
  el.dataset.icon = id;
  el.innerHTML = '<svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="#502e69" stroke-width="3.1" stroke-linejoin="round" stroke-linecap="round">' + icons[id] + '</svg>';
}
export function drawIcons() {
  for (const el of document.querySelectorAll("[data-icon]")) setIcon(el, el.dataset.icon);
}
