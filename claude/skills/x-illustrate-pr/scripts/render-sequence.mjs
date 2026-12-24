import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const template = readFileSync(new URL('../assets/sequence.html', import.meta.url), 'utf8');
const escapeHTML = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const bodyWidth = 782;
const bodyFont = 14;
const defaultScale = 2;

function perFrame(value, key, size) {
  const values = Array.isArray(value) ? value : Array(size).fill(value);
  if (values.length !== size || values.some(n => !Number.isFinite(n) || n <= 0)) {
    throw Error(key + ': expected a positive number or one positive number per frame');
  }
  return values;
}

function frame(dir, step, field, mode) {
  if (!Array.isArray(step) || ![2, 4].includes(step.length)) {
    throw Error(field + ': expected [file, label] or [file, label, x, y]');
  }
  const [file, label, x, y] = step;
  if (typeof file !== 'string' || basename(file) !== file || !/\.png$/i.test(file)) {
    throw Error(field + ': specify a PNG filename in the JSON directory');
  }
  if (mode === 'panels' && step.length !== 2) throw Error(field + ': panels require [file, label]');
  if ((mode === 'steps' || mode === 'panels') && (typeof label !== 'string' || !label.trim())) throw Error(field + ': missing label');
  let pointer = '';
  if (step.length === 4) {
    if (![x, y].every(v => Number.isFinite(v) && v >= 0 && v <= 100)) {
      throw Error(field + ': x and y must be percentages between 0 and 100');
    }
    pointer = ` class="pointer" style="--x:${x}%;--y:${y}%"`;
  }
  const png = readFileSync(join(dir, file));
  if (png.length < 24 || png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      png.toString('ascii', 12, 16) !== 'IHDR' || !png.readUInt32BE(16) || !png.readUInt32BE(20)) {
    throw Error(field + ': invalid PNG ' + file);
  }
  const html = `<figure${pointer}><img src="data:image/png;base64,${png.toString('base64')}" alt=""></figure>`;
  return { pixels: png.readUInt32BE(16), height: png.readUInt32BE(20), html: escapeHTML(label) + html };
}

function singleImage({ width, html, pixels, height }, highlight, dpr) {
  let marker = '';
  if (highlight !== undefined) {
    const { x, y, width: w, height: h } = highlight ?? {};
    if (![x, y, w, h].every(Number.isFinite)) throw Error('highlight requires x, y, width and height in CSS pixels');
    const cssWidth = pixels / dpr;
    const cssHeight = height / dpr;
    if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > cssWidth || y + h > cssHeight) {
      throw Error('highlight must fit inside the capture');
    }
    // Keep the border outside the target, including when the screenshot is scaled.
    const box = `left:${100*x/cssWidth}%;top:${100*y/cssHeight}%;width:${100*w/cssWidth}%;height:${100*h/cssHeight}%`;
    marker = `<span aria-hidden="true" style="${box}"></span>`;
  }
  return `<div class="single" style="--frame:${width}px">${html}${marker}</div>`;
}

function layout(frames, columns, offset, ordered) {
  const tracks = Array(columns).fill(0);
  const items = frames.map(({ width, html }, i) => {
    tracks[i % columns] = Math.max(tracks[i % columns], width);
    return `<li style="--frame:${width}px">${html}</li>`;
  });
  // Include the template's side padding and the space for horizontal arrows.
  const total = tracks.reduce((sum, n) => sum + n, 32 + (columns - 1) * (ordered ? 48 : 16));
  if (total > bodyWidth) return null;
  const style = `--tracks:${tracks.join('px ')}px;--offset:${offset}`;
  if (!ordered) return `<ul style="${style}">${items.join('')}</ul>`;
  return `<ol data-columns="${columns}" style="${style}">${items.join('')}</ol>`;
}

