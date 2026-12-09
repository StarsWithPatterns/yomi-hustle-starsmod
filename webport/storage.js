// Keeps the player's game file in this browser (IndexedDB), so it only has
// to be picked once.
'use strict';

const WebportStorage = (() => {
	const DB = 'yomi-webport';
	const STORE = 'files';

	function open() {
		return new Promise((resolve, reject) => {
			const req = indexedDB.open(DB, 1);
			req.onupgradeneeded = () => req.result.createObjectStore(STORE);
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
	}

	async function tx(mode, fn) {
		const db = await open();
		return new Promise((resolve, reject) => {
			const t = db.transaction(STORE, mode);
			const store = t.objectStore(STORE);
			let result;
			Promise.resolve(fn(store)).then((r) => { result = r; });
			t.oncomplete = () => { db.close(); resolve(result); };
			t.onerror = () => { db.close(); reject(t.error); };
			t.onabort = () => { db.close(); reject(t.error || new Error('Browser storage refused the file (it may be full).')); };
		});
	}

	const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

	// Some mod downloads have extra data in front of the zip (for example a
	// zip appended to another archive). The game only reads files that start
	// with a zip header, so cut the zip out when its offsets allow it.
	async function fixZip(file) {
		const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
		if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4) return new Blob([await file.arrayBuffer()]);
		const tailStart = Math.max(0, file.size - 65557);
		const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
		for (let i = tail.length - 22; i >= 0; i--) {
			if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) {
				const dv = new DataView(tail.buffer, i);
				const cdSize = dv.getUint32(12, true);
				const cdOffset = dv.getUint32(16, true);
				const prefix = tailStart + i - cdSize - cdOffset;
				if (prefix > 0) {
					const sig = new Uint8Array(await file.slice(prefix, prefix + 4).arrayBuffer());
					if (sig[0] === 0x50 && sig[1] === 0x4b && sig[2] === 3 && sig[3] === 4) {
						return new Blob([await file.slice(prefix).arrayBuffer()]);
					}
				}
				break;
			}
		}
		throw new Error(`${file.name} is not a zip file the game can read. Re-save it as a .zip and try again.`);
	}

	return {
		async saveGame(file) {
			if (navigator.storage && navigator.storage.persist) {
				try { await navigator.storage.persist(); } catch (e) { /* optional */ }
			}
			// Store as a Blob copy so it survives the file picker going away.
			const blob = new Blob([await file.arrayBuffer()]);
			await tx('readwrite', (s) => {
				s.put(blob, 'game');
				s.put({ name: file.name, size: file.size, saved: Date.now() }, 'game-meta');
			});
		},
		async getGame() {
			return tx('readonly', (s) => req(s.get('game')));
		},
		async getGameMeta() {
			return tx('readonly', (s) => req(s.get('game-meta')));
		},
		async listMods() {
			return (await tx('readonly', (s) => req(s.get('mods')))) || [];
		},
		async addMods(files) {
			const mods = await this.listMods();
			for (const f of files) {
				const blob = await fixZip(f);
				const i = mods.findIndex((m) => m.name === f.name);
				if (i >= 0) mods.splice(i, 1);
				mods.push({ name: f.name, size: blob.size, blob });
			}
			await tx('readwrite', (s) => { s.put(mods, 'mods'); });
		},
		async removeMod(name) {
			const mods = (await this.listMods()).filter((m) => m.name !== name);
			await tx('readwrite', (s) => { s.put(mods, 'mods'); });
		},
		async clearGame() {
			await tx('readwrite', (s) => { s.delete('game'); s.delete('game-meta'); });
		},
	};
})();
