const test = require('node:test');
const assert = require('node:assert/strict');
const {paperSize, framing} = require('./framing.js');

test('automatic orientation follows the photo, with portrait for a square', () => {
  assert.deepEqual(paperSize(210,297,'auto',360,240),{w:297,h:210});
  assert.deepEqual(paperSize(210,297,'auto',240,240),{w:210,h:297});
  assert.deepEqual(paperSize(297,420,'portrait',360,240),{w:297,h:420});
  assert.deepEqual(paperSize(297,420,'landscape',240,360),{w:420,h:297});
});

test('default frame preserves the whole photograph and centres the paper margins', () => {
  const f = framing(1200,600,{w:300,h:200},1,.9,.1);
  assert.deepEqual(f.source,{x:0,y:0,w:1200,h:600});
  assert.deepEqual(f.art,{w:300,h:150});
  assert.deepEqual(f.frame,{x:0,y:0,size:1});
  assert.deepEqual(f.image,{x:0,y:.125,w:1,h:.75});
});

test('twofold crop can reach either edge without exporting pixels outside the photo', () => {
  const f = framing(1200,600,{w:300,h:200},2,1,0);
  assert.deepEqual(f.source,{x:600,y:0,w:600,h:400});
  assert.deepEqual(f.art,{w:300,h:200});
  assert.deepEqual(f.frame,{x:.5,y:.125,size:.5});
  assert.deepEqual(framing(1200,600,{w:300,h:200},2,0,1).source,{x:0,y:200,w:600,h:400});
});

test('portrait crop accounts for unpainted paper on either side of the photo', () => {
  const f=framing(600,1200,{w:200,h:300},2,1,1);
  assert.deepEqual(f.source,{x:200,y:600,w:400,h:600});
  assert.deepEqual(f.art,{w:200,h:300});
  assert.deepEqual(f.frame,{x:.375,y:.5,size:.5});
  assert.deepEqual(f.image,{x:.125,y:0,w:.75,h:1});
});
