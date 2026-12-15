// Reads files out of a zip without downloading all of it: the zip's index
// is at its end, so a Workshop card only fetches that index and Preview.png
// (HTTP Range requests). Also works on a Blob that is already downloaded.
'use strict';

const WebportZip = (() => {
	// A source is { size, read(start, end) -> Promise<Uint8Array> }.
	function blobSource(blob) {
		return {
			size: blob.size,
			async read(start, end) { return new Uint8Array(await blob.slice(start, end).arrayBuffer()); },
		};
	}

	// Remote file. If the server ignores Range (answers 200 with the whole
	// file), falls back to reading the downloaded copy.
	async function urlSource(url, knownSize) {
		let size = knownSize;
		if (!size) {
			const head = await fetch(url, { method: 'HEAD' });
			if (!head.ok) throw new Error(`HTTP ${head.status}`);
			size = Number(head.headers.get('content-length')) || 0;
		}
		let whole = null;
		const src = {
			size,
			async read(start, end) {
				if (whole) return whole.read(start, end);
				const res = await fetch(url, { headers: { Range: `bytes=${start}-${end - 1}` } });
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				if (res.status === 200) {
					whole = blobSource(await res.blob());
					src.size = whole.size;
					return whole.read(start, end);
				}
				return new Uint8Array(await res.arrayBuffer());
			},
		};
		return src;
	}

	// A file stored as numbered parts (each partSize bytes, the last one
	// shorter), read as if it were one file. Used for mods over GitHub's
	// 100 MB file limit.
	async function partsSource(urls, partSize, size) {
		const parts = await Promise.all(urls.map((u, i) => urlSource(u, i < urls.length - 1 ? partSize : size - partSize * (urls.length - 1))));
		return {
			size,
			async read(start, end) {
				const out = new Uint8Array(end - start);
				for (let p = start; p < end;) {
					const i = Math.min(Math.floor(p / partSize), parts.length - 1);
					const partEnd = Math.min(end, i * partSize + parts[i].size);
					out.set(await parts[i].read(p - i * partSize, partEnd - i * partSize), p - start);
					p = partEnd;
				}
				return out;
			},
		};
	}

	const u16 = (b, o) => b[o] | (b[o + 1] << 8);
	const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

	async function list(src) {
		const tailLen = Math.min(src.size, 65557);
		let tail = await src.read(src.size - tailLen, src.size);
		const tailStart = src.size - tail.length;
		let eocd = -1;
		for (let i = tail.length - 22; i >= 0; i--) {
			if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) { eocd = i; break; }
		}
		if (eocd < 0) throw new Error('not a zip file');
		const count = u16(tail, eocd + 10);
		const cdSize = u32(tail, eocd + 12);
		const cdOffset = u32(tail, eocd + 16);
		// Some zips have extra data in front; offsets are then relative to the zip start.
		const shift = tailStart + eocd - cdSize - cdOffset;
		const cd = (cdOffset + shift >= tailStart)
			? tail.subarray(cdOffset + shift - tailStart, cdOffset + shift - tailStart + cdSize)
			: await src.read(cdOffset + shift, cdOffset + shift + cdSize);
		const dec = new TextDecoder();
		const entries = [];
		for (let p = 0, n = 0; n < count && p + 46 <= cd.length; n++) {
			if (u32(cd, p) !== 0x02014b50) break;
			const nameLen = u16(cd, p + 28), extraLen = u16(cd, p + 30), commentLen = u16(cd, p + 32);
			entries.push({
				name: dec.decode(cd.subarray(p + 46, p + 46 + nameLen)),
				method: u16(cd, p + 10),
				compSize: u32(cd, p + 20),
				size: u32(cd, p + 24),
				offset: u32(cd, p + 42) + shift,
			});
			p += 46 + nameLen + extraLen + commentLen;
		}
		return entries;
	}

	async function extract(src, entry) {
		const head = await src.read(entry.offset, entry.offset + 30);
		if (u32(head, 0) !== 0x04034b50) throw new Error(`bad zip entry ${entry.name}`);
		const start = entry.offset + 30 + u16(head, 26) + u16(head, 28);
		const data = await src.read(start, start + entry.compSize);
		if (entry.method === 0) return new Blob([data]);
		if (entry.method === 8) {
			const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
			return new Response(stream).blob();
		}
		throw new Error(`${entry.name} uses a zip compression this page can't read`);
	}

	const base = (name) => name.split('/').pop();

	return { blobSource, urlSource, partsSource, list, extract, base };
})();