function tableCells(table) {
  const { headers, rows } = table;
  const valid = value => typeof value === 'string' && value.trim();
  if (!Array.isArray(headers) || !headers.length || !headers.every(valid) ||
      !Array.isArray(rows) || !rows.length) throw Error('table requires headers and rows');
  return rows.flatMap((row, i) => {
    if (!Array.isArray(row) || row.length !== headers.length + 1 || !valid(row[0])) {
      throw Error(`table.rows[${i}]: expected a row label and ${headers.length} filenames`);
    }
    return row.slice(1).map(file => [file, '']);
  });
}

function comparison({ headers, rows }, frames) {
  const head = headers.map(text => `<th scope="col">${escapeHTML(text)}</th>`).join('');
  const body = rows.map(([label], r) => {
    const cells = headers.map((_, c) => {
      const { width, html } = frames[r * headers.length + c];
      return `<td style="--frame:${width}px">${html}</td>`;
    });
    return `<tr><th scope="row">${escapeHTML(label)}</th>${cells.join('')}</tr>`;
  });
  return `<table><thead><tr><td></td>${head}</tr></thead><tbody>${body.join('')}</tbody></table>`;
}

function prepare(input) {
  const config = JSON.parse(readFileSync(input, 'utf8'));
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Expected a JSON object');
  const modes = ['single', 'panels', 'steps', 'table'].filter(key => Object.hasOwn(config, key));
  if (modes.length !== 1) throw Error('Specify exactly one of single, panels, steps, table');
  const [mode] = modes;
  const ordered = mode === 'steps';
  const { single, highlight, panels, steps, table, columns = ordered ? 1 : 2, offset = 0, source = '',
    width, dpr, fontSize = bodyFont, outputScale = defaultScale, ...unknown } = config;
  if (Object.keys(unknown).length) throw Error('Unknown fields: ' + Object.keys(unknown).join(', '));
  if (mode !== 'single' && 'highlight' in config) throw Error('highlight requires single');
  if (!ordered && 'offset' in config) throw Error('offset requires steps');
  if (!ordered && mode !== 'panels' && 'columns' in config) throw Error('columns requires steps or panels');
  if (mode === 'table' && !table) throw Error('table requires headers and rows');
  if (mode === 'panels' && (!Array.isArray(panels) || panels.length < 2)) {
    throw Error('panels requires at least two images. Use single for one image.');
  }
  let cells = steps;
  if (mode === 'single') cells = [[single, '']];
  if (mode === 'panels') cells = panels;
  if (mode === 'table') cells = tableCells(table);
  if (!Array.isArray(cells) || !cells.length) throw Error('steps must be a non-empty array');
  if (![1, 2, 'both'].includes(columns)) throw Error('columns must be 1, 2 or "both"');
  if (![1, 2].includes(outputScale)) throw Error('outputScale must be 1 or 2');
  if (width !== undefined && (!Number.isSafeInteger(width) || width < 1)) throw Error('width must be a positive integer');
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('offset must be a non-negative integer');
  if (typeof source !== 'string') throw Error('source must be a string');

  const dir = dirname(resolve(input));
  const field = i => {
    if (table) return `table.rows[${Math.floor(i / table.headers.length)}][${1 + i % table.headers.length}]`;
    return mode === 'single' ? mode : `${mode}[${i}]`;
  };
  const frames = cells.map((step, index) => frame(dir, step, field(index), mode));
  // Legacy width identifies the CSS width of the first capture.
  if (width !== undefined && dpr !== undefined) throw Error('Specify either width or dpr');
  const inputScale = width ? frames[0].pixels / width : defaultScale;
  const ratios = perFrame(dpr === undefined ? inputScale : dpr, 'dpr', frames.length);
  const fonts = perFrame(fontSize, 'fontSize', frames.length);
  const maxWidth = mode === 'single' ? bodyWidth : bodyWidth - 32;
  frames.forEach((frame, i) => {
    frame.width = Math.round(frame.pixels / ratios[i] * bodyFont / fonts[i]);
    if (frame.width < 1 || frame.width > maxWidth) {
      throw Error(`${field(i)}: computed width ${frame.width}px. Check dpr/fontSize or recapture within ${maxWidth}px at display size.`);
    }
    // Text normalization can enlarge a frame even when it was captured at 2x.
    const target = frame.width * outputScale;
    if (frame.pixels < target) {
      const scale = Math.ceil(100 * target * ratios[i] / frame.pixels) / 100;
      console.warn(`${input} ${field(i)}: ${frame.pixels}px < ${target}px. Recapture at ${scale}x or higher.`);
    }
  });
  const layouts = new Map();
  if (mode === 'single') layouts.set('single', singleImage(frames[0], highlight, ratios[0]));
  else if (table) layouts.set('table', comparison(table, frames));
  else {
    const grid = columns !== 1 && frames.length > 1 && layout(frames, 2, offset, ordered);
    if (columns !== 2 || !grid) layouts.set(1, layout(frames, 1, offset, ordered));
    if (grid) layouts.set(2, grid);
    else if (columns !== 1) console.warn('Using one column to keep the reference text at 14px.');
  }
  const footer = source ? '<footer>' + escapeHTML(source) + '</footer>' : '';
  const out = mkdtempSync(join(dir, 'sequence-'));
  const pages = Array.from(layouts, ([count, list]) => {
    const html = join(out, count + '.html');
    writeFileSync(html, template.replace('<!-- sequence -->', () => list + footer));
    return { html, png: join(out, count + '.png') };
  });
  return { input, out, pages, outputScale, imageCount: frames.length };
}

