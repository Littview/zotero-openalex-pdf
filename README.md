# OpenAlex PDF Finder for Zotero

**Select references in Zotero, right-click, and get their PDFs attached — free, no account needed.**

The plugin looks each reference up in [OpenAlex](https://openalex.org), the open catalog of
250+ million scholarly works, finds a legal open-access copy (publisher, PubMed Central,
Europe PMC, arXiv, institutional repositories), and attaches it to the item.

Made for literature reviews: you've just imported 300 references from a database search
and you need the PDFs behind them. When a PDF can't be had, the plugin tells you why,
tags the item so you can find it again, and keeps a log you can put in your review.

<p align="center">
  <a href="https://github.com/Littview/zotero-openalex-pdf/releases/latest/download/zotero-openalex-pdf.xpi"><b>⬇ Download the plugin (.xpi)</b></a>
  &nbsp;·&nbsp; Works with Zotero 7, 8, 9 and 10 &nbsp;·&nbsp; Free and open source
</p>

![The progress window after a run on nine references: seven PDFs attached, and a reason for each of the other two](docs/images/progress-window.png)

> **New in 0.5:** [tags that show which items still have no PDF, and why](#see-whats-still-missing),
> and a [retrieval log you can export for your methods section](#report-it-in-your-review).

---

## Install (1 minute)

1. **Download** [`zotero-openalex-pdf.xpi`](https://github.com/Littview/zotero-openalex-pdf/releases/latest/download/zotero-openalex-pdf.xpi).
   > Using **Firefox**? Right-click the link and choose **Save Link As…**. A plain click
   > makes Firefox try to install it as a Firefox add-on, which won't work.
2. In Zotero, open **Tools → Plugins**.
3. **Drag the `.xpi` file into that window.** (Or click the gear icon ⚙ → **Install
   Plugin From File…** and pick it.)

That's it. No restart, no account, no API key. You should see it in the list:

![Zotero's plugin manager with OpenAlex PDF Finder installed and enabled](docs/images/plugins-manager.png)

Zotero checks for new versions of the plugin automatically.

> **Upgraded Zotero and the menu item disappeared?** A new major version of Zotero
> switches off plugins that haven't been confirmed to work with it yet. Download the
> file above and install it the same way; it replaces the old version. The current
> release covers Zotero 7 to 10 and is ready for Zotero 11.

## Use it

1. Select one or many items in your library (**Cmd/Ctrl + A** selects the whole collection).
2. **Right-click → Find PDF via OpenAlex.**
   You can also use the menu bar: **Tools → Find PDFs via OpenAlex**.

   <img src="docs/images/right-click-menu.png" alt="Zotero's right-click menu with Find PDF via OpenAlex as the last item" width="300">

3. A window lists every item and what happened to it. You can keep working while it runs,
   and **Cancel** stops it after the current item.

   Thought of more items while it's running? Select them and run it again. They're added
   to the bottom of the same window and handled when their turn comes.

PDFs land in your library like any other attachment, under the item they belong to:

![Zotero library after a run: each open-access paper now has its PDF under it](docs/images/library-with-pdfs.png)

Items that already have a PDF are skipped, so it's safe to run it on the whole collection
again later.

### What the results mean

Every reference that ends up without a PDF comes with the reason:

![The progress window after a run on a harder set: four references without a PDF, each with its reason](docs/images/progress-window-reasons.png)

| Status | Meaning |
| --- | --- |
| **PDF attached** | Done. |
| **Not found on OpenAlex** | OpenAlex has no record matching the DOI, PMID or title. Common for conference abstracts, grey literature and very recent items. |
| **Possible match rejected — the years disagree** | A work with exactly this title exists, but in a different year. Check it by hand; the plugin won't guess. |
| **No full text available** | The work was found, but no open-access copy exists. It's probably paywalled. |
| **No PDF could be downloaded** | Open-access links exist, but they didn't return a PDF. Publisher sites sometimes block downloads. |
| **Europe PMC is limiting downloads** | The PDF is on Europe PMC, which only hands out a few at a time. Run the plugin again in a few minutes; items that already have a PDF are skipped. |

## See what's still missing

A review isn't finished when the easy PDFs are in. The rest still have to be chased:
through your library, by interlibrary loan, or with an email to the author. To make that
list for you, every item that ends a run without a PDF gets a tag saying why:

| Tag | What happened | What to try next |
| --- | --- | --- |
| `No PDF: no open-access copy` | OpenAlex knows the paper, but lists no free copy of it. | Your library's subscriptions, interlibrary loan, the author. |
| `No PDF: no match on OpenAlex` | Nothing matched the DOI, PMID or title, or the match was rejected because the years disagree. | Check the reference for typos. Conference abstracts and grey literature often aren't indexed at all. |
| `No PDF: download failed` | A free copy exists, but the site wouldn't hand it over. | Open the item's link in your browser, or run the plugin again later. |

After a run, the tags are in the tag pane, bottom left. The items without the red PDF
icon are the ones still to find:

![Zotero after a run: the tag pane at the bottom left lists the No PDF tags](docs/images/no-pdf-tags.png)

Click a tag and Zotero shows only the items it's on:

![The same library with one tag clicked: only the two papers that have no open-access copy are listed](docs/images/no-pdf-tags-filtered.png)

The tag goes away by itself: when a later run attaches the PDF, or the next time you run
the plugin on the item after adding a PDF yourself.

Tags sync like any other tag, so in a group library your co-reviewers see them too.
Rather not have them? Turn off **Tag items that still have no PDF** in the
[settings](#settings).

## Report it in your review

Journals ask how you obtained your full texts, and the PRISMA 2020 flow diagram has a
box for how many reports you sought and how many you couldn't retrieve. The plugin
remembers what it found for every item, so you don't have to reconstruct it afterwards.

1. Open the collection that holds your review.
2. Choose **Tools → Export OpenAlex Retrieval Log…** and save the file.

You get the counts, and a sentence you can paste into your methods section:

<img src="docs/images/retrieval-log-summary.png" alt="The summary shown after exporting: counts by outcome, and a sentence for the methods section with a Copy Sentence button" width="520">

The file is a spreadsheet (CSV) with one row per reference, ready to go in a
supplementary appendix:

| Title | Creator | Year | DOI | Outcome | Reason | Source | Version | Licence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| The PRISMA 2020 statement… | Page and McKenzie | 2021 | 10.1136/bmj.n71 | PDF attached | | BMJ | publishedVersion | cc-by |
| Opportunities and challenges for a sustainable energy future | Chu and Majumdar | 2012 | 10.1038/nature11475 | No open-access copy | No full text available | | | |
| Screening accuracy of an unpublished conference abstract | Doe | 2026 | | No match on OpenAlex | Not found on OpenAlex | | | |

It also records the PMID, whether OpenAlex flags the paper as retracted, what it was
matched by (DOI, PMID, PMCID, arXiv ID or title), the OpenAlex ID, the date, and a link
that opens the item in Zotero.

> **Counting for PRISMA.** These numbers are what was retrieved *automatically*. PRISMA's
> "reports not retrieved" is what is still missing after you have tried everything else,
> so it is normally smaller than the count here. Items that already had a PDF before the
> plugin first saw them aren't in the log.

The log is a small file in your Zotero data folder (`openalex-pdf/retrieval-log.json`).
For each item it keeps the outcome, where the PDF came from, and the date. It isn't
synced and isn't sent anywhere.

## Questions

**Is it really free? Do I need an OpenAlex API key?**
No key, no account, no cost. OpenAlex gives every network a small free allowance each
day, and items with a DOI or PMID barely touch it: a 1,000-reference review uses about
1% of it. PDFs come straight from publishers and repositories and don't count against
anything.

Two cases where a free key helps (see [Settings](#settings)):

- **Many items with no DOI or PMID.** Items with a DOI or PMID are looked up a hundred
  at a time, but each title needs a search of its own, and OpenAlex charges more for
  searches. The keyless allowance covers about 100 title lookups a day. A key raises
  that to about 1,000.
- **A shared network.** Without a key, the allowance is shared by everyone on your
  network (a campus, an office, a VPN), so someone else can use it up. A key gives you
  an allowance of your own, ten times larger.

A key also unlocks OpenAlex's own PDF copies as an extra fallback.

**Will it attach the wrong paper?**
It's built not to. DOI, PMID and arXiv matches are exact. A title-only match is accepted
only when the title is identical (ignoring punctuation and capitals) **and** the year is
within one year. Anything less is reported, never attached.

**How is this different from Zotero's built-in "Find Available PDF"?**
Zotero's built-in lookup relies mainly on the DOI. This plugin also finds papers by **PMID**, by
**arXiv ID**, and by **exact title** when there's no identifier at all, which is common
in exports from databases like Scopus, Web of Science or Ovid. It also searches every
copy OpenAlex knows about. Run both: Zotero's first, then this on whatever is still
missing.

**What about paywalled papers?**
It only uses copies that are legally free to read. As a last resort it tries the
publisher's page, which can work if you're on a campus network with IP-based access.

**What data leaves my computer?**
The DOIs, PMIDs, PMC IDs and titles of the items you select are sent to OpenAlex to look
them up. When a paper's free copy is in PubMed Central, its PMC ID is sent to Europe PMC
to fetch it. The PDFs themselves are downloaded from the publisher or repository that
hosts them, as if you had clicked the link. That's all: the plugin has no server of its
own and collects no statistics. The [retrieval log](#report-it-in-your-review) stays on
your computer.

## Settings

**Zotero → Settings → OpenAlex PDF** (on Windows/Linux: **Edit → Settings**). Every
setting is optional; the defaults are fine for most people.

![The OpenAlex PDF settings pane](docs/images/settings.png)

| Setting | What it does |
| --- | --- |
| **API key** | Free at [openalex.org/settings/api](https://openalex.org/settings/api). Gives you a daily allowance of your own, ten times the keyless one, and unlocks OpenAlex-hosted PDFs (70+ million works, about 100 downloads a day free) as a fallback when publisher links fail. **Test Key** checks it and shows what's left of today's allowance. |
| **Download PDFs hosted by OpenAlex** | Use those hosted copies when you have a key. |
| **Try the OpenAlex copy first** | Uses your hosted-PDF allowance before trying free links. Off by default. |
| **Look up items without a DOI or PMID by title** | The strict title match described above. |
| **Skip items that already have a PDF** | Turn off to add a second copy. |
| **Record the matched OpenAlex work ID in Extra** | Writes `OpenAlex: W1234567890` into the item's Extra field. |
| **Tag items that still have no PDF** | Adds the [`No PDF: …` tags](#see-whats-still-missing). On by default. |

## Troubleshooting

- **No "Find PDF via OpenAlex" in the right-click menu.** Open **Tools → Plugins**
  and check that the plugin is listed and switched on. If it says it's incompatible
  with your Zotero version, [download the latest version](https://github.com/Littview/zotero-openalex-pdf/releases/latest).
  The menu item is hidden when only standalone notes are selected.
- **"OpenAlex rate limit reached".** The day's free allowance is used up (it resets at
  midnight UTC). Without a key it's shared with everyone on your network, so this can
  happen even if you did very little. Wait, or add a free API key to get your own.
- **Items show "Not checked because of an error" in the log.** The run was interrupted
  (rate limit, no connection, Europe PMC busy) before it got to them. Run the plugin on
  them again. They aren't tagged and aren't counted until it has.
- **Something else.** Turn on **Help → Debug Output Logging**, run the plugin again,
  then **Help → Debug Output Logging → View Output**. Lines starting with
  `[OpenAlex PDF Finder]` are this plugin's. Please
  [open an issue](https://github.com/Littview/zotero-openalex-pdf/issues) with them.

## Requirements

Zotero 7 to 11 (tested on 7.0, 8.0, 9.0, 10.0 and the 11.0 beta), on macOS, Windows or
Linux.

## Credits

Metadata and full-text links come from [OpenAlex](https://openalex.org), run by the
non-profit [OurResearch](https://ourresearch.org). If OpenAlex saves you time, consider
supporting them.

Developers: see [CONTRIBUTING.md](CONTRIBUTING.md) to build from source or help out.
Licensed under [MIT](LICENSE).

---

Built by **[Littview](https://www.littview.com/?utm_source=github&utm_medium=readme&utm_campaign=zotero-openalex-pdf)**,
systematic review software with AI assistance for screening, extraction and reporting.
