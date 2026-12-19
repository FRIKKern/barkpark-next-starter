# Core responses used by the Next starter

`wire.json` is a byte-for-byte copy of
[`api/test/fixtures/next_starter.json`](https://github.com/FRIKKern/barkpark/blob/4ecc9e7fc43ea224f7a8c0be68c1807d52b7805f/api/test/fixtures/next_starter.json)
from `FRIKKern/barkpark` at `4ecc9e7fc43ea224f7a8c0be68c1807d52b7805f`.

[Core’s ExUnit test](https://github.com/FRIKKern/barkpark/blob/4ecc9e7fc43ea224f7a8c0be68c1807d52b7805f/api/test/barkpark_web/contract/next_starter_test.exs)
publishes a post linked to a paper, checks the stable fields against Phoenix
responses and an SSE replay, then checks the webhook payload and signs the
fixture bytes with the dispatcher. The SSE ID and signing time are fixed for
replay. The signing key is synthetic. OpenAPI describes these JSON reads
as generic documents and omits the event stream and outbound webhook.

To update the pin, run the Core test in the source checkout and copy the
tested file without editing it here. Update both links and the SHA together,
then run `npm run conformance`. CI uses the pinned copy offline. A change to
Core after this pin is checked on the Core side until the starter advances it.

```sh
git -C "$CORE" show 4ecc9e7fc43ea224f7a8c0be68c1807d52b7805f:api/test/fixtures/next_starter.json | cmp - conformance/core/wire.json
```
