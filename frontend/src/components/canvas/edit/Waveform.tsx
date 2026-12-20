import { useEffect, useRef } from "react";
import { useTools } from "./CutTools";
import type { AudioPlacement } from "./preview-tracks";

export function Waveform({ item }: { item: AudioPlacement }) {
  const url = useTools()?.audioUrl(item);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { sourceIn, start, end } = item;
  useEffect(() => {
    const el = canvas.current;
    if (!url || !el || !window.AudioContext) return;
    const cancel = new AbortController();
    const signal = cancel.signal;
    async function draw() {
      const response = await fetch(url!, { signal });
      if (!response.ok || Number(response.headers.get("content-length")) > 24000000) {
        cancel.abort();
        return;
      }
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 24000000 || signal.aborted) return;
      const audio = new AudioContext({ sampleRate: 12000 });
      try {
        const buffer = await audio.decodeAudioData(bytes);
        if (signal.aborted) return;
        const ctx = el!.getContext("2d");
        if (!ctx) return;
        const samples = buffer.getChannelData(0);
        const step = ((end - start) * buffer.sampleRate) / 512;
        ctx.fillStyle = "white";
        const peaks: number[] = [];
        for (let x = 0; x < 512; x += 2) {
          let peak = 0;
          const first = Math.floor(sourceIn * buffer.sampleRate + x * step);
          for (let i = first; i < Math.min(samples.length, first + step * 2); i++)
            peak = Math.max(peak, Math.abs(samples[i]));
          peaks.push(peak);
        }
        const scale = 14 / Math.max(0.01, ...peaks);
        for (const [i, amp] of peaks.entries()) {
          const h = amp * scale;
          ctx.fillRect(i * 2, 16 - h, 1.3, h * 2);
        }
      } finally {
        void audio.close();
      }
    }
    void draw().catch(() => {
      /* Playback remains available when the decoder cannot read the waveform. */
    });
    return () => {
      cancel.abort();
      el.getContext("2d")?.clearRect(0, 0, 512, 32);
    };
  }, [url, sourceIn, start, end]);
  return url ? (
    <canvas
      ref={canvas}
      className="absolute inset-0 size-full opacity-35"
      width="512"
      height="32"
      aria-hidden
    />
  ) : null;
}
