// ZIP STORE: image files are already compressed. Stream the CRC without copying all results into RAM.
const table=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export async function crc32(blob,signal){let crc=0xffffffff;const reader=blob.stream().getReader();try{while(true){if(signal?.aborted)throw new DOMException('중지했어요.','AbortError');const {value,done}=await reader.read();if(done)break;for(const byte of value)crc=table[(crc^byte)&255]^(crc>>>8);}}finally{await reader.cancel();reader.releaseLock();}return (crc^0xffffffff)>>>0;}
export async function makeZip(files,{signal,onProgress=()=>{}}={}){
  if(!files.length||files.length>65535)throw Error('저장할 결과가 없어요.');
  const parts=[],central=[],encoder=new TextEncoder();let offset=0,centralSize=0;
  for(let i=0;i<files.length;i++){
    const {name,blob}=files[i],bytes=encoder.encode(name);if(bytes.length>65535||blob.size>0xffffffff)throw Error('ZIP 파일 크기 제한을 넘었어요.');
    const crc=await crc32(blob,signal),local=new Uint8Array(30+bytes.length),lv=new DataView(local.buffer);
    lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(12,33,true);lv.setUint32(14,crc,true);lv.setUint32(18,blob.size,true);lv.setUint32(22,blob.size,true);lv.setUint16(26,bytes.length,true);local.set(bytes,30);
    const entry=new Uint8Array(46+bytes.length),cv=new DataView(entry.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,blob.size,true);cv.setUint32(24,blob.size,true);cv.setUint16(28,bytes.length,true);cv.setUint32(42,offset,true);entry.set(bytes,46);
    parts.push(local,blob);central.push(entry);offset+=local.length+blob.size;centralSize+=entry.length;if(offset+centralSize>0xffffffff)throw Error('ZIP 파일 크기 제한을 넘었어요.');onProgress(i+1,files.length);
  }
  const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
  return new Blob([...parts,...central,end],{type:'application/zip'});
}
