'use strict';
// What's new: a panel with the news of a release. It opens by itself on the first start after an update
// that brings news (not after a hotfix, not on a fresh install) and from Help > What's new. Only versions
// worth announcing get an entry in NEWS; each lists its items here,
// in every interface language (English is the fallback). An item shows `image` (a file in the app) or,
// without one, the splash photo with a large line icon from ICONS.
(function () {
  const VERSION = window.foveaVersion || '1.0.0';
  const RELEASES = 'https://github.com/Macadrian/Fovea/releases/tag/v';

  const NEWS = {
    '1.0.1': [
      { icon: 'news',
        title: { en: 'What’s new', es: 'Novedades', fr: 'Nouveautés', de: 'Neuigkeiten', pt: 'Novidades', ja: '新機能', zh: '新功能' },
        text: {
          en: 'After each update, Fovea opens with this panel to show what has changed. You can open it again at any time from **Help › What’s new**, and **Release notes** takes you to the full list on GitHub.',
          es: 'Después de cada actualización, Fovea se abre con este panel para enseñarte qué ha cambiado. Puedes volver a abrirlo cuando quieras desde **Ayuda › Novedades**, y **Notas de la versión** te lleva a la lista completa en GitHub.',
          fr: 'Après chaque mise à jour, Fovea s’ouvre sur ce panneau pour montrer ce qui a changé. Vous pouvez le rouvrir à tout moment depuis **Aide › Nouveautés**, et **Notes de version** mène à la liste complète sur GitHub.',
          de: 'Nach jedem Update öffnet sich Fovea mit diesem Fenster und zeigt, was sich geändert hat. Über **Hilfe › Neuigkeiten** kannst du es jederzeit wieder öffnen; **Versionshinweise** führt zur vollständigen Liste auf GitHub.',
          pt: 'Depois de cada atualização, o Fovea abre com este painel para mostrar o que mudou. Você pode abri-lo de novo quando quiser em **Ajuda › Novidades**, e **Notas da versão** leva à lista completa no GitHub.',
          ja: 'アップデートのたびに、Fovea はこのパネルで変更点を表示します。**ヘルプ › 新機能** からいつでも再表示でき、**リリースノート** から GitHub の一覧を確認できます。',
          zh: '每次更新后，Fovea 会打开此面板显示更改内容。随时可从 **帮助 › 新功能** 再次打开，**更新说明** 会带你查看 GitHub 上的完整列表。' } },
      { icon: 'clean',
        title: { en: 'Tidier updates', es: 'Actualizaciones más limpias', fr: 'Mises à jour plus propres', de: 'Sauberere Updates', pt: 'Atualizações mais limpas', ja: 'すっきりしたアップデート', zh: '更整洁的更新' },
        text: {
          en: 'Updating or uninstalling no longer leaves a **57 MB** copy of the installer in the Windows temporary folder. Copies left by earlier versions are removed the next time the installer runs.',
          es: 'Actualizar o desinstalar ya no deja una copia de **57 MB** del instalador en la carpeta temporal de Windows. Las copias que dejaron las versiones anteriores se borran la próxima vez que se ejecuta el instalador.',
          fr: 'Mettre à jour ou désinstaller ne laisse plus de copie de **57 Mo** du programme d’installation dans le dossier temporaire de Windows. Les copies laissées par les versions précédentes sont supprimées au prochain lancement du programme d’installation.',
          de: 'Aktualisieren oder Deinstallieren hinterlässt keine **57 MB** große Kopie des Installers mehr im temporären Windows-Ordner. Kopien früherer Versionen werden beim nächsten Start des Installers entfernt.',
          pt: 'Atualizar ou desinstalar não deixa mais uma cópia de **57 MB** do instalador na pasta temporária do Windows. As cópias deixadas por versões anteriores são apagadas na próxima vez que o instalador for executado.',
          ja: '更新やアンインストールの後に、Windows の一時フォルダーへ **57 MB** のインストーラーのコピーが残らなくなりました。以前のバージョンが残したコピーは、次にインストーラーを実行したときに削除されます。',
          zh: '更新或卸载后，不再在 Windows 临时文件夹中留下 **57 MB** 的安装程序副本。旧版本留下的副本会在下次运行安装程序时删除。' } }
    ]
  };

  const UI = {
    title: { en: 'What’s new', es: 'Novedades', fr: 'Nouveautés', de: 'Neuigkeiten', pt: 'Novidades', ja: '新機能', zh: '新功能' },
    version: { en: 'Version ', es: 'Versión ', fr: 'Version ', de: 'Version ', pt: 'Versão ', ja: 'バージョン ', zh: '版本 ' },
    next: { en: 'Next', es: 'Siguiente', fr: 'Suivant', de: 'Weiter', pt: 'Próximo', ja: '次へ', zh: '下一项' },
    done: { en: 'Get started', es: 'Empezar', fr: 'Commencer', de: 'Los geht’s', pt: 'Começar', ja: '始める', zh: '开始使用' },
    notes: { en: 'Release notes', es: 'Notas de la versión', fr: 'Notes de version', de: 'Versionshinweise', pt: 'Notas da versão', ja: 'リリースノート', zh: '更新说明' },
    close: { en: 'Close (Esc)', es: 'Cerrar (Esc)', fr: 'Fermer (Échap)', de: 'Schließen (Esc)', pt: 'Fechar (Esc)', ja: '閉じる (Esc)', zh: '关闭 (Esc)' }
  };

  // 24-unit line icons, drawn white and large over the photo.
  const ICONS = {
    news: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M12 7.2l1.3 3.2 3.3.3-2.5 2.2.8 3.3L12 14.4l-2.9 1.8.8-3.3-2.5-2.2 3.3-.3z"/>',
    clean: '<path d="M4 7h16M9.5 7V4.5h5V7M6.2 7l.9 13h9.8l.9-13"/><path d="M10 11v5.5M14 11v5.5"/>'
  };

  const lang = () => { try { return window.fspyI18n.current(); } catch (e) { return 'en'; } };
  const pick = o => (o && (o[lang()] || o.en)) || '';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const parts = v => String(v || '').split('.').map(n => parseInt(n, 10) || 0);
  const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

  let shade = null, items = [], at = 0, shown = '';

  function close() { if (shade) { shade.remove(); shade = null; document.removeEventListener('keydown', onKey, true); } }
  function onKey(ev) {
    if (!shade) return;
    if (ev.key === 'Escape') close();
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') go(Math.min(items.length - 1, at + 1));
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') go(Math.max(0, at - 1));
    else if (ev.key === 'Enter') next();
    else return;
    ev.preventDefault(); ev.stopPropagation();
  }
  function next() { if (at + 1 < items.length) go(at + 1); else close(); }
  function go(i) {
    at = i;
    const it = items[i], hero = shade.querySelector('.wnHero');
    shade.querySelectorAll('.wnList button').forEach((b, j) => b.classList.toggle('sel', j === i));
    hero.classList.toggle('photo', !it.image);
    hero.style.backgroundImage = 'url("' + (it.image || 'splash-art.jpg') + '")';
    hero.querySelector('svg').innerHTML = it.image ? '' : (ICONS[it.icon] || ICONS.news);
    shade.querySelector('.wnBody h3').textContent = pick(it.title);
    shade.querySelector('.wnBody p').innerHTML = rich(pick(it.text));
    shade.querySelector('.wnNext').textContent = pick(i + 1 < items.length ? UI.next : UI.done);
  }

  // The newest version with news after `from` and up to the installed one (hotfixes have no entry).
  function latestNews(from) {
    return Object.keys(NEWS).filter(v => !newer(v, VERSION) && newer(v, from || '0')).sort((a, b) => newer(a, b) ? -1 : 1)[0];
  }
  // version: whose news to show (default: the newest up to the installed version).
  function show(version) {
    const v = NEWS[version] ? version : latestNews('0');
    if (!v) return false;
    close();
    items = NEWS[v]; shown = v;
    shade = document.createElement('div'); shade.id = 'wnShade';
    shade.innerHTML =
      '<div class="wnWrap"><div class="wnCard" role="dialog" aria-modal="true">' +
        '<aside class="wnSide"><h2></h2><div class="wnVer"></div><nav class="wnList"></nav>' +
          '<div class="wnFoot"><button class="wnNext" type="button"></button><a class="wnNotes" href="#"></a></div></aside>' +
        '<section class="wnMain"><div class="wnHero"><svg viewBox="0 0 24 24" aria-hidden="true"></svg></div>' +
          '<div class="wnBody"><h3></h3><p></p></div></section>' +
      '</div><button class="wnClose" type="button">×</button></div>';
    shade.querySelector('h2').textContent = pick(UI.title);
    shade.querySelector('.wnVer').textContent = pick(UI.version) + v;
    const list = shade.querySelector('.wnList');
    items.forEach((it, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = pick(it.title); b.onclick = () => go(i); list.appendChild(b); });
    const notes = shade.querySelector('.wnNotes'); notes.textContent = pick(UI.notes);
    notes.onclick = ev => { ev.preventDefault(); try { require('electron').shell.openExternal(RELEASES + v); } catch (e) {} };
    shade.querySelector('.wnNext').onclick = next;
    const x = shade.querySelector('.wnClose'); x.title = pick(UI.close); x.onclick = close;
    shade.addEventListener('mousedown', ev => { if (ev.target === shade) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(shade);
    go(0);
    setTimeout(() => { const b = shade && shade.querySelector('.wnNext'); if (b) b.focus(); }, 0);
    return true;
  }

  // First start of a new version: shown when Fovea had been used before (saved settings or an update
  // check) and a version since the last one seen has news: only releases worth announcing get an entry
  // in NEWS, so a hotfix updates silently. Skipping versions shows the newest news among them.
  // A fresh install only records the version. Test windows (--ux-test) never open it by themselves.
  function onStart() {
    let store = null; try { store = window.fspyI18n.store; } catch (e) {}
    if (!store) return;
    const seen = store.get('fovea.seenVersion');
    if (seen === VERSION) return;
    store.set('fovea.seenVersion', VERSION);
    let test = false; try { test = require('electron').remote.process.argv.indexOf('--ux-test') >= 0; } catch (e) {}
    const used = seen || store.get('fspy.prefs') || store.get('fspy.updateCheck');
    const v = latestNews(seen || '1.0.0');  // 1.0.0 had no panel: users coming from it have seen nothing yet
    if (!test && used && newer(VERSION, seen || '0') && v) setTimeout(() => show(v), 700);
  }

  window.foveaWhatsNew = { show, close, isOpen: () => !!shade, version: () => shown, NEWS };
  try { onStart(); } catch (e) {}
})();
