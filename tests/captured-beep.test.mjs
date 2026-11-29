import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {frameNetumAscii} from '../sdk/index.js';
const evidence=JSON.parse(await readFile(new URL('./fixtures/netum-c212-beep.json',import.meta.url),'utf8'));
test('beep framing matches the hardware capture and its exact returned echo',()=>{
 const bytes=Uint8Array.from(evidence.txHex.split(' '),b=>parseInt(b,16));assert.deepEqual(frameNetumAscii(evidence.command),bytes);assert.equal(evidence.rxHex,evidence.txHex);assert.equal(evidence.beepHeardReported,true);
});
