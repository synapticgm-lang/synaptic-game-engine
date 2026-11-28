# Builds and batching (28 Nov 2026)

Vercel Hobby allows 100 builds per 24 hours. On 27–28 Nov we used them all (63 PR previews, 37 production), and production builds failed with "rate limited".

Rules from now on:

1. **Work locally.** Each brief or fix is committed on a local branch. The review reads the local diff. Nothing is pushed per brief.
2. **Batch merges.** Several reviewed commits are pushed once as `cursor/batch-<time>`, merged with a merge commit (one commit per brief, so one can be reverted alone), and become one production build and one gm-turn deploy. Then one live game per mode (LitRPG, RPG, tabletop) is read under the hard 4/4/3 gate.
3. **If a batch is worse,** find the faulty commit with local or dev-server runs and revert only that commit in the next batch. Never revert a whole batch blind.
4. **Check slots first.** Before any merge, count builds in the last 24 hours (`vercel api /v6/deployments`, team scope). Fewer than 10 free means wait. A "rate limited" build is a wait, never a reason to revert.
5. **No previews for bot branches.** `vercel.json` turns off builds for `cursor/**` branches. Name bot branches `cursor/...`.
6. **Early reads are local.** `npm run dev` plus the live driver (`AI_PLAYER_HOST=http://127.0.0.1:5173`) gives an early read between batches. Label it LOCAL. The client is local but gm-turn is the deployed one, so edge changes only show after the batch deploy. The hosted live game on www.synapticgm.com is the final check.

Expected use: about one production build per batch, so roughly 5–15 a day, and no previews.
