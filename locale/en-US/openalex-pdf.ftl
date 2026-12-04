## Menus

openalex-pdf-menuitem =
    .label = Find PDF via OpenAlex

openalex-pdf-menuitem-tools =
    .label = Find PDFs via OpenAlex

openalex-pdf-menuitem-export =
    .label = Export OpenAlex Retrieval Log…

## Progress window

openalex-pdf-progress-title = Find PDF via OpenAlex
openalex-pdf-progress-column-item = Item
openalex-pdf-progress-column-status = Status

openalex-pdf-no-eligible-items = No eligible items selected
openalex-pdf-already-queued = Those items are already in the current run
openalex-pdf-status-looking-up = Looking up works on OpenAlex…
openalex-pdf-status-processing = Processing { $current } of { $total }…
openalex-pdf-status-cancelled = Cancelled
openalex-pdf-status-done = Attached { $attached } · No PDF found { $missing } · Errors { $failed }

## Per-item results

openalex-pdf-result-no-work = Not found on OpenAlex
openalex-pdf-result-year-mismatch = Possible match rejected — the years disagree
openalex-pdf-result-downloading = Looking for a PDF…
openalex-pdf-result-downloading-hosted = Downloading from OpenAlex…
openalex-pdf-result-attached-hosted = PDF attached (OpenAlex full text)
openalex-pdf-result-attached-link = PDF attached
openalex-pdf-result-no-fulltext = No full text available
openalex-pdf-result-not-downloaded = No PDF could be downloaded
openalex-pdf-result-has-pdf = Skipped — it has a PDF now
openalex-pdf-result-deleted = Skipped — the item was deleted

## Outcomes, as named in the retrieval log

openalex-pdf-outcome-attached = PDF attached
openalex-pdf-outcome-not-found = No match on OpenAlex
openalex-pdf-outcome-no-open-copy = No open-access copy
openalex-pdf-outcome-download-failed = Download failed
openalex-pdf-outcome-error = Not checked because of an error — run it again

## Retrieval log export

openalex-pdf-log-title = OpenAlex Retrieval Log
openalex-pdf-log-empty = Nothing to export yet: the plugin has not looked for a PDF for any item in this list. Select the items and choose “Find PDF via OpenAlex” first.
openalex-pdf-log-saved = Saved { $rows ->
        [one] 1 item
       *[other] { $rows } items
    } to { $file }.
openalex-pdf-log-methods-intro = For your methods section:
openalex-pdf-log-methods = Full texts for { $sought ->
        [one] 1 report
       *[other] { $sought } reports
    } were sought automatically with OpenAlex PDF Finder { $version } for Zotero on { $first }; { $attached } ({ $percent }%) were retrieved.
openalex-pdf-log-methods-range = Full texts for { $sought ->
        [one] 1 report
       *[other] { $sought } reports
    } were sought automatically with OpenAlex PDF Finder { $version } for Zotero between { $first } and { $last }; { $attached } ({ $percent }%) were retrieved.
openalex-pdf-log-copy-sentence = Copy Sentence
openalex-pdf-log-show-file = Show File
openalex-pdf-log-close = Close

## Errors

openalex-pdf-error-auth = OpenAlex rejected the API key. Check it in the plugin preferences.
openalex-pdf-error-rate-limit = OpenAlex rate limit reached. Try again later or add an API key.
openalex-pdf-error-offline = No internet connection
openalex-pdf-error-europepmc-throttled = Europe PMC is limiting downloads. Run again in a few minutes.
openalex-pdf-error-unexpected = Unexpected error — see the Zotero debug output for details

## Preferences

openalex-pdf-prefs-title = OpenAlex PDF

openalex-pdf-prefs-account-header = OpenAlex Account
openalex-pdf-prefs-apikey-label = API key:
openalex-pdf-prefs-apikey-description = Optional. Without a key, the plugin draws on a small free daily allowance that OpenAlex shares between everyone on your network: plenty for items with a DOI or PMID, but only about 100 title lookups a day. A free key gives you an allowance of your own, ten times larger, and unlocks OpenAlex-hosted PDFs. Stored in your Zotero profile, not in your library.
openalex-pdf-prefs-apikey-get =
    .label = Get a Key…
openalex-pdf-prefs-apikey-test =
    .label = Test Key
openalex-pdf-prefs-apikey-testing = Checking…
openalex-pdf-prefs-apikey-valid = Key works — { $remaining } of today’s { $budget } left
openalex-pdf-prefs-apikey-valid-remaining = Key works — { $remaining } left today
openalex-pdf-prefs-apikey-valid-nocredits = Key works
openalex-pdf-prefs-apikey-invalid = Key rejected by OpenAlex
openalex-pdf-prefs-apikey-error = Could not reach OpenAlex
openalex-pdf-prefs-apikey-empty = Enter a key first

openalex-pdf-prefs-sources-header = Where to Get PDFs
openalex-pdf-prefs-hosted =
    .label = Download PDFs hosted by OpenAlex
openalex-pdf-prefs-hosted-description = OpenAlex hosts full text for more than 70 million open-access works, as a fallback for items whose publisher links fail. Used only when you have entered an API key; a free key covers about 100 of these a day. PDFs fetched from publishers and repositories never count against it.
openalex-pdf-prefs-prefer-hosted =
    .label = Try the OpenAlex copy before publisher and repository links
openalex-pdf-prefs-prefer-hosted-description = Off by default, so publisher and repository links are tried first and your daily allowance is left for the items that need it.

openalex-pdf-prefs-matching-header = Matching
openalex-pdf-prefs-title-search =
    .label = Look up items without a DOI or PMID by title
openalex-pdf-prefs-title-search-description = A title match is accepted only when the titles are identical apart from punctuation and the publication years are no more than one year apart.
openalex-pdf-prefs-skip =
    .label = Skip items that already have a PDF
openalex-pdf-prefs-extra =
    .label = Record the matched OpenAlex work ID in the Extra field

openalex-pdf-prefs-tracking-header = Keeping Track
openalex-pdf-prefs-tag =
    .label = Tag items that still have no PDF
openalex-pdf-prefs-tag-description = Adds one of three tags that say why: “No PDF: no match on OpenAlex”, “No PDF: no open-access copy” or “No PDF: download failed”. Click a tag to see what is left to find. It is removed once a PDF is attached. Tags sync, so in a group library everyone sees them.
openalex-pdf-prefs-log-description = The plugin also remembers what it found for each item. Tools → Export OpenAlex Retrieval Log saves that as a spreadsheet, with a sentence for your methods section.

openalex-pdf-prefs-about = Free and open source, by
openalex-pdf-prefs-about-link =
    .value = Littview, systematic review software
