// Read only ISO BMFF metadata before uploading. Never decode frames or trust a box length.
export async function videoRate(file: Blob): Promise<number | undefined> {
  let remaining = 512;
  async function find(start: number, end: number, keys: string[]): Promise<number | undefined> {
    while (start + 8 <= end && --remaining > 0) {
      const head = new DataView(await file.slice(start, Math.min(start + 16, end)).arrayBuffer());
      const length = head.getUint32(0);
      const name = String.fromCharCode(...new Uint8Array(head.buffer, 4, 4));
      const body = start + (length === 1 ? 16 : 8);
      const next = length === 0 ? end : start + (length === 1 ? Number(head.getBigUint64(8)) : length);
      if (next < body || next > end) return;
      if (keys[0] === name) {
        if (name === "mdia") {
          const type = await find(body, next, ["hdlr"]);
          if (type === 0x76696465) {
            const scale = await find(body, next, ["mdhd"]);
            const delta = await find(body, next, ["minf", "stbl", "stts"]);
            if (scale && delta) return scale / delta;
          }
        } else if (keys.length > 1) {
          const result = await find(body, next, keys.slice(1));
          if (result) return result;
        } else {
          if (next - body > 8 * 1024 * 1024) return;
          const data = new DataView(await file.slice(body, next).arrayBuffer());
          if (name === "hdlr") return data.getUint32(8);
          if (name === "mdhd") return data.getUint32(data.getUint8(0) === 1 ? 20 : 12);
          const count = data.getUint32(4);
          if (8 + count * 8 > data.byteLength) return;
          let samples = 0,
            ticks = 0;
          for (let i = 8; i < 8 + count * 8; i += 8) {
            const n = data.getUint32(i);
            samples += n;
            ticks += n * data.getUint32(i + 4);
          }
          if (samples && ticks) return ticks / samples;
        }
      }
      start = next;
    }
    return undefined;
  }
  // Track metadata and timing must come from the same video track.
  try {
    return await find(0, file.size, ["moov", "trak", "mdia"]);
  } catch {
    return undefined;
  }
}

export function outputRate(fps?: number) {
  if (!fps) return 30;
  return ([24, 25, 30] as const).reduce((a, b) => (Math.abs(a - fps) < Math.abs(b - fps) ? a : b));
}
