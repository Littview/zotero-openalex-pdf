/*
 * Zotero OpenAlex PDF Finder — matching items to OpenAlex works and attaching PDFs.
 * Copyright (c) 2026 Littview Inc. — MIT licensed. See LICENSE.
 */

ZoteroOpenAlex.Finder = {
	// Preferred order when several open-access copies exist
	VERSION_RANK: {
		publishedVersion: 0,
		acceptedVersion: 1,
		submittedVersion: 2
	},

	MAX_RESOLVERS: 8,

	// Europe PMC allows only a few downloads at a time and answers the rest with 429
	// and a Retry-After. How many times to wait that out for one item.
	EUROPE_PMC_RETRIES: 2,

	// Tags for items that still have no PDF, by outcome. Fixed English names rather
	// than localized strings, so that everyone in a group library gets the same three
	// tags whatever language their Zotero is in.
	TAGS: {
		'not-found': 'No PDF: no match on OpenAlex',
		'no-open-copy': 'No PDF: no open-access copy',
		'download-failed': 'No PDF: download failed'
	},

	// Failures that say nothing about the item: the same run tomorrow may well succeed
	RETRY_CODES: ['auth', 'rate-limit', 'offline', 'europepmc-throttled'],

	// How many items between writes of the log during a long run
	FLUSH_EVERY: 25,

	// Set once waiting has not been enough, so that the rest of the run stops waiting
	_europePMCThrottled: false,

	// The run in flight, or null. Only one runs at a time: a second one would see items
	// whose download has not landed yet and attach a duplicate. Items sent while it is
	// busy are queued behind it instead, one batch per invocation.
	_session: null,
	_batches: [],
	// IDs of the items waiting or being processed
	_queued: new Set(),

	/**
	 * Entry point for the menu commands. Looks for a PDF for every eligible item, or
	 * queues the items behind the run that is already in flight.
	 *
	 * @param {Zotero.Item[]} items
	 * @param {Window} [win]
	 * @param {Object} [options]
	 * @param {Boolean} [options.dialog=true] - false to run without the progress window
	 * @return {Promise<Object[]>} what happened to each item, as the records kept in the
	 *     log (see log.js) plus an `itemID`
	 */
	async run(items, win, options = {}) {
		// A cancelled run still finishes the item it is on before it lets go. Whatever
		// is asked for in the meantime is a new run, not more of the cancelled one
		while (this._session && this._session.progress.cancelled) {
			await this._session.ended;
		}

		let withPDF = [];
		let candidates = this._collectItems(items, withPDF);
		// Not awaited: these items are not part of the run
		this._untag(withPDF);
		let fresh = candidates.filter(item => !this._queued.has(item.id));
		if (!fresh.length) {
			if (options.dialog !== false) {
				ZoteroOpenAlex.popup(
					ZoteroOpenAlex.getString('openalex-pdf-progress-title'),
					candidates.length
						? ZoteroOpenAlex.getString('openalex-pdf-already-queued')
						: ZoteroOpenAlex.getString('openalex-pdf-no-eligible-items')
				);
			}
			return [];
		}

		let batch = { items: fresh, records: [] };
		let done = new Promise((resolve, reject) => {
			batch.resolve = resolve;
			batch.reject = reject;
		});
		for (let item of fresh) {
			this._queued.add(item.id);
		}
		this._batches.push(batch);

		let session = this._session;
		let starting = !session;
		if (starting) {
			session = this._session = this._newSession(options);
		}
		session.total += fresh.length;
		for (let item of fresh) {
			session.progress.add(item);
		}
		if (starting) {
			this._drain(session);
		}
		else {
			// A run is in flight: the new items are listed under its own, and it gets to
			// them when it has finished what it is doing
			session.progress.show();
		}
		return done;
	},

	_newSession(options) {
		ZoteroOpenAlex.API.resetKeyState();
		this._europePMCThrottled = false;
		let end;
		return {
			// Resolves once the session has let go of the queue
			ended: new Promise((resolve) => {
				end = resolve;
			}),
			end,
			progress: options.dialog === false
				? ZoteroOpenAlex.silentProgress()
				: ZoteroOpenAlex.createProgress(),
			total: 0,
			processed: 0,
			counts: { attached: 0, notFound: 0, failed: 0 },
			// OpenAlex-hosted PDFs need a key. Without one they are simply skipped: the
			// plugin is meant to work out of the box, so it never nags for a key.
			// Shared across items so one rejected key does not re-fail on every item
			hosted: {
				enabled: !!ZoteroOpenAlex.getPref('useHostedContent') && !!ZoteroOpenAlex.getAPIKey(),
				disabledCode: null,
				disabledReason: null
			}
		};
	},

	/** Work through the queued batches until none is left, then report. */
	async _drain(session) {
		let progress = session.progress;
		// Answers the caller of the batch just finished. Held back for the last batch
		// until the session is over, so that whoever awaited run() finds the plugin idle
		let settle = () => {};
		try {
			while (this._batches.length) {
				settle();
				let batch = this._batches[0];
				let error = null;
				try {
					if (!progress.cancelled) {
						await this._process(batch, session);
					}
				}
				catch (e) {
					error = e;
				}
				this._batches.shift();
				for (let item of batch.items) {
					this._queued.delete(item.id);
				}
				// Also after a cancelled or failed batch, so what it did find is kept
				await ZoteroOpenAlex.Log.flush();
				settle = () => (error ? batch.reject(error) : batch.resolve(batch.records));
			}

			let counts = session.counts;
			let status = ZoteroOpenAlex.getString('openalex-pdf-status-done', {
				attached: counts.attached,
				missing: counts.notFound,
				failed: counts.failed
			});
			if (session.hosted.disabledReason) {
				status += ' — ' + session.hosted.disabledReason;
			}
			if (progress.cancelled) {
				status = ZoteroOpenAlex.getString('openalex-pdf-status-cancelled') + ' — ' + status;
			}
			progress.setStatus(status);
			ZoteroOpenAlex.log(`Finished: ${JSON.stringify(counts)}`);
		}
		finally {
			// Nothing above awaits after the last batch is gone, so a run that arrives
			// now starts a session of its own rather than joining a finished one
			this._session = null;
			settle();
			session.end();
		}
	},

	async _process(batch, session) {
		let progress = session.progress;
		let hosted = session.hosted;
		let items = batch.items;

		progress.setStatus(ZoteroOpenAlex.getString('openalex-pdf-status-looking-up'));

		let matches;
		let rejected = new Set();
		try {
			matches = await this._matchWorks(items, progress, rejected);
		}
		catch (e) {
			// The lookup itself failed, so nothing was learned about any of these items
			Zotero.logError(e);
			for (let item of items) {
				await this._finish(batch, session, item, this._errorRecord(e));
			}
			return;
		}

		if (ZoteroOpenAlex.API.keyRejected && !hosted.disabledCode) {
			// Metadata fell back to anonymous access; hosted downloads cannot
			hosted.enabled = false;
			hosted.disabledCode = 'auth';
			hosted.disabledReason = ZoteroOpenAlex.getString('openalex-pdf-error-auth');
		}

		let delay = parseInt(ZoteroOpenAlex.getPref('requestDelay'), 10) || 0;
		let skipWithPDF = ZoteroOpenAlex.getPref('skipItemsWithPDF');

		for (let [index, item] of items.entries()) {
			if (progress.cancelled) {
				break;
			}
			session.processed++;
			progress.setStatus(ZoteroOpenAlex.getString('openalex-pdf-status-processing', {
				current: session.processed,
				total: session.total
			}));

			// A queued item may have waited a while. Look at it again before touching it
			if (!Zotero.Items.get(item.id) || item.deleted) {
				progress.failed(item, ZoteroOpenAlex.getString('openalex-pdf-result-deleted'));
				continue;
			}
			if (skipWithPDF && this._hasPDF(item)) {
				progress.succeeded(item, ZoteroOpenAlex.getString('openalex-pdf-result-has-pdf'));
				continue;
			}

			let match = matches.get(item.id);
			let work = match ? match.work : this._arXivWork(item);
			let record;
			if (!work) {
				record = this._record('not-found', rejected.has(item.id) ? 'year-mismatch' : 'no-work');
			}
			else {
				progress.processing(item, ZoteroOpenAlex.getString('openalex-pdf-result-downloading'));
				try {
					record = await this._attachPDF(item, work, hosted, progress);
				}
				catch (e) {
					Zotero.logError(e);
					record = this._errorRecord(e);
				}
				record.matchedBy = match ? match.by : 'arxiv';
				record.openalex = ZoteroOpenAlex.API.shortWorkID(work);
				record.retracted = typeof work.is_retracted === 'boolean' ? work.is_retracted : null;

				if (ZoteroOpenAlex.getPref('saveWorkIDToExtra')) {
					try {
						await this._saveWorkID(item, work);
					}
					catch (e) {
						Zotero.logError(e);
					}
				}
			}
			await this._finish(batch, session, item, record);

			if (delay > 0 && index < items.length - 1) {
				await ZoteroOpenAlex.API.delay(delay);
			}
		}
	},

	//
	// Results
	//

	/**
	 * A result record: what happened to one item, in a form that can be counted,
	 * stored and exported. `reason` is a stable code; describe() turns it into words.
	 */
	_record(outcome, reason, details = {}) {
		return Object.assign({
			outcome,
			reason,
			date: new Date().toISOString(),
			plugin: ZoteroOpenAlex.version
		}, details);
	},

	/** The record for a failure that says nothing about the item itself. */
	_errorRecord(e) {
		let code = e && e.openAlexCode;
		return this.RETRY_CODES.includes(code)
			? this._record('error', code)
			: this._record('error', 'unexpected', { detail: (e && e.message) || String(e) });
	},

	/** A record's reason in words, as shown in the progress window and the export. */
	describe(record) {
		switch (record.reason) {
			case 'hosted':
				return ZoteroOpenAlex.getString('openalex-pdf-result-attached-hosted');
			case 'link':
			case 'europepmc':
				return ZoteroOpenAlex.getString('openalex-pdf-result-attached-link');
			case 'no-work':
				return ZoteroOpenAlex.getString('openalex-pdf-result-no-work');
			case 'year-mismatch':
				return ZoteroOpenAlex.getString('openalex-pdf-result-year-mismatch');
			case 'no-fulltext':
				return ZoteroOpenAlex.getString('openalex-pdf-result-no-fulltext');
			case 'not-downloaded':
				return ZoteroOpenAlex.getString('openalex-pdf-result-not-downloaded');
			case 'auth':
				return ZoteroOpenAlex.getString('openalex-pdf-error-auth');
			case 'rate-limit':
				return ZoteroOpenAlex.getString('openalex-pdf-error-rate-limit');
			case 'offline':
				return ZoteroOpenAlex.getString('openalex-pdf-error-offline');
			case 'europepmc-throttled':
				return ZoteroOpenAlex.getString('openalex-pdf-error-europepmc-throttled');
			default:
				return ZoteroOpenAlex.getString('openalex-pdf-error-unexpected');
		}
	},

	/** Count one item's result, show it, keep it in the log and tag the item. */
	async _finish(batch, session, item, record) {
		// The technical message where there is one, as it says more than the stock line
		let message = record.detail || this.describe(record);
		if (record.outcome === 'attached') {
			session.counts.attached++;
			session.progress.succeeded(item, message);
		}
		else {
			session.counts[record.outcome === 'error' ? 'failed' : 'notFound']++;
			session.progress.failed(item, message);
		}
		batch.records.push(Object.assign({ itemID: item.id }, record));

		try {
			await ZoteroOpenAlex.Log.record(item, record);
			await this._tag(item, record);
		}
		catch (e) {
			Zotero.logError(e);
		}
		if (batch.records.length % this.FLUSH_EVERY === 0) {
			await ZoteroOpenAlex.Log.flush();
		}
	},

	/**
	 * Tag an item that still has no PDF with the reason, and clear that tag once it has
	 * one. An 'error' leaves the tags alone: it is not a finding about the item.
	 */
	async _tag(item, record) {
		if (!ZoteroOpenAlex.getPref('tagOutcomes') || record.outcome === 'error') {
			return;
		}
		let wanted = this.TAGS[record.outcome];
		let changed = false;
		for (let tag of Object.values(this.TAGS)) {
			if (tag !== wanted && item.hasTag(tag)) {
				item.removeTag(tag);
				changed = true;
			}
		}
		if (wanted && !item.hasTag(wanted)) {
			item.addTag(wanted);
			changed = true;
		}
		if (changed) {
			// Housekeeping, not an edit: keep the item where it is when sorted by date
			await item.saveTx({ skipDateModifiedUpdate: true });
		}
	},

	/**
	 * Clear the tags from items that have a PDF after all: one the user added, or one
	 * Zotero found. Running the plugin on a collection again is what tidies them up.
	 */
	async _untag(items) {
		for (let item of items) {
			try {
				await this._tag(item, { outcome: 'attached' });
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
	},

	//
	// Item selection
	//

	/**
	 * Regular, editable items with no PDF yet. Selecting an attachment counts as
	 * selecting its parent, which is what happens when people click around in the
	 * middle pane.
	 *
	 * @param {Zotero.Item[]} items
	 * @param {Zotero.Item[]} [withPDF] - filled with the items left out for having a PDF
	 */
	_collectItems(items, withPDF = []) {
		let seen = new Set();
		let result = [];
		let skipWithPDF = ZoteroOpenAlex.getPref('skipItemsWithPDF');

		for (let item of items) {
			// Nothing in the trash gets a PDF, whether it was picked there or passed in
			if (!item || item.deleted) {
				continue;
			}
			if (!item.isRegularItem() && item.parentItem) {
				item = item.parentItem;
			}
			if (!item.isRegularItem() || item.deleted || seen.has(item.id)) {
				continue;
			}
			seen.add(item.id);

			let library = Zotero.Libraries.get(item.libraryID);
			if (!library || !library.editable || !library.filesEditable) {
				continue;
			}
			if (skipWithPDF && this._hasPDF(item)) {
				withPDF.push(item);
				continue;
			}
			result.push(item);
		}
		return result;
	},

	_hasPDF(item) {
		for (let attachment of Zotero.Items.get(item.getAttachments())) {
			if (attachment.attachmentContentType === 'application/pdf') {
				return true;
			}
		}
		return false;
	},

	//
	// Matching items to OpenAlex works
	//

	/**
	 * @return {Promise<Map<Number, Object>>} item ID -> { work, by }, where `work` is
	 *     the OpenAlex work and `by` says what matched: 'doi', 'arxiv', 'pmid', 'pmcid'
	 *     or 'title'
	 */
	async _matchWorks(items, progress, rejected = new Set()) {
		let api = ZoteroOpenAlex.API;
		let matches = new Map();
		let identifiers = new Map();

		for (let item of items) {
			identifiers.set(item.id, this._identifiers(item));
		}

		// DOI first: it is exact, a hundred cost the same as one, and it is by far the
		// most common. Then PMID and PMCID, each for whatever the pass before it missed
		for (let field of ['doi', 'pmid', 'pmcid']) {
			let wanted = items.filter(item => !matches.has(item.id) && identifiers.get(item.id)[field]);
			if (!wanted.length) {
				continue;
			}
			let found = await api.getWorksByIdentifiers(field,
				wanted.map(item => identifiers.get(item.id)[field]));
			for (let item of wanted) {
				let ids = identifiers.get(item.id);
				let work = found.get(ids[field]);
				if (work) {
					matches.set(item.id, { work, by: field === 'doi' && ids.doiFromArXiv ? 'arxiv' : field });
				}
			}
		}

		// Title search last: one request per item, and only accepted on an exact match
		if (ZoteroOpenAlex.getPref('titleSearchFallback')) {
			for (let item of items) {
				if (matches.has(item.id) || (progress && progress.cancelled)) {
					continue;
				}
				let ids = identifiers.get(item.id);
				if (!ids.title) {
					continue;
				}
				let results;
				try {
					results = await api.searchByTitle(ids.title);
				}
				catch (e) {
					// One failed title search should not sink the whole run
					if (e.openAlexCode === 'auth' || e.openAlexCode === 'rate-limit') {
						throw e;
					}
					Zotero.logError(e);
					continue;
				}
				let work = results.find(candidate => this._titleMatches(ids, candidate));
				if (work) {
					matches.set(item.id, { work, by: 'title' });
				}
				else if (results.some(candidate => this._titleOnlyMatches(ids, candidate))) {
					// Same title, incompatible year: worth telling the user about rather
					// than reporting a flat "not found"
					rejected.add(item.id);
				}
			}
		}

		return matches;
	},

	_identifiers(item) {
		let api = ZoteroOpenAlex.API;

		let doi = api.normalizeDOI(item.getField('DOI') || item.getExtraField('DOI'));

		// arXiv preprints have a predictable DataCite DOI
		let arxiv = this._arXivID(item);
		let doiFromArXiv = !doi && !!arxiv;
		if (doiFromArXiv) {
			doi = api.normalizeDOI('10.48550/arxiv.' + arxiv);
		}

		return {
			doi,
			doiFromArXiv,
			pmid: api.normalizePMID(this._fieldOrExtra(item, 'PMID')),
			pmcid: api.normalizePMCID(this._fieldOrExtra(item, 'PMCID')),
			title: item.getField('title') || '',
			normalizedTitle: this._normalizeTitle(item.getField('title') || ''),
			year: this._year(item)
		};
	},

	/**
	 * PMID and PMCID are fields of their own for journal articles in current Zotero,
	 * and a "PMID: 12345" line in Extra for other item types and in older libraries.
	 */
	_fieldOrExtra(item, name) {
		let value = '';
		try {
			value = item.getField(name);
		}
		catch (e) {
			// Not a field this Zotero knows
		}
		if (!value) {
			let match = (item.getField('extra') || '')
				.match(new RegExp('^\\s*' + name + '\\s*:\\s*(\\w+)', 'im'));
			value = match ? match[1] : '';
		}
		return value;
	},

	/** "arXiv: 1706.03762v5" in Extra, or an arxiv.org URL -> "1706.03762" */
	_arXivID(item) {
		let match = (item.getField('extra') || '').match(/^\s*arxiv\s*:\s*(\S+)/im)
			|| (item.getField('url') || '').match(/arxiv\.org\/(?:abs|pdf)\/(\S+?)(?:v\d+)?(?:\.pdf)?$/i);
		return match ? match[1].replace(/v\d+$/i, '') : null;
	},

	/**
	 * Fallback for arXiv items OpenAlex could not match. Older preprints often have no
	 * record under arXiv's DOI, and the title copy may carry a re-registered DOI with
	 * the wrong year. The arXiv ID itself is exact, so arXiv's own PDF is safe to use.
	 * Returns a location-only stand-in for a work, or null.
	 */
	_arXivWork(item) {
		let id = this._arXivID(item);
		if (!id) {
			return null;
		}
		return {
			locations: [{
				pdf_url: 'https://arxiv.org/pdf/' + id,
				landing_page_url: 'https://arxiv.org/abs/' + id,
				is_oa: true,
				version: 'submittedVersion',
				source: { display_name: 'arXiv' }
			}]
		};
	},

	_year(item) {
		let date = item.getField('date');
		if (!date) {
			return null;
		}
		let parsed = Zotero.Date.strToDate(date);
		return parsed && parsed.year ? parseInt(parsed.year, 10) : null;
	},

	/**
	 * Casefold, drop accents and punctuation. Two titles that differ only in
	 * typography normalize to the same string; anything else does not.
	 */
	_normalizeTitle(title) {
		return String(title)
			.normalize('NFKD')
			.replace(/[\u0300-\u036f]/g, '')
			.toLowerCase()
			.replace(/&/g, ' and ')
			.replace(/[^a-z0-9]+/g, ' ')
			.trim();
	},

	/**
	 * Deliberately strict. A wrong PDF silently attached to the wrong reference is
	 * worse than no PDF at all, so a title match must be exact after normalization
	 * and must not contradict the item's year.
	 */
	_titleMatches(ids, work) {
		if (!this._titleOnlyMatches(ids, work)) {
			return false;
		}
		if (ids.year && work.publication_year && Math.abs(work.publication_year - ids.year) > 1) {
			return false;
		}
		return true;
	},

	_titleOnlyMatches(ids, work) {
		let candidateTitle = work.title || work.display_name || '';
		if (!candidateTitle || !ids.normalizedTitle) {
			return false;
		}
		return this._normalizeTitle(candidateTitle) === ids.normalizedTitle;
	},

	//
	// Attaching
	//

	/**
	 * Try each place a PDF could come from, best first.
	 *
	 * @return {Promise<Object>} a result record (see _record)
	 */
	async _attachPDF(item, work, hostedState, progress) {
		let api = ZoteroOpenAlex.API;
		let hostedExists = api.hasHostedPDF(work) && !!api.hostedPDFURL(work);
		let useHosted = hostedState.enabled && hostedExists;
		let preferHosted = !!ZoteroOpenAlex.getPref('preferHostedContent');
		let resolvers = this._buildURLResolvers(work, this._arXivWork(item));
		let pmc = this._pmcCopy(work, this._identifiers(item).pmcid);

		let attempts = [];
		if (useHosted && preferHosted) {
			attempts.push('hosted');
		}
		if (resolvers.length) {
			attempts.push('links');
		}
		if (pmc) {
			attempts.push('europepmc');
		}
		if (useHosted && !preferHosted) {
			attempts.push('hosted');
		}

		// Why a copy that exists could not be had this time, if that is the case. It
		// starts out set when an earlier item got OpenAlex-hosted downloads switched off
		let retry = !hostedState.enabled && hostedExists ? hostedState.disabledCode : null;
		let lastError = null;
		for (let attempt of attempts) {
			try {
				if (attempt === 'hosted') {
					progress.processing(item,
						ZoteroOpenAlex.getString('openalex-pdf-result-downloading-hosted'));
					let attachment = await this._attachHostedPDF(item, work);
					if (attachment) {
						return this._attached('hosted', attachment, { source: 'OpenAlex' });
					}
				}
				else if (attempt === 'europepmc') {
					progress.processing(item, 'Europe PMC');
					let attachment = await this._attachEuropePMCPDF(item, pmc);
					if (attachment) {
						return this._attached('europepmc', attachment, {
							source: 'Europe PMC',
							version: pmc.version,
							licence: pmc.license
						});
					}
				}
				else {
					// Zotero does not say which link gave the PDF. So each link is handed
					// over as a function, which Zotero calls only when it gets to that
					// link: the last one called is the one that worked
					let tried = {};
					let attachment = await Zotero.Attachments.addFileFromURLs(item,
						resolvers.map(resolver => async () => {
							tried = resolver;
							return [resolver];
						}),
						{
							onAccessMethodStart: (accessMethod) => {
								progress.processing(item, accessMethod || '');
							}
						});
					if (attachment) {
						return this._attached('link', attachment, {
							source: tried.accessMethod,
							version: tried.articleVersion,
							licence: tried.license
						});
					}
				}
			}
			catch (e) {
				// A rejected key or exhausted credits means the hosted source is unusable
				// for the rest of this run, but publisher links may still work
				if (attempt === 'hosted'
						&& (e.openAlexCode === 'auth' || e.openAlexCode === 'rate-limit')) {
					hostedState.enabled = false;
					hostedState.disabledCode = e.openAlexCode;
					hostedState.disabledReason = this._describeError(e);
					ZoteroOpenAlex.log('Disabling OpenAlex-hosted downloads: ' + e.message);
				}
				if (this.RETRY_CODES.includes(e.openAlexCode)) {
					retry = e.openAlexCode;
				}
				Zotero.logError(e);
				lastError = e;
			}
		}

		if (!retry && Zotero.HTTP.browserIsOffline()) {
			retry = 'offline';
		}
		if (retry) {
			return this._record('error', retry);
		}
		// Nothing free to read was on offer. A paywalled publisher page may have been
		// tried all the same, on the chance that the user's network has access
		if (!pmc && !this._hasOpenCopy(work)) {
			return this._record('no-open-copy', 'no-fulltext');
		}
		return this._record('download-failed', 'not-downloaded',
			lastError ? { detail: this._describeError(lastError) } : {});
	},

	/** Whether OpenAlex lists a copy that is free to read (the arXiv stand-in counts). */
	_hasOpenCopy(work) {
		return !!(work.open_access && work.open_access.is_oa)
			|| [work.best_oa_location, ...(work.locations || [])]
				.some(location => !!location && !!location.is_oa);
	},

	_attached(how, attachment, details) {
		return this._record('attached', how,
			Object.assign(details, { url: attachment.getField('url') }));
	},

	/**
	 * Download from content.openalex.org ourselves rather than going through
	 * Zotero's URL resolvers, so that the authenticated URL is never persisted on
	 * the attachment item. The item records the plain, key-free URL instead.
	 */
	_attachHostedPDF(item, work) {
		return this._attachDownloadedPDF(item, Zotero.getString('attachment.fullText'),
			path => ZoteroOpenAlex.API.downloadHostedPDF(work, path));
	},

	/**
	 * Europe PMC's mirror of PubMed Central, tried once Zotero's downloader has given
	 * up on the links. OpenAlex mostly lists a PMC copy with a landing page and no
	 * pdf_url, and Zotero finds nothing on that page because NCBI answers it with a
	 * browser check. The PMCID is exact, so Europe PMC can be asked for the PDF by ID.
	 *
	 * PMC's own PDF address is deliberately not built the same way: its copyright
	 * notice prohibits systematic downloading from the PMC website.
	 *
	 * We download it ourselves because of how Europe PMC misbehaves. It answers
	 * HTTP 500 for most NIH author manuscripts, which Zotero's downloader retries with
	 * a growing delay, long enough on older versions to stall the run. And it
	 * throttles hard, which the downloader treats as one more failed link.
	 *
	 * @return {Promise<Zotero.Item|null>} the attachment, or null without a PDF
	 */
	_attachEuropePMCPDF(item, pmc) {
		return this._attachDownloadedPDF(item, this._titleForVersion(pmc.version),
			path => this._downloadEuropePMCPDF(pmc.id, path));
	},

	/**
	 * @return {Promise<String|null>} the URL the file came from, or null without a PDF
	 * @throws when Europe PMC keeps throttling, with a message for the item's row
	 */
	async _downloadEuropePMCPDF(pmcid, path) {
		let api = ZoteroOpenAlex.API;
		let url = `https://europepmc.org/api/getPdf?pmcid=${pmcid}`;
		let retries = this._europePMCThrottled ? 0 : this.EUROPE_PMC_RETRIES;
		let xhr;
		for (let attempt = 0; ; attempt++) {
			try {
				xhr = await Zotero.HTTP.request('GET', url, {
					responseType: 'arraybuffer',
					timeout: 120000,
					successCodes: false,
					errorDelayMax: 0
				});
			}
			catch (e) {
				ZoteroOpenAlex.log(`Europe PMC request failed for ${pmcid}: ${e}`);
				return null;
			}
			if (xhr.status !== 429 || attempt >= retries) {
				break;
			}
			let retryAfter = parseInt(xhr.getResponseHeader('Retry-After'), 10);
			if (!(retryAfter > 0) || retryAfter > 30) {
				retryAfter = 10;
			}
			ZoteroOpenAlex.log(`Europe PMC is throttling; retrying in ${retryAfter}s`);
			await api.delay(retryAfter * 1000);
		}

		// Its limit can outlast the wait it asks for. One item paying for that is
		// enough: the rest of the run tries once each, and a later run gets the others
		this._europePMCThrottled = xhr.status === 429;
		if (xhr.status === 429) {
			throw api.error('europepmc-throttled',
				ZoteroOpenAlex.getString('openalex-pdf-error-europepmc-throttled'), 429);
		}

		let bytes = xhr.status === 200 ? new Uint8Array(xhr.response) : null;
		if (!bytes || !api.looksLikePDF(bytes)) {
			ZoteroOpenAlex.log(`Europe PMC has no PDF to give for ${pmcid} (HTTP ${xhr.status})`);
			return null;
		}
		await IOUtils.write(path, bytes);
		return url;
	},

	/**
	 * Attach a PDF that we fetch ourselves instead of leaving it to Zotero's downloader.
	 *
	 * @param {Zotero.Item} item
	 * @param {String} title - attachment title
	 * @param {Function} download - async (path) => URL to record on the attachment
	 *     once the PDF is written to `path`, or null when there is none
	 * @return {Promise<Zotero.Item|null>}
	 */
	async _attachDownloadedPDF(item, title, download) {
		let tempDir = (await Zotero.Attachments.createTemporaryStorageDirectory()).path;
		let tempPath = PathUtils.join(tempDir, 'openalex.pdf');

		let attachment = null;
		try {
			let url = await download(tempPath);
			if (!url) {
				return null;
			}
			attachment = await Zotero.Attachments.importFromFile({
				file: tempPath,
				parentItemID: item.id,
				title,
				contentType: 'application/pdf',
				fileBaseName: Zotero.Attachments.getFileBaseNameFromItem(item, {
					attachmentTitle: title
				}),
				moveFile: true
			});
			if (attachment) {
				attachment.setField('url', url);
				attachment.setField('accessDate', 'CURRENT_TIMESTAMP');
				await attachment.saveTx();
			}
		}
		finally {
			await IOUtils.remove(tempDir, { recursive: true, ignoreAbsent: true });
		}

		return attachment;
	},

	/** The titles Zotero's own downloader gives: "Accepted Version", "Full Text"… */
	_titleForVersion(version) {
		let name = { acceptedVersion: 'acceptedVersion', submittedVersion: 'submittedVersion' }[version];
		return Zotero.getString('attachment.' + (name || 'fullText'));
	},

	/**
	 * Turn a work's locations into resolvers for Zotero's downloader, best first.
	 *
	 * Direct PDF links come before landing pages, published versions before
	 * preprints, open access before paywalled. Paywalled landing pages are kept at
	 * the end because Zotero uses the browser's cookies and may well get through.
	 */
	_buildURLResolvers(work, arXivWork = null) {
		let entries = [];
		let seen = new Set();

		let locations = [work.best_oa_location, ...(work.locations || []), work.primary_location];
		if (arXivWork && arXivWork !== work) {
			locations.push(...arXivWork.locations);
		}
		if (work.open_access && work.open_access.oa_url) {
			locations.push({
				pdf_url: work.open_access.oa_url,
				is_oa: true,
				version: work.best_oa_location && work.best_oa_location.version,
				license: work.best_oa_location && work.best_oa_location.license
			});
		}

		for (let location of locations) {
			if (!location) {
				continue;
			}
			let sourceName = (location.source && location.source.display_name) || 'OpenAlex';
			let rank = this._locationRank(location);

			if (location.pdf_url && !seen.has(location.pdf_url)) {
				seen.add(location.pdf_url);
				entries.push({
					rank,
					url: location.pdf_url,
					pageURL: location.landing_page_url || undefined,
					accessMethod: sourceName,
					articleVersion: location.version,
					license: location.license
				});
			}
			else if (location.landing_page_url && !seen.has(location.landing_page_url)) {
				seen.add(location.landing_page_url);
				// No direct PDF: hand Zotero the page and let its translators look
				entries.push({
					rank: rank + 5,
					pageURL: location.landing_page_url,
					accessMethod: sourceName,
					articleVersion: location.version,
					license: location.license
				});
			}
		}

		entries.sort((a, b) => a.rank - b.rank);
		// `license` is ours, for the log; Zotero's downloader ignores it
		return entries.slice(0, this.MAX_RESOLVERS).map(entry => ({
			url: entry.url,
			pageURL: entry.pageURL,
			accessMethod: entry.accessMethod,
			articleVersion: entry.articleVersion,
			license: entry.license
		}));
	},

	/** Lower is better: open access before paywalled, then by version. */
	_locationRank(location) {
		return (location.is_oa ? 0 : 100)
			+ (this.VERSION_RANK[location.version] !== undefined
				? this.VERSION_RANK[location.version]
				: 3) * 10;
	},

	/**
	 * The work's PubMed Central copy as `{ id: 'PMC7315193', is_oa, version, license }`,
	 * or null. With several PMC locations, the best-ranked one.
	 *
	 * OpenAlex writes the ID with its prefix in location URLs and without it in
	 * `ids.pmcid` ("https://www.ncbi.nlm.nih.gov/pmc/articles/7315193").
	 */
	_pmcCopy(work, itemPMCID = null) {
		const PMC_URL = /\b(?:ncbi\.nlm\.nih\.gov|europepmc\.org)\/(?:pmc\/)?articles\/(?:pmc)?(\d+)/i;
		let best = null;
		for (let location of work.locations || []) {
			if (!location) {
				continue;
			}
			let match = PMC_URL.exec(location.landing_page_url || '')
				|| PMC_URL.exec(location.pdf_url || '');
			if (!match) {
				continue;
			}
			let copy = {
				id: 'PMC' + match[1],
				is_oa: !!location.is_oa,
				version: location.version,
				license: location.license
			};
			if (!best || this._locationRank(copy) < this._locationRank(best)) {
				best = copy;
			}
		}
		if (best) {
			return best;
		}
		// Known by ID only, OpenAlex's or else the Zotero item's own, so nothing says
		// which version PMC holds
		let id = ZoteroOpenAlex.API.normalizePMCID(work.ids && work.ids.pmcid) || itemPMCID;
		return id ? { id, is_oa: true, version: undefined } : null;
	},

	async _saveWorkID(item, work) {
		let id = ZoteroOpenAlex.API.shortWorkID(work);
		if (!id) {
			return;
		}
		let extra = item.getField('extra') || '';
		if (new RegExp('^\\s*OpenAlex\\s*:\\s*' + id + '\\s*$', 'im').test(extra)) {
			return;
		}
		// Replace any stale OpenAlex line rather than stacking them up
		let lines = extra.split('\n').filter(line => !/^\s*OpenAlex\s*:/i.test(line));
		lines.push('OpenAlex: ' + id);
		item.setField('extra', lines.join('\n').trim());
		await item.saveTx();
	},

	_describeError(e) {
		switch (e && e.openAlexCode) {
			case 'auth':
				return ZoteroOpenAlex.getString('openalex-pdf-error-auth');
			case 'rate-limit':
				return ZoteroOpenAlex.getString('openalex-pdf-error-rate-limit');
			case 'offline':
				return ZoteroOpenAlex.getString('openalex-pdf-error-offline');
			default:
				return (e && e.message) || ZoteroOpenAlex.getString('openalex-pdf-error-unexpected');
		}
	}
};
