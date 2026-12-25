# Desktop Deal Hunter

T3-driven workstation deal monitoring with local price history. Requires Node.js 20+.

Schedule a single T3 research task every two hours from this directory. `node monitor.mjs due` returns lanes: local (2h), auctions (4h), retail (6h), deep (daily), valuation (weekly). The agent searches and verifies direct seller pages, assigns the score and model ceiling, then submits JSON on stdin to `node monitor.mjs record`. Omit `record` for a dry run.

Capture `date +%s%3N` on Linux before searching and include that number as `started` (epoch milliseconds) to measure intervals from scan start rather than completion.

```json
{"completed":["local"],"coverage":"example only","deals":[{"id":"seller-sku-region","title":"Example desktop","url":"https://example.org/item/1","usd":1500,"extras":125,"ceiling":1700,"score":9,"available":true,"verified":true}]}
```

Use stable IDs and canonical URLs. Include fees, tax, shipping and necessary upgrades in extras. The CLI trusts agent verification and checks numeric bounds, a $2500 total cap and an 8.5 score floor. Recording marks returned alerts seen; only drops of at least 5% re-alert. Review ignored `.local/history.jsonl` for coverage, candidates and alert decisions. Keep buyer preferences local. Run one writer at a time.
