# Landing page

- **Status:** Proposed. Not built. The design is [`landing-page-mockup-combined.html`](./landing-page-mockup-combined.html): one page with a switch in the top bar (a person icon and a `</>` icon; on means the developer view) (open it in a browser; the "Preview" bar switches visitor states, and `?for=developers` opens the developer view). It combines two single-audience mockups that are kept for reference: [`landing-page-mockup.html`](./landing-page-mockup.html) (users) and [`landing-page-mockup-technical.html`](./landing-page-mockup-technical.html) (developers: architecture, data format, safety guarantees).
- **Owner:** Anindya Dutta
- **Last updated:** 2026-12-02

![Landing page design, users view](./landing-page-mockup.png)

Developers view:

![Landing page design, developers view](./landing-page-mockup-technical.png)

## Request

Today `anindya.dev/worth` does one of two things: it asks for a data folder when none is connected, or it opens the app. Replace the first case with a marketing page in the spirit of [monarch.com](https://www.monarch.com/). Where Monarch has "Sign up" and "Sign in", worth has one **Get Started** button that asks for the folder, then opens the app. A visitor who already has a folder goes straight to the dashboard and never sees the landing page.

## Decisions made while writing this (override any of them)

1. **"Asks for the folder link" means the browser's folder picker.** A web page cannot take a folder path or URL and open it; it needs the picker (`showDirectoryPicker`) and a user click. Get Started opens a short dialog that explains what to choose, and its **Choose folder** button opens the native picker.
2. **No new route.** The landing page replaces the folder-picker screen in the same place (`VaultGate`). Home stays at `/#/`, and the page shown depends on folder state, not the URL. A deep link such as `/#/budget` still works: after the folder is connected the user lands on the page they asked for. Decided: no `/app` prefix and no separate `/welcome` page, because people who already have a folder are bought into the app and do not need to see the landing page again.
3. **Three kinds of visitor, three outcomes.**

   | Visitor | What they see |
   | --- | --- |
   | New (no folder ever linked) | The landing page. Get Started opens the folder dialog. |
   | Returning, folder access as-is | Nothing in between. Straight to Home, or the route in the URL. |
   | Returning, folder access gone (the browser remembers the folder but needs the user to allow it again, or the folder moved) | Not the landing page. A small **Reconnect "<folder>"** card with **Reconnect folder** and **Choose a different folder**. |

   Re-granting access needs a click, so the app cannot do it silently. Chrome's "Allow on every visit" option makes this third case rare.
4. **Demo mode stays**, as a secondary button ("Explore with demo data"). It is the only way to look inside the app without making a folder, and it is already built.
5. **Chrome and Edge on desktop only**, as today. The page is still readable in other browsers; it replaces **Get Started** with a plain notice, and the demo keeps working.
6. **Honest about what worth is not.** No bank sync, no mobile app, no multi-person accounts. Monarch's pitch is connected accounts; worth's is owning your data. The copy leans into that and does not imitate Monarch's claims.
7. **No tracking on the landing page**, matching the no-analytics promise. Success is judged by hand and by GitHub stars and issues, not events.
8. **One page, two views.** A small switch in the top bar sits next to the theme toggle: a person icon on the left, `</>` on the right. Off (person) is the default **users** view and the story above. On (`</>`) is the **developers** view, which leads with the architecture, the on-disk format and the safety guarantees, for engineers and researchers who want to check the claims. Both views share the top bar, the Get Started dialog, the demo button, the FAQ pattern, the closing card and the footer. The choice is remembered on the device (`localStorage`) and can be set with a `?for=developers` link. It is not a route, so Decision 2 still holds. Search engines see the users view.
9. **Position on ownership, not on features.** worth is a personal finance app that keeps your data as plain files on your own computer. It is not pitched as a cheaper Monarch, YNAB or Copilot Money. The page names the trade-off early: no bank sync (you enter balances and import CSVs), no phone app. That filters out people who would leave, and it makes the privacy claims easier to believe. A "Who it's for" section lists who it suits and who it does not.
10. **The developer view is proof, so it is linked from the users view.** The switch alone is an icon, which is easy to miss. The users view points to the developer view in three places, each landing on the matching section: the end of "Who it's for" ("Want to check the claims?"), the end of "Your data" ("See the file format in detail"), and the footer ("For developers"). The developer view links back to the plain-language version from its closing card and its footer. The switch stays icon-only and slim. Revisit after launch: if few visitors use the developer view, add a text label to the switch.
11. **Each topic has one home; everything else links to it.** The landing page, the README, the GitHub wiki and the in-app User Guide had started to repeat each other (the same browser, bank, data-location and two-computer answers appeared in three places, and setup steps in four). Ownership is now:

    | Topic | Owner | Everyone else |
    | --- | --- | --- |
    | Pitch, positioning, trade-offs | Landing page | README opens with one line and a link |
    | Setup, how-tos, feature reference, privacy, FAQ | [GitHub wiki](https://github.com/dutta14/worth/wiki) | Link to it |
    | File format and safety net | [`data-format.md`](./data-format.md), [`data-safety-net.md`](./data-safety-net.md) | The wiki and the developer view summarize and link |
    | README | Short summary, link to the app, link to the wiki | No steps, no FAQ |
    | In-app User Guide | Removed ([#340](https://github.com/dutta14/worth/issues/340)) | Settings, About links to the wiki; global search opens the wiki |

    The landing FAQ keeps one- or two-sentence answers that sell and reassure, each ending with a link to the matching wiki page. It is not a second copy of the wiki FAQ. The Home setup checklist (`WelcomeGuide`, `SetupProgress`) is onboarding and stays.

## Page summary

- **Purpose:** Explain what worth is and why it is different, then get a new visitor into the app with a folder connected.
- **Primary user:** Someone who keeps their finances in a spreadsheet or is wary of handing a bank login to an app, on a desktop in Chrome or Edge.
- **When they use it:** First visit (from a link, a search, or the GitHub README), or any visit where no folder is connected.
- **Success looks like:** The visitor understands in about seven seconds that their data stays on their disk, clicks Get Started, picks a folder and sees an empty dashboard. They know what to do next.

## What this page includes

| Area | One-line purpose |
| --- | --- |
| Top bar | Brand, section links, theme toggle and the single primary action |
| Hero | Headline, one-sentence promise, primary and secondary buttons, product screenshot |
| Trust strip | Four short promises: your folder, no account, nothing leaves your device, backed up for you |
| Who it's for | A good fit and probably not for you, side by side, with a link to the developer view |
| Feature rows | Net worth, goals and FIRE, budget and import, taxes, each with a screenshot |
| Small feature cards | Search, themes, keyboard and screen reader support |
| How it works | Three steps from choosing a folder to the monthly routine |
| Your data | The data-ownership argument and a picture of the folder |
| FAQ | Browsers, bank connection, where data lives, moving the folder, two computers, price |
| Closing call to action | One more Get Started |
| Footer | GitHub, documentation, privacy, issues, license |
| Get Started dialog | Explains the folder choice and opens the native picker |

## Core user workflows

### Get started as a new visitor

- **Start:** Opens the site with no remembered folder.
- **User intent:** See what worth is, then begin.
- **Steps:**
  1. Reads the hero and scrolls, or clicks **Get Started** at once.
  2. The **Choose your data folder** dialog opens, with focus on **Choose folder**.
  3. Clicks **Choose folder**. The browser's folder picker opens.
  4. Picks a folder and allows editing files when the browser asks.
  5. The dialog closes and the app opens on Home with an empty state.
- **End state:** A folder is connected and remembered. The landing page no longer shows on later visits.
- **Notes:** The picker must start from the button click. Nothing is written to the folder until the user saves something.

### Return with a remembered folder

- **Start:** Opens the site with a folder remembered by the browser.
- **User intent:** Get to their dashboard.
- **Steps:** (a) The app restores the folder silently and opens Home (or the route in the URL). No landing page, no extra click. (b) Only if the browser needs a click to re-grant access: a small **Reconnect "<folder>"** card shows; **Reconnect folder** asks the browser for access and opens Home.
- **End state:** Home, on the route in the URL.
- **Notes:** While the app checks for a remembered folder, show a plain loading screen (not the landing page) so returning users never see a flash of marketing. If access is refused, the card stays with the permission-denied message and offers **Choose a different folder**, which opens the Get Started dialog.

### Try the demo

- **Start:** **Explore with demo data** in the hero, the closing section or the dialog.
- **Steps:** Click. Demo data is seeded in memory and the app opens.
- **End state:** The app shows sample data, labelled as demo. Nothing is saved to disk. Exiting the demo returns to the landing page.

### Visit in an unsupported browser

- **Start:** Opens the site in Firefox, Safari, or a phone browser.
- **End state:** The page reads normally. **Get Started** and the nav button are hidden and replaced by the notice "worth needs Chrome or Edge on a desktop"; **Explore with demo data** stays and opens the demo.
- **Notes:** The demo uses an in-memory store and needs nothing from the folder picker, so it works in any browser. Decided: keep it available everywhere, so Firefox, Safari and phone visitors can try the app.

## Feature specs

### Top bar

- **What it is:** A sticky bar with the worth mark and name, section links, a link to GitHub, the audience switch, a light and dark toggle, and the primary button. The section links follow the view: Features, How it works, Privacy and FAQ for users; Architecture, Data format, Guarantees, Build and FAQ for developers.
- **Audience switch:** A 68 px pill with a person icon and a `</>` icon, using the `switch` role (`aria-checked` is true in the developer view) and the label "Developer view". It works with Space and Enter. Switching changes the page title and scrolls to the top. Only the selected view is in the page for assistive technology.
- **Why it exists:** Navigation on a long page, and a primary action that is always one click away.
- **Who sees it:** Everyone on the landing page.
- **Data shown:** Static text. The primary button always reads **Get Started**, because visitors with a linked folder never reach this page.
- **Actions available:** Jump to a section (smooth scroll, instant with reduced motion), toggle theme, open GitHub, start.
- **Default state:** Transparent over the page background. A one-pixel bottom border appears after scrolling.
- **Other states:** On screens narrower than 768 px only the brand, theme toggle and primary button remain. Unsupported browser: the primary button is hidden.
- **Rules:** Exactly one filled primary button on the bar. There is no sign-in link, because there are no accounts. Every link that leaves the site (GitHub, the wiki, the format spec) opens in a new tab with `rel="noopener"`, so the visitor keeps their place on the page.
- **Edge cases:** Theme choice is stored the same way the app stores it, so the choice carries into the app.

### Hero

- **What it is:** A pill ("No account. No server. No subscription."), the headline **Your money, on your own disk.**, one sentence that names the category ("A personal finance app that keeps everything as plain files in a folder you choose..."), two buttons, a line of fine print that states the trade-off (no bank sync, Chrome or Edge on desktop) and a framed dashboard screenshot.
- **Why it exists:** Answers "what is this and why should I care" before the first scroll.
- **Who sees it:** Everyone on the landing page.
- **Data shown:** Static copy; the screenshot is `docs/screenshots/home-light.png` or `home-dark.png`, matching the theme.
- **Actions available:** **Get Started**, **Explore with demo data**.
- **Default state:** As in the mockup.
- **Other states:** Unsupported (**Get Started** becomes a warm notice; the demo button stays), dark.
- **Rules:** The screenshot has a text alternative describing the dashboard.
- **Edge cases:** If the screenshot is slow, the layout does not jump: the image has width and height.

### Trust strip

- **What it is:** Four cards. Your folder. No account. Nothing leaves your device. Backed up for you.
- **Why it exists:** The four reasons to trust it, readable in three seconds.
- **Rules:** Every claim must be true of the shipped app (see "Claims to verify").

### Who it's for

- **What it is:** Two cards under the trust strip. **A good fit if you:** want your finances in files you can open, copy and keep; do not want to hand a bank login to a third party; are fine entering balances monthly and importing CSVs; use a desktop in Chrome or Edge. **Probably not for you if you:** expect accounts to sync from a bank; want a phone app; would rather someone else host and back up your data. A link below, "Want to check the claims? See how the files and code work", switches to the developer view and lands on the data format section.
- **Why it exists:** It states the trade-off honestly (Decision 9) so the right people stay and the wrong people leave early.
- **Rules:** Every item must stay true to the shipped app. If bank sync or a mobile app ever ships, update the second card.

### Feature rows

- **What it is:** Four alternating text and screenshot rows (net worth, goals and FIRE, budget and import, taxes) followed by three small cards.
- **Why it exists:** Shows the product, with specifics, in the order a new user would use it.
- **Data shown:** A heading, a short paragraph, three bullets and a screenshot per row. Screenshots come from `docs/screenshots/` and are generated by `scripts/capture-screenshots.ts`, so they stay current.
- **Rules:** Lazy-load every screenshot below the hero. Each has a meaningful alternative text.
- **Edge cases:** Every feature screenshot has a light and a dark variant (`<name>.png` and `<name>-dark.png`, both generated by `scripts/capture-screenshots.ts`); the page swaps them with the theme.

### How it works

- **What it is:** Three numbered steps: choose a folder, add this month's balances, come back monthly.
- **Why it exists:** Shows how small the commitment is and sets up the monthly routine.
- **Actions available:** A Get Started button under the steps.

### Your data

- **What it is:** A dark band with four points, a tree of the folder (`worth.json`, `profile.json`, `balances/2026.csv`, `_backups/`) and a link, "See the file format in detail", that opens the developer view at the data format section.
- **Why it exists:** This is the main difference from other finance apps, so it gets its own section.
- **Rules:** The tree must match [`data-format.md`](./data-format.md). The text must not claim more than the safety net does ([`data-safety-net.md`](./data-safety-net.md)): copies before overwriting, and refusing to overwrite a file it cannot read. It does not protect against losing the whole disk.

### FAQ

- **What it is:** Six native `details` elements: browsers, bank connection, where data is stored, moving or losing the folder, two computers, price.
- **Why it exists:** Answers the questions that stop a careful person from starting.
- **Actions available:** Expand or collapse with the mouse, Enter or Space.
- **Default state:** All collapsed.
- **Rules:** Answers stay within what is true today. "Two computers" is true only through a synced folder, and says so. Answers are one or two sentences and end with a link (new tab) to the matching wiki page, because the wiki owns the full answer (Decision 11).

### Get Started dialog

- **What it is:** A modal titled **Choose your data folder**, with a folder icon, a two-line explanation, two short instructions (pick an empty or previous folder; allow editing files), the **Choose folder** button and a text button, **Explore with demo data instead**.
- **Why it exists:** The browser's picker gives no context. The dialog says what to pick and what the permission prompt means, which is where new users are most likely to hesitate.
- **Who sees it:** Anyone who clicks Get Started.
- **Actions available:** Choose folder, demo, close (the X button, Escape, or a click on the backdrop).
- **Default state:** Opens with focus on **Choose folder**. Focus returns to the button that opened it when it closes.
- **Other states:** *Waiting*: the button reads "Waiting for folder…" and is disabled. *Cancelled*: "No folder selected. Choose a folder to continue." *Denied*: "Permission denied. Grant read & write access to use this folder." *Other failure*: "Could not open that folder. Try another one." Errors use `role="alert"`. These strings are the ones `FolderPicker` shows today.
- **Rules:** It reuses the logic of `FolderPicker` (`pickFolder`, the three error messages); the existing component becomes this dialog's body rather than a second implementation.
- **Edge cases:** Closing the dialog while the picker is open does nothing to the picker. A folder that already holds worth data opens it as it is, with no wizard.
- **Related workflows:** Get started as a new visitor.

## Page-level states

- **First-time:** The full page, **Get Started** everywhere.
- **Returning, folder access as-is:** No landing page. Home opens directly.
- **Returning, folder access gone:** Not the landing page. A small card: "Reconnect “<folder>”", the line "Your browser needs your OK to open this folder again. Nothing is uploaded; worth reads and writes files on your disk only.", a **Reconnect folder** button and a **Choose a different folder** link (cut the folder name with an ellipsis after 24 characters).
- **Checking:** A neutral loading screen on the page background with the worth mark, shown only while the remembered folder is being looked up (normally well under a second).
- **Unsupported browser:** The full page with a notice in place of **Get Started**; the demo button stays.
- **Error / blocked:** Permission refused or the folder cannot be opened: inline error in the dialog (above). A remembered folder that has been deleted or moved: the page shows as for a first-time visitor, and the remembered handle is cleared on the next successful pick.
- **Demo mode on:** No landing page. The app opens as it does today.

## Responsive and accessibility

- **Breakpoints:** 992 px (features stack, cards go to two columns), 768 px (nav links hide), 480 px (everything one column, buttons full width). Mobile browsers cannot open a folder, so they get the unsupported notice and the demo.
- **Type and spacing:** Inter, the same as the app. Headline scales fluidly from 38 px to 64 px with tight tracking; body 16–17 px; sections 88 px apart on desktop, 60 px on mobile. Line length stays under 60 characters.
- **Colour:** The structure follows the token set in `colorThemes.css` (accent, surface, border, text), with a deliberately muted palette on this page: a softer blue accent (`#3b6bd1` light, `#7b9de0` dark), slate instead of near-black for the dark band and dark theme (`#2a3140` band in light, `#1c1f26` background in dark), and a gentle blue gradient on the closing card. Exact values are in the mockup's `:root`. Text meets 4.5:1 in both themes.
- **Motion:** Smooth scrolling and the FAQ chevron only; both are off under `prefers-reduced-motion`.
- **Keyboard and screen readers:** A skip link; one `h1`; ordered headings; landmarks (`header`, `main`, `footer`, labelled `nav`s); real buttons and links; visible focus rings; touch targets of at least 44 px; the dialog is a native `dialog` (focus trap, Escape, backdrop) with `aria-labelledby`.
- **Dark mode:** Follows the system theme until the user toggles it.

## Page content

Final copy lives in the mockup. The key lines:

- **Headline:** Your money, on your own disk.
- **Supporting line:** Net worth, goals, budget and taxes in one calm place. worth runs in your browser and keeps everything as plain files in a folder you choose.
- **Primary button:** Get Started. **Secondary:** Explore with demo data.
- **Fine print:** Free and open source. Works in Chrome and Edge on desktop.
- **Page title:** worth: your money, on your own disk. **Description:** A personal finance app that runs in your browser and keeps your data as plain files in a folder you choose. No account, no server, no analytics.

## Data and decisions

- **User inputs captured:** Only the folder choice, through the browser. Nothing is typed into the page.
- **Derived values shown:** The remembered folder's name on the Reconnect card.
- **Saved choices:** The theme (already stored), the remembered folder (already stored in IndexedDB), the demo flag (already stored).
- **Cross-page impact:** `VaultGate` shows the landing page where it shows `FolderPicker` today. After a folder is connected the app is unchanged. `index.html` gets a new title, description and social tags; its title is currently "Finance Tracking".

## Implementation notes

- `VaultContext` today has `isReady` only, so "no folder yet" and "still looking" are indistinguishable. Add `status: 'restoring' | 'needs-access' | 'none' | 'ready'` and `rememberedFolderName`. `restoreVaultRoot()` currently asks for permission with no click, which Chrome refuses on some loads; split it into a silent check and a click-driven `reconnect()` so `needs-access` can exist.
- `VaultGate` renders `Landing` for `none`, a Reconnect card for `needs-access`, a loading screen for `restoring`, and the app for `ready`.
- New code goes in `src/pages/landing/` (page and sections), `src/styles/Landing.css` (one file, `landing-` class prefix, tokens only), with `FolderPicker` reduced to the dialog body.
- Screenshots are served from the bundle (CSP allows `img-src 'self'`). Compress and size them (the 2880 px originals are about 200-350 KB each, light and dark) so the landing page stays light. Dark variants already exist for every screen.
- The page makes no network request that carries user data. No new third-party script or font.
- The wiki Home, Getting Started and README "Open the app" steps change from "choose a folder" to "click Get Started". Per Decision 11 the README stays a short summary with links, and the wiki is the single place for setup and how-to steps. Removing the in-app User Guide is tracked in [#340](https://github.com/dutta14/worth/issues/340), with its own [mockup](./remove-user-guide-mockup.html); the landing page does not depend on it.
- Tests: unit tests for the status transitions and for each landing state; an e2e for first visit, returning visit with a seeded folder (no landing page, deep link kept), unsupported browser, and the dialog's three error messages. Existing e2e specs seed a vault before load, so they must not see the landing page.

## Implementation decisions

These cover how the mockups become code. Override any of them.

1. **React components in the app, not static HTML.** The landing page is part of the React app and renders from `VaultGate` (Decision 2). The three `landing-page-mockup*.html` files stay in `docs/specs/` as design references and are never shipped. A static page outside the app would have to duplicate the folder picker, `VaultContext` and the theme setting.
2. **Use the app's CSS tokens where they exist.** The mockup hardcodes its palette so it can stand alone. In the app, surface, border, text and radius come from `src/styles/colorThemes.css`. The deliberately muted accent and the slate band (see Colour under Responsive and accessibility) are not app tokens, so define them as custom properties scoped to `.landing` in `Landing.css`, with the values from the mockup's `:root`. Do not change app-wide tokens for the landing page.
3. **Audience is a small hook.** `useAudience()` returns `[audience, setAudience]`. It stores the choice in the existing `preferenceStore` as a typed key (not raw `localStorage`, which the layering rules reserve for the platform layer) and reads `?for=developers` once on load. The app uses `HashRouter`, so `?for=` sits before the `#`: write it with `history.replaceState` and keep the existing hash intact. Do not put the audience in the router.
4. **Lazy-load the developer view.** The users view is the default and loads with the page. The developer view is a `React.lazy` chunk, loaded on first switch or when `?for=developers` is present, the way `App.tsx` already lazy-loads routes. Screenshots below the hero use `loading="lazy"`.
5. **Split by section, not by audience.** One component per section under `src/pages/landing/` (`Hero`, `TrustStrip`, `WhoItsFor`, `Features`, `HowItWorks`, `YourData`, `Faq`, `FinalCta`, plus the developer sections). Shared pieces (top bar, `YourData` band, FAQ, closing card, footer) are one component each, parameterized by content, so the two views cannot drift apart.
6. **Content lives in one data file.** Copy, FAQ entries and fit lists go in `src/pages/landing/content.ts`, not inline in JSX. That makes the "Claims to verify" review a single file.
7. **Cross-links are anchors that switch the view.** A link such as "See the file format in detail" is a real `<a href="#format">` that calls `setAudience('developers')` and then scrolls to the section. It keeps working with the keyboard, and a click with a modifier key (open in new tab) is left alone.
8. **Preview bar and visitor-state switcher are mockup-only.** The app derives the state from `VaultContext.status`. Do not port the preview bar.
9. **Ship in two steps.** Step one: the `VaultContext` status change and the Reconnect card, with the current folder-picker screen unchanged (no visible change for new visitors). Step two: the landing page, behind the existing feature-flag mechanism until it is checked in a real browser, then the flag is removed. This keeps the risky change (the returning-user path) separate from the marketing page.
10. **Mockup images.** `docs/specs/landing-page-mockup.png` and `-technical.png` are previews of the single-audience mockups. They are for review and may be deleted once the page ships.

## Acceptance criteria

1. With no remembered folder, `/#/` shows the landing page. The app shell is not mounted.
2. With a folder the browser reconnects silently, no landing page appears, and the URL's route is shown.
3. While the remembered folder is being checked, the landing page is not shown.
4. With a remembered folder that needs a click, the landing page does not show. A Reconnect card names the folder, and **Reconnect folder** opens Home.
5. **Get Started** opens the dialog with focus on **Choose folder**; Escape and the X close it and return focus to the opener.
6. **Choose folder** opens the native picker. After a folder is chosen the app opens, and a reload goes straight to the dashboard.
7. Cancelling, denying permission and a failed open each show the existing message in the dialog and leave it open.
8. **Explore with demo data** opens the app in demo mode with nothing written to disk, and exiting demo returns to the landing page.
9. In a browser without `showDirectoryPicker`, no Get Started button is shown, the notice is, and **Explore with demo data** still works.
10. There is no sign-in, sign-up or account language anywhere on the page.
11. The page makes no requests beyond the page itself, the web font and the existing flag lookup, and sends no analytics.
12. Light and dark both meet 4.5:1 text contrast, keyboard use reaches every control in a sensible order, and there is no horizontal scroll from 360 px up.
13. Every claim in "Claims to verify" is true on the day it ships.
14. The audience switch defaults to the users view, switches views without a reload, works with Space and Enter, and is remembered on a reload. `?for=developers` opens the developer view.
15. Every developer-view claim (layer count, format version, test count, backup count, the CSP) is true on the day it ships. Re-count the test files and re-read `docs/specs/data-format.md` first.
16. The hero names the category and states "no bank sync" above the first scroll. The "Who it's for" section is present in the users view.
17. The users view links to the developer view from "Who it's for", "Your data" and the footer, each landing on the developer section named in Decision 10. The developer view links back from its closing card and footer.
18. Each FAQ answer is at most two sentences and links to its wiki page in a new tab with `rel="noopener"`. No setup steps are repeated on the page beyond the three-step "How it works" summary, and the README holds no steps or FAQ.

## Out of scope

- Pricing, testimonials, a blog, a changelog, a newsletter signup.
- Accounts of any kind, and any server.
- Bank connections or any other integration.
- A mobile or other-browser version of the app.
- Prerendering for search engines (see open question 2).
- Analytics, A/B tests, cookie banners (nothing to consent to).
- Changing the dashboard, onboarding after the folder is connected, or the folder format.
- Moving the app under `/app` or adding a `/welcome` route (decided against; see decision 2).

## Claims to verify before shipping

| Claim | Where it is checked |
| --- | --- |
| No account, no server, no analytics | [Privacy and Data](https://github.com/dutta14/worth/wiki/Privacy-and-Data) |
| Only outside requests are the page, a web font and a public flag file | `vite.config.js` CSP; the wiki Architecture page |
| Copies before overwriting; refuses to overwrite an unreadable file | `data-safety-net.md` |
| Works with a synced folder; warns about outside changes | `data-safety-net.md`, "Checking for outside changes" |
| Guided monthly check-in; annual review with CSV download | `monthly-check-in.md`, `annual-review.md` |
| Import with column mapping and duplicate protection | `import-wizard.md` |
| Search with Cmd or Ctrl+K | `search/`, wiki Search and Shortcuts |

## Open questions

1. **Name and mark.** No logo on this page. The top bar and the Reconnect card show the plain "worth" wordmark only (a mark next to it reads as "$worth"). The tab keeps its `$` favicon.
2. **Search visibility.** A single-page app with a hash router is thin for search engines. Meta tags and a `noscript` summary in `index.html` are cheap and in scope; real prerendering is not.
3. **Copy sign-off.** The headline, the FAQ answers and the "Claims to verify" list need your review before build.
