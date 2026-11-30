// Renders the Munshi component to static SVG icons (favicon, PWA, maskable).
// Run: npm run icons
import fs from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { Munshi } from '../web/src/Munshi.jsx';

const face = (size) => renderToStaticMarkup(<Munshi expression="default" size={size} title="Munshi" />)
  .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replaceAll('currentColor', '#252923');

const inner = face(80).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
const vb = face(80).match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
const wrap = (pad, bg, radius) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="${bg}"/><svg x="${pad}" y="${pad + 20}" width="${512 - pad * 2}" height="${512 - pad * 2}" viewBox="${vb.join(' ')}" preserveAspectRatio="xMidYMax meet">${inner}</svg></svg>`;
fs.writeFileSync('web/public/icon.svg', wrap(40, '#F7F3E9', 112));
fs.writeFileSync('web/public/icon-maskable.svg', wrap(96, '#F7F3E9', 0));
console.log('icons written');
