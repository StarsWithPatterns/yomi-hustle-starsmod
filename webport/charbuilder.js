// Hustle Character Builder (experimental). A hidden tab, shown by pressing
// Z + X + C together, that builds a new character mod in the browser:
//
// - Sprites come from the player's own game file (the base cast) and from
//   every mod in their mods list. Character scenes (.tscn/.tres) are read for
//   their SpriteFrames, so each character's animations show up by name.
// - A character is a body (the idle, jump, hurt, ... animations every
//   fighter needs) plus moves. A move is an animation, its timing, and a
//   list of blocks on a timeline: hitboxes, pushes, teleports, stops,
//   invincibility and sounds.
// - The result is a normal character mod (the same layout as other
//   character mods, extending res://characters/BaseChar.tscn) that can be
//   added to the mods list or downloaded as a .zip. The builder's own data
//   is kept in the zip as builder.json so it can be opened again.
'use strict';

const CharBuilder = (() => {
	let ctx = null; // { $, status, fail, refresh }
	const enc = new TextEncoder();
	const dec = new TextDecoder();

	// BaseChar.tscn draws its sprite with offset (0, -18). A frame from a
	// character drawn some other way is redrawn so it lands in the same place.
	const BASE_XF = { px: 0, py: 0, ox: 0, oy: -18, sx: 1, sy: 1 };
	// The hurtbox every fighter starts with (BaseChar.tscn), for the preview.
	const HURTBOX = { x: 0, y: -16, w: 14, h: 16 };

	// Animations the shared states (idle, jump, hurt, parry, throws...) use.
	const SLOTS = [
		['Wait', 'Idle'], ['Jump', 'Jump'], ['JumpBack', 'Back jump'], ['DoubleJump', 'Double jump'], ['Fall', 'Fall'],
		['Landing', 'Landing'], ['DashForward', 'Dash forward'], ['DashBackward', 'Dash back'], ['AirDash', 'Air dash'],
		['RollForward', 'Roll forward'], ['RollBackward', 'Roll back'], ['ParryHigh', 'Parry high'], ['ParryLow', 'Parry low'],
		['ShieldHigh', 'Block high'], ['ShieldLow', 'Block low'], ['HurtGroundedHigh', 'Hurt high'], ['HurtGroundedMid', 'Hurt mid'],
		['HurtGroundedLow', 'Hurt low'], ['HurtAerial', 'Hurt in air'], ['Knockdown', 'Knocked down'], ['Getup', 'Get up'],
		['WallSlam', 'Wall slam'], ['Grab', 'Grab'], ['Grabbed', 'Grabbed'], ['ForwardThrow', 'Throw'], ['ThrowTech', 'Throw tech'],
		['Burst', 'Burst'], ['InstantCancel', 'Instant cancel'], ['Taunt', 'Taunt'],
	];
	const SLOT_ALIASES = {
		Wait: ['idle', 'stand', 'neutral'], Fall: ['falling'], Landing: ['land'], ParryLow: ['parrylow'], ParryHigh: ['parry'],
		ShieldHigh: ['block', 'blockhigh'], ShieldLow: ['blocklow'], HurtAerial: ['hurtair', 'airhurt'], Knockdown: ['knockeddown'],
		Getup: ['getup', 'wakeup'], Taunt: ['taunt', 'emote'], AirDash: ['airdash'], Grabbed: ['grabbed'],
	};
	// When a body has no animation for a slot, it borrows this one.
	const SLOT_FALLBACK = {
		JumpBack: 'Jump', DoubleJump: 'Jump', Fall: 'Jump', Landing: 'Wait', AirDash: 'DashForward', RollForward: 'DashForward',
		RollBackward: 'DashBackward', DashBackward: 'DashForward', ParryLow: 'ParryHigh', ShieldHigh: 'ParryHigh', ShieldLow: 'ParryLow',
		HurtGroundedMid: 'HurtGroundedHigh', HurtGroundedLow: 'HurtGroundedMid', HurtGroundedHigh: 'HurtAerial', HurtAerial: 'Wait',
		Getup: 'Knockdown', Knockdown: 'HurtAerial', WallSlam: 'HurtAerial', Grab: 'Wait', Grabbed: 'HurtAerial',
		ForwardThrow: 'Grab', ThrowTech: 'ParryHigh', Burst: 'ParryHigh', InstantCancel: 'Wait', Taunt: 'Wait', ParryHigh: 'Wait', Jump: 'Wait',
	};

	const TYPES = ['Movement', 'Attack', 'Special', 'Super', 'Defense'];
	const AIR = ['On the ground', 'In the air', 'Both'];
	const HEIGHTS = ['High', 'Mid', 'Low'];
	const STATS = [
		['gravity', 'Gravity', '0.5'], ['ground_friction', 'Ground friction', 'game default'], ['air_friction', 'Air friction', 'game default'],
		['max_ground_speed', 'Max ground speed', 'game default'], ['max_air_speed', 'Max air speed', '13'], ['max_fall_speed', 'Max fall speed', '8'],
		['num_air_movements', 'Air options', '2'], ['num_feints', 'Feints', '2'], ['damage_taken_modifier', 'Damage taken ×', '1.0'],
		['knockback_taken_modifier', 'Knockback taken ×', '1.0'],
	];
	const SOUNDS = [
		'', 'res://sound/common/hit1.wav', 'res://sound/common/hit2.wav', 'res://sound/common/hit3.wav', 'res://sound/common/hit4.wav',
		'res://sound/common/hit5.wav', 'res://sound/common/slash1.wav', 'res://sound/common/slash2.wav', 'res://sound/common/slash3.wav',
		'res://sound/common/slash4.wav', 'res://sound/common/swish.wav', 'res://sound/common/swish2.wav', 'res://sound/common/swish_long.wav',
		'res://sound/common/swipe1.wav', 'res://sound/common/whiff1.wav', 'res://sound/common/dash1.wav', 'res://sound/common/jump1.wav',
		'res://sound/common/explosion1.wav', 'res://sound/common/explosion2.wav', 'res://sound/common/explosion3.wav',
		'res://sound/common/explosion4.wav', 'res://sound/common/explosion5.wav', 'res://sound/common/explosion6.wav',
		'res://sound/common/rocket1.wav', 'res://sound/common/rocket2.wav', 'res://sound/common/super.wav', 'res://sound/common/super2.wav',
		'res://sound/common/super3.wav', 'res://sound/common/knockdown.wav', 'res://sound/common/clash1.wav', 'res://sound/common/catch.wav',
		'res://sound/common/burst.wav', 'res://sound/common/dink.wav',
	];
	const SPARKS = [
		'', 'res://fx/HitEffect1.tscn', 'res://fx/hitsparks/HitEffect1Alt.tscn', 'res://fx/hitsparks/HitEffect2Alt.tscn',
		'res://fx/hitsparks/FireHitEffect.tscn', 'res://fx/hitsparks/ElectricHitEffect.tscn', 'res://fx/hitsparks/AcidHitEffect.tscn',
		'res://fx/hitsparks/DustHitEffect.tscn', 'res://fx/hitsparks/CoinHitEffect.tscn', 'res://fx/hitsparks/HeartHitEffect.tscn',
		'res://fx/hitsparks/PetalHitEffect.tscn', 'res://fx/SmallExplosion.tscn',
	];
	const soundName = (p) => p ? p.split('/').pop().replace(/\.\w+$/, '') : 'None';
	const sparkName = (p) => p ? p.split('/').pop().replace(/\.tscn$/, '').replace(/HitEffect/, ' hit') : 'Game default';

	const BLOCKS = {
		hitbox: { label: 'Hitbox', make: () => ({ kind: 'hitbox', tick: 4, active: 3, x: 18, y: -18, w: 12, h: 8, damage: 60, hitstun: 15, hitlag: 5, kb: '6', dx: '1', dy: '-0.5', height: 1, knockdown: false, launch: false, plus: 0, sound: 'res://sound/common/hit2.wav', spark: '' }) },
		force: { label: 'Push', make: () => ({ kind: 'force', tick: 2, x: '4', y: '0' }) },
		move: { label: 'Teleport', make: () => ({ kind: 'move', tick: 2, x: '40', y: '0' }) },
		stop: { label: 'Stop moving', make: () => ({ kind: 'stop', tick: 6 }) },
		invuln: { label: 'Invincible', make: () => ({ kind: 'invuln', tick: 1, active: 6 }) },
		sound: { label: 'Sound', make: () => ({ kind: 'sound', tick: 1, sound: 'res://sound/common/swish.wav' }) },
	};
	const BLOCK_COLORS = { hitbox: '#e04848', force: '#4890e0', move: '#48c0e0', stop: '#888', invuln: '#e0c048', sound: '#48e090' };

	// ------------------------------------------------------------------
	// Small helpers
	// ------------------------------------------------------------------
	function h(tag, props, ...kids) {
		const el = document.createElement(tag);
		for (const [k, v] of Object.entries(props || {})) {
			if (v == null || v === false) continue;
			if (k === 'class') el.className = v;
			else if (k === 'value') el.value = v;
			else if (k === 'style') el.style.cssText = v;
			else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
			else if (k in el && typeof v !== 'string') el[k] = v;
			else el.setAttribute(k, v === true ? '' : v);
		}
		for (const kid of kids.flat()) {
			if (kid == null || kid === false) continue;
			el.appendChild(typeof kid === 'string' || typeof kid === 'number' ? document.createTextNode(String(kid)) : kid);
		}
		return el;
	}
	const uid = () => Math.random().toString(36).slice(2, 10);
	const clone = (o) => JSON.parse(JSON.stringify(o));
	const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
	const int = (v, d = 0) => Math.round(num(v, d));
	const fstr = (v, d = '0') => { const n = Number(v); return Number.isFinite(n) ? String(n) : d; };
	const gdStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
	const safeId = (s) => String(s).normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '') || 'Custom';
	const u16 = (b, o) => b[o] | (b[o + 1] << 8);
	const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

	// ------------------------------------------------------------------
	// Sprite library: readers for the game pack and each mod zip, and the
	// animations found in their scenes.
	// ------------------------------------------------------------------
	const lib = { state: 'idle', promise: null, sources: [], icons: [], readers: {}, hasGame: false, message: '' };

	function pckReader(pack, files) {
		const map = new Map(files.map((f) => [f.path, f]));
		return {
			has: (p) => map.has(p),
			paths: () => map.keys(),
			size: (p) => (map.get(p) || {}).size || 0,
			async read(p) {
				const f = map.get(p);
				if (!f) return null;
				return new Uint8Array(await pack.slice(f.offset, f.offset + f.size).arrayBuffer());
			},
		};
	}

	function zipReader(blob, entries) {
		const src = WebportZip.blobSource(blob);
		const map = new Map(entries.filter((e) => !e.name.endsWith('/')).map((e) => ['res://' + e.name.replace(/\\/g, '/'), e]));
		return {
			has: (p) => map.has(p),
			paths: () => map.keys(),
			size: (p) => (map.get(p) || {}).size || 0,
			async read(p) {
				const e = map.get(p);
				if (!e) return null;
				return new Uint8Array(await (await WebportZip.extract(src, e)).arrayBuffer());
			},
		};
	}

	// Splits a text scene/resource into sections.
	const SECTION = /^\[(gd_scene|gd_resource|ext_resource|sub_resource|node|resource|connection|editable)\b([^\n]*)\]\s*$/;
	function parseRes(text) {
		const ext = new Map(), sub = new Map(), nodes = [];
		let head = null, resource = null, cur = null;
		const attr = (s, k) => { const m = s.match(new RegExp('\\b' + k + '=("((?:[^"\\\\]|\\\\.)*)"|[^\\s\\]]+)')); return m ? (m[2] != null ? m[2] : m[1]) : null; };
		for (const line of text.split(/\r?\n/)) {
			const m = line.match(SECTION);
			if (m) {
				const kind = m[1], a = m[2];
				cur = { kind, a, body: [] };
				if (kind === 'ext_resource') ext.set(attr(a, 'id'), { path: attr(a, 'path'), type: attr(a, 'type') });
				else if (kind === 'sub_resource') sub.set(attr(a, 'id'), cur);
				else if (kind === 'node') { cur.name = attr(a, 'name'); cur.parent = attr(a, 'parent'); cur.instance = (a.match(/instance=ExtResource\(\s*([^)\s]+)\s*\)/) || [])[1]; cur.type = attr(a, 'type'); nodes.push(cur); }
				else if (kind === 'resource') resource = cur;
				else if (kind === 'gd_scene' || kind === 'gd_resource') { head = cur; cur.type = attr(a, 'type'); }
				continue;
			}
			if (cur) cur.body.push(line);
		}
		for (const s of [...sub.values(), ...nodes, resource].filter(Boolean)) {
			s.text = s.body.join('\n');
			s.type = s.type || attr(s.a, 'type');
		}
		return { head, ext, sub, nodes, resource };
	}

	const vec = (text, key, d) => {
		const m = text.match(new RegExp('^' + key + ' = Vector2\\( *([-\\d.e]+), *([-\\d.e]+) *\\)', 'm'));
		return m ? [Number(m[1]), Number(m[2])] : d;
	};

	// Animations of one SpriteFrames section, as frame references.
	function readSpriteFrames(res, text, readerId, base) {
		const anims = [];
		const re = /\{\s*"frames":\s*\[([^\]]*)\],\s*"loop":\s*(true|false),\s*"name":\s*"((?:[^"\\]|\\.)*)",\s*"speed":\s*([-\d.e]+)\s*\}/g;
		let m;
		while ((m = re.exec(text))) {
			const frames = [];
			for (const f of m[1].matchAll(/(Ext|Sub)Resource\(\s*([^)\s]+)\s*\)/g)) {
				const ref = resolveTexture(res, f[1], f[2], readerId, base);
				if (ref) frames.push(ref);
			}
			if (frames.length) anims.push({ name: m[3].replace(/\\(.)/g, '$1'), loop: m[2] === 'true', speed: Number(m[4]) || 5, frames });
		}
		return anims;
	}

	function resolveTexture(res, kind, id, readerId) {
		if (kind === 'Ext') {
			const e = res.ext.get(id);
			if (!e || !e.path || !/\.(png|webp|jpg|jpeg)$/i.test(e.path)) return null;
			return { s: readerId, p: e.path };
		}
		const s = res.sub.get(id);
		if (!s || s.type !== 'AtlasTexture') return null;
		const a = s.text.match(/^atlas = ExtResource\(\s*([^)\s]+)\s*\)/m);
		const r = s.text.match(/^region = Rect2\( *([-\d.]+), *([-\d.]+), *([-\d.]+), *([-\d.]+) *\)/m);
		const e = a && res.ext.get(a[1]);
		if (!e || !r) return null;
		return { s: readerId, p: e.path, r: [r[1], r[2], r[3], r[4]].map(Number) };
	}

	// Reads one scene or resource file into zero or more sources.
	function scanResFile(text, path, readerId, group, out, tresXf) {
		if (!text.includes('SpriteFrames')) return;
		const res = parseRes(text);
		const fileLabel = path.split('/').pop().replace(/\.t(scn|res)$/, '');
		if (res.head && res.head.kind === 'gd_resource' && res.head.type === 'SpriteFrames' && res.resource) {
			const anims = readSpriteFrames(res, res.resource.text, readerId);
			if (anims.length) out.push({ id: readerId + '|' + path, label: fileLabel, group, path, anims, xf: { ...BASE_XF }, isChar: false, readerId });
			return;
		}
		const root = res.nodes.find((n) => n.parent == null);
		// A fighter's scene instances BaseChar.tscn (BaseChar itself is skipped).
		const inst = root && root.instance && res.ext.get(root.instance);
		const fromBase = !!(inst && /\/BaseChar\.tscn$/.test(inst.path || ''));
		const isFighter = fromBase || !!(root && /groups=\[[^\]]*"Fighter"/.test(root.a));
		const sprite = isFighter && (res.nodes.find((n) => n.name === 'Sprite' && n.parent === 'Flip') || res.nodes.find((n) => /^frames = /m.test(n.text)));
		let charFrames = null;
		if (sprite) {
			const pos = vec(sprite.text, 'position', [0, 0]);
			const off = vec(sprite.text, 'offset', fromBase ? [BASE_XF.ox, BASE_XF.oy] : [0, 0]);
			const sc = vec(sprite.text, 'scale', [1, 1]);
			const xf = { px: pos[0], py: pos[1], ox: off[0], oy: off[1], sx: sc[0], sy: sc[1] };
			const fm = sprite.text.match(/^frames = (Ext|Sub)Resource\(\s*([^)\s]+)\s*\)/m);
			if (fm && fm[1] === 'Sub') charFrames = { id: fm[2], xf };
			if (fm && fm[1] === 'Ext') {
				const e = res.ext.get(fm[2]);
				if (e && !tresXf.has(e.path)) tresXf.set(e.path, { xf, label: root ? root.name : fileLabel });
			}
		}
		let n = 0;
		for (const [id, s] of res.sub) {
			if (s.type !== 'SpriteFrames') continue;
			const anims = readSpriteFrames(res, s.text, readerId);
			if (!anims.length) continue;
			const isChar = !!(charFrames && charFrames.id === id);
			const label = (isChar && root ? root.name : fileLabel) + (n++ && !isChar ? ` (${n})` : '');
			out.push({ id: readerId + '|' + path + '|' + id, label, group, path, anims, xf: isChar ? charFrames.xf : { ...BASE_XF }, isChar, readerId });
		}
	}

	const ICON_PATH = /(action_?icons?|action_?buttons?|\/icons?\/|button)/i;

	async function scanReader(reader, readerId, group, filter, out, icons) {
		const tresXf = new Map();
		const files = [...reader.paths()].filter((p) => /\.t(scn|res)$/.test(p) && filter(p) && reader.size(p) < 8e6 && !/^res:\/\/characters\/BaseChar\w*\.tscn$/.test(p));
		const local = [];
		for (const p of files) {
			try { scanResFile(dec.decode(await reader.read(p)), p, readerId, group, local, tresXf); } catch (e) { console.warn('Character Builder: could not read', p, e); }
		}
		for (const s of local) {
			const t = tresXf.get(s.path);
			if (t && !s.isChar) { s.xf = t.xf; s.isChar = true; s.label = t.label; }
		}
		local.sort((a, b) => (b.isChar - a.isChar) || a.label.localeCompare(b.label));
		out.push(...local);
		for (const p of reader.paths()) {
			if (!filter(p)) continue;
			let png = null;
			if (/\.png\.import$/i.test(p)) png = p.slice(0, -7);
			else if (/\.png$/i.test(p) && !reader.has(p + '.import')) png = p;
			if (png && ICON_PATH.test(png)) icons.push({ s: readerId, p: png, group });
		}
	}

	async function loadLibrary(force) {
		if (lib.promise && !force) return lib.promise;
		lib.state = 'loading';
		lib.promise = (async () => {
			const sources = [], icons = [], readers = {};
			lib.hasGame = false;
			const game = await WebportStorage.getGame();
			if (game) {
				try {
					setLibMsg('Reading the base cast from your game file...');
					const pack = await WebportPck.locatePack(game);
					const { files } = await WebportPck.readIndex(pack);
					readers.game = pckReader(pack, files);
					await scanReader(readers.game, 'game', 'Base game', (p) => p.startsWith('res://characters/'), sources, icons);
					lib.hasGame = true;
				} catch (e) { console.warn('Character Builder: game file', e); }
			}
			const mods = await WebportStorage.listMods();
			for (const [i, m] of mods.entries()) {
				setLibMsg(`Reading mods (${i + 1}/${mods.length}): ${m.name}...`);
				try {
					const entries = await WebportZip.list(WebportZip.blobSource(m.blob));
					const rd = zipReader(m.blob, entries);
					if ([...rd.paths()].some((p) => /\/builder\.json$/.test(p) && p.split('/').length === 4)) continue; // made here
					const id = 'mod:' + m.name;
					readers[id] = rd;
					let group = m.name.replace(/\.zip$/i, '');
					const meta = [...rd.paths()].find((p) => /^res:\/\/[^/]+\/_metadata$/.test(p));
					if (meta) {
						try { const j = JSON.parse(dec.decode(await rd.read(meta)).trim()); group = j.friendly_name || j.name || group; } catch (e) { /* keep zip name */ }
					}
					await scanReader(rd, id, group, (p) => !p.startsWith('res://.import/'), sources, icons);
				} catch (e) { console.warn('Character Builder: mod', m.name, e); }
			}
			lib.readers = readers;
			lib.sources = sources;
			lib.icons = icons;
			lib.state = 'ready';
			const chars = sources.filter((s) => s.isChar).length;
			setLibMsg(`${chars} character${chars === 1 ? '' : 's'} and ${sources.length - chars} other sprite sets loaded` +
				(lib.hasGame ? '.' : '. Pick your game file on the Play tab to add the base cast.'));
			return lib;
		})();
		return lib.promise;
	}

	function setLibMsg(t) {
		lib.message = t;
		const el = document.getElementById('hcb-lib');
		if (el) el.textContent = t;
	}

	// ------------------------------------------------------------------
	// Textures: PNGs, or Godot .stex files found through their .import file.
	// ------------------------------------------------------------------
	const texCache = new Map();
	const fkey = (f) => f.s + '|' + f.p + (f.r ? '|' + f.r.join(',') : '');

	function decodeStex(b) {
		if (!b || b.length < 20 || dec.decode(b.subarray(0, 4)) !== 'GDST') throw new Error('not a texture');
		const w = u16(b, 4), hgt = u16(b, 8), df = u32(b, 16);
		if (df & (3 << 20)) {
			const size = u32(b, 24);
			const tag = dec.decode(b.subarray(28, 32));
			return { bytes: b.subarray(32, 28 + size), type: tag === 'WEBP' ? 'image/webp' : 'image/png' };
		}
		// Uncompressed: L8, LA8, R8, RG8, RGB8, RGBA8.
		const fmt = df & 0xfffff;
		const bpp = [1, 2, 1, 2, 3, 4][fmt];
		if (!bpp) throw new Error('texture format ' + fmt + ' is not supported');
		const src = b.subarray(20), px = new ImageData(w, hgt), d = px.data;
		for (let i = 0; i < w * hgt; i++) {
			const o = i * bpp;
			let r, g, bl, a = 255;
			if (fmt === 0 || fmt === 2) { r = g = bl = src[o]; } else if (fmt === 1) { r = g = bl = src[o]; a = src[o + 1]; } else if (fmt === 3) { r = src[o]; g = src[o + 1]; bl = 0; } else { r = src[o]; g = src[o + 1]; bl = src[o + 2]; if (fmt === 5) a = src[o + 3]; }
			d.set([r, g, bl, a], i * 4);
		}
		return { pixels: px };
	}

	async function readImage(f) {
		const own = lib.readers[f.s];
		if (own && own.has(f.p)) return { bytes: await own.read(f.p), type: 'image/png', game: f.s === 'game' };
		const tries = [own, lib.readers.game].filter((r, i, a) => r && a.indexOf(r) === i);
		for (const r of tries) {
			if (!r.has(f.p + '.import')) continue;
			const imp = dec.decode(await r.read(f.p + '.import'));
			const m = imp.match(/^path(?:\.[a-z0-9]+)?="([^"]+)"/m);
			if (!m) continue;
			const holder = r.has(m[1]) ? r : (lib.readers.game && lib.readers.game.has(m[1]) ? lib.readers.game : null);
			if (!holder) continue;
			const img = decodeStex(await holder.read(m[1]));
			return { ...img, game: holder === lib.readers.game && r === lib.readers.game };
		}
		throw new Error('missing ' + f.p);
	}

	// -> Promise<{ bmp, bytes?, game }>; bmp is cropped to the atlas region.
	function loadTex(f) {
		const k = fkey(f);
		if (!texCache.has(k)) {
			texCache.set(k, (async () => {
				const img = await readImage(f);
				let bmp = img.pixels ? await createImageBitmap(img.pixels) : await createImageBitmap(new Blob([img.bytes], { type: img.type }));
				if (f.r) bmp = await createImageBitmap(bmp, f.r[0], f.r[1], Math.max(1, f.r[2]), Math.max(1, f.r[3]));
				return { bmp, bytes: !f.r && img.type === 'image/png' ? img.bytes : null, game: img.game };
			})().catch((e) => { console.warn('Character Builder:', e.message || e); texCache.delete(k); return null; }));
		}
		return texCache.get(k);
	}

	// A small canvas that shows a frame, fitted and pixelated.
	function thumb(f, size = 48, cls = '') {
		const c = h('canvas', { width: size, height: size, class: cls });
		if (f) {
			c.title = f.p.split('/').pop();
			loadTex(f).then((t) => {
				if (!t) { c.title += ' (could not load)'; return; }
				const g = c.getContext('2d');
				g.imageSmoothingEnabled = false;
				const box = contentBox(t.bmp);
				const s = Math.min(size / box.w, size / box.h);
				g.drawImage(t.bmp, box.x, box.y, box.w, box.h, (size - box.w * s) / 2, (size - box.h * s) / 2, box.w * s, box.h * s);
			});
		}
		return c;
	}

	// The part of an image that isn't transparent (cached per bitmap).
	const boxCache = new WeakMap();
	function contentBox(bmp) {
		if (boxCache.has(bmp)) return boxCache.get(bmp);
		const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
		g.drawImage(bmp, 0, 0);
		const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
		let x0 = bmp.width, y0 = bmp.height, x1 = -1, y1 = -1;
		for (let y = 0; y < bmp.height; y++) for (let x = 0; x < bmp.width; x++) {
			if (d[(y * bmp.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		}
		const box = x1 < 0 ? { x: 0, y: 0, w: bmp.width, h: bmp.height } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
		boxCache.set(bmp, box);
		return box;
	}

	// ------------------------------------------------------------------
	// Project (what the player is building). Kept in localStorage.
	// ------------------------------------------------------------------
	const DRAFTS = 'hcb-drafts';
	function newMove(n) {
		return { id: uid(), title: n ? `Move ${n}` : 'New Move', type: 1, air: 0, frames: [], tpf: 3, length: 0, loop: false, grav: true, enterX: '1', enterY: '0', enterSpeed: '0', startSound: 'res://sound/common/swish.wav', meter: 0, icon: null, blocks: [BLOCKS.hitbox.make()] };
	}
	function newProject() {
		const slots = {};
		for (const [k] of SLOTS) slots[k] = { frames: [], xf: null };
		return { v: 1, id: uid(), name: 'My Fighter', author: '', description: 'Made with the Hustle Character Builder.', version: '1.0', stats: {}, bodyFrom: '', slots, portrait: null, moves: [], updated: Date.now() };
	}
	const drafts = () => { try { return JSON.parse(localStorage.getItem(DRAFTS) || '{}'); } catch (e) { return {}; } };
	let saveTimer = 0;
	function touch() {
		proj.updated = Date.now();
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			try { const d = drafts(); d[proj.id] = proj; localStorage.setItem(DRAFTS, JSON.stringify(d)); } catch (e) { console.warn('Character Builder: draft not saved', e); }
		}, 400);
	}

	let proj = newProject();
	let sel = { kind: 'none' }; // { kind: 'move', id } | { kind: 'slot', key }
	let selBlock = 0;
	let tick = 0, playing = true, lastTime = 0, raf = 0;

	const curMove = () => sel.kind === 'move' ? proj.moves.find((m) => m.id === sel.id) : null;
	// Frames and transform of whatever the preview shows.
	function viewAnim() {
		const m = curMove();
		if (m) return { frames: m.frames, tpf: Math.max(1, int(m.tpf, 1)), length: moveLength(m), loop: m.loop, move: m };
		if (sel.kind === 'slot') {
			const s = slotFrames(sel.key);
			return { frames: s, tpf: 4, length: Math.max(1, s.length * 4), loop: true, move: null };
		}
		return { frames: [], tpf: 1, length: 1, loop: true, move: null };
	}
	const moveLength = (m) => Math.max(1, int(m.length) > 0 ? int(m.length) : m.frames.length * Math.max(1, int(m.tpf, 1)));

	// A slot's frames, borrowing from its fallback slot when empty.
	function slotFrames(key, seen = new Set()) {
		const s = proj.slots[key];
		if (s && s.frames.length) return s.frames;
		if (seen.has(key)) return [];
		seen.add(key);
		return SLOT_FALLBACK[key] ? slotFrames(SLOT_FALLBACK[key], seen) : [];
	}

	// A frame reference as stored in the project carries its source's
	// transform, so frames from different characters line up.
	const frameRef = (f, src) => ({ s: f.s, p: f.p, r: f.r || null, xf: src ? { ...src.xf } : { ...BASE_XF } });

	// Fills every body slot from one character's animations.
	function copyBody(src) {
		const byName = new Map(src.anims.map((a) => [a.name.toLowerCase().replace(/[^a-z0-9]/g, ''), a]));
		for (const [key] of SLOTS) {
			const names = [key.toLowerCase(), ...(SLOT_ALIASES[key] || [])];
			const a = names.map((n) => byName.get(n)).find(Boolean);
			proj.slots[key] = { frames: a ? a.frames.map((f) => frameRef(f, src)) : [] };
		}
		proj.bodyFrom = src.id;
		touch();
	}

	// ------------------------------------------------------------------
	// UI
	// ------------------------------------------------------------------
	let root = null;
	function mount() {
		root = document.getElementById('tab-builder');
		root.textContent = '';
		root.appendChild(h('div', { class: 'hcb' },
			h('div', { class: 'hcb-top' },
				h('div', { class: 'hcb-title' }, 'Hustle Character Builder', h('span', { class: 'hcb-exp', title: 'This feature is still being made. Characters may not work perfectly in game.' }, 'EXPERIMENTAL')),
				h('select', { id: 'hcb-open', title: 'Open a saved character', onchange: onOpen }),
				h('button', { class: 'secondary', onclick: () => { if (confirm('Start a new character? Your current one stays in the Open list.')) { proj = newProject(); sel = { kind: 'none' }; autoBody(); render(); } } }, 'New'),
				h('button', { class: 'secondary', onclick: deleteDraft }, 'Delete'),
				h('button', { class: 'good', onclick: () => exportMod('install') }, 'Save to my mods'),
				h('button', { onclick: () => exportMod('download') }, 'Download .zip'),
			),
			h('p', { class: 'hcb-lib', id: 'hcb-lib' }, lib.message || 'Loading sprites...'),
			h('div', { class: 'hcb-cols' }, h('div', { id: 'hcb-left' }), h('div', { id: 'hcb-right' })),
		));
		render();
	}

	function fillOpenList() {
		const s = document.getElementById('hcb-open');
		if (!s) return;
		s.textContent = '';
		s.appendChild(h('option', { value: '' }, 'Open...'));
		const d = Object.values(drafts()).sort((a, b) => b.updated - a.updated);
		if (d.length) s.appendChild(h('optgroup', { label: 'Saved in this browser' }, d.map((p) => h('option', { value: 'draft:' + p.id, selected: p.id === proj.id }, p.name || 'Unnamed'))));
		WebportStorage.listMods().then(async (mods) => {
			const made = [];
			for (const m of mods) {
				try {
					const entries = await WebportZip.list(WebportZip.blobSource(m.blob));
					if (entries.some((e) => /^[^/]+\/builder\.json$/.test(e.name))) made.push(m);
				} catch (e) { /* not a zip */ }
			}
			if (made.length) s.appendChild(h('optgroup', { label: 'In my mods' }, made.map((m) => h('option', { value: 'mod:' + m.name }, m.name))));
		});
	}

	async function onOpen(ev) {
		const v = ev.target.value;
		ev.target.value = '';
		if (!v) return;
		try {
			if (v.startsWith('draft:')) proj = clone(drafts()[v.slice(6)]);
			else {
				const m = (await WebportStorage.listMods()).find((x) => x.name === v.slice(4));
				const src = WebportZip.blobSource(m.blob);
				const e = (await WebportZip.list(src)).find((x) => /^[^/]+\/builder\.json$/.test(x.name));
				proj = JSON.parse(await (await WebportZip.extract(src, e)).text());
			}
			sel = proj.moves[0] ? { kind: 'move', id: proj.moves[0].id } : { kind: 'none' };
			render();
		} catch (e) { ctx.fail(e); }
	}

	function deleteDraft() {
		if (!confirm(`Delete "${proj.name}" from this browser? A copy saved to your mods stays there.`)) return;
		const d = drafts();
		delete d[proj.id];
		localStorage.setItem(DRAFTS, JSON.stringify(d));
		proj = newProject();
		sel = { kind: 'none' };
		autoBody();
		render();
	}

	function render() {
		if (!root) return;
		fillOpenList();
		renderLeft();
		renderRight();
	}

	function field(label, input, cls = '') { return h('label', { class: 'hcb-field ' + cls }, label, input); }
	function textIn(obj, key, opts = {}) {
		return h(opts.area ? 'textarea' : 'input', {
			type: opts.type || 'text', value: obj[key] == null ? '' : obj[key], placeholder: opts.ph || '', step: opts.step || 'any',
			oninput: (e) => { obj[key] = opts.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value; touch(); if (opts.live) opts.live(); },
			onchange: () => { if (opts.after) opts.after(); },
		});
	}
	function selectIn(obj, key, options, after) {
		return h('select', { onchange: (e) => { const v = e.target.value; obj[key] = typeof obj[key] === 'number' ? Number(v) : v; touch(); if (after) after(); } },
			options.map(([v, t]) => h('option', { value: v, selected: String(obj[key]) === String(v) }, t)));
	}
	function checkIn(obj, key, label, after) {
		return h('label', { class: 'hcb-field check' }, h('input', { type: 'checkbox', checked: !!obj[key], onchange: (e) => { obj[key] = e.target.checked; touch(); if (after) after(); } }), label);
	}

	function renderLeft() {
		const el = document.getElementById('hcb-left');
		el.textContent = '';
		// Character
		el.appendChild(h('div', { class: 'hcb-panel' },
			h('h3', {}, 'Character'),
			h('div', { class: 'hcb-grid' },
				field('Name', textIn(proj, 'name', { after: renderLeft })),
				field('Made by', textIn(proj, 'author', { ph: 'Your name' })),
				field('Description', textIn(proj, 'description', { area: true }), 'wide'),
			),
			h('details', {},
				h('summary', { style: 'cursor:pointer;margin:8px 0 6px;font-size:13px' }, 'Stats'),
				h('p', { class: 'hcb-help' }, 'Leave a box empty to keep the game default (shown in grey).'),
				h('div', { class: 'hcb-grid' },
					STATS.map(([k, label, ph]) => field(label, textIn(proj.stats, k, { type: 'number', ph }))),
					field('Copy stats from', h('select', { onchange: (e) => { copyStats(e.target.value); e.target.value = ''; } },
						h('option', { value: '' }, 'Pick a character...'),
						lib.sources.filter((s) => s.isChar).map((s) => h('option', { value: s.id }, `${s.label} (${s.group})`))), 'wide'),
				),
			),
			h('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:8px' },
				thumb(proj.portrait, 40, 'hcb-thumb'),
				h('div', { style: 'flex:1;font-size:12px;color:#aaa' }, 'Portrait', h('br'), h('small', {}, proj.portrait ? proj.portrait.p.split('/').pop() : 'Game default')),
				h('button', { class: 'secondary small', onclick: () => openPicker({ mode: 'frame', title: 'Pick a portrait frame', onPick: (f, src) => { proj.portrait = frameRef(f, src); touch(); renderLeft(); } }) }, 'Pick'),
				proj.portrait && h('button', { class: 'secondary small', onclick: () => { proj.portrait = null; touch(); renderLeft(); } }, 'Clear'),
			),
		));
		// Body
		const chars = lib.sources.filter((s) => s.isChar);
		el.appendChild(h('div', { class: 'hcb-panel' },
			h('h3', {}, 'Body animations'),
			h('p', { class: 'hcb-help' }, 'Every fighter needs these for idling, jumping, getting hit and so on. Copy a whole body from any character, then swap single animations by clicking them.'),
			h('div', { style: 'display:flex;gap:6px;margin-bottom:8px' },
				h('select', { id: 'hcb-bodyfrom', style: 'flex:1' },
					chars.length ? chars.map((s) => h('option', { value: s.id, selected: s.id === proj.bodyFrom }, `${s.label} (${s.group})`)) : h('option', { value: '' }, lib.state === 'ready' ? 'No characters found' : 'Loading...')),
				h('button', { class: 'secondary', onclick: () => { const s = lib.sources.find((x) => x.id === document.getElementById('hcb-bodyfrom').value); if (s) { copyBody(s); render(); } } }, 'Copy body'),
			),
			h('div', { class: 'hcb-slots' }, SLOTS.map(([key, label]) => {
				const own = proj.slots[key] && proj.slots[key].frames.length;
				const fr = slotFrames(key);
				return h('div', { class: 'hcb-slot' + (sel.kind === 'slot' && sel.key === key ? ' sel' : '') + (fr.length ? '' : ' empty'), title: key, onclick: () => { sel = { kind: 'slot', key }; tick = 0; render(); } },
					thumb(fr[0], 32, 'hcb-thumb'), h('span', { class: 'n' }, label), h('span', { class: 'c' }, own ? String(fr.length) : (fr.length ? '↩' : '!')));
			})),
		));
		// Moves
		el.appendChild(h('div', { class: 'hcb-panel' },
			h('h3', {}, 'Moves', h('button', { class: 'grow small', onclick: addMove }, '+ Add move')),
			proj.moves.length ? h('div', { class: 'hcb-moves' }, proj.moves.map((m) => h('div', { class: 'hcb-move' + (sel.kind === 'move' && sel.id === m.id ? ' sel' : ''), onclick: () => { sel = { kind: 'move', id: m.id }; selBlock = 0; tick = 0; render(); } },
				thumb(m.icon || m.frames[0], 32, 'hcb-thumb'),
				h('div', { class: 't' }, h('b', {}, m.title || 'Untitled'), h('small', {}, `${AIR[m.air]} · ${moveLength(m)} ticks · ${m.blocks.filter((b) => b.kind === 'hitbox').length} hitbox(es)`)),
				h('span', { class: 'hcb-type t' + m.type }, TYPES[m.type]),
			))) : h('p', { class: 'hcb-help' }, 'No moves yet. Add one, pick its animation, and place hitboxes on the timeline.'),
		));
	}

	function copyStats(id) {
		const s = lib.sources.find((x) => x.id === id);
		if (!s) return;
		lib.readers[s.readerId].read(s.path).then((b) => {
			const res = parseRes(dec.decode(b));
			const r = res.nodes.find((n) => n.parent == null);
			proj.stats = {};
			for (const [k] of STATS) {
				const m = r && r.text.match(new RegExp('^' + k + ' = "?([-\\d.]+)"?', 'm'));
				if (m) proj.stats[k] = Number(m[1]);
			}
			touch();
			renderLeft();
		}).catch(ctx.fail);
	}

	function addMove() {
		const m = newMove(proj.moves.length + 1);
		proj.moves.push(m);
		sel = { kind: 'move', id: m.id };
		selBlock = 0;
		tick = 0;
		touch();
		render();
		openPicker({ mode: 'anim', title: 'Pick an animation for ' + m.title, onPick: (a, src) => { m.frames = a.frames.map((f) => frameRef(f, src)); m.loop = false; touch(); render(); } });
	}

	// ---------------- right side: preview + editor ----------------
	function renderRight() {
		const el = document.getElementById('hcb-right');
		el.textContent = '';
		const m = curMove();
		if (sel.kind === 'slot') {
			const key = sel.key, label = SLOTS.find((s) => s[0] === key)[1];
			const own = proj.slots[key].frames.length;
			el.appendChild(h('div', { class: 'hcb-panel' },
				h('h3', {}, 'Body: ' + label, h('small', { style: 'color:#888;font-weight:normal' }, `(${key})`)),
				h('div', { class: 'hcb-editor' },
					h('div', {}, stage(), stageBar()),
					h('div', {},
						h('p', { class: 'hcb-help' }, own ? `${own} frame(s).` : (slotFrames(key).length ? `Empty, so it borrows "${SLOT_FALLBACK[key]}".` : 'Empty.')),
						framesRow(proj.slots[key].frames),
						h('div', { class: 'hcb-addrow' },
							h('button', { onclick: () => openPicker({ mode: 'anim', title: 'Pick an animation for ' + label, onPick: (a, src) => { proj.slots[key].frames = a.frames.map((f) => frameRef(f, src)); touch(); render(); } }) }, 'Pick animation'),
							h('button', { onclick: () => openPicker({ mode: 'frame', multi: true, title: 'Add frames to ' + label, onPick: (f, src) => { proj.slots[key].frames.push(frameRef(f, src)); touch(); render(); } }) }, 'Add single frames'),
							own && h('button', { class: 'danger', onclick: () => { proj.slots[key].frames = []; touch(); render(); } }, 'Clear'),
						),
					),
				),
			));
		} else if (m) {
			el.appendChild(moveEditor(m));
		} else {
			el.appendChild(h('div', { class: 'hcb-panel hcb-empty' },
				h('p', {}, 'Pick a body animation or a move on the left to edit it here.'),
				h('p', { class: 'hcb-help' }, 'When you are done, press "Save to my mods" and turn on mods in the game\'s settings, or "Download .zip" to share it.'),
				h('button', { onclick: addMove }, '+ Add your first move')));
		}
		startLoop();
	}

	function moveEditor(m) {
		const rerender = () => { renderRight(); renderLeftSoon(); };
		return h('div', { class: 'hcb-panel' },
			h('h3', {}, 'Move', h('span', { class: 'grow', style: 'display:flex;gap:6px' },
				h('button', { class: 'secondary small', onclick: () => { const c = clone(m); c.id = uid(); c.title += ' copy'; proj.moves.splice(proj.moves.indexOf(m) + 1, 0, c); sel = { kind: 'move', id: c.id }; touch(); render(); } }, 'Duplicate'),
				h('button', { class: 'danger small', onclick: () => { if (!confirm(`Delete ${m.title}?`)) return; proj.moves.splice(proj.moves.indexOf(m), 1); sel = { kind: 'none' }; touch(); render(); } }, 'Delete'))),
			h('div', { class: 'hcb-editor' },
				h('div', {},
					stage(), stageBar(), timelineBar(m),
					h('p', { class: 'hcb-help' }, 'Drag a hitbox to move it. Drag its bottom-right corner to resize it. The green box is where you can be hit.'),
				),
				h('div', {},
					h('div', { class: 'hcb-grid' },
						field('Name in the menu', textIn(m, 'title', { live: renderLeftSoon })),
						field('Kind', selectIn(m, 'type', TYPES.map((t, i) => [i, t]), () => { if (m.type === 3 && !int(m.meter)) m.meter = 1; rerender(); })),
						field('Used', selectIn(m, 'air', AIR.map((t, i) => [i, t]), rerender)),
						field('Meter cost (bars)', selectIn(m, 'meter', [0, 1, 2, 3].map((i) => [i, i ? String(i) : 'None']), rerender)),
					),
					h('div', { class: 'hcb-grid four', style: 'margin-top:6px' },
						field('Ticks per frame', textIn(m, 'tpf', { type: 'number', live: () => { clampTick(); renderTimelineSoon(); } })),
						field('Length (ticks)', textIn(m, 'length', { type: 'number', ph: String(m.frames.length * Math.max(1, int(m.tpf, 1))), live: () => { clampTick(); renderTimelineSoon(); } })),
						field('Start push →', textIn(m, 'enterSpeed', { type: 'number' })),
						field('Push angle ↑', textIn(m, 'enterY', { type: 'number', ph: '0' })),
					),
					h('div', { style: 'display:flex;gap:14px;flex-wrap:wrap;margin:6px 0' },
						checkIn(m, 'grav', 'Gravity'), checkIn(m, 'loop', 'Loop animation'),
						field('Start sound', selectIn(m, 'startSound', SOUNDS.map((s) => [s, soundName(s)]))),
					),
					h('div', { style: 'display:flex;align-items:center;gap:8px;margin:6px 0' },
						h('b', { style: 'font-size:13px' }, 'Frames'),
						h('button', { class: 'secondary small', onclick: () => openPicker({ mode: 'anim', title: 'Pick an animation for ' + m.title, onPick: (a, src) => { m.frames = a.frames.map((f) => frameRef(f, src)); touch(); clampTick(); render(); } }) }, 'Pick animation'),
						h('button', { class: 'secondary small', onclick: () => openPicker({ mode: 'frame', multi: true, title: 'Add frames to ' + m.title, onPick: (f, src) => { m.frames.push(frameRef(f, src)); touch(); render(); } }) }, 'Add frames'),
						h('span', { style: 'margin-left:auto;display:flex;align-items:center;gap:6px;font-size:12px;color:#aaa' }, 'Icon', thumb(m.icon || m.frames[0], 28, 'hcb-thumb'),
							h('button', { class: 'secondary small', onclick: () => openPicker({ mode: 'icon', title: 'Pick a button icon', onPick: (f, src) => { m.icon = frameRef(f, src); touch(); render(); } }) }, 'Change')),
					),
					framesRow(m.frames),
					h('b', { style: 'font-size:13px;display:block;margin:10px 0 4px' }, 'Timeline blocks'),
					h('div', { class: 'hcb-addrow' }, Object.entries(BLOCKS).map(([k, b]) => h('button', { class: 'small', style: `border-left:3px solid ${BLOCK_COLORS[k]}`, onclick: () => { const nb = b.make(); nb.tick = Math.max(0, tick); m.blocks.push(nb); selBlock = m.blocks.length - 1; touch(); renderRight(); } }, '+ ' + b.label))),
					h('div', { class: 'hcb-blocks' }, m.blocks.map((b, i) => blockEditor(m, b, i))),
				),
			),
		);
	}

	let leftTimer = 0, tlTimer = 0;
	function renderLeftSoon() { clearTimeout(leftTimer); leftTimer = setTimeout(renderLeft, 250); }
	function renderTimelineSoon() {
		clearTimeout(tlTimer);
		tlTimer = setTimeout(() => {
			const old = document.getElementById('hcb-tl'), m = curMove();
			if (old && m) old.replaceWith(timelineBar(m));
			const r = document.getElementById('hcb-range');
			if (r) r.max = viewAnim().length - 1;
		}, 120);
	}
	function clampTick() { const n = viewAnim().length; if (tick >= n) tick = n - 1; if (tick < 0) tick = 0; }

	function framesRow(frames) {
		const tpf = viewAnim().tpf;
		return h('div', { class: 'hcb-frames', id: 'hcb-frames' }, frames.map((f, i) => h('div', { class: 'fr', 'data-i': i },
			h('div', { onclick: () => { tick = i * tpf; playing = false; drawStage(); } }, thumb(f, 44)),
			h('button', { title: 'Remove this frame', onclick: (e) => { e.stopPropagation(); frames.splice(i, 1); touch(); clampTick(); render(); } }, '×'))));
	}

	function blockEditor(m, b, i) {
		const live = () => { renderTimelineSoon(); drawStage(); };
		const n = (k, label, ph) => field(label, textIn(b, k, { type: 'number', ph, live }));
		let body;
		if (b.kind === 'hitbox') {
			body = h('div', {},
				h('div', { class: 'hcb-grid four' }, n('tick', 'Starts at tick'), n('active', 'Active ticks'), n('damage', 'Damage'), n('hitstun', 'Hitstun')),
				h('div', { class: 'hcb-grid four', style: 'margin-top:4px' }, n('x', 'X'), n('y', 'Y (up is −)'), n('w', 'Half width'), n('h', 'Half height')),
				h('div', { class: 'hcb-grid four', style: 'margin-top:4px' }, n('kb', 'Knockback'), n('dx', 'Send → x'), n('dy', 'Send ↑ y (up is −)'), n('hitlag', 'Hit freeze')),
				h('div', { class: 'hcb-grid three', style: 'margin-top:4px' },
					field('Hits', selectIn(b, 'height', HEIGHTS.map((t, j) => [j, t]))),
					field('Hit sound', selectIn(b, 'sound', SOUNDS.map((s) => [s, soundName(s)]))),
					field('Hit spark', selectIn(b, 'spark', SPARKS.map((s) => [s, sparkName(s)])))),
				h('div', { style: 'display:flex;gap:14px;margin-top:4px;flex-wrap:wrap;align-items:center' },
					checkIn(b, 'launch', 'Launches'), checkIn(b, 'knockdown', 'Knocks down'),
					field('Frame advantage', textIn(b, 'plus', { type: 'number', ph: '0' }))),
			);
		} else if (b.kind === 'force' || b.kind === 'move') {
			body = h('div', { class: 'hcb-grid three' }, n('tick', 'At tick'), n('x', b.kind === 'force' ? 'Push → x' : 'Move → x'), n('y', b.kind === 'force' ? 'Push ↑ y (up is −)' : 'Move ↑ y (up is −)'));
		} else if (b.kind === 'invuln') {
			body = h('div', { class: 'hcb-grid three' }, n('tick', 'From tick'), n('active', 'For ticks'));
		} else if (b.kind === 'sound') {
			body = h('div', { class: 'hcb-grid three' }, n('tick', 'At tick'), field('Sound', selectIn(b, 'sound', SOUNDS.filter(Boolean).map((s) => [s, soundName(s)]))));
		} else {
			body = h('div', { class: 'hcb-grid three' }, n('tick', 'At tick'));
		}
		return h('div', { class: `hcb-block k-${b.kind}` + (i === selBlock ? ' sel' : ''), onclick: () => { if (selBlock !== i) { selBlock = i; document.querySelectorAll('.hcb-block').forEach((x, j) => x.classList.toggle('sel', j === i)); drawStage(); } } },
			h('div', { class: 'hd', onclick: () => { tick = int(b.tick); playing = false; drawStage(); } }, BLOCKS[b.kind].label, h('small', { style: 'color:#888;font-weight:normal' }, `tick ${int(b.tick)}`),
				h('span', { class: 'grow' }, h('button', { class: 'danger small', onclick: (e) => { e.stopPropagation(); m.blocks.splice(i, 1); selBlock = Math.max(0, selBlock - 1); touch(); renderRight(); } }, 'Remove'))),
			body);
	}

	function timelineBar(m) {
		const len = moveLength(m);
		const pct = (t) => `${Math.max(0, Math.min(100, (t / len) * 100))}%`;
		const bar = h('div', { class: 'hcb-tl', id: 'hcb-tl', title: 'Click to jump to a tick' });
		let row = 0;
		for (const b of m.blocks) {
			const c = BLOCK_COLORS[b.kind];
			if (b.kind === 'hitbox' || b.kind === 'invuln') {
				bar.appendChild(h('div', { class: 'seg', style: `left:${pct(int(b.tick))};width:${pct(Math.max(1, int(b.active, 1)))};top:${2 + (row++ % 2) * 11}px;background:${c}` }));
			} else {
				bar.appendChild(h('div', { class: 'mark', style: `left:${pct(int(b.tick))};background:${c}` }));
			}
		}
		bar.appendChild(h('div', { class: 'cur', id: 'hcb-tlcur', style: `left:${pct(tick)}` }));
		bar.addEventListener('pointerdown', (e) => {
			const set = (ev) => { const r = bar.getBoundingClientRect(); tick = Math.max(0, Math.min(len - 1, Math.floor(((ev.clientX - r.left) / r.width) * len))); playing = false; drawStage(); };
			set(e);
			bar.setPointerCapture(e.pointerId);
			bar.onpointermove = set;
			bar.onpointerup = () => { bar.onpointermove = null; };
		});
		return bar;
	}

	// ---------------- preview stage ----------------
	const STAGE_W = 380, STAGE_H = 320, ZOOM = 2, ORIGIN = [190, 270];
	let drag = null;

	function stage() {
		const c = h('canvas', { class: 'hcb-stage', id: 'hcb-stage', width: STAGE_W, height: STAGE_H });
		c.addEventListener('pointerdown', (e) => {
			const m = curMove();
			if (!m) return;
			const [wx, wy] = toWorld(c, e);
			const hbs = m.blocks.map((b, i) => [b, i]).filter(([b]) => b.kind === 'hitbox');
			// Prefer the selected hitbox, then any that is active now.
			hbs.sort((a, b) => (b[1] === selBlock) - (a[1] === selBlock) || hitActive(b[0]) - hitActive(a[0]));
			for (const [b, i] of hbs) {
				const x = num(b.x), y = num(b.y), w = num(b.w), hh = num(b.h);
				const corner = Math.abs(wx - (x + w)) < 4 && Math.abs(wy - (y + hh)) < 4;
				if (corner || (wx >= x - w && wx <= x + w && wy >= y - hh && wy <= y + hh)) {
					drag = { b, i, mode: corner ? 'size' : 'move', sx: wx, sy: wy, ox: x, oy: y, ow: w, oh: hh };
					if (selBlock !== i) { selBlock = i; document.querySelectorAll('.hcb-block').forEach((el, j) => el.classList.toggle('sel', j === i)); }
					playing = false;
					c.setPointerCapture(e.pointerId);
					break;
				}
			}
		});
		c.addEventListener('pointermove', (e) => {
			if (!drag) {
				const m = curMove();
				if (!m) return;
				const [wx, wy] = toWorld(c, e);
				const over = m.blocks.some((b) => b.kind === 'hitbox' && Math.abs(wx - (num(b.x) + num(b.w))) < 4 && Math.abs(wy - (num(b.y) + num(b.h))) < 4);
				c.style.cursor = over ? 'nwse-resize' : 'crosshair';
				return;
			}
			const [wx, wy] = toWorld(c, e);
			const dx = Math.round(wx - drag.sx), dy = Math.round(wy - drag.sy);
			if (drag.mode === 'move') { drag.b.x = drag.ox + dx; drag.b.y = drag.oy + dy; } else { drag.b.w = Math.max(1, drag.ow + dx); drag.b.h = Math.max(1, drag.oh + dy); }
			drawStage();
		});
		c.addEventListener('pointerup', () => {
			if (!drag) return;
			drag = null;
			touch();
			renderRight();
		});
		return c;
	}
	function toWorld(c, e) {
		const r = c.getBoundingClientRect();
		const x = (e.clientX - r.left) * (c.width / r.width), y = (e.clientY - r.top) * (c.height / r.height);
		return [(x - ORIGIN[0]) / ZOOM, (y - ORIGIN[1]) / ZOOM];
	}
	const hitActive = (b) => tick >= int(b.tick) && tick < int(b.tick) + Math.max(1, int(b.active, 1));

	function stageBar() {
		const v = viewAnim();
		return h('div', { class: 'hcb-stagebar' },
			h('button', { class: 'secondary small', id: 'hcb-play', onclick: () => { playing = !playing; drawStage(); } }, playing ? '❚❚' : '▶'),
			h('button', { class: 'secondary small', onclick: () => { tick = Math.max(0, tick - 1); playing = false; drawStage(); } }, '‹'),
			h('button', { class: 'secondary small', onclick: () => { tick = Math.min(viewAnim().length - 1, tick + 1); playing = false; drawStage(); } }, '›'),
			h('input', { type: 'range', id: 'hcb-range', min: 0, max: v.length - 1, value: tick, oninput: (e) => { tick = Number(e.target.value); playing = false; drawStage(); } }),
			h('span', { id: 'hcb-tick', style: 'width:92px;text-align:right' }, ''));
	}

	function startLoop() {
		cancelAnimationFrame(raf);
		const step = (t) => {
			if (!document.getElementById('hcb-stage')) return;
			if (playing && !drag) {
				if (t - lastTime > 1000 / 30) { // preview at half speed so it's easy to follow
					lastTime = t;
					tick = (tick + 1) % viewAnim().length;
					drawStage();
				}
			}
			raf = requestAnimationFrame(step);
		};
		drawStage();
		raf = requestAnimationFrame(step);
	}

	function frameAt(v, t) {
		if (!v.frames.length) return null;
		let i = Math.floor(t / v.tpf);
		i = v.loop ? i % v.frames.length : Math.min(i, v.frames.length - 1);
		return v.frames[i];
	}

	async function drawStage() {
		const c = document.getElementById('hcb-stage');
		if (!c) return;
		const v = viewAnim();
		const f = frameAt(v, tick);
		const tex = f ? await loadTex(f) : null;
		const g = c.getContext('2d');
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.clearRect(0, 0, c.width, c.height);
		g.imageSmoothingEnabled = false;
		// ground and origin
		g.fillStyle = '#2a2a30';
		g.fillRect(0, ORIGIN[1], c.width, c.height - ORIGIN[1]);
		g.strokeStyle = '#444';
		g.beginPath(); g.moveTo(ORIGIN[0], 0); g.lineTo(ORIGIN[0], c.height); g.stroke();
		g.setTransform(ZOOM, 0, 0, ZOOM, ORIGIN[0], ORIGIN[1]);
		if (tex) {
			const xf = f.xf || BASE_XF;
			const w = tex.bmp.width, hh = tex.bmp.height;
			g.drawImage(tex.bmp, xf.px + xf.sx * (xf.ox - w / 2), xf.py + xf.sy * (xf.oy - hh / 2), w * xf.sx, hh * xf.sy);
		}
		const box = (x, y, w, hh, stroke, fill) => { g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 1 / ZOOM; g.fillRect(x - w, y - hh, w * 2, hh * 2); g.strokeRect(x - w, y - hh, w * 2, hh * 2); };
		const m = v.move;
		const invuln = m && m.blocks.some((b) => b.kind === 'invuln' && tick >= int(b.tick) && tick < int(b.tick) + int(b.active));
		box(HURTBOX.x, HURTBOX.y, HURTBOX.w, HURTBOX.h, invuln ? '#e0c048' : '#3fbf5f', invuln ? 'rgba(224,192,72,.15)' : 'rgba(63,191,95,.12)');
		if (m) {
			m.blocks.forEach((b, i) => {
				if (b.kind !== 'hitbox') return;
				const on = hitActive(b);
				if (!on && i !== selBlock) return;
				box(num(b.x), num(b.y), num(b.w), num(b.h), on ? '#ff4040' : 'rgba(255,90,90,.6)', on ? 'rgba(255,60,60,.35)' : 'rgba(255,60,60,.06)');
				if (i === selBlock) { g.fillStyle = '#fff'; g.fillRect(num(b.x) + num(b.w) - 1.5, num(b.y) + num(b.h) - 1.5, 3, 3); }
			});
		}
		g.setTransform(1, 0, 0, 1, 0, 0);
		if (!f) { g.fillStyle = '#888'; g.font = '13px system-ui'; g.textAlign = 'center'; g.fillText('No frames yet', c.width / 2, 40); }
		const r = document.getElementById('hcb-range');
		if (r) { r.max = v.length - 1; r.value = tick; }
		const tl = document.getElementById('hcb-tick');
		if (tl) tl.textContent = `tick ${tick + 1} / ${v.length}`;
		const cur = document.getElementById('hcb-tlcur');
		if (cur) cur.style.left = `${(tick / v.length) * 100}%`;
		const pb = document.getElementById('hcb-play');
		if (pb) pb.textContent = playing ? '❚❚' : '▶';
		const fi = v.frames.length ? (v.loop ? Math.floor(tick / v.tpf) % v.frames.length : Math.min(Math.floor(tick / v.tpf), v.frames.length - 1)) : -1;
		document.querySelectorAll('#hcb-frames .fr').forEach((el, i) => el.classList.toggle('cur', i === fi));
	}

	// ---------------- picker ----------------
	// mode: 'anim' (click an animation), 'frame' (click one frame), 'icon'.
	function openPicker(opts) {
		const close = () => { modal.remove(); document.removeEventListener('keydown', onKey, true); };
		const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
		document.addEventListener('keydown', onKey, true);
		let cur = null, query = '';
		const list = h('div', { class: 'hcb-anims' });
		const srcs = h('div', { class: 'hcb-srcs' });
		const search = h('input', { type: 'search', placeholder: 'Search animations', style: 'width:220px', oninput: (e) => { query = e.target.value.toLowerCase(); showList(); } });
		const hint = h('small', { style: 'color:#888' }, opts.mode === 'anim' ? 'Click an animation to use all of its frames.' : opts.multi ? 'Click frames to add them. Close when done.' : 'Click a frame.');
		const modal = h('div', { class: 'hcb-modal', onclick: (e) => { if (e.target === modal) close(); } },
			h('div', { class: 'hcb-modal-box' },
				h('div', { class: 'hcb-modal-hd' }, h('b', {}, opts.title), hint, search, h('button', { class: 'secondary', onclick: close }, opts.multi ? 'Done' : 'Close')),
				h('div', { class: 'hcb-modal-body' }, srcs, list)));
		document.body.appendChild(modal);

		const iconGroups = new Map();
		if (opts.mode === 'icon') for (const ic of lib.icons) { if (!iconGroups.has(ic.group)) iconGroups.set(ic.group, []); iconGroups.get(ic.group).push(ic); }

		function showSources() {
			srcs.textContent = '';
			if (lib.state !== 'ready') { srcs.appendChild(h('p', { class: 'hcb-help' }, lib.message || 'Loading...')); return; }
			if (opts.mode === 'icon') {
				for (const g of iconGroups.keys()) srcs.appendChild(h('div', { class: 'src' + (cur === 'icons:' + g ? ' sel' : ''), onclick: () => { cur = 'icons:' + g; showSources(); showList(); } }, 'Icons: ' + g));
			}
			let last = null;
			for (const s of lib.sources) {
				if (s.group !== last) { srcs.appendChild(h('div', { class: 'grp' }, s.group)); last = s.group; }
				srcs.appendChild(h('div', { class: 'src' + (cur === s.id ? ' sel' : ''), title: s.path, onclick: () => { cur = s.id; showSources(); showList(); } }, s.label, ' ', h('small', {}, s.isChar ? '' : '· extra')));
			}
			if (!lib.sources.length) srcs.appendChild(h('p', { class: 'hcb-help' }, 'No sprites found. Pick your game file on the Play tab, or add character mods.'));
		}

		function showList() {
			list.textContent = '';
			if (cur && cur.startsWith('icons:')) {
				const icons = iconGroups.get(cur.slice(6)) || [];
				list.appendChild(h('div', { class: 'hcb-icons' }, icons.filter((ic) => !query || ic.p.toLowerCase().includes(query)).map((ic) => {
					const c = thumb(ic, 48);
					c.onclick = () => { opts.onPick({ s: ic.s, p: ic.p }, null); close(); };
					return c;
				})));
				return;
			}
			const src = lib.sources.find((s) => s.id === cur);
			if (!src) { list.appendChild(h('p', { class: 'hcb-help' }, 'Pick a character on the left.')); return; }
			for (const a of src.anims) {
				if (query && !a.name.toLowerCase().includes(query)) continue;
				const strip = h('div', { class: 'strip' });
				const maxShown = opts.mode === 'anim' ? 12 : a.frames.length;
				a.frames.slice(0, maxShown).forEach((f) => {
					const c = thumb(f, 48);
					if (opts.mode !== 'anim') {
						c.onclick = (e) => { e.stopPropagation(); opts.onPick(f, src); if (!opts.multi) close(); else { c.style.outline = '2px solid #2e7d4f'; } };
					}
					strip.appendChild(c);
				});
				list.appendChild(h('div', { class: 'hcb-anim', onclick: opts.mode === 'anim' ? () => { opts.onPick(a, src); close(); } : null },
					h('div', { class: 'nm' }, a.name, h('small', {}, `${a.frames.length} frame${a.frames.length === 1 ? '' : 's'}`)), strip));
			}
		}

		if (opts.mode === 'icon' && iconGroups.size) cur = 'icons:' + iconGroups.keys().next().value;
		else cur = (lib.sources.find((s) => s.id === proj.bodyFrom) || lib.sources[0] || {}).id || null;
		showSources();
		showList();
		if (lib.state !== 'ready') loadLibrary().then(() => { if (document.body.contains(modal)) { if (!cur) cur = (lib.sources[0] || {}).id; showSources(); showList(); } });
		search.focus();
	}

	// ------------------------------------------------------------------
	// Export: builds the mod's files and zips them.
	// ------------------------------------------------------------------

	// Godot texture (.stex) holding a PNG, the same layout the game's own
	// character loader writes.
	function makeStex(png, w, hgt) {
		const out = new Uint8Array(32 + png.length);
		const dv = new DataView(out.buffer);
		out.set(enc.encode('GDST'), 0);
		dv.setUint16(4, w, true); dv.setUint16(6, 0, true);
		dv.setUint16(8, hgt, true); dv.setUint16(10, 0, true);
		dv.setUint32(12, 0, true); // flags: no filter, no mipmaps, no repeat
		dv.setUint32(16, 0x07100000, true); // PNG data
		dv.setUint32(20, 1, true); // one image
		dv.setUint32(24, png.length + 4, true);
		out.set(enc.encode('PNG '), 28);
		out.set(png, 32);
		return out;
	}
	function hashHex(s) {
		let a = 0x811c9dc5, b = 0x01000193, c = 0x12345678, d = 0x9abcdef0;
		for (let i = 0; i < s.length; i++) {
			const k = s.charCodeAt(i);
			a = Math.imul(a ^ k, 16777619); b = Math.imul(b ^ k, 2246822519); c = Math.imul(c ^ k, 3266489917); d = Math.imul(d ^ k, 668265263);
		}
		return [a, b, c, d].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
	}
	function importFile(resPath, stexPath) {
		return `[remap]\n\nimporter="texture"\ntype="StreamTexture"\npath="${stexPath}"\nmetadata={\n"vram_texture": false\n}\n\n[deps]\n\nsource_file="${resPath}"\ndest_files=[ "${stexPath}" ]\n\n[params]\n\ncompress/mode=0\ncompress/lossy_quality=0.7\ncompress/hdr_mode=0\ncompress/bptc_ldr=0\ncompress/normal_map=0\nflags/repeat=0\nflags/filter=false\nflags/mipmaps=false\nflags/anisotropic=false\nflags/srgb=2\nprocess/fix_alpha_border=true\nprocess/premult_alpha=false\nprocess/HDR_as_SRGB=false\nprocess/invert_color=false\nprocess/normal_map_invert_y=false\nstream=false\nsize_limit=0\ndetect_3d=true\nsvg/scale=1.0\n`;
	}
	const canvasPng = async (c) => new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
	const sameXf = (a, b) => ['px', 'py', 'ox', 'oy', 'sx', 'sy'].every((k) => Math.abs((a || BASE_XF)[k] - b[k]) < 1e-6);

	async function buildMod(p) {
		if (lib.state !== 'ready') await loadLibrary();
		const name = (p.name || 'My Fighter').trim();
		const folder = 'HCB_' + safeId(name);
		const R = `res://${folder}`;
		const files = []; // [zipPath, Uint8Array]
		const addText = (path, text) => files.push([path, enc.encode(text)]);
		const problems = [];

		// ext_resources
		const ext = [], extIds = new Map();
		const extRes = (path, type) => {
			const k = type + '|' + path;
			if (!extIds.has(k)) { ext.push({ path, type, id: ext.length + 1 }); extIds.set(k, ext.length); }
			return extIds.get(k);
		};
		extRes('res://characters/BaseChar.tscn', 'PackedScene');
		const moveScript = extRes(`${R}/MoveState.gd`, 'Script');
		const hitboxScript = extRes('res://mechanics/Hitbox.gd', 'Script');

		// Textures: a base-game frame drawn the BaseChar way is used straight
		// from the game; anything else is copied into the mod (redrawn when
		// it needs moving, scaling or cropping).
		const texIds = new Map();
		let texN = 0;
		const addPng = (png, w, hgt) => {
			const n = ++texN;
			const resPath = `${R}/sprites/f${n}.png`;
			const stexPath = `res://.import/f${n}.png-${hashHex(resPath)}.stex`;
			files.push([`${folder}/sprites/f${n}.png`, png]);
			addText(`${folder}/sprites/f${n}.png.import`, importFile(resPath, stexPath));
			files.push([stexPath.slice(6), makeStex(png, w, hgt)]);
			return extRes(resPath, 'Texture');
		};
		async function texFor(f, mode) { // mode: 'sprite' | 'icon' | 'portrait'
			const k = mode + '|' + fkey(f) + '|' + JSON.stringify(f.xf || null);
			if (texIds.has(k)) return texIds.get(k);
			const t = await loadTex(f);
			let id;
			if (!t) { problems.push(f.p); id = null; } else if (mode === 'sprite') {
				const xf = f.xf || BASE_XF;
				if (t.game && !f.r && sameXf(xf, BASE_XF)) id = extRes(f.p, 'Texture');
				else if (t.bytes && sameXf(xf, BASE_XF)) id = addPng(t.bytes, t.bmp.width, t.bmp.height);
				else {
					const w = t.bmp.width, hh = t.bmp.height;
					const tlx = xf.px + xf.sx * (xf.ox - w / 2) - BASE_XF.ox, tly = xf.py + xf.sy * (xf.oy - hh / 2) - BASE_XF.oy;
					const W = 2 * Math.ceil(Math.max(Math.abs(tlx), Math.abs(tlx + w * xf.sx), 1));
					const H = 2 * Math.ceil(Math.max(Math.abs(tly), Math.abs(tly + hh * xf.sy), 1));
					const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
					g.imageSmoothingEnabled = false;
					g.drawImage(t.bmp, W / 2 + tlx, H / 2 + tly, w * xf.sx, hh * xf.sy);
					id = addPng(await canvasPng(c), W, H);
				}
			} else if (mode === 'icon' && t.bmp.width <= 32 && t.bmp.height <= 32) {
				id = t.game && !f.r ? extRes(f.p, 'Texture') : (t.bytes ? addPng(t.bytes, t.bmp.width, t.bmp.height) : null);
				if (id == null) { const c = new OffscreenCanvas(t.bmp.width, t.bmp.height); c.getContext('2d').drawImage(t.bmp, 0, 0); id = addPng(await canvasPng(c), t.bmp.width, t.bmp.height); }
			} else {
				// icon from a big frame (16x16) or portrait: crop to the drawing
				const box = contentBox(t.bmp);
				let W = box.w, H = box.h;
				if (mode === 'icon') { W = H = 16; }
				const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
				g.imageSmoothingEnabled = mode !== 'portrait' ? true : false;
				const s = Math.min(W / box.w, H / box.h);
				g.drawImage(t.bmp, box.x, box.y, box.w, box.h, Math.floor((W - box.w * s) / 2), Math.floor((H - box.h * s) / 2), box.w * s, box.h * s);
				id = addPng(await canvasPng(c), W, H);
			}
			texIds.set(k, id);
			return id;
		}

		// SpriteFrames
		const anims = [];
		for (const [key] of SLOTS) {
			const fr = slotFrames(key).length ? slotFrames(key) : [];
			if (fr.length) anims.push({ name: key, frames: fr, loop: true });
		}
		if (!anims.length) throw new Error('Give the character a body first: pick a character under "Body animations" and press Copy body.');
		const usedNames = new Set(SLOTS.map((s) => s[0]));
		const moves = p.moves.map((m, i) => {
			let node = 'HCB_' + safeId(m.title);
			while (usedNames.has(node)) node += i;
			usedNames.add(node);
			return { m, node };
		});
		for (const { m, node } of moves) {
			const fr = m.frames.length ? m.frames : slotFrames('Wait');
			anims.push({ name: node, frames: fr, loop: !!m.loop });
		}
		const animText = [];
		for (const a of anims) {
			const ids = [];
			for (const f of a.frames) { const id = await texFor(f, 'sprite'); if (id) ids.push(id); }
			animText.push(`{\n"frames": [ ${ids.map((id) => `ExtResource( ${id} )`).join(', ')} ],\n"loop": ${a.loop},\n"name": ${gdStr(a.name)},\n"speed": 5.0\n}`);
		}

		// Sounds the timelines play are children of the Sounds node.
		const soundNodes = new Map();
		const soundNode = (path) => {
			if (!soundNodes.has(path)) soundNodes.set(path, { name: 'HCB_' + safeId(soundName(path)) + (soundNodes.size + 1), id: extRes(path, 'AudioStream') });
			return soundNodes.get(path).name;
		};

		// Root node
		const lines = [];
		const portrait = p.portrait ? await texFor(p.portrait, 'portrait') : null;
		lines.push(`[node name=${gdStr(safeId(name))} instance=ExtResource( 1 )]`);
		const isInt = new Set(['num_air_movements', 'num_feints']);
		for (const [k] of STATS) {
			const v = p.stats[k];
			if (v === '' || v == null || !Number.isFinite(Number(v))) continue;
			lines.push(isInt.has(k) ? `${k} = ${int(v)}` : `${k} = ${gdStr(fstr(v))}`);
		}
		if (portrait) lines.push(`character_portrait = ExtResource( ${portrait} )`);
		lines.push('');
		lines.push('[node name="Sprite" parent="Flip" index="0"]', 'frames = SubResource( 1 )', 'animation = "Wait"', '');

		// Moves
		const CAT = { 0: ['Grounded'], 1: ['Aerial'], 2: ['Grounded', 'Aerial'] };
		for (const { m, node } of moves) {
			const air = int(m.air), type = int(m.type), meter = int(m.meter);
			const len = moveLength(m), tpf = Math.max(1, int(m.tpf, 1));
			const cats = CAT[air] || CAT[0];
			const from = [...cats];
			const into = ['Grounded', 'Aerial', 'GroundedAttack', 'GroundedSpecial', 'GroundedSuper', 'AerialAttack', 'AerialSpecial', 'AerialSuper'];
			const hitInto = [];
			for (const c of cats) {
				if (type <= 1) hitInto.push(c + 'Attack');
				if (type <= 2) hitInto.push(c + 'Special');
				hitInto.push(c + 'Super', c);
			}
			const icon = m.icon || m.frames[0];
			const iconId = icon ? await texFor(icon, 'icon') : null;
			const timeline = [];
			for (const b of m.blocks) {
				const t = Math.max(0, int(b.tick));
				if (b.kind === 'force') timeline.push(`${t} force ${fstr(b.x)} ${fstr(b.y)}`);
				else if (b.kind === 'move') timeline.push(`${t} move ${fstr(b.x)} ${fstr(b.y)}`);
				else if (b.kind === 'stop') timeline.push(`${t} stop`);
				else if (b.kind === 'invuln') { timeline.push(`${t} invuln`); timeline.push(`${t + Math.max(1, int(b.active, 1))} vuln`); }
				else if (b.kind === 'sound' && b.sound) timeline.push(`${t} sound ${soundNode(b.sound)}`);
			}
			lines.push(`[node name=${gdStr(node)} type="Node2D" parent="StateMachine"]`);
			lines.push(`script = ExtResource( ${moveScript} )`);
			lines.push('apply_forces = true', 'apply_fric = true', `apply_grav = ${m.grav !== false}`);
			if (air === 1) lines.push('fallback_state = "Fall"');
			lines.push(`sprite_animation = ${gdStr(node)}`, `anim_length = ${len}`, `ticks_per_frame = ${tpf}`);
			if (m.loop) lines.push('loop_animation = true');
			if (num(m.enterSpeed) !== 0) {
				lines.push(`enter_force_dir_x = ${gdStr(fstr(m.enterX || 1, '1'))}`, `enter_force_dir_y = ${gdStr(fstr(-num(m.enterY), '0'))}`, `enter_force_speed = ${gdStr(fstr(m.enterSpeed))}`);
			}
			if (m.startSound) lines.push(`enter_sfx = ExtResource( ${extRes(m.startSound, 'AudioStream')} )`, 'enter_sfx_volume = -10.0');
			lines.push(`title = ${gdStr(m.title || node)}`, `type = ${type}`);
			if (iconId) lines.push(`button_texture = ExtResource( ${iconId} )`);
			lines.push(`air_type = ${air}`);
			if (air === 1) lines.push('land_cancel = true');
			lines.push(`interrupt_from_string = ${gdStr(from.join('\n'))}`, `interrupt_into_string = ${gdStr(into.join('\n'))}`, `hit_cancel_into_string = ${gdStr(hitInto.join('\n'))}`);
			lines.push(`interrupt_exceptions_string = ${gdStr(node)}`);
			if (meter > 0) lines.push(`super_level_ = ${meter}`, `supers_used_ = ${meter}`, 'super_freeze_ticks_ = 20', 'super_effect_ = true');
			lines.push(`timeline = ${gdStr(timeline.join('\n'))}`, '');
			let hi = 0;
			for (const b of m.blocks) {
				if (b.kind !== 'hitbox') continue;
				const dmg = Math.max(0, int(b.damage));
				lines.push(`[node name="Hitbox${hi + 1}" type="Node2D" parent=${gdStr('StateMachine/' + node)}]`);
				lines.push('z_index = 1000', `script = ExtResource( ${hitboxScript} )`);
				lines.push(`x = ${int(b.x)}`, `y = ${int(b.y)}`, `width = ${Math.max(1, int(b.w))}`, `height = ${Math.max(1, int(b.h))}`);
				lines.push(`damage = ${dmg}`, `minimum_damage = ${Math.round(dmg / 4)}`, `hitstun_ticks = ${Math.max(0, int(b.hitstun))}`, `hitlag_ticks = ${Math.max(0, int(b.hitlag))}`);
				if (int(b.plus)) lines.push(`plus_frames = ${int(b.plus)}`);
				lines.push(`hit_height = ${int(b.height, 1)}`);
				lines.push(`group = ${hi}`);
				if (b.spark) lines.push(`hit_particle = ExtResource( ${extRes(b.spark, 'PackedScene')} )`);
				if (b.sound) lines.push(`hit_sound = ExtResource( ${extRes(b.sound, 'AudioStream')} )`);
				lines.push(`dir_x = ${gdStr(fstr(b.dx, '1'))}`, `dir_y = ${gdStr(fstr(b.dy, '-1'))}`, `knockback = ${gdStr(fstr(b.kb, '6'))}`);
				if (b.launch) lines.push('grounded_hit_state = "HurtAerial"');
				if (b.knockdown) lines.push('knockdown = true');
				lines.push(`start_tick = ${Math.max(0, int(b.tick))}`, `active_ticks = ${Math.max(1, int(b.active, 1))}`, '');
				hi++;
			}
		}
		for (const s of soundNodes.values()) {
			lines.push(`[node name=${gdStr(s.name)} type="AudioStreamPlayer2D" parent="Sounds"]`, `stream = ExtResource( ${s.id} )`, 'volume_db = -6.0', '');
		}

		const scene = [`[gd_scene load_steps=${ext.length + 2} format=2]`, ''];
		for (const e of ext) scene.push(`[ext_resource path=${gdStr(e.path)} type=${gdStr(e.type)} id=${e.id}]`);
		scene.push('', '[sub_resource type="SpriteFrames" id=1]', `animations = [ ${animText.join(', ')} ]`, '');
		scene.push(...lines);
		const charName = safeId(name);
		addText(`${folder}/${charName}.tscn`, scene.join('\n'));
		addText(`${folder}/MoveState.gd`, MOVE_STATE_GD);
		addText(`${folder}/ModMain.gd`, 'extends Node\n\nfunc _init(modLoader = ModLoader):\n\tmodLoader.installScriptExtension("' + R + '/CharacterSelect.gd")\n\nfunc _ready():\n\tpass\n');
		addText(`${folder}/CharacterSelect.gd`, 'extends "res://ui/CSS/CharacterSelect.gd"\n\nfunc _ready():\n\taddCustomChar(' + gdStr(name) + ', "' + R + '/' + charName + '.tscn")\n');
		addText(`${folder}/_metadata`, JSON.stringify({
			name: folder, friendly_name: name, description: p.description || '', author: p.author || 'Hustle Character Builder', version: p.version || '1.0',
			link: '', id: '', requires: ['char_loader'], overwrites: false, client_side: false, priority: 0,
		}, null, 2));
		addText(`${folder}/builder.json`, JSON.stringify(p));
		return { zipName: folder + '.zip', blob: makeZip(files), problems };
	}

	const MOVE_STATE_GD = `extends CharacterState

# Made by the Hustle Character Builder (experimental).
# "timeline" holds one action per line: <tick> <action> [args]
#   force x y   push the fighter (x is forward, y is down)
#   move x y    move the fighter right away (teleport)
#   stop        stop moving
#   invuln      start invincibility; vuln ends it
#   sound name  play a sound from the Sounds node

export(String, MULTILINE) var timeline = ""
var _hcb_events = null
var _hcb_invuln = false

func _hcb_parse():
	_hcb_events = {}
	for line in timeline.split("\\n", false):
		var p = line.strip_edges().split(" ", false)
		if p.size() < 2:
			continue
		var t = int(p[0])
		if not _hcb_events.has(t):
			_hcb_events[t] = []
		_hcb_events[t].append(p)

func _tick():
	if _hcb_events == null:
		_hcb_parse()
	if _hcb_events.has(current_tick):
		for p in _hcb_events[current_tick]:
			_hcb_run(p)

func _hcb_run(p):
	match p[1]:
		"force":
			host.apply_force_relative(p[2], p[3])
		"move":
			host.move_directly_relative(p[2], p[3])
		"stop":
			host.reset_momentum()
		"invuln":
			host.start_invulnerability()
			_hcb_invuln = true
		"vuln":
			host.end_invulnerability()
			_hcb_invuln = false
		"sound":
			host.play_sound(p[2])

func _exit():
	if _hcb_invuln:
		host.end_invulnerability()
		_hcb_invuln = false
`;

	// Zip (stored, no compression) with CRC-32.
	const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
	function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
	function makeZip(files) {
		const parts = [], central = [];
		let offset = 0;
		const d = new Date();
		const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
		const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
		for (const [path, data] of files) {
			const name = enc.encode(path), crc = crc32(data);
			const lh = new DataView(new ArrayBuffer(30));
			lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
			lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
			lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
			parts.push(lh.buffer, name, data);
			const ch = new DataView(new ArrayBuffer(46));
			ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
			ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
			ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
			central.push(ch.buffer, name);
			offset += 30 + name.length + data.length;
		}
		const cdSize = central.reduce((n, p) => n + p.byteLength, 0);
		const end = new DataView(new ArrayBuffer(22));
		end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
		end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
		return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
	}

	async function exportMod(how) {
		const btns = root.querySelectorAll('.hcb-top button');
		btns.forEach((b) => { b.disabled = true; });
		document.getElementById('error').textContent = '';
		try {
			ctx.status('Building your character...');
			const { zipName, blob, problems } = await buildMod(proj);
			if (how === 'install') {
				await WebportStorage.addMods([new File([blob], zipName)]);
				await ctx.refresh();
				ctx.status(`Saved ${proj.name} to your mods as ${zipName}. Turn on mods in the game's settings, then pick ${proj.name} on the character select screen.`);
				fillOpenList();
			} else {
				const a = h('a', { href: URL.createObjectURL(blob), download: zipName });
				document.body.appendChild(a);
				a.click();
				setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
				ctx.status(`Downloaded ${zipName}. Put it in the game's mods folder, or add it here with "Or add from zip".`);
			}
			if (problems.length) ctx.status(document.getElementById('status').textContent + ` ${problems.length} frame(s) couldn't be read and were left out.`);
		} catch (e) { ctx.fail(e); }
		btns.forEach((b) => { b.disabled = false; });
	}

	// Starts with a body when there is a base character to copy from.
	function autoBody() {
		if (Object.values(proj.slots).some((s) => s.frames.length)) return;
		const src = lib.sources.find((s) => s.isChar && s.readerId === 'game' && /ninja/i.test(s.label)) || lib.sources.find((s) => s.isChar);
		if (src) copyBody(src);
	}

	// ------------------------------------------------------------------
	// Public: init once; open() when the tab is shown.
	// ------------------------------------------------------------------
	function init(c) { ctx = c; }
	async function open() {
		if (!root) {
			const d = Object.values(drafts()).sort((a, b) => b.updated - a.updated)[0];
			if (d) proj = clone(d);
			mount();
		} else render();
		const fresh = lib.state === 'idle';
		await loadLibrary();
		if (fresh) { autoBody(); render(); }
	}
	// Mods or the game file changed: read the library again next time.
	function invalidate() { lib.promise = null; lib.state = 'idle'; texCache.clear(); }

	return { init, open, invalidate, _test: { buildMod, decodeStex, parseRes, lib, getProject: () => proj, setProject: (p) => { proj = p; } } };
})();
