/**
 * All landing page copy. Every claim here is listed in "Claims to verify" in docs/specs/landing-page.md, so a review
 * of the page's wording is a review of this file.
 *
 * Inline markup: `code` renders as <code>. Nothing else is interpreted.
 */

export const REPO_URL = 'https://github.com/dutta14/worth'
export const WIKI_URL = `${REPO_URL}/wiki`
export const wikiPage = (page: string): string => `${WIKI_URL}/${page}`
export const DATA_FORMAT_SPEC_URL = `${REPO_URL}/blob/main/docs/specs/data-format.md`

export interface FaqEntry {
  question: string
  /** At most two sentences. */
  answer: string
  wikiLabel: string
  wikiPage: string
}

export interface Shot {
  /** File name stem under public/landing, without the -light or -dark suffix. */
  name: 'home' | 'networth' | 'goals' | 'budget' | 'taxes'
  alt: string
}

export const SHOTS: Record<Shot['name'], Shot> = {
  home: { name: 'home', alt: 'The worth dashboard showing net worth, goal progress and this month’s budget' },
  networth: { name: 'networth', alt: 'Net worth dashboard with account totals and a growth chart' },
  goals: { name: 'goals', alt: 'Goals page showing progress toward a financial independence target' },
  budget: { name: 'budget', alt: 'Budget page comparing spending against monthly targets' },
  taxes: { name: 'taxes', alt: 'Taxes page with a checklist and attached documents' },
}

export const SHOT_SIZE = { width: 1600, height: 1000 } as const

export const USER_NAV = [
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How it works' },
  { href: '#privacy', label: 'Privacy' },
  { href: '#faq', label: 'FAQ' },
] as const

export const DEVELOPER_NAV = [
  { href: '#architecture', label: 'Architecture' },
  { href: '#format', label: 'Data format' },
  { href: '#guarantees', label: 'Guarantees' },
  { href: '#build', label: 'Build' },
  { href: '#faq-dev', label: 'FAQ' },
] as const

export const NO_FOLDER_ACCESS_NOTICE = {
  users:
    'This browser can’t open a folder on your computer, so you can’t save your own data here. The demo works in any browser; open worth in a supported browser when you’re ready to use it for real.',
  developers:
    'This browser doesn’t implement the File System Access API, so it can’t open a folder on your computer and you can’t save your own data here. The demo works in any browser.',
} as const

// ── Users view ───────────────────────────────────────────────

export const USER_HERO = {
  pill: 'No account. No server. No subscription.',
  headlineLead: 'Your money, on ',
  headlineEmphasis: 'your own disk.',
  lede: 'A personal finance app that keeps everything as plain files in a folder you choose. Net worth, goals, budget and taxes, with no bank login and nothing to sign up for.',
  fineprint:
    'Free and open source. No bank sync: you enter balances and import CSVs. Works in Chrome and Edge on desktop.',
} as const

export interface TrustItem {
  icon: 'folder' | 'no-account' | 'lock' | 'shield'
  title: string
  text: string
}

export const TRUST_ITEMS: readonly TrustItem[] = [
  { icon: 'folder', title: 'Your folder', text: 'Plain JSON and CSV files on your own disk.' },
  { icon: 'no-account', title: 'No account', text: 'Nothing to sign up for, nothing to log in to.' },
  { icon: 'lock', title: 'Nothing leaves your device', text: 'No server, no analytics, no bank login.' },
  {
    icon: 'shield',
    title: 'Backed up for you',
    text: 'Copies before every overwrite, and a warning if a file breaks.',
  },
]

export const FIT = {
  eyebrow: 'Who it’s for',
  title: 'For people who want to own their data',
  lede: 'worth does less than the big finance apps on purpose. Here’s how to tell if that trade suits you.',
  yesTitle: 'A good fit if you',
  yes: [
    'Want your finances in files you can open, copy and keep',
    'Don’t want to hand your bank login to a third party',
    'Are fine entering balances monthly and importing CSVs',
    'Plan to use it on a desktop in Chrome or Edge',
  ],
  noTitle: 'Probably not for you if you',
  no: [
    'Expect accounts to sync from your bank automatically',
    'Want a phone app',
    'Would rather someone else host and back up your data',
  ],
  crossLink: 'Want to check the claims? See how the files and code work →',
} as const

export interface FeatureEntry {
  title: string
  text: string
  points: readonly string[]
  shot: Shot
}

