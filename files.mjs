import { open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

/**
 * Sends a file after login, piece by piece, so it may be large. A Range request gets one part of it.
 * Returns false if there is no such file; nothing has been sent then.
 */
export async function sendFile(req, res, file, headers) {
  const handle = await open(file).catch(() => null);
  if (!handle) return false;
  try {
    const info = await handle.stat();
    if (!info.isFile()) return false;
    const { size } = info;
    const etag = `"${size}-${Math.round(info.mtimeMs)}"`;
    const common = { ...headers, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-cache', ETag: etag };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, common).end();
      return true;
    }
    const range = [undefined, etag].includes(req.headers['if-range']) && rangeOf(req.headers.range, size);
    if (range === null) {
      res.writeHead(416, { ...common, 'Content-Range': `bytes */${size}` }).end();
      return true;
    }
    const { start, end } = range || { start: 0, end: size - 1 };
    res.writeHead(range ? 206 : 200, {
      ...common, 'Content-Length': end - start + 1, ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
    });
    if (req.method === 'HEAD' || !size) res.end();
    else await pipeline(handle.createReadStream({ start, end, autoClose: false }), res);
  } catch (err) {
    // The visitor closed the page or stopped the download.
    if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw err;
  } finally {
    await handle.close();
  }
  return true;
}

// One byte range: { start, end }, false to send everything, or null if it lies outside the file.
function rangeOf(header, size) {
  const [, from, to] = header?.match(/^bytes=(\d*)-(\d*)$/) ?? [];
  if (!from && !to) return false;
  if (from && to && Number(to) < Number(from)) return false;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start < size ? { start, end } : null;
}
