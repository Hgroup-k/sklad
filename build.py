"""Собирает отдельную версию склада: standalone/index.html из ../sklad.html (исходник артефакта).
Запуск: python3 build.py. Код страницы не меняется: shim.js подменяет window.claude на Firebase."""
import re, pathlib, datetime, hashlib
here = pathlib.Path(__file__).parent
src = ((here / 'sklad-artifact.html') if (here / 'sklad-artifact.html').exists() else (here.parent / 'sklad.html')).read_text(encoding='utf8')
# убрать обёртку артефакта, если она есть
src = re.sub(r'^<!doctype html><html><head>.*?</head><body>\n?', '', src, count=1, flags=re.S)
src = re.sub(r'\n?</body></html>\s*$', '', src)
src = src.replace('<title>Общий учёт</title>\n', '', 1)
# текст правил базы — владелец может скопировать его кнопкой, если в Firebase стоят старые правила
import json as _json
src = src.replace("'__RULES_TEXT__'", _json.dumps((here / 'firestore.rules').read_text(encoding='utf8')), 1)
src = src.replace('<meta name="claude:viewport-fit-sides" content="cover">\n', '', 1)
# кнопка установки Claude-версии здесь не нужна
src = src.replace('<button type="button" class="ghost" id="install-app" hidden style="font-size:12px;padding:4px 10px;margin-left:4px">Установить как программу</button>', '')
V = '10.12.2'
H = hashlib.md5((here/'shim.js').read_bytes()+(here/'firebase-config.js').read_bytes()+src.encode()).hexdigest()[:8]
VER = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2))).strftime('%d.%m %H:%M')
head = f'''<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Общий учёт</title>
<meta name="theme-color" content="#2e6a6c">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Общий учёт">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<style>body{{margin:0}}
html:not(.sa-in) body>*:not(#auth-gate):not(#net-note){{visibility:hidden!important}}
#auth-gate{{position:fixed;inset:0;z-index:2147483000;background:var(--bg,#f4f6f6);display:grid;place-items:center;padding:16px}}
#sa-access{{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.35);display:grid;place-items:center;padding:16px;overflow:auto}}
.ag-card{{background:var(--surface,#fff);border:1px solid var(--line,#d9e0e1);border-radius:10px;padding:24px;max-width:420px;width:100%;text-align:center;display:grid;gap:12px;font-family:Inter,system-ui,sans-serif}}
.ag-card p{{margin:0}}
#sa-bar{{display:inline-flex;gap:6px;align-items:center;margin-left:8px}}
.sa-person{{border:1px solid var(--line,#d9e0e1);border-radius:8px;padding:10px 12px;margin-bottom:10px;display:grid;gap:8px}}
.sa-grp{{font-weight:700;font-size:13px;margin-top:6px;color:var(--accent,#2e6a6c)}}
.sa-gbox{{border:1px solid var(--line,#d9e0e1);border-radius:8px;padding:6px 8px}}.sa-gbox.open{{background:rgba(46,106,108,.05)}}.sa-gh{{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}}.sa-arr{{background:none;border:0;padding:4px 0;font:inherit;font-weight:700;color:var(--accent,#2e6a6c);cursor:pointer;text-align:left;flex:1;min-width:140px}}.sa-gh select{{max-width:200px}}.sa-gb{{display:grid;gap:6px;margin-top:6px;padding-left:10px;border-left:2px solid var(--line,#d9e0e1)}}
.ag-pw{{display:flex;gap:6px;align-items:center}}
.ag-pw input{{flex:1}}
.sa-accs{{display:grid;gap:6px;text-align:left}}.sa-acc{{display:flex;align-items:center;gap:6px;border:1px solid var(--line,#d9e0e1);border-radius:10px;padding:2px 4px 2px 2px}}.sa-acc.cur{{border-color:var(--accent,#2e6a6c);background:rgba(46,106,108,.07)}}.sa-acc-pick{{flex:1;display:flex;align-items:center;gap:10px;background:none;border:0;padding:8px;font:inherit;color:inherit;cursor:pointer;text-align:left;min-width:0}}.sa-acc-pick span{{display:grid;min-width:0}}.sa-acc-pick small{{color:var(--muted,#777);font-size:12px;overflow:hidden;text-overflow:ellipsis}}.sa-acc-x{{background:none;border:0;color:var(--muted,#888);cursor:pointer;padding:8px 10px;font-size:14px}}
.ag-eye{{background:none;border:1px solid var(--line,#d9e0e1);border-radius:6px;padding:6px 9px;cursor:pointer}}
.sa-new{{border-color:#d97706 !important;background:rgba(217,119,6,.07)}}
.sa-ava{{background:none;border:0;padding:0;cursor:pointer;border-radius:50%}}
.sa-ph{{display:flex;gap:8px;align-items:center;flex-wrap:wrap;cursor:pointer;list-style:none}}
.sa-ph::-webkit-details-marker{{display:none}}
.sa-ph::before{{content:'▸';color:var(--muted,#888)}}
details[open]>.sa-ph::before{{content:'▾'}}
details.sa-person{{display:block}}
details.sa-person>*+*{{margin-top:8px}}
.sa-row{{display:grid;grid-template-columns:minmax(0,1fr) 170px;gap:10px;align-items:center;font-size:14px}}
.sa-row select{{width:100%}}
@media (max-width:480px){{.sa-row{{grid-template-columns:minmax(0,1fr) 160px}}}}
.sa-b{{font-size:12px!important;padding:4px 10px!important}}
</style>
<script src="https://www.gstatic.com/firebasejs/{V}/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/{V}/firebase-auth-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/{V}/firebase-firestore-compat.js"></script>
<script>window.SKLAD_VERSION='{VER}';</script>
<script src="firebase-config.js?v={H}"></script>
<script src="shim.js?v={H}"></script>
<script>/* программа открыта давно — проверяем, не вышла ли новая версия, и предлагаем обновить */
(function(){{var H='{H}',shown=false;function chk(){{if(shown||document.hidden)return;fetch('./?nv='+Date.now(),{{cache:'no-store'}}).then(function(r){{return r.ok?r.text():''}}).then(function(t){{var m=/shim\\.js\\?v=([0-9a-f]+)/.exec(t||'');if(m&&m[1]!==H)show();}}).catch(function(){{}});}}
function show(){{shown=true;var d=document.createElement('div');d.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:9999;background:#2e6a6c;color:#fff;padding:10px 14px;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.25);font:15px system-ui,sans-serif;display:flex;gap:10px;align-items:center';d.innerHTML='Вышла новая версия программы <button style="background:#fff;color:#2e6a6c;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer">Обновить</button>';d.querySelector('button').onclick=function(){{location.reload();}};document.body.appendChild(d);}}
setInterval(chk,5*60000);document.addEventListener('visibilitychange',function(){{if(!document.hidden)chk();}});setTimeout(chk,60000);}})();</script>
</head><body>
<div id="auth-gate" data-noman=""><div class="ag-card"><h2>Общий учёт</h2><p>Загрузка…</p></div></div>
'''
out = head + src + '\n</body></html>\n'
(here / 'index.html').write_text(out, encoding='utf8')
print('index.html', len(out))