export const FEATURES = {
  eyebrow: 'What’s inside',
  title: 'Everything you track, in one place',
  lede: 'Built for one person who wants the full picture, not another feed of notifications.',
  rows: [
    {
      title: 'See your net worth, month by month',
      text: 'Add each account’s balance once a month and worth builds the picture: totals, growth, allocation and a year-in-review you can print.',
      points: [
        'Dashboard, growth and allocation views',
        'A guided monthly check-in that spots missing data',
        'One-page annual review with CSV download',
      ],
      shot: SHOTS.networth,
    },
    {
      title: 'Plan toward financial independence',
      text: 'Set goals, test scenarios and see how far along you are. A FIRE calculator, leverage and paydown planners sit alongside.',
      points: [
        'Financial independence and generational-wealth goals',
        'FIRE simulations you can save and compare',
        'Loan and credit card paydown plans',
      ],
      shot: SHOTS.goals,
    },
    {
      title: 'Know where the month went',
      text: 'Import a bank export, sort it into categories and compare it with your targets. No bank connection needed, so no bank password to hand over.',
      points: [
        'CSV import with column mapping and duplicate protection',
        'Category rules that sort the next import for you',
        'Monthly targets with budget versus actual',
      ],
      shot: SHOTS.budget,
    },
    {
      title: 'Keep tax time boring',
      text: 'A checklist for each tax year, with the documents attached right beside it. Save a template and reuse it next year.',
      points: [
        'Per-year checklists and reusable templates',
        'Documents stored in your own folder',
        'A Drive page for everything else you want to keep',
      ],
      shot: SHOTS.taxes,
    },
  ] as readonly FeatureEntry[],
  cards: [
    {
      icon: '⌕',
      title: 'Search everything',
      text: 'Press Cmd or Ctrl+K to jump to any page, account, goal or setting.',
    },
    {
      icon: '☾',
      title: 'Light, dark and your colors',
      text: 'Follows your system theme, with accent colors to make it yours.',
    },
    {
      icon: '⌨',
      title: 'Keyboard friendly',
      text: 'Shortcuts, focus traps in dialogs, a skip link and screen reader support throughout.',
    },
  ],
} as const

export const HOW = {
  eyebrow: 'How it works',
  title: 'Up and running in a minute',
  lede: 'No sign-up form. Pick a folder and you’re in.',
  steps: [
    {
      title: 'Choose a folder',
      text: 'Pick an empty folder, or one you already use for worth. Your browser asks you to allow access.',
    },
    {
      title: 'Add this month’s balances',
      text: 'Add your accounts and today’s numbers. The dashboard builds itself from there.',
    },
    {
      title: 'Come back monthly',
      text: 'A short guided check-in keeps it current. Back the folder up like any other folder.',
    },
  ],
} as const

export interface Point {
  lead: string
  text: string
}

export const USER_DATA = {
  eyebrow: 'Your data',
  title: 'A folder you already know how to back up',
  lede: 'Apps get bought, shut down or change their pricing. A folder of plain files doesn’t.',
  points: [
    { lead: 'Readable anywhere.', text: 'Open your data in a text editor or a spreadsheet.' },
    { lead: 'Backed up your way.', text: 'Time Machine, Dropbox, iCloud Drive, git, whatever you trust.' },
    {
      lead: 'Protected from mistakes.',
      text: 'worth copies a file before overwriting it, and won’t overwrite one it can’t read.',
    },
    { lead: 'Open source.', text: 'Read every line on GitHub.' },
  ] as readonly Point[],
  crossLink: 'See the file format in detail →',
} as const

export const FOLDER_TREE_SUMMARY = [
  { text: 'your-data-folder/', kind: 'folder' },
  { text: '├── worth.json              ', comment: '# format version' },
  { text: '├── profile.json' },
  { text: '├── accounts.json' },
  { text: '├── goals.json' },
  { text: '├── balances/' },
  { text: '│   └── 2026.csv            ', comment: '# month,accountId,balance' },
  { text: '├── transactions/' },
  { text: '│   └── 2026/2026-03.csv' },
  { text: '├── budget/' },
  { text: '├── taxes/' },
  { text: '└── _backups/               ', comment: '# automatic copies' },
] as const

