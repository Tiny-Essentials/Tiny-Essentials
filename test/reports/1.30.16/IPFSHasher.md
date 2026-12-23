# IPFSHasher 14.0

**No functional defect reproduced for the documented byte hashing API.** Version 1.30.16, 2026-12-23, `daf54b75`. See the [baseline](FunctionalAudit.md), [implementation](../../../src/v1/webTemplates/multiformats/14.0/IPFSHasher/index.mjs) and [guide](../../../docs/v1/webTemplates/multiformats/14.0/IPFSHasher.md).

`npm run test:mjs -- ipfsHasher` passed 17/17. The [suite](../../libs/TinyIPFSHasher.mjs) covers construction, both versions and invalid inputs. V8 recorded 3/3 functions.

## Independent results

For each version, call generate on an empty Buffer, UTF-8 hello, a five-byte PNG view at offset 1 and 1 MiB filled with byte 7. Parse cidString with multiformats CID.parse and compare multihash.digest to Node crypto SHA-256 over exactly the supplied view. All 8/8 digests matched. All four v0 codes were 112 and all four v1 codes were 85. CommonJS v1 returned `bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq` for hello.

The digest comparison is independent. CID parsing uses the same library as generation. The v0 path labels supplied bytes dag-pb without encoding a UnixFS node. The v1 path uses a single raw block. Neither path implements file chunking. Document this distinction before comparing against uploaded file identifiers. Add fixed external interoperability vectors if file-import parity becomes a requirement. No IPFS daemon, network publication, browser or cross-realm typed arrays were tested.
