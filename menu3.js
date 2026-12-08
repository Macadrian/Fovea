'use strict';
module.exports=function(owner,base,electron){
  const path=require('path'),I18N=require('./i18n.js');
  const send=(action)=>{const w=electron.BrowserWindow.getFocusedWindow()||electron.BrowserWindow.getAllWindows()[0];if(w)w.webContents.send('fspy-tools',action);};
  const es={'File':'Archivo','New':'Nuevo','Open':'Abrir proyecto','Open example project':'Abrir ejemplo','Open image':'Abrir imagen','Save':'Guardar','Save as':'Guardar como','Quit':'Salir','Export':'Exportar','Camera parameters as JSON':'Parámetros de cámara (JSON)','Project image':'Imagen del proyecto','Open Recent':'Recientes','Clear Recent':'Borrar recientes'};
  const addon=path.join(process.resourcesPath||'','Fovea-Blender-1.0.1.zip');
  function build(lang){
    const tr=(en,sp)=>I18N.t(en,lang,sp);
    function translated(item){
      const copy=Object.assign({},item);
      if(copy.label){copy.id=copy.id||copy.label;copy.label=tr(copy.label,es[copy.label]||copy.label);}
      if(Array.isArray(copy.submenu))copy.submenu=copy.submenu.map(translated);
      return copy;
    }
    const menu=base.map(translated);
    // File > Send to Blender, after Export.
    const file=menu.find(m=>m.id==='File');
    if(file&&Array.isArray(file.submenu)){const at=file.submenu.findIndex(m=>m.id==='Export');file.submenu.splice(at>=0?at+1:file.submenu.length,0,{label:tr('Send to Blender…','Enviar a Blender…'),accelerator:'CmdOrCtrl+B',click:()=>send('blender')});}
    const item=(en,sp,action,accelerator)=>({label:tr(en,sp),accelerator,click:()=>send(action)});
    menu.push({label:tr('Edit','Edición'),submenu:[{label:tr('Undo','Deshacer'),sublabel:'Ctrl+Z',click:()=>send('undo')},{label:tr('Redo','Rehacer'),sublabel:'Ctrl+Y',click:()=>send('redo')}]});
    menu.push({label:tr('View','Vista'),submenu:[item('Crop…','Recortar…','crop'),item('Fit reference','Ajustar referencia','full','CmdOrCtrl+0'),item('Save view as image…','Guardar vista como imagen…','snapshot'),{type:'separator'},
      item('Settings…','Ajustes…','settings','CmdOrCtrl+,'),{type:'separator'},
      {label:tr('Language','Idioma'),submenu:I18N.LANGUAGES.map(l=>({label:l[1],type:'radio',checked:lang===l[0],click:()=>send('lang:'+l[0])}))}]});
    menu.push({label:tr('Help','Ayuda'),submenu:[item('Keyboard shortcuts','Atajos de teclado','shortcuts','F1'),
      {label:tr('Blender add-on…','Complemento de Blender…'),click:()=>electron.shell.showItemInFolder(addon)},{type:'separator'},
      item('What’s new','Novedades','whatsnew'),
      item('Check for updates…','Buscar actualizaciones…','updates'),
      {label:tr('About Fovea','Acerca de Fovea'),click:()=>{const w=electron.BrowserWindow.getFocusedWindow();electron.dialog.showMessageBox(w,{type:'info',buttons:['OK'],title:'Fovea',
        message:'Fovea 1.0.1',detail:tr('Camera matching for 3D artists. Based on fSpy by Per Gantelius (GPL-3.0).\nBlender add-on: Help > Blender add-on.','Ajuste de cámara para artistas 3D. Basado en fSpy de Per Gantelius (GPL-3.0).\nComplemento de Blender: Ayuda > Complemento de Blender.')});}}]});
    const fresh=electron.Menu.buildFromTemplate(menu);
    if(owner.menu)for(const id of ['open-image','save','save-as']){const a=fresh.getMenuItemById(id),b=owner.menu.getMenuItemById(id);if(a&&b)a.enabled=b.enabled;}
    owner.menu=fresh;return fresh;
  }
  electron.ipcMain.on('fspy-language',(event,lang)=>electron.Menu.setApplicationMenu(build(I18N.normalize(lang)||'en')));
  return build('en');
};
