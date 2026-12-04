/*
 * Zotero OpenAlex PDF Finder — the retrieval log and its CSV export.
 * Copyright (c) 2026 Littview Inc. — MIT licensed. See LICENSE.
 *
 * The log remembers what the last run found for each item: whether a PDF was attached,
 * and if not, why not. It is a file of the plugin's own in the Zotero data directory
 * rather than something written on the items, so keeping it changes nothing in the
 * library and nothing is synced. Records are filed under the item's key; the title,
 * creators and identifiers in the export are read from the item when it is made.
 *
 * A record looks like this (see Finder._record for who fills in what):
 *   {
 *     outcome:   'attached' | 'not-found' | 'no-open-copy' | 'download-failed' | 'error'
 *     reason:    a stable code, e.g. 'link', 'no-work', 'no-fulltext', 'rate-limit'
 *     detail:    technical message, for the reasons that have one
 *     source:    where the PDF came from, e.g. 'PLOS ONE', 'Europe PMC', 'OpenAlex'
 *     version:   'publishedVersion' | 'acceptedVersion' | 'submittedVersion'
 *     licence:   e.g. 'cc-by'
 *     url:       where the PDF was downloaded from
 *     matchedBy: 'doi' | 'pmid' | 'pmcid' | 'arxiv' | 'title'
 *     openalex:  'W1234567890'
 *     retracted: true | false | null when OpenAlex does not say
 *     date:      ISO timestamp of the run
 *     plugin:    plugin version
 *     runs:      how many runs have reported on this item
 *   }
 */

