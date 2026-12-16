// Mod.io Workshop: browses mods on mod.io through its REST API and adds the
// chosen one to the player's mods list.
//
// mod.io needs an API key (read-only, free from https://mod.io/me/access) and
// a game. The player enters both in the tab's Settings, and they're saved in
// localStorage. workshop/modio.json can set defaults for everyone:
//   { "apiKey": "", "game": "", "apiBase": "https://api.mod.io/v1" }
// "game" is a game ID, a mod.io game link (https://mod.io/g/<name>) or a name.
//
// A downloaded file is added as is when it's a mod zip (it has _metadata at
// its top). A zip without one that holds other zips, like a Steam Workshop
// folder, has those inner zips added instead.
window.ModioWorkshop = (() => {
	const PER_PAGE = 12;
	const DEFAULTS_URL = 'workshop/modio.json';
	const LS_KEY = 'modio-key', LS_GAME = 'modio-game', LS_BASE = 'modio-base', LS_INSTALLED = 'modio-installed';
	let ui, defaults = null, game = null, page = 0, total = 0, loading = 0, mods = [];

	const store = {
		get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
		set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} },
	};
	const installedMap = () => { try { return JSON.parse(store.get(LS_INSTALLED) || '{}'); } catch (e) { return {}; } };

	async function loadDefaults() {
		if (defaults) return defaults;
		defaults = { apiBase: 'https://api.mod.io/v1', apiKey: '', game: '' };
		try {
			const res = await fetch(DEFAULTS_URL, { cache: 'no-cache' });
			if (res.ok) Object.assign(defaults, await res.json());
		} catch (e) { /* no defaults file */ }
		defaults.apiBase = String(defaults.apiBase || 'https://api.mod.io/v1').replace(/\/+$/, '');
		return defaults;
	}

	// Pasted keys often carry spaces or line breaks; a key never has any.
	const cleanKey = (k) => String(k || '').replace(/\s+/g, '');
	const apiKey = () => cleanKey(store.get(LS_KEY) || defaults.apiKey);
	// The "API path" shown on mod.io/me/access, such as https://u-123.modapi.io/v1.
	const cleanBase = (b) => {
		b = String(b || '').trim().replace(/\/+$/, '');
		if (!b) return '';
		if (!/^https?:\/\//i.test(b)) b = 'https://' + b;
		if (!/\/v1$/.test(b)) b += '/v1';
		return b;
	};
	const apiBase = () => cleanBase(store.get(LS_BASE)) || defaults.apiBase;

	// Says what's wrong with a key before mod.io does, or '' if it looks right.
	function keyProblem(k) {
		if (!k) return 'Enter your mod.io API key to start.';
		if (/^eyJ/.test(k) || k.length > 64) return "That looks like an OAuth access token, not an API key. On mod.io/me/access, copy the 32-character value under \"API Key\" instead.";
		if (!/^[0-9a-z]{32}$/i.test(k)) return `An API key is 32 letters and numbers, but this one is ${k.length} characters${/[^0-9a-z]/i.test(k) ? ' and has other symbols in it' : ''}. Copy the whole key from mod.io/me/access again.`;
		return '';
	}
	const gameText = () => store.get(LS_GAME) || defaults.game || '';

	async function send(base, path, params) {
		let url;
		try { url = new URL(base + path); } catch (e) { return null; }
		for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) url.searchParams.set(k, v);
		url.searchParams.set('api_key', apiKey());
		try { return await fetch(url, { headers: { Accept: 'application/json' } }); } catch (e) { return null; }
	}

	async function api(path, params = {}) {
		const custom = apiBase() !== defaults.apiBase;
		let res = await send(apiBase(), path, params);
		// A wrong API path, or one that doesn't allow requests from other
		// sites, fails before any answer comes back. The main address does,
		// so fall back to it and forget the API path.
		if (!res && custom) {
			res = await send(defaults.apiBase, path, params);
			if (res) {
				store.set(LS_BASE, '');
				if (ui.$('mio-base')) ui.$('mio-base').value = '';
				console.warn('mod.io API path did not answer; using', defaults.apiBase);
			}
		}
		if (!res) {
			throw new Error(custom
				? "Couldn't reach mod.io with that API path or the main address. Check your connection, then try clearing the API path box in Settings."
				: "Couldn't reach mod.io. Check your connection, or an ad blocker or school/work network may be blocking mod.io.");
		}
		let body = null;
		try { body = await res.json(); } catch (e) { /* not JSON */ }
		if (!res.ok) {
			const msg = body && body.error && body.error.message;
			if (res.status === 401) throw new Error("mod.io didn't accept the API key. Check that you copied the whole \"API Key\" from mod.io/me/access (not the OAuth token, and not the key's name), that it hasn't been deleted there, and that it's for mod.io and not test.mod.io. If mod.io/me/access shows an \"API path\", put it in the API path box too." + (msg ? ` (mod.io said: ${msg})` : ''));
			if (res.status === 429) throw new Error('mod.io says too many requests. Wait a minute and try again.');
			const err = new Error(`mod.io error ${res.status}${msg ? `: ${msg}` : ''}`);
			err.status = res.status;
			throw err;
		}
		return body;
	}

	// Turns the Game setting into { id, name, url }.
	async function resolveGame(text) {
		text = text.trim();
		if (/^\d+$/.test(text)) {
			try {
				const g = await api(`/games/${text}`);
				return { id: g.id, name: g.name, url: g.profile_url };
			} catch (e) {
				if (e.status === 404) throw new Error(`mod.io has no game with ID ${text}.`);
				throw e;
			}
		}
		const link = text.match(/mod\.io\/g\/([^/?#]+)/i);
		const nameId = link ? link[1] : text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
		let found = (await api('/games', { name_id: nameId, _limit: 1 })).data || [];
		if (!found.length && !link) found = (await api('/games', { _q: text, _limit: 1 })).data || [];
		if (!found.length) throw new Error(`mod.io has no game matching "${text}".`);
		return { id: found[0].id, name: found[0].name, url: found[0].profile_url };
	}

	function message(text, color) {
		const list = ui.$('mio-list');
		list.textContent = '';
		const p = document.createElement('p');
		if (color) { p.style.color = color; p.textContent = text; } else { p.innerHTML = '<small></small>'; p.firstChild.textContent = text; }
		list.appendChild(p);
		ui.$('mio-pages').hidden = true;
	}

	async function open() {
		await loadDefaults();
		if (!ui.$('mio-key').value) ui.$('mio-key').value = store.get(LS_KEY);
		if (!ui.$('mio-game').value) ui.$('mio-game').value = gameText();
		if (!ui.$('mio-base').value) ui.$('mio-base').value = store.get(LS_BASE);
		if (game) return render();
		if (keyProblem(apiKey()) || !gameText()) {
			ui.$('mio-settings').open = true;
			return message(keyProblem(apiKey()) || 'Enter the game to browse in Settings.', apiKey() ? '#f77' : '');
		}
		await start();
	}

	async function start() {
		game = null;
		ui.$('mio-game-name').textContent = '';
		message('Connecting to mod.io...');
		try {
			game = await resolveGame(gameText());
			ui.$('mio-game-name').textContent = `· ${game.name}`;
			ui.$('mio-settings').open = false;
			page = 0;
			await search();
		} catch (e) {
			ui.$('mio-settings').open = true;
			message(e.message || String(e), '#f77');
		}
	}

	async function search() {
		if (!game) return;
		const mine = ++loading;
		message('Loading mods...');
		try {
			const q = ui.$('mio-search').value.trim();
			const res = await api(`/games/${game.id}/mods`, {
				_q: q, _sort: ui.$('mio-sort').value, _limit: PER_PAGE, _offset: page * PER_PAGE,
			});
			if (mine !== loading) return;
			mods = res.data || [];
			total = res.result_total || mods.length;
			await render();
		} catch (e) {
			if (mine === loading) message(e.message || String(e), '#f77');
		}
	}

	async function render() {
		const list = ui.$('mio-list');
		list.textContent = '';
		if (!mods.length) {
			message(ui.$('mio-search').value.trim() ? 'No mods match that search.' : `${game.name} has no mods on mod.io yet.`);
			return;
		}
		const have = new Set((await WebportStorage.listMods()).map((m) => m.name));
		const done = installedMap();
		for (const m of mods) {
			const card = document.createElement('div');
			card.className = 'ws-mod';
			const thumb = document.createElement('div');
			thumb.className = 'ws-thumb';
			const logo = m.logo && (m.logo.thumb_320x180 || m.logo.original);
			if (logo) thumb.style.backgroundImage = `url("${encodeURI(logo)}")`;
			else thumb.textContent = (m.name || '?')[0].toUpperCase();
			const info = document.createElement('div');
			info.className = 'ws-info';
			const title = document.createElement('div');
			title.className = 'ws-title';
			const name = document.createElement('span');
			name.className = 'ws-name';
			name.title = m.name;
			if (/^https:\/\//.test(m.profile_url || '')) {
				const a = document.createElement('a');
				a.href = m.profile_url;
				a.target = '_blank';
				a.rel = 'noopener';
				a.textContent = m.name;
				name.appendChild(a);
			} else name.textContent = m.name;
			title.appendChild(name);
			const desc = document.createElement('div');
			desc.className = 'ws-desc';
			desc.textContent = m.summary || '';
			desc.hidden = !m.summary;
			const size = document.createElement('div');
			size.className = 'ws-size';
			const bits = [];
			if (m.submitted_by && m.submitted_by.username) bits.push(`By ${m.submitted_by.username}`);
			if (m.modfile && m.modfile.filesize) bits.push(`Size ${ui.fmtSize(m.modfile.filesize)}`);
			if (m.stats && m.stats.downloads_total) bits.push(`${m.stats.downloads_total.toLocaleString()} downloads`);
			size.textContent = bits.join(' · ');
			info.append(title, desc, size);
			const btn = document.createElement('button');
			const rec = done[m.id];
			const isIn = rec && rec.names.length && rec.names.every((n) => have.has(n));
			if (!m.modfile) { btn.textContent = 'No file'; btn.disabled = true; }
			else if (isIn && rec.file !== m.modfile.id) { btn.textContent = 'Update'; btn.title = 'A newer version is on mod.io'; }
			else if (isIn) { btn.textContent = '✓ Installed'; btn.title = 'Press to download it again'; btn.classList.add('installed'); }
			else btn.textContent = 'Download';
			btn.addEventListener('click', () => install(m, btn));
			card.append(thumb, info, btn);
			list.appendChild(card);
		}
		renderPages();
	}

	function renderPages() {
		const count = Math.max(1, Math.ceil(total / PER_PAGE));
		const bar = ui.$('mio-pages');
		bar.textContent = '';
		bar.hidden = count < 2;
		const add = (label, n, disabled) => {
			const b = document.createElement('button');
			b.textContent = label;
			b.disabled = disabled;
			b.addEventListener('click', () => { page = n; search(); ui.$('mio-search').scrollIntoView({ block: 'nearest' }); });
			bar.appendChild(b);
		};
		add('‹ Prev', page - 1, page === 0);
		const span = document.createElement('span');
		span.textContent = `Page ${page + 1} of ${count}`;
		span.style.cssText = 'color:#aaa;font-size:13px;padding:0 6px';
		bar.appendChild(span);
		add('Next ›', page + 1, page >= count - 1);
	}

	// Picks what to add from a downloaded file.
	async function modFiles(blob, filename) {
		const own = ui.cleanName(filename || 'mod.zip');
		if (!/\.zip$/i.test(own)) return [new File([blob], own)];
		let entries;
		try { entries = await WebportZip.list(WebportZip.blobSource(blob)); } catch (e) { return [new File([blob], own)]; }
		const isMod = entries.some((e) => /^([^/]+\/)?_metadata$/i.test(e.name));
		const inner = entries.filter((e) => /\.zip$/i.test(e.name) && !e.name.endsWith('/'));
		if (isMod || !inner.length) return [new File([blob], own)];
		const src = WebportZip.blobSource(blob);
		const out = [];
		for (const e of inner) out.push(new File([await WebportZip.extract(src, e)], ui.cleanName(WebportZip.base(e.name))));
		return out;
	}

	async function install(m, btn) {
		ui.$('error').textContent = '';
		btn.disabled = true;
		btn.textContent = 'Downloading...';
		let link = '';
		try {
			// Download links expire, so ask for a fresh one.
			const file = await api(`/games/${game.id}/mods/${m.id}/files/${m.modfile.id}`);
			link = file.download && file.download.binary_url;
			if (!link) throw new Error(`mod.io didn't give a download link for ${m.name}.`);
			let res;
			try { res = await fetch(link); } catch (e) {
				const err = new Error(`mod.io didn't let this page download ${m.name} directly, so it opened in a new tab. Save it, then use "Or add from zip" in the Workshop tab.`);
				err.blocked = true;
				throw err;
			}
			if (!res.ok) throw new Error(`${m.name} couldn't be downloaded (${res.status}).`);
			const blob = await res.blob();
			btn.textContent = 'Unpacking...';
			const files = await modFiles(blob, file.filename || m.modfile.filename);
			await WebportStorage.addMods(files);
			const done = installedMap();
			done[m.id] = { file: file.id, names: files.map((f) => f.name) };
			store.set(LS_INSTALLED, JSON.stringify(done));
			ui.status(`Installed ${m.name}. Remember to enable mods in the game's settings.`);
			await ui.refresh();
		} catch (e) {
			if (e.blocked && link) window.open(link, '_blank', 'noopener');
			ui.fail(e);
		}
		btn.disabled = false;
		await render();
	}

	function init(helpers) {
		ui = helpers;
		const $ = ui.$;
		$('mio-save').addEventListener('click', async () => {
			await loadDefaults();
			$('mio-key').value = cleanKey($('mio-key').value);
			store.set(LS_KEY, $('mio-key').value);
			store.set(LS_GAME, $('mio-game').value.trim());
			store.set(LS_BASE, cleanBase($('mio-base').value));
			const bad = keyProblem(apiKey());
			if (bad) return message(bad, '#f77');
			if (!gameText()) return message('Enter the game to browse.', '#f77');
			await start();
		});
		let timer = 0;
		$('mio-search').addEventListener('input', () => {
			clearTimeout(timer);
			timer = setTimeout(() => { page = 0; search(); }, 400);
		});
		$('mio-sort').addEventListener('change', () => { page = 0; search(); });
	}

	return { init, open };
})();
