'use strict';
// Checks the translation catalog (i18n.js) against the strings the interface uses.
//   node i18n-check.js                 report strings without every language (exit 1 if any)
//   node i18n-check.js --extract FILE  write the strings as [{en, es}] for translation
//   node i18n-check.js --merge SRC lang.json…  rebuild i18n.js's catalog from SRC ([{en, es}]) and {en: text} files named <lang>.json
const fs = require('fs'), path = require('path');
const here = __dirname;
const S = "'((?:[^'\\\\]|\\\\.)*)'";
const unquote = s => eval("'" + s + "'");

function strings() {
  const desk = fs.readFileSync(path.join(here, 'desk.js'), 'utf8'), menu = fs.readFileSync(path.join(here, 'menu3.js'), 'utf8');
  const out = new Map(), add = (en, es) => { if (en.trim() && !out.has(en)) out.set(en, es); };
  let m, re = new RegExp('\\bloc\\(\\s*' + S + '\\s*,\\s*' + S + '\\s*\\)', 'g');
  while ((m = re.exec(desk))) add(unquote(m[1]), unquote(m[2]));
  re = new RegExp("\\.t\\(\\s*" + S + "\\s*,[^,]+,\\s*" + S + "\\s*\\)", 'g'); // fspyI18n.t('en', lang, 'es')
  while ((m = re.exec(desk))) add(unquote(m[1]), unquote(m[2]));
  const w = desk.indexOf('const words=['), we = desk.indexOf('\n];', w), words = desk.slice(w, we);
  re = new RegExp('\\[\\s*' + S + '\\s*,\\s*' + S + '\\s*\\]', 'g');
  while ((m = re.exec(words))) add(unquote(m[2]), unquote(m[1]));
  re = new RegExp('\\b(?:tr|item)\\(\\s*' + S + '\\s*,\\s*' + S, 'g');
  while ((m = re.exec(menu))) add(unquote(m[1]), unquote(m[2]));
  const es = menu.match(/const es=(\{[^}]*\})/);
  if (es) { const o = eval('(' + es[1] + ')'); for (const k in o) add(k, o[k]); }
  ['English', 'Español'].forEach(k => out.delete(k));
  return out;
}
const I18N = require('./i18n.js');
const langs = I18N.CODES.filter(c => c !== 'en');
const args = process.argv.slice(2);

if (args[0] === '--extract') {
  const list = [...strings()].map(([en, es]) => ({ en, es }));
  fs.writeFileSync(args[1], JSON.stringify(list, null, 1));
  console.log(list.length + ' strings written to ' + args[1]);
} else if (args[0] === '--merge') {
  const src = JSON.parse(fs.readFileSync(args[1], 'utf8')), catalog = {};
  src.forEach(x => { catalog[x.en] = { es: x.es }; });
  args.slice(2).forEach(file => {
    const lang = path.basename(file, '.json'), map = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (langs.indexOf(lang) < 0) throw new Error('Unknown language file ' + file);
    for (const en in map) if (catalog[en]) catalog[en][lang] = map[en];
  });
  const body = '{\n' + Object.keys(catalog).map(en => '    ' + JSON.stringify(en) + ': ' + JSON.stringify(catalog[en])).join(',\n') + '\n  }';
  const file = path.join(here, 'i18n.js'), text = fs.readFileSync(file, 'utf8');
  const a = text.indexOf('/*CATALOG-START*/'), b = text.indexOf('/*CATALOG-END*/');
  fs.writeFileSync(file, text.slice(0, a + 17) + body + text.slice(b));
  console.log(Object.keys(catalog).length + ' entries merged into i18n.js');
} else {
  const missing = [];
  for (const [en, es] of strings()) {
    const e = I18N.CATALOG[en] || {};
    const lack = langs.filter(l => !(l === 'es' ? es || e.es : e[l]));
    if (lack.length) missing.push(lack.join(',') + '  ' + en);
  }
  // Placeholders must survive translation.
  const broken = [];
  for (const en in I18N.CATALOG) {
    const need = (en.match(/\{\d\}/g) || []).sort().join();
    for (const l in I18N.CATALOG[en]) if (((I18N.CATALOG[en][l] || '').match(/\{\d\}/g) || []).sort().join() !== need) broken.push(l + '  ' + en);
  }
  if (missing.length || broken.length) {
    if (missing.length) console.log('Missing translations (' + missing.length + '):\n  ' + missing.slice(0, 40).join('\n  '));
    if (broken.length) console.log('Placeholders changed:\n  ' + broken.join('\n  '));
    process.exit(1);
  }
  console.log('PASS: every interface string has ' + I18N.LANGUAGES.map(l => l[1]).join(', ') + '.');
}
