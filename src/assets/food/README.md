# Food photos

Photos for the food portfolio at `/food/` on this site.
Every image in this folder appears there automatically.

Add photos with the script, never by copying them in:

    npm run food:add -- ~/Downloads/IMG_1234.jpg --name "Cacio e pepe" --date none

It strips the GPS location and other metadata (this repo is public), fixes the
rotation and saves the file as `cacio-e-pepe.jpg` (or `YYYY-MM-DD-name.jpg`
without `--date none`). To replace a photo with a better original, add it with
the same `--name` and delete the old file first.

In `src/data/food.json`, give each photo a title, a one-line note and alt text.
Photos listed there appear first, in that order; any others follow, newest first.

A photo can carry a second one, for a before and after. Add both with the script,
then name the second under the first photo's entry:

    "hover": { "file": "round-braided-challah-baked.jpg", "caption": "Out of the oven.", "alt": "…" }

Pointing at the tile shows the second photo, and the full-size view steps through
both (the only way a phone reaches it). The second photo gets no tile of its own.

The build, `npm run qa` and every commit fail if any image in the repo still
carries metadata (`npm run photos:check` runs the same check).