export const USER_FAQ = {
  eyebrow: 'Questions',
  title: 'Good to know before you start',
  entries: [
    {
      question: 'Which browsers work?',
      answer:
        'Chrome and Edge on a desktop computer. worth needs the File System Access API, which Firefox, Safari and phone browsers don’t offer yet.',
      wikiLabel: 'More in the wiki FAQ',
      wikiPage: 'FAQ',
    },
    {
      question: 'Does it connect to my bank?',
      answer:
        'No, on purpose. You enter balances once a month and import CSV exports, so there is no bank password to hand over.',
      wikiLabel: 'How CSV import works',
      wikiPage: 'Importing-Bank-CSVs',
    },
    {
      question: 'Where is my data stored?',
      answer:
        'In the folder you choose, as plain JSON and CSV files. worth has no server, and the only outside requests are the page, a web font and a public feature-flag file.',
      wikiLabel: 'Privacy and data',
      wikiPage: 'Privacy-and-Data',
    },
    {
      question: 'What if I move or lose the folder?',
      answer:
        'Choose the folder again and you’re back where you were. worth also keeps recent copies of each file in `_backups`.',
      wikiLabel: 'How the safety net works',
      wikiPage: 'Data-Safety-Net',
    },
    {
      question: 'Can I use it on two computers?',
      answer:
        'Yes, if the folder syncs through a service you already use, like iCloud Drive or Dropbox. worth notices when a file changed outside the app and asks before overwriting it.',
      wikiLabel: 'Syncing and outside changes',
      wikiPage: 'Data-Safety-Net',
    },
    {
      question: 'Is it free?',
      answer: 'Yes. worth is free and open source under the MIT license.',
      wikiLabel: 'More in the wiki FAQ',
      wikiPage: 'FAQ',
    },
  ] as readonly FaqEntry[],
} as const

export const USER_FINAL = {
  title: 'Start with a folder',
  text: 'Pick one and you’ll have a net worth dashboard in a few minutes.',
} as const

// ── Developers view ──────────────────────────────────────────

export const DEV_HERO = {
  pill: 'local-first · no server · no telemetry',
  headlineLead: 'A finance app where the database is ',
  headlineEmphasis: 'a folder.',
  lede: 'worth runs entirely in your browser. Your accounts, balances, goals, budgets and tax records are versioned JSON and CSV files in a folder you choose, so you can read them, diff them, script them and back them up with the tools you already use.',
  specLink: 'Read the format spec →',
  fineprint:
    'Free and open source (MIT). No bank sync: balances are entered and CSVs imported. Needs the File System Access API: Chrome or Edge on desktop.',
  manifestTitle: 'worth.json',
  balancesTitle: 'balances/2026.csv',
  manifest: [
    { text: '// manifest: which format this folder is in', kind: 'comment' },
    { text: '{' },
    { text: '  "formatVersion": { "major": 1, "minor": 0 },' },
    { text: '  "modules": {' },
    { text: '    "accounts": 1, "balances": 1, "budget": 1,' },
    { text: '    "goals": 1, "taxes": 1, "transactions": 1' },
    { text: '  }' },
    { text: '}' },
  ],
  balancesCsv: ['month,accountId,balance', '2026-01,1,326344', '2026-01,2,48210', '2026-02,1,331902'],
} as const

export const DEV_FACTS = [
  { value: '0', text: 'servers, accounts or analytics. Nothing to host and nothing to trust.' },
  { value: '1.0', text: 'documented on-disk format, with a version in the manifest and in every module.' },
  { value: '5', text: 'layers with two explicit API boundaries, checked by lint on every change.' },
  { value: '300+', text: 'test files, including golden vault fixtures that pin the file format.' },
] as const

export const ARCHITECTURE = {
  eyebrow: '01 / architecture',
  title: 'Five layers, two contracts',
  lede: 'The UI never touches storage. It talks to a Domain API, the domain talks to a Data Access API, and only the data layer knows about files. Each boundary has a language-neutral spec and a conformance suite.',
  points: [
    {
      lead: 'Boundaries are enforced, not suggested.',
      text: 'Lint fails the build on UI imports of the data layer, and a test fails on data file path literals outside it.',
    },
    {
      lead: 'Typed change feed.',
      text: 'Data changes travel through one change feed, not `window` events.',
    },
    {
      lead: 'Storage is pluggable.',
      text: 'A browser folder and an in-memory store ship today. The layers are built so a native or Android adapter slots in underneath without the code above noticing.',
    },
  ] as readonly Point[],
  layers: [
    { name: 'UI layer', text: 'React 19 pages and components.', paths: ['src/pages', 'src/components'] },
    { boundary: 'Domain API', note: 'the contract any UI binds to' },
    { name: 'Domain layer', text: 'Business rules. Knows nothing about storage or UI.', paths: ['src/domain'] },
    { boundary: 'Data Access API', note: 'the contract the domain uses' },
    {
      name: 'Data layer',
      text: 'Codecs, format and migrations, repositories, safety middleware.',
      paths: ['src/data'],
      adapters: [
        { name: 'Browser folder', note: 'ships today' },
        { name: 'In-memory', note: 'demo and tests' },
        { name: 'Native, Android', note: 'design target' },
      ],
    },
  ],
} as const