ZoteroOpenAlex.Log = {
	DIR: 'openalex-pdf',
	FILE: 'retrieval-log.json',

	COLUMNS: [
		'Title', 'Creator', 'Year', 'DOI', 'PMID', 'Outcome', 'Reason', 'Source', 'Version',
		'Licence', 'Retracted', 'Matched by', 'OpenAlex ID', 'Date checked', 'Zotero key',
		'Zotero link'
	],

	MATCHED_BY: { doi: 'DOI', pmid: 'PMID', pmcid: 'PMCID', arxiv: 'arXiv ID', title: 'Title' },

	_records: null,
	_loading: null,
	_dirty: false,

	get path() {
		return PathUtils.join(Zotero.DataDirectory.dir, this.DIR, this.FILE);
	},

	_key(item) {
		return item.libraryID + '/' + item.key;
	},

	/** @return {Promise<Object>} "libraryID/itemKey" -> record */
	_load() {
		if (!this._loading) {
			this._loading = this._read().then((records) => {
				this._records = records;
				return records;
			});
		}
		return this._loading;
	},

	async _read() {
		let path = this.path;
		try {
			if (!(await IOUtils.exists(path))) {
				return {};
			}
			let data = await IOUtils.readJSON(path);
			if (data && data.items && typeof data.items === 'object') {
				return data.items;
			}
			throw new Error('Unexpected contents');
		}
		catch (e) {
			// Start a new log, but keep the unreadable one in case it can be rescued
			Zotero.logError(e);
			try {
				await IOUtils.move(path, path + '.unreadable');
			}
			catch (moveError) {
				Zotero.logError(moveError);
			}
			return {};
		}
	},

	/** @return {Promise<Object|null>} */
	async get(item) {
		return (await this._load())[this._key(item)] || null;
	},

	/**
	 * Keep what a run found for an item, in place of what the run before it found.
	 *
	 * An 'error' means the run failed before it could say anything about the item, so
	 * it never replaces an earlier answer.
	 */
	async record(item, record) {
		let records = await this._load();
		let key = this._key(item);
		let previous = records[key];
		if (record.outcome === 'error' && previous && previous.outcome !== 'error') {
			return;
		}
		records[key] = Object.assign({}, record, { runs: ((previous && previous.runs) || 0) + 1 });
		this._dirty = true;
	},

	/** Write the log to disk if anything changed. Never throws. */
	async flush() {
		if (!this._dirty || !this._records) {
			return;
		}
		this._dirty = false;
		let path = this.path;
		try {
			await IOUtils.makeDirectory(PathUtils.parent(path), { ignoreExisting: true });
			await IOUtils.writeJSON(path, { version: 1, items: this._records }, { tmpPath: path + '.tmp' });
		}
		catch (e) {
			this._dirty = true;
			Zotero.logError(e);
		}
	},

	//
	// Wording
	//

	outcomeLabel(outcome) {
		switch (outcome) {
			case 'attached':
				return ZoteroOpenAlex.getString('openalex-pdf-outcome-attached');
			case 'not-found':
				return ZoteroOpenAlex.getString('openalex-pdf-outcome-not-found');
			case 'no-open-copy':
				return ZoteroOpenAlex.getString('openalex-pdf-outcome-no-open-copy');
			case 'download-failed':
				return ZoteroOpenAlex.getString('openalex-pdf-outcome-download-failed');
			default:
				return ZoteroOpenAlex.getString('openalex-pdf-outcome-error');
		}
	},

	//
	// Export
	//

	/**
	 * Tools menu command: save the log for the items in the list the user is looking at
	 * as a CSV file, then show the counts and a sentence for a methods section.
	 */
	async exportForView(win) {
		win = win || Zotero.getMainWindow();
		let rows = await this.rowsFor(this._itemsInView(win));
		if (!rows.length) {
			ZoteroOpenAlex.alert(win,
				ZoteroOpenAlex.getString('openalex-pdf-log-title'),
				ZoteroOpenAlex.getString('openalex-pdf-log-empty'));
			return;
		}
		let path = await this._pickFile(win);
		if (!path) {
			return;
		}
		// The byte-order mark is what makes Excel read the file as UTF-8
		await IOUtils.writeUTF8(path, '﻿' + this.toCSV(rows));
		this._showSummary(win, path, rows);
	},

	/** Regular items in the items list, in the order shown. */
	_itemsInView(win) {
		let pane = win && win.ZoteroPane;
		let seen = new Set();
		let items = [];
		for (let item of (pane ? pane.getSortedItems() : [])) {
			if (item && item.isRegularItem() && !item.deleted && !seen.has(item.id)) {
				seen.add(item.id);
				items.push(item);
			}
		}
		return items;
	},

	/** @return {Promise<Array[]>} [item, record] for each of the items that has a record */
	async rowsFor(items) {
		let records = await this._load();
		let rows = [];
		for (let item of items) {
			let record = records[this._key(item)];
			if (record) {
				rows.push([item, record]);
			}
		}
		return rows;
	},

	async _pickFile(win) {
		let { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
		let picker = new FilePicker();
		picker.init(win, ZoteroOpenAlex.getString('openalex-pdf-log-title'), picker.modeSave);
		picker.appendFilter('CSV', '*.csv');
		picker.defaultExtension = 'csv';
		picker.defaultString = `openalex-retrieval-log-${new Date().toISOString().slice(0, 10)}.csv`;
		let result = await picker.show();
		if (result !== picker.returnOK && result !== picker.returnReplace) {
			return null;
		}
		return /\.csv$/i.test(picker.file) ? picker.file : picker.file + '.csv';
	},

	toCSV(rows) {
		let lines = [this.COLUMNS];
		for (let [item, record] of rows) {
			let ids = ZoteroOpenAlex.Finder._identifiers(item);
			// For a PDF that was attached there is no reason to give: the source says it
			let reason = record.outcome === 'attached' ? '' : ZoteroOpenAlex.Finder.describe(record);
			lines.push([
				ids.title,
				item.getField('firstCreator', true),
				ids.year,
				ids.doi,
				ids.pmid,
				this.outcomeLabel(record.outcome),
				reason && record.detail && record.detail !== reason ? `${reason} (${record.detail})` : reason,
				record.source,
				record.version,
				record.licence,
				typeof record.retracted === 'boolean' ? (record.retracted ? 'yes' : 'no') : '',
				this.MATCHED_BY[record.matchedBy],
				record.openalex,
				(record.date || '').slice(0, 10),
				item.key,
				this._selectLink(item)
			]);
		}
		return lines.map(line => line.map(cell => this._cell(cell)).join(',')).join('\r\n') + '\r\n';
	},

	_cell(value) {
		let text = value === null || value === undefined ? '' : String(value);
		// A spreadsheet would run a cell that starts like this as a formula
		if (/^[=+\-@\t\r]/.test(text)) {
			text = "'" + text;
		}
		return '"' + text.replace(/"/g, '""') + '"';
	},

	/** A link that opens the item in Zotero */
	_selectLink(item) {
		let library = Zotero.Libraries.get(item.libraryID);
		let prefix = library && library.libraryType === 'group' ? 'groups/' + library.groupID : 'library';
		return `zotero://select/${prefix}/items/${item.key}`;
	},

	/**
	 * Counts by outcome, and the sentence for a methods section.
	 *
	 * Items a run could not check ('error') are left out of the totals: nothing was
	 * sought for them yet. So are items that had a PDF before the plugin first saw
	 * them, which have no record at all.
	 */
	summarize(rows) {
		let counts = { attached: 0, 'not-found': 0, 'no-open-copy': 0, 'download-failed': 0, error: 0 };
		let first = null;
		let last = null;
		for (let [, record] of rows) {
			counts[record.outcome in counts ? record.outcome : 'error']++;
			let day = (record.date || '').slice(0, 10);
			if (record.outcome !== 'error' && day) {
				first = !first || day < first ? day : first;
				last = !last || day > last ? day : last;
			}
		}
		let sought = rows.length - counts.error;
		let sentence = null;
		if (sought) {
			let args = {
				version: ZoteroOpenAlex.version,
				sought,
				attached: counts.attached,
				percent: Math.round(100 * counts.attached / sought),
				first: this._formatDay(first),
				last: this._formatDay(last)
			};
			sentence = first === last
				? ZoteroOpenAlex.getString('openalex-pdf-log-methods', args)
				: ZoteroOpenAlex.getString('openalex-pdf-log-methods-range', args);
		}
		return { counts, sought, sentence };
	},

	_formatDay(day) {
		if (!day) {
			return '';
		}
		let [year, month, date] = day.split('-').map(Number);
		return new Date(year, month - 1, date)
			.toLocaleDateString(Zotero.locale, { year: 'numeric', month: 'long', day: 'numeric' });
	},

	_showSummary(win, path, rows) {
		let { counts, sentence } = this.summarize(rows);
		let lines = [
			ZoteroOpenAlex.getString('openalex-pdf-log-saved', {
				rows: rows.length,
				file: PathUtils.filename(path)
			}),
			''
		];
		for (let outcome of ['attached', 'no-open-copy', 'not-found', 'download-failed', 'error']) {
			if (counts[outcome]) {
				lines.push(`${this.outcomeLabel(outcome)}: ${counts[outcome]}`);
			}
		}
		let title = ZoteroOpenAlex.getString('openalex-pdf-log-title');
		if (!sentence) {
			ZoteroOpenAlex.alert(win, title, lines.join('\n'));
			return;
		}
		lines.push('', ZoteroOpenAlex.getString('openalex-pdf-log-methods-intro'), sentence);

		let prompt = Services.prompt;
		let button = prompt.confirmEx(
			win,
			title,
			lines.join('\n'),
			prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING
				+ prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_IS_STRING
				+ prompt.BUTTON_POS_2 * prompt.BUTTON_TITLE_IS_STRING,
			ZoteroOpenAlex.getString('openalex-pdf-log-copy-sentence'),
			ZoteroOpenAlex.getString('openalex-pdf-log-close'),
			ZoteroOpenAlex.getString('openalex-pdf-log-show-file'),
			null,
			{}
		);
		if (button === 0) {
			Zotero.Utilities.Internal.copyTextToClipboard(sentence);
		}
		else if (button === 2) {
			Zotero.File.reveal(path);
		}
	}
};
