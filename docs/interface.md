# Interface

What a person, a script or an agent can rely on without reading the code: the URL
parameters the page reads and the data it serves.

## URL parameters

`src/pages/index.astro` reads the one parameter. A missing or unknown value is ignored, and the
sky follows the real sun.

| Name | Values | Default | Code |
| --- | --- | --- | --- |
| `phase` | `night`, `first-light`, `dawn`, `day`, `dusk` | the current phase | [`src/lib/sun.ts`](../src/lib/sun.ts) `PHASES` |

## Data endpoints

| Path or URL | Format | Schema | Licence | CORS |
| --- | --- | --- | --- | --- |
| `/today.json` | JSON | [README Data](../README.md#data) and [`src/lib/types.ts`](../src/lib/types.ts) | each item keeps its source's licence | any origin |
| `/feed.xml` | Atom | Atom 1.0, one entry for today and one for yesterday | each item keeps its source's licence | none |
