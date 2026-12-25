'use strict';
/* NEON DEFENSE client build (Phase 0)
 * src/client/* を結合して public/index.html と apps-script/index.html を生成する。
 * 配信形は従来どおり単一HTML（Apps ScriptのGitHub取得互換を維持）。
 * 使い方: node tools/build-client.js [--check]
 *   --check: 生成せず、現行ファイルと生成結果が一致するかだけ確認する。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const release = JSON.parse(fs.readFileSync(path.join(ROOT, 'release.json'), 'utf8'));

function build() {
  const tpl = fs.readFileSync(path.join(ROOT, 'src/client/index.template.html'), 'utf8');
  const style = fs.readFileSync(path.join(ROOT, 'src/client/style.css'), 'utf8').replace(/\n$/, '');
  const jsFiles = release.clientFiles.filter(f => f.startsWith('src/client/js/'));
  const js = jsFiles.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\n$/, '')).join('\n');
  let html = tpl.replace('/*__STYLE__*/', () => style).replace('/*__CLIENT_JS__*/', () => js);
  html = html.replace(/__RELEASE__/g, release.release).replace(/__PROTOCOL_VERSION__/g, String(release.protocolVersion));
  const apps = html
    .replace("<script>window.GAME_SERVER_URL = window.GAME_SERVER_URL || '';</script>",
      "<script>window.GAME_SERVER_URL = 'https://web-toilet-td-production.up.railway.app';window.GAME_FORCE_POLLING = true;</script>")
    .replace(/src="\/vendor\//g, 'src="https://web-toilet-td-production.up.railway.app/vendor/')
    .replace('src="/socket.io/socket.io.js"', 'src="https://web-toilet-td-production.up.railway.app/socket.io/socket.io.js"');
  return { 'public/index.html': html, 'apps-script/index.html': apps };
}

if (require.main === module) {
  const out = build();
  const check = process.argv.includes('--check');
  let ok = true;
  for (const [rel, content] of Object.entries(out)) {
    const p = path.join(ROOT, rel);
    const cur = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
    const same = cur === content;
    const md5 = crypto.createHash('md5').update(content).digest('hex');
    console.log(`${rel}: ${content.length} bytes md5=${md5} ${same ? '(unchanged)' : check ? '(DIFF)' : '(written)'}`);
    if (!same) { ok = false; if (!check) fs.writeFileSync(p, content); }
  }
  if (check && !ok) process.exit(1);
}
module.exports = { build };
