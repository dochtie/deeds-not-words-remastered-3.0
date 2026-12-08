# Going back to version 2.1

Version 2.2 is a big upgrade. If anything goes wrong in class, version 2.1 can be put back in a couple of minutes.

**Version 2.1 is commit `96820aa`** ("Add V2.1 3D indoor missions, mini-games, Mr Williams Easter eggs, and Edwardian traffic safety").
That is what `main` and the live GitHub Pages site run until the v2.2 pull request is merged.

## Before merging (recommended, one-off)

Give v2.1 a permanent name so it is easy to find later:

1. On GitHub open **Releases → Draft a new release**.
2. Click **Choose a tag**, type `v2.1`, choose **Create new tag**, and set **Target** to the commit `96820aa` (use the *Recent commits* list).
3. Title it "Version 2.1" and click **Publish release**. The release also gives you a downloadable zip of v2.1.

## Option A — the Revert button (easiest)

1. Open the merged v2.2 pull request on GitHub.
2. Click **Revert** near the bottom, then **Create pull request** and **Merge pull request**.
3. GitHub Pages rebuilds automatically (Actions tab, about 1–2 minutes). The site is back to v2.1.

## Option B — command line

```bash
git checkout main && git pull
git revert -m 1 <merge-commit-of-the-v2.2-PR>
git push origin main
```

## Notes

- **Pupils' saves are safe both ways.** v2.2 only adds new optional fields (name, quiz answers, reasons, unlocks); v2.1 simply ignores them, and progress (missions, postcards, meters) carries over.
- **Offline cache:** v2.2 installs a small offline helper (service worker). It always checks the internet for the newest page first, so after a revert Chromebooks load v2.1 the next time the game is opened online. If one machine still shows v2.2, close the tab and reopen it (or press Ctrl+Shift+R).