function capture(browser, { pages, imageCount, outputScale }, previousScale) {
  for (const { html, png } of pages) {
    browser('--allow-file-access', 'open', pathToFileURL(html).href);
    if (previousScale !== outputScale && html === pages[0].html) {
      browser('set', 'viewport', String(bodyWidth), '900', String(outputScale));
    }
    const cssWidth = Number(browser('eval', `(async () => {
      await Promise.all(Array.from(document.images, image => image.decode()));
      await document.fonts.ready;
      const width = document.querySelector('main').scrollWidth;
      if (width > ${bodyWidth}) throw Error('Figure width ' + width + 'px exceeds ${bodyWidth}px. Recapture or split columns.');
      if (document.images.length !== ${imageCount}) throw Error('Missing images');
      return width;
    })()`));
    browser('screenshot', 'main', png);
    const pixels = readFileSync(png).readUInt32BE(16);
    if (pixels !== cssWidth * outputScale) {
      throw Error(`${png}: expected ${cssWidth * outputScale}px at ${outputScale}x, got ${pixels}px`);
    }
    console.error(`${basename(dirname(png))}/${basename(png)}: ${pixels}px, width="${cssWidth}"`);
  }
  return pages.map(page => page.png);
}

let current;
try {
  if (process.argv.length < 3) throw Error('Usage: node render-sequence.mjs <input.json> [...]');
  // Validate inputs before starting the browser. Keep paths in memory, not the embedded PNGs.
  const jobs = process.argv.slice(2).map(input => {
    current = input;
    return prepare(input);
  });
  current = undefined;
  const session = 'pr-' + basename(jobs[0].out);
  const run = (...args) => execFileSync('agent-browser', args, { stdio: 'pipe', timeout: 60000 });
  const browser = (...args) => run('--session', session, ...args);
  run('skills', 'get', 'core');
  try {
    let previousScale;
    for (const job of jobs) {
      current = job.input;
      const images = capture(browser, job, previousScale);
      previousScale = job.outputScale;
      if (jobs.length === 1) console.log(images.join('\n'));
      else console.log(JSON.stringify({ input: job.input, images }));
    }
  } finally {
    browser('close');
  }
} catch (error) {
  const message = error.stderr?.toString().trim() || error.message;
  console.error(current ? current + ': ' + message : message);
  process.exitCode = 1;
}
