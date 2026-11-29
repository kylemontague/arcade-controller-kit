import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDelimitedDecoder} from '../sdk/index.js';
const capture=JSON.parse(await readFile(new URL('./fixtures/netum-c212-cr.json',import.meta.url),'utf8'));
const packets=capture.packets.map(p=>Uint8Array.from(p.hex.split(' '),h=>parseInt(h,16)));
test('captured NETUM ASCII values decode with CR and retain all repeated scans',()=>{
 const decoder=createDelimitedDecoder({delimiter:'\r'});
 assert.deepEqual(packets.flatMap(bytes=>decoder.push({bytes})),capture.packets.map(p=>p.expectedValue));
 assert.equal(capture.packets.filter(p=>p.expectedValue==='CKTEST:ONE').length,6);
 assert.equal(packets.at(-1).length,44);
});
test('recorded stream survives simulated BLE splitting and coalescing',()=>{
 const stream=Uint8Array.from(packets.flatMap(p=>[...p]));
 for(const chunkSize of [1,7,20,64,stream.length]){
  const decoder=createDelimitedDecoder({delimiter:'\r'}),values=[];
  for(let offset=0;offset<stream.length;offset+=chunkSize)values.push(...decoder.push({bytes:stream.slice(offset,offset+chunkSize)}));
  assert.deepEqual(values,capture.packets.map(p=>p.expectedValue));
 }
});
