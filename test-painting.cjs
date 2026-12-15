const test = require('node:test');
const assert = require('node:assert/strict');
const {makePainting,refineFaces} = require('./painting.js');
const {canvasPdf,paintSheet,paintRequest} = require('./print-kit.js');

test('shop and AI requests use the numbered paints and omit photo details', async () => {
  const p={pageW:297,pageH:210,mmX:.5,mmY:.4,counts:[1500,750],palette:[[1,20,255],[90,8,2]],
    regions:[],name:'personal.jpg',faces:[{x:12345}]};
  const pdf=await paintSheet(p).text();
  for(const target of ['shop','ai']) {
    const text=paintRequest(p,target);
    assert.match(text,/297 x 210 mm/);
    assert.match(text,/1\. #0114FF .*1, 20, 255 .*3\.0 cm²/);
    assert.match(text,/2\. #5A0802 .*90, 8, 2 .*1\.5 cm²/);
    assert.doesNotMatch(text,/personal|12345/);
    assert.match(text,target==='ai' ? /location/ : /price/);
  }
  assert.match(pdf,/#0114FF/);
  assert.match(pdf,/artist acrylics/);
  const instructions=Array.from(pdf.matchAll(/40 ([\d.]+) Tm \((?:Take this|Use the sRGB|Area shows)/g),m=>Number(m[1]));
  assert.equal(instructions.length,3);
  assert.ok(instructions.every(y=>y>690 && y<750));
});

function sample(width, height, pixel) {
  const rgb = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgb.set([...pixel(i % width, Math.floor(i / width)), 255], i * 4);
  }
  return makePainting(rgb, width, height, 1, 1);
}

test('preserve eye and smile marks in a face without restoring background flecks', () => {
  const w=42,h=32, rgba=new Uint8ClampedArray(w*h*4);
  const dark=[[17,13],[23,13],[18,19],[19,20],[20,20],[21,20],[22,19],[1,1]];
  for(let i=0;i<w*h;i++) rgba.set([210,160,130,255],i*4);
  for(const [x,y] of dark) rgba.set([48,35,36,255],(y*w+x)*4);
  const base=makePainting(rgba,w,h,1,1);
  assert.equal(refineFaces(base,rgba,w,h,[]),base);
  const p=refineFaces(base,rgba,w,h,[{x:20,y:16,size:16}]);
  const shade=(x,y)=>p.palette[p.labels[y*w+x]][0];
  assert.ok(shade(17,13)<80 && shade(23,13)<80 && shade(20,20)<80);
  assert.ok(shade(20,16)>195 && shade(1,1)>195);
  assert.equal(p.counts.reduce((a,b)=>a+b),w*h);
});

test('both rectangles get a centred number and the original colours', () => {
  const p = sample(60, 30, x => x < 30 ? [200,35,70] : [60,160,50]);
  assert.equal(p.regions.length, 2);
  for (const r of p.regions) {
    assert.equal(r.area, 900);
    assert.deepEqual(p.palette[r.color], r.x < 30 ? [200,35,70] : [60,160,50]);
    assert.ok(r.y > 10 && r.y < 20);
  }
});

test('an isolated fleck merges and a solid image keeps one paint', () => {
  const p = sample(60, 30, (x,y) => x === 8 && y === 8 ? [0,0,0] : [255,255,255]);
  assert.equal(p.regions.length, 1);
  assert.equal(p.palette.length, 1);
  assert.equal(p.regions[0].area, 1800);
});

test('print exports share the numbers, dimensions and paint areas', async () => {
  const p = sample(60,30,x => x < 30 ? [200,35,70] : [60,160,50]);
  Object.assign(p,{pageW:60,pageH:30});
  const canvas = await canvasPdf(p).text(), sheet = await paintSheet(p).text();
  assert.match(canvas,/MediaBox \[0 0 170.079 85.039\]/);
  assert.match(canvas,/\(1\) Tj/);
  assert.match(canvas,/\(2\) Tj/);
  assert.match(sheet,/#C82346/);
  assert.match(sheet,/#3CA032/);
  assert.equal(sheet.split('(9.0) Tj').length-1,2);
});

test('separate islands use the same ink number and noise leaves room for labels', () => {
  const p = sample(75,35,(x,y) => {
    if ((x*31+y*13)%43===0) return [240,210,0];
    return x > 24 && x < 50 ? [10,20,200] : [180,30,20];
  });
  assert.equal(p.regions.length,3);
  assert.equal(p.palette.length,2);
  assert.equal(p.labels[0],p.labels[74]);
  assert.notEqual(p.labels[0],p.labels[35]);
  assert.ok(p.regions.every(r => r.side >= 5));
  assert.throws(() => sample(40,2,() => [0,0,0]),/too narrow/);
});

test('a three-millimetre beam stays continuous across the canvas', () => {
  const p = sample(80,40,(_x,y) => y >= 16 && y < 19 ? [220,175,110] : [85,58,42]);
  assert.equal(p.regions.length,3);
  const beam = p.labels[17*80];
  assert.notEqual(beam,p.labels[0]);
  assert.ok(p.labels.slice(17*80,18*80).every(c => c === beam));
});

test('all 24 paints fit on one sheet with a distinct readable row per colour', async () => {
  const p = sample(192,8,x => {
    const i = Math.floor(x/8);
    return [(i%4)*80,(Math.floor(i/4)%3)*120,Math.floor(i/12)*230];
  });
  assert.equal(p.palette.length,24);
  const sheet = await paintSheet({...p,pageW:192,pageH:8}).text();
  const rows = Array.from(sheet.matchAll(/40 ([\d.]+) Tm \(\d+\) Tj/g),m => Number(m[1]));
  assert.equal(rows.length,p.palette.length);
  assert.ok(rows.at(-1)>=30);
  assert.ok(rows.slice(1).every((y,i) => rows[i]-y>=20));
});
