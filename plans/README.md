# Plans

- [009: Serve the site from its own archive](009-site-from-its-own-archive.md): the design of version 3, with what was measured before it.

Plans 001 to 008 described code that version 3 deleted. They are in the git history.

## Considered and refused

Each was measured or looked up first. If the reason no longer holds, it is worth asking again.

| Idea | Why not |
| --- | --- |
| Every page built ahead of time as a file | A page takes about 1 ms to build. More than 3,000 files would make every build and deploy slower, and a change of style changes them all |
| UI SDK for the generator | Its form alone is 86 KB compressed. The whole generator page is 9 KB, with the browser's own lists, field and buttons |
| Compression dictionaries | Save about 5 KB on a second page and no round trip, and make every start of the Worker slower |
| The font inside the page | 6.7 KB more on every page to save one request on the first |
| A cache in front of the pages | Would save that 1 ms and bring back the question of when a stored page is out of date |
| A scheduled job in the Worker that asks CAIXA for new draws | CAIXA answers Cloudflare with HTTP 403. It would work from a machine CAIXA accepts, followed by a release |
| Generator settings in the address | Would show the visitor's budget in the address and send it to the server |
| Holding the first paint until the page is whole (`rel="expect"`) | Chrome 159 counts an element as there at its opening tag, so it still paints half a heading. Hiding a heading until something follows it works in every browser and holds nothing else back |
| WebMCP attributes on the generator | Only in an origin trial of one browser |
| Smooth scrolling between sections | Made each jump take 0.6 to 1.3 s |
| Minifying the Worker | Saves 0.17 of its 4.2 MB of memory and no time that can be measured, and the errors it logs become unreadable |
| The archive packed as rows without field names | Would save about 2 MB of memory and no time. `data/draws.txt` would need a decoder and stop being readable |
| The generator's styles only on its page | 450 bytes less on the others, inside the same round trip, for one more style and hash |
| Cutting the font again without the characters not in use | 0.7 KB less once, and everyone who already has the font would load it again |
| Stronger compression of the pages | 8 to 11% fewer bytes, inside the same round trip, for more work on every answer |
| A scheduled job that asks `/api/health`, in case the cleanup alarm of the old records is lost | Every release asks it, and the alarm is planned before anything that can fail |
