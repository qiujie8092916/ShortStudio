import { expect, it } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { outputRate, videoRate } from "./videoRate";

function atom(name: string, ...data: Buffer[]) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + data.reduce((total, item) => total + item.length, 0));
  head.write(name, 4);
  return Buffer.concat([head, ...data]);
}

function probe(data: Buffer) {
  return videoRate(new NodeBlob([Uint8Array.from(data)]) as unknown as Blob);
}

it("ignores audio and weights frame intervals by sample count", async () => {
  const scale = Buffer.alloc(16);
  scale.writeUInt32BE(25000, 12);
  const entries = Buffer.alloc(24);
  [0, 2, 48, 1000, 1, 2000].forEach((n, i) => entries.writeUInt32BE(n, i * 4));
  const video = atom(
    "mdia",
    atom("hdlr", Buffer.alloc(8), Buffer.from("vide")),
    atom("mdhd", scale),
    atom("minf", atom("stbl", atom("stts", entries))),
  );
  const audio = atom("mdia", atom("hdlr", Buffer.alloc(8), Buffer.from("soun")));
  const rate = await probe(atom("moov", atom("trak", audio), atom("trak", video)));
  expect(rate).toBe(24.5);
  expect(outputRate(23.976)).toBe(24);
  expect(outputRate(25)).toBe(25);
  expect(outputRate(60)).toBe(30);
});

it("fails safely on truncated metadata", async () => {
  expect(await probe(atom("moov", Buffer.alloc(8)).subarray(0, 9))).toBeUndefined();
  expect(outputRate()).toBe(30);
});
