/* The stickers of the team rooms (migration 0039): our own drawings, no faces. key = what the database keeps (a-z only).
   t = the words on it (page text, so it is read aloud and uses the site font); svg = a 96x96 drawing. */
window.YB_STICKERS = (function () {
  'use strict';
  var star = function (cx, cy, r, fill) {
    var p = []; for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; p.push((cx + q * Math.cos(a)).toFixed(1) + ',' + (cy + q * Math.sin(a)).toFixed(1)); }
    return '<polygon points="' + p.join(' ') + '" fill="' + fill + '" stroke="' + fill + '" stroke-width="2" stroke-linejoin="round"/>';
  };
  var disc = function (c) { return '<circle cx="48" cy="48" r="42" fill="' + c + '"/>'; };
  return [
    { k: 'salam', t: 'السلام عليكم', svg: disc('#0f766e') + '<path d="M58 22a28 28 0 1 0 16 44A24 24 0 1 1 58 22Z" fill="#fde68a"/>' + star(66, 40, 9, '#fff') },
    { k: 'mashaallah', t: 'ما شاء الله', svg: disc('#fef3c7') + star(48, 50, 30, '#f59e0b') + star(20, 26, 7, '#0f766e') + star(78, 26, 7, '#0f766e') },
    { k: 'barak', t: 'بارك الله فيك', svg: disc('#d1fae5') + '<path d="M48 74S20 58 20 39a14 14 0 0 1 28-4 14 14 0 0 1 28 4c0 19-28 35-28 35Z" fill="#059669"/><path d="M29 38a7 7 0 0 1 8-6" stroke="#a7f3d0" stroke-width="4" fill="none" stroke-linecap="round"/>' },
    { k: 'jazak', t: 'جزاك الله خيرًا', svg: disc('#ffe4e6') + '<path d="M48 54v28M48 72c-10 0-15-5-16-12 10 0 15 5 16 12Zm0-3c10 0 15-5 16-12-10 0-15 5-16 12Z" stroke="#15803d" stroke-width="4" fill="#4ade80" stroke-linejoin="round"/><g fill="#e11d48"><circle cx="48" cy="22" r="9"/><circle cx="60" cy="31" r="9"/><circle cx="56" cy="45" r="9"/><circle cx="40" cy="45" r="9"/><circle cx="36" cy="31" r="9"/></g><circle cx="48" cy="35" r="7" fill="#fde68a"/>' },
    { k: 'ahsant', t: 'أحسنت', svg: disc('#dbeafe') + '<path d="M32 12h14l6 24-12 4-14-22Z" fill="#dc2626"/><path d="M64 12H50l-6 24 12 4 14-22Z" fill="#ef4444"/><circle cx="48" cy="58" r="23" fill="#f59e0b"/><circle cx="48" cy="58" r="17" fill="#fcd34d"/>' + star(48, 59, 11, '#fff') },
    { k: 'mabrook', t: 'مبارك', svg: disc('#ede9fe') + '<path d="M32 26H20c0 15 6 21 15 22M64 26h12c0 15-6 21-15 22" stroke="#d97706" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M30 20h36v18c0 13-8 20-18 20s-18-7-18-20Z" fill="#fbbf24"/><path d="M44 57h8v10h-8z" fill="#d97706"/><rect x="33" y="66" width="30" height="9" rx="3" fill="#7c3aed"/>' + star(48, 37, 9, '#fff') },
    { k: 'goal', t: 'هدف!', svg: disc('#dcfce7') + '<path d="M16 72V28h64v44M27 28v44M38 28v44M48 28v44M58 28v44M69 28v44M16 40h64M16 52h64M16 64h64" stroke="#86efac" stroke-width="2" fill="none"/><path d="M16 74V27h64v47" stroke="#fff" stroke-width="5" fill="none" stroke-linejoin="round"/><circle cx="48" cy="60" r="18" fill="#fff" stroke="#1f2937" stroke-width="3"/><path d="m48 51 8 6-3 9H43l-3-9Z" fill="#1f2937"/><path d="M48 51v-8M56 57l8-3M53 66l5 7M43 66l-5 7M40 57l-8-3" stroke="#1f2937" stroke-width="3" stroke-linecap="round"/>' },
    { k: 'checkmate', t: 'كش ملك', svg: disc('#e2e8f0') + '<path d="M30 20h8v7h6v-7h8v7h6v-7h8v17l-6 6v18H36V43l-6-6Z" fill="#334155"/><rect x="29" y="60" width="38" height="8" rx="2" fill="#0f766e"/><rect x="24" y="68" width="48" height="9" rx="3" fill="#334155"/>' },
    { k: 'hifz', t: 'وقت الحفظ', svg: disc('#ccfbf1') + '<path d="M48 34c-8-6-19-7-30-5v36c11-2 22-1 30 5 8-6 19-7 30-5V29c-11-2-22-1-30 5Z" fill="#fff" stroke="#0f766e" stroke-width="4" stroke-linejoin="round"/><path d="M48 34v36" stroke="#0f766e" stroke-width="4"/><path d="M26 40c5 0 10 1 14 3M26 49c5 0 10 1 14 3M70 40c-5 0-10 1-14 3M70 49c-5 0-10 1-14 3" stroke="#f59e0b" stroke-width="3" fill="none" stroke-linecap="round"/>' },
    { k: 'meet', t: 'موعدنا قريب', svg: disc('#ffedd5') + '<circle cx="48" cy="50" r="27" fill="#fff" stroke="#ea580c" stroke-width="5"/><path d="M48 33v18l11 7" stroke="#0f766e" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 28l9-9M74 28l-9-9" stroke="#ea580c" stroke-width="6" stroke-linecap="round"/>' },
    { k: 'onway', t: 'في الطريق', svg: disc('#e0f2fe') + '<path d="M14 72c20-6 48-6 68 0" stroke="#94a3b8" stroke-width="4" fill="none" stroke-linecap="round"/><g stroke="#0369a1" stroke-width="4.5" fill="none" stroke-linejoin="round" stroke-linecap="round"><circle cx="29" cy="56" r="12"/><circle cx="67" cy="56" r="12"/><path d="M29 56l10-20h20l8 20M39 36l9 20h-19M48 56l11-20M59 36l-3-8h8M34 32h10"/></g>' },
    { k: 'hader', t: 'حاضر', svg: disc('#16a34a') + '<path d="m27 50 15 15 28-32" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' }
  ];
})();
