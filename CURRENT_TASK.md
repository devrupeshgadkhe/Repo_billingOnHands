# Current Task — 2026-12-25

**Canonical state:** `docs/CURRENT_ENVIRONMENT_STATUS.md`  
**Handoff:** `docs/AI_HANDOFF.md`  
**Append-only history:** `docs/AI_WORK_LOG.md`

## Immediate priority
Resolve the Vercel Production Cloud DB runtime verification failure:
- Deployment `dpl_HXXzCWnWmJxUWWcyNT24GuU2dGF8` is READY on main source `d9839306c1adc82d75c031ffbe3117be402c1ea7`.
- `GET https://billing-on-hands-cloud.vercel.app/health/ready` returned HTTP 503 `runtime_role_unverified`.
- Vercel Production keys exist, but secret values were not decrypted. Verify `CLOUD_DATABASE_URL` privately; never ask for or write the password into chat/docs.
- Supabase role-catalog audit says `billing_app_login` has the intended least-privilege metadata, but the actual Vercel connection identity/credential and runtime assertion remain unverified.
- After fixing, require readiness HTTP 200, Cloud CSRF/login, tenant/shop isolation and a safe CRUD verification before declaring Cloud connected.

## Guardrails
- Only `devrupeshgadkhe/Repo_billingOnHands` / `main`; no scratch repo, no unnecessary PRs.
- Preserve local JSON/Electron behavior; SQLite opt-in; LAN loopback-only.
- No customer-data writes, destructive migrations or secret changes without explicit approval.
- Quotations are complete; do not repeat them.
