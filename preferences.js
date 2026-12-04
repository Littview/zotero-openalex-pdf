/*
 * Zotero OpenAlex PDF Finder — preference pane script.
 * Copyright (c) 2026 Littview Inc. — MIT licensed. See LICENSE.
 *
 * Runs in the preferences window, which has Zotero but not the plugin sandbox,
 * so the key check is implemented here rather than delegated to the plugin.
 */

var ZoteroOpenAlexPrefs = {
	KEY_PAGE: 'https://openalex.org/settings/api',
	LITTVIEW_PAGE: 'https://www.littview.com/?utm_source=zotero&utm_medium=plugin&utm_campaign=zotero-openalex-pdf',
	RATE_LIMIT_URL: 'https://api.openalex.org/rate-limit',
	PREF_API_KEY: 'extensions.zotero.openalexpdf.apiKey',

	/**
	 * Attach the handlers. They are not `oncommand` attributes in the markup because
	 * Zotero 11's platform blocks inline event handlers.
	 */
	init() {
		let on = (id, type, handler) => {
			let elem = document.getElementById(id);
			if (elem) {
				elem.addEventListener(type, handler);
			}
		};
		on('openalex-pdf-apikey-test', 'command', () => this.testKey());
		on('openalex-pdf-apikey-get', 'command', () => this.openKeyPage());
		on('openalex-pdf-about-link', 'click', () => this.openLittview());
	},

	openKeyPage() {
		Zotero.launchURL(this.KEY_PAGE);
	},

	openLittview() {
		Zotero.launchURL(this.LITTVIEW_PAGE);
	},

	_setStatus(id, args) {
		let elem = document.getElementById('openalex-pdf-apikey-status');
		if (elem) {
			document.l10n.setAttributes(elem, id, args);
		}
	},

	async testKey() {
		// Read the field rather than the pref: the pref is only written on "change", so a
		// key pasted and tested straight away would otherwise test the old value
		let input = document.getElementById('openalex-pdf-apikey');
		let key = ((input ? input.value : Zotero.Prefs.get(this.PREF_API_KEY, true)) || '').trim();
		if (!key) {
			this._setStatus('openalex-pdf-prefs-apikey-empty');
			return;
		}

		this._setStatus('openalex-pdf-prefs-apikey-testing');

		let xhr;
		try {
			xhr = await Zotero.HTTP.request('GET', this.RATE_LIMIT_URL, {
				headers: { Authorization: 'Bearer ' + key },
				responseType: 'json',
				successCodes: false,
				timeout: 20000,
				errorDelayMax: 0
			});
		}
		catch (e) {
			Zotero.logError(e);
			this._setStatus('openalex-pdf-prefs-apikey-error');
			return;
		}

		if (xhr.status === 401 || xhr.status === 403) {
			this._setStatus('openalex-pdf-prefs-apikey-invalid');
			return;
		}
		if (xhr.status < 200 || xhr.status >= 300) {
			this._setStatus('openalex-pdf-prefs-apikey-error');
			return;
		}

		// OpenAlex counts usage in dollars: `rate_limit.daily_remaining_usd` of
		// `daily_budget_usd` in the body, and the same in every response's headers
		let limits = {};
		try {
			let body = typeof xhr.response === 'string' ? JSON.parse(xhr.response) : xhr.response;
			limits = (body && body.rate_limit) || {};
		}
		catch (e) {
			Zotero.logError(e);
		}
		let remaining = this._dollars(limits.daily_remaining_usd,
			xhr.getResponseHeader('X-RateLimit-Remaining-USD'));
		let budget = this._dollars(limits.daily_budget_usd,
			xhr.getResponseHeader('X-RateLimit-Limit-USD'));

		if (remaining && budget) {
			this._setStatus('openalex-pdf-prefs-apikey-valid', { remaining, budget });
		}
		else if (remaining) {
			this._setStatus('openalex-pdf-prefs-apikey-valid-remaining', { remaining });
		}
		else {
			this._setStatus('openalex-pdf-prefs-apikey-valid-nocredits');
		}
	},

	/** The first of the values that is an amount, as "$0.98"; null if none is. */
	_dollars(...values) {
		for (let value of values) {
			let amount = value === null || value === undefined || value === '' ? NaN : Number(value);
			if (Number.isFinite(amount) && amount >= 0) {
				return '$' + amount.toFixed(2);
			}
		}
		return null;
	}
};

// Pane scripts are loaded into a sandbox whose prototype is the preferences window, so
// a bare `var` here is invisible from the window itself. Publish the object explicitly,
// which is what lets the pane be driven from Run JavaScript.
window.ZoteroOpenAlexPrefs = ZoteroOpenAlexPrefs;

// This script runs before the pane's markup is inserted, so there is nothing to attach
// handlers to yet. Zotero sends the pane's root element a `load` event once it is in
// place. `load` does not bubble, hence the capturing listener.
(function () {
	let onLoad = (event) => {
		if (!event.target || event.target.id !== 'openalex-pdf-prefpane') {
			return;
		}
		document.removeEventListener('load', onLoad, true);
		ZoteroOpenAlexPrefs.init();
	};
	document.addEventListener('load', onLoad, true);
})();
