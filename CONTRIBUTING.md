# Contributing

Bug reports, translations and pull requests are welcome. This file covers building,
testing and releasing; the user guide is in [README.md](README.md).

## Build

```bash
git clone https://github.com/Littview/zotero-openalex-pdf.git
cd zotero-openalex-pdf
npm run lint     # parses every source file, checks Fluent IDs and versions
npm run build    # writes build/zotero-openalex-pdf-<version>.xpi
```

There is no bundler and no runtime dependency. The `.xpi` is a zip of the source tree.

## Layout

```
manifest.json          plugin metadata, Zotero version range, update URL
bootstrap.js           startup/shutdown entry points
prefs.js               default preference values
src/plugin.js          lifecycle, menus, preference pane, progress UI
src/openalex-client.js OpenAlex HTTP client: batching, auth, rate limits
src/finder.js          item eligibility, matching, PDF resolution, attaching, tagging
src/log.js             the retrieval log (what each run found) and its CSV export
preferences.xhtml/.js  settings pane
locale/en-US/*.ftl     all user-facing strings
update.json            update manifest Zotero polls (written by the release workflow)
```

## How matching works

| Item has | Lookup | Accepted when |
| --- | --- | --- |
| DOI (field or `DOI:` in Extra) | `filter=doi:…`, 100 per request | Always. DOIs are exact |
| arXiv ID in Extra or URL, no DOI | Converted to `10.48550/arxiv.<id>` | Always |
| PMID (field or `PMID:` in Extra), no DOI match | `filter=pmid:…`, 100 per request | Always |
| PMCID (field or `PMCID:` in Extra), still no match | `filter=pmcid:…`, 100 per request | Always |
| None of these | `filter=title.search:…` | Normalized titles are identical **and** years differ by at most 1 |

PMID and PMCID are fields of their own on journal articles in current Zotero (they are
in the schema bundled with 7.0.32 and later). Other item types, and items from older
libraries, keep them as lines in Extra, so both places are read.

Normalization casefolds, strips accents and removes punctuation. A candidate with an
identical title but a year more than one off is reported as "Possible match rejected"
rather than attached.

Items with an arXiv ID also get arXiv's own PDF as a source, so they are covered even
when OpenAlex has no record under arXiv's DOI (common for preprints from before 2022) or
its only exact-title record carries a re-registered DOI with the wrong year.

