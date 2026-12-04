export function instagramLink(raw) {
  const url = new URL(raw.trim());
  if (url.protocol !== "https:" || !["instagram.com","www.instagram.com","m.instagram.com"].includes(url.hostname) ||
      url.port || url.username || url.password) throw new Error("請貼上 Instagram Reel 或貼文的連結。");
  const match = url.pathname.match(/^\/(?:(?<creator>[A-Za-z0-9._]{1,30})\/)?(?<type>reels?|p|tv)\/(?<code>[A-Za-z0-9_-]{3,45})\/?$/);
  if (!match) throw new Error("請貼上 Instagram Reel 或貼文的連結。");
  const {creator,type,code} = match.groups;
  if (creator?.toLowerCase() === "share") throw new Error("請貼上開啟後的 Instagram 原始影片連結。");
  return {code,creator:creator ? "@"+creator.toLowerCase() : "",url:"https://www.instagram.com/" + (type === "reels" ? "reel" : type) + "/" + code + "/"};
}

export function instagramProfileHandle(raw) {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || !["instagram.com","www.instagram.com","m.instagram.com"].includes(url.hostname) ||
        url.port || url.username || url.password) return "";
    const handle = url.pathname.match(/^\/([A-Za-z0-9._]{1,30})(?:\/reels)?\/?$/i)?.[1]?.toLowerCase();
    return handle && !["accounts","direct","explore","p","reel","reels","share","stories","tv"].includes(handle) ? handle : "";
  } catch { return ""; }
}

export function batchLinks(value) {
  const items = new Map();
  let skipped = 0;
  let invalid = 0;
  for (const line of value.split(/\r?\n/)) {
    const urls = line.match(/https?:\/\/[^\s<>"，、）)\]。]+/gi) || [];
    for (const url of urls) {
      try {
        const item = instagramLink(url.replace(/[.,;]+$/,""));
        if (items.has(item.code)) { skipped += 1; continue; }
        item.workCode = (line.match(/\bSV\d{3,5}\b/i)?.[0] || "").toUpperCase();
        items.set(item.code,item);
      } catch { invalid += 1; }
    }
  }
  return {items:[...items.values()],skipped,invalid};
}

const table = Uint32Array.from({length:256},(_,index) => {
  let value = index;
  for (let i=0;i<8;i+=1) value = (value & 1 ? 0xedb88320 : 0) ^ (value >>> 1);
  return value >>> 0;
});

export async function videoArchive(entries) {
  const encoder = new TextEncoder();
  const local = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const {file,label} of entries) {
    const name = encoder.encode(label.replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_"));
    const bytes = new Uint8Array(await file.arrayBuffer());
    let crc = 0xffffffff;
    for (const byte of bytes) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0,0x04034b50,true);
    header.setUint16(4,20,true);
    header.setUint16(6,0x0800,true);
    header.setUint32(14,crc,true);
    header.setUint32(18,file.size,true);
    header.setUint32(22,file.size,true);
    header.setUint16(26,name.length,true);
    local.push(header.buffer,name,file);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0,0x02014b50,true);
    entry.setUint16(4,20,true);
    entry.setUint16(6,20,true);
    entry.setUint16(8,0x0800,true);
    entry.setUint32(16,crc,true);
    entry.setUint32(20,file.size,true);
    entry.setUint32(24,file.size,true);
    entry.setUint16(28,name.length,true);
    entry.setUint32(42,offset,true);
    directory.push(entry.buffer,name);
    offset += 30+name.length+file.size;
    directorySize += 46+name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,entries.length,true);
  end.setUint16(10,entries.length,true);
  end.setUint32(12,directorySize,true);
  end.setUint32(16,offset,true);
  return new Blob([...local,...directory,end.buffer],{type:"application/zip"});
}
