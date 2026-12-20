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

The conformance test verifies the Git blob ID before parsing the local bytes.
To update the pin, run the Core test at the new commit, copy the tested file,
and update the links and commit SHA here. Set `CORE_BLOB` in `contract.test.ts`
to the ID from Core's tree, then run `npm run conformance`. CI needs no network
access to verify the copy.

```sh
commit=4ecc9e7fc43ea224f7a8c0be68c1807d52b7805f
git -C "$CORE" rev-parse "$commit:api/test/fixtures/next_starter.json"
git -C "$CORE" show "$commit:api/test/fixtures/next_starter.json" | cmp - conformance/core/wire.json
```
