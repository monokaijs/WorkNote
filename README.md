# WorkNote

[Open WorkNote](https://monokaijs.github.io/WorkNote/) · [Download a release](https://github.com/monokaijs/WorkNote/releases)

WorkNote is a local-first Markdown notebook for WorkOS and the web. Write directly on the formatted page. Markdown shortcuts turn into headings, emphasis, lists and code blocks as you type. Edit tables and check off tasks in place. Pin frequently used notes or search by filename.

## Where notes live

In WorkOS, new notes start in **Home/Documents/WorkNote**. Select **Choose folder…** in the sidebar to use a different writable WorkOS folder. WorkNote lists the Markdown files directly inside that folder and saves edits in place. You can also open a single Markdown file from Files. Older Workspace notes open with an option to save an editable Markdown copy.

In a browser, the default notebook lives in IndexedDB. Browsers with the File System Access directory picker can open a writable folder and remember it across sessions. Other browsers support Markdown import and download. Clearing site data removes the browser-local notebook. Switching folders leaves existing files in place.

Install the web app using your browser’s install or Add to Home Screen command. After its first online visit, the application can reopen offline.

## Develop and release

Use Node.js 22.12 or later. Run `npm ci` and `npm run dev`. For the production PWA, run `npm run build` and `npm run preview`. Run `npx playwright install chromium` and `npm test` for the browser checks.

Run `npm run release:zip` with Python 3 installed. Attach `WorkNote-v1.zip` to a stable GitHub release tagged `vMAJOR.MINOR.PATCH`. WorkOS checks the archive size and SHA-256 digest before installing it. The Pages workflow deploys that same archive. Bundled dependency licenses are included in `THIRD_PARTY_NOTICES.md` in every build.

## WorkOS integration

Use the public `workos-sdk` package for WorkOS capabilities and lifecycle hooks. Run `npm run check:sdk-boundary` to verify app source. The build includes source maps for [remote debugging on iPhone](https://github.com/monokaijs/work-os/blob/main/docs/DEBUGGING_APPS.md).