export const DATA_FORMAT = {
  eyebrow: '02 / data format',
  title: 'A format other clients can read and write',
  lede: 'The folder layout is documented and versioned, so a script, a future desktop app or another conforming client can share it without corrupting your data.',
  points: [
    {
      lead: 'Versioned manifest.',
      text: '`worth.json` records the format version and a version per module.',
    },
    {
      lead: 'Newer data is read-only.',
      text: 'A folder from a newer format opens read-only. Every write is refused and no file changes.',
    },
    {
      lead: 'What it doesn’t understand, it keeps.',
      text: 'Unknown fields and unparsed CSV rows are written back where they were. Read then write is byte-for-byte stable, pinned by golden vault tests.',
    },
    {
      lead: 'Your files stay yours.',
      text: 'Anything else in the folder is never deleted or rewritten.',
    },
  ] as readonly Point[],
  treeTitle: 'your-data-folder/',
  tree: [
    { text: '├── worth.json                ', comment: '# manifest' },
    { text: '├── accounts.json' },
    { text: '├── profile.json' },
    { text: '├── goals.json' },
    { text: '├── allocation.json' },
    { text: '├── balances/' },
    { text: '│   └── 2026.csv              ', comment: '# month,accountId,balance' },
    { text: '├── transactions/' },
    { text: '│   └── 2026/2026-03.csv      ', comment: '# Date,Category,Amount' },
    { text: '├── budget/' },
    { text: '│   ├── categories.json' },
    { text: '│   ├── targets.json' },
    { text: '│   └── category-rules.json' },
    { text: '├── taxes/' },
    { text: '│   ├── 2025.json' },
    { text: '│   └── 2025/files/           ', comment: '# your documents' },
    { text: '└── _backups/                 ', comment: '# written by the safety net' },
  ],
} as const

export const MODULES = {
  eyebrow: '03 / what it does',
  title: 'Four modules, each with its own files',
  lede: 'Each feature owns a small set of files, so you can see exactly where its data lives.',
  cards: [
    {
      title: 'Net worth',
      text: 'Monthly balances, growth and allocation, plus a printable annual review.',
      files: ['accounts.json', 'balances/{year}.csv', 'allocation.json'],
    },
    {
      title: 'Goals and FIRE',
      text: 'Financial independence goals, saved simulations, leverage and paydown planning.',
      files: ['goals.json', 'fi-simulations.json', 'paydown-loans.json'],
    },
    {
      title: 'Budget',
      text: 'CSV import with column mapping, category rules and monthly targets.',
      files: ['transactions/{year}/{yyyy-mm}.csv', 'budget/targets.json', 'budget/category-rules.json'],
    },
    {
      title: 'Taxes',
      text: 'A checklist per tax year with attached documents and reusable templates.',
      files: ['taxes/{year}.json', 'taxes/templates.json', 'taxes/{year}/files/*'],
    },
  ],
  shots: [
    { shot: SHOTS.networth, caption: 'Net worth, rendered from `accounts.json` and `balances/*.csv`.' },
    {
      shot: SHOTS.budget,
      caption: 'Budget versus actual, rendered from `budget/targets.json` and the month’s transactions.',
    },
  ],
} as const

export const GUARANTEES = {
  eyebrow: '04 / guarantees',
  title: 'Built so a bad write can’t cost you data',
  lede: 'Every write to your folder goes through a safety layer in the data layer, not through UI code.',
  points: [
    {
      lead: 'Backup before overwrite.',
      text: 'The newest 10 copies of each JSON and CSV file are kept under `_backups/`.',
    },
    {
      lead: 'Unreadable files are preserved.',
      text: 'A file that fails to parse is copied to `*.corrupt-<stamp>` before anything replaces it, and worth won’t overwrite one it can’t read.',
    },
    {
      lead: 'External edits are detected.',
      text: 'If a file changed outside the app, worth asks before overwriting it.',
    },
    {
      lead: 'Migrations back up first.',
      text: 'Moving a folder to a new format version copies every file it will touch before changing anything.',
    },
  ] as readonly Point[],
  backupsTitle: '_backups/',
  backups: [
    { text: '_backups/', kind: 'folder' },
    { text: '└── accounts/' },
    { text: '    ├── 20260114T090000000Z.json' },
    { text: '    ├── 20260112T184210321Z.json' },
    { text: '    └── …                          ', comment: '# newest 10 kept' },
    { text: '' },
    { text: 'accounts.json.corrupt-20260114T091500000Z' },
    { text: '# the unreadable bytes, kept before the file', kind: 'comment' },
    { text: '# was replaced', kind: 'comment' },
  ],
} as const

