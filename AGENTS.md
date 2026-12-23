<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Multi-tenant: every business table carries a barbershop (tenant) id and RLS restricts rows to members of that barbershop — data of one establishment must never leak to another.
- Backend is Lovable Cloud; app-internal server logic uses createServerFn, not Edge Functions.
- Vite may inject only the Cloud URL and publishable key from managed environment variables into browser configuration; never inject privileged credentials, so connection refreshes remain safe.
- Database access rules are documented in docs/database.md; keep it updated with every schema or RLS change.

- Agenda uses shop-local IANA timezone conversion and the existing busy-slot RPC (including time off); always recheck before insertion and keep the database exclusion constraint as the final concurrent-booking guard.
- Agenda queries are tenant-scoped, user-keyed, and day-bounded; preserve RLS on direct client reads/writes and invalidate availability, day lists, and customer histories after changes.
- Agenda analytics use inline optional Lovable event calls at successful query/mutation branches; omit identifiers and personal data, distinguish preflight and database conflicts, and never let telemetry failures affect bookings.

- Public booking uses only the three whitelisted PostgreSQL RPCs; anonymous creation must use a sessionless publishable client, while existing table RLS and internal booking triggers remain unchanged to preserve privacy and internal behavior.
