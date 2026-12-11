// Local embedding model: document text is never sent to a third-party embedding API.
// The library is loaded on first use (not at server startup), so signup/login/delete
// work even if the model or its native bindings have a problem.

let extractor: Promise<any> | null = null;

const getExtractor = () =>
  (extractor ??= (async () => {
    const { pipeline, env } = await import("@xenova/transformers");
    env.cacheDir = process.env.MODEL_CACHE ?? "./.model-cache";
    return pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  })().catch((err) => {
    extractor = null; // allow a retry on the next upload instead of failing forever
    throw err;
  }));

export async function embed(texts: string[]): Promise<Float32Array[]> {
  const ex = await getExtractor();
  const out: Float32Array[] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const t = await ex(texts.slice(i, i + 16), {
      pooling: "mean",
      normalize: true,
    });
    const [n, dim] = t.dims as [number, number];
    const data = t.data as Float32Array;
    for (let j = 0; j < n; j++) out.push(data.slice(j * dim, (j + 1) * dim));
  }
  return out;
}

export const toBlob = (v: Float32Array) =>
  Buffer.from(v.buffer, v.byteOffset, v.byteLength);
export const fromBlob = (b: Buffer) =>
  new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
