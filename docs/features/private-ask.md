# Ask privately: questions only an enclave can read

**Where:** "Is it safe to accept?" on every sealed vault's page, in the buy sheet and on `/claim` ·
**Code:** `apps/web/src/lib/nearai/e2ee.ts`, `private-ask.ts`, `private-ask-browser.ts`, `relay.ts`,
`attest.ts`; routes `/api/private-ask` and `/api/nras` · **Status:** built; checked live against
NEAR AI from the same code

**For:** anyone about to buy, claim or take a vault who wants to ask about it without telling
anyone else what they asked, and anyone checking what Bearer can and can't see.

## What it is

Below the acceptance check, "Ask privately" takes a question about the vault and whatever the
person wants to add that others shouldn't know: "The seller says it holds 0.5 ETH and wants 900
USDC. Do the facts back that up?" An open model in NEAR AI Cloud's confidential enclaves answers
from the vault's live public facts and what they wrote.

Nobody else reads the question or the answer: not Bearer, whose server relays the request, not
NEAR AI's gateway, not anyone watching the network.

## How it stays private

Everything that matters happens in the visitor's browser:

1. **The facts.** The vault's seal, signatures, holder, contents and contracts' locks are read from
   public chain data, in the browser.
2. **The enclaves are checked in the browser, not by Bearer.** The browser asks NEAR AI for a fresh
   attestation with its own nonce and runs the same checks Bearer's server runs for the acceptance
   check: Intel TDX quote (DCAP), debug off, the published compose, NVIDIA's GPU verdict, the
   signing key bound next to the nonce. It adds one more: the model's encryption key hashes to that
   attested signing address, so only the enclave can read what's encrypted to it.
3. **The whole request is encrypted to that key**, with NEAR AI's end-to-end encryption, protocol
   v4: secp256k1 key exchange, HKDF-SHA256, AES-256-GCM, padded with Padme so its length says little.
   The facts, the question, the instructions and the settings are all inside.
4. **Bearer's server relays ciphertext.** `/api/private-ask` adds the API key and passes the bytes
   on unchanged. It accepts only a v4 envelope for Bearer's model, so the key can't be used for
   plaintext requests.
5. **The answer comes back encrypted** under a key derived from the browser's own exchange, which
   only the browser and the enclave hold. The browser decrypts it and checks the enclave's
   signature over the exact encrypted bytes sent and received, against the attested key. If the
   signature doesn't verify, the answer isn't shown.

Two services the browser can't call directly go through a relay that can't forge them:

- **Intel's collateral** for the quote comes through NEAR AI's PCCS proxy. It's signed by Intel and
  checked against Intel's root, which the verifier carries.
- **NVIDIA's GPU verdict** comes through `/api/nras`, because NVIDIA's service doesn't answer
  cross-origin requests. The verdict is a JWT checked against NVIDIA's own keys, which the browser
  fetches from NVIDIA, and it must carry the browser's own nonce.

## What Bearer's server sees

The model's name, that the request isn't streamed, the two public keys, padded sizes and timing.
The relay keeps nothing and logs nothing.

## Checked

- **Against NEAR AI's published test vectors** (`pnpm --filter web test`, in CI): the request's
  associated data, the shared secret, the request frame, the response key, its associated data and
  the decrypted response, byte for byte, plus Padme's 16 cases. A tampered answer, a plaintext
  field outside the encryption, another request's key and malformed keys are all refused.
- **Live, through the same code the page runs** (`pnpm --filter web check:private -- 46`, with the
  NEAR AI key): vault No. 0046's facts and a test question went to NEAR AI with Intel's collateral
  through the PCCS proxy, as in the browser. All 8 enclave checks passed, the encryption key among
  them; the relay saw 6,910 bytes of hex and three fields; the answer decrypted ("The facts show
  0.00284 ETH on Base Sepolia, not 0.5 ETH…"); the enclave's signature over the encrypted bytes
  verified. Report: `apps/web/scripts/reports/private-ask-46-2026-12-05.json`.
- **In a browser,** on a local build of the site against testnet (vault No. 0046). The page read
  the attestation straight from `cloud-api.near.ai`, Intel's collateral for both instances through
  NEAR AI's PCCS proxy (certificate revocation lists, the quoting enclave's identity, TCB info) and
  NVIDIA's keys straight from NVIDIA, sent the GPU evidence through `/api/nras`, and then called
  `/api/private-ask`, which the page does only once every enclave check, the encryption key's among
  them, has passed and the question is encrypted. That local build has no NEAR AI key, so the relay
  answered 503 there; the whole round trip with the key is the live run above. The quote verifier is
  in the page's bundle, loaded only when someone asks.

## Limits

- **The page is still Bearer's code.** As with any web app, whoever deploys the site could change
  the page's script. The repository is public, and the checks are the ones above, but a visitor
  trusts the page they load.
- **Metadata isn't hidden.** Sizes (padded), timing, and that someone asked about a vault are
  visible to the relay and NEAR AI's gateway. Which vault was asked about is inside the encryption.
- **No forward secrecy.** NEAR AI encrypts to a long-lived enclave key, so if that key were ever
  taken, recorded ciphertexts could be read. That's NEAR AI's design, stated in its docs.
- **Credits.** The relay spends Bearer's NEAR AI credits on requests it can't read, so it's limited
  per visitor and per server instance.
- **Advice, not a guarantee.** The model explains what the facts mean; the contracts decide.