Works with a PubMed Central copy get one extra source, tried after the links:
`europepmc.org/api/getPdf?pmcid=PMC…`, Europe PMC's mirror, addressed by the PMCID that
OpenAlex supplies, or failing that the item's own. It is needed because OpenAlex usually
lists a PMC copy with a landing page and no `pdf_url`, and Zotero can't find the PDF on
that page (NCBI answers scripted requests with a browser check). PMC's own PDF address is deliberately not constructed:
its [copyright notice](https://pmc.ncbi.nlm.nih.gov/about/copyright/) prohibits
systematic downloading from the PMC website.

The plugin downloads the Europe PMC file itself instead of passing the address to
Zotero, for two reasons. Europe PMC returns HTTP 500 for most NIH author manuscripts,
which Zotero's downloader retries with a long backoff. And it allows only a few
downloads at a time, so a 429 is waited out (`Retry-After`, at most twice). If it still
throttles, that item is reported as "Europe PMC is limiting downloads" and the rest of
the run stops waiting.

Once a work is matched, sources are tried in this order: direct PDF links before landing
pages, published before accepted before submitted versions, open access before
paywalled. The OpenAlex-hosted copy (`content.openalex.org`, needs a key) is tried last
unless **Try the OpenAlex copy first** is on.

### OpenAlex cost model

Since February 2026 OpenAlex meters its API in dollars, with a free daily allowance that
resets at midnight UTC: $0.10 without a key, shared by everyone on the same IP address,
and $1 with a free key ([example costs](https://help.openalex.org/access/example-costs/)):

| What the plugin does | Endpoint | Cost |
| --- | --- | --- |
| Look up works by DOI, PMID or PMCID, 100 per request | `api.openalex.org/works?filter=…` | $0.0001 per request |
| Look up a work by title | `api.openalex.org/works?filter=title.search:…` | $0.001 per request |
| Download an OpenAlex-hosted PDF | `content.openalex.org/works/W….pdf` | $0.01 per file |

So without a key a day covers about 100 title lookups, and 1,000 references with DOIs
cost a tenth of a cent. Responses carry `X-RateLimit-*-USD` headers, and **Test Key** in
the settings reads the balance from `api.openalex.org/rate-limit`, which is free to call.

OpenAlex no longer reads the `mailto` parameter (there is no "polite pool" any more), so
the plugin doesn't send one and has no contact-email setting.

The API key lives in the Zotero profile's preferences
(`extensions.zotero.openalexpdf.apiKey`), never in the library, and is sent as an
`Authorization: Bearer` header so it can't end up in a stored URL or a debug log. If
OpenAlex rejects it, metadata lookups continue anonymously and only hosted downloads are
switched off.

One hidden preference has no UI: `extensions.zotero.openalexpdf.requestDelay` (default
`250`) is the pause in milliseconds between items.

## Results, the log and tags

Every item a run handles ends with a *record*: an `outcome`, a stable `reason` code, and
where known the source, version and licence of the PDF, what the item was matched by,
the OpenAlex ID and its `is_retracted` flag. `Finder.describe(record)` turns the reason
into the words shown in the progress window. The shape is documented at the top of
`src/log.js`.

| Outcome | Reasons | Tag |
| --- | --- | --- |
| `attached` | `link`, `europepmc`, `hosted` | none; clears the others |
| `not-found` | `no-work`, `year-mismatch` | `No PDF: no match on OpenAlex` |
| `no-open-copy` | `no-fulltext` | `No PDF: no open-access copy` |
| `download-failed` | `not-downloaded` | `No PDF: download failed` |
| `error` | `rate-limit`, `auth`, `offline`, `europepmc-throttled`, `unexpected` | none |

An `error` means the run failed before it could say anything about the item. It isn't
tagged, isn't counted in the export's totals, and never replaces an earlier answer in
the log.

Zotero's downloader doesn't say which of the links it was given produced the PDF, so
each link is passed to it as a function. Zotero calls those one at a time as it reaches
them, which makes the last one called the one that worked.

Records are kept in `<Zotero data directory>/openalex-pdf/retrieval-log.json`, keyed by
library ID and item key, latest run winning. The file is written at the end of each run
and every 25 items during one. The title, creators and identifiers in the CSV export
are not stored; they are read from the items when it is made. The export covers the regular items in the items
list of the window it is called from.

The tag names are constants in `src/finder.js`, not strings in the `.ftl` file, so that
everyone in a group library gets the same tags whatever their language. They are manual
tags rather than automatic ones because many people who import from databases hide
automatic tags.

Only one run is in flight at a time. Items sent while it is busy are queued as a batch
behind it and listed in the same progress window.

## Developing against a live Zotero

Point Zotero at your working copy instead of installing the `.xpi`:

```bash
echo -n "/absolute/path/to/zotero-openalex-pdf" \
  > "<zotero profile>/extensions/openalex-pdf@littview.com"
```

Restart Zotero, then **enable the plugin in Tools → Plugins**. Zotero ships with
`extensions.autoDisableScopes = 15`, so a plugin dropped into the profile arrives
disabled. Setting that pref to `0` in a development profile skips the step.

To test against a throwaway library instead of your own, run a second Zotero on a
scratch profile and data directory:

```bash
mkdir -p /tmp/zdev/profile/extensions /tmp/zdev/data
cp build/zotero-openalex-pdf-*.xpi "/tmp/zdev/profile/extensions/openalex-pdf@littview.com.xpi"
cat > /tmp/zdev/profile/prefs.js <<'PREFS'
user_pref("extensions.autoDisableScopes", 0);
user_pref("extensions.zotero.debug.log", true);
user_pref("app.update.disabledForTesting", true);
user_pref("app.update.auto", false);
user_pref("extensions.zotero.httpServer.port", 23129);
PREFS

MOZ_NO_REMOTE=1 /Applications/Zotero.app/Contents/MacOS/zotero \
  -profile /tmp/zdev/profile -datadir /tmp/zdev/data -ZoteroDebugText
```

The two `app.update` lines are there to keep the second instance from updating itself
in the middle of a test: copies of Zotero 7, 8 and 9 run with them have stayed on their
version, and one run without them replaced itself with the latest release. Pointing
`app.update.url` somewhere dead is not enough. To test a particular version, run a
separate copy of Zotero rather than the one in `/Applications`: launching the installed
app, even on a scratch profile, applies any update it has already downloaded. The port
change avoids a clash with the connector server of a Zotero that's already running.

Any helper plugin you install in that profile needs an `https` `update_url` in its
manifest. With an `http` one, the add-on manager quietly marks it `appDisabled`.

**Help → Debug Output Logging** shows the plugin's messages, all prefixed with
`[OpenAlex PDF Finder]`.

### Scripting it

The plugin publishes itself as `Zotero.OpenAlexPDF`, so it can be driven from
**Tools → Developer → Run JavaScript**:

```javascript
await Zotero.OpenAlexPDF.Finder.run(ZoteroPane.getSelectedItems());
```

`run()` resolves with one record per item once those items are done. Pass
`{ dialog: false }` as the third argument to run without the progress window:

```javascript
let records = await Zotero.OpenAlexPDF.Finder.run(ZoteroPane.getSelectedItems(), null, { dialog: false });
records.filter(record => record.outcome !== 'attached');
```

## Updates in a running Zotero

Zotero installs a new version of the plugin without restarting, and two things do not
refresh by themselves when it does. Both are handled in `ZoteroOpenAlex.init()` and are
worth keeping in mind when adding a setting or a string:

- **Defaults of new settings.** Zotero 7 reads `prefs.js` at install, not on an in-place
  update, so a setting added in the new version is undefined until the next restart.
  `init()` supplies the default for any setting added after 0.4.
- **Strings in open windows.** A main window keeps the `.ftl` it loaded from the previous
  version, so a menu entry added in the new version had no label on Zotero 8. The link
  to the `.ftl` is removed and re-inserted at startup.

## Zotero 11

Three things in the code are there for [Zotero 11](https://www.zotero.org/support/dev/zotero_11_for_developers):
the settings pane has no inline `oncommand` handlers (`preferences.js` attaches them
when the pane loads), menu commands find their window through `documentGlobal` before
`ownerGlobal`, and `bootstrap.js` loads the scripts with `allowUnsafeURL`.

## Translations

Copy `locale/en-US/openalex-pdf.ftl` to `locale/<your-locale>/openalex-pdf.ftl`,
translate the values (not the IDs), and open a pull request.

## Releasing

1. Bump `version` in both `manifest.json` and `package.json` (`npm run lint` checks
   they match).
2. Commit, then push an annotated tag at the head of `main`:
   ```bash
   git tag -a v0.3.1 -m 0.3.1 && git push --follow-tags
   ```
3. The **Release** workflow builds the `.xpi`, publishes a GitHub release with both
   `zotero-openalex-pdf-<version>.xpi` and a stable-name `zotero-openalex-pdf.xpi` (what
   the README's download link points at), and commits a fresh `update.json` to `main`.
   Pull afterwards.

### When a new Zotero major version comes out

`strict_max_version` in `manifest.json` names the newest Zotero the plugin has been
tested on (`11.*`). It used to be `*`, but Zotero has said it will disable plugins that
declare `*` or a version that isn't out for testing yet. So when the next major version
reaches beta: test the plugin on it, including an update from the published version in
a running Zotero, then raise the value. If nothing in the code had to change, raising
it in `update.json` on `main` is enough; Zotero picks that up without a new release.
