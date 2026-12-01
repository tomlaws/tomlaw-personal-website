import {isMapOnly} from './harbour/map-mode.mjs';

if(isMapOnly(location.search)){
  const canvas=document.createElement('canvas');
  canvas.id='world';canvas.setAttribute('aria-hidden','true');
  const loading=document.createElement('div');loading.id='loading';loading.hidden=true;
  loading.setAttribute('role','alert');loading.append(document.createElement('p'));
  document.getElementById('root').replaceWith(canvas,loading);
  document.title='Hong Kong map — Tom Law';
  await import('./harbour/entry.js');
}else await import('./portfolio-entry.jsx');