export const BUILD = {
  eyebrow: '05 / build and verify',
  title: 'Small surface, easy to audit',
  lede: 'No backend means nothing to trust but the page and the files. A Content-Security-Policy limits connections to the app’s own origin and the GitHub API, and you can read every line.',
  stackCaption: 'Stack and test tooling',
  stack: [
    { label: 'App', value: 'React 19, TypeScript, Vite, React Router, Recharts, pdf.js' },
    { label: 'Storage', value: 'File System Access API, plain JSON and CSV' },
    { label: 'Tests', value: 'Vitest, Testing Library, msw, fake-indexeddb, Playwright end-to-end' },
    { label: 'Contracts', value: 'Conformance suites per API boundary, golden vault fixtures for the format' },
    { label: 'License', value: 'MIT' },
  ],
  terminal: [
    { text: '# run it locally', kind: 'comment' },
    { text: 'git clone https://github.com/dutta14/worth' },
    { text: 'cd worth && npm install' },
    { text: 'npm run dev' },
    { text: '' },
    { text: '# check it', kind: 'comment' },
    { text: 'npm run typecheck' },
    { text: 'npm run lint' },
    { text: 'npm run test:run' },
    { text: 'npm run test:e2e' },
  ],
} as const

export const DEV_FAQ = {
  eyebrow: '06 / faq',
  title: 'Questions engineers ask',
  entries: [
    {
      question: 'Which browsers work?',
      answer:
        'Chrome and Edge on desktop, because worth needs the File System Access API. The demo uses an in-memory store and works everywhere.',
      wikiLabel: 'More in the wiki FAQ',
      wikiPage: 'FAQ',
    },
    {
      question: 'What network requests does it make?',
      answer:
        'The page itself, a web font and a public feature-flag file, and none carry your data. The Content-Security-Policy limits connections to the app’s own origin and `api.github.com`.',
      wikiLabel: 'Architecture',
      wikiPage: 'Architecture',
    },
    {
      question: 'Can I script against or version my data?',
      answer:
        'Yes: the files are plain JSON and CSV in a documented layout, so you can parse them, diff them or keep the folder in git. Keep the manifest and format rules intact and worth keeps reading it.',
      wikiLabel: 'Data folder layout',
      wikiPage: 'Data-Folder-Layout',
    },
    {
      question: 'How stable is the format?',
      answer:
        'It is at version 1.0 and each module carries its own version. A newer major version opens read-only, and migrations copy every file they touch to `_backups/` first; none are needed yet.',
      wikiLabel: 'How the safety net works',
      wikiPage: 'Data-Safety-Net',
    },
    {
      question: 'What if two machines edit the same folder?',
      answer:
        'Sync the folder with a service you already use. worth asks before overwriting a file that changed outside the app, but there is no merge engine, so avoid editing from two machines at once.',
      wikiLabel: 'Syncing and outside changes',
      wikiPage: 'Data-Safety-Net',
    },
    {
      question: 'Does it connect to my bank?',
      answer:
        'No, on purpose: you enter balances monthly and import CSV exports. That removes credentials, aggregators and the attack surface that comes with them.',
      wikiLabel: 'How CSV import works',
      wikiPage: 'Importing-Bank-CSVs',
    },
  ] as readonly FaqEntry[],
} as const

export const DEV_FINAL = {
  title: 'Point it at a folder',
  text: 'Choose an empty folder and you’ll have a working dashboard in a few minutes. Or read the code first.',
  sourceLink: 'View the source →',
  backNote: 'Not an engineer? ',
  backLink: 'Read the plain-language version',
} as const

// ── Shared ───────────────────────────────────────────────────

export const GET_STARTED_DIALOG = {
  title: 'Choose your data folder',
  text: 'worth stores your accounts, budgets, goals and tax documents as plain files in a folder on your computer. Nothing leaves your device.',
  steps: [
    'Pick a new, empty folder, or the one you used before.',
    'Your browser asks to let worth edit files there. Choose **Edit files**.',
  ],
  choose: 'Choose folder',
  choosing: 'Waiting for folder…',
  demo: 'Explore with demo data instead',
} as const

export const RECONNECT = {
  text: 'Your browser needs your OK to open this folder again. Nothing is uploaded; worth reads and writes files on your disk only.',
  action: 'Reconnect folder',
  choose: 'Choose a different folder',
} as const

export const FOOTER_COPY = '© worth. Released under the MIT license.'
