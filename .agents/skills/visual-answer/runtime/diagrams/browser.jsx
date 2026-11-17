import React from 'react';
import { createRoot } from 'react-dom/client';
import { Excalidraw, convertToExcalidrawElements, restore, serializeAsJSON, exportToSvg, exportToBlob } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';

let api;
const state = { viewBackgroundColor: '#ffffff', exportBackground: true, exportWithDarkMode: false };

function normalize(input) {
  if (!input || !Array.isArray(input.elements)) throw new Error('场景需要 elements 数组');
  if (input.type === 'excalidraw') return restore(input, null, null);
  return { elements: convertToExcalidrawElements(input.elements, { regenerateIds: false }), appState: { ...state, ...input.appState }, files: input.files || {} };
}
function scene() {
  if (!api) throw new Error('画布尚未就绪');
  return { elements: api.getSceneElements(), appState: api.getAppState(), files: api.getFiles() };
}
function serialize(value) {
  const source = JSON.parse(serializeAsJSON(value.elements, value.appState, value.files, 'local'));
  source.appState = { ...source.appState, exportBackground: value.appState.exportBackground ?? state.exportBackground, exportWithDarkMode: value.appState.exportWithDarkMode ?? state.exportWithDarkMode };
  return JSON.stringify(source, null, 2);
}
async function prepare(input) {
  const value = normalize(input);
  if (!value.elements.some(element => !element.isDeleted)) return value;
  // The public canvas exporter loads scene fonts before native text dimensions are refreshed.
  await exportToBlob({ ...value, appState: { ...state, ...value.appState }, maxWidthOrHeight: 64 });
  return restore(value, null, null, { refreshDimensions: true, repairBindings: true });
}
async function exportScene(input) {
  const value = await prepare(input);
  if (!value.elements.some(element => !element.isDeleted)) throw new Error('场景没有可导出元素；空场景仍可保存和重新打开');
  const options = { ...value, appState: { ...state, ...value.appState }, exportPadding: 32 };
  await document.fonts.ready;
  const svg = await exportToSvg(options);
  const png = await exportToBlob({ ...options, mimeType: 'image/png' });
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(png);
  });
  return { source: serialize(value), svg: svg.outerHTML, png: dataUrl.split(',')[1] };
}
function report(error) { document.getElementById('error').textContent = error.message; }
async function show(input) {
  const value = await prepare(input);
  createRoot(document.getElementById('canvas')).render(<Excalidraw initialData={{ ...value, scrollToContent: true }} langCode="zh-CN" excalidrawAPI={value => { api = value; }} />);
}
window.visualAnswer = { normalize, exportScene, scene, serialize: () => serialize(scene()) };
if (location.search === '?editor') fetch('/scene.json').then(response => response.json()).then(show).catch(report);
